import { useEffect, useRef, useState, type KeyboardEvent } from 'react'
import { AnimatePresence, motion, useMotionValue, useTransform, type PanInfo } from 'motion/react'
import Rewrite from '~/components/review/Rewrite'
import PointsChip from '~/components/score/PointsChip'
import DeckEndCard, { type DeckCounts } from '~/components/review/DeckEndCard'
import Sparkle from '~/components/ui/Sparkle'
import PassIcon, { PASS_STYLE } from '~/components/ui/PassIcon'
import { IMPACT_STYLE, topFixes, type RankedFix } from '~/lib/score'
import { fixKey, fixState, useFixProgress, type Dispute, type FixState, type FixStatus } from '~/lib/progress'
import { recheckTarget, useRecheck } from '~/lib/recheck'
import { computePoints } from '~/lib/points'
import { bucketOf, deckRank, originOf, type SummaryBucket, type TipOrigin } from '~/lib/revision'
import { useReadOnly } from '~/lib/readOnly'
import { useGloReaction } from '~/lib/glo/store'

// impact as colored text (not a chip) on the card header
const IMPACT_TEXT: Record<TipImpact, string> = {
  high: 'text-badge-red-text',
  medium: 'text-badge-yellow-text',
  low: 'text-muted',
};

// How the stack looks: depth 0 is the card on top, 1-2 peek out behind it.
const STACK_DEPTH = 3;
const SWIPE_DISTANCE = 90;
const SWIPE_VELOCITY = 500;
// How long the "Resolved" stamp shows before the deck moves to the next open fix.
const ADVANCE_DELAY = 650;

// dir > 0 = going forward, dir < 0 = going back.
// fly = where the card that's leaving goes: right when resolved (swipe or
// button), left when saved for later, down when passed. Without one, plain
// navigation: forward flies off to the left, back sinks behind the stack.
type Fly = 'left' | 'right' | 'down' | null;
type DeckMotion = { dir: number; fly: Fly };

const FLY_OUT = { duration: 0.35, ease: [0.4, 0, 1, 1] as const };
const cardVariants = {
  enter: ({ dir }: DeckMotion) =>
    dir > 0
      ? { x: 0, y: STACK_DEPTH * 20, scale: 1 - STACK_DEPTH * 0.05, opacity: 0, rotate: 0 }
      : { x: -360, y: 0, scale: 1, opacity: 0, rotate: -10 },
  exit: ({ dir, fly }: DeckMotion) =>
    fly === 'right'
      ? { x: 420, opacity: 0, rotate: 14, transition: FLY_OUT }
      : fly === 'left' || (!fly && dir > 0)
        ? { x: -420, opacity: 0, rotate: -14, transition: FLY_OUT }
        : fly === 'down'
          ? { y: 140, scale: 0.9, opacity: 0, transition: FLY_OUT }
          : { y: STACK_DEPTH * 20, scale: 1 - STACK_DEPTH * 0.05, opacity: 0 },
};

const atDepth = (depth: number) => ({
  x: 0,
  rotate: 0,
  y: depth * 20,
  scale: 1 - depth * 0.05,
  opacity: depth === 0 ? 1 : 1 - depth * 0.3,
});

type DeckItem = { kind: 'fix'; fix: RankedFix; n: number; status?: FixState; points?: number; dispute?: Dispute; origin?: TipOrigin | null } | { kind: 'end' };

/** On a revised version: is this fix new, or did it come from the version before? */
const OriginChip = ({ origin }: { origin?: TipOrigin | null }) => {
  if (!origin) return null;
  if (origin.kind === 'new') return <span className="rounded-full bg-accent/15 px-2.5 py-1 font-semibold text-accent">New</span>;
  if (origin.kind === 'still-there')
    return <span className="rounded-full bg-badge-yellow px-2.5 py-1 font-semibold text-badge-yellow-text">Still there from v{origin.version}</span>;
  return <span className="rounded-full border border-border px-2.5 py-1 font-semibold text-muted">From v{origin.version}</span>;
};

const CheckIcon = ({ className = 'h-4 w-4' }: { className?: string }) => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" className={className}>
    <path d="M5 12.5l4.5 4.5L19 7.5" />
  </svg>
);

