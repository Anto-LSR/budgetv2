import { Request, Response, Router } from 'express';
import { randomUUID } from 'node:crypto';
import { rows, transaction } from './db';
import { energyEnabled } from './energy';
import { requireMember } from './groups';
import { currentUser, date, HttpError, num, param, text, uid } from './http';
import { notify, topicOf } from './notify';
import { Repeat, REPEATS } from './schedule';

export const householdRoutes = Router();

// Le foyer d'une personne : un de ses groupes, désigné comme tel.
export async function householdOf(userId: string) {
  const [household] = await rows<{ id: string; name: string }>(
    `SELECT g.id, g.name FROM households h
     JOIN shared_groups g ON g.id = h.group_id
     JOIN group_members m ON m.group_id = g.id AND m.user_id = ?
     ORDER BY h.created_at LIMIT 1`,
    [userId],
  );
  return household;
}

export async function requireHousehold(res: Response): Promise<string> {
  const household = await householdOf(uid(res));
  if (!household) throw new HttpError(404, 'Aucun foyer choisi');
  return household.id;
}

// Une ligne d'une table du foyer, seulement si elle appartient au foyer de l'utilisateur.
async function owned(table: 'shopping_lists' | 'home_tasks' | 'reminders' | 'todos', req: Request, res: Response) {
  const [row] = await rows(`SELECT * FROM ${table} WHERE id = ? AND group_id = ?`, [param(req, 'id'), await requireHousehold(res)]);
  if (!row) throw new HttpError(404, 'Élément introuvable');
  return row;
}

async function ownedItem(req: Request, res: Response) {
  const [item] = await rows(
    `SELECT i.id, i.checked FROM shopping_items i JOIN shopping_lists l ON l.id = i.list_id
     WHERE i.id = ? AND l.group_id = ?`,
    [param(req, 'id'), await requireHousehold(res)],
  );
  if (!item) throw new HttpError(404, 'Article introuvable');
  return item;
}

function name(value: unknown, field: string, max = 150): string {
  const trimmed = text(value, field, max).trim();
  if (!trimmed) throw new HttpError(400, `Champ invalide : ${field}`);
  return trimmed;
}

householdRoutes.get('/household', async (_req, res) => {
  const household = (await householdOf(uid(res))) ?? null;
  res.json({ household, energy: energyEnabled(household?.id) });
});

householdRoutes.put('/household', async (req, res) => {
  const groupId = text(req.body?.groupId, 'groupId', 64);
  await requireMember(groupId, uid(res));
  await rows('INSERT IGNORE INTO households (group_id, created_at) VALUES (?, ?)', [groupId, new Date()]);
  res.status(204).end();
});

// Les données sont conservées : rechoisir le groupe les fait réapparaître.
householdRoutes.delete('/household', async (_req, res) => {
  await rows('DELETE FROM households WHERE group_id = ?', [await requireHousehold(res)]);
  res.status(204).end();
});

// --- Courses ---

householdRoutes.get('/household/shopping', async (_req, res) => {
  const groupId = await requireHousehold(res);
  let lists = await rows('SELECT id, name FROM shopping_lists WHERE group_id = ? ORDER BY created_at', [groupId]);
  if (!lists.length) {
    const first = { id: randomUUID(), name: 'Courses' };
    await rows('INSERT INTO shopping_lists (id, group_id, name, created_at) VALUES (?, ?, ?, ?)', [first.id, groupId, first.name, new Date()]);
    lists = [first];
  }
  const items = await rows(
    'SELECT id, list_id AS listId, name, checked FROM shopping_items WHERE list_id IN (?) ORDER BY created_at DESC',
    [lists.map(l => l.id)],
  );
  const frequent = await rows<{ name: string }>(
    'SELECT name FROM frequent_items WHERE group_id = ? ORDER BY uses DESC, last_used_at DESC LIMIT 500',
    [groupId],
  );
  res.json({
    lists: lists.map(l => ({ ...l, items: items.filter(i => i.listId === l.id).map(i => ({ ...i, checked: !!i.checked })) })),
    frequent: frequent.map(f => f.name),
  });
});

householdRoutes.post('/household/lists', async (req, res) => {
  const id = randomUUID();
  await rows('INSERT INTO shopping_lists (id, group_id, name, created_at) VALUES (?, ?, ?, ?)', [
    id, await requireHousehold(res), name(req.body?.name, 'name', 100), new Date(),
  ]);
  res.status(201).json({ id });
});

