import { NextFunction, Request, Response } from 'express';
import { getApps, initializeApp } from 'firebase-admin/app';
import { DecodedIdToken, getAuth } from 'firebase-admin/auth';

export class HttpError extends Error {
  constructor(public status: number, message: string) {
    super(message);
  }
}

// La vérification d'un jeton ne demande que l'id du projet, pas de clé de compte de service.
export async function authenticate(req: Request, res: Response, next: NextFunction) {
  const token = req.headers.authorization?.match(/^Bearer (.+)$/)?.[1];
  if (!token) throw new HttpError(401, 'Authentification requise');

  const projectId = process.env['FIREBASE_PROJECT_ID'];
  if (!projectId) throw new Error('FIREBASE_PROJECT_ID manquant');
  if (!getApps().length) initializeApp({ projectId });

  try {
    res.locals['user'] = await getAuth().verifyIdToken(token);
  } catch {
    throw new HttpError(401, 'Jeton invalide ou expiré');
  }
  next();
}

export const currentUser = (res: Response) => res.locals['user'] as DecodedIdToken;
export const uid = (res: Response) => currentUser(res).uid;

const invalid = (field: string) => new HttpError(400, `Champ invalide : ${field}`);

export function text(value: unknown, field: string, max = 500): string {
  if (typeof value !== 'string' || value.length > max) throw invalid(field);
  return value;
}

export function num(value: unknown, field: string): number {
  const n = typeof value === 'string' && value.trim() ? Number(value) : value;
  if (typeof n !== 'number' || !Number.isFinite(n) || Math.abs(n) >= 1e10) throw invalid(field);
  return n;
}

export function date(value: unknown, field: string): Date {
  const d = new Date(typeof value === 'string' ? value : NaN);
  if (Number.isNaN(d.getTime())) throw invalid(field);
  return d;
}

export const entryType = (value: unknown, other: 'income' | 'repayment') => (value === other ? other : 'expense');
export const param = (req: Request, name: string) => String(req.params[name]);
