import { Router } from 'express';
import { PoolConnection } from 'mysql2/promise';
import { randomUUID } from 'node:crypto';
import { calculateBalance } from '../app/models/balance';
import { SharedExpense, SharedGroup } from '../app/models/budget.models';
import { rows, transaction } from './db';
import { currentUser, date, entryType, HttpError, num, param, text, uid } from './http';

export const sharedRoutes = Router();

async function membersOf(groupId: string, conn?: PoolConnection): Promise<string[]> {
  const list = await rows<{ user_id: string }>('SELECT user_id FROM group_members WHERE group_id = ?', [groupId], conn);
  return list.map(m => m.user_id);
}

// 404 et non 403 : un non-membre n'apprend pas si le groupe existe.
async function requireMember(groupId: string, userId: string): Promise<string[]> {
  const members = await membersOf(groupId);
  if (!members.includes(userId)) throw new HttpError(404, 'Groupe introuvable');
  return members;
}

async function loadGroups(where: string, params: unknown[]): Promise<SharedGroup[]> {
  const groups = await rows<SharedGroup>(
    `SELECT id, name, created_by AS createdBy, created_at AS createdAt FROM shared_groups ${where} ORDER BY created_at DESC`,
    params,
  );
  if (!groups.length) return [];
  const ids = groups.map(g => g.id);
  const members = await rows('SELECT group_id, user_id FROM group_members WHERE group_id IN (?)', [ids]);
  const archives = await rows('SELECT group_id, user_id FROM group_archives WHERE group_id IN (?)', [ids]);
  const of = (list: any[], id?: string) => list.filter(r => r.group_id === id).map(r => r.user_id as string);
  return groups.map(g => ({ ...g, members: of(members, g.id), archivedBy: of(archives, g.id) }));
}

async function loadExpenses(where: string, params: unknown[], conn?: PoolConnection): Promise<SharedExpense[]> {
  const expenses = await rows(
    `SELECT id, group_id AS groupId, title, amount, paid_by AS paidBy, date, created_at AS createdAt, type,
            add_to_personal AS addToPersonalExpenses, personal_category_id AS personalCategoryId
     FROM shared_expenses ${where} ORDER BY date DESC`,
    params,
    conn,
  );
  if (!expenses.length) return [];
  const splits = await rows(
    'SELECT expense_id, user_id FROM shared_expense_splits WHERE expense_id IN (?) ORDER BY position',
    [expenses.map(e => e.id)],
    conn,
  );
  return expenses.map(e => ({
    ...e,
    addToPersonalExpenses: !!e.addToPersonalExpenses,
    splitBetween: splits.filter(s => s.expense_id === e.id).map(s => s.user_id),
  }));
}

async function expenseForMember(id: string, userId: string) {
  const [expense] = await loadExpenses('WHERE id = ?', [id]);
  if (!expense) throw new HttpError(404, 'Dépense introuvable');
  const members = await requireMember(expense.groupId, userId);
  return { expense, members };
}

// `allowed` : les membres actuels, plus les participants déjà présents sur une dépense modifiée.
function parseExpense(body: any, allowed: string[]) {
  const paidBy = text(body?.paidBy, 'paidBy', 128);
  const split: unknown = body?.splitBetween;
  if (!Array.isArray(split) || !split.length) throw new HttpError(400, 'Champ invalide : splitBetween');
  const splitBetween = [...new Set(split.map(m => text(m, 'splitBetween', 128)))];
  if (![paidBy, ...splitBetween].every(m => allowed.includes(m))) {
    throw new HttpError(400, 'Participant étranger au groupe');
  }
  return {
    title: text(body.title ?? '', 'title'),
    amount: num(body.amount, 'amount'),
    paidBy,
    splitBetween,
    date: date(body.date, 'date'),
    type: entryType(body.type, 'repayment'),
  };
}

async function writeSplits(expenseId: string, splitBetween: string[], conn: PoolConnection) {
  await rows('DELETE FROM shared_expense_splits WHERE expense_id = ?', [expenseId], conn);
  await rows(
    'INSERT INTO shared_expense_splits (expense_id, user_id, position) VALUES ?',
    [splitBetween.map((m, i) => [expenseId, m, i])],
    conn,
  );
}

sharedRoutes.put('/me', async (_req, res) => {
  const { uid: id, email = null, name = null } = currentUser(res);
  await rows(
    'INSERT INTO users (uid, email, display_name) VALUES (?, ?, ?) ON DUPLICATE KEY UPDATE email = ?, display_name = ?',
    [id, email, name, email, name],
  );
  res.status(204).end();
});

// Profil visible par soi-même et par les personnes partageant un groupe.
sharedRoutes.get('/users/:uid', async (req, res) => {
  const target = param(req, 'uid');
  if (target !== uid(res)) {
    const common = await rows(
      `SELECT 1 FROM group_members mine JOIN group_members theirs ON theirs.group_id = mine.group_id
       WHERE mine.user_id = ? AND theirs.user_id = ? LIMIT 1`,
      [uid(res), target],
    );
    if (!common.length) throw new HttpError(404, 'Utilisateur introuvable');
  }
  const [profile] = await rows('SELECT uid, email, display_name AS displayName FROM users WHERE uid = ?', [target]);
  if (!profile) throw new HttpError(404, 'Utilisateur introuvable');
  res.json(profile);
});

sharedRoutes.get('/groups', async (_req, res) => {
  res.json(await loadGroups('WHERE id IN (SELECT group_id FROM group_members WHERE user_id = ?)', [uid(res)]));
});