householdRoutes.delete('/household/lists/:id', async (req, res) => {
  const list = await owned('shopping_lists', req, res);
  await rows('DELETE FROM shopping_lists WHERE id = ?', [list.id]);
  res.status(204).end();
});

householdRoutes.post('/household/lists/:id/items', async (req, res) => {
  const list = await owned('shopping_lists', req, res);
  const itemName = name(req.body?.name, 'name');
  const now = new Date();
  await transaction(async conn => {
    const [existing] = await rows('SELECT id, checked FROM shopping_items WHERE list_id = ? AND name = ?', [list.id, itemName], conn);
    if (existing && !existing.checked) return; // déjà dans la liste
    if (existing) await rows('DELETE FROM shopping_items WHERE id = ?', [existing.id], conn);
    await rows(
      'INSERT INTO shopping_items (id, list_id, name, added_by, created_at) VALUES (?, ?, ?, ?, ?)',
      [randomUUID(), list.id, itemName, uid(res), now],
      conn,
    );
    await rows(
      'INSERT INTO frequent_items (group_id, name, last_used_at) VALUES (?, ?, ?) ON DUPLICATE KEY UPDATE uses = uses + 1, last_used_at = ?',
      [list.group_id, itemName, now, now],
      conn,
    );
    await rows('UPDATE shopping_lists SET pending_since = COALESCE(pending_since, ?) WHERE id = ?', [now, list.id], conn);
  });
  res.status(204).end();
});

householdRoutes.patch('/household/items/:id', async (req, res) => {
  const item = await ownedItem(req, res);
  await rows('UPDATE shopping_items SET checked = ? WHERE id = ?', [req.body?.checked === true, item.id]);
  res.status(204).end();
});

householdRoutes.delete('/household/items/:id', async (req, res) => {
  const item = await ownedItem(req, res);
  await rows('DELETE FROM shopping_items WHERE id = ?', [item.id]);
  res.status(204).end();
});

householdRoutes.delete('/household/lists/:id/checked', async (req, res) => {
  const list = await owned('shopping_lists', req, res);
  await rows('DELETE FROM shopping_items WHERE list_id = ? AND checked', [list.id]);
  res.status(204).end();
});

householdRoutes.delete('/household/frequent/:name', async (req, res) => {
  await rows('DELETE FROM frequent_items WHERE group_id = ? AND name = ?', [await requireHousehold(res), param(req, 'name')]);
  res.status(204).end();
});

// --- À faire ---

householdRoutes.get('/household/todos', async (_req, res) => {
  const todos = await rows('SELECT id, title, done FROM todos WHERE group_id = ? ORDER BY created_at DESC', [await requireHousehold(res)]);
  res.json(todos.map(t => ({ ...t, done: !!t.done })));
});

householdRoutes.post('/household/todos', async (req, res) => {
  const id = randomUUID();
  await rows('INSERT INTO todos (id, group_id, title, created_at) VALUES (?, ?, ?, ?)', [
    id, await requireHousehold(res), name(req.body?.title, 'title', 200), new Date(),
  ]);
  res.status(201).json({ id });
});

householdRoutes.patch('/household/todos/:id', async (req, res) => {
  const todo = await owned('todos', req, res);
  await rows('UPDATE todos SET done = ? WHERE id = ?', [req.body?.done === true, todo.id]);
  res.status(204).end();
});

// Avant la route « :id », sinon « done » serait pris pour un identifiant.
householdRoutes.delete('/household/todos/done', async (_req, res) => {
  await rows('DELETE FROM todos WHERE group_id = ? AND done', [await requireHousehold(res)]);
  res.status(204).end();
});

householdRoutes.delete('/household/todos/:id', async (req, res) => {
  const todo = await owned('todos', req, res);
  await rows('DELETE FROM todos WHERE id = ?', [todo.id]);
  res.status(204).end();
});

// --- « Fait le… » et entretiens ---

function parseTask(body: any) {
  const interval = body?.intervalDays ? Math.round(num(body.intervalDays, 'intervalDays')) : null;
  if (interval !== null && (interval < 1 || interval > 3650)) throw new HttpError(400, 'Fréquence invalide');
  return {
    name: name(body?.name, 'name'),
    note: text(body?.note ?? '', 'note'),
    interval_days: interval,
  };
}

