import { Request, Response, Router } from 'express';
import { randomUUID } from 'node:crypto';
import { rows } from './db';
import {
  addMonths, combine, contractStart, DEFAULT_PROFILES, Energy, ENERGIES, energyEnabled, lastYearKwh, needsAttention, parseMonth, profileFrom, Reading, Settings,
  summarize, Tariff,
} from './energy';
import { requireHousehold } from './household.routes';
import { HttpError, num, param } from './http';

export const energyRoutes = Router();

// Pour tous les autres foyers, ces routes n'existent pas.
async function requireEnergy(res: Response): Promise<string> {
  const groupId = await requireHousehold(res).catch(() => undefined);
  if (!energyEnabled(groupId)) throw new HttpError(404, 'Route inconnue');
  return groupId!;
}

const pad = (n: number) => String(n).padStart(2, '0');
const localDay = (d = new Date()) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const ISO_DAY = /^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/;

function energyOf(value: unknown): Energy {
  if (!ENERGIES.includes(value as Energy)) throw new HttpError(400, 'Champ invalide : energy');
  return value as Energy;
}

function monthOf(value: unknown): string {
  if (value === undefined) return localDay().slice(0, 7);
  if (typeof value !== 'string' || !/^\d{4}-(0[1-9]|1[0-2])$/.test(value)) throw new HttpError(400, 'Champ invalide : month');
  return value;
}

function bounded(value: unknown, field: string, min: number, max: number): number {
  const n = num(value, field);
  if (n < min || n > max) throw new HttpError(400, `Champ invalide : ${field}`);
  return n;
}

async function loadSettings(groupId: string, energy: Energy): Promise<Settings & { saved: boolean }> {
  const [row] = await rows(
    'SELECT annual_kwh, monthly_installment, contract_start_month, profile FROM energy_settings WHERE group_id = ? AND energy = ?',
    [groupId, energy],
  );
  if (!row) return { annualKwh: 0, monthlyInstallment: null, contractStartMonth: 1, profile: DEFAULT_PROFILES[energy], saved: false };
  return {
    annualKwh: Number(row.annual_kwh),
    monthlyInstallment: row.monthly_installment === null ? null : Number(row.monthly_installment),
    contractStartMonth: row.contract_start_month,
    profile: JSON.parse(row.profile),
    saved: true,
  };
}

async function loadTariffs(groupId: string, energy: Energy): Promise<(Tariff & { id: string })[]> {
  const list = await rows(
    `SELECT id, DATE_FORMAT(valid_from, '%Y-%m-%d') AS validFrom, price_kwh AS priceKwh,
            price_kwh_offpeak AS priceKwhOffpeak, subscription_month AS subscriptionMonth
     FROM energy_tariffs WHERE group_id = ? AND energy = ? ORDER BY valid_from DESC`,
    [groupId, energy],
  );
  return list.map(t => ({
    ...t,
    priceKwh: Number(t.priceKwh),
    priceKwhOffpeak: t.priceKwhOffpeak === null ? null : Number(t.priceKwhOffpeak),
    subscriptionMonth: Number(t.subscriptionMonth),
  }));
}

async function loadReadings(groupId: string, energy: Energy, from: string, to: string): Promise<Reading[]> {
  const list = await rows(
    `SELECT DATE_FORMAT(day, '%Y-%m-%d') AS day, kwh, kwh_offpeak AS kwhOffpeak
     FROM energy_readings WHERE group_id = ? AND energy = ? AND day BETWEEN ? AND ? ORDER BY day`,
    [groupId, energy, from, to],
  );
  return list.map(r => ({ day: r.day, kwh: Number(r.kwh), kwhOffpeak: r.kwhOffpeak === null ? null : Number(r.kwhOffpeak) }));
}

// Réglages communs aux deux énergies : mensualité commune (null si chaque énergie a la sienne)
// et premier jour suivi (null : tous les jours comptent).
type Household = { shared: number | null; trackingStart: string | null };
async function householdSettings(groupId: string): Promise<Household> {
  const [row] = await rows(
    `SELECT shared_installment, DATE_FORMAT(tracking_start, '%Y-%m-%d') AS tracking_start FROM energy_household WHERE group_id = ?`,
    [groupId],
  );
  return {
    shared: row?.shared_installment == null ? null : Number(row.shared_installment),
    trackingStart: row?.tracking_start ?? null,
  };
}

