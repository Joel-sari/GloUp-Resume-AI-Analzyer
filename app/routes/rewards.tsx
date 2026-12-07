import { useEffect, useRef, useState, type ReactNode } from "react";
import { useNavigate } from "react-router";
import { AnimatePresence, MotionConfig, motion, useReducedMotion } from "motion/react";
import Navbar from "~/components/layout/Navbar";
import Footer from "~/components/layout/Footer";
import AuroraBackground from "~/components/layout/AuroraBackground";
import Sparkle from "~/components/ui/Sparkle";
import Glo, { PALETTES, type Mood } from "~/components/glo/Glo";
import Evolution from "~/components/glo/Evolution";
import { usePuterStore } from "~/lib/puter";
import { DEV_TOOLS, lookOf, owns, useGlo } from "~/lib/glo/store";
import { FREE_TIER_CAP, KIND_NAME, REWARD_ABOUT, REWARD_NAME, TIERS, tierFor, tierOf, type EmoteId, type FormId, type Reward } from "~/lib/glo/rewards";
import { XP } from "~/lib/glo/xp";
import { RARITY } from "~/lib/glo/rarity";
import RewardReveal from "~/components/glo/RewardReveal";

// Rewards: Glo's wardrobe (customize) and the Glow Pass (the 15-tier track).
// A category rail, a grid of glowing tiles with a detail card, and a stage with
// Glo on a pedestal. Locked items preview on the stage. Styled like the rest of
// GloUp (Mona Sans, the brand gradient, dark glass cards).

export function meta() {
  return [
    { title: "GloUp | Rewards" },
    { name: "description", content: "Level up Glo by improving your resume: unlock forms, colors, accessories and emotes." },
  ];
}

type Kind = Reward["kind"];
const KINDS: Kind[] = ["form", "color", "accessory", "effect", "emote"];
const PLURAL: Record<Kind, string> = { form: "Forms", color: "Colors", accessory: "Accessories", effect: "Effects", emote: "Emotes" };
const ALL: Record<Kind, string[]> = {
  form: ["spark", "glo", "nova", "constellation"],
  color: ["sunset", "mint", "ice", "aurora", "rose", "midnight", "prism", "gold"],
  accessory: ["bowtie", "glasses", "headphones", "shades", "cap", "beanie"],
  effect: ["halo", "orbit"],
  emote: ["wave", "dab", "scuba", "hype", "huss", "rockout"],
};

// the tiers where Glo evolves (Spark is tier 1, so not an evolution)
const FORM_TIERS = TIERS.filter((t) => t.tier > 1 && t.rewards.some((r) => r.kind === "form")).map((t) => t.tier);


const fadeUp = (delay: number) => ({
  initial: { opacity: 0, y: 18 },
  animate: { opacity: 1, y: 0 },
  transition: { duration: 0.6, delay, ease: [0.22, 1, 0.36, 1] as const },
});

// ---- where XP comes from: each source with its color, icon and how to earn it ----
const SOURCE_ICON = {
  fixes: <path d="M5 12l4 4L19 6" />,
  gains: <path d="M4 17l5-5 4 3 7-8M15 7h5v5" />,
  landed: <path d="M12 3l2.2 6.3L21 11l-6.8 1.7L12 19l-2.2-6.3L3 11l6.8-1.7L12 3z" />,
  rechecks: <path d="M12 3l7 3v5c0 5-3 8-7 10-4-2-7-5-7-10V6l7-3zM9 12l2 2 4-4" />,
  streak: <path d="M12 2c1 4 6 6 6 12a6 6 0 1 1-12 0c0-3 2-5 3-7 0 3 2 4 3 4 0-3-1-6 0-9z" />,
};
type SourceId = keyof typeof SOURCE_ICON;
/** "1 fix", "3 fixes" */
const count = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;
const SOURCES: { id: SourceId; label: string; color: string; how: string; math: (value: number, weeks: number) => string }[] = [
  { id: "fixes", label: "Points won back", color: "#f472b6", how: "Resolve fixes on any analysis.", math: (v) => `${count(v / XP.pointWonBack, "pt", "pts")} × ${XP.pointWonBack} XP` },
  { id: "gains", label: "Score gains", color: "#a78bfa", how: "Upload a new version that scores higher.", math: (v) => `${count(v / XP.pointGained, "pt", "pts")} × ${XP.pointGained} XP` },
  { id: "landed", label: "Fixes that landed", color: "#34d399", how: "Fix it, re-upload, and it's gone for good.", math: (v) => `${count(v / XP.fixLanded, "fix", "fixes")} × ${XP.fixLanded} XP` },
  { id: "rechecks", label: "Rechecks won", color: "#38bdf8", how: "Contest feedback you disagree with, and win.", math: (v) => `${v / XP.recheckWon} won × ${XP.recheckWon} XP` },
  { id: "streak", label: "Weekly streak", color: "#fb923c", how: "Make progress each week. Weeks in a row earn more.", math: (_, w) => (w > 0 ? `${count(w, "week", "weeks")} in a row` : `${XP.week} XP a week`) },
];

