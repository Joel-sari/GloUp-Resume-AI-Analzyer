import { motion } from 'motion/react'
import StatusIcon from '~/components/ui/StatusIcon'
import { categoryAnchor } from '~/lib/score'
import type { PointsSummary } from '~/lib/points'

interface PointsBreakdownProps {
  summary: PointsSummary;
  requirements?: JobRequirement[];
  hasJob: boolean;
}

/** Where the missing points are: which categories' fixes can win them back, and what's out of reach. */
const PointsBreakdown = ({ summary, requirements, hasJob }: PointsBreakdownProps) => {
  const { score, available, wonBack, gaps, categories } = summary;
  const rows = categories.filter((c) => c.points > 0).sort((a, b) => b.points - a.points);
  const missing = requirements?.filter((r) => r.status === 'missing') ?? [];

  return (
    <section id="points-breakdown" className="review-card scroll-mt-40">
      <div className="flex flex-col gap-1">
        <h3 className="text-2xl font-bold text-ink">Where your points went</h3>
        <p className="text-sm leading-6 text-muted">
          You scored <span className="font-semibold text-ink">{score}</span>.{' '}
          {available > 0 ? (
            <>
              Your fixes can win back up to <span className="font-semibold text-ink">{available}</span> more
              {wonBack > 0 && <> (<span className="text-gold font-bold">{wonBack}</span> so far)</>}.
            </>
          ) : (
            <>That's as high as this resume can go for {hasJob ? 'this job' : 'now'} with edits alone.</>
          )}
          {gaps > 0 && <> The last <span className="font-semibold text-ink">{gaps}</span> {hasJob ? 'are experience gaps.' : 'are out of reach for edits.'}</>}
        </p>
      </div>

      {rows.length > 0 && (
        <ul className="flex flex-col">
          {rows.map((c, i) => (
            <li key={c.key}>
              <a
                href={`#${categoryAnchor(c.key)}`}
                className="group -mx-3 grid grid-cols-[6.5rem_1fr_4.5rem] items-center gap-3 rounded-xl px-3 py-2.5 transition-colors hover:bg-surface-2/70 sm:grid-cols-[8rem_1fr_6rem] sm:gap-4"
              >
                <span className="flex flex-col">
                  <span className="font-semibold text-ink">{c.label}</span>
                  <span className="text-xs text-muted">
                    {c.fixes.length} {c.fixes.length === 1 ? 'fix' : 'fixes'}
                  </span>
                </span>
                {/* bar length = this category's share of the points; green = won back */}
                <span className="h-2 w-full overflow-hidden rounded-full bg-base/70">
                  <motion.span
                    className="relative block h-full overflow-hidden rounded-full bg-ink/25"
                    initial={{ width: 0 }}
                    whileInView={{ width: `${(c.points / available) * 100}%` }}
                    viewport={{ once: true }}
                    transition={{ duration: 0.9, delay: 0.1 + i * 0.07, ease: [0.22, 1, 0.36, 1] }}
                  >
                    <motion.span
                      className="bg-gold sheen absolute inset-y-0 left-0"
                      initial={false}
                      animate={{ width: `${(c.wonBack / c.points) * 100}%` }}
                      transition={{ type: 'spring', stiffness: 140, damping: 22 }}
                    />
                  </motion.span>
                </span>
                <span className="flex items-center justify-end gap-2 text-right">
                  <span className="text-sm font-bold tabular-nums text-ink">
                    {c.wonBack > 0 && <span className="text-gold">{c.wonBack}/</span>}
                    {c.points} pts
                  </span>
                  {/* nudges without a transition: animating it made Safari create and drop a GPU
                      layer each time a row slid under the cursor while scrolling (dropped frames) */}
                  <span className="text-muted group-hover:translate-x-0.5" aria-hidden>›</span>
                </span>
              </a>
            </li>
          ))}
        </ul>
      )}

      {gaps > 0 && (
        <div id="points-gaps" className="flex scroll-mt-40 flex-col gap-3 rounded-2xl border border-dashed border-border bg-surface-2/40 p-4">
          <div className="flex items-baseline justify-between gap-3">
            <p className="font-semibold text-ink">{hasJob ? 'Experience gaps' : 'Out of reach for edits'}</p>
            <p className="text-sm font-bold tabular-nums text-muted">{gaps} pts</p>
          </div>
          {hasJob && missing.length > 0 ? (
            <>
              <p className="text-sm leading-6 text-muted">
                These requirements don't show up in your resume, and no rewording fixes that honestly.
              </p>
              <ul className="flex flex-col gap-2">
                {missing.map((r, i) => (
                  <li key={i} className="flex items-start gap-3">
                    <StatusIcon status="bad" className="mt-0.5" />
                    <span className="flex flex-col">
                      <span className="text-sm font-semibold text-ink">{r.requirement}</span>
                      {r.evidence && <span className="text-xs leading-5 text-muted">{r.evidence}</span>}
                    </span>
                  </li>
                ))}
              </ul>
              <p className="text-xs text-muted">
                Actually have one of these? Add it to your resume. Then it's a fix, not a gap.
              </p>
            </>
          ) : (
            <p className="text-sm leading-6 text-muted">
              {hasJob
                ? 'Experience this role wants that your resume doesn\'t have yet, like more years or a different specialty. Edits can\'t add it honestly.'
                : 'Without a job posting, this is the experience and polish that editing alone can\'t add.'}
            </p>
          )}
        </div>
      )}
    </section>
  );
};

export default PointsBreakdown
