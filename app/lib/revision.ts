// Revised versions: uploading a new PDF of the same resume for the same job,
// then comparing it with the version before. Everything here is computed at
// upload time and saved on the new record (see ResumeRevision in types).

import { ALL_CATEGORIES, type CategoryKey } from "./score";
import { computePoints } from "./points";
import { fixKey, type ResumeProgress } from "./progress";

/** Score changes this small are AI wobble between runs, not a real change. */
export const SAME_THRESHOLD = 2;

export type Change = "up" | "down" | "same";
export const changeOf = (before: number, after: number): Change =>
  Math.abs(after - before) <= SAME_THRESHOLD ? "same" : after > before ? "up" : "down";

// PDF text comes out with odd quotes, ligatures, hyphens and line breaks, so
// compare letters and digits only.
const normalize = (text: string) =>
  text
    .normalize("NFKD")
    .toLowerCase()
    .replace(/[̀-ͯ]/g, "") // accents
    .replace(/[^a-z0-9]+/g, " ")
    .trim();

/** Long enough to be a real line; tiny quotes would match by accident. */
const MIN_MATCH = 12;

/**
 * For every fix marked resolved in the previous version that was about a
 * specific line: is the suggested rewrite in the new PDF, or at least is the
 * old line gone? Fixes about the resume as a whole can only be judged by the
 * new score, so they're just counted.
 */
export function checkWording(feedback: Feedback, progress: ResumeProgress, newText: string): NonNullable<ResumeRevision["wording"]> {
  const text = normalize(newText);
  const items: WordingCheckItem[] = [];
  let unchecked = 0;

  for (const { key: category } of ALL_CATEGORIES) {
    for (const tip of feedback[category].tips) {
      if (tip.type !== "improve") continue;
      const key = fixKey(category, tip);
      if (progress.statuses[key] !== "resolved" || progress.disputes[key]?.userIsRight) continue;

      const quote = normalize(tip.quote ?? "");
      if (quote.length < MIN_MATCH) {
        unchecked++;
        continue;
      }
      // the rewrite, minus [placeholders] the user filled in with their own numbers
      const pieces = (tip.suggestion ?? "")
        .split(/\[[^\]]*\]/)
        .map(normalize)
        .filter((piece) => piece.split(" ").length >= 3);
      const applied = pieces.length > 0 && pieces.every((piece) => text.includes(piece));
      const how = applied ? "applied" : text.includes(quote) ? "unchanged" : "changed";
      items.push({ tip: tip.tip, quote: tip.quote!, how });
    }
  }
  return { items, unchecked };
}

type JobFields = { companyName?: string; jobTitle?: string; jobDescription?: string };

/** Share of words two texts have in common (0-1). */
const overlap = (a: string, b: string) => {
  const wa = new Set(a.split(" ").filter(Boolean));
  const wb = new Set(b.split(" ").filter(Boolean));
  if (!wa.size && !wb.size) return 1;
  let shared = 0;
  for (const w of wa) if (wb.has(w)) shared++;
  return shared / (wa.size + wb.size - shared);
};

/** Descriptions this close are the same posting (re-pasted, or a small edit by the company). */
const SAME_DESCRIPTION = 0.9;

/**
 * Same company, same title, same posting. Case, punctuation and spacing don't
 * count, and the description may differ by a few words.
 */
export function isSameJob(a: JobFields, b: JobFields): boolean {
  if (normalize(a.companyName ?? "") !== normalize(b.companyName ?? "")) return false;
  if (normalize(a.jobTitle ?? "") !== normalize(b.jobTitle ?? "")) return false;
  const da = normalize(a.jobDescription ?? "");
  const db = normalize(b.jobDescription ?? "");
  return da === db || (!!da && !!db && overlap(da, db) >= SAME_DESCRIPTION);
}

/** The previous version's numbers, frozen onto the new record. */
export function snapshotPrevious(
  parent: Resume,
  progress: ResumeProgress,
  job: JobFields,
): ResumeRevision["previous"] | null {
  if (!parent.feedback) return null;
  const points = computePoints(parent.feedback, progress.statuses, progress.disputes);
  const fb = parent.feedback;
  return {
    version: parent.revision?.version ?? 1,
    score: points.current,
    projected: points.projected,
    categories: {
      ATS: fb.ATS.score,
      toneAndStyle: fb.toneAndStyle.score,
      content: fb.content.score,
      structure: fb.structure.score,
      skills: fb.skills.score,
    },
    sameJob: isSameJob(parent, job),
  };
}

