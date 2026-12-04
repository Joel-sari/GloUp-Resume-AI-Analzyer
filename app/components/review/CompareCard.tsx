import { useState } from 'react'
import { AnimatePresence, motion } from 'motion/react'
import StatusIcon from '~/components/ui/StatusIcon'
import { ALL_CATEGORIES } from '~/lib/score'
import { changeOf, type Change, type RevisionSummary, type SummaryBucket } from '~/lib/revision'

interface CompareCardProps {
  revision: ResumeRevision;
  /** this version's real score */
  current: number;
  feedback: Feedback;
  /** landed / still there / new / carried over; null without memory (job changed, older record) */
  summary?: RevisionSummary | null;
  /** open the deck at the first "still there" or "new" card */
  onJump?: (bucket: SummaryBucket) => void;
}

/**
 * A score change as a chip, all one shape: gold "↑ 8", red "↓ 12", or a quiet
 * gray "+2" / "±0" when it's within AI wobble. With a label ("since V1") the
 * quiet one reads "≈ same since V1".
 */
export const DeltaChip = ({ change, delta, label }: { change: Change; delta: number; label?: string }) => {
  const base = 'inline-flex items-center gap-1 whitespace-nowrap rounded-full px-2 py-0.5 text-[11px] font-extrabold tabular-nums ring-1';
  const suffix = label ? <span className="font-semibold opacity-80">{label}</span> : null;
  if (change === 'same') {
    const small = delta === 0 ? '±0' : delta > 0 ? `+${delta}` : `−${Math.abs(delta)}`;
    return (
      <span className={`${base} bg-surface-2/70 text-muted ring-border`} title="Within 2 points: AI scores move a little between runs, so this counts as the same.">
        {label ? '≈ same' : small}
        {suffix && <> {suffix}</>}
      </span>
    );
  }
  return change === 'up' ? (
    <span className={`${base} bg-[#fbbf24]/15 text-[#fcd34d] ring-[#fbbf24]/40`}>↑ {delta}{suffix && <> {suffix}</>}</span>
  ) : (
    <span className={`${base} bg-badge-red text-badge-red-text ring-badge-red-text/40`}>↓ {Math.abs(delta)}{suffix && <> {suffix}</>}</span>
  );
};

// icons for the four counts (SVG, so they take the count's color; text symbols
// like ✓ ↺ fall back to a font that ignores it and render near black)
const ICON = {
  landed: <path d="M5 12.5l4.5 4.5L19 7.5" />,
  still: <><path d="M4 12a8 8 0 1 0 2.4-5.7" /><path d="M4 4v4.5h4.5" /></>,
  fresh: <path d="M12 3l1.9 5.6L19.5 10.5l-5.6 1.9L12 18l-1.9-5.6L4.5 10.5l5.6-1.9L12 3z" />,
  carried: <><path d="M4 12h3M10 12h3M16 12h4" /><path d="M16 8l4 4-4 4" /></>,
};

/** One of the four counts; the ones you can act on open the deck there. */
const Count = ({ n, label, icon, tone, onClick }: { n: number; label: string; icon: keyof typeof ICON; tone: string; onClick?: () => void }) => {
  const body = (
    <>
      <span className={`flex items-center gap-1.5 text-xl font-extrabold tabular-nums ${n ? tone : 'text-muted'}`}>
        <svg viewBox="0 0 24 24" fill={icon === 'fresh' ? 'currentColor' : 'none'} stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" className="h-4 w-4" aria-hidden>
          {ICON[icon]}
        </svg>
        {n}
      </span>
      <span className="text-xs font-semibold text-muted">{label}</span>
    </>
  );
  const cls = 'flex flex-col items-start gap-0.5 rounded-2xl border border-border bg-surface-2/40 px-3.5 py-2.5 text-left';
  return onClick && n > 0 ? (
    <button type="button" onClick={onClick} className={`${cls} transition-colors hover:border-accent/50 hover:bg-surface-2/70`}>
      {body}
    </button>
  ) : (
    <div className={cls}>{body}</div>
  );
};

const clamp = (n: number) => Math.min(100, Math.max(0, n));

/**
 * One category as a bar: filled to the new score, with the part gained since
 * the last version in gold (or the part lost as a faded red stripe).
 */