// ---- icons ----
const Icon = ({ children }: { children: ReactNode }) => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="h-5 w-5" aria-hidden>
    {children}
  </svg>
);
const KIND_ICON: Record<Kind, ReactNode> = {
  form: <Icon><path d="M12 3l2.2 6.3L21 11l-6.8 1.7L12 19l-2.2-6.3L3 11l6.8-1.7L12 3z" /></Icon>,
  color: <Icon><path d="M12 3a9 9 0 1 0 0 18c1.1 0 1.7-.9 1.4-1.9-.4-1.2.5-2.1 1.7-2.1H18a3 3 0 0 0 3-3c0-5-4-9-9-9z" /><circle cx="7.5" cy="11" r="1" /><circle cx="10.5" cy="7.5" r="1" /><circle cx="15" cy="8" r="1" /></Icon>,
  accessory: <Icon><circle cx="7" cy="14" r="3.5" /><circle cx="17" cy="14" r="3.5" /><path d="M10.5 14h3M3.5 13l1-5M20.5 13l-1-5" /></Icon>,
  effect: <Icon><path d="M12 2v4M12 18v4M2 12h4M18 12h4M5 5l2.5 2.5M16.5 16.5L19 19M5 19l2.5-2.5M16.5 7.5L19 5" /></Icon>,
  emote: <Icon><circle cx="13" cy="4.5" r="2" /><path d="M8 21l3-6 3 2v4M11 15l-1-5 5-2 3 3M10 10l-4 1" /></Icon>,
};
const LockIcon = ({ className = "h-3.5 w-3.5" }: { className?: string }) => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden>
    <rect x="5" y="11" width="14" height="10" rx="2" />
    <path d="M8 11V8a4 4 0 1 1 8 0v3" />
  </svg>
);
const FlameIcon = () => (
  <svg viewBox="0 0 24 24" fill="currentColor" className="h-3.5 w-3.5" aria-hidden>
    <path d="M12 2c1 4 6 6 6 12a6 6 0 1 1-12 0c0-3 2-5 3-7 0 3 2 4 3 4 0-3-1-6 0-9z" />
  </svg>
);

/** A reward drawn on your own Glo (colors as a swatch). */
const Preview = ({ reward, base, size }: { reward: Reward; base: ReturnType<typeof lookOf>; size: number }) => {
  if (reward.kind === "color") {
    const p = PALETTES[reward.id];
    return (
      <span
        className="block rounded-full shadow-[0_10px_24px_-8px_rgba(0,0,0,0.8)] ring-2 ring-white/30"
        style={{ width: size * 0.62, height: size * 0.62, background: `radial-gradient(circle at 38% 32%, ${p.fill[0]}, ${p.fill[1]} 50%, ${p.fill[2]})` }}
      />
    );
  }
  if (reward.kind === "emote") return <Glo still size={size} look={base} emote={reward.id} label="" />;
  return <Glo still size={size} look={{ ...base, [reward.kind]: reward.id }} label="" />;
};

/** One wardrobe tile: a dark glass card glowing in its rarity color; locked ones dim, with their tier. */
const Tile = ({ reward, base, owned, wearing, selected, onClick }: {
  reward: Reward; base: ReturnType<typeof lookOf>; owned: boolean; wearing: boolean; selected: boolean; onClick: () => void;
}) => {
  const rarity = RARITY[reward.kind];
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={selected}
      aria-label={`${REWARD_NAME[reward.id]}${owned ? (wearing ? ", wearing" : "") : `, locked until tier ${tierOf(reward.kind, reward.id)}`}`}
      className={`group relative flex aspect-square flex-col overflow-hidden rounded-[22px] border bg-surface-2/70 text-left transition-[transform,border-color] duration-150 hover:-translate-y-0.5 ${
        selected ? "border-transparent ring-2 ring-accent shadow-[0_0_0_5px_rgba(168,85,247,0.15),0_18px_40px_-16px_rgba(168,85,247,0.7)]" : `border-border ${owned ? `ring-1 ${rarity.ring}` : ""}`
      }`}
    >
      {/* the item's glow, in its rarity color */}
      <span aria-hidden className="pointer-events-none absolute inset-0" style={{ background: owned ? `radial-gradient(circle at 50% 42%, ${rarity.glow}, transparent 62%)` : undefined }} />
      <span className={`relative grid flex-1 place-items-center ${owned ? "" : "opacity-35 grayscale"}`}>
        <Preview reward={reward} base={base} size={76} />
      </span>
      <span className="relative flex items-center justify-between gap-1 px-3 pb-2.5">
        <span className="truncate text-xs font-semibold text-ink">{REWARD_NAME[reward.id]}</span>
        {!owned && (
          <span className="flex shrink-0 items-center gap-0.5 text-[10px] font-semibold text-muted">
            <LockIcon className="h-3 w-3" /> {tierOf(reward.kind, reward.id)}
          </span>
        )}
      </span>
      {wearing && (
        <span className="absolute right-2.5 top-2.5 grid h-5 w-5 place-items-center rounded-full primary-gradient text-[10px] font-bold text-white shadow">✓</span>
      )}
    </button>
  );
};

/**
 * What a tier on the Glow Pass unlocks. One reward shows on its own; two sit
 * in a little card stack that shuffles every few seconds (the front card's
 * name lights up), so both are visible.
 */
