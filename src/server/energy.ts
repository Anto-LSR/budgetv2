// Calculs du suivi énergie, sans base de données (testés dans energy.spec.ts).
// Les jours sont des chaînes 'AAAA-MM-JJ' : pas de fuseau horaire en jeu.

export type Energy = 'gas' | 'elec';
export const ENERGIES: Energy[] = ['gas', 'elec'];

// Réservé au foyer désigné sur le serveur (ENERGY_GROUP_ID).
export const energyEnabled = (groupId: string | undefined) =>
  !!groupId && !!process.env['ENERGY_GROUP_ID'] && groupId === process.env['ENERGY_GROUP_ID'];

export type Reading = { day: string; kwh: number; kwhOffpeak: number | null };
export type Tariff = { validFrom: string; priceKwh: number; priceKwhOffpeak: number | null; subscriptionMonth: number };
export type Settings = {
  annualKwh: number;
  monthlyInstallment: number | null;
  contractStartMonth: number;
  profile: number[];
  // Premier jour suivi (emménagement) : les jours d'avant ne comptent ni dans le réel ni dans l'estimation.
  trackingStart?: string | null;
  // Énergie de chauffage : l'écart constaté ne s'applique qu'à la part chauffage, pas à la conso de base de l'été.
  heating?: boolean;
};

// Parts mensuelles de la conso annuelle, de janvier à décembre (total 100).
export const DEFAULT_PROFILES: Record<Energy, number[]> = {
  gas: [16, 14, 11, 8, 5, 2, 2, 2, 4, 8, 13, 15],
  elec: [11, 10, 9, 8, 7, 7, 6, 7, 7, 8, 9, 11],
};

export type MonthStats = {
  month: string;
  daysInMonth: number;
  daysTracked: number;
  daysWithData: number;
  lastDay: string | null;
  kwh: number | null;
  kwhOffpeak: number | null;
  cost: number | null;
  estKwh: number;
  estCost: number | null;
  estKwhToDate: number;
  estCostToDate: number | null;
  gapPct: number | null;
};

export type YearStats = {
  start: string;
  end: string;
  lastDay: string | null;
  kwh: number;
  cost: number | null;
  estKwhToDate: number;
  estCostToDate: number | null;
  estCostYear: number | null;
  installment: number | null;
  monthsStarted: number;
  paid: number | null;
  projection: number | null;
  regul: number | null;
  gapPct: number | null;
};

const pad = (n: number) => String(n).padStart(2, '0');
export const daysIn = (year: number, month: number) => new Date(Date.UTC(year, month, 0)).getUTCDate();
const monthKey = (year: number, month: number) => `${year}-${pad(month)}`;
const dayKey = (year: number, month: number, day: number) => `${monthKey(year, month)}-${pad(day)}`;
const round = (n: number, digits = 2) => Math.round(n * 10 ** digits) / 10 ** digits;
const roundOrNull = (n: number | null, digits = 2) => (n === null ? null : round(n, digits));

export function parseMonth(month: string): [number, number] {
  const [y, m] = month.split('-').map(Number);
  return [y, m];
}

export function addMonths(year: number, month: number, n: number): [number, number] {
  const index = year * 12 + (month - 1) + n;
  return [Math.floor(index / 12), (index % 12) + 1];
}

// Le tarif valable un jour donné ; avant le premier tarif connu, on prend le premier.
export function tariffAt(tariffs: Tariff[], day: string): Tariff | null {
  let found: Tariff | null = null;
  for (const t of tariffs) if (t.validFrom <= day && (!found || t.validFrom > found.validFrom)) found = t;
  return found ?? [...tariffs].sort((a, b) => a.validFrom.localeCompare(b.validFrom))[0] ?? null;
}

// Conso de base d'un mois (sans chauffage) : celle du mois le plus bas du profil.
export function baseMonthKwh(settings: Settings): number {
  const total = settings.profile.reduce((s, v) => s + v, 0);
  return total > 0 ? (settings.annualKwh * Math.min(...settings.profile)) / total : 0;
}

export function monthEstimateKwh(settings: Settings, month: number): number {
  const total = settings.profile.reduce((s, v) => s + v, 0);
  return total > 0 ? (settings.annualKwh * (settings.profile[month - 1] ?? 0)) / total : 0;
}

function energyCost(kwh: number, kwhOffpeak: number | null, t: Tariff): number {
  if (t.priceKwhOffpeak === null || kwhOffpeak === null) return kwh * t.priceKwh;
  const off = Math.min(kwhOffpeak, kwh);
  return (kwh - off) * t.priceKwh + off * t.priceKwhOffpeak;
}

