// Calculs de dates, en heure locale (TZ=Europe/Paris, voir main.ts).
export type Repeat = 'none' | 'daily' | 'weekly' | 'monthly' | 'yearly';
export const REPEATS: Repeat[] = ['none', 'daily', 'weekly', 'monthly', 'yearly'];

function addMonths(from: Date, months: number): Date {
  const d = new Date(from);
  d.setDate(1);
  d.setMonth(d.getMonth() + months);
  const lastDay = new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate();
  d.setDate(Math.min(from.getDate(), lastDay));
  return d;
}

function occurrence(start: Date, repeat: Repeat, n: number): Date {
  if (repeat === 'monthly') return addMonths(start, n);
  if (repeat === 'yearly') return addMonths(start, 12 * n);
  const d = new Date(start);
  d.setDate(d.getDate() + n * (repeat === 'weekly' ? 7 : 1));
  return d;
}

// Première échéance après `after`, calculée depuis le début pour éviter toute dérive.
export function nextOccurrence(start: Date, repeat: Repeat, after: Date): Date | null {
  if (repeat === 'none') return null;
  const period = { daily: 1, weekly: 7, monthly: 32, yearly: 367 }[repeat] * 86_400_000;
  let n = Math.max(0, Math.floor((after.getTime() - start.getTime()) / period) - 1);
  while (occurrence(start, repeat, n) <= after) n++;
  return occurrence(start, repeat, n);
}

// Les alertes de retard ne partent pas la nuit.
export const isDaytime = (now: Date) => now.getHours() >= 9 && now.getHours() < 21;