/** The stamp that lands on the middle of a card when it's resolved or corrected. */
const Stamp = ({ status }: { status: FixState }) => (
  <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
    <motion.span
      initial={{ opacity: 0, scale: 1.6, rotate: -4 }}
      animate={{ opacity: 1, scale: 1, rotate: -8 }}
      transition={{ type: 'spring', stiffness: 420, damping: 18 }}
      className={`inline-flex items-center gap-2 rounded-2xl border-[3px] px-5 py-2 text-xl font-extrabold uppercase tracking-[0.16em] shadow-[0_12px_40px_-12px_rgba(0,0,0,0.9)] ${
        status === 'resolved'
          ? 'border-badge-green-text bg-surface text-badge-green-text'
          : status === 'corrected'
            ? 'border-[#fbbf24] bg-surface text-[#fcd34d] shadow-[0_0_30px_rgba(251,191,36,0.45)]'
            : 'border-muted/60 bg-surface text-muted'
      }`}
    >
      {status === 'resolved' ? <><CheckIcon className="h-5 w-5" /> Resolved</> : <><Sparkle className="h-5 w-5" /> Corrected</>}
    </motion.span>
  </div>
);

// keeps a click on these buttons from also flipping or dragging the card
const stop = (e: { stopPropagation: () => void }) => e.stopPropagation();

/**
 * Inside a passed card: why pass? Either the AI got it wrong (recheck, and the
 * points can come back) or it's fair and you're just not doing it. Once
 * rechecked, it shows what the AI said instead.
 */
const PassPrompt = ({
  points, dispute, carriedFrom, onRecheck, onNext,
}: { points?: number; dispute?: Dispute; carriedFrom?: number; onRecheck: () => void; onNext: () => void }) => {
  const readOnly = useReadOnly();
  return (
  <motion.div
    initial={{ opacity: 0 }}
    animate={{ opacity: 1 }}
    transition={{ duration: 0.25 }}
    className="absolute inset-0 flex flex-col items-center justify-center gap-3 rounded-[25px] bg-surface/40 p-6 text-center sm:p-8"
  >
    <motion.span
      initial={{ opacity: 0, scale: 1.5, rotate: -2 }}
      animate={{ opacity: 1, scale: 1, rotate: -6 }}
      transition={{ type: 'spring', stiffness: 420, damping: 18 }}
      className="inline-flex items-center gap-1.5 rounded-xl border-2 border-[#38bdf8]/70 bg-surface px-3 py-1 text-xs font-extrabold uppercase tracking-[0.18em] text-[#7dd3fc]"
    >
      <PassIcon className="h-3.5 w-3.5" /> Passed
    </motion.span>
    {dispute ? (
      <>
        <p className="text-2xl font-bold text-ink">The AI kept its call</p>
        <p className="line-clamp-2 max-w-sm text-sm leading-6 text-muted">{dispute.reply}</p>
      </>
    ) : (
      <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.12 }} className="flex flex-col items-center gap-2">
        <p className="text-2xl font-bold text-ink sm:text-3xl">{readOnly ? 'You passed this one' : carriedFrom ? `You passed this on v${carriedFrom}` : 'Why pass on this one?'}</p>
        {!readOnly && <p className="max-w-sm text-sm text-muted">
          {points ? (
            <>If the AI got it wrong, a recheck can win back its <span className="font-semibold text-ink">{points} {points === 1 ? 'pt' : 'pts'}</span>.</>
          ) : (
            'If the AI got it wrong, it can take another look.'
          )}
        </p>}
      </motion.div>
    )}
    <motion.div
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ delay: 0.2 }}
      className="mt-1 flex flex-wrap justify-center gap-2"
      onPointerDown={stop}
      onClick={stop}
    >
      {dispute ? (
        <button type="button" onClick={onRecheck} className="back-button rounded-full px-4 py-2 text-sm font-semibold">
          See why
        </button>
      ) : (
        !readOnly && (
          <button type="button" onClick={onRecheck} className="primary-button inline-flex w-fit items-center gap-1.5 px-4 py-2 text-sm font-semibold hover:primary-gradient-hover">
            <Sparkle className="h-4 w-4" /> The AI got it wrong
          </button>
        )
      )}
      <button type="button" onClick={onNext} className="back-button rounded-full px-4 py-2 text-sm font-semibold">
        {dispute || carriedFrom || readOnly ? 'Next fix →' : "It's fair, just pass"}
      </button>
    </motion.div>
  </motion.div>
  );
};

