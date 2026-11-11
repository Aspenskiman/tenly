import { z } from 'zod';

// `?days=` on history endpoints. Bounded so a bad value can never turn into
// an Invalid Date (Prisma 500) or a full-table scan.
export const daysSchema = z.coerce.number().int().min(1).max(365);

export function parseDays(raw: unknown, fallback: number): number | null {
  if (raw === undefined || raw === '') return fallback;
  const r = daysSchema.safeParse(raw);
  return r.success ? r.data : null;
}

export function sinceDays(days: number): Date {
  const since = new Date();
  since.setUTCDate(since.getUTCDate() - days);
  since.setUTCHours(0, 0, 0, 0);
  return since;
}