const TierRewards = ({ rewards, base, reached, formTier }: { rewards: Reward[]; base: ReturnType<typeof lookOf>; reached: boolean; formTier: boolean }) => {
  const reduced = useReducedMotion();
  const [front, setFront] = useState(0);
  const pair = rewards.length > 1;
  useEffect(() => {
    if (!pair || reduced) return;
    const t = setInterval(() => setFront((f) => (f + 1) % rewards.length), 2600);
    return () => clearInterval(t);
  }, [pair, reduced, rewards.length]);

  const kindOf = formTier ? "form" : rewards[0].kind;
  return (
    <>
      <div className={`relative grid h-32 place-items-center ${reached ? "" : "opacity-35 grayscale"}`}>
        {pair ? (
          rewards.map((r, i) => {
            const isFront = i === front;
            return (
              <motion.div
                key={r.id}
                className="absolute grid h-[88px] w-[88px] place-items-center rounded-2xl border border-border bg-surface/90 shadow-[0_12px_28px_-12px_rgba(0,0,0,0.9)]"
                initial={false}
                animate={isFront ? { x: -10, y: 4, rotate: -4, scale: 1, opacity: 1, zIndex: 2 } : { x: 18, y: -6, rotate: 7, scale: 0.84, opacity: 0.6, zIndex: 1 }}
                transition={{ type: "spring", stiffness: 260, damping: 22 }}
              >
                <span aria-hidden className="pointer-events-none absolute inset-0 rounded-2xl" style={{ background: `radial-gradient(circle at 50% 40%, ${RARITY[r.kind].glow}, transparent 70%)`, opacity: isFront ? 0.7 : 0.3 }} />
                <span className="relative">
                  <Preview reward={r} base={base} size={68} />
                </span>
              </motion.div>
            );
          })
        ) : (
          <Preview reward={rewards[0]} base={base} size={formTier ? 104 : 84} />
        )}
      </div>
      <div className="relative flex flex-col gap-0.5 px-3 pb-3">
        <span className="truncate text-sm font-bold">
          {rewards.map((r, i) => (
            <span key={r.id}>
              {i > 0 && <span className="text-muted"> + </span>}
              <span className={!pair || i === front ? "text-ink transition-colors" : "text-muted transition-colors"}>{REWARD_NAME[r.id]}</span>
            </span>
          ))}
        </span>
        <span className={`text-[11px] font-semibold ${reached ? RARITY[kindOf].text : "text-muted"}`}>
          {formTier ? "✦ New form" : pair ? rewards.map((r) => KIND_NAME[r.kind]).join(" + ") : `${RARITY[kindOf].label} ${KIND_NAME[kindOf].toLowerCase()}`}
        </span>
      </div>
    </>
  );
};

/** Your tier as a glowing ring: the number inside, the ring filling toward the next tier. */
const TierRing = ({ tier, progress }: { tier: number; progress: number }) => {
  const r = 17;
  const c = 2 * Math.PI * r;
  return (
    <span className="relative grid h-11 w-11 place-items-center">
      <svg viewBox="0 0 44 44" className="absolute inset-0 -rotate-90" aria-hidden>
        <defs>
          <linearGradient id="tier-ring" x1="0" x2="1" y1="0" y2="1">
            <stop offset="0" stopColor="#a855f7" />
            <stop offset=".6" stopColor="#ec4899" />
            <stop offset="1" stopColor="#f97316" />
          </linearGradient>
        </defs>
        <circle cx="22" cy="22" r={r} fill="none" stroke="rgba(255,255,255,0.1)" strokeWidth="4" />
        <motion.circle
          cx="22" cy="22" r={r} fill="none" stroke="url(#tier-ring)" strokeWidth="4" strokeLinecap="round" strokeDasharray={c}
          initial={{ strokeDashoffset: c }}
          animate={{ strokeDashoffset: c * (1 - progress) }}
          transition={{ duration: 0.9, ease: [0.22, 1, 0.36, 1] }}
        />
      </svg>
      <span className="text-sm font-bold text-ink">{tier}</span>
    </span>
  );
};

