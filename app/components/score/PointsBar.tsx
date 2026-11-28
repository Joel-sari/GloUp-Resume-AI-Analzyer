import { motion } from 'motion/react'
import type { PointsSummary } from '~/lib/points'

interface PointsBarProps {
  summary: PointsSummary;
  /** the analysis had a job, so the out-of-reach part is "experience gaps" */
  hasJob: boolean;
  onOpenClick?: () => void;
  onGapsClick?: () => void;
}

// diagonal stripes for the part no edit can reach
const HATCH = 'bg-[repeating-linear-gradient(135deg,var(--color-border)_0_3px,transparent_3px_7px)]';

/**
 * The whole 100 points in one bar: what you earned, what your resolved fixes
 * won back, what's still open, what you passed on, and what's out of reach.
 */
const PointsBar = ({ summary, hasJob, onOpenClick, onGapsClick }: PointsBarProps) => {
  const { score, corrected, wonBack, open, skipped, gaps, estimated } = summary;
  const segments = [
    { key: 'earned', value: score, bar: 'primary-gradient', dot: 'primary-gradient', label: 'earned' },
    { key: 'corrected', value: corrected, bar: 'bg-[#fbbf24]', dot: 'bg-[#fbbf24]', label: 'corrected' },
    { key: 'won', value: wonBack, bar: 'bg-gold sheen shadow-[0_0_12px_rgba(251,191,36,0.8)]', dot: 'bg-gold', label: 'won back' },
    { key: 'open', value: open, bar: 'bg-ink/25', dot: 'bg-ink/40', label: 'still open', onClick: onOpenClick },
    { key: 'skipped', value: skipped, bar: 'bg-[#38bdf8]/30', dot: 'bg-[#38bdf8]/60', label: 'passed' },
    { key: 'gaps', value: gaps, bar: HATCH, dot: `${HATCH} border border-border`, label: hasJob ? 'experience gaps' : 'out of reach', onClick: onGapsClick },
  ];

  return (
    <div className="flex w-full flex-col gap-2.5">
      <div
        className="flex h-3 w-full gap-px overflow-hidden rounded-full bg-base/70"
        role="img"
        aria-label={`Points: ${score} earned, ${corrected} corrected, ${wonBack} won back, ${open} still open, ${skipped} passed, ${gaps} ${hasJob ? 'experience gaps' : 'out of reach'}.`}
      >
        {segments.map((s) => (
          <motion.span
            key={s.key}
            className={`block h-full shrink-0 ${s.bar}`}
            initial={false}
            animate={{ width: `${s.value}%` }}
            transition={{ type: 'spring', stiffness: 140, damping: 22 }}
          />
        ))}
      </div>

      <ul className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted">
        {segments
          .filter((s) => s.value > 0)
          .map((s) => {
            const content = (
              <>
                <span className={`h-2 w-2 shrink-0 rounded-full ${s.dot}`} />
                <span className={`font-bold tabular-nums ${s.key === 'won' ? 'text-gold' : s.key === 'corrected' ? 'text-[#fcd34d]' : 'text-ink'}`}>{s.key === 'earned' ? s.value : `+${s.value}`}</span>
                {s.label}
              </>
            );
            return (
              <li key={s.key}>
                {s.onClick ? (
                  <button type="button" onClick={s.onClick} className="inline-flex items-center gap-1.5 underline-offset-2 hover:text-ink hover:underline">
                    {content}
                  </button>
                ) : (
                  <span className="inline-flex items-center gap-1.5">{content}</span>
                )}
              </li>
            );
          })}
      </ul>

      {estimated && (
        <p className="text-[11px] text-muted/80">
          This analysis is from before job-specific potentials, so its potential is an estimate.
        </p>
      )}
    </div>
  );
};

export default PointsBar
