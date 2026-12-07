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

// "account:week" already logged this visit (per account, so switching accounts logs the new one too)
let noted: string | null = null;

/** Log this week as active. At most one write per week per account per visit; never throws. */
export function noteActivity(now = Date.now()) {
  const week = weekOf(now);
  const who = usePuterStore.getState().auth.user?.uuid;
  if (!who) return;
  const mark = `${who}:${week}`;
  if (noted === mark) return;
  noted = mark;
  void (async () => {
    const weeks = await readActiveWeeks();
    // signed out or switched accounts meanwhile: don't log it on someone else's account
    if (weeks.includes(week) || usePuterStore.getState().auth.user?.uuid !== who) return;
    // the last year is plenty for a streak
    await usePuterStore.getState().kv.set(KEY, JSON.stringify([...weeks, week].slice(-60)));
  })().catch(() => {
    noted = null;
  });
}
