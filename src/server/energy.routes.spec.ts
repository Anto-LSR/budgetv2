import express from 'express';
import { AddressInfo } from 'node:net';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

// Pas de base ni de Firebase : le foyer de la personne connectée est simulé.
const state = vi.hoisted(() => ({ household: 'foyer-a' as string | null, queries: [] as string[] }));

vi.mock('./household.routes', () => ({
  requireHousehold: async () => {
    if (!state.household) throw Object.assign(new Error('Aucun foyer choisi'), { status: 404 });
    return state.household;
  },
}));
vi.mock('./db', () => ({
  rows: async (sql: string) => {
    state.queries.push(sql);
    return [];
  },
}));

const { energyRoutes } = await import('./energy.routes');

let base = '';
const server = express()
  .use(express.json())
  .use(energyRoutes)
  .use((error: any, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
    res.status(error.status || 500).json({ error: error.message });
  })
  .listen(0);

beforeAll(() => {
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});
afterAll(() => server.close());
beforeEach(() => {
  process.env['ENERGY_GROUP_ID'] = 'foyer-a';
  state.household = 'foyer-a';
  state.queries = [];
});

describe('accès au suivi énergie', () => {
  it('répond au foyer désigné', async () => {
    const res = await fetch(`${base}/household/energy?energy=gas&month=2026-12`);
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.energy).toBe('gas');
    expect(body.configured).toBe(false);
    expect(body.months).toHaveLength(12);
  });

  it("n'existe pas pour un autre foyer, sans toucher à la base", async () => {
    state.household = 'foyer-b';
    for (const url of ['/household/energy?energy=gas', '/household/energy/status', '/household/energy/settings?energy=elec']) {
      expect((await fetch(base + url)).status).toBe(404);
    }
    const put = await fetch(`${base}/household/energy/settings`, { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: '{}' });
    expect(put.status).toBe(404);
    expect(state.queries).toEqual([]);
  });

  it("n'existe pour personne si ENERGY_GROUP_ID n'est pas réglé", async () => {
    delete process.env['ENERGY_GROUP_ID'];
    expect((await fetch(`${base}/household/energy/status`)).status).toBe(404);
  });

  it('refuse une énergie ou un tarif invalides', async () => {
    expect((await fetch(`${base}/household/energy?energy=fioul`)).status).toBe(400);
    const res = await fetch(`${base}/household/energy/tariffs`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ energy: 'gas', validFrom: '2026-13-01', priceKwh: 0.1788, subscriptionMonth: 10 }),
    });
    expect(res.status).toBe(400);
  });
});