async function summaryFor(groupId: string, energy: Energy, month: string, household: Household) {
  const shared = household.shared;
  // Ici le gaz chauffe le logement ; l'électricité non.
  const settings = { ...(await loadSettings(groupId, energy)), trackingStart: household.trackingStart, heating: energy === 'gas' };
  // Avec une mensualité commune, la régul se calcule sur les deux énergies ensemble (voir combinedFor).
  if (shared !== null) settings.monthlyInstallment = null;
  const [y, m] = parseMonth(month);
  const [sy, sm] = contractStart(y, m, settings.contractStartMonth);
  const [ey, em] = addMonths(sy, sm, 12);
  const readings = await loadReadings(groupId, energy, `${sy}-${pad(sm)}-01`, `${ey}-${pad(em)}-01`);
  const tariffs = await loadTariffs(groupId, energy);
  return { settings, tariffs, summary: summarize({ readings, tariffs, settings, month, today: localDay() }) };
}

type Loaded = Awaited<ReturnType<typeof summaryFor>>;

function combinedOf(gas: Loaded, elec: Loaded, shared: number | null) {
  if (shared === null || !gas.settings.saved || !elec.settings.saved) return null;
  return combine(gas.summary.year, elec.summary.year, shared);
}

// Pastille de l'éclair dans l'en-tête du Foyer.
energyRoutes.get('/household/energy/status', async (_req, res) => {
  const groupId = await requireEnergy(res);
  const household = await householdSettings(groupId);
  const month = localDay().slice(0, 7);
  const gas = await summaryFor(groupId, 'gas', month, household);
  const elec = await summaryFor(groupId, 'elec', month, household);
  const combined = combinedOf(gas, elec, household.shared);
  const attention = [gas, elec].some(e => e.settings.saved && needsAttention(e.summary, combined));
  res.json({ attention });
});

energyRoutes.get('/household/energy', async (req, res) => {
  const groupId = await requireEnergy(res);
  const energy = energyOf(req.query['energy']);
  const month = monthOf(req.query['month']);
  const household = await householdSettings(groupId);
  const shared = household.shared;
  const loaded = await summaryFor(groupId, energy, month, household);
  const { settings, tariffs, summary } = loaded;
  let combined = null;
  if (shared !== null) {
    const other = await summaryFor(groupId, energy === 'gas' ? 'elec' : 'gas', month, household);
    combined = energy === 'gas' ? combinedOf(loaded, other, shared) : combinedOf(other, loaded, shared);
  }
  const [lastRun] = await rows(
    `SELECT DATE_FORMAT(run_date, '%Y-%m-%d') AS runDate, started_at AS startedAt, status, message
     FROM energy_fetch_runs WHERE energy = ? ORDER BY run_date DESC LIMIT 1`,
    [energy],
  );
  const current = tariffAtToday(tariffs);
  res.json({
    energy,
    configured: settings.saved && settings.annualKwh > 0,
    hasTariff: tariffs.length > 0,
    offpeak: current?.priceKwhOffpeak != null,
    tariff: current,
    lastRun: lastRun ?? null,
    sharedInstallment: shared,
    trackingStart: household.trackingStart,
    combined,
    ...summary,
  });
});

function tariffAtToday(tariffs: Tariff[]) {
  const today = localDay();
  return tariffs.find(t => t.validFrom <= today) ?? tariffs[tariffs.length - 1] ?? null;
}

energyRoutes.get('/household/energy/settings', async (req, res) => {
  const groupId = await requireEnergy(res);
  const energy = energyOf(req.query['energy']);
  const settings = await loadSettings(groupId, energy);
  // « Comme l'an passé » : le profil réel de la dernière année de contrat complète, s'il existe.
  const today = localDay();
  const [ty, tm] = parseMonth(today.slice(0, 7));
  const [sy, sm] = addMonths(...contractStart(ty, tm, settings.contractStartMonth), -12);
  const [ey, em] = addMonths(sy, sm, 12);
  const previous = await loadReadings(groupId, energy, `${sy}-${pad(sm)}-01`, `${ey}-${pad(em)}-01`);
  const yearAgo = new Date();
  yearAgo.setDate(yearAgo.getDate() - 365);
  const recent = await loadReadings(groupId, energy, localDay(yearAgo), today);
  const household = await householdSettings(groupId);
  res.json({
    energy,
    annualKwh: settings.annualKwh,
    monthlyInstallment: settings.monthlyInstallment,
    contractStartMonth: settings.contractStartMonth,
    profile: settings.profile,
    defaultProfile: DEFAULT_PROFILES[energy],
    lastYearProfile: profileFrom(previous, sy, sm),
    lastYearKwh: lastYearKwh(recent),
    sharedInstallment: household.shared,
    trackingStart: household.trackingStart,
    tariffs: await loadTariffs(groupId, energy),
  });
});

