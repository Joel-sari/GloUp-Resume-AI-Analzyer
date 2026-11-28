// The points system. Pure functions: everything here is worked out from the
// feedback and the fix statuses, so it applies to every analysis ever saved
// and nothing new needs storing.
//
//   score      what the AI gave
//   corrected  points of skipped fixes a recheck agreed were wrong; real points
//   current    score + corrected: the real score shown everywhere
//   potential  the best this resume can honestly reach for this job (from the AI,
//              or estimated for analyses from before it existed)
//   available  potential − score: the points the fixes can win back, split
//              between them by impact
//   projected  current + the points of the fixes you've resolved
//   gaps       100 − potential: experience no edit can add

import { ALL_CATEGORIES, type CategoryKey } from "./score";
import { fixKey, type Disputes, type FixStatus, type FixStatuses } from "./progress";

/** How much a fix counts relative to others when splitting the points. */
const WEIGHT: Record<TipImpact, number> = { high: 3, medium: 2, low: 1 };
/** Older analyses have no potential score: assume fixes can win back this share of what's missing. */
export const ESTIMATED_SHARE = 0.75;

export interface FixPoints {
  key: string;
  category: CategoryKey;
  tip: FeedbackTip;
  points: number;
  status?: FixStatus;
  /** a recheck agreed this fix was wrong */
  corrected: boolean;
}

export interface CategoryPoints {
  key: CategoryKey;
  label: string;
  points: number; // everything its fixes are worth
  wonBack: number; // the part already resolved or corrected
  fixes: FixPoints[];
}

export interface PointsSummary {
  score: number;
  potential: number;
  /** true when potential was estimated (analysis made before potential scores) */
  estimated: boolean;
  available: number;
  corrected: number;
  /** score + corrected */
  current: number;
  wonBack: number;
  open: number;
  skipped: number;
  gaps: number;
  projected: number;
  /** points per fix, by fixKey */
  byKey: Record<string, number>;
  categories: CategoryPoints[];
}

/**
 * Split `total` whole points across items in proportion to their weights, so
 * they add up exactly. When there are enough points, every fix gets at least 1.
 */
const split = (total: number, weights: number[]): number[] => {
  if (!weights.length || total <= 0) return weights.map(() => 0);
  const floor = total >= weights.length ? 1 : 0;
  const rest = total - floor * weights.length;
  const sum = weights.reduce((a, b) => a + b, 0);
  const exact = weights.map((w) => (rest * w) / sum);
  const result = exact.map((x) => floor + Math.floor(x));
  let left = total - result.reduce((a, b) => a + b, 0);
  // hand out what rounding left over: biggest fraction first, then heavier fixes, then earlier ones
  const order = exact
    .map((x, i) => ({ i, frac: x - Math.floor(x), w: weights[i] }))
    .sort((a, b) => b.frac - a.frac || b.w - a.w || a.i - b.i);
  for (const { i } of order) {
    if (left <= 0) break;
    result[i]++;
    left--;
  }
  return result;
};

export function computePoints(feedback: Feedback, statuses: FixStatuses = {}, disputes: Disputes = {}): PointsSummary {
  const score = feedback.overallScore;
  const estimated = feedback.potentialScore === undefined;
  const potential = estimated
    ? Math.min(100, score + Math.round(ESTIMATED_SHARE * (100 - score)))
    : Math.max(score, Math.min(100, feedback.potentialScore!));
  const available = potential - score;

  // One entry per fix. Two identical tips in one category share a key (and a
  // status), so they count as a single fix here.
  const fixes: Omit<FixPoints, "points">[] = [];
  const seen = new Set<string>();
  for (const { key: category } of ALL_CATEGORIES) {
    for (const tip of feedback[category].tips) {
      if (tip.type !== "improve") continue;
      const key = fixKey(category, tip);
      if (seen.has(key)) continue;
      seen.add(key);
      fixes.push({ key, category, tip, status: statuses[key], corrected: disputes[key]?.userIsRight === true });
    }
  }

  // analyses from before impact ratings count every fix as medium
  const points = split(available, fixes.map((f) => WEIGHT[f.tip.impact ?? "medium"]));
  const withPoints: FixPoints[] = fixes.map((f, i) => ({ ...f, points: points[i] }));

  let corrected = 0;
  let wonBack = 0;
  let skipped = 0;
  for (const f of withPoints) {
    if (f.corrected) corrected += f.points;
    else if (f.status === "resolved") wonBack += f.points;
    else if (f.status === "ignored") skipped += f.points;
  }

  const categories = ALL_CATEGORIES.map(({ key, label }) => {
    const own = withPoints.filter((f) => f.category === key);
    return {
      key,
      label,
      points: own.reduce((n, f) => n + f.points, 0),
      wonBack: own.reduce((n, f) => n + (f.corrected || f.status === "resolved" ? f.points : 0), 0),
      fixes: own,
    };
  });

  return {
    score,
    potential,
    estimated,
    available,
    corrected,
    current: score + corrected,
    wonBack,
    skipped,
    // no fixes at all: the points between score and potential can't be won, so they stay "open"
    open: available - corrected - wonBack - skipped,
    gaps: 100 - potential,
    projected: score + corrected + wonBack,
    byKey: Object.fromEntries(withPoints.map((f) => [f.key, f.points])),
    categories,
  };
}
