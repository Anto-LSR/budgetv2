import { describe, expect, it } from 'vitest';
import { combine, contractStart, daysIn, lastYearKwh, profileFrom, Reading, Settings, summarize, Tariff, tariffAt } from './energy';

const flat: Settings = { annualKwh: 1200, monthlyInstallment: null, contractStartMonth: 9, profile: Array(12).fill(1) };
const gas: Tariff = { validFrom: '2026-01-01', priceKwh: 0.1788, priceKwhOffpeak: null, subscriptionMonth: 10 };

function days(from: string, count: number, kwh: number, kwhOffpeak: number | null = null): Reading[] {
  const start = new Date(`${from}T00:00:00Z`);
  return Array.from({ length: count }, (_, i) => ({
    day: new Date(start.getTime() + i * 86_400_000).toISOString().slice(0, 10),
    kwh,
    kwhOffpeak,
  }));
}

describe('tarifs', () => {
  it('prend le tarif valable le jour donné', () => {
    const tariffs = [gas, { ...gas, validFrom: '2026-12-15', priceKwh: 0.2 }];
    expect(tariffAt(tariffs, '2026-12-14')?.priceKwh).toBe(0.1788);
    expect(tariffAt(tariffs, '2026-12-15')?.priceKwh).toBe(0.2);
    expect(tariffAt(tariffs, '2025-06-01')?.priceKwh).toBe(0.1788); // avant le premier : le premier
  });
});

describe('année de contrat', () => {
  it('commence au mois de début du contrat, cette année ou la précédente', () => {
    expect(contractStart(2026, 12, 9)).toEqual([2026, 9]);
    expect(contractStart(2027, 3, 9)).toEqual([2026, 9]);
    expect(contractStart(2026, 9, 9)).toEqual([2026, 9]);
  });
});

describe('mois en cours', () => {
  it("compare au prorata des jours relevés, pas au mois entier", () => {
    const s = summarize({ readings: days('2026-12-01', 10, 5), tariffs: [gas], settings: flat, month: '2026-12', today: '2026-12-11' });
    expect(s.month.kwh).toBe(50);
    expect(s.month.estKwh).toBe(100);
    expect(s.month.estKwhToDate).toBeCloseTo((100 / 31) * 10, 1);
    expect(s.month.gapPct).toBeCloseTo((50 / ((100 / 31) * 10) - 1) * 100, 1);
    // 50 kWh à 0,1788 € + 10 jours d'abonnement sur 31
    expect(s.month.cost).toBeCloseTo(50 * 0.1788 + (10 * 10) / 31, 2);
    expect(s.month.lastDay).toBe('2026-12-10');
  });

  it('chiffre chaque jour avec son tarif', () => {
    const tariffs = [gas, { ...gas, validFrom: '2026-12-06', priceKwh: 0.3 }];
    const s = summarize({ readings: days('2026-12-01', 10, 10), tariffs, settings: flat, month: '2026-12', today: '2026-12-11' });
    expect(s.month.cost).toBeCloseTo(50 * 0.1788 + 50 * 0.3 + (10 * 10) / 31, 2);
  });

  it('sépare heures pleines et creuses quand le tarif le prévoit', () => {
    const hphc: Tariff = { validFrom: '2026-01-01', priceKwh: 0.27, priceKwhOffpeak: 0.2, subscriptionMonth: 0 };
    const s = summarize({ readings: days('2026-12-01', 2, 10, 4), tariffs: [hphc], settings: flat, month: '2026-12', today: '2026-12-03' });
    expect(s.month.kwhOffpeak).toBe(8);
    expect(s.month.cost).toBeCloseTo(2 * (6 * 0.27 + 4 * 0.2), 2);
  });

  it("ne chiffre rien sans tarif, sans planter", () => {
    const s = summarize({ readings: days('2026-12-01', 3, 5), tariffs: [], settings: flat, month: '2026-12', today: '2026-12-04' });
    expect(s.month.kwh).toBe(15);
    expect(s.month.cost).toBeNull();
    expect(s.year.regul).toBeNull();
  });
});

describe('cumul et régularisation', () => {
  it("donne une régul nulle si la conso suit l'estimation et que les mensualités couvrent le coût estimé", () => {
    const settings: Settings = { ...flat, contractStartMonth: 1 };
    const readings: Reading[] = [];
    for (let m = 1; m <= 12; m++) readings.push(...days(`2026-${String(m).padStart(2, '0')}-01`, daysIn(2026, m), 100 / daysIn(2026, m)));
    const year = summarize({ readings, tariffs: [gas], settings, month: '2026-12', today: '2026-12-31' }).year;
    const estimated = 1200 * 0.1788 + 12 * 10;
    expect(year.estCostYear).toBeCloseTo(estimated, 1);
    const withInstallment = summarize({ readings, tariffs: [gas], settings: { ...settings, monthlyInstallment: estimated / 12 }, month: '2026-12', today: '2026-12-31' }).year;
    expect(withInstallment.regul).toBeCloseTo(0, 1);
    expect(withInstallment.paid).toBeCloseTo(estimated, 1);
  });

  it("projette l'écart constaté sur le reste de l'année", () => {
    // Septembre consommé 20 % au-dessus de l'estimation (100 kWh/mois prévus).
    const settings: Settings = { ...flat, monthlyInstallment: 30 };
    const s = summarize({ readings: days('2026-09-01', 30, 4), tariffs: [gas], settings, month: '2026-09', today: '2026-10-01' });
    expect(s.year.gapPct).toBeCloseTo(20, 1);
    const projection = 120 * 0.1788 + 10 + 1100 * 1.2 * 0.1788 + 11 * 10;
    expect(s.year.projection).toBeCloseTo(projection, 1);
    expect(s.year.regul).toBeCloseTo(projection - 360, 1);
    expect(s.year.paid).toBe(60); // septembre et octobre ont commencé
  });
});

