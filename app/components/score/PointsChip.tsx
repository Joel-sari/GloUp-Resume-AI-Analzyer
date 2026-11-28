import type { FixState } from '~/lib/progress'

/** "+4 pts" on a fix: accent while open, green once resolved, gold once corrected, struck out when passed. */
const PointsChip = ({ points, status, className = '' }: { points?: number; status?: FixState; className?: string }) => {
  if (!points) return null;
  const look =
    status === 'corrected'
      ? 'bg-[#fbbf24]/15 text-[#fcd34d] ring-1 ring-[#fbbf24]/40'
      : status === 'resolved'
      ? 'bg-badge-green text-badge-green-text'
      : status === 'ignored'
        ? 'bg-surface-2 text-muted line-through'
        : 'bg-accent/15 text-accent';
  return (
    <span
      title={
        status === 'ignored'
          ? 'Passed fixes add no points'
          : status === 'corrected'
            ? 'The recheck agreed with you: these points count toward your score'
            : `Worth about ${points} points on your score`
      }
      className={`inline-flex items-center whitespace-nowrap rounded-full px-2 py-0.5 text-[11px] font-bold tabular-nums ${look} ${className}`}
    >
      +{points} {points === 1 ? 'pt' : 'pts'}
    </span>
  );
};

export default PointsChip