const Front = ({
  fix, n, total, status, points, dispute, origin, onRecheck, onNext,
}: {
  fix: RankedFix; n: number; total: number; status?: FixState; points?: number; dispute?: Dispute; origin?: TipOrigin | null;
  onRecheck: () => void; onNext: () => void;
}) => (
  <div className="relative h-full">
    <div
      aria-hidden={status === 'ignored'}
      className={`flex h-full flex-col justify-between gap-4 p-6 transition-[opacity,filter] duration-300 sm:p-7 ${
        status === 'ignored' ? 'select-none opacity-40 blur-[6px]' : status ? 'opacity-45' : ''
      }`}
    >
      {/* "Fix 1 of 10", then plain "Skills · High impact", points and where it came from on the right */}
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2 text-xs">
        <span className="rounded-full primary-gradient px-2.5 py-1 font-bold text-white">Fix {n} of {total}</span>
        <span className="font-semibold text-muted">
          {fix.categoryLabel}
          {fix.impact && (
            <>
              <span aria-hidden className="mx-1.5 text-muted/50">·</span>
              <span className={IMPACT_TEXT[fix.impact]}>{IMPACT_STYLE[fix.impact].label}</span>
            </>
          )}
        </span>
        <span className="ml-auto flex items-center gap-2">
          <OriginChip origin={origin} />
          <PointsChip points={points} status={status} className="px-2.5! py-1! text-xs!" />
        </span>
      </div>

      <p className={`text-2xl font-bold leading-snug text-ink sm:text-3xl ${status === 'resolved' ? 'line-through decoration-badge-green-text/60' : ''}`}>
        {fix.tip}
      </p>

      <div className="flex items-center justify-between gap-3 text-sm text-muted">
        <span className="inline-flex items-center gap-1.5">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="h-4 w-4">
            <path d="M21 12a9 9 0 1 1-3-6.7L21 8" />
            <path d="M21 3v5h-5" />
          </svg>
          Tap to see how
        </span>
        {fix.suggestion && <span className="rounded-full bg-accent/15 px-2.5 py-1 text-xs font-semibold text-accent">Rewrite inside ✎</span>}
      </div>
    </div>
    {status === 'ignored' ? (
      <PassPrompt
        points={points}
        dispute={dispute}
        carriedFrom={origin?.kind === 'carried' && origin.decision === 'passed' ? origin.version : undefined}
        onRecheck={onRecheck}
        onNext={onNext}
      />
    ) : status ? (
      <Stamp status={status} />
    ) : null}
  </div>
);

const Back = ({ fix }: { fix: RankedFix }) => (
  <div className="flex h-full flex-col gap-3 overflow-y-auto p-6 sm:p-7">
    <p className="text-xs font-semibold uppercase tracking-[0.16em] text-accent">How to fix it</p>
    <p className="text-lg font-semibold text-ink">{fix.tip}</p>
    {fix.explanation && <p className="text-sm leading-6 text-muted">{fix.explanation}</p>}
    <Rewrite quote={fix.quote} suggestion={fix.suggestion} />
    <p className="mt-auto pt-2 text-xs text-muted">Tap to flip back</p>
  </div>
);

