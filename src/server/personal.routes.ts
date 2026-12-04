import { Router } from 'express';
import { randomUUID } from 'node:crypto';
import { rows, transaction } from './db';
import { date, entryType, HttpError, num, param, text, uid } from './http';

export const personalRoutes = Router();

// Chaque requête est filtrée sur l'utilisateur du jeton : le client ne choisit jamais le userId.

type Field = { column: string; parse: (value: unknown) => unknown; fallback?: unknown };
type Fields = Record<string, Field>;

const str = (column: string, name: string, fallback?: string): Field => ({ column, fallback, parse: v => text(v, name) });
const bool = (column: string): Field => ({ column, fallback: false, parse: v => v === true });
const amount: Field = { column: 'amount', parse: v => num(v, 'amount') };

const categoryFields: Fields = {
  name: str('name', 'name'),
  icon: str('icon', 'icon', ''),
  color: str('color', 'color', ''),
  isSystem: bool('is_system'),
};
const expenseFields: Fields = {
  amount,
  description: str('description', 'description', ''),
  date: { column: 'date', parse: v => date(v, 'date') },
  categoryId: str('category_id', 'categoryId', ''),
  isFixedCharge: bool('is_fixed_charge'),
  type: { column: 'type', fallback: 'expense', parse: v => entryType(v, 'income') },
};
const chargeFields: Fields = {
  amount,
  description: str('description', 'description', ''),
  categoryId: str('category_id', 'categoryId', ''),
};
const subscriptionFields: Fields = { ...chargeFields, isPaused: bool('is_paused') };

const selectList = (fields: Fields) =>
  ['id', 'user_id AS userId', ...Object.entries(fields).map(([key, f]) => `\`${f.column}\` AS \`${key}\``)].join(', ');

const toBooleans = (list: any[]) =>
  list.map(row => {
    for (const key of ['isSystem', 'isFixedCharge', 'isPaused']) if (key in row) row[key] = !!row[key];
    return row;
  });

async function insert(table: string, fields: Fields, userId: string, body: any) {
  const id = randomUUID();
  const record: Record<string, unknown> = { id, user_id: userId };
  for (const [key, f] of Object.entries(fields)) record[f.column] = f.parse(body?.[key] ?? f.fallback);
  await rows(`INSERT INTO ${table} SET ?`, [record]);
  return { id };
}

function resource(path: string, table: string, fields: Fields, updatable: boolean) {
  personalRoutes.post(path, async (req, res) => {
    res.status(201).json(await insert(table, fields, uid(res), req.body));
  });

  personalRoutes.delete(`${path}/:id`, async (req, res) => {
    await rows(`DELETE FROM ${table} WHERE id = ? AND user_id = ?`, [param(req, 'id'), uid(res)]);
    res.status(204).end();
  });

  if (!updatable) return;
  personalRoutes.patch(`${path}/:id`, async (req, res) => {
    const changes: Record<string, unknown> = {};
    for (const [key, f] of Object.entries(fields)) {
      if (req.body?.[key] !== undefined) changes[f.column] = f.parse(req.body[key]);
    }
    if (!Object.keys(changes).length) throw new HttpError(400, 'Rien à modifier');
    await rows(`UPDATE ${table} SET ? WHERE id = ? AND user_id = ?`, [changes, param(req, 'id'), uid(res)]);
    res.status(204).end();
  });
}

function list(path: string, table: string, fields: Fields) {
  personalRoutes.get(path, async (_req, res) => {
    res.json(toBooleans(await rows(`SELECT ${selectList(fields)} FROM ${table} WHERE user_id = ?`, [uid(res)])));
  });
}

list('/categories', 'categories', categoryFields);
list('/fixed-charges', 'fixed_charges', chargeFields);
list('/subscriptions', 'subscriptions', subscriptionFields);

personalRoutes.get('/expenses', async (req, res) => {
  const conditions = ['user_id = ?'];
  const params: unknown[] = [uid(res)];
  if (req.query['from']) {
    conditions.push('date >= ?');
    params.push(date(req.query['from'], 'from'));
  }
  if (req.query['to']) {
    conditions.push('date <= ?');
    params.push(date(req.query['to'], 'to'));
  }
  res.json(toBooleans(await rows(
    `SELECT ${selectList(expenseFields)} FROM expenses WHERE ${conditions.join(' AND ')} ORDER BY date DESC`,
    params,
  )));
});

resource('/categories', 'categories', categoryFields, false);
resource('/expenses', 'expenses', expenseFields, false);
resource('/fixed-charges', 'fixed_charges', chargeFields, true);
resource('/subscriptions', 'subscriptions', subscriptionFields, true);

personalRoutes.post('/categories/defaults', async (_req, res) => {
  const defaults = [
    { name: 'Frais fixes', color: '#64748b', icon: 'lock' },
    { name: 'Crédits', color: '#ef4444', icon: 'credit-card' },
    { name: 'Revenu Complémentaire', color: '#10b981', icon: 'plus-circle' },
  ];
  let created = 0;
  for (const category of defaults) {
    const existing = await rows('SELECT id FROM categories WHERE user_id = ? AND name = ?', [uid(res), category.name]);
    if (existing.length) continue;
    await insert('categories', categoryFields, uid(res), { ...category, isSystem: true });
    created++;
  }
  res.json({ created });
});

const monthOf = (source: any) => ({ month: num(source?.month, 'month'), year: num(source?.year, 'year') });

personalRoutes.get('/salaries', async (req, res) => {
  const { month, year } = monthOf(req.query);
  res.json(await rows(
    'SELECT id, user_id AS userId, amount, month, year FROM salaries WHERE user_id = ? AND month = ? AND year = ?',
    [uid(res), month, year],
  ));
});

personalRoutes.put('/salaries', async (req, res) => {
  const { month, year } = monthOf(req.body);
  const value = num(req.body?.amount, 'amount');
  await rows(
    'INSERT INTO salaries (id, user_id, amount, month, year) VALUES (?, ?, ?, ?, ?) ON DUPLICATE KEY UPDATE amount = ?',
    [randomUUID(), uid(res), value, month, year, value],
  );
  res.status(204).end();
});

// Remplace les frais fixes d'une période par les frais et abonnements actifs, en une transaction.
personalRoutes.post('/fixed-charges/apply', async (req, res) => {
  const from = date(req.body?.from, 'from');
  const to = date(req.body?.to, 'to');
  const userId = uid(res);

  await transaction(async conn => {
    await rows('DELETE FROM expenses WHERE user_id = ? AND is_fixed_charge AND date >= ? AND date <= ?', [userId, from, to], conn);
    const sources = await rows(
      `SELECT amount, description, category_id FROM fixed_charges WHERE user_id = ?
       UNION ALL
       SELECT amount, description, category_id FROM subscriptions WHERE user_id = ? AND NOT is_paused`,
      [userId, userId],
      conn,
    );
    if (!sources.length) return;
    await rows(
      'INSERT INTO expenses (id, user_id, amount, description, date, category_id, is_fixed_charge, type) VALUES ?',
      [sources.map(s => [randomUUID(), userId, s.amount, s.description, from, s.category_id, true, 'expense'])],
      conn,
    );
  });
  res.status(204).end();
});
