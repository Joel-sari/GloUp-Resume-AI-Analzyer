import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { Link } from 'react-router'
import { AnimatePresence, motion } from 'motion/react'
import Glo, { type Mood } from '~/components/glo/Glo'
import Sparkle from '~/components/ui/Sparkle'
import { lookOf, owns, useGlo, useGloReaction } from '~/lib/glo/store'
import { FREE_TIER_CAP, TIERS, type EmoteId } from '~/lib/glo/rewards'

/** A week away: Glo is napping when you come back (then wakes up happy). */
const AWAY = 7 * 24 * 60 * 60 * 1000;
const LAST_VISIT = 'glo-last-visit';
/**
 * Where Glo lives on this device: a bottom corner (it never sits on the page's
 * content; drag it across and it docks in the nearest one) and how big it is.
 */
const DOCK = 'glo-dock';
type Side = 'left' | 'right';
type Size = 's' | 'm' | 'l';
const SIZES: Record<Size, { px: number; name: string }> = { s: { px: 56, name: 'Small' }, m: { px: 72, name: 'Medium' }, l: { px: 96, name: 'Large' } };
/** No activity for this long and Glo dozes off; any movement wakes it. */
const IDLE = 90 * 1000;
const EDGE = 6;

/**
 * Glo in the corner of the page: calm (breathing, blinking) while you work,
 * reacting only to real moments: a resolved fix, a won recheck, a better new
 * version, a dropped PDF, a new tier. One × hides it on every page; a tiny
 * button brings it back. Drag it to the other corner, or resize it; both are remembered. With `greet` (the dashboard) it also says hello:
 * napping if you've been away a week, a new tier, or rewards waiting.
 */