/** One card in the stack. Only the top card can be dragged or flipped. */
const DeckCard = ({
  item, depth, deckMotion, total, counts, flipped, onFlip, onSwipe, onRestart, onReviewOpen, onRecheck, onNext, reviseHref,
}: {
  item: DeckItem; depth: number; deckMotion: DeckMotion; total: number; counts: DeckCounts; flipped: boolean;
  onFlip: () => void; onSwipe: (side: 'left' | 'right') => void; onRestart: () => void; onReviewOpen: () => void;
  onRecheck: () => void; onNext: () => void; reviseHref: string;
}) => {
  const isTop = depth === 0;
  const x = useMotionValue(0);
  // tilt while dragging, like a real card
  const dragRotate = useTransform(x, [-220, 220], [-12, 12]);
  // while dragging, the card tints toward what letting go will do
  const resolveHint = useTransform(x, [15, SWIPE_DISTANCE], [0, 1]);
  const laterHint = useTransform(x, [-SWIPE_DISTANCE, -15], [1, 0]);

  // Releasing a swipe also counts as a tap; remember the drag so it doesn't flip.
  const dragged = useRef(false);
  const handleTap = (e: MouseEvent | TouchEvent | PointerEvent) => {
    if (dragged.current) {
      dragged.current = false;
      return;
    }
    // a button inside the card (the passed card's answers) isn't a tap on the card
    if (e.target instanceof Element && e.target.closest('button')) return;
    onFlip();
  };

  // Like Quizlet: right = "got it" (resolved), left = "not yet" (come back later).
  const handleDragEnd = (_: unknown, info: PanInfo) => {
    if (info.offset.x > SWIPE_DISTANCE || info.velocity.x > SWIPE_VELOCITY) onSwipe('right');
    else if (info.offset.x < -SWIPE_DISTANCE || info.velocity.x < -SWIPE_VELOCITY) onSwipe('left');
  };

  const highImpact = item.kind === 'fix' && item.fix.impact === 'high';

  return (
    <motion.div
      custom={deckMotion}
      variants={cardVariants}
      initial="enter"
      animate={atDepth(depth)}
      exit="exit"
      transition={{ type: 'spring', stiffness: 260, damping: 26 }}
      style={{ x, rotate: isTop ? dragRotate : 0, zIndex: STACK_DEPTH - depth, transformOrigin: 'bottom center' }}
      drag={isTop && item.kind === 'fix' ? 'x' : false}
      dragSnapToOrigin
      dragElastic={0.8}
      onDragStart={() => { dragged.current = true; }}
      onDragEnd={handleDragEnd}
      onTap={isTop && item.kind === 'fix' ? handleTap : undefined}
      className={`absolute inset-0 [perspective:1400px] ${isTop ? 'cursor-grab active:cursor-grabbing' : 'pointer-events-none'}`}
      aria-hidden={!isTop}
    >
      <motion.div
        className="relative h-full w-full [transform-style:preserve-3d]"
        animate={{ rotateY: isTop && flipped ? 180 : 0 }}
        transition={{ type: 'spring', stiffness: 200, damping: 24 }}
      >
        {/* front */}
        <div
          className={`backface-hidden absolute inset-0 rounded-[26px] p-px shadow-[0_24px_60px_-28px_rgba(0,0,0,0.9)] ${isTop && flipped ? 'pointer-events-none' : ''} ${
            item.kind === 'fix' && item.status === 'corrected'
              ? 'bg-gradient-to-br from-[#fbbf24]/80 via-[#f472b6]/40 to-violet/40'
              : item.kind === 'fix' && item.status === 'resolved'
              ? 'bg-gradient-to-br from-badge-green-text/70 via-badge-green-text/30 to-violet/40'
              : highImpact ? 'bg-gradient-to-br from-pink via-orange/70 to-violet/60' : 'bg-gradient-to-br from-violet/80 via-pink/50 to-orange/40'
          }`}
        >
          <div className="h-full rounded-[25px] bg-surface">
            {/* cards waiting behind the top one are blank, so only their edges peek out */}
            {!isTop ? null : item.kind === 'fix' ? (
              <Front fix={item.fix} n={item.n} total={total} status={item.status} points={item.points} dispute={item.dispute} origin={item.origin} onRecheck={onRecheck} onNext={onNext} />
            ) : (
              <DeckEndCard counts={counts} onRestart={onRestart} onReviewOpen={onReviewOpen} reviseHref={reviseHref} />
            )}
          </div>
        </div>
        {/* back (the side facing away still catches clicks in Chrome, so it's switched off until flipped) */}
        {isTop && item.kind === 'fix' && (
          <div className={`backface-hidden absolute inset-0 rounded-[26px] bg-gradient-to-br from-badge-green-text/50 via-violet/40 to-pink/40 p-px [transform:rotateY(180deg)] ${flipped ? '' : 'pointer-events-none'}`}>
            <div className="h-full rounded-[25px] bg-surface">
              <Back fix={item.fix} />
            </div>
          </div>
        )}
      </motion.div>

      {/* drag feedback, outside the flip so it shows on either side of the card */}
      {isTop && item.kind === 'fix' && (
        <>
          <motion.div
            aria-hidden
            style={{ opacity: resolveHint }}
            className="pointer-events-none absolute inset-0 flex items-start justify-start rounded-[26px] border-2 border-badge-green-text bg-badge-green-text/10 p-5"
          >
            <span className="inline-flex -rotate-6 items-center gap-1.5 rounded-xl border-2 border-badge-green-text bg-surface px-3 py-1 text-[1rem] font-extrabold uppercase tracking-[0.14em] text-badge-green-text">
              <CheckIcon /> Resolved
            </span>
          </motion.div>
          <motion.div
            aria-hidden
            style={{ opacity: laterHint }}
            className="pointer-events-none absolute inset-0 flex items-start justify-end rounded-[26px] border-2 border-badge-yellow-text bg-badge-yellow-text/10 p-5"
          >
            <span className="rotate-6 rounded-xl border-2 border-badge-yellow-text bg-surface px-3 py-1 text-[1rem] font-extrabold uppercase tracking-[0.14em] text-badge-yellow-text">
              Later
            </span>
          </motion.div>
        </>
      )}
    </motion.div>
  );
};

