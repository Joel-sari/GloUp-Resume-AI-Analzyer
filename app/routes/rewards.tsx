import { useEffect, useRef, useState, type ReactNode } from "react";
import { useNavigate } from "react-router";
import { AnimatePresence, MotionConfig, motion } from "motion/react";
import Navbar from "~/components/layout/Navbar";
import Footer from "~/components/layout/Footer";
import AuroraBackground from "~/components/layout/AuroraBackground";
import Sparkle from "~/components/ui/Sparkle";
import Glo, { PALETTES, type Mood } from "~/components/glo/Glo";
import Evolution from "~/components/glo/Evolution";
import { usePuterStore } from "~/lib/puter";
import { DEV_TOOLS, lookOf, owns, useGlo } from "~/lib/glo/store";
import { FREE_TIER_CAP, KIND_NAME, REWARD_NAME, TIERS, tierFor, tierOf, type EmoteId, type FormId, type Reward } from "~/lib/glo/rewards";
import { XP } from "~/lib/glo/xp";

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
  emote: ["wave", "dab", "scuba", "hype"],
};
const MOODS: Mood[] = ["idle", "happy", "proud", "curious", "shocked", "sad", "sleepy", "spin"];

// rarity: our own names; each kind glows in its own brand color (gold stays reserved for gains)
const RARITY: Record<Kind, { label: string; glow: string; ring: string; text: string }> = {
  form: { label: "Radiant", glow: "rgba(249,115,22,0.45)", ring: "ring-[#fb923c]/45", text: "text-[#fdba74]" },
  emote: { label: "Dazzling", glow: "rgba(236,72,153,0.42)", ring: "ring-[#f472b6]/45", text: "text-[#f9a8d4]" },
  effect: { label: "Dazzling", glow: "rgba(236,72,153,0.42)", ring: "ring-[#f472b6]/45", text: "text-[#f9a8d4]" },
  accessory: { label: "Shiny", glow: "rgba(56,189,248,0.4)", ring: "ring-[#38bdf8]/45", text: "text-[#7dd3fc]" },
  color: { label: "Bright", glow: "rgba(168,85,247,0.42)", ring: "ring-[#c084fc]/45", text: "text-[#d8b4fe]" },
};

