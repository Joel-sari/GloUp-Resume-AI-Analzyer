// Glo's saved state (Puter KV "glo") plus the live XP. XP is recalculated
// from the user's data each load; the best total ever seen is kept, so
// deleting an old resume never lowers the tier.
// When this moves to a backend, XP and claims belong on the server.

import { create } from "zustand";
import { usePuterStore } from "../puter";
import { listResumes } from "../resumes";
import { readAllProgress } from "../progress";
import { readActiveWeeks } from "./activity";
import { computeXp, type XpBreakdown } from "./xp";
import { FREE_TIER_CAP, TIERS, tierFor, type AccessoryId, type ColorId, type EffectId, type EmoteId, type FormId, type Reward } from "./rewards";
import type { GloLook, Mood } from "~/components/glo/Glo";

const KEY = "glo";

// ---- testing: "unlock everything" (local dev server only, never saved) ----
/** True only on the local dev server; production builds drop the switch entirely. */
export const DEV_TOOLS = import.meta.env.DEV;
const DEV_KEY = "glo-dev-unlock";
const devUnlockOn = () => {
  if (!DEV_TOOLS) return false;
  try {
    return localStorage.getItem(DEV_KEY) === "1";
  } catch {
    return false;
  }
};

export interface GloRecord {
  bestXp: number;
  /** tiers whose rewards were claimed */
  claimed: number[];
  /** emote = the pet emote: what Glo does when you pet it */
  equipped: { form: FormId; color: ColorId; accessory: AccessoryId | null; effect: EffectId | null; emote: EmoteId | null };
  /** the highest tier the user has seen, for the level-up moment */
  seenTier: number;
  /** the review-page companion is hidden */
  hidden: boolean;
  /** has met Glo (the one-time welcome on the dashboard) */
  introduced: boolean;
}

const DEFAULT: GloRecord = {
  bestXp: 0,
  claimed: [1],
  equipped: { form: "spark", color: "sunset", accessory: null, effect: null, emote: null },
  seenTier: 1,
  hidden: false,
  introduced: false,
};

function parse(raw: string | null | undefined): GloRecord {
  try {
    const r = raw ? (JSON.parse(raw) as Partial<GloRecord>) : {};
    return {
      bestXp: typeof r.bestXp === "number" ? r.bestXp : 0,
      claimed: Array.isArray(r.claimed) ? [...new Set([1, ...r.claimed.filter((t) => Number.isInteger(t))])] : [1],
      equipped: { ...DEFAULT.equipped, ...(r.equipped ?? {}) },
      seenTier: typeof r.seenTier === "number" ? r.seenTier : 1,
      hidden: r.hidden === true,
      introduced: r.introduced === true,
    };
  } catch {
    return DEFAULT;
  }
}

/** Is this reward claimed (so it can be equipped)? */
export const owns = (record: GloRecord, reward: Reward) =>
  TIERS.some((t) => record.claimed.includes(t.tier) && t.rewards.some((r) => r.kind === reward.kind && r.id === reward.id));

interface GloState {
  loaded: boolean;
  /** testing: everything unlocked, nothing saved (dev server only) */
  devUnlock: boolean;
  setDevUnlock: (on: boolean) => Promise<void>;
  record: GloRecord;
  xp: XpBreakdown | null;
  /** the tier reached (from the best XP ever) */
  tier: number;
  load: () => Promise<void>;
  claim: (tier: number) => void;
  equip: (reward: Reward | { kind: "accessory" | "effect" | "emote"; id: null }) => void;
  setHidden: (hidden: boolean) => void;
  markSeen: () => void;
  markIntroduced: () => void;
}

let saveQueue: Promise<unknown> = Promise.resolve();
const save = (record: GloRecord) => {
  // while testing with everything unlocked, never write the fake state
  if (useGlo.getState().devUnlock) return;
  saveQueue = saveQueue.then(() => usePuterStore.getState().kv.set(KEY, JSON.stringify(record))).catch(() => {});
};

export const useGlo = create<GloState>((set, get) => ({
  loaded: false,
  devUnlock: false,
  record: DEFAULT,
  xp: null,
  tier: 1,

  setDevUnlock: async (on) => {
    if (!DEV_TOOLS) return;
    try {
      if (on) localStorage.setItem(DEV_KEY, "1");
      else localStorage.removeItem(DEV_KEY);
    } catch {
      // storage blocked: it just won't stick across reloads
    }
    set({ devUnlock: on });
    await get().load();
  },

  load: async () => {
    const [raw, resumes, progress, weeks] = await Promise.all([
      usePuterStore.getState().kv.get(KEY).catch(() => null),
      listResumes().catch(() => []),
      readAllProgress().catch(() => ({})),
      readActiveWeeks(),
    ]);
    const record = parse(raw);
    const xp = computeXp({ resumes, progress, activeWeeks: weeks });
    const bestXp = Math.max(record.bestXp, xp.total);
    const next = { ...record, bestXp };
    if (devUnlockOn()) {
      // testing: top tier, every tier claimed, your look kept; nothing is written
      const top = TIERS[TIERS.length - 1];
      set({ devUnlock: true, loaded: true, xp, tier: top.tier, record: { ...next, bestXp: Math.max(bestXp, top.xp), claimed: TIERS.map((t) => t.tier), seenTier: top.tier } });
      return;
    }
    set({ devUnlock: false, loaded: true, record: next, xp, tier: tierFor(bestXp).tier });
    if (bestXp !== record.bestXp) save(next);
  },

  claim: (tier) => {
    const { record, tier: reached } = get();
    if (tier > reached || tier > FREE_TIER_CAP || record.claimed.includes(tier)) return;
    const next = { ...record, claimed: [...record.claimed, tier].sort((a, b) => a - b) };
    set({ record: next });
    save(next);
  },

  equip: (reward) => {
    const { record } = get();
    if (reward.id !== null && !owns(record, reward as Reward)) return;
    const next = { ...record, equipped: { ...record.equipped, [reward.kind]: reward.id } };
    set({ record: next });
    save(next);
  },

  setHidden: (hidden) => {
    const next = { ...get().record, hidden };
    set({ record: next });
    save(next);
  },

  markIntroduced: () => {
    const next = { ...get().record, introduced: true };
    set({ record: next });
    save(next);
  },

  markSeen: () => {
    const { record, tier } = get();
    if (record.seenTier >= tier) return;
    const next = { ...record, seenTier: tier };
    set({ record: next });
    save(next);
  },
}));

/** Glo's look from what's equipped. */
export const lookOf = ({ equipped: { form, color, accessory, effect } }: GloRecord): GloLook => ({ form, color, accessory, effect });

// ---- Glo's reactions (the review-page companion listens to these) ----

export const useGloReaction = create<{ mood: Mood; text: string; at: number; react: (mood: Mood, text?: string) => void }>((set) => ({
  mood: "idle",
  text: "",
  at: 0,
  react: (mood, text = "") => set({ mood, text, at: Date.now() }),
}));

/** Pages say "Glo, react" with this (a resolved fix, a dropped PDF, ...); the corner companion listens. */
export const gloReact = (mood: Mood, text = "") => useGloReaction.getState().react(mood, text);

/** A setback: a short sad (or shocked) moment, then Glo cheers you on. */
export const gloSetback = (text: string, cheer: string, mood: Mood = "sad") => {
  gloReact(mood, text);
  setTimeout(() => gloReact("happy", cheer), 2600);
};
