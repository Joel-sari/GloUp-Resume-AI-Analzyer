// Glo's reward track ("battle pass"): 20 tiers. Forms are the rare milestones
// (tiers 6, 13, 20). Plain data, so it can move to a server unchanged.

export type FormId = "spark" | "glo" | "nova" | "constellation";
export type ColorId = "sunset" | "mint" | "ice" | "aurora" | "rose" | "midnight" | "prism" | "gold";
export type AccessoryId = "glasses" | "headphones" | "cap" | "bowtie" | "shades" | "beanie";
export type EffectId = "halo" | "orbit";
export type EmoteId = "wave" | "dab" | "scuba" | "hype" | "huss" | "rockout";

export type Reward =
  | { kind: "form"; id: FormId }
  | { kind: "color"; id: ColorId }
  | { kind: "accessory"; id: AccessoryId }
  | { kind: "effect"; id: EffectId }
  | { kind: "emote"; id: EmoteId };

export interface Tier {
  tier: number;
  /** total XP needed to reach it */
  xp: number;
  rewards: Reward[];
}

// Season 1, version 2: 20 tiers, about one reward each, a few pairs. Forms are the
// milestones (tiers 6, 13 and 20). Galaxy still needs the same XP as before (6,500),
// so the track is more spread out, not longer.
export const TRACK = 2;

export const TIERS: Tier[] = [
  { tier: 1, xp: 0, rewards: [{ kind: "form", id: "spark" }, { kind: "color", id: "sunset" }] },
  { tier: 2, xp: 100, rewards: [{ kind: "color", id: "mint" }] },
  { tier: 3, xp: 220, rewards: [{ kind: "emote", id: "wave" }] },
  { tier: 4, xp: 360, rewards: [{ kind: "accessory", id: "bowtie" }] },
  { tier: 5, xp: 520, rewards: [{ kind: "color", id: "ice" }] },
  { tier: 6, xp: 700, rewards: [{ kind: "form", id: "glo" }] },
  { tier: 7, xp: 900, rewards: [{ kind: "emote", id: "dab" }] },
  { tier: 8, xp: 1120, rewards: [{ kind: "accessory", id: "glasses" }] },
  { tier: 9, xp: 1360, rewards: [{ kind: "color", id: "aurora" }] },
  { tier: 10, xp: 1620, rewards: [{ kind: "emote", id: "scuba" }, { kind: "accessory", id: "headphones" }] },
  { tier: 11, xp: 1900, rewards: [{ kind: "color", id: "rose" }] },
  { tier: 12, xp: 2200, rewards: [{ kind: "effect", id: "halo" }] },
  { tier: 13, xp: 2550, rewards: [{ kind: "form", id: "nova" }] },
  { tier: 14, xp: 2950, rewards: [{ kind: "emote", id: "hype" }, { kind: "accessory", id: "shades" }] },
  { tier: 15, xp: 3400, rewards: [{ kind: "color", id: "midnight" }] },
  { tier: 16, xp: 3900, rewards: [{ kind: "emote", id: "huss" }, { kind: "accessory", id: "cap" }] },
  { tier: 17, xp: 4450, rewards: [{ kind: "accessory", id: "beanie" }] },
  { tier: 18, xp: 5050, rewards: [{ kind: "color", id: "prism" }] },
  { tier: 19, xp: 5700, rewards: [{ kind: "emote", id: "rockout" }, { kind: "effect", id: "orbit" }] },
  { tier: 20, xp: 6500, rewards: [{ kind: "form", id: "constellation" }, { kind: "color", id: "gold" }] },
];

// The first (live) track: 15 tiers. Kept only to move saved claims onto the
// current track; claims are saved as tier numbers, which meant different rewards.
const TRACK_1: Tier[] = [
  { tier: 1, xp: 0, rewards: [{ kind: "form", id: "spark" }, { kind: "color", id: "sunset" }] },
  { tier: 2, xp: 100, rewards: [{ kind: "color", id: "mint" }, { kind: "accessory", id: "bowtie" }] },
  { tier: 3, xp: 250, rewards: [{ kind: "color", id: "ice" }, { kind: "emote", id: "wave" }] },
  { tier: 4, xp: 400, rewards: [{ kind: "accessory", id: "glasses" }] },
  { tier: 5, xp: 600, rewards: [{ kind: "form", id: "glo" }] },
  { tier: 6, xp: 850, rewards: [{ kind: "emote", id: "dab" }, { kind: "color", id: "aurora" }] },
  { tier: 7, xp: 1150, rewards: [{ kind: "accessory", id: "headphones" }] },
  { tier: 8, xp: 1500, rewards: [{ kind: "emote", id: "scuba" }, { kind: "color", id: "rose" }] },
  { tier: 9, xp: 1900, rewards: [{ kind: "effect", id: "halo" }, { kind: "accessory", id: "shades" }] },
  { tier: 10, xp: 2400, rewards: [{ kind: "form", id: "nova" }] },
  { tier: 11, xp: 3000, rewards: [{ kind: "emote", id: "hype" }, { kind: "color", id: "midnight" }] },
  { tier: 12, xp: 3700, rewards: [{ kind: "accessory", id: "cap" }] },
  { tier: 13, xp: 4500, rewards: [{ kind: "color", id: "prism" }, { kind: "accessory", id: "beanie" }] },
  { tier: 14, xp: 5400, rewards: [{ kind: "effect", id: "orbit" }] },
  { tier: 15, xp: 6500, rewards: [{ kind: "form", id: "constellation" }, { kind: "color", id: "gold" }] },
];

