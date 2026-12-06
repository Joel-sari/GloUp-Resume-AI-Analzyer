import { create } from "zustand";
import { usePuterStore } from "./puter";
import { ALL_CATEGORIES, type CategoryKey } from "./score";
import { noteActivity } from "./glo/activity";

// Which fixes the user has resolved or skipped ("ignored" in storage), and
// any "the AI got this wrong" rechecks, per resume. All storage for this
// feature lives in this file, so moving off Puter later means rewriting only
// the storage functions at the bottom.

export type FixStatus = "resolved" | "ignored";
export type FixStatuses = Record<string, FixStatus>;

/**
 * Which recheck rules decided a verdict. 1 (or missing): the AI gave the
 * verdict itself. 2: the AI answers fixed questions and code decides
 * (decideRecheck in recheck.ts).
 */
export const RECHECK_RULES = 2;

/** The result of rechecking one skipped fix. One per fix (see canRedoRecheck). */
export interface Dispute {
  reason: string; // what the user said the AI got wrong
  userIsRight: boolean; // true = the fix was wrong; its points count toward the real score
  reply: string; // the AI's explanation, shown to the user
  at: number;
  /** set when the verdict was won on an earlier version and carried over */
  fromVersion?: number;
  /** the rules that decided it (missing on old verdicts = 1) */
  rules?: number;
  /** what decided it under rules 2: a broken rule, not applying to the job, the resume (fact), or the argument (judgment) */
  basis?: "rule" | "job" | "fact" | "judgment";
}

/** A loss decided by the old rules gets one recheck under the new ones. */
export const canRedoRecheck = (d?: Dispute) => Boolean(d && !d.userIsRight && (d.rules ?? 1) < RECHECK_RULES);
export type Disputes = Record<string, Dispute>;

/** What to show for a fix: its status, or "corrected" once a recheck agreed it was wrong. */
export type FixState = FixStatus | "corrected";
export const fixState = (key: string, statuses: FixStatuses, disputes: Disputes): FixState | undefined =>
  disputes[key]?.userIsRight ? "corrected" : statuses[key];

export interface ResumeProgress {
  statuses: FixStatuses;
  disputes: Disputes;
}

interface StoredProgress {
  fixes: FixStatuses;
  disputes?: Disputes;
  updatedAt: number;
}

export const progressKey = (resumeId: string) => `progress:${resumeId}`;

// Tips have no ids, so a fix is identified by its category and its text. If a
// resume is re-analyzed, the new tips get new keys and old statuses just stop
// matching anything.
const hash = (text: string) => {
  let h = 5381;
  for (let i = 0; i < text.length; i++) h = (h * 33) ^ text.charCodeAt(i);
  return (h >>> 0).toString(36);
};
export const fixKey = (category: CategoryKey, tip: FeedbackTip) =>
  `${category}:${hash(`${tip.tip}\n${tip.quote ?? ""}`)}`;

/** How many fixes are resolved, ignored and still open. */
export const countFixes = (feedback: Feedback, statuses: FixStatuses) => {
  let total = 0;
  let resolved = 0;
  let ignored = 0;
  for (const { key } of ALL_CATEGORIES) {
    for (const tip of feedback[key].tips) {
      if (tip.type !== "improve") continue;
      total++;
      const status = statuses[fixKey(key, tip)];
      if (status === "resolved") resolved++;
      else if (status === "ignored") ignored++;
    }
  }
  return { total, resolved, ignored, open: total - resolved - ignored };
};

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null;

const parse = (raw: string | null | undefined): ResumeProgress => {
  try {
    const stored = raw ? (JSON.parse(raw) as Partial<StoredProgress>) : {};
    // keep only valid entries, in case the record was edited by hand
    const statuses = isObject(stored.fixes)
      ? (Object.fromEntries(Object.entries(stored.fixes).filter(([, s]) => s === "resolved" || s === "ignored")) as FixStatuses)
      : {};
    const disputes = isObject(stored.disputes)
      ? (Object.fromEntries(
          Object.entries(stored.disputes).filter(([, d]) => isObject(d) && typeof d.userIsRight === "boolean"),
        ) as Disputes)
      : {};
    return { statuses, disputes };
  } catch {
    return { statuses: {}, disputes: {} };
  }
};

interface ProgressState {
  resumeId: string | null;
  statuses: FixStatuses;
  disputes: Disputes;
  loaded: boolean;
  /** set when saving failed; the change is rolled back */
  error: string | null;
  load: (resumeId: string) => Promise<void>;
  /** null clears the status (undo) */
  setStatus: (key: string, status: FixStatus | null) => void;
  /** Save a recheck result. Fails (returns false) if this fix was already rechecked. */
  addDispute: (key: string, dispute: Dispute) => boolean;
  clearError: () => void;
}