const Rewards = () => {
  const { auth, isLoading } = usePuterStore();
  const navigate = useNavigate();
  const { loaded, record, xp, tier, load, claim, equip, markSeen, devUnlock, setDevUnlock } = useGlo();
  const [view, setView] = useState<"locker" | "pass">("locker");
  const [kind, setKind] = useState<Kind>("form");
  const [selected, setSelected] = useState<Reward | null>(null);
  const [mood, setMood] = useState<Mood>("idle");
  const [replay, setReplay] = useState(0);
  const [emote, setEmote] = useState<{ id: EmoteId; key: number } | null>(null);
  const [justClaimed, setJustClaimed] = useState<number | null>(null);
  const [tierUp, setTierUp] = useState<number | null>(null);
  const [evolving, setEvolving] = useState<{ from: FormId; to: FormId } | null>(null);
  // the reveal for what a claim unlocked (after the evolution, for a form tier)
  const [reveal, setReveal] = useState<Reward[] | null>(null);
  const afterEvolution = useRef<Reward[]>([]);
  const moodTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const track = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!isLoading && !auth.isAuthenticated) navigate("/auth?next=/rewards");
  }, [isLoading, auth.isAuthenticated, navigate]);
  useEffect(() => {
    if (!isLoading && auth.isAuthenticated) void load();
  }, [isLoading, auth.isAuthenticated]);

  const show = (m: Mood, hold = 1600) => {
    clearTimeout(moodTimer.current);
    setMood(m);
    setReplay((r) => r + 1);
    moodTimer.current = setTimeout(() => setMood("idle"), hold);
  };
  useEffect(() => () => clearTimeout(moodTimer.current), []);
  const play = (id: EmoteId) => setEmote((e) => ({ id, key: (e?.key ?? 0) + 1 }));

  // a tier reached since the last visit: celebrate once
  useEffect(() => {
    if (!loaded || tier <= record.seenTier) return;
    setTierUp(tier);
    show("spin", 2400);
    markSeen();
  }, [loaded]);

  // the pass opens at your current tier
  useEffect(() => {
    if (view === "pass") track.current?.querySelector(`[data-tier="${tier}"]`)?.scrollIntoView({ inline: "center", block: "nearest" });
  }, [view, loaded]);

  const look = lookOf(record);
  const progress = tierFor(record.bestXp);
  // the next tier's rewards you don't have yet (after the move to 20 tiers, some
  // accounts already own a reward that now sits a tier or two ahead)
  const nextNew = progress.next?.rewards.filter((r) => !owns(record, r)) ?? [];
  const claimable = TIERS.filter((t) => t.tier <= tier && t.tier <= FREE_TIER_CAP && !record.claimed.includes(t.tier));
  const has = (r: Reward) => owns(record, r);
  // for emotes, "wearing" means it's the pet emote
  const wearing = (r: Reward) => (r.kind === "emote" ? record.equipped.emote === r.id : look[r.kind as keyof typeof look] === r.id);
  const petEmote = record.equipped.emote;
  const pet = () => (petEmote ? play(petEmote) : show("happy"));

  // the stage shows what you're wearing, or a locked item as a preview
  const previewing = selected && !has(selected) && selected.kind !== "emote" ? selected : null;
  const stageLook = previewing ? { ...look, [previewing.kind]: previewing.id } : look;
  // the card under the grid: what you picked, else what you're wearing from this tab, else its first item
  const worn = kind === "emote" ? petEmote : look[kind as keyof typeof look];
  const focus = (selected ?? { kind, id: worn ?? ALL[kind][0] }) as Reward;

  // the stage's title follows the tab: what you picked here, else what you're wearing from it
  const titled = (selected ?? (worn ? { kind, id: worn } : null)) as Reward | null;
  const titledLocked = titled && !has(titled) ? titled : null;
  // the small line under the title: the rest of the look
  const rest = [
    titled?.kind !== "form" && REWARD_NAME[stageLook.form],
    titled?.kind !== "color" && REWARD_NAME[stageLook.color],
    petEmote ? `pet for a ${REWARD_NAME[petEmote]}` : "click to pet",
  ].filter(Boolean);

  const pick = (r: Reward) => {
    setSelected(r);
    if (r.kind === "emote") return play(r.id);
    if (has(r) && !wearing(r)) {
      equip(r);
      show(r.kind === "form" ? "spin" : "happy", 1400);
    }
  };

  const onClaim = (t: number) => {
    claim(t);
    setJustClaimed(t);
    const rewards = TIERS.find((x) => x.tier === t)?.rewards ?? [];
    const form = rewards.find((r) => r.kind === "form");
    const rest = rewards.filter((r) => r.kind !== "form");
    // a new form evolves first; then each other reward gets its reveal
    if (form && form.id !== look.form) {
      afterEvolution.current = rest;
      setEvolving({ from: look.form, to: form.id as FormId });
      return;
    }
    if (rest.length) setReveal(rest);
  };


  const ownedEmotes = ALL.emote.filter((id) => has({ kind: "emote", id } as Reward)) as EmoteId[];

  return (
    <MotionConfig reducedMotion="user">
      <main className="relative overflow-clip bg-[url('/images/bg-main-gloup.webp')] bg-cover">
        <AuroraBackground />
        <div className="relative flex min-h-screen flex-col">
          <Navbar />

          {/* the same heading as the other tabs */}
          <section className="main-section pb-0!">
            <div className="page-heading">
              <motion.span
                {...fadeUp(0)}
                className="inline-flex items-center gap-2 rounded-full border border-accent/30 bg-accent/10 px-3 py-1 text-xs font-semibold uppercase tracking-[0.18em] text-accent"
              >
                <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-accent" />
                Rewards
              </motion.span>
              <motion.h1 {...fadeUp(0.1)}>
                Grow your <span className="text-gradient">Glo</span>
              </motion.h1>
              <motion.h2 {...fadeUp(0.2)}>Improve your resume, earn XP and unlock new looks.</motion.h2>
            </div>
          </section>

          <div className="mx-auto flex w-full max-w-[1320px] flex-col gap-5 px-3 pb-20 pt-8 sm:px-6">
            {/* testing only: exists on the local dev server, never on the live site */}
            {DEV_TOOLS && (
              <div className="flex flex-wrap items-center gap-3 rounded-2xl border border-dashed border-[#38bdf8]/50 bg-[#38bdf8]/5 px-4 py-2.5 text-sm">
                <span className="font-semibold text-[#7dd3fc]">🧪 Dev only</span>
                <label className="flex cursor-pointer items-center gap-2 text-ink">
                  <input type="checkbox" checked={devUnlock} onChange={(e) => void setDevUnlock(e.target.checked)} className="h-4 w-4 accent-[#38bdf8]" />
                  Unlock everything
                </label>
                <span className="text-xs text-muted">For testing. Nothing is saved while it's on.</span>
              </div>
            )}

            {/* the panel: a dark glass card like the rest of the app */}
            <section aria-label="Rewards" className="relative overflow-hidden rounded-[32px] border border-border bg-surface/90 shadow-[0_40px_120px_-50px_rgba(168,85,247,0.7)]">
              <div aria-hidden className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_55%_60%_at_78%_40%,rgba(236,72,153,0.16),transparent_70%),radial-gradient(ellipse_45%_50%_at_8%_0%,rgba(124,58,237,0.2),transparent_70%)]" />

              {/* top: the two sections, and your tier */}
              <div className="relative flex flex-wrap items-center justify-between gap-3 border-b border-border px-4 py-3 sm:px-6">
                <div role="tablist" aria-label="Rewards sections" className="flex gap-1 rounded-full border border-border bg-surface p-1">
                  {(["locker", "pass"] as const).map((v) => (
                    <button
                      key={v}
                      type="button"
                      role="tab"
                      aria-selected={view === v}
                      onClick={() => setView(v)}
                      className={`relative flex items-center gap-2 rounded-full px-4 py-1.5 text-sm font-semibold transition-colors ${view === v ? "primary-gradient text-white" : "text-muted hover:text-ink"}`}
                    >
                      {v === "locker" ? "Wardrobe" : "Glow Pass"}
                      {v === "pass" && claimable.length > 0 && (
                        <span className="grid h-5 min-w-5 place-items-center rounded-full bg-gold px-1 text-[10px] font-extrabold text-[#3b1d00]">{claimable.length}</span>
                      )}
                    </button>
                  ))}
                </div>
                <div className="flex flex-wrap items-center gap-3">
                  {xp && xp.streakWeeks > 0 && (
                    <span className="inline-flex items-center gap-1 rounded-full bg-[#f97316]/15 px-2.5 py-1 text-xs font-bold text-[#fdba74] ring-1 ring-[#f97316]/35">
                      <FlameIcon /> {xp.streakWeeks}-week streak
                    </span>
                  )}
                  {/* your level at a glance: the tier, XP toward the next one, and what it unlocks */}
                  <div className="flex items-center gap-3 rounded-2xl border border-border bg-surface-2/60 py-2 pl-2 pr-3">
                    <TierRing tier={tier} progress={progress.progress} />
                    <div className="flex w-48 flex-col gap-1 sm:w-56">
                      <div className="flex items-baseline justify-between gap-2">
                        <span className="text-sm font-bold text-ink">
                          Tier {tier} <span className="font-medium text-muted">of {TIERS.length}</span>
                        </span>
                        <span className="text-[11px] font-semibold tabular-nums text-muted">
                          {progress.next ? `${record.bestXp.toLocaleString()} / ${progress.next.xp.toLocaleString()} XP` : `${record.bestXp.toLocaleString()} XP`}
                        </span>
                      </div>
                      <div className="h-2 overflow-hidden rounded-full bg-white/10" role="progressbar" aria-label="Progress to the next tier" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(progress.progress * 100)}>
                        <motion.div
                          className="h-full rounded-full primary-gradient"
                          initial={{ width: 0 }}
                          animate={{ width: `${Math.max(4, progress.progress * 100)}%` }}
                          transition={{ duration: 0.9, ease: [0.22, 1, 0.36, 1] }}
                        />
                      </div>
                      <span className="truncate text-xs text-muted">
                        {progress.next ? (
                          <>
                            <span className="font-semibold text-ink">{progress.toNext.toLocaleString()} XP</span> to{" "}
                            {nextNew.length ? nextNew.map((r) => REWARD_NAME[r.id]).join(" + ") : `Tier ${progress.next.tier}`}
                          </>
                        ) : (
                          "Every tier reached"
                        )}
                      </span>
                    </div>
                    {/* the next reward, waiting */}
                    {progress.next && nextNew.length > 0 && (
                      <span className="relative hidden h-12 w-12 shrink-0 place-items-center rounded-xl border border-border bg-surface/70 sm:grid" title={`Tier ${progress.next.tier}`}>
                        <span className="opacity-60">
                          <Preview reward={nextNew[0]} base={look} size={44} />
                        </span>
                        <span className="absolute -bottom-1.5 -right-1.5 grid h-5 w-5 place-items-center rounded-full border border-border bg-surface text-muted">
                          <LockIcon className="h-3 w-3" />
                        </span>
                      </span>
                    )}
                  </div>
                </div>
              </div>

              <AnimatePresence mode="wait" initial={false}>
                {view === "locker" ? (
                  <motion.div
                    key="locker"
                    initial={{ opacity: 0, y: 10 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -10 }}
                    transition={{ duration: 0.2 }}
                    className="relative grid gap-4 p-4 sm:p-6 lg:grid-cols-[52px_minmax(0,1.05fr)_minmax(0,1fr)] lg:gap-6"
                  >
                    {/* categories */}
                    <div role="tablist" aria-label="Wardrobe sections" className="flex gap-2 overflow-x-auto max-lg:order-2 lg:flex-col">
                      {KINDS.map((k) => (
                        <button
                          key={k}
                          type="button"
                          role="tab"
                          aria-selected={kind === k}
                          aria-label={PLURAL[k]}
                          title={PLURAL[k]}
                          onClick={() => {
                            setKind(k);
                            setSelected(null);
                          }}
                          className={`flex shrink-0 items-center gap-2 rounded-2xl px-3 py-2.5 transition-colors lg:justify-center lg:px-0 ${
                            kind === k ? "primary-gradient text-white" : "border border-border bg-surface-2/60 text-muted hover:text-ink"
                          }`}
                        >
                          {KIND_ICON[k]}
                          <span className="text-sm font-semibold lg:hidden">{PLURAL[k]}</span>
                        </button>
                      ))}
                    </div>

                    {/* the tiles and the selected item */}
                    <div className="flex min-w-0 flex-col gap-4 max-lg:order-3">
                      <div>
                        <h2 className="text-2xl! font-bold! leading-tight! tracking-tight! text-ink! sm:text-3xl!">{PLURAL[kind]}</h2>
                        <p className="text-sm text-muted">{kind === "emote" ? "Pick one as your pet emote: Glo does it when you pet it." : "Tap one to put it on."}</p>
                      </div>
                      <div aria-label={`${PLURAL[kind]} in your wardrobe`} className="grid grid-cols-3 gap-3 sm:grid-cols-4">
                        {ALL[kind].map((id) => {
                          const r = { kind, id } as Reward;
                          return (
                            <Tile
                              key={id}
                              reward={r}
                              base={look}
                              owned={has(r)}
                              wearing={wearing(r)}
                              selected={focus.kind === r.kind && focus.id === r.id}
                              onClick={() => pick(r)}
                            />
                          );
                        })}
                        {(kind === "accessory" || kind === "effect" || kind === "emote") && (
                          <button
                            type="button"
                            onClick={() => {
                              equip({ kind, id: null });
                              setSelected(null);
                            }}
                            className={`grid aspect-square place-items-center rounded-[22px] border border-dashed text-sm font-semibold transition-colors ${
                              (kind === "emote" ? petEmote : look[kind]) ? "border-border text-muted hover:text-ink" : "border-accent/70 bg-accent/10 text-ink"
                            }`}
                          >
                            None
                          </button>
                        )}
                      </div>

                      {/* the selected item */}
                      <div className="flex flex-wrap items-center gap-4 rounded-[22px] border border-border bg-surface-2/50 p-4">
                        <div className="min-w-0 flex-1">
                          <p className={`text-xs font-semibold ${RARITY[focus.kind].text}`}>
                            ✦ {RARITY[focus.kind].label} {KIND_NAME[focus.kind].toLowerCase()}
                          </p>
                          <p className="text-xl font-bold text-ink">{REWARD_NAME[focus.id]}</p>
                          <p className="text-sm text-muted">{REWARD_ABOUT[focus.id]}</p>
                        </div>
                        {has(focus) ? (
                          focus.kind === "emote" ? (
                            <div className="flex flex-wrap gap-2">
                              <button
                                type="button"
                                onClick={() => play(focus.id as EmoteId)}
                                className="rounded-full border border-border px-4 py-2 text-sm font-semibold text-ink transition-colors hover:border-accent/60"
                              >
                                Play
                              </button>
                              {wearing(focus) ? (
                                <span className="rounded-full bg-accent/15 px-4 py-2 text-sm font-semibold text-ink ring-1 ring-accent/40">✓ Pet emote</span>
                              ) : (
                                <button type="button" onClick={() => equip(focus)} className="primary-button w-fit px-5 py-2 text-sm font-semibold hover:primary-gradient-hover">
                                  Use when petted
                                </button>
                              )}
                            </div>
                          ) : wearing(focus) ? (
                            <span className="rounded-full bg-accent/15 px-4 py-2 text-sm font-semibold text-ink ring-1 ring-accent/40">✓ Wearing</span>
                          ) : (
                            <button type="button" onClick={() => pick(focus)} className="primary-button w-fit px-5 py-2 text-sm font-semibold hover:primary-gradient-hover">
                              Wear
                            </button>
                          )
                        ) : (
                          <span className="inline-flex items-center gap-1.5 rounded-full border border-border px-4 py-2 text-sm font-semibold text-muted">
                            <LockIcon /> Unlocks at Tier {tierOf(focus.kind, focus.id)}
                          </span>
                        )}
                      </div>
                    </div>

                    {/* the stage */}
                    <div aria-label="Your Glo" className="relative flex min-h-[380px] flex-col items-center justify-end overflow-hidden rounded-[28px] border border-border bg-[radial-gradient(ellipse_60%_55%_at_50%_42%,rgba(168,85,247,0.22),rgba(20,17,26,0)_70%)] pb-5 max-lg:order-1 lg:min-h-[520px]">
                      {/* your tier, on the stage */}
                      <span className="absolute left-4 top-4 inline-flex items-center gap-1.5 rounded-full border border-accent/40 bg-accent/10 px-3 py-1 text-xs font-bold text-ink">
                        <Sparkle className="h-3 w-3 text-[#f9a8d4]" /> Tier {tier}
                      </span>
                      {/* a few sparkles around the stage */}
                      <Sparkle className="absolute left-[14%] top-[18%] h-3 w-3 text-[#f9a8d4] opacity-70" />
                      <Sparkle className="absolute right-[16%] top-[26%] h-4 w-4 text-[#fde68a] opacity-60" />
                      <Sparkle className="absolute left-[22%] top-[52%] h-2.5 w-2.5 text-[#c4b5fd] opacity-60" />

                      <div className="relative mb-6">
                        {/* the pedestal under Glo: a soft glow and a gradient rim */}
                        <span aria-hidden className="pointer-events-none absolute -bottom-4 left-1/2 h-12 w-64 -translate-x-1/2 rounded-[50%] bg-[radial-gradient(closest-side,rgba(236,72,153,0.4),rgba(168,85,247,0.18)_55%,transparent)]" />
                        <span aria-hidden className="pointer-events-none absolute -bottom-1 left-1/2 h-5 w-44 -translate-x-1/2 rounded-[50%] border-2 border-[#f472b6]/40" />
                        <Glo
                          look={stageLook}
                          mood={mood}
                          replay={replay}
                          size={250}
                          interactive
                          onPet={pet}
                          emote={emote?.id ?? null}
                          emoteKey={emote?.key ?? 0}
                          label="Your Glo. Click to pet."
                        />
                      </div>

                      <div className="relative flex w-full flex-col items-center gap-3 px-4 text-center">
                        <div>
                          <p className={`text-xs font-semibold ${titledLocked || !titled ? "text-muted" : RARITY[titled.kind].text}`}>
                            {titledLocked
                              ? `Preview · unlocks at Tier ${tierOf(titledLocked.kind, titledLocked.id)}`
                              : titled
                                ? `✦ ${RARITY[titled.kind].label} ${KIND_NAME[titled.kind].toLowerCase()}`
                                : "Empty slot"}
                          </p>
                          <AnimatePresence mode="wait" initial={false}>
                            <motion.p
                              key={titled ? titled.id : `none-${kind}`}
                              initial={{ opacity: 0, y: 6 }}
                              animate={{ opacity: 1, y: 0 }}
                              exit={{ opacity: 0, y: -6 }}
                              transition={{ duration: 0.18 }}
                              className="text-3xl font-bold tracking-tight sm:text-4xl"
                            >
                              <span className="text-gradient">{titled ? REWARD_NAME[titled.id] : `No ${KIND_NAME[kind].toLowerCase()}`}</span>
                            </motion.p>
                          </AnimatePresence>
                          <p className="mt-0.5 text-xs font-medium text-muted">{rest.join(" · ")}</p>
                        </div>
                        {ownedEmotes.length > 0 && (
                          <div className="flex flex-wrap justify-center gap-1.5">
                            {ownedEmotes.map((id) => (
                              <button
                                key={id}
                                type="button"
                                onClick={() => play(id)}
                                className="rounded-full border border-border bg-surface-2/70 px-3 py-1 text-xs font-semibold text-ink transition-colors hover:border-accent/60 hover:bg-accent/15"
                              >
                                {REWARD_NAME[id]}
                              </button>
                            ))}
                          </div>
                        )}
                      </div>

                      <AnimatePresence>
                        {tierUp && (
                          <motion.p
                            initial={{ opacity: 0, y: -8 }}
                            animate={{ opacity: 1, y: 0 }}
                            exit={{ opacity: 0 }}
                            className="text-gold absolute left-1/2 top-4 flex -translate-x-1/2 items-center gap-1.5 whitespace-nowrap text-sm font-extrabold"
                          >
                            <Sparkle className="h-4 w-4 text-[#fcd34d]" /> Tier {tierUp} reached!
                          </motion.p>
                        )}
                      </AnimatePresence>
                    </div>
                  </motion.div>
                ) : (
                  <motion.div
                    key="pass"
                    initial={{ opacity: 0, y: 10 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -10 }}
                    transition={{ duration: 0.2 }}
                    className="relative flex flex-col gap-6 p-4 sm:p-6"
                  >
                    <div className="flex flex-wrap items-end justify-between gap-4">
                      <div>
                        <p className="text-sm font-semibold text-muted">Season 1</p>
                        <h2 className="text-2xl! font-bold! leading-tight! tracking-tight! text-ink! sm:text-3xl!">
                          The <span className="text-gradient">Glow Pass</span>
                        </h2>
                        <p className="mt-1 max-w-xl text-sm text-muted">
                          {TIERS.length} tiers of rewards. Glo evolves into a new form at tiers {FORM_TIERS.slice(0, -1).join(", ")} and{" "}
                          {FORM_TIERS[FORM_TIERS.length - 1]}.
                        </p>
                      </div>
                      {claimable.length > 0 && <span className="text-gold text-sm font-extrabold">✦ {claimable.length} to claim</span>}
                    </div>

                    {/* the track */}
                    <section aria-label="Reward track" ref={track} className="-mx-4 flex snap-x gap-3 overflow-x-auto px-4 pb-3 [scrollbar-width:thin] sm:-mx-6 sm:px-6">
                      {TIERS.map((t) => {
                        const reached = t.tier <= tier;
                        const claimed = record.claimed.includes(t.tier);
                        const canClaim = reached && !claimed && t.tier <= FREE_TIER_CAP;
                        const reward = t.rewards[0];
                        const formTier = t.rewards.some((r) => r.kind === "form");
                        const kindOf = formTier ? "form" : reward.kind;
                        return (
                          <div key={t.tier} data-tier={t.tier} className={`relative flex shrink-0 snap-center flex-col gap-2 ${formTier ? "w-48" : "w-40"}`}>
                            <span className={`text-center text-xs font-semibold ${t.tier === tier ? "text-accent" : "text-muted"}`}>
                              Tier {t.tier}{t.tier === tier ? " · you're here" : ""}
                            </span>
                            <div
                              className={`relative flex flex-col overflow-hidden rounded-[22px] border bg-surface-2/70 ${
                                canClaim ? "border-transparent ring-2 ring-[#fbbf24] shadow-[0_0_30px_-8px_rgba(251,191,36,0.85)]" : `border-border ${reached ? `ring-1 ${RARITY[kindOf].ring}` : ""}`
                              }`}
                            >
                              <span aria-hidden className="pointer-events-none absolute inset-0" style={{ background: reached ? `radial-gradient(circle at 50% 38%, ${RARITY[kindOf].glow}, transparent 62%)` : undefined }} />
                              <TierRewards rewards={t.rewards} base={look} reached={reached} formTier={formTier} />
                              <AnimatePresence>
                                {justClaimed === t.tier && (
                                  <motion.span
                                    aria-hidden
                                    className="pointer-events-none absolute inset-0 rounded-[22px] ring-2 ring-[#fbbf24]"
                                    initial={{ opacity: 1, scale: 1 }}
                                    animate={{ opacity: 0, scale: 1.15 }}
                                    transition={{ duration: 0.8 }}
                                    onAnimationComplete={() => setJustClaimed(null)}
                                  />
                                )}
                              </AnimatePresence>
                            </div>
                            {claimed ? (
                              <span className="text-center text-xs font-semibold text-badge-green-text">✓ Claimed</span>
                            ) : canClaim ? (
                              <button
                                type="button"
                                onClick={() => onClaim(t.tier)}
                                className="mx-auto rounded-full bg-gold px-5 py-1.5 text-xs font-extrabold text-[#3b1d00] shadow-[0_8px_20px_-8px_rgba(251,191,36,0.9)] transition-transform hover:scale-105"
                              >
                                Claim
                              </button>
                            ) : (
                              <span className="inline-flex items-center justify-center gap-1 text-xs text-muted tabular-nums">
                                <LockIcon /> {t.xp.toLocaleString()} XP
                              </span>
                            )}
                          </div>
                        );
                      })}
                    </section>

                    {/* how Glo grows: three steps, then where your XP came from */}
                    <section aria-label="How your Glo grows" className="flex flex-col gap-5 rounded-[22px] border border-border bg-surface-2/40 p-4 sm:p-6">
                      <h2 className="text-xl! font-bold! text-ink! sm:text-2xl!">How your Glo grows</h2>
                      <ol className="grid gap-3 sm:grid-cols-3">
                        {[
                          { title: "Improve your resume", body: "Resolve fixes, raise your score and win rechecks.", look: { ...look, form: "spark" as FormId }, mood: "curious" as Mood },
                          { title: "Earn XP", body: "Only real progress counts. Uploads alone don't, and XP never goes down.", look, mood: "proud" as Mood },
                          { title: "Unlock rewards", body: "Each tier brings colors, accessories, emotes or a whole new form.", look: { ...look, form: "nova" as FormId }, mood: "happy" as Mood },
                        ].map((step, i) => (
                          <li key={step.title} className="relative flex items-center gap-3 rounded-2xl border border-border bg-surface/70 p-3.5">
                            <span className="shrink-0">
                              <Glo still size={52} look={step.look} mood={step.mood} label="" />
                            </span>
                            <span className="flex min-w-0 flex-col">
                              <span className="text-xs font-bold text-gradient">Step {i + 1}</span>
                              <span className="text-sm font-bold text-ink">{step.title}</span>
                              <span className="text-xs text-muted">{step.body}</span>
                            </span>
                          </li>
                        ))}
                      </ol>

                      {(() => {
                        const rows = SOURCES.map((src) => ({ ...src, value: xp?.[src.id] ?? 0 }));
                        const sum = rows.reduce((n, r) => n + r.value, 0);
                        const top = sum ? rows.reduce((a, b) => (b.value > a.value ? b : a)) : null;
                        return (
                          <div className="flex flex-col gap-4">
                            <div className="flex flex-wrap items-baseline justify-between gap-2">
                              <h3 className="text-[1rem] font-bold text-ink">Where your XP came from</h3>
                              <span className="text-sm text-muted">
                                Total <span className="text-lg font-bold tabular-nums text-ink">{record.bestXp.toLocaleString()} XP</span>
                              </span>
                            </div>

                            {/* each source's share of your XP */}
                            <div className="flex h-3 w-full overflow-hidden rounded-full bg-white/10" aria-hidden>
                              {rows.map((r, i) =>
                                r.value > 0 ? (
                                  <motion.span
                                    key={r.id}
                                    className="h-full first:rounded-l-full last:rounded-r-full"
                                    style={{ background: r.color }}
                                    initial={{ width: 0 }}
                                    animate={{ width: `${(r.value / sum) * 100}%` }}
                                    transition={{ duration: 0.8, delay: 0.1 + i * 0.08, ease: [0.22, 1, 0.36, 1] }}
                                  />
                                ) : null,
                              )}
                            </div>

                            <ul className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-5">
                              {rows.map((r) => {
                                const share = sum ? Math.round((r.value / sum) * 100) : 0;
                                const earned = r.value > 0;
                                return (
                                  <li
                                    key={r.id}
                                    className="relative flex flex-col gap-2 overflow-hidden rounded-2xl border border-border bg-surface/60 p-3.5"
                                    style={earned ? { boxShadow: `inset 0 1px 0 0 ${r.color}55` } : undefined}
                                  >
                                    <span aria-hidden className="pointer-events-none absolute inset-0" style={{ background: earned ? `radial-gradient(circle at 0% 0%, ${r.color}22, transparent 60%)` : undefined }} />
                                    <div className="relative flex items-center justify-between gap-2">
                                      <span className="grid h-8 w-8 place-items-center rounded-xl" style={{ background: `${r.color}22`, color: r.color }}>
                                        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" className="h-4 w-4" aria-hidden>
                                          {SOURCE_ICON[r.id]}
                                        </svg>
                                      </span>
                                      {top?.id === r.id ? (
                                        <span className="rounded-full px-2 py-0.5 text-[10px] font-bold" style={{ background: `${r.color}22`, color: r.color }}>
                                          Top source
                                        </span>
                                      ) : earned ? (
                                        <span className="text-[11px] font-semibold tabular-nums text-muted">{share}%</span>
                                      ) : null}
                                    </div>
                                    <div className="relative flex flex-col">
                                      <span className={`text-xl font-bold tabular-nums ${earned ? "text-ink" : "text-muted"}`}>{r.value.toLocaleString()} XP</span>
                                      <span className="text-sm font-semibold text-ink">{r.label}</span>
                                      <span className="text-xs font-semibold tabular-nums" style={{ color: earned ? r.color : undefined }}>
                                        {earned ? r.math(r.value, xp?.streakWeeks ?? 0) : "Not yet"}
                                      </span>
                                    </div>
                                    <p className="relative border-t border-border pt-2 text-xs leading-5 text-muted">{r.how}</p>
                                  </li>
                                );
                              })}
                            </ul>
                          </div>
                        );
                      })()}
                    </section>
                  </motion.div>
                )}
              </AnimatePresence>
            </section>
          </div>
          <Footer />
        </div>
        <AnimatePresence>
          {evolving && (
            <Evolution
              from={evolving.from}
              to={evolving.to}
              look={look}
              onDone={() => {
                equip({ kind: "form", id: evolving.to });
                setEvolving(null);
                show("proud", 2000);
                const rest = afterEvolution.current;
                afterEvolution.current = [];
                if (rest.length) setTimeout(() => setReveal(rest), 500);
              }}
            />
          )}
        </AnimatePresence>
        <AnimatePresence>
          {reveal && (
            <RewardReveal
              rewards={reveal}
              look={look}
              onWear={(r) => {
                equip(r);
                if (r.kind === "emote") play(r.id);
                else show("happy", 1600);
              }}
              onDone={() => setReveal(null)}
            />
          )}
        </AnimatePresence>
      </main>
    </MotionConfig>
  );
};

export default Rewards;