/**
 * Move a record saved on track 1 onto the current track. Nobody loses anything:
 * every reward they had claimed stays theirs (its new tier counts as claimed, and
 * if that tier holds a second reward, they get that too). The "last seen" tier
 * moves to wherever that much XP lands now, so no false level-up moment.
 */
export function migrateTrack1(claimed: number[], seenTier: number) {
  const owned = new Set(TRACK_1.filter((t) => claimed.includes(t.tier)).flatMap((t) => t.rewards.map((r) => `${r.kind}:${r.id}`)));
  const next = TIERS.filter((t) => t.tier === 1 || t.rewards.some((r) => owned.has(`${r.kind}:${r.id}`))).map((t) => t.tier);
  const seenXp = TRACK_1.find((t) => t.tier === seenTier)?.xp ?? 0;
  return { claimed: next, seenTier: tierFor(seenXp).tier };
}

/**
 * Highest tier free accounts can claim. Everything is free while there are no
 * paid plans; later this becomes the free/paid line. Enforce it on the
 * server once XP unlocks paid content (client-side XP can be edited).
 */
export const FREE_TIER_CAP = Infinity;

export const REWARD_NAME: Record<string, string> = {
  // Glo is the pet's name; the forms just say what it has become ("your Glo evolved into a Nova")
  spark: "Spark", glo: "Star", nova: "Nova", constellation: "Galaxy",
  sunset: "Sunset", mint: "Mint", ice: "Ice", aurora: "Aurora", rose: "Rose", midnight: "Midnight", prism: "Prism", gold: "Gold",
  glasses: "Glasses", headphones: "Headphones", cap: "Grad cap", bowtie: "Bow tie", shades: "Shades", beanie: "Beanie",
  halo: "Halo", orbit: "Orbiting sparkles",
  wave: "Wave", dab: "Dab", scuba: "Scuba", hype: "Hype", huss: "Huss", rockout: "Rock Out",
};

/** One short, cute line per reward (the wardrobe's detail card). */
export const REWARD_ABOUT: Record<string, string> = {
  // forms
  spark: "Brand new and all eyes. Every Glo starts here.",
  glo: "Grew a few points and a floppy top tip. Big heart.",
  nova: "Main character energy. Literally glowing.",
  constellation: "Carries a whole galaxy around. Has its own moon.",
  // colors
  sunset: "The original golden-hour glow.",
  mint: "Fresh, cool and freshly hired.",
  ice: "Stays chill under interview pressure.",
  aurora: "Northern lights, but make it you.",
  rose: "Soft, pink and fully booked.",
  midnight: "For the late-night resume edits.",
  prism: "Every color at once. Why choose?",
  gold: "Top of the track. You earned this shine.",
  // accessories
  bowtie: "Interview-ready. Probably.",
  glasses: "Reads every line. Twice.",
  headphones: "Focus playlist on. Do not disturb.",
  shades: "Too bright to look at directly.",
  cap: "Graduated with honors in glowing.",
  beanie: "Cozy mode: on.",
  // effects
  halo: "A little ring of good vibes.",
  orbit: "Its own tiny fan club, always circling.",
  // emotes
  wave: "Hi! Hello! Over here!",
  dab: "For when the score goes up.",
  scuba: "Diving headfirst into the job market.",
  hype: "Pure, unfiltered excitement.",
  huss: "Hustling, one jab at a time.",
  rockout: "Hears a beat. Has to bounce.",
};

export const KIND_NAME: Record<Reward["kind"], string> = { form: "Form", color: "Color", accessory: "Accessory", effect: "Effect", emote: "Emote" };

/** Where you are on the track for a given XP total. */
export function tierFor(xp: number) {
  const reached = [...TIERS].reverse().find((t) => xp >= t.xp) ?? TIERS[0];
  const next = TIERS.find((t) => t.tier === reached.tier + 1) ?? null;
  return {
    tier: reached.tier,
    next,
    /** 0-1 progress toward the next tier (1 at the top) */
    progress: next ? (xp - reached.xp) / (next.xp - reached.xp) : 1,
    toNext: next ? next.xp - xp : 0,
  };
}

/** The tier that unlocks a reward. */
export const tierOf = (kind: Reward["kind"], id: string) => TIERS.find((t) => t.rewards.some((r) => r.kind === kind && r.id === id))?.tier ?? Infinity;
