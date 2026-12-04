import { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router'
import { AnimatePresence, motion } from 'motion/react'

export interface VersionEntry {
  id: string;
  version: number;
}

interface VersionBarProps {
  /** every version of this resume for this job, oldest first */
  versions: VersionEntry[];
  currentId: string;
}

/** Up to this many versions show inline; past that the middle ones fold into "…". */
const INLINE = 5;

/**
 * V1 · V2 · V3: the versions of this resume for this job, as one segmented
 * switcher in the top bar. The current one sits on a gradient that slides
 * when you switch. (Older versions are view only; the fix deck says so where
 * it matters.)
 */
const VersionBar = ({ versions, currentId }: VersionBarProps) => {
  // which "…" is open (each gap has its own), by its position
  const [moreOpen, setMoreOpen] = useState<number | null>(null);
  const navRef = useRef<HTMLElement>(null);

  // close the "…" list on Escape or a click outside it
  useEffect(() => {
    if (moreOpen === null) return;
    const close = (e: Event) => {
      if (e instanceof KeyboardEvent ? e.key === 'Escape' : !(e.target as Element).closest?.('[data-more]')) setMoreOpen(null);
    };
    document.addEventListener('pointerdown', close);
    document.addEventListener('keydown', close);
    return () => {
      document.removeEventListener('pointerdown', close);
      document.removeEventListener('keydown', close);
    };
  }, [moreOpen]);
  useEffect(() => setMoreOpen(null), [currentId]);

  // few versions: all inline. Many: the first, the one you're on and the last
  // three stay; the rest fold into a "…" in each gap.
  const shown = new Set<string>();
  if (versions.length <= INLINE) versions.forEach((v) => shown.add(v.id));
  else [versions[0], ...versions.slice(-3), ...versions.filter((v) => v.id === currentId)].forEach((v) => shown.add(v.id));
  const items: ({ kind: 'v'; v: VersionEntry } | { kind: 'more'; hidden: VersionEntry[] })[] = [];
  versions.forEach((v) => {
    const last = items.at(-1);
    if (shown.has(v.id)) items.push({ kind: 'v', v });
    else if (last?.kind === 'more') last.hidden.push(v); // same gap
    else items.push({ kind: 'more', hidden: [v] });
  });

  return (
    <nav ref={navRef} aria-label="Versions" className="flex items-center gap-0.5 rounded-full border border-border bg-surface/90 p-1">
      {items.map((item, i) => {
        if (item.kind === 'more') {
          return (
            <div key={`more-${i}`} data-more className="relative">
              <button
                type="button"
                onClick={() => setMoreOpen((o) => (o === i ? null : i))}
                aria-expanded={moreOpen === i}
                aria-label={`${item.hidden.length} more ${item.hidden.length === 1 ? 'version' : 'versions'}`}
                className="h-8 rounded-full px-2 text-sm font-bold text-muted transition-colors hover:text-ink"
              >
                …
              </button>
              <AnimatePresence>
                {moreOpen === i && (
                  <motion.div
                    initial={{ opacity: 0, y: -4 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -4 }}
                    transition={{ duration: 0.15 }}
                    className="absolute left-1/2 top-full z-40 mt-2 flex -translate-x-1/2 gap-0.5 rounded-full border border-border bg-surface p-1 shadow-[0_20px_50px_-20px_rgba(0,0,0,0.8)]"
                  >
                    {item.hidden.map((v) => (
                      <Link
                        key={v.id}
                        to={`/resume/${v.id}`}
                        className="grid h-8 min-w-10 place-items-center rounded-full px-2.5 text-sm font-bold text-muted transition-colors hover:bg-surface-2 hover:text-ink"
                      >
                        V{v.version}
                      </Link>
                    ))}
                  </motion.div>
                )}
              </AnimatePresence>
            </div>
          );
        }
        const current = item.v.id === currentId;
        return (
          <Link
            key={item.v.id}
            to={`/resume/${item.v.id}`}
            aria-current={current ? 'page' : undefined}
            aria-label={`Version ${item.v.version}${current ? ' (viewing)' : ''}`}
            className={`relative grid h-8 min-w-11 place-items-center rounded-full px-3 text-sm font-bold outline-none transition-colors focus-visible:ring-2 focus-visible:ring-accent/70 ${
              current ? 'text-white' : 'text-muted hover:text-ink'
            }`}
          >
            {current && (
              <motion.span
                layoutId="version-pill"
                className="primary-gradient absolute inset-0 rounded-full shadow-[0_4px_16px_-4px_rgba(236,72,153,0.7)]"
                transition={{ type: 'spring', stiffness: 450, damping: 36 }}
              />
            )}
            <span className="relative">V{item.v.version}</span>
          </Link>
        );
      })}
    </nav>
  );
};

export default VersionBar
