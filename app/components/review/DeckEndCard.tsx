import { Link } from 'react-router'
import { motion, useReducedMotion } from 'motion/react'
import AnimatedNumber from '~/components/ui/AnimatedNumber'
import Sparkle from '~/components/ui/Sparkle'

export interface DeckCounts {
  total: number;
  resolved: number;
  ignored: number; // shown as "passed"
  corrected: number;
  open: number;
  current: number;
  wonBack: number;
  projected: number;
}

const COLORS = ['#fbbf24', '#f472b6', '#a855f7', '#fde68a', '#f97316', '#4ade80'];

// Confetti, with fixed "random" values so every piece flies the same way each time.
const CONFETTI = Array.from({ length: 44 }, (_, i) => {
  const rand = (n: number) => {
    const x = Math.sin(i * 912.7 + n * 78.2) * 43758.5;
    return x - Math.floor(x);
  };
  return {
    x: (rand(1) - 0.5) * 560,
    peak: -(110 + rand(2) * 140),
    fall: 200 + rand(3) * 180,
    rotate: (rand(4) - 0.5) * 900,
    delay: rand(5) * 0.18,
    color: COLORS[i % COLORS.length],
    w: 5 + rand(6) * 6,
    h: 8 + rand(7) * 9,
    round: i % 5 === 0,
  };
});

const stagger = (i: number) => ({
  initial: { opacity: 0, y: 14 },
  animate: { opacity: 1, y: 0 },
  transition: { delay: 0.35 + i * 0.12, duration: 0.5, ease: [0.22, 1, 0.36, 1] as const },
});

/** All fixes handled: a medal, rays, confetti and the projected score. */
const Celebration = ({ counts, onRestart, reviseHref }: { counts: DeckCounts; onRestart: () => void; reviseHref: string }) => {
  const reduceMotion = useReducedMotion();
  return (
    <div className="relative flex h-full flex-col items-center justify-center gap-4 overflow-hidden rounded-[25px] p-6 text-center sm:p-8">
      {/* warm light behind everything */}
      <div aria-hidden className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_50%_32%,rgba(251,191,36,0.22),rgba(244,114,182,0.08)_40%,transparent_70%)]" />

      {/* the medal, with rays turning slowly behind it */}
      <div className="relative flex h-24 w-24 items-center justify-center">
        <motion.span
          aria-hidden
          className="absolute -inset-16 rounded-full bg-[repeating-conic-gradient(from_0deg,rgba(251,191,36,0.32)_0deg_7deg,transparent_7deg_22deg)] [mask-image:radial-gradient(closest-side,black_35%,transparent)]"
          initial={{ opacity: 0, scale: 0.5 }}
          animate={{ opacity: 1, scale: 1, rotate: 360 }}
          transition={{ opacity: { duration: 0.6 }, scale: { duration: 0.6 }, rotate: { duration: 24, repeat: Infinity, ease: 'linear' } }}
        />
        <motion.span
          className="relative flex h-20 w-20 items-center justify-center rounded-full bg-gold shadow-[0_0_0_6px_rgba(251,191,36,0.15),0_0_50px_rgba(251,191,36,0.6)]"
          initial={{ scale: 0, rotate: -40 }}
          animate={{ scale: 1, rotate: 0 }}
          transition={{ type: 'spring', stiffness: 260, damping: 14, delay: 0.1 }}
        >
          <span className="flex h-[66px] w-[66px] items-center justify-center rounded-full border-2 border-white/40 bg-gradient-to-br from-[#fde68a] to-[#f59e0b]">
            <motion.svg
              viewBox="0 0 24 24"
              fill="none"
              stroke="#3b1d00"
              strokeWidth="3"
              strokeLinecap="round"
              strokeLinejoin="round"
              className="h-9 w-9"
            >
              <motion.path
                d="M5 12.5l4.5 4.5L19 7.5"
                initial={{ pathLength: 0 }}
                animate={{ pathLength: 1 }}
                transition={{ delay: 0.45, duration: 0.45, ease: 'easeOut' }}
              />
            </motion.svg>
          </span>
        </motion.span>
        {/* little sparkles popping around the medal */}
        {[
          { x: -52, y: -30, d: 0.5 },
          { x: 56, y: -18, d: 0.7 },
          { x: 44, y: 40, d: 0.9 },
          { x: -48, y: 34, d: 1.1 },
        ].map((s, i) => (
          <motion.span
            key={i}
            aria-hidden
            className="absolute text-[#fde68a]"
            style={{ x: s.x, y: s.y }}
            initial={{ scale: 0, opacity: 0 }}
            animate={{ scale: [0, 1.2, 0.8, 1.1], opacity: [0, 1, 0.6, 1] }}
            transition={{ delay: s.d, duration: 1.6, repeat: Infinity, repeatType: 'reverse' }}
          >
            <Sparkle className="h-3.5 w-3.5 drop-shadow-[0_0_6px_rgba(251,191,36,0.9)]" />
          </motion.span>
        ))}
      </div>

      <motion.p {...stagger(0)} className="relative text-2xl font-extrabold text-ink sm:text-3xl">
        All {counts.total} {counts.total === 1 ? 'fix' : 'fixes'} handled
      </motion.p>

      {counts.wonBack + counts.corrected > 0 ? (
        <motion.div {...stagger(1)} className="relative flex items-baseline gap-3">
          <span className="text-sm text-muted">Projected score</span>
          <span className="text-lg font-bold tabular-nums text-muted">{counts.current}</span>
          <span className="text-[#fbbf24]">→</span>
          <AnimatedNumber value={counts.projected} from={counts.current} className="text-gold text-4xl font-extrabold tabular-nums drop-shadow-[0_4px_18px_rgba(251,191,36,0.45)]" />
        </motion.div>
      ) : null}

      <motion.p {...stagger(2)} className="relative max-w-sm text-sm text-muted">
        {counts.resolved} resolved · {counts.ignored - counts.corrected} passed
        {counts.corrected > 0 ? ` · ${counts.corrected} corrected` : ''}. Upload the new version to make it official.
      </motion.p>

      <motion.div {...stagger(3)} className="relative flex flex-wrap justify-center gap-3" onPointerDown={(e) => e.stopPropagation()}>
        <button type="button" onClick={onRestart} className="back-button rounded-full px-4 py-2 text-sm font-semibold">
          Start over
        </button>
        <Link
          to={reviseHref}
          className="rounded-full bg-gold px-4 py-2 text-sm font-bold text-[#3b1d00] shadow-[0_8px_24px_-8px_rgba(251,191,36,0.8)] transition-transform hover:scale-[1.03]"
        >
          Upload revised version
        </Link>
      </motion.div>

      {/* confetti thrown up from the medal, then falling */}
      {!reduceMotion && (
        <div aria-hidden className="pointer-events-none absolute left-1/2 top-[30%]">
          {CONFETTI.map((p, i) => (
            <motion.span
              key={i}
              className={`absolute ${p.round ? 'rounded-full' : 'rounded-[2px]'}`}
              style={{ width: p.w, height: p.round ? p.w : p.h, backgroundColor: p.color }}
              initial={{ x: 0, y: 0, rotate: 0, opacity: 1 }}
              animate={{ x: [0, p.x * 0.55, p.x], y: [0, p.peak, p.fall], rotate: [0, p.rotate], opacity: [1, 1, 0] }}
              transition={{ duration: 2.4, delay: 0.15 + p.delay, ease: 'easeOut', times: [0, 0.32, 1] }}
            />
          ))}
        </div>
      )}
    </div>
  );
};

