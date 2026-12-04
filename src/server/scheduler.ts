import { rows, transaction } from './db';
import { membersOf } from './groups';
import { notify } from './notify';
import { isDaytime, nextOccurrence, Repeat } from './schedule';

// Chaque envoi est d'abord « réservé » en base : après un redémarrage, rien ne part en double.

const CATCH_UP = 48 * 3_600_000; // au-delà, un rappel manqué n'est plus envoyé
export const SHOPPING_GROUPING = 2 * 60_000; // on attend la fin de la saisie
export const SHOPPING_INTERVAL = 3_600_000; // une notification de courses par heure au plus

export async function sendDueReminders(now: Date) {
  const due = await transaction(async conn => {
    const list = await rows(
      `SELECT id, group_id, title, starts_at, due_at, repeat_every FROM reminders
       WHERE due_at <= ? AND (sent_at IS NULL OR sent_at < due_at) FOR UPDATE`,
      [now],
      conn,
    );
    for (const r of list) {
      const next = nextOccurrence(r.starts_at, r.repeat_every as Repeat, now);
      await rows('UPDATE reminders SET sent_at = ?, due_at = ? WHERE id = ?', [now, next ?? r.due_at, r.id], conn);
    }
    return list;
  });

  for (const r of due) {
    if (now.getTime() - r.due_at.getTime() > CATCH_UP) continue;
    await notify(await membersOf(r.group_id), 'Rappel', r.title);
  }
}

export async function sendOverdueTasks(now: Date) {
  if (!isDaytime(now)) return;
  const overdue = await transaction(async conn => {
    const list = await rows(
      `SELECT id, group_id, name FROM home_tasks
       WHERE interval_days IS NOT NULL AND overdue_notified_at IS NULL
         AND DATE_ADD(COALESCE(last_done_at, created_at), INTERVAL interval_days DAY) <= ? FOR UPDATE`,
      [now],
      conn,
    );
    if (list.length) await rows('UPDATE home_tasks SET overdue_notified_at = ? WHERE id IN (?)', [now, list.map(t => t.id)], conn);
    return list;
  });

  for (const groupId of new Set(overdue.map(t => t.group_id))) {
    const names = overdue.filter(t => t.group_id === groupId).map(t => t.name);
    await notify(await membersOf(groupId), 'À faire', names.join(', '));
  }
}

export async function sendShoppingSummaries(now: Date) {
  const lists = await transaction(async conn => {
    const found = await rows(
      `SELECT id, group_id, name, pending_since FROM shopping_lists
       WHERE pending_since <= ? AND (notified_at IS NULL OR notified_at <= ?) FOR UPDATE`,
      [new Date(now.getTime() - SHOPPING_GROUPING), new Date(now.getTime() - SHOPPING_INTERVAL)],
      conn,
    );
    for (const list of found) {
      await rows('UPDATE shopping_lists SET notified_at = ?, pending_since = NULL WHERE id = ?', [now, list.id], conn);
    }
    return found;
  });

  for (const list of lists) {
    const added = await rows<{ added_by: string }>(
      'SELECT added_by FROM shopping_items WHERE list_id = ? AND NOT checked AND created_at >= ?',
      [list.id, list.pending_since],
    );
    // Chacun n'est prévenu que des ajouts des autres.
    for (const member of await membersOf(list.group_id)) {
      const count = added.filter(i => i.added_by !== member).length;
      if (count) await notify([member], 'Courses', `${count} nouvel(s) article(s) dans « ${list.name} »`);
    }
  }
}

export function startScheduler() {
  let running = false;
  const tick = async () => {
    if (running) return;
    running = true;
    const now = new Date();
    for (const job of [sendDueReminders, sendOverdueTasks, sendShoppingSummaries]) {
      await job(now).catch(error => console.error(`${job.name} :`, error.message));
    }
    running = false;
  };
  setInterval(tick, 30_000);
  void tick();
}
