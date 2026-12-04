import { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router'
import { AnimatePresence, motion, useAnimate } from 'motion/react'
import AnimatedNumber from '~/components/ui/AnimatedNumber'
import Sparkle from '~/components/ui/Sparkle'
import PointsBar from '~/components/score/PointsBar'
import type { PointsSummary } from '~/lib/points'
import { DeltaChip } from '~/components/review/CompareCard'
import { changeOf } from '~/lib/revision'

interface ProjectionCardProps {
  summary: PointsSummary;
  hasJob: boolean;
  onOpenClick?: () => void;
  onGapsClick?: () => void;
  /** go work on fixes (shown before anything is resolved) */
  onStartFixing?: () => void;
  /** where "Upload revised version" goes */
  reviseHref?: string;
  /** on a revision: the version before, for the "↑ 7 since V1" chip next to the score */
  since?: { version: number; score: number };
  /** on a revision: what changed since that version (counts, details), shown inside this card */
  children?: React.ReactNode;
}

// sparkles drifting up around the big number, a little out of step
const DRIFT = [
  { left: '-8%', delay: 0, size: 'h-2.5 w-2.5' },
  { left: '45%', delay: 0.8, size: 'h-3 w-3' },
  { left: '95%', delay: 1.6, size: 'h-2 w-2' },
];

// the burst when the number climbs: particles thrown out in a ring
const BURST = Array.from({ length: 16 }, (_, i) => {
  const angle = (i / 16) * Math.PI * 2;
  const reach = i % 2 ? 1 : 1.4;
  return { x: Math.cos(angle) * 58 * reach, y: Math.sin(angle) * 44 * reach, big: i % 3 === 0 };
});

/**
 * Where this resume is heading: "68 → 76" in gold, the points bar, and the
 * next step. Its own section so the score card stays about the score.
 */
const ProjectionCard = ({ summary, hasJob, onOpenClick, onGapsClick, onStartFixing, reviseHref, since, children }: ProjectionCardProps) => {
  const { current, projected, wonBack, potential, available, corrected } = summary;
  const rising = wonBack > 0;
  const room = available - corrected - wonBack; // points still to win (open or skipped)

  // every climb: a burst of sparkles and a little jump
  const previous = useRef(projected);
  const [burst, setBurst] = useState(0);
  const [numberRef, animate] = useAnimate<HTMLSpanElement>();
  useEffect(() => {
    if (projected > previous.current) {
      setBurst((b) => b + 1);
      if (numberRef.current) animate(numberRef.current, { scale: [1, 1.18, 1], y: [0, -6, 0] }, { duration: 0.5, ease: 'easeOut' });
    }
    previous.current = projected;
  }, [projected]);

  return (
    <div className={`rounded-[28px] p-[1.5px] ${rising ? 'conic-gold shadow-[0_30px_90px_-34px_rgba(251,191,36,0.55)]' : 'bg-border'}`}>
      <section aria-label="Projected score" className="relative flex flex-col gap-5 overflow-hidden rounded-[26.5px] bg-surface/95 p-5 sm:p-6">
        {/* warm haze in the corner */}
        <div aria-hidden className="pointer-events-none absolute -right-20 -top-20 h-56 w-56 rounded-full bg-[radial-gradient(closest-side,rgba(251,191,36,0.22),rgba(244,114,182,0.08),transparent)]" />

        <div className="relative flex items-center justify-between gap-3">
          <p className="flex items-center gap-2 text-xs font-semibold uppercase tracking-[0.18em] text-[#fcd34d]">
            <Sparkle className="h-3.5 w-3.5" />
            Projected score
          </p>
          {rising && (
            <motion.span
              key={wonBack}
              initial={{ opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              className="text-gold text-sm font-extrabold tabular-nums"
            >
              +{wonBack} {wonBack === 1 ? 'pt' : 'pts'} won back
            </motion.span>
          )}
        </div>

        {available === 0 ? (
          <p className="relative text-sm leading-6 text-muted">
            This resume is already at its best for {hasJob ? 'this job' : 'now'} with edits alone. What's left is experience, not wording.
          </p>
        ) : (
          <div className="relative flex items-end gap-4">
            {/* now */}
            <div className="flex flex-col">
              <span className="text-4xl font-bold leading-none tabular-nums text-muted">{current}</span>
              <span className="mt-1.5 flex items-center gap-1.5 text-xs text-muted">
                now
                {since && <DeltaChip change={changeOf(since.score, current)} delta={current - since.score} label={`since V${since.version}`} />}
              </span>
            </div>

            {/* the track from now to where you're headed, with light running along it */}
            <div className="relative mb-6 h-4 flex-1">
              <span className="absolute inset-x-0 top-1/2 h-px -translate-y-1/2 bg-gradient-to-r from-ink/15 via-[#fbbf24]/60 to-[#f472b6]/80" />
              <svg viewBox="0 0 10 10" className="absolute -right-0.5 top-1/2 h-3 w-3 -translate-y-1/2 text-[#f472b6]" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
                <path d="M3 1.5L7 5 3 8.5" />
              </svg>
              {/* the wrapper is the track's width, so sliding it 0 → 96% runs the light along the track */}
              <span aria-hidden className="anim-run absolute inset-0">
                <span className="absolute left-0 top-1/2 h-1.5 w-1.5 -translate-y-1/2 rounded-full bg-[#fef3c7] shadow-[0_0_10px_3px_rgba(251,191,36,0.8)]" />
              </span>
            </div>

            {/* where you're headed */}
            <div className="relative flex flex-col items-end">
              {rising && (
                <span
                  aria-hidden
                  className="anim-breathe absolute -inset-4 rounded-full bg-[radial-gradient(closest-side,rgba(251,191,36,0.4),rgba(244,114,182,0.15),transparent)] blur-md"
                  style={{ '--lo': 0.5, '--hi': 1, '--dur': '2.6s' } as React.CSSProperties}
                />
              )}
              <span ref={numberRef} className="relative inline-block">
                {rising ? (
                  <AnimatedNumber value={projected} from={current} className="text-gold text-6xl font-extrabold leading-none tabular-nums drop-shadow-[0_6px_24px_rgba(251,191,36,0.35)]" />
                ) : (
                  <span className="text-5xl font-extrabold leading-none tabular-nums text-ink/25">{potential}</span>
                )}
              </span>
              <span className={`relative mt-1.5 text-xs ${rising ? 'font-semibold text-[#fcd34d]' : 'text-muted'}`}>
                {rising ? 'with your fixes' : 'within reach'}
              </span>

              {rising &&
                DRIFT.map((s, i) => (
                  <span
                    key={i}
                    aria-hidden
                    className="anim-drift-up pointer-events-none absolute top-0 text-[#fde68a]"
                    style={{ left: s.left, '--delay': `${s.delay}s` } as React.CSSProperties}
                  >
                    <Sparkle className={s.size} />
                  </span>
                ))}

              {/* burst on every climb */}
              <AnimatePresence>
                {burst > 0 && (
                  <span key={burst} aria-hidden className="pointer-events-none absolute left-1/2 top-[30%]">
                    <motion.span
                      className="absolute -left-10 -top-10 h-20 w-20 rounded-full border-2 border-[#fde68a] shadow-[0_0_28px_rgba(251,191,36,0.9)]"
                      initial={{ scale: 0.4, opacity: 1 }}
                      animate={{ scale: 1.8, opacity: 0 }}
                      transition={{ duration: 0.75, ease: 'easeOut' }}
                    />
                    {BURST.map((p, i) => (
                      <motion.span
                        key={i}
                        className={`absolute -translate-x-1/2 -translate-y-1/2 ${p.big ? 'text-[#fde68a]' : 'text-[#f472b6]'}`}
                        initial={{ x: 0, y: 0, opacity: 1, scale: 0.4 }}
                        animate={{ x: p.x, y: p.y, opacity: [1, 1, 0], scale: p.big ? 1.2 : 0.8, rotate: 120 }}
                        transition={{ duration: 1, ease: [0.22, 1, 0.36, 1], times: [0, 0.5, 1] }}
                      >
                        <Sparkle className={`${p.big ? 'h-4 w-4' : 'h-3 w-3'} drop-shadow-[0_0_6px_rgba(251,191,36,0.9)]`} />
                      </motion.span>
                    ))}
                  </span>
                )}
              </AnimatePresence>
            </div>
          </div>
        )}

        <div className="relative">
          <PointsBar summary={summary} hasJob={hasJob} onOpenClick={onOpenClick} onGapsClick={onGapsClick} />
        </div>

        {children}

        {available > 0 && (
          <div className="relative border-t border-border pt-4 text-sm">
            {rising ? (
              <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                <p className="text-muted">
                  {room > 0 ? (
                    <>
                      <span className="font-semibold text-ink">{room} more {room === 1 ? 'pt is' : 'pts are'}</span> waiting in your fixes.{' '}
                    </>
                  ) : null}
                  Make them real with your revised resume.
                </p>
                {reviseHref && (
                  <Link
                    to={reviseHref}
                    className="group inline-flex shrink-0 items-center gap-1.5 self-start rounded-full bg-gold px-4 py-2 text-sm font-bold text-[#3b1d00] shadow-[0_8px_24px_-8px_rgba(251,191,36,0.8)] transition-transform hover:scale-[1.03] sm:self-auto"
                  >
                    Upload revised version
                    <span className="transition-transform group-hover:translate-x-0.5">→</span>
                  </Link>
                )}
              </div>
            ) : (
              <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                <p className="text-muted">
                  Every fix you resolve moves you toward <span className="font-semibold text-ink">{potential}</span>.
                </p>
                {onStartFixing && (
                  <button
                    type="button"
                    onClick={onStartFixing}
                    className="group inline-flex shrink-0 items-center gap-1.5 self-start rounded-full border border-[#fbbf24]/50 bg-[#fbbf24]/10 px-4 py-2 font-semibold text-[#fcd34d] transition-colors hover:border-[#fbbf24]/80 hover:bg-[#fbbf24]/20 sm:self-auto"
                  >
                    Start fixing
                    <span className="transition-transform group-hover:translate-y-0.5" aria-hidden>↓</span>
                  </button>
                )}
              </div>
            )}
          </div>
        )}
      </section>
    </div>
  );
};

export default ProjectionCard