/** Some fixes still open: a progress ring and a way back to them. */
const StillOpen = ({ counts, onReviewOpen }: { counts: DeckCounts; onReviewOpen: () => void }) => {
  const handled = counts.total - counts.open;
  const r = 34;
  const c = 2 * Math.PI * r;
  return (
    <div className="flex h-full flex-col items-center justify-center gap-4 p-8 text-center">
      <div className="relative h-24 w-24">
        <svg viewBox="0 0 80 80" className="h-full w-full -rotate-90">
          <circle cx="40" cy="40" r={r} fill="none" stroke="rgba(255,255,255,0.08)" strokeWidth="7" />
          <motion.circle
            cx="40"
            cy="40"
            r={r}
            fill="none"
            stroke="url(#still-open-grad)"
            strokeWidth="7"
            strokeLinecap="round"
            strokeDasharray={c}
            initial={{ strokeDashoffset: c }}
            animate={{ strokeDashoffset: c * (1 - handled / counts.total) }}
            transition={{ duration: 1, ease: [0.22, 1, 0.36, 1] }}
          />
          <defs>
            <linearGradient id="still-open-grad" x1="0" y1="0" x2="1" y2="1">
              <stop offset="0%" stopColor="#7c3aed" />
              <stop offset="100%" stopColor="#ec4899" />
            </linearGradient>
          </defs>
        </svg>
        <span className="absolute inset-0 flex flex-col items-center justify-center">
          <span className="text-xl font-bold tabular-nums text-ink">{handled}/{counts.total}</span>
          <span className="text-[10px] uppercase tracking-wider text-muted">done</span>
        </span>
      </div>
      <p className="text-2xl font-bold text-ink">
        {counts.open} {counts.open === 1 ? 'fix' : 'fixes'} still open
      </p>
      <p className="max-w-sm text-sm text-muted">
        {counts.wonBack > 0 && (
          <>
            <span className="text-gold font-bold">+{counts.wonBack} {counts.wonBack === 1 ? 'pt' : 'pts'}</span> won back so far.{' '}
          </>
        )}
        Finish them, or come back any time. Your progress is saved.
      </p>
      <div onPointerDown={(e) => e.stopPropagation()}>
        <button type="button" onClick={onReviewOpen} className="back-button rounded-full px-4 py-2 text-sm font-semibold">
          Go to open fixes
        </button>
      </div>
    </div>
  );
};

const DeckEndCard = ({ counts, onRestart, onReviewOpen, reviseHref }: { counts: DeckCounts; onRestart: () => void; onReviewOpen: () => void; reviseHref: string }) =>
  counts.open === 0 ? <Celebration counts={counts} onRestart={onRestart} reviseHref={reviseHref} /> : <StillOpen counts={counts} onReviewOpen={onReviewOpen} />;

export default DeckEndCard
