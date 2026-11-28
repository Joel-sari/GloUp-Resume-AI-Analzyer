import { useState } from 'react'
import { Link } from 'react-router'
import { AnimatePresence, motion } from 'motion/react'
import AnimatedNumber from '~/components/ui/AnimatedNumber'
import Sparkle from '~/components/ui/Sparkle'
import StatusIcon from '~/components/ui/StatusIcon'
import { ALL_CATEGORIES } from '~/lib/score'
import { changeOf, SAME_THRESHOLD, type Change } from '~/lib/revision'

interface CompareCardProps {
  revision: ResumeRevision;
  /** this version's real score */
  current: number;
  feedback: Feedback;
  /** false once the previous version has been deleted */
  previousExists: boolean;
}

const BURST = Array.from({ length: 14 }, (_, i) => {
  const a = (i / 14) * Math.PI * 2;
  const reach = i % 2 ? 1 : 1.4;
  return { x: Math.cos(a) * 56 * reach, y: Math.sin(a) * 40 * reach };
});

const DeltaChip = ({ change, delta, big = false }: { change: Change; delta: number; big?: boolean }) => {
  const size = big ? 'px-3 py-1 text-sm' : 'px-2 py-0.5 text-[11px]';
  if (change === 'same') return <span className={`rounded-full bg-surface-2 font-semibold text-muted ${size}`}>≈ same</span>;
  return change === 'up' ? (
    <span className={`rounded-full bg-[#fbbf24]/15 font-extrabold tabular-nums text-[#fcd34d] ring-1 ring-[#fbbf24]/40 ${size}`}>↑ {delta}</span>
  ) : (
    <span className={`rounded-full bg-badge-red font-bold tabular-nums text-badge-red-text ${size}`}>↓ {Math.abs(delta)}</span>
  );
};

const WORDING_LIMIT = 4;