sharedRoutes.get('/groups/:id', async (req, res) => {
  await requireMember(param(req, 'id'), uid(res));
  res.json((await loadGroups('WHERE id = ?', [param(req, 'id')]))[0]);
});

sharedRoutes.post('/groups', async (req, res) => {
  const name = text(req.body?.name, 'name', 255);
  const id = randomUUID();
  await transaction(async conn => {
    await rows('INSERT INTO shared_groups (id, name, created_by, created_at) VALUES (?, ?, ?, ?)', [id, name, uid(res), new Date()], conn);
    await rows('INSERT INTO group_members (group_id, user_id) VALUES (?, ?)', [id, uid(res)], conn);
  });
  res.status(201).json({ id });
});

// Le lien d'invitation fait office d'autorisation, comme avant (id impossible à deviner).
sharedRoutes.post('/groups/:id/join', async (req, res) => {
  const id = param(req, 'id');
  const [group] = await rows('SELECT id FROM shared_groups WHERE id = ?', [id]);
  if (!group) throw new HttpError(404, 'Groupe introuvable');
  await rows('INSERT IGNORE INTO group_members (group_id, user_id) VALUES (?, ?)', [id, uid(res)]);
  res.status(204).end();
});

sharedRoutes.put('/groups/:id/archive', async (req, res) => {
  await requireMember(param(req, 'id'), uid(res));
  await rows('INSERT IGNORE INTO group_archives (group_id, user_id) VALUES (?, ?)', [param(req, 'id'), uid(res)]);
  res.status(204).end();
});

sharedRoutes.delete('/groups/:id/archive', async (req, res) => {
  await requireMember(param(req, 'id'), uid(res));
  await rows('DELETE FROM group_archives WHERE group_id = ? AND user_id = ?', [param(req, 'id'), uid(res)]);
  res.status(204).end();
});

sharedRoutes.delete('/groups/:id/members/:uid', async (req, res) => {
  const id = param(req, 'id');
  const target = param(req, 'uid');
  const members = await requireMember(id, uid(res));
  const [group] = await rows('SELECT created_by FROM shared_groups WHERE id = ?', [id]);
  if (target !== uid(res) && group.created_by !== uid(res)) {
    throw new HttpError(403, 'Seul le créateur du groupe peut retirer un membre');
  }
  await transaction(async conn => {
    const balances = calculateBalance(members, await loadExpenses('WHERE group_id = ?', [id], conn));
    if (Math.abs(balances[target] || 0) > 0.01) {
      throw new HttpError(409, "Impossible de supprimer ce membre : son compte n'est pas soldé.");
    }
    await rows('DELETE FROM group_members WHERE group_id = ? AND user_id = ?', [id, target], conn);
  });
  res.status(204).end();
});

sharedRoutes.get('/groups/:id/expenses', async (req, res) => {
  await requireMember(param(req, 'id'), uid(res));
  res.json(await loadExpenses('WHERE group_id = ?', [param(req, 'id')]));
});

sharedRoutes.post('/groups/:id/expenses', async (req, res) => {
  const groupId = param(req, 'id');
  const expense = parseExpense(req.body, await requireMember(groupId, uid(res)));
  const addToPersonal = req.body.addToPersonalExpenses === true;
  const categoryId = req.body.personalCategoryId ? text(req.body.personalCategoryId, 'personalCategoryId', 64) : null;
  const id = randomUUID();

  await transaction(async conn => {
    await rows(
      `INSERT INTO shared_expenses (id, group_id, title, amount, paid_by, date, created_at, type, add_to_personal, personal_category_id)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [id, groupId, expense.title, expense.amount, expense.paidBy, expense.date, new Date(), expense.type, addToPersonal, categoryId],
      conn,
    );
    await writeSplits(id, expense.splitBetween, conn);
    // On n'écrit que dans ses propres dépenses personnelles, jamais dans celles d'un autre membre.
    if (addToPersonal && categoryId && expense.paidBy === uid(res)) {
      await rows(
        'INSERT INTO expenses (id, user_id, amount, description, date, category_id, type) VALUES (?, ?, ?, ?, ?, ?, ?)',
        [randomUUID(), uid(res), expense.amount, `[Partagé] ${expense.title}`.slice(0, 500), expense.date, categoryId, 'expense'],
        conn,
      );
    }
  });
  res.status(201).json({ id });
});

sharedRoutes.get('/shared-expenses/:id', async (req, res) => {
  res.json((await expenseForMember(param(req, 'id'), uid(res))).expense);
});

sharedRoutes.patch('/shared-expenses/:id', async (req, res) => {
  const id = param(req, 'id');
  const { expense, members } = await expenseForMember(id, uid(res));
  const next = parseExpense({ ...expense, date: new Date(expense.date).toISOString(), ...req.body }, [
    ...members,
    expense.paidBy,
    ...expense.splitBetween,
  ]);
  await transaction(async conn => {
    await rows(
      'UPDATE shared_expenses SET title = ?, amount = ?, paid_by = ?, date = ?, type = ? WHERE id = ?',
      [next.title, next.amount, next.paidBy, next.date, next.type, id],
      conn,
    );
    await writeSplits(id, next.splitBetween, conn);
  });
  res.status(204).end();
});

sharedRoutes.delete('/shared-expenses/:id', async (req, res) => {
  await expenseForMember(param(req, 'id'), uid(res));
  await rows('DELETE FROM shared_expenses WHERE id = ?', [param(req, 'id')]);
  res.status(204).end();
});