const CategoryRow = ({ label, before, after, delay }: { label: string; before: number; after: number; delay: number }) => {
  const change = changeOf(before, after);
  const low = clamp(Math.min(before, after));
  const high = clamp(Math.max(before, after));
  const ease = [0.22, 1, 0.36, 1] as const;
  return (
    // phone: name + score on one line, the bar full width under them; wider: one row
    <li className="grid grid-cols-[1fr_auto] items-center gap-x-3 gap-y-1.5 sm:grid-cols-[8rem_1fr_auto] sm:gap-x-4">
      <span className="truncate text-sm font-semibold text-ink">{label}</span>

      {/* the track (no clipping, so the glow shows) */}
      <span className="relative order-last col-span-2 h-2.5 rounded-full bg-base/80 sm:order-none sm:col-span-1" aria-hidden>
        {/* one rounded pill up to the new score, glowing pink; a gain is the gold end of the same pill */}
        <motion.span
          className="absolute inset-y-0 left-0 overflow-hidden rounded-full bg-[linear-gradient(90deg,var(--color-accent),var(--color-pink))] shadow-[0_0_14px_-2px_rgba(236,72,153,0.65)]"
          initial={{ width: 0 }}
          animate={{ width: `${clamp(after)}%` }}
          transition={{ duration: 0.8, delay, ease }}
        >
          {change === 'up' && (
            <motion.span
              className="absolute inset-y-0 right-0 bg-[linear-gradient(90deg,#fbbf24,#fde68a)]"
              style={{ left: `${(low / Math.max(high, 1)) * 100}%` }}
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              transition={{ duration: 0.4, delay: delay + 0.7 }}
            />
          )}
        </motion.span>
        {/* a drop: what was lost, as a faded stripe after the pill */}
        {change === 'down' && (
          <motion.span
            className="absolute inset-y-0 rounded-r-full bg-[repeating-linear-gradient(135deg,rgba(248,113,113,0.5)_0_4px,transparent_4px_7px)]"
            style={{ left: `${low}%`, width: `${high - low}%` }}
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            transition={{ duration: 0.4, delay: delay + 0.7 }}
          />
        )}
      </span>

      <span className="flex items-center justify-end gap-2.5">
        <span className="flex flex-col items-end leading-none">
          <span className="text-base font-bold tabular-nums text-ink">{after}</span>
          <span className="mt-1 text-[11px] tabular-nums text-muted">from {before}</span>
        </span>
        <span className="w-12 text-right">
          <DeltaChip change={change} delta={after - before} />
        </span>
      </span>
    </li>
  );
};

const WORDING_LIMIT = 4;

/**
 * What changed since the previous version, as a section of the projected-score
 * card: one line for the score ("Up 7 since V1"), the four counts when the
 * version has memory, and the details (categories, rewrites) folded away.
 */