const GloCompanion = ({ greet = false }: { greet?: boolean }) => {
  const { loaded, record, tier, load, setHidden, markSeen } = useGlo();
  const petEmote = record.equipped.emote;
  const reaction = useGloReaction();
  const [mood, setMood] = useState<Mood>('idle');
  const [bubble, setBubble] = useState<{ text: string; link?: string; gold?: boolean } | null>(null);
  const [replay, setReplay] = useState(0);
  const [emote, setEmote] = useState<{ id: EmoteId; key: number } | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const recount = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  // ---- the corner and size; dragging: a press that moves picks Glo up, a press that doesn't is a pet ----
  const wrap = useRef<HTMLDivElement>(null);
  const [side, setSide] = useState<Side>('right');
  const [size, setSize] = useState<Size>('m');
  const [dragging, setDragging] = useState(false);
  const drag = useRef<{ x: number; y: number; box: DOMRect; moved: boolean } | null>(null);
  const dragged = useRef(false);
  /** where Glo was let go, so it can glide from there into its corner */
  const flip = useRef<DOMRect | null>(null);

  // the saved corner and size (read after mount, so the server and first render agree)
  useEffect(() => {
    try {
      const saved = JSON.parse(localStorage.getItem(DOCK) ?? 'null') as { side?: Side; size?: Size } | null;
      if (saved?.side === 'left') setSide('left');
      if (saved?.size && saved.size in SIZES) setSize(saved.size);
    } catch {
      // nothing saved: bottom right, medium
    }
  }, []);
  const remember = (next: { side: Side; size: Size }) => {
    try {
      localStorage.setItem(DOCK, JSON.stringify(next));
    } catch {
      // storage blocked: it resets on reload
    }
  };

  // glide from where it was dropped into the corner (FLIP: measure, offset, animate to rest)
  const settle = () => {
    const el = wrap.current;
    const from = flip.current;
    flip.current = null;
    if (!el || !from) return;
    el.style.transition = 'none';
    el.style.transform = '';
    const to = el.getBoundingClientRect();
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    el.style.transform = `translate(${from.left - to.left}px, ${from.top - to.top}px)`;
    void el.offsetWidth;
    el.style.transition = 'transform .5s cubic-bezier(.34,1.4,.64,1)';
    el.style.transform = '';
  };
  useLayoutEffect(settle, [side]);

  // the press starts on Glo; the move and release are followed on the whole window,
  // so a quick drag never loses Glo (and a plain click still reaches it as a pet)
  const onPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0 || (e.target as HTMLElement).closest('button')) return;
    const el = wrap.current!;
    el.style.transition = 'none';
    drag.current = { x: e.clientX, y: e.clientY, box: el.getBoundingClientRect(), moved: false };
    dragged.current = false;

    const move = (ev: PointerEvent) => {
      const d = drag.current;
      if (!d) return;
      let dx = ev.clientX - d.x;
      let dy = ev.clientY - d.y;
      if (!d.moved) {
        if (Math.hypot(dx, dy) < 6) return;
        d.moved = true;
        setDragging(true);
        setBubble(null);
        setMood('shocked');
      }
      // carried freely (kept on screen), straight to the element: no re-render per move
      dx = Math.min(Math.max(dx, EDGE - d.box.left), window.innerWidth - EDGE - d.box.right);
      dy = Math.min(Math.max(dy, EDGE - d.box.top), window.innerHeight - EDGE - d.box.bottom);
      el.style.transform = `translate(${dx}px, ${dy}px)`;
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
      // dock in the nearer bottom corner
      const box = el.getBoundingClientRect();
      const next: Side = box.left + box.width / 2 < window.innerWidth / 2 ? 'left' : 'right';
      flip.current = box;
      if (next === side) settle();
      else setSide(next);
      remember({ side: next, size });
      show('happy', '', 1200);
      // if the release isn't followed by a click on Glo, don't swallow the next real pet
      setTimeout(() => (dragged.current = false), 0);
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
    window.addEventListener('pointercancel', up);
  };

  // ---- size: a small picker (Small / Medium / Large) ----
  const [sizing, setSizing] = useState(false);
  const picker = useRef<HTMLDivElement>(null);
  const pickSize = (next: Size) => {
    setSize(next);
    remember({ side, size: next });
  };
  useEffect(() => {
    if (!sizing) return;
    const close = (e: Event) => {
      if (e instanceof KeyboardEvent ? e.key === 'Escape' : !picker.current?.contains(e.target as Node)) setSizing(false);
    };
    document.addEventListener('pointerdown', close);
    document.addEventListener('keydown', close);
    return () => {
      document.removeEventListener('pointerdown', close);
      document.removeEventListener('keydown', close);
    };
  }, [sizing]);

  // ---- dozing: a quiet page puts Glo to sleep; any movement wakes it with a little hop ----
  const [dozing, setDozing] = useState(false);
  const dozingRef = useRef(false);
  const lastActive = useRef(0);
  useEffect(() => {
    lastActive.current = Date.now();
    const wake = () => {
      lastActive.current = Date.now();
      if (!dozingRef.current) return;
      dozingRef.current = false;
      setDozing(false);
      show('happy', '', 1200);
    };
    const tick = setInterval(() => {
      if (!dozingRef.current && Date.now() - lastActive.current > IDLE) {
        dozingRef.current = true;
        setDozing(true);
        setBubble(null);
      }
    }, 5000);
    const events = ['pointermove', 'pointerdown', 'keydown', 'scroll', 'wheel'] as const;
    events.forEach((ev) => window.addEventListener(ev, wake, { passive: true }));
    return () => {
      clearInterval(tick);
      events.forEach((ev) => window.removeEventListener(ev, wake));
    };
  }, []);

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
    const mine = (['dab', 'scuba', 'hype', 'wave', 'huss', 'rockout'] as EmoteId[]).filter((id) => owns(useGlo.getState().record, { kind: 'emote', id }));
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
        className={`fixed bottom-4 z-40 grid ${side === 'left' ? 'left-4' : 'right-4'} h-10 w-10 place-items-center rounded-full border border-border bg-surface text-[#fdba74] shadow-[0_10px_30px_-12px_rgba(0,0,0,0.9)] transition-colors hover:border-accent/50`}
      >
        <Sparkle className="h-4 w-4" />
      </button>
    );
  }

  const onLeft = side === 'left';

  return (
    // The box is exactly Glo's size; the bubble and tier tag float around it, so Glo
    // never shifts when it talks. Phones: a bit smaller, so it never crowds the page's buttons.
    <div
      ref={wrap}
      data-glo-companion
      className={`group fixed bottom-7 z-40 max-sm:scale-[0.8] sm:bottom-10 ${onLeft ? 'left-2 origin-bottom-left sm:left-5' : 'right-2 origin-bottom-right sm:right-5'}`}
    >
      <AnimatePresence>
        {bubble && !sizing && (
          <motion.div
            key={bubble.text}
            initial={{ opacity: 0, y: 8, scale: 0.9 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 4, scale: 0.95 }}
            transition={{ type: 'spring', stiffness: 420, damping: 26 }}
            role="status"
            className={`absolute bottom-full mb-1 w-max max-w-[15rem] rounded-2xl border border-border bg-surface px-3 py-2 text-sm font-bold text-ink shadow-[0_14px_34px_-14px_rgba(0,0,0,0.9)] ${
              onLeft ? 'left-2 rounded-bl-md' : 'right-2 rounded-br-md'
            }`}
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
        onPointerDown={onPointerDown}
      >
        <Glo
          look={lookOf(record)}
          mood={dozing && mood === 'idle' ? 'sleepy' : mood}
          replay={replay}
          size={SIZES[size].px}
          interactive
          onPet={() => {
            // the click that ends a drag isn't a pet
            if (dragged.current) {
              dragged.current = false;
              return;
            }
            // your pet emote, if you picked one in the Wardrobe
            if (petEmote) {
              setEmote((e) => ({ id: petEmote, key: (e?.key ?? 0) + 1 }));
              show('happy', '', 2600);
            } else show('happy', '', 1400);
          }}
          className="cursor-[inherit]!"
          emote={emote?.id ?? null}
          emoteKey={emote?.key ?? 0}
          label="Glo, your companion. Click to pet, drag to move to the other corner."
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
        <button
          type="button"
          onClick={() => setSizing((o) => !o)}
          aria-label={`Glo size: ${SIZES[size].name}. Change size`}
          aria-expanded={sizing}
          className={`absolute -right-1 -top-1 grid h-6 w-6 place-items-center rounded-full border bg-surface transition-opacity hover:text-ink focus-visible:opacity-100 group-hover:opacity-100 ${
            sizing ? 'border-accent/60 text-ink opacity-100' : 'border-border text-muted opacity-0'
          }`}
        >
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" className="h-3 w-3" aria-hidden>
            <path d="M15 3h6v6M9 21H3v-6M21 3l-7 7M3 21l7-7" />
          </svg>
        </button>
        {/* asleep: a few drifting z's */}
        {dozing && mood === 'idle' && (
          <span aria-hidden className="pointer-events-none absolute -top-3 right-1 flex gap-0.5 font-bold text-[#c4b5fd]">
            <span className="anim-float text-[10px]" style={{ ['--dur' as string]: '2.4s' }}>z</span>
            <span className="anim-float -mt-2 text-xs" style={{ ['--dur' as string]: '2.4s', ['--delay' as string]: '.4s' }}>z</span>
          </span>
        )}
      </div>

      {/* the size picker: three sizes, each shown as a bigger star */}
      <AnimatePresence>
        {sizing && (
          <motion.div
            ref={picker}
            role="radiogroup"
            aria-label="Glo size"
            initial={{ opacity: 0, y: 6, scale: 0.95 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 4, scale: 0.97 }}
            transition={{ duration: 0.15 }}
            className={`absolute bottom-full mb-2 flex items-end gap-1 rounded-2xl border border-border bg-surface p-1.5 shadow-[0_18px_40px_-14px_rgba(0,0,0,0.9)] ${onLeft ? 'left-0' : 'right-0'}`}
          >
            {(Object.keys(SIZES) as Size[]).map((k, i) => (
              <button
                key={k}
                type="button"
                role="radio"
                aria-checked={size === k}
                onClick={() => pickSize(k)}
                className={`flex w-16 flex-col items-center gap-1 rounded-xl px-2 pb-1.5 pt-2 text-[11px] font-semibold transition-colors ${
                  size === k ? 'primary-gradient text-white' : 'text-muted hover:bg-surface-2 hover:text-ink'
                }`}
              >
                <Sparkle className={['h-3 w-3', 'h-4 w-4', 'h-5 w-5'][i]} />
                {SIZES[k].name}
              </button>
            ))}
          </motion.div>
        )}
      </AnimatePresence>
      {/* tier at a glance; the Rewards page has the rest */}
      <Link to="/rewards" className="absolute left-1/2 top-full -mt-1 -translate-x-1/2 whitespace-nowrap rounded-full bg-surface/90 px-2 py-0.5 text-[10px] font-bold text-muted ring-1 ring-border hover:text-ink">
        Tier {tier}
      </Link>
    </div>
  );
};

export default GloCompanion