/** Every fix as a flash card: flip for the how-to, then resolve or pass on it. */
interface FixDeckProps {
  feedback: Feedback;
  reviseHref?: string;
  /** what the user decided on the version before (revisions with memory) */
  history?: PriorTip[];
  /** from the results card: go to the first card in this bucket (at = when asked, so repeats work) */
  jumpRequest?: { bucket: SummaryBucket; at: number } | null;
}

const FixDeck = ({ feedback, reviseHref = '/upload', history, jumpRequest }: FixDeckProps) => {
  const readOnly = useReadOnly();
  // on a revision: still-there first, then not-yet-done, then new, then settled carry-overs
  const fixes = history?.length
    ? topFixes(feedback, Infinity)
        .map((fix, i) => ({ fix, i, rank: deckRank(originOf(fix, history)) }))
        .sort((a, b) => a.rank - b.rank || a.i - b.i)
        .map(({ fix }) => fix)
    : topFixes(feedback, Infinity);
  const keys = fixes.map((fix) => fixKey(fix.category, fix));
  const statuses = useFixProgress((s) => s.statuses);
  const disputes = useFixProgress((s) => s.disputes);
  const openRecheck = useRecheck((s) => s.open);
  const setStatus = useFixProgress((s) => s.setStatus);
  const saveError = useFixProgress((s) => s.error);
  const points = computePoints(feedback, statuses, disputes);

  // "+4" floating up from the counter each time a fix is resolved
  const [pops, setPops] = useState<{ id: number; points: number }[]>([]);
  const popId = useRef(0);
  const celebrate = (key: string) => {
    const pts = points.byKey[key];
    if (!pts) return;
    // Glo cheers in the corner
    useGloReaction.getState().react('happy', `+${pts} ${pts === 1 ? 'pt' : 'pts'}!`);
    const id = ++popId.current;
    setPops((p) => [...p, { id, points: pts }]);
    setTimeout(() => setPops((p) => p.filter((x) => x.id !== id)), 1200);
  };
  const clearError = useFixProgress((s) => s.clearError);

  const [index, setIndex] = useState(0);
  const [deckMotion, setDeckMotion] = useState<DeckMotion>({ dir: 1, fly: null });
  const [flipped, setFlipped] = useState(false);
  const advanceTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  useEffect(() => () => clearTimeout(advanceTimer.current), []);

  const items: DeckItem[] = [
    ...fixes.map((fix, i) => ({
      kind: 'fix' as const, fix, n: i + 1, status: fixState(keys[i], statuses, disputes), points: points.byKey[keys[i]], dispute: disputes[keys[i]], origin: originOf(fix, history),
    })),
    { kind: 'end' },
  ];
  const visible = items.slice(index, index + STACK_DEPTH);
  const atEnd = index >= fixes.length;
  const current = atEnd ? undefined : statuses[keys[index]];
  const corrected = !atEnd && disputes[keys[index]]?.userIsRight === true;

  const resolved = keys.filter((k) => statuses[k] === 'resolved').length;
  const ignored = keys.filter((k) => statuses[k] === 'ignored').length;
  const correctedCount = keys.filter((k) => disputes[k]?.userIsRight).length;
  const counts: DeckCounts = {
    total: fixes.length, resolved, ignored, corrected: correctedCount, open: fixes.length - resolved - ignored,
    current: points.current, wonBack: points.wonBack, projected: points.projected,
  };

  const jump = (i: number, fly: Fly = null) => {
    clearTimeout(advanceTimer.current);
    if (i === index) return;
    setDeckMotion({ dir: i > index ? 1 : -1, fly });
    setFlipped(false);
    setIndex(i);
  };
  const go = (d: number) => jump(Math.min(Math.max(index + d, 0), fixes.length));

  // "still there" / "new" on the results card: open the first card of that kind
  useEffect(() => {
    if (!jumpRequest) return;
    const i = fixes.findIndex((fix) => bucketOf(originOf(fix, history)) === jumpRequest.bucket);
    if (i >= 0) jump(i);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [jumpRequest?.at]);

  // The next fix that still needs attention: after this one first, then
  // wrapping around. Read from the store, which already has the latest click.
  const nextOpenAfter = (from: number) => {
    const latest = useFixProgress.getState().statuses;
    const order = [...fixes.keys()].filter((i) => i > from).concat([...fixes.keys()].filter((i) => i < from));
    return order.find((i) => !latest[keys[i]]) ?? fixes.length;
  };

  const act = (status: FixStatus) => {
    if (atEnd || corrected || readOnly) return;
    const key = keys[index];
    // pressing the active button again undoes it
    if (current === status) {
      setStatus(key, null);
      return;
    }
    setStatus(key, status);
    // not saved (e.g. progress still loading): stay put, the error explains why
    if (useFixProgress.getState().statuses[key] !== status) return;
    setFlipped(false);
    clearTimeout(advanceTimer.current);
    // a passed card stays put and asks why: was the AI wrong?
    if (status === 'ignored') return;
    celebrate(key);
    const from = index;
    // stamp first, then the card leaves the way the swipe would have sent it
    advanceTimer.current = setTimeout(() => jump(nextOpenAfter(from), 'right'), ADVANCE_DELAY);
  };

  // the passed card's two answers
  const deckRef = useRef<HTMLDivElement>(null);
  const recheckCurrent = () => {
    if (atEnd) return;
    // an older version can show a finished recheck, not start one
    if (readOnly && !disputes[keys[index]]) return;
    openRecheck(recheckTarget(fixes[index].category, fixes[index], points.byKey[keys[index]]));
  };
  const passToNext = () => {
    if (atEnd) return;
    jump(nextOpenAfter(index), 'down');
    deckRef.current?.focus({ preventScroll: true });
  };

  // Swipe right = resolved, swipe left = keep it open and come back later
  // (it reappears after the other open fixes). Both move on right away.
  const swipe = (side: 'left' | 'right') => {
    if (atEnd) return;
    const key = keys[index];
    if (side === 'right' && current !== 'resolved' && !corrected && !readOnly) {
      setStatus(key, 'resolved');
      if (useFixProgress.getState().statuses[key] !== 'resolved') return;
      celebrate(key);
    }
    jump(nextOpenAfter(index), side);
  };

  const onKeyDown = (e: KeyboardEvent) => {
    if (e.target !== e.currentTarget) return;
    if (e.key === 'ArrowRight') { e.preventDefault(); go(1); }
    else if (e.key === 'ArrowLeft') { e.preventDefault(); go(-1); }
    else if ((e.key === ' ' || e.key === 'Enter') && !atEnd) { e.preventDefault(); setFlipped((f) => !f); }
    else if (e.key.toLowerCase() === 'r' && !atEnd) { e.preventDefault(); act('resolved'); }
    else if (['p', 's', 'i'].includes(e.key.toLowerCase()) && !atEnd) { e.preventDefault(); act('ignored'); }
    else if (e.key.toLowerCase() === 'w' && current === 'ignored' && !corrected) { e.preventDefault(); recheckCurrent(); }
    else if (e.key.toLowerCase() === 'n' && current === 'ignored') { e.preventDefault(); passToNext(); }
  };

  if (fixes.length === 0) {
    return (
      <section className="review-card items-center text-center">
        <span className="text-4xl">✨</span>
        <p className="text-xl font-bold text-ink">No fixes needed</p>
        <p className="text-sm text-muted">The AI didn't flag anything to improve. Check the breakdown for what's working.</p>
      </section>
    );
  }

  return (
    <section className="review-card">
      <div className="flex items-end justify-between gap-3">
        <div className="flex flex-col gap-1">
          <h3 className="text-2xl font-bold text-ink">
            Your fixes, <span className="text-gradient">one at a time</span>
          </h3>
          {readOnly ? (
            <p className="text-sm text-muted">
              An older version, so it's view only. Keep fixing on{' '}
              <a href={readOnly.latestHref} className="font-semibold text-accent underline-offset-2 hover:underline">V{readOnly.latestVersion} →</a>
            </p>
          ) : (
          <p className="text-sm text-muted">
            Tap a card to see how. Swipe <span className="font-semibold text-badge-green-text">right</span> once it's fixed,{' '}
            <span className="font-semibold text-badge-yellow-text">left</span> to come back later.
          </p>
          )}
        </div>
        <div className="relative shrink-0 text-right text-sm text-muted">
          <p>
            <span className="text-lg font-bold text-ink">{counts.open}</span> left
          </p>
          <p className="text-xs" aria-live="polite">
            {points.available > 0 ? (
              <>
                <span className="text-gold font-extrabold tabular-nums">+{points.wonBack + points.corrected}</span> of {points.available} pts won back
              </>
            ) : (
              `${resolved} resolved · ${ignored} passed`
            )}
          </p>
          <AnimatePresence>
            {pops.map((pop) => (
              <motion.span
                key={pop.id}
                aria-hidden
                initial={{ opacity: 0, y: 8, scale: 0.7 }}
                animate={{ opacity: [0, 1, 1, 0], y: -34, scale: 1.15 }}
                transition={{ duration: 1.1, ease: 'easeOut', times: [0, 0.15, 0.7, 1] }}
                className="text-gold pointer-events-none absolute -top-3 right-0 text-2xl font-extrabold drop-shadow-[0_4px_14px_rgba(251,191,36,0.7)]"
              >
                +{pop.points} ✦
              </motion.span>
            ))}
          </AnimatePresence>
        </div>
      </div>

      {/* progress: one segment per fix, coloured by status; click one to jump */}
      <div className="flex gap-1.5" role="tablist" aria-label="Fixes">
        {fixes.map((f, i) => {
          const s = statuses[keys[i]];
          return (
            <button
              key={`${keys[i]}-${i}`}
              type="button"
              role="tab"
              aria-selected={i === index}
              aria-label={`Fix ${i + 1}: ${f.tip}${s ? ` (${s === 'ignored' ? 'passed' : s})` : ''}`}
              onClick={() => jump(i)}
              className={`group h-2 flex-1 rounded-full bg-base/70 py-0 ${i === index ? 'ring-1 ring-ink/70 ring-offset-1 ring-offset-surface' : ''}`}
            >
              <span
                className={`block h-full rounded-full transition-all duration-500 ${
                  disputes[keys[i]]?.userIsRight ? 'bg-gold' : s === 'resolved' ? 'primary-gradient' : s === 'ignored' ? 'bg-[#38bdf8]/55' : 'bg-transparent group-hover:bg-surface-2'
                }`}
              />
            </button>
          );
        })}
      </div>

      {/* the deck */}
      <div
        id="fix-deck"
        ref={deckRef}
        tabIndex={0}
        onKeyDown={onKeyDown}
        aria-roledescription="flash cards"
        aria-label={
          atEnd
            ? `${counts.open} fixes still open`
            : `Fix ${index + 1} of ${fixes.length}: ${fixes[index].tip}.${current ? ` Marked ${current === 'ignored' ? 'passed' : current}.` : ''} ${
                flipped ? 'Showing how to fix it.' : readOnly ? 'View only. Space flips.' : current === 'ignored' && !corrected ? 'W if the AI got it wrong, N to just pass.' : 'Space flips, R resolves, P passes.'
              }`
        }
        className="relative mb-6 h-[400px] rounded-[26px] outline-none focus-visible:ring-2 focus-visible:ring-accent/60 sm:h-[360px]"
      >
        <AnimatePresence initial={false} custom={deckMotion}>
          {visible
            .map((item, depth) => (
              <DeckCard
                key={item.kind === 'fix' ? `fix-${item.n}` : 'end'}
                item={item}
                depth={depth}
                deckMotion={deckMotion}
                total={fixes.length}
                counts={counts}
                flipped={flipped}
                onFlip={() => setFlipped((f) => !f)}
                onSwipe={swipe}
                onRestart={() => jump(0)}
                reviseHref={reviseHref}
                onReviewOpen={() => jump(nextOpenAfter(-1))}
                onRecheck={recheckCurrent}
                onNext={passToNext}
              />
            ))
            .reverse() /* render back cards first so the top card paints last */}
        </AnimatePresence>
      </div>

      {saveError && (
        <p role="alert" className="-mt-2 flex items-center justify-center gap-2 text-sm font-semibold text-badge-red-text">
          {saveError}
          <button type="button" onClick={clearError} className="text-muted underline">Dismiss</button>
        </p>
      )}

      <div className="flex items-center justify-between gap-2">
        <button
          type="button"
          onClick={() => go(-1)}
          disabled={index === 0}
          aria-label="Previous fix"
          className="back-button rounded-full px-3.5 py-2 text-sm font-semibold disabled:pointer-events-none disabled:opacity-40"
        >
          ←
        </button>
        <div className="flex flex-1 items-center justify-center gap-2">
          {readOnly && !corrected ? (
            <a
              href={readOnly.latestHref}
              className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-full border border-border px-4 py-2 text-sm font-semibold text-muted transition-colors hover:border-accent/50 hover:text-ink"
            >
              View only · fix on V{readOnly.latestVersion} →
            </a>
          ) : corrected ? (
            <button
              type="button"
              onClick={() => openRecheck(recheckTarget(fixes[index].category, fixes[index], points.byKey[keys[index]]))}
              className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-full bg-[#fbbf24]/15 px-4 py-2 text-sm font-semibold text-[#fcd34d] ring-1 ring-[#fbbf24]/40"
            >
              <Sparkle className="h-4 w-4" /> Corrected<span className="max-sm:hidden"> · see why</span>
            </button>
          ) : (
          <>
          <button
            type="button"
            onClick={() => act('ignored')}
            disabled={atEnd}
            aria-pressed={current === 'ignored'}
            title={current === 'ignored' ? 'Click to undo' : "Not doing this one, or the AI got it wrong. Passed fixes add no points."}
            className={`group inline-flex items-center gap-1.5 whitespace-nowrap rounded-full border px-4 py-2 text-sm font-semibold transition-colors disabled:opacity-40 ${
              current === 'ignored' ? PASS_STYLE.active : PASS_STYLE.idle
            }`}
          >
            <PassIcon className="h-4 w-4 transition-transform group-hover:translate-x-0.5" />
            {current === 'ignored' ? <>Passed<span className="max-sm:hidden"> · undo</span></> : 'Pass'}
          </button>
          <button
            type="button"
            onClick={() => act('resolved')}
            disabled={atEnd}
            aria-pressed={current === 'resolved'}
            title={current === 'resolved' ? 'Click to undo' : undefined}
            className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded-full px-4 py-2 text-sm font-semibold transition-colors disabled:opacity-40 ${
              current === 'resolved'
                ? 'border border-badge-green-text/60 bg-badge-green text-badge-green-text'
                : 'primary-gradient text-white hover:primary-gradient-hover'
            }`}
          >
            <CheckIcon />
            {current === 'resolved' ? <>Resolved<span className="max-sm:hidden"> · undo</span></> : 'Mark resolved'}
          </button>
          </>
          )}
        </div>
        <button
          type="button"
          onClick={() => go(1)}
          disabled={atEnd}
          aria-label="Next fix"
          className="back-button rounded-full px-3.5 py-2 text-sm font-semibold disabled:pointer-events-none disabled:opacity-40"
        >
          →
        </button>
      </div>

    </section>
  );
};

export default FixDeck