// ---- memory: carrying decisions from one version to the next ----
//
// When a revised version is analyzed, the AI is shown the earlier tips and
// what the user did with each (buildHistory). It tags every new tip with the
// earlier one it's about (previousId). applyHistory then enforces the
// decisions in code, so nothing depends on the AI obeying:
//   corrected → if raised again, locked as corrected with the old verdict
//   passed    → starts the new version already passed
//   resolved  → raised again only if it's still there ("still there")
//   open      → raised again if it still applies
// Pure functions, so they can move to a server unchanged.

/** Enough to show the AI without bloating the prompt. */
const MAX_HISTORY = 40;
const MAX_QUOTE = 200;

/**
 * Every fix from the version being revised, with what the user did with it,
 * plus earlier versions' corrections and passes that it didn't bring back.
 */
export function buildHistory(parent: Resume, progress: ResumeProgress): PriorTip[] {
  if (!parent.feedback) return [];
  const version = parent.revision?.version ?? 1;
  const entries: Omit<PriorTip, "id">[] = [];
  const seen = new Set<string>();

  for (const { key: category } of ALL_CATEGORIES) {
    for (const tip of parent.feedback[category].tips) {
      if (tip.type !== "improve") continue;
      const key = fixKey(category, tip);
      if (seen.has(key)) continue;
      seen.add(key);
      const dispute = progress.disputes[key];
      const status = progress.statuses[key];
      const decision: PriorDecision = dispute?.userIsRight ? "corrected" : status === "ignored" ? "passed" : status === "resolved" ? "resolved" : "open";
      entries.push({
        category,
        tip: tip.tip,
        quote: tip.quote?.slice(0, MAX_QUOTE),
        decision,
        fromVersion: dispute?.userIsRight ? (dispute.fromVersion ?? version) : version,
        dispute: dispute?.userIsRight ? { reason: dispute.reason, reply: dispute.reply } : undefined,
      });
    }
  }

  // Corrections and passes from before the parent: if the parent's analysis
  // brought one back, it's already above (with its carried decision). If it
  // didn't, keep remembering it so a later run can't raise it again.
  const reraised = new Set(
    ALL_CATEGORIES.flatMap(({ key }) => parent.feedback![key].tips.map((t) => t.previousId).filter(Boolean)),
  );
  for (const prior of parent.revision?.history ?? []) {
    if ((prior.decision === "corrected" || prior.decision === "passed") && !reraised.has(prior.id)) {
      const { id: _old, ...rest } = prior;
      entries.push(rest);
    }
  }

  // decisions first, so if the cap bites it drops open fixes, not wins
  const rank: Record<PriorDecision, number> = { corrected: 0, passed: 1, resolved: 2, open: 3 };
  return entries
    .sort((a, b) => rank[a.decision] - rank[b.decision])
    .slice(0, MAX_HISTORY)
    .map((entry, i) => ({ id: `p${i + 1}`, ...entry }));
}

/** Same category and the same line, or the same title: the AI forgot to link it. */
const sameTip = (category: string, tip: FeedbackTip, prior: PriorTip) => {
  if (prior.category !== category) return false;
  const quote = normalize(tip.quote ?? "");
  if (quote.length >= MIN_MATCH && quote === normalize(prior.quote ?? "")) return true;
  return normalize(tip.tip) === normalize(prior.tip);
};

/**
 * After the new version's analysis: check every tip's link to the history,
 * fill in links the AI missed, and work out the new version's starting
 * progress (carried passes and corrections).
 */
