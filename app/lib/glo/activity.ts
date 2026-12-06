// Which weeks the user did something (resolved a fix, won a recheck), for
// Glo's weekly streak. Uploads already carry a date, so only these are logged.
// Tiny on purpose: progress.ts calls it, so it imports nothing but Puter.

import { usePuterStore } from "../puter";

const KEY = "glo-activity";
const WEEK = 7 * 24 * 60 * 60 * 1000;

/** Monday-based week number (1970-01-05 was a Monday). */
export const weekOf = (ms: number) => Math.floor((ms - 4 * 24 * 60 * 60 * 1000) / WEEK);

/** Weeks with logged activity (empty if none or unreadable). */
export async function readActiveWeeks(): Promise<number[]> {
  try {
    const raw = await usePuterStore.getState().kv.get(KEY);
    const weeks = raw ? (JSON.parse(raw) as unknown) : [];
    return Array.isArray(weeks) ? weeks.filter((w): w is number => Number.isInteger(w)) : [];
  } catch {
    return [];
  }
}

let noted: number | null = null;

/** Log this week as active. At most one write per week per visit; never throws. */
export function noteActivity(now = Date.now()) {
  const week = weekOf(now);
  if (noted === week) return;
  noted = week;
  void (async () => {
    const weeks = await readActiveWeeks();
    if (weeks.includes(week)) return;
    // the last year is plenty for a streak
    await usePuterStore.getState().kv.set(KEY, JSON.stringify([...weeks, week].slice(-60)));
  })().catch(() => {
    noted = null;
  });
}
