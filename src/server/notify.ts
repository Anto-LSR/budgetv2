import { randomBytes } from 'node:crypto';
import { rows } from './db';

const server = () => (process.env['NTFY_URL'] || 'https://ntfy.sh').replace(/\/$/, '');

// Le topic fait office de mot de passe : aléatoire, jamais dérivé de l'uid ou de l'e-mail.
export async function topicOf(userId: string): Promise<{ topic: string; server: string }> {
  await rows('INSERT IGNORE INTO ntfy_topics (user_id, topic, created_at) VALUES (?, ?, ?)', [
    userId,
    `foyer-${randomBytes(18).toString('base64url')}`,
    new Date(),
  ]);
  const [row] = await rows<{ topic: string }>('SELECT topic FROM ntfy_topics WHERE user_id = ?', [userId]);
  return { topic: row.topic, server: server() };
}

async function publish(topic: string, title: string, message: string) {
  const response = await fetch(server(), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ topic, title, message, click: process.env['APP_URL'] || undefined }),
    signal: AbortSignal.timeout(10_000),
  });
  if (!response.ok) throw new Error(`ntfy a répondu ${response.status}`);
}

// Envoie aux personnes qui ont activé les notifications ; renvoie le nombre d'envois réussis.
// Un échec est journalisé sans le topic et n'interrompt pas les autres.
export async function notify(userIds: string[], title: string, message: string): Promise<number> {
  if (!userIds.length) return 0;
  const topics = await rows<{ topic: string }>('SELECT topic FROM ntfy_topics WHERE user_id IN (?)', [userIds]);
  const results = await Promise.allSettled(topics.map(t => publish(t.topic, title, message)));
  for (const r of results) if (r.status === 'rejected') console.error('Envoi ntfy échoué :', r.reason?.message);
  return results.filter(r => r.status === 'fulfilled').length;
}