type Context = { byDay: Map<string, Reading>; tariffs: Tariff[]; settings: Settings; offShare: number };

// Chiffres d'un mois : le réel, et l'estimation sur les seuls jours relevés (prorata).
function monthStats(ctx: Context, year: number, month: number) {
  const dim = daysIn(year, month);
  const estDayKwh = monthEstimateKwh(ctx.settings, month) / dim;
  const baseDayKwh = ctx.settings.heating ? Math.min(baseMonthKwh(ctx.settings) / dim, estDayKwh) : 0;
  const priced = ctx.tariffs.length > 0;
  let kwh = 0, off = 0, hasOff = false, days = 0, tracked = 0, lastDay: string | null = null;
  let energy = 0, sub = 0, estEnergyToDate = 0, estEnergyAll = 0, subAll = 0, baseEnergyToDate = 0, baseEnergyAll = 0;

  for (let d = 1; d <= dim; d++) {
    const day = dayKey(year, month, d);
    if (ctx.settings.trackingStart && day < ctx.settings.trackingStart) continue;
    tracked++;
    const t = tariffAt(ctx.tariffs, day);
    const daySub = t ? t.subscriptionMonth / dim : 0;
    const estEnergy = t ? energyCost(estDayKwh, estDayKwh * ctx.offShare, t) : 0;
    const baseEnergy = t ? energyCost(baseDayKwh, baseDayKwh * ctx.offShare, t) : 0;
    estEnergyAll += estEnergy;
    baseEnergyAll += baseEnergy;
    subAll += daySub;
    const r = ctx.byDay.get(day);
    if (!r) continue;
    days++;
    lastDay = day;
    kwh += r.kwh;
    if (r.kwhOffpeak !== null) {
      off += r.kwhOffpeak;
      hasOff = true;
    }
    if (t) energy += energyCost(r.kwh, r.kwhOffpeak, t);
    sub += daySub;
    estEnergyToDate += estEnergy;
    baseEnergyToDate += baseEnergy;
  }

  const estKwhToDate = estDayKwh * days;
  return {
    stats: {
      month: monthKey(year, month),
      daysInMonth: dim,
      daysTracked: tracked,
      daysWithData: days,
      lastDay,
      kwh: days ? round(kwh, 1) : null,
      kwhOffpeak: hasOff ? round(off, 1) : null,
      cost: days && priced ? round(energy + sub) : null,
      estKwh: round(estDayKwh * tracked, 1),
      estCost: priced ? round(estEnergyAll + subAll) : null,
      estKwhToDate: round(estKwhToDate, 1),
      estCostToDate: priced ? round(estEnergyToDate + sub) : null,
      gapPct: days && estKwhToDate > 0 ? round((kwh / estKwhToDate - 1) * 100, 1) : null,
    } satisfies MonthStats,
    raw: { kwh, energy, sub, estKwhToDate, estEnergyToDate, estEnergyAll, subAll, days, baseKwhToDate: baseDayKwh * days, baseEnergyToDate, baseEnergyAll },
  };
}

// Le début de l'année de contrat qui contient ce mois.
export function contractStart(year: number, month: number, startMonth: number): [number, number] {
  return [month >= startMonth ? year : year - 1, startMonth];
}