describe("profil de l'an passé", () => {
  it('ne renvoie rien si des mois manquent', () => {
    expect(profileFrom(days('2025-09-01', 100, 3), 2025, 9)).toBeNull();
  });

  it('donne la part de chaque mois, de janvier à décembre', () => {
    const profile = profileFrom(days('2025-09-01', 365, 3), 2025, 9)!;
    expect(profile).toHaveLength(12);
    expect(profile[1]).toBeCloseTo((28 / 365) * 100, 1); // février
    expect(profile.reduce((s, v) => s + v, 0)).toBeCloseTo(100, 0);
  });
});

describe('conso des 12 derniers mois', () => {
  it('ramène les jours relevés à un an', () => {
    expect(lastYearKwh(days('2025-12-01', 360, 10))).toBe(3650);
  });
  it("ne propose rien s'il manque plus d'un mois", () => {
    expect(lastYearKwh(days('2026-06-01', 200, 10))).toBeNull();
  });
});

describe('mensualité commune gaz + électricité', () => {
  it('fait une seule régul sur la somme des deux projections', () => {
    const settings: Settings = { ...flat, contractStartMonth: 11 };
    const gasYear = summarize({ readings: days('2026-11-01', 30, 4), tariffs: [gas], settings, month: '2026-11', today: '2026-12-10' }).year;
    const elecTariff: Tariff = { validFrom: '2026-01-01', priceKwh: 0.2142, priceKwhOffpeak: 0.1589, subscriptionMonth: 15.86 };
    const elecYear = summarize({ readings: days('2026-11-01', 30, 3, 1), tariffs: [elecTariff], settings, month: '2026-11', today: '2026-12-10' }).year;
    const c = combine(gasYear, elecYear, 105);
    expect(c.projection).toBeCloseTo(gasYear.projection! + elecYear.projection!, 2);
    expect(c.regul).toBeCloseTo(c.projection! - 105 * 12, 2);
    expect(c.paid).toBe(210); // novembre et décembre ont commencé
    expect(gasYear.regul).toBeNull(); // pas de mensualité propre au gaz
  });
});

describe('début du suivi (emménagement)', () => {
  const nov: Settings = { ...flat, contractStartMonth: 11, trackingStart: '2026-11-06' };
  const readings = [...days('2026-11-01', 5, 1), ...days('2026-11-06', 25, 20)];

  it('ignore les jours avant, dans le réel comme dans l’estimation', () => {
    const s = summarize({ readings, tariffs: [gas], settings: nov, month: '2026-11', today: '2026-12-10' });
    expect(s.month.daysTracked).toBe(25);
    expect(s.month.daysWithData).toBe(25);
    expect(s.month.kwh).toBe(500);
    expect(s.month.estKwh).toBeCloseTo((100 / 30) * 25, 1);
    expect(s.month.estKwhToDate).toBeCloseTo((100 / 30) * 25, 1);
    // 25 jours d'abonnement sur 30
    expect(s.month.cost).toBeCloseTo(500 * 0.1788 + (25 * 10) / 30, 2);
  });

  it('ne projette rien sur les jours d’avant', () => {
    const all = summarize({ readings: days('2026-11-06', 25, 100 / 30), tariffs: [gas], settings: { ...nov, monthlyInstallment: 0 }, month: '2026-11', today: '2026-12-01' });
    // Pile dans l'estimation : la projection vaut l'estimation de l'année moins les 5 jours d'avant.
    expect(all.year.gapPct).toBeCloseTo(0, 1);
    expect(all.year.projection).toBeCloseTo(all.year.estCostYear!, 1);
    expect(all.year.estCostYear).toBeCloseTo((1200 - (100 / 30) * 5) * 0.1788 + 120 - (5 * 10) / 30, 1);
  });
});

describe('chauffage', () => {
  // Janvier à décembre ; le mois le plus bas (2 %) donne la conso de base, sans chauffage.
  const profile = [16, 14, 11, 8, 5, 2, 2, 2, 4, 8, 13, 15];
  const heat: Settings = { annualKwh: 3000, monthlyInstallment: 0, contractStartMonth: 11, profile, heating: true };
  const nov = (3000 * 13) / 100; // estimation de novembre
  const base = (3000 * 2) / 100; // base mensuelle
  // Novembre consommé : base + deux fois le chauffage prévu.
  const readings = days('2026-11-01', 30, (base + 2 * (nov - base)) / 30);

  it("n'applique l'écart qu'à la part chauffage des mois restants", () => {
    const s = summarize({ readings, tariffs: [gas], settings: heat, month: '2026-11', today: '2026-12-01' });
    const restKwh = 3000 - nov;
    const restBase = base * 11;
    const expected = (base + 2 * (nov - base)) * 0.1788 + (restBase + 2 * (restKwh - restBase)) * 0.1788 + 120;
    expect(s.year.projection).toBeCloseTo(expected, 1);
  });

  it("sans chauffage, l'écart s'applique à tout le reste de l'année", () => {
    const s = summarize({ readings, tariffs: [gas], settings: { ...heat, heating: false }, month: '2026-11', today: '2026-12-01' });
    const trend = (base + 2 * (nov - base)) / nov;
    expect(s.year.projection).toBeCloseTo((base + 2 * (nov - base)) * 0.1788 + (3000 - nov) * trend * 0.1788 + 120, 1);
  });
});