const CompareCard = ({ revision, current, feedback, summary, onJump }: CompareCardProps) => {
  const { previous, wording } = revision;
  const delta = current - previous.score;
  const change = changeOf(previous.score, current);
  const [details, setDetails] = useState(false);
  const [showAll, setShowAll] = useState(false);

  const headline =
    change === 'up' ? `Up ${delta} since V${previous.version}` : change === 'down' ? `Down ${Math.abs(delta)} since V${previous.version}` : `About the same as V${previous.version}`;

  // wording: the ones still there first, since those are the ones to act on
  const items = wording ? [...wording.items].sort((a, b) => Number(b.how === 'unchanged') - Number(a.how === 'unchanged')) : [];
  const confirmed = items.filter((i) => i.how !== 'unchanged').length;
  const shown = showAll ? items : items.slice(0, WORDING_LIMIT);
  const hasWording = Boolean(wording && (items.length > 0 || wording.unchecked > 0));

  return (
    <section aria-label={`Since version ${previous.version}`} className="relative flex flex-col gap-3 border-t border-border pt-4">
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
        <p
          className="text-sm"
          title={change === 'same' ? 'AI scores move a couple of points between runs, so small changes count as the same.' : undefined}
        >
          <span className={`font-bold ${change === 'up' ? 'text-gold' : change === 'down' ? 'text-badge-red-text' : 'text-ink'}`}>{headline}</span>
        </p>
        <button
          type="button"
          onClick={() => setDetails((d) => !d)}
          aria-expanded={details}
          className="flex items-center gap-1 text-xs font-semibold text-muted transition-colors hover:text-ink"
        >
          Details
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" className={`h-3.5 w-3.5 transition-transform ${details ? 'rotate-180' : ''}`} aria-hidden>
            <path d="M6 9l6 6 6-6" />
          </svg>
        </button>
      </div>

      {!previous.sameJob && (
        <p className="rounded-xl bg-badge-yellow px-3 py-2 text-xs text-badge-yellow-text">
          The job changed since V{previous.version}, so this isn't a straight comparison.
        </p>
      )}

      {/* what happened to the previous version's fixes */}
      {summary && (
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
          <Count n={summary.landed} label="landed" icon="landed" tone="text-badge-green-text" />
          <Count n={summary.stillThere} label="still there" icon="still" tone="text-badge-yellow-text" onClick={onJump && (() => onJump('stillThere'))} />
          <Count n={summary.fresh} label="new" icon="fresh" tone="text-accent" onClick={onJump && (() => onJump('fresh'))} />
          <Count n={summary.carried} label="carried over" icon="carried" tone="text-[#7dd3fc]" />
        </div>
      )}

      <AnimatePresence initial={false}>
        {details && (
          <motion.div
            initial={{ opacity: 0, height: 0 }}
            animate={{ opacity: 1, height: 'auto' }}
            exit={{ opacity: 0, height: 0 }}
            transition={{ duration: 0.25, ease: [0.22, 1, 0.36, 1] }}
            className="-mx-1.5 flex flex-col gap-4 overflow-hidden px-1.5 pb-1"
          >
            {/* per category: biggest gains first, each as a bar */}
            <ul className="flex flex-col gap-3 pt-1">
              {ALL_CATEGORIES.map(({ key, label }) => ({ key, label, before: previous.categories[key], after: feedback[key].score }))
                .sort((a, b) => b.after - b.before - (a.after - a.before))
                .map(({ key, label, before, after }, i) => (
                  <CategoryRow key={key} label={label} before={before} after={after} delay={0.05 + i * 0.06} />
                ))}
            </ul>

            {/* did the wording fixes make it in? */}
            {hasWording && wording && (
              <div className="flex flex-col gap-3 border-t border-border pt-4">
                {items.length > 0 && (
                  <p className="text-sm font-semibold text-ink">
                    <span className={confirmed === items.length ? 'text-badge-green-text' : 'text-ink'}>✓ {confirmed} of {items.length}</span>{' '}
                    wording {items.length === 1 ? 'fix' : 'fixes'} you resolved {items.length === 1 ? 'is' : 'are'} in your new PDF
                  </p>
                )}
                <ul className="flex flex-col gap-2">
                  {shown.map((item, i) => (
                    <li key={`${item.tip}-${i}`} className="flex items-start gap-3">
                      <StatusIcon status={item.how === 'unchanged' ? 'warn' : 'good'} className="mt-0.5" />
                      <span className="flex min-w-0 flex-col">
                        <span className="text-sm font-semibold text-ink">{item.tip}</span>
                        <span className="text-xs leading-5 text-muted">
                          {item.how === 'applied'
                            ? 'Rewrite applied.'
                            : item.how === 'changed'
                              ? 'Line changed.'
                              : <>Still in your resume: <span className="italic">“{item.quote}”</span></>}
                        </span>
                      </span>
                    </li>
                  ))}
                </ul>
                {items.length > WORDING_LIMIT && (
                  <button type="button" onClick={() => setShowAll((s) => !s)} className="w-fit text-xs font-semibold text-muted underline-offset-2 hover:text-ink hover:underline">
                    {showAll ? 'Show less' : `Show all ${items.length}`}
                  </button>
                )}
                {wording.unchecked > 0 && (
                  <p className="text-xs text-muted">
                    {wording.unchecked} more resolved {wording.unchecked === 1 ? 'fix was' : 'fixes were'} about the resume as a whole, so the new score is the check.
                  </p>
                )}
              </div>
            )}
          </motion.div>
        )}
      </AnimatePresence>
    </section>
  );
};

export default CompareCard
