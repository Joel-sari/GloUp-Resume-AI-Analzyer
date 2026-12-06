import Sparkle from '~/components/ui/Sparkle'
import PassIcon, { PASS_STYLE } from '~/components/ui/PassIcon'
import { fixKey, useFixProgress } from '~/lib/progress'
import { recheckTarget, useRecheck } from '~/lib/recheck'
import type { CategoryKey } from '~/lib/score'
import { useReadOnly } from '~/lib/readOnly'
import { useGloReaction } from '~/lib/glo/store'

const Check = () => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" className="h-3.5 w-3.5">
    <path d="M5 12.5l4.5 4.5L19 7.5" />
  </svg>
);

const linkClass = 'text-muted underline-offset-2 hover:text-ink hover:underline';

/** Resolve / pass buttons for one fix, or its status with an undo (and a recheck once passed). */
const FixActions = ({ category, tip, points = 0 }: { category: CategoryKey; tip: FeedbackTip; points?: number }) => {
  const key = fixKey(category, tip);
  const status = useFixProgress((s) => s.statuses[key]);
  const dispute = useFixProgress((s) => s.disputes[key]);
  const setStatus = useFixProgress((s) => s.setStatus);
  const openRecheck = useRecheck((s) => s.open);
  const recheck = () => openRecheck(recheckTarget(category, tip, points));
  const readOnly = useReadOnly();

  // the recheck agreed the fix was wrong: settled, nothing to undo
  if (dispute?.userIsRight) {
    return (
      <div className="flex items-center gap-2 text-xs font-semibold">
        <span className="inline-flex items-center gap-1 rounded-full bg-[#fbbf24]/15 px-2.5 py-1 text-[#fcd34d] ring-1 ring-[#fbbf24]/40">
          <Sparkle className="h-3 w-3" /> Corrected
        </span>
        <button type="button" onClick={recheck} className={linkClass}>
          See why
        </button>
      </div>
    );
  }

  // an older version: show what was decided, nothing to change
  if (readOnly) {
    if (!status) return null;
    return (
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs font-semibold">
        <span
          className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 ${
            status === 'resolved' ? 'bg-badge-green text-badge-green-text' : PASS_STYLE.badge
          }`}
        >
          {status === 'resolved' ? <><Check /> Resolved</> : <><PassIcon className="h-3.5 w-3.5" /> Passed</>}
        </span>
        {dispute && (
          <button type="button" onClick={recheck} className={linkClass}>
            AI stood by it · see why
          </button>
        )}
      </div>
    );
  }

  if (status) {
    return (
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs font-semibold">
        <span
          className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 ${
            status === 'resolved' ? 'bg-badge-green text-badge-green-text' : PASS_STYLE.badge
          }`}
        >
          {status === 'resolved' ? <><Check /> Resolved</> : <><PassIcon className="h-3.5 w-3.5" /> Passed</>}
        </span>
        <button type="button" onClick={() => setStatus(key, null)} className={linkClass}>
          Undo
        </button>
        {status === 'ignored' &&
          (dispute ? (
            <button type="button" onClick={recheck} className={linkClass}>
              AI stood by it · see why
            </button>
          ) : (
            <button type="button" onClick={recheck} className="text-accent underline-offset-2 hover:underline">
              AI got this wrong?
            </button>
          ))}
      </div>
    );
  }

  return (
    <div className="flex items-center gap-2 text-xs font-semibold">
      <button
        type="button"
        onClick={() => setStatus(key, 'ignored')}
        title="Not doing this one, or the AI got it wrong. Passed fixes add no points."
        className={`inline-flex items-center gap-1 rounded-full border px-3 py-1.5 transition-colors ${PASS_STYLE.idle}`}
      >
        <PassIcon className="h-3.5 w-3.5" /> Pass
      </button>
      <button
        type="button"
        onClick={() => {
          setStatus(key, 'resolved');
          if (useFixProgress.getState().statuses[key] === 'resolved') {
            useGloReaction.getState().react('happy', points ? `+${points} ${points === 1 ? 'pt' : 'pts'}!` : 'Nice fix!');
          }
        }}
        className="inline-flex items-center gap-1 rounded-full border border-badge-green-text/40 bg-badge-green px-3 py-1.5 text-badge-green-text transition-colors hover:border-badge-green-text/70"
      >
        <Check /> Mark resolved
      </button>
    </div>
  );
};

export default FixActions