export function summarize(input: { readings: Reading[]; tariffs: Tariff[]; settings: Settings; month: string; today: string }) {
  const { readings, tariffs, settings, today } = input;
  const [y, m] = parseMonth(input.month);
  const [sy, sm] = contractStart(y, m, settings.contractStartMonth);
  const [ey, em] = addMonths(sy, sm, 11);
  const start = dayKey(sy, sm, 1);
  const end = dayKey(ey, em, daysIn(ey, em));

  const inYear = readings.filter(r => r.day >= start && r.day <= end);
  const withOff = inYear.filter(r => r.kwhOffpeak !== null);
  const offTotal = withOff.reduce((s, r) => s + r.kwh, 0);
  const offShare = offTotal > 0 ? withOff.reduce((s, r) => s + (r.kwhOffpeak ?? 0), 0) / offTotal : 0;
  const ctx: Context = { byDay: new Map(inYear.map(r => [r.day, r])), tariffs, settings, offShare };

  const months = Array.from({ length: 12 }, (_, i) => monthStats(ctx, ...addMonths(sy, sm, i)));
  const selected = months.find(x => x.stats.month === input.month)!;
  const sum = (pick: (raw: (typeof months)[number]['raw']) => number) => months.reduce((s, x) => s + pick(x.raw), 0);

  const priced = tariffs.length > 0;
  const kwh = sum(r => r.kwh);
  const estKwhToDate = sum(r => r.estKwhToDate);
  const cost = sum(r => r.energy) + sum(r => r.sub);
  const estEnergyToDate = sum(r => r.estEnergyToDate);
  const subToDate = sum(r => r.sub);
  const estEnergyYear = sum(r => r.estEnergyAll);
  const subYear = sum(r => r.subAll);
  const trend = estKwhToDate > 0 ? kwh / estKwhToDate : 1;
  const hasData = sum(r => r.days) > 0;

  // Reste de l'année : l'estimation corrigée de l'écart constaté. Pour le chauffage, l'écart ne porte que
  // sur la part chauffage : la conso de base (eau chaude, cuisine) des mois restants reste celle estimée.
  const restEnergy = estEnergyYear - estEnergyToDate;
  let rest = restEnergy * trend;
  if (settings.heating) {
    const baseKwhToDate = sum(r => r.baseKwhToDate);
    const heatEstToDate = estKwhToDate - baseKwhToDate;
    const heatTrend = heatEstToDate > 0 ? Math.max(0, (kwh - baseKwhToDate) / heatEstToDate) : trend;
    const restBase = sum(r => r.baseEnergyAll) - sum(r => r.baseEnergyToDate);
    rest = restBase + (restEnergy - restBase) * heatTrend;
  }
  const projection = priced && hasData ? cost + rest + (subYear - subToDate) : null;
  const installment = settings.monthlyInstallment;
  const monthsStarted = months.filter(x => `${x.stats.month}-01` <= today).length;

  const year: YearStats = {
    start,
    end,
    lastDay: months.reduce<string | null>((last, x) => x.stats.lastDay ?? last, null),
    kwh: round(kwh, 1),
    cost: priced && hasData ? round(cost) : null,
    estKwhToDate: round(estKwhToDate, 1),
    estCostToDate: priced && hasData ? round(estEnergyToDate + subToDate) : null,
    estCostYear: priced ? round(estEnergyYear + subYear) : null,
    installment,
    monthsStarted,
    paid: installment !== null ? round(installment * monthsStarted) : null,
    projection: roundOrNull(projection),
    regul: installment !== null && projection !== null ? round(projection - installment * 12) : null,
    gapPct: hasData && estKwhToDate > 0 ? round((trend - 1) * 100, 1) : null,
  };

  return { month: selected.stats, year, months: months.map(x => x.stats) };
}

// Profil réel d'une année de contrat complète (en %, de janvier à décembre), ou null s'il manque des mois.
export function profileFrom(readings: Reading[], startYear: number, startMonth: number): number[] | null {
  const totals = Array(12).fill(0);
  for (let i = 0; i < 12; i++) {
    const [y, m] = addMonths(startYear, startMonth, i);
    const prefix = monthKey(y, m);
    const days = readings.filter(r => r.day.startsWith(prefix));
    if (days.length < daysIn(y, m) - 3) return null;
    totals[m - 1] = days.reduce((s, r) => s + r.kwh, 0);
  }
  const total = totals.reduce((s, v) => s + v, 0);
  return total > 0 ? totals.map(v => round((v / total) * 100, 1)) : null;
}

// Contrat bi-énergie : une seule mensualité, donc une seule régularisation pour le gaz et l'électricité.
export function combine(gas: YearStats, elec: YearStats, installment: number) {
  const projection = gas.projection !== null && elec.projection !== null ? round(gas.projection + elec.projection) : null;
  return {
    installment,
    paid: round(installment * Math.max(gas.monthsStarted, elec.monthsStarted)),
    cost: gas.cost !== null && elec.cost !== null ? round(gas.cost + elec.cost) : null,
    estCostToDate: gas.estCostToDate !== null && elec.estCostToDate !== null ? round(gas.estCostToDate + elec.estCostToDate) : null,
    projection,
    regul: projection !== null ? round(projection - installment * 12) : null,
    parts: { gas: gas.projection, elec: elec.projection },
  };
}
export type Combined = ReturnType<typeof combine>;

// Conso des 365 derniers jours relevés, ramenée à un an ; null s'il manque plus d'un mois.
export function lastYearKwh(readings: Reading[]): number | null {
  if (readings.length < 330) return null;
  return Math.round((readings.reduce((s, r) => s + r.kwh, 0) * 365) / readings.length);
}

// Pastille sur l'éclair : mois en cours nettement au-dessus de l'estimation, ou régul notable.
export function needsAttention(summary: ReturnType<typeof summarize>, combined?: Combined | null): boolean {
  return (summary.month.gapPct ?? 0) >= 10 || (summary.year.regul ?? 0) >= 50 || (combined?.regul ?? 0) >= 50;
}
