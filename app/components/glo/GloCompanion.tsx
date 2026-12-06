import { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router'
import { AnimatePresence, motion } from 'motion/react'
import Glo, { type Mood } from '~/components/glo/Glo'
import Sparkle from '~/components/ui/Sparkle'
import { lookOf, owns, useGlo, useGloReaction } from '~/lib/glo/store'
import { FREE_TIER_CAP, TIERS, type EmoteId } from '~/lib/glo/rewards'

/** A week away: Glo is napping when you come back (then wakes up happy). */
const AWAY = 7 * 24 * 60 * 60 * 1000;
const LAST_VISIT = 'glo-last-visit';
/** Where you dragged Glo (this device only): distance from the right and bottom edges. */
const SPOT = 'glo-spot';
type Spot = { right: number; bottom: number };
const EDGE = 6;

/** Keep Glo fully on screen. */
const clampSpot = (s: Spot, el: HTMLElement | null): Spot => {
  const w = el?.offsetWidth ?? 96;
  const h = el?.offsetHeight ?? 110;
  return {
    right: Math.round(Math.min(Math.max(s.right, EDGE), window.innerWidth - w - EDGE)),
    // room underneath for the tier tag
    bottom: Math.round(Math.min(Math.max(s.bottom, EDGE + 18), window.innerHeight - h - EDGE)),
  };
};

/**
 * Glo in the corner of the page: calm (breathing, blinking) while you work,
 * reacting only to real moments: a resolved fix, a won recheck, a better new
 * version, a dropped PDF, a new tier. One × hides it on every page; a tiny
 * button brings it back. Drag it anywhere (it remembers the spot). With `greet` (the dashboard) it also says hello:
 * napping if you've been away a week, a new tier, or rewards waiting.
 */
const GloCompanion = ({ greet = false }: { greet?: boolean }) => {
  const { loaded, record, tier, load, setHidden, markSeen } = useGlo();
  const reaction = useGloReaction();
  const [mood, setMood] = useState<Mood>('idle');
  const [bubble, setBubble] = useState<{ text: string; link?: string; gold?: boolean } | null>(null);
  const [replay, setReplay] = useState(0);
  const [emote, setEmote] = useState<{ id: EmoteId; key: number } | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const recount = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  // ---- dragging: a press that moves picks Glo up; a press that doesn't is a pet ----
  const wrap = useRef<HTMLDivElement>(null);
  const [spot, setSpot] = useState<Spot | null>(null);
  const [dragging, setDragging] = useState(false);
  const drag = useRef<{ x: number; y: number; from: Spot; to: Spot; moved: boolean } | null>(null);
  const dragged = useRef(false);

  // the saved spot (read after mount, so the server and first render agree)
  useEffect(() => {
    try {
      const saved = JSON.parse(localStorage.getItem(SPOT) ?? 'null') as Spot | null;
      if (saved && Number.isFinite(saved.right) && Number.isFinite(saved.bottom)) setSpot(clampSpot(saved, wrap.current));
    } catch {
      // no saved spot: the corner
    }
  }, []);
  // a smaller window never strands Glo off screen
  useEffect(() => {
    if (!spot) return;
    const onResize = () => setSpot((s) => (s ? clampSpot(s, wrap.current) : s));
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, [!!spot]);

  // the press starts on Glo; the move and release are followed on the whole window,
  // so a quick drag never loses Glo (and a plain click still reaches it as a pet)
  const onPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0 || (e.target as HTMLElement).closest('button')) return;
    const r = wrap.current!.getBoundingClientRect();
    const from = { right: window.innerWidth - r.right, bottom: window.innerHeight - r.bottom };
    drag.current = { x: e.clientX, y: e.clientY, from, to: from, moved: false };
    dragged.current = false;

    const move = (ev: PointerEvent) => {
      const d = drag.current;
      if (!d) return;
      const dx = ev.clientX - d.x;
      const dy = ev.clientY - d.y;
      if (!d.moved) {
        if (Math.hypot(dx, dy) < 6) return;
        d.moved = true;
        setDragging(true);
        setBubble(null);
        setMood('shocked');
      }
      // straight to the element: no re-render per move
      d.to = clampSpot({ right: d.from.right - dx, bottom: d.from.bottom - dy }, wrap.current);
      wrap.current!.style.right = `${d.to.right}px`;
      wrap.current!.style.bottom = `${d.to.bottom}px`;
    };
    const up = () => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
      window.removeEventListener('pointercancel', up);
      const d = drag.current;
      drag.current = null;
      if (!d?.moved) return;
      dragged.current = true;
      setDragging(false);
      setSpot(d.to);
      try {
        localStorage.setItem(SPOT, JSON.stringify(d.to));
      } catch {
        // storage blocked: it stays put until reload
      }
      show('happy', '', 1200);
      // if the release isn't followed by a click on Glo, don't swallow the next real pet
      setTimeout(() => (dragged.current = false), 0);
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
    window.addEventListener('pointercancel', up);
  };

  useEffect(() => {
    if (!loaded) void load();
    return () => {
      clearTimeout(timer.current);
      clearTimeout(recount.current);
    };
  }, []);

  const show = (m: Mood, text: string, hold = 2600, extra: { link?: string; gold?: boolean } = {}) => {
    clearTimeout(timer.current);
    // big wins get one of your emotes, if you have any
    const mine = (['dab', 'scuba', 'hype', 'wave'] as EmoteId[]).filter((id) => owns(useGlo.getState().record, { kind: 'emote', id }));
    if ((m === 'proud' || m === 'spin') && mine.length) {
      setEmote((e) => ({ id: mine[Math.floor(Math.random() * mine.length)], key: (e?.key ?? 0) + 1 }));
      hold = Math.max(hold, 3200);
    }
    setMood(m);
    setReplay((r) => r + 1);
    setBubble(text ? { text, ...extra } : null);
    timer.current = setTimeout(() => {
      setMood('idle');
      setBubble(null);
    }, hold);
  };

  // react to wins; then, once things settle, recount XP for a tier-up
  useEffect(() => {
    if (!reaction.at) return;
    show(reaction.mood, reaction.text);
    clearTimeout(recount.current);
    recount.current = setTimeout(async () => {
      await load();
      const { tier: now, record: r } = useGlo.getState();
      if (now > r.seenTier) {
        show('spin', `Tier ${now}!`, 5000, { link: 'Claim it →', gold: true });
        markSeen();
      }
    }, 1500);
  }, [reaction.at]);

  // the dashboard: say hello once Glo's state is loaded
  const greeted = useRef(false);
  useEffect(() => {
    if (!greet || !loaded || greeted.current || record.hidden) return;
    greeted.current = true;
    let last = 0;
    try {
      last = Number(localStorage.getItem(LAST_VISIT)) || 0;
      localStorage.setItem(LAST_VISIT, String(Date.now()));
    } catch {
      // private mode: no "welcome back"
    }
    const waiting = TIERS.filter((t) => t.tier <= tier && t.tier <= FREE_TIER_CAP && !record.claimed.includes(t.tier)).length;
    if (last && Date.now() - last > AWAY) {
      // napping, then wakes up happy to see you
      setMood('sleepy');
      timer.current = setTimeout(() => show('happy', "You're back!", 2600), 1800);
    } else if (tier > record.seenTier) {
      show('spin', `Tier ${tier}!`, 5000, { link: 'Claim it →', gold: true });
      markSeen();
    } else if (waiting > 0) {
      timer.current = setTimeout(() => show('happy', `${waiting} ${waiting === 1 ? 'reward' : 'rewards'} waiting ✦`, 4200, { link: 'See →', gold: true }), 900);
    }
  }, [greet, loaded]);

  if (!loaded) return null;

  if (record.hidden) {
    return (
      <button
        type="button"
        onClick={() => setHidden(false)}
        aria-label="Bring Glo back"
        title="Bring Glo back"
        className="fixed bottom-4 right-4 z-40 grid h-10 w-10 place-items-center rounded-full border border-border bg-surface text-[#fdba74] shadow-[0_10px_30px_-12px_rgba(0,0,0,0.9)] transition-colors hover:border-accent/50"
      >
        <Sparkle className="h-4 w-4" />
      </button>
    );
  }

  // the bubble opens toward the middle of the screen, so it never runs off an edge
  const onLeft = !!spot && window.innerWidth - spot.right < window.innerWidth / 2;
  const nearTop = !!spot && spot.bottom > window.innerHeight * 0.55;

  return (
    // The box is exactly Glo's size; the bubble and tier tag float around it, so Glo
    // never shifts when it talks. Phones: a bit smaller, so it never crowds the page's buttons.
    <div
      ref={wrap}
      style={spot ? { right: spot.right, bottom: spot.bottom } : undefined}
      className={`group fixed bottom-7 right-2 z-40 max-sm:scale-[0.8] sm:bottom-10 sm:right-5 ${onLeft ? 'origin-bottom-left' : 'origin-bottom-right'}`}
    >
      <AnimatePresence>
        {bubble && (
          <motion.div
            key={bubble.text}
            initial={{ opacity: 0, y: nearTop ? -8 : 8, scale: 0.9 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: nearTop ? -4 : 4, scale: 0.95 }}
            transition={{ type: 'spring', stiffness: 420, damping: 26 }}
            role="status"
            className={`absolute w-max max-w-[15rem] rounded-2xl border border-border bg-surface px-3 py-2 text-sm font-bold text-ink shadow-[0_14px_34px_-14px_rgba(0,0,0,0.9)] ${
              nearTop ? 'top-full mt-6' : 'bottom-full mb-1'
            } ${onLeft ? `left-2 ${nearTop ? 'rounded-tl-md' : 'rounded-bl-md'}` : `right-2 ${nearTop ? 'rounded-tr-md' : 'rounded-br-md'}`}`}
          >
            <span className={bubble.gold ? 'text-gold' : ''}>{bubble.text}</span>
            {bubble.link && (
              <Link to="/rewards" className="ml-2 text-xs font-semibold text-accent underline-offset-2 hover:underline">
                {bubble.link}
              </Link>
            )}
          </motion.div>
        )}
      </AnimatePresence>

      <div
        className={`relative touch-none select-none ${dragging ? 'cursor-grabbing' : 'cursor-grab'}`}
        title="Drag me anywhere"
        onPointerDown={onPointerDown}
      >
        <Glo
          look={lookOf(record)}
          mood={mood}
          replay={replay}
          size={72}
          interactive
          onPet={() => {
            // the click that ends a drag isn't a pet
            if (dragged.current) {
              dragged.current = false;
              return;
            }
            show('happy', '', 1400);
          }}
          className="cursor-[inherit]!"
          emote={emote?.id ?? null}
          emoteKey={emote?.key ?? 0}
          label="Glo, your companion. Click to pet, drag to move."
        />
        <button
          type="button"
          onClick={() => setHidden(true)}
          aria-label="Hide Glo"
          title="Hide Glo"
          className="absolute -left-1 -top-1 grid h-6 w-6 place-items-center rounded-full border border-border bg-surface text-xs text-muted opacity-0 transition-opacity hover:text-ink focus-visible:opacity-100 group-hover:opacity-100"
        >
          ×
        </button>
      </div>
      {/* tier at a glance; the Rewards page has the rest */}
      <Link to="/rewards" className="absolute left-1/2 top-full -mt-1 -translate-x-1/2 whitespace-nowrap rounded-full bg-surface/90 px-2 py-0.5 text-[10px] font-bold text-muted ring-1 ring-border hover:text-ink">
        Tier {tier}
      </Link>
    </div>
  );
};

export default GloCompanion