export function applyHistory(feedback: Feedback, history: PriorTip[]): { feedback: Feedback; progress: ResumeProgress } {
  const byId = new Map(history.map((p) => [p.id, p]));
  const claimed = new Set<string>();
  const statuses: ResumeProgress["statuses"] = {};
  const disputes: ResumeProgress["disputes"] = {};

  const link = (category: CategoryKey, tip: FeedbackTip): FeedbackTip => {
    if (tip.type !== "improve") return { ...tip, previousId: undefined };
    // the AI's link, if it points at a real tip that isn't taken yet
    let prior = tip.previousId ? byId.get(tip.previousId) : undefined;
    // (a link to another category only counts if it's plainly the same tip)
    if (prior && (claimed.has(prior.id) || (prior.category !== category && normalize(prior.tip) !== normalize(tip.tip)))) prior = undefined;
    // otherwise, a tip that's plainly the same as an earlier one
    if (!prior) prior = history.find((p) => !claimed.has(p.id) && sameTip(category, tip, p));
    if (!prior) return { ...tip, previousId: undefined };
    claimed.add(prior.id);

    const linked = { ...tip, previousId: prior.id };
    const key = fixKey(category, linked);
    if (prior.decision === "corrected" && prior.dispute) {
      disputes[key] = { ...prior.dispute, userIsRight: true, at: Date.now(), fromVersion: prior.fromVersion };
    } else if (prior.decision === "passed") {
      statuses[key] = "ignored";
    }
    return linked;
  };

  const next = { ...feedback };
  for (const { key } of ALL_CATEGORIES) {
    next[key] = { ...feedback[key], tips: feedback[key].tips.map((tip) => link(key, tip)) };
  }
  return { feedback: next, progress: { statuses, disputes } };
}

export type TipOrigin =
  | { kind: "new" }
  | { kind: "still-there"; version: number } // marked resolved before, still in the PDF
  | { kind: "carried"; version: number; decision: PriorDecision };

/** Where a fix in a revised version came from. Null when there's no history to compare with. */
export function originOf(tip: FeedbackTip, history?: PriorTip[]): TipOrigin | null {
  if (!history?.length || tip.type !== "improve") return null;
  const prior = tip.previousId ? history.find((p) => p.id === tip.previousId) : undefined;
  if (!prior) return { kind: "new" };
  if (prior.decision === "resolved") return { kind: "still-there", version: prior.fromVersion };
  return { kind: "carried", version: prior.fromVersion, decision: prior.decision };
}

// ---- the "Version N results" summary and the deck order on a revision ----

export interface RevisionSummary {
  /** issues from the previous version the AI no longer raises */
  landed: number;
  /** raised again: ones you marked resolved, and ones you hadn't got to */
  stillThere: number;
  /** raised for the first time */
  fresh: number;
  /** your passes and won rechecks, raised again and already applied */
  carried: number;
}

/** Counts for the results card. Null without memory (job changed, or an older record). */
export function summarizeRevision(feedback: Feedback, history?: PriorTip[]): RevisionSummary | null {
  if (!history?.length) return null;
  const summary: RevisionSummary = { landed: 0, stillThere: 0, fresh: 0, carried: 0 };
  const raised = new Set<string>();
  for (const { key } of ALL_CATEGORIES) {
    for (const tip of feedback[key].tips) {
      const origin = originOf(tip, history);
      if (!origin) continue;
      if (tip.previousId) raised.add(tip.previousId);
      if (origin.kind === "new") summary.fresh++;
      else if (origin.kind === "still-there" || origin.decision === "open") summary.stillThere++;
      else summary.carried++;
    }
  }
  // passes and corrections that weren't raised again were held back by the
  // memory itself, so only resolved and open ones count as landed
  summary.landed = history.filter((p) => (p.decision === "resolved" || p.decision === "open") && !raised.has(p.id)).length;
  return summary;
}

/**
 * Deck order on a revision: what you thought you'd fixed but is still there,
 * then what you hadn't got to, then new fixes, then carried-over passes and
 * corrections (already settled) at the back.
 */
export function deckRank(origin: TipOrigin | null): number {
  if (!origin) return 2;
  if (origin.kind === "still-there") return 0;
  if (origin.kind === "new") return 2;
  return origin.decision === "open" ? 1 : 3;
}

/** Which summary bucket a card is in, for jumping to it from the results card. */
export type SummaryBucket = "stillThere" | "fresh";
export const bucketOf = (origin: TipOrigin | null): SummaryBucket | null =>
  !origin ? null : origin.kind === "new" ? "fresh" : origin.kind === "still-there" || origin.decision === "open" ? "stillThere" : null;