// Saves run one at a time and each writes the latest statuses, so quick
// clicks can't finish out of order and overwrite a newer change.
let saveQueue: Promise<unknown> = Promise.resolve();

export const useFixProgress = create<ProgressState>((set, get) => ({
  resumeId: null,
  statuses: {},
  disputes: {},
  loaded: false,
  error: null,

  load: async (resumeId) => {
    set({ resumeId, statuses: {}, disputes: {}, loaded: false, error: null });
    try {
      const { statuses, disputes } = await readProgress(resumeId);
      // ignore a late answer if the user has moved on to another resume
      if (get().resumeId === resumeId) set({ statuses, disputes, loaded: true });
    } catch {
      if (get().resumeId === resumeId) set({ error: "Couldn't load your saved progress. Refresh to try again." });
    }
  },

  setStatus: (key, status) => {
    const { resumeId, statuses: before, loaded } = get();
    if (!resumeId) return;
    // Saving before the saved statuses arrive would overwrite them with this one change.
    if (!loaded) {
      set({ error: "Still loading your progress. Try again in a second." });
      return;
    }
    // a fix the recheck agreed was wrong is settled: its points already count
    if (get().disputes[key]?.userIsRight) return;
    // Glo's weekly streak: resolving a fix counts as activity this week
    if (status === "resolved") noteActivity();
    const next = { ...before };
    if (status) next[key] = status;
    else delete next[key];
    set({ statuses: next, error: null });

    saveQueue = saveQueue.then(async () => {
      if (get().resumeId !== resumeId) return;
      try {
        await writeProgress(resumeId, get().statuses, get().disputes);
      } catch {
        // roll back only this change, keeping any made since
        if (get().resumeId !== resumeId) return;
        const rolledBack = { ...get().statuses };
        if (before[key]) rolledBack[key] = before[key];
        else delete rolledBack[key];
        set({ statuses: rolledBack, error: "Couldn't save that change. Try again." });
      }
    });
  },

  addDispute: (key, dispute) => {
    const { resumeId, loaded, disputes } = get();
    // one recheck per fix; the only exception is a redo of an old-rules loss
    if (!resumeId || !loaded || (disputes[key] && !canRedoRecheck(disputes[key]))) return false;
    set({ disputes: { ...disputes, [key]: dispute }, error: null });
    if (dispute.userIsRight) noteActivity();
    // Not rolled back on failure: the recheck already happened, so keep its
    // result on screen; the next successful save writes it.
    saveQueue = saveQueue.then(async () => {
      if (get().resumeId !== resumeId) return;
      try {
        await writeProgress(resumeId, get().statuses, get().disputes);
      } catch {
        if (get().resumeId === resumeId) set({ error: "Couldn't save the recheck. It'll save with your next change." });
      }
    });
    return true;
  },

  clearError: () => set({ error: null }),
}));

// ---- storage (Puter KV today) ----

async function readProgress(resumeId: string): Promise<ResumeProgress> {
  return parse(await usePuterStore.getState().kv.get(progressKey(resumeId)));
}

async function writeProgress(resumeId: string, fixes: FixStatuses, disputes: Disputes) {
  const ok = await usePuterStore
    .getState()
    .kv.set(progressKey(resumeId), JSON.stringify({ fixes, disputes, updatedAt: Date.now() } satisfies StoredProgress));
  if (ok === undefined || ok === false) throw new Error("save failed");
}

/** Save a new version's starting progress (decisions carried over from the version before). */
export async function seedProgress(resumeId: string, progress: ResumeProgress) {
  await writeProgress(resumeId, progress.statuses, progress.disputes);
}

/** One resume's progress, without loading it into the page's store (e.g. a version being revised). */
export async function readResumeProgress(resumeId: string): Promise<ResumeProgress> {
  return readProgress(resumeId);
}

/** Every resume's progress, for the dashboard. */
export async function readAllProgress(): Promise<Record<string, ResumeProgress>> {
  const items = ((await usePuterStore.getState().kv.list("progress:*", true)) ?? []) as KVItem[];
  return Object.fromEntries(
    items
      .filter((item) => item.key?.startsWith("progress:"))
      .map((item) => [item.key.slice("progress:".length), parse(item.value)]),
  );
}

/** Remove a resume's statuses when the resume is deleted. */
export async function deleteProgress(resumeId: string) {
  await usePuterStore.getState().kv.delete(progressKey(resumeId));
}