energyRoutes.put('/household/energy/settings', async (req, res) => {
  const groupId = await requireEnergy(res);
  const body = req.body ?? {};
  const energy = energyOf(body.energy);
  const profile = body.profile;
  if (!Array.isArray(profile) || profile.length !== 12) throw new HttpError(400, 'Champ invalide : profile');
  const parts = profile.map((v: unknown) => bounded(v, 'profile', 0, 100));
  if (parts.reduce((s: number, v: number) => s + v, 0) <= 0) throw new HttpError(400, 'Le profil est vide');
  const record = {
    group_id: groupId,
    energy,
    annual_kwh: bounded(body.annualKwh, 'annualKwh', 0, 1_000_000),
    monthly_installment: body.monthlyInstallment === null || body.monthlyInstallment === ''
      ? null
      : bounded(body.monthlyInstallment, 'monthlyInstallment', 0, 100_000),
    contract_start_month: Math.round(bounded(body.contractStartMonth, 'contractStartMonth', 1, 12)),
    profile: JSON.stringify(parts),
  };
  await rows('INSERT INTO energy_settings SET ? ON DUPLICATE KEY UPDATE ?', [record, record]);
  res.status(204).end();
});

// Mensualité commune gaz + électricité (null pour revenir à une mensualité par énergie).
energyRoutes.put('/household/energy/shared', async (req, res) => {
  const groupId = await requireEnergy(res);
  const value = req.body?.monthlyInstallment;
  const shared = value === null || value === undefined || value === '' ? null : bounded(value, 'monthlyInstallment', 0, 100_000);
  await rows('INSERT INTO energy_household (group_id, shared_installment) VALUES (?, ?) ON DUPLICATE KEY UPDATE shared_installment = ?', [
    groupId, shared, shared,
  ]);
  res.status(204).end();
});

// Premier jour suivi, commun au gaz et à l'électricité (null : tous les jours comptent).
energyRoutes.put('/household/energy/start', async (req, res) => {
  const groupId = await requireEnergy(res);
  const value = req.body?.trackingStart;
  const start = value === null || value === undefined || value === '' ? null : value;
  if (start !== null && (typeof start !== 'string' || !ISO_DAY.test(start))) throw new HttpError(400, 'Champ invalide : trackingStart');
  await rows('INSERT INTO energy_household (group_id, tracking_start) VALUES (?, ?) ON DUPLICATE KEY UPDATE tracking_start = ?', [
    groupId, start, start,
  ]);
  res.status(204).end();
});

// Un nouveau tarif à une date déjà connue remplace l'ancien.
energyRoutes.post('/household/energy/tariffs', async (req, res) => {
  const groupId = await requireEnergy(res);
  const body = req.body ?? {};
  if (typeof body.validFrom !== 'string' || !ISO_DAY.test(body.validFrom)) throw new HttpError(400, 'Champ invalide : validFrom');
  const offpeak = body.priceKwhOffpeak === null || body.priceKwhOffpeak === undefined || body.priceKwhOffpeak === ''
    ? null
    : bounded(body.priceKwhOffpeak, 'priceKwhOffpeak', 0, 10);
  const values = {
    price_kwh: bounded(body.priceKwh, 'priceKwh', 0, 10),
    price_kwh_offpeak: offpeak,
    subscription_month: bounded(body.subscriptionMonth, 'subscriptionMonth', 0, 1000),
  };
  await rows('INSERT INTO energy_tariffs SET ? ON DUPLICATE KEY UPDATE ?', [
    { id: randomUUID(), group_id: groupId, energy: energyOf(body.energy), valid_from: body.validFrom, ...values },
    values,
  ]);
  res.status(204).end();
});

energyRoutes.delete('/household/energy/tariffs/:id', async (req: Request, res) => {
  const groupId = await requireEnergy(res);
  await rows('DELETE FROM energy_tariffs WHERE id = ? AND group_id = ?', [param(req, 'id'), groupId]);
  res.status(204).end();
});