/** Version N vs the one before: overall, per category, and which wording fixes made it in. */
const CompareCard = ({ revision, current, feedback, previousExists }: CompareCardProps) => {
  const { previous, wording } = revision;
  const delta = current - previous.score;
  const change = changeOf(previous.score, current);
  const up = change === 'up';
  const [showAll, setShowAll] = useState(false);

  const projectionLine =
    previous.projected <= previous.score
      ? null
      : current >= previous.projected + 1
        ? <>You beat your projection of <span className="font-bold text-ink">{previous.projected}</span>.</>
        : current >= previous.projected - SAME_THRESHOLD
          ? <>Right where you projected (<span className="font-bold text-ink">{previous.projected}</span>).</>
          : <>You projected <span className="font-bold text-ink">{previous.projected}</span>. Some fixes may not have landed yet.</>;

  const headline =
    change === 'up'
      ? `Up ${delta} from version ${previous.version}`
      : change === 'down'
        ? `Down ${Math.abs(delta)} from version ${previous.version}`
        : `About the same as version ${previous.version}`;

  // wording: the ones still there first, since those are the ones to act on
  const items = wording ? [...wording.items].sort((a, b) => Number(b.how === 'unchanged') - Number(a.how === 'unchanged')) : [];
  const confirmed = items.filter((i) => i.how !== 'unchanged').length;
  const shown = showAll ? items : items.slice(0, WORDING_LIMIT);

  return (
    <div className={`rounded-[28px] p-[1.5px] ${up ? 'conic-gold shadow-[0_30px_90px_-34px_rgba(251,191,36,0.55)]' : 'bg-border'}`}>
      <section aria-label={`Compared with version ${previous.version}`} className="relative flex flex-col gap-5 overflow-hidden rounded-[26.5px] bg-surface/95 p-5 backdrop-blur-xl sm:p-6">
        {up && (
          <div aria-hidden className="pointer-events-none absolute -left-16 -top-20 h-56 w-56 rounded-full bg-[radial-gradient(closest-side,rgba(251,191,36,0.2),transparent)]" />
        )}

        <div className="relative flex flex-wrap items-center justify-between gap-2">
          <p className={`flex items-center gap-2 text-xs font-semibold uppercase tracking-[0.18em] ${up ? 'text-[#fcd34d]' : 'text-muted'}`}>
            <Sparkle className="h-3.5 w-3.5" />
            Version {revision.version} vs version {previous.version}
          </p>
          {previousExists && (
            <Link to={`/resume/${revision.parentId}`} className="text-xs font-semibold text-muted underline-offset-2 hover:text-ink hover:underline">
              View version {previous.version} →
            </Link>
          )}
        </div>

        {/* the headline numbers */}
        <div className="relative flex items-end gap-4">
          <div className="flex flex-col">
            <span className="text-4xl font-bold leading-none tabular-nums text-muted">{previous.score}</span>
            <span className="mt-1.5 text-xs text-muted">version {previous.version}</span>
          </div>
          <div className="relative mb-6 h-4 flex-1">
            <span className={`absolute inset-x-0 top-1/2 h-px -translate-y-1/2 ${up ? 'bg-gradient-to-r from-ink/15 via-[#fbbf24]/60 to-[#f472b6]/80' : 'bg-ink/20'}`} />
            {up && (
              <motion.span
                aria-hidden
                className="absolute top-1/2 h-1.5 w-1.5 -translate-y-1/2 rounded-full bg-[#fef3c7] shadow-[0_0_10px_3px_rgba(251,191,36,0.8)]"
                animate={{ left: ['0%', '96%'], opacity: [0, 1, 1, 0] }}
                transition={{ duration: 1.8, repeat: Infinity, ease: 'easeInOut', times: [0, 0.15, 0.85, 1] }}
              />
            )}
          </div>
          <div className="relative flex flex-col items-end">
            {up && (
              <motion.span
                aria-hidden
                className="absolute -inset-4 rounded-full bg-[radial-gradient(closest-side,rgba(251,191,36,0.4),rgba(244,114,182,0.15),transparent)] blur-md"
                animate={{ opacity: [0.5, 1, 0.5] }}
                transition={{ duration: 2.6, repeat: Infinity, ease: 'easeInOut' }}
              />
            )}
            <AnimatedNumber
              value={current}
              from={previous.score}
              className={`relative text-6xl font-extrabold leading-none tabular-nums ${up ? 'text-gold drop-shadow-[0_6px_24px_rgba(251,191,36,0.35)]' : 'text-ink'}`}
            />
            <span className={`relative mt-1.5 text-xs ${up ? 'font-semibold text-[#fcd34d]' : 'text-muted'}`}>version {revision.version}</span>
            {up && (
              <span aria-hidden className="pointer-events-none absolute left-1/2 top-[30%]">
                {BURST.map((p, i) => (
                  <motion.span
                    key={i}
                    className={`absolute -translate-x-1/2 -translate-y-1/2 ${i % 3 === 0 ? 'text-[#fde68a]' : 'text-[#f472b6]'}`}
                    initial={{ x: 0, y: 0, opacity: 1, scale: 0.4 }}
                    animate={{ x: p.x, y: p.y, opacity: [1, 1, 0], scale: i % 3 === 0 ? 1.2 : 0.8, rotate: 120 }}
                    transition={{ duration: 1.1, delay: 0.9, ease: [0.22, 1, 0.36, 1], times: [0, 0.5, 1] }}
                  >
                    <Sparkle className={i % 3 === 0 ? 'h-4 w-4' : 'h-3 w-3'} />
                  </motion.span>
                ))}
              </span>
            )}
          </div>
        </div>

        <div className="relative flex flex-wrap items-center gap-x-3 gap-y-1">
          <p className={`text-lg font-bold ${up ? 'text-gold' : change === 'down' ? 'text-badge-red-text' : 'text-ink'}`}>{headline}</p>
          {projectionLine && <p className="text-sm text-muted">{projectionLine}</p>}
        </div>
        {change === 'same' && (
          <p className="relative -mt-3 text-xs text-muted">AI scores move a couple of points between runs, so small changes don't count.</p>
        )}
        {!previous.sameJob && (
          <p className="relative -mt-2 rounded-xl bg-badge-yellow px-3 py-2 text-xs text-badge-yellow-text">
            The job changed since version {previous.version}, so these numbers aren't a straight comparison.
          </p>
        )}

        {/* per category */}
        <ul className="relative grid gap-x-6 gap-y-2 border-t border-border pt-4 sm:grid-cols-2">
          {ALL_CATEGORIES.map(({ key, label }, i) => {
            const before = previous.categories[key];
            const after = feedback[key].score;
            return (
              <motion.li
                key={key}
                initial={{ opacity: 0, x: -6 }}
                animate={{ opacity: 1, x: 0 }}
                transition={{ delay: 0.2 + i * 0.06 }}
                className="flex items-center justify-between gap-3 text-sm"
              >
                <span className="font-semibold text-ink">{label}</span>
                <span className="flex items-center gap-2 tabular-nums">
                  <span className="text-muted">{before}</span>
                  <span className="text-muted">→</span>
                  <span className="font-bold text-ink">{after}</span>
                  <DeltaChip change={changeOf(before, after)} delta={after - before} />
                </span>
              </motion.li>
            );
          })}
        </ul>

        {/* did the wording fixes make it in? */}
        {wording && (items.length > 0 || wording.unchecked > 0) && (
          <div className="relative flex flex-col gap-3 border-t border-border pt-4">
            {items.length > 0 && (
              <p className="text-sm font-semibold text-ink">
                <span className={confirmed === items.length ? 'text-badge-green-text' : 'text-ink'}>✓ {confirmed} of {items.length}</span>{' '}
                wording {items.length === 1 ? 'fix' : 'fixes'} you resolved {items.length === 1 ? 'is' : 'are'} in your new PDF
              </p>
            )}
            <ul className="flex flex-col gap-2">
              <AnimatePresence initial={false}>
                {shown.map((item, i) => (
                  <motion.li
                    key={`${item.tip}-${i}`}
                    initial={{ opacity: 0, height: 0 }}
                    animate={{ opacity: 1, height: 'auto' }}
                    exit={{ opacity: 0, height: 0 }}
                    className="flex items-start gap-3 overflow-hidden"
                  >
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
                  </motion.li>
                ))}
              </AnimatePresence>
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
      </section>
    </div>
  );
};

export default CompareCard