const ABOUT: Record<string, string> = {
  spark: "Where every Glo starts. Tiny, round, all eyes.",
  glo: "The classic star, floppy top tip and all.",
  nova: "A little sun: eight points, sunburst rays and a flame crest.",
  constellation: "A whole galaxy inside, with a planet ring and a moon.",
};
const ABOUT_KIND: Record<Kind, string> = {
  form: "",
  color: "Recolors Glo and its glow.",
  accessory: "Something for Glo to wear.",
  effect: "A little extra sparkle around Glo.",
  emote: "A move Glo can show off. Tap to play it.",
};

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
  const claimable = TIERS.filter((t) => t.tier <= tier && t.tier <= FREE_TIER_CAP && !record.claimed.includes(t.tier));
  const has = (r: Reward) => owns(record, r);
  const wearing = (r: Reward) => r.kind !== "emote" && look[r.kind as keyof typeof look] === r.id;

  // the stage shows what you're wearing, or a locked item as a preview
  const previewing = selected && !has(selected) && selected.kind !== "emote" ? selected : null;
  const stageLook = previewing ? { ...look, [previewing.kind]: previewing.id } : look;
  const focus: Reward = selected ?? { kind: "form", id: look.form };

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
    const reward = TIERS.find((x) => x.tier === t)?.rewards[0];
    setJustClaimed(t);
    // a new form evolves first (and is put on at the reveal); anything else goes on right away
    if (reward?.kind === "form" && reward.id !== look.form) {
      setEvolving({ from: look.form, to: reward.id });
      return;
    }
    if (reward?.kind === "emote") {
      play(reward.id);
      const color = TIERS.find((x) => x.tier === t)?.rewards.find((r) => r.kind === "color");
      if (color) setTimeout(() => equip(color), 0);
      return;
    }
    if (reward) setTimeout(() => equip(reward), 0);
    show("happy", 1800);
  };

  const ownedEmotes = ALL.emote.filter((id) => has({ kind: "emote", id } as Reward)) as EmoteId[];

  return (
    <MotionConfig reducedMotion="user">
      <main className="relative overflow-clip bg-[url('/images/bg-main-gloup.webp')] bg-cover">
        <AuroraBackground />
        <div className="relative flex min-h-screen flex-col">
          <Navbar />

          <div className="mx-auto flex w-full max-w-[1320px] flex-col gap-5 px-3 pb-20 pt-6 sm:px-6">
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
                  <div className="flex items-center gap-2.5">
                    <TierRing tier={tier} progress={progress.progress} />
                    <div className="flex flex-col leading-tight">
                      <span className="text-sm font-bold text-ink">Tier {tier}</span>
                      <span className="text-xs tabular-nums text-muted">{progress.next ? `${progress.toNext.toLocaleString()} XP to Tier ${progress.next.tier}` : "All tiers reached"}</span>
                    </div>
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
                        <p className="text-sm font-semibold text-muted">Dress up Glo</p>
                        <h1 className="text-3xl! font-bold! leading-tight! tracking-tight! text-ink! sm:text-4xl!">
                          <span className="text-gradient">{PLURAL[kind]}</span>
                        </h1>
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
                        {(kind === "accessory" || kind === "effect") && (
                          <button
                            type="button"
                            onClick={() => {
                              equip({ kind, id: null });
                              setSelected(null);
                            }}
                            className={`grid aspect-square place-items-center rounded-[22px] border border-dashed text-sm font-semibold transition-colors ${
                              look[kind] ? "border-border text-muted hover:text-ink" : "border-accent/70 bg-accent/10 text-ink"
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
                          <p className="text-sm text-muted">{ABOUT[focus.id] ?? ABOUT_KIND[focus.kind]}</p>
                        </div>
                        {has(focus) ? (
                          focus.kind === "emote" ? (
                            <button type="button" onClick={() => play(focus.id as EmoteId)} className="primary-button w-fit px-5 py-2 text-sm font-semibold hover:primary-gradient-hover">
                              Play
                            </button>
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
                          onPet={() => show("happy")}
                          emote={emote?.id ?? null}
                          emoteKey={emote?.key ?? 0}
                          label="Your Glo. Click to pet."
                        />
                      </div>

                      <div className="relative flex w-full flex-col items-center gap-3 px-4 text-center">
                        <div>
                          <p className={`text-xs font-semibold ${previewing ? "text-muted" : RARITY.form.text}`}>
                            {previewing ? `Preview · unlocks at Tier ${tierOf(previewing.kind, previewing.id)}` : `${REWARD_NAME[look.color]} · click to pet`}
                          </p>
                          <p className="text-3xl font-bold tracking-tight sm:text-4xl">
                            <span className="text-gradient">{REWARD_NAME[stageLook.form]}</span>
                          </p>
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
                        <details className="text-xs text-muted">
                          <summary className="cursor-pointer list-none font-semibold hover:text-ink [&::-webkit-details-marker]:hidden">Moods ▾</summary>
                          <div className="mt-2 flex flex-wrap justify-center gap-1.5">
                            {MOODS.map((m) => (
                              <button
                                key={m}
                                type="button"
                                onClick={() => show(m, 2400)}
                                className={`rounded-full border px-2.5 py-1 font-semibold capitalize transition-colors ${mood === m ? "border-accent/60 bg-accent/15 text-ink" : "border-border text-muted hover:text-ink"}`}
                              >
                                {m}
                              </button>
                            ))}
                          </div>
                        </details>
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
                        <h1 className="text-3xl! font-bold! leading-tight! tracking-tight! text-ink! sm:text-4xl!">
                          The <span className="text-gradient">Glow Pass</span>
                        </h1>
                        <p className="mt-1 max-w-xl text-sm text-muted">
                          Earn XP by improving your resumes: resolve fixes, raise your score, win rechecks. Colors come often; new forms arrive at tiers 5, 10 and 15.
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
                              <div className={`relative grid h-32 place-items-center ${reached ? "" : "opacity-35 grayscale"}`}>
                                <Preview reward={reward} base={look} size={formTier ? 104 : 84} />
                              </div>
                              <div className="relative flex flex-col gap-0.5 px-3 pb-3">
                                <span className="truncate text-sm font-bold text-ink">{t.rewards.map((r) => REWARD_NAME[r.id]).join(" + ")}</span>
                                <span className={`text-[11px] font-semibold ${reached ? RARITY[kindOf].text : "text-muted"}`}>
                                  {formTier ? "✦ New form" : `${RARITY[kindOf].label} ${KIND_NAME[kindOf].toLowerCase()}`}
                                </span>
                              </div>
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

                    {/* how XP works, with what you've earned */}
                    <section aria-label="How to earn XP" className="rounded-[22px] border border-border bg-surface-2/40 p-4 sm:p-5">
                      <h2 className="text-xl! font-bold! text-ink!">How Glo levels up</h2>
                      <p className="mb-2 text-xs text-muted">XP comes from real improvement, not uploads, so it can't be farmed. It never goes down.</p>
                      <ul className="grid gap-x-8 sm:grid-cols-2">
                        {[
                          { label: "Points won back on fixes", rule: `${XP.pointWonBack} XP per point`, value: xp?.fixes },
                          { label: "Score gained on a new version", rule: `${XP.pointGained} XP per point`, value: xp?.gains },
                          { label: "Fixes that landed in a new version", rule: `${XP.fixLanded} XP each`, value: xp?.landed },
                          { label: "Rechecks you won", rule: `${XP.recheckWon} XP each`, value: xp?.rechecks },
                          { label: "Active weeks", rule: `${XP.week} XP, more each week in a row`, value: xp?.streak },
                        ].map((row) => (
                          <li key={row.label} className="flex items-center justify-between gap-4 border-b border-border py-2.5">
                            <span className="flex flex-col">
                              <span className="text-sm font-semibold text-ink">{row.label}</span>
                              <span className="text-xs text-muted">{row.rule}</span>
                            </span>
                            <span className="text-base font-bold tabular-nums text-ink">{(row.value ?? 0).toLocaleString()} XP</span>
                          </li>
                        ))}
                      </ul>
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
              }}
            />
          )}
        </AnimatePresence>
      </main>
    </MotionConfig>
  );
};

export default Rewards;
