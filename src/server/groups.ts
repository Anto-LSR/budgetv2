import { PoolConnection } from 'mysql2/promise';
import { rows } from './db';
import { HttpError } from './http';

export async function membersOf(groupId: string, conn?: PoolConnection): Promise<string[]> {
  const list = await rows<{ user_id: string }>('SELECT user_id FROM group_members WHERE group_id = ?', [groupId], conn);
  return list.map(m => m.user_id);
}

// 404 et non 403 : un non-membre n'apprend pas si le groupe existe.
export async function requireMember(groupId: string, userId: string): Promise<string[]> {
  const members = await membersOf(groupId);
  if (!members.includes(userId)) throw new HttpError(404, 'Groupe introuvable');
  return members;
}