householdRoutes.get('/household/tasks', async (_req, res) => {
  res.json(await rows(
    `SELECT t.id, t.kind, t.name, t.note, t.interval_days AS intervalDays, t.last_done_at AS lastDoneAt,
            u.display_name AS lastDoneBy, t.created_at AS createdAt
     FROM home_tasks t LEFT JOIN users u ON u.uid = t.last_done_by
     WHERE t.group_id = ? ORDER BY t.name`,
    [await requireHousehold(res)],
  ));
});

householdRoutes.post('/household/tasks', async (req, res) => {
  const record = {
    id: randomUUID(),
    group_id: await requireHousehold(res),
    kind: req.body?.kind === 'maintenance' ? 'maintenance' : 'routine',
    ...parseTask(req.body),
    last_done_at: req.body?.lastDoneAt ? date(req.body.lastDoneAt, 'lastDoneAt') : null,
    created_at: new Date(),
  };
  await rows('INSERT INTO home_tasks SET ?', [record]);
  res.status(201).json({ id: record.id });
});

householdRoutes.patch('/household/tasks/:id', async (req, res) => {
  const task = await owned('home_tasks', req, res);
  const changes: Record<string, unknown> = { ...parseTask(req.body), overdue_notified_at: null };
  if (req.body?.lastDoneAt) changes['last_done_at'] = date(req.body.lastDoneAt, 'lastDoneAt');
  await rows('UPDATE home_tasks SET ? WHERE id = ?', [changes, task.id]);
  res.status(204).end();
});

householdRoutes.post('/household/tasks/:id/done', async (req, res) => {
  const task = await owned('home_tasks', req, res);
  await rows('UPDATE home_tasks SET last_done_at = ?, last_done_by = ?, overdue_notified_at = NULL WHERE id = ?', [new Date(), uid(res), task.id]);
  res.status(204).end();
});

householdRoutes.delete('/household/tasks/:id', async (req, res) => {
  const task = await owned('home_tasks', req, res);
  await rows('DELETE FROM home_tasks WHERE id = ?', [task.id]);
  res.status(204).end();
});

// --- Rappels ---

function parseReminder(body: any) {
  const repeat = REPEATS.includes(body?.repeat) ? (body.repeat as Repeat) : 'none';
  const dueAt = date(body?.dueAt, 'dueAt');
  return { title: name(body?.title, 'title'), starts_at: dueAt, due_at: dueAt, repeat_every: repeat, sent_at: null };
}

householdRoutes.get('/household/reminders', async (_req, res) => {
  res.json(await rows(
    `SELECT id, title, due_at AS dueAt, repeat_every AS \`repeat\`, sent_at AS sentAt
     FROM reminders WHERE group_id = ? ORDER BY due_at`,
    [await requireHousehold(res)],
  ));
});

householdRoutes.post('/household/reminders', async (req, res) => {
  const record = { id: randomUUID(), group_id: await requireHousehold(res), created_by: uid(res), ...parseReminder(req.body) };
  await rows('INSERT INTO reminders SET ?', [record]);
  res.status(201).json({ id: record.id });
});

householdRoutes.patch('/household/reminders/:id', async (req, res) => {
  const reminder = await owned('reminders', req, res);
  await rows('UPDATE reminders SET ? WHERE id = ?', [parseReminder(req.body), reminder.id]);
  res.status(204).end();
});

householdRoutes.delete('/household/reminders/:id', async (req, res) => {
  const reminder = await owned('reminders', req, res);
  await rows('DELETE FROM reminders WHERE id = ?', [reminder.id]);
  res.status(204).end();
});

// --- Notifications ---

householdRoutes.get('/household/notifications', async (_req, res) => {
  res.json(await topicOf(uid(res)));
});

householdRoutes.post('/household/notifications/test', async (_req, res) => {
  const sent = await notify([uid(res)], 'Budget & Foyer', 'Les notifications fonctionnent 🎉');
  if (!sent) throw new HttpError(502, "L'envoi a échoué");
  res.status(204).end();
});

const lastPing = new Map<string, number>();

// Bouton « Prévenir » : aux autres membres, au plus une fois par minute.
householdRoutes.post('/household/ping', async (req, res) => {
  const message = name(req.body?.message, 'message', 200);
  const members = await requireMember(await requireHousehold(res), uid(res));
  if (Date.now() - (lastPing.get(uid(res)) ?? 0) < 60_000) throw new HttpError(429, 'Patientez une minute avant de relancer');
  lastPing.set(uid(res), Date.now());
  const author = String(currentUser(res)['name'] || 'Le foyer').split(' ')[0];
  const sent = await notify(members.filter(m => m !== uid(res)), author, message);
  res.json({ sent });
});
