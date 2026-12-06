// Glo's XP, calculated from what the user has actually done, so it can't be
// farmed (resolving then undoing a fix gives nothing) and needs no extra
// bookkeeping. It rewards improvement, not uploads: uploads are AI calls.
// Pure, so it can move to a server unchanged.

import { computePoints } from "../points";
import { changeOf, summarizeRevision } from "../revision";
import type { ResumeProgress } from "../progress";
import { weekOf } from "./activity";

export { weekOf };

export const XP = {
  /** per point won back by resolving fixes */
  pointWonBack: 10,
  /** per point a new version scored above the one before (real gains only, not AI wobble) */
  pointGained: 25,
  /** per fix from the previous version the AI no longer raises */
  fixLanded: 30,
  /** per recheck you won */
  recheckWon: 50,
  /** per active week; +25 for each week in a row before it, up to 300 */
  week: 100,
  weekStreakStep: 25,
  weekMax: 300,
} as const;

export interface XpBreakdown {
  fixes: number;
  gains: number;
  landed: number;
  rechecks: number;
  streak: number;
  total: number;
  /** weeks in a row up to now (0 if nothing this week or last) */
  streakWeeks: number;
}

export function computeXp({
  resumes,
  progress,
  activeWeeks = [],
  now = Date.now(),
}: {
  resumes: Resume[];
  progress: Record<string, ResumeProgress | undefined>;
  /** weeks with activity besides uploads (resolving fixes, rechecks), from glo/activity */
  activeWeeks?: number[];
  now?: number;
}): XpBreakdown {
  let fixes = 0;
  let gains = 0;
  let landed = 0;
  let rechecks = 0;

  for (const r of resumes) {
    if (!r.feedback) continue;
    const p = progress[r.id] ?? { statuses: {}, disputes: {} };
    const points = computePoints(r.feedback, p.statuses, p.disputes);
    fixes += points.wonBack * XP.pointWonBack;
    // a win carried over from an earlier version was already counted there
    rechecks += Object.values(p.disputes).filter((d) => d.userIsRight && !d.fromVersion).length * XP.recheckWon;
    if (r.revision) {
      const before = r.revision.previous.score;
      if (changeOf(before, points.current) === "up") gains += (points.current - before) * XP.pointGained;
      landed += (summarizeRevision(r.feedback, r.revision.history)?.landed ?? 0) * XP.fixLanded;
    }
  }

  // weeks you did something: uploads, plus the activity log
  const weeks = [...new Set([...resumes.flatMap((r) => (r.createdAt ? [weekOf(r.createdAt)] : [])), ...activeWeeks])].sort((a, b) => a - b);
  let streak = 0;
  let run = 0;
  weeks.forEach((w, i) => {
    run = i > 0 && weeks[i - 1] === w - 1 ? run + 1 : 1;
    streak += Math.min(XP.week + XP.weekStreakStep * (run - 1), XP.weekMax);
  });
  const thisWeek = weekOf(now);
  const last = weeks.at(-1);
  const streakWeeks = last !== undefined && last >= thisWeek - 1 ? run : 0;

  return { fixes, gains, landed, rechecks, streak, total: fixes + gains + landed + rechecks + streak, streakWeeks };
}
