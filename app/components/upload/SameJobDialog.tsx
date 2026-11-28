import { useEffect, useRef, useState } from 'react'
import { motion } from 'motion/react'
import CompanyLogo from '~/components/ui/CompanyLogo'
import Sparkle from '~/components/ui/Sparkle'
import { computePoints } from '~/lib/points'
import { loadPdfJs } from '~/lib/pdftoimg'
import { usePuterStore } from '~/lib/puter'
import { timeAgo } from '~/lib/utils'
import type { ResumeProgress } from '~/lib/progress'

export interface SameJobMatch {
  /** the newest finished version of that job's analysis; the new upload continues from it */
  parent: Resume;
  progress: ResumeProgress;
}

interface SameJobDialogProps {
  match: SameJobMatch | null;
  /** the PDF about to be analyzed, shown as the new version */
  file: File | null;
  /** save the new upload as the next version of the match */
  onVersion: () => void;
  /** analyze it as its own card anyway */
  onSeparate: () => void;
  onCancel: () => void;
}

/** First page of a PDF as a small image, just for the preview. */
async function pdfThumbnail(file: File): Promise<string> {
  const lib = await loadPdfJs();
  const pdf = await lib.getDocument({ data: await file.arrayBuffer() }).promise;
  const page = await pdf.getPage(1);
  const viewport = page.getViewport({ scale: 0.8 });
  const canvas = document.createElement('canvas');
  const context = canvas.getContext('2d');
  if (!context) return '';
  canvas.width = viewport.width;
  canvas.height = viewport.height;
  await page.render({ canvas, canvasContext: context, viewport }).promise;
  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/png'));
  return blob ? URL.createObjectURL(blob) : '';
}

/** Load an image as an object URL, freed again when it changes or unmounts. */
function useObjectUrl(load: (() => Promise<string>) | null, deps: unknown[]) {
  const [url, setUrl] = useState('');
  useEffect(() => {
    if (!load) return;
    let made = '';
    let cancelled = false;
    load()
      .then((u) => {
        made = u;
        if (cancelled) URL.revokeObjectURL(u);
        else setUrl(u);
      })
      .catch(() => {}); // the card just stays a placeholder
    return () => {
      cancelled = true;
      if (made) URL.revokeObjectURL(made);
      setUrl('');
    };
  }, deps);
  return url;
}

/** One resume page in the stack. */
const Page = ({ src, alt }: { src: string; alt: string }) => (
  <div className="aspect-[8.5/11] w-full overflow-hidden rounded-[10px] bg-white">
    {src ? (
      <img src={src} alt={alt} className="h-full w-full object-cover object-top" />
    ) : (
      <div className="h-full w-full animate-pulse bg-gradient-to-b from-white to-zinc-200" />
    )}
  </div>
);

/** "Is this version 2?" Asked when a new upload is for a job already analyzed. */
const SameJobDialog = ({ match, file, onVersion, onSeparate, onCancel }: SameJobDialogProps) => {
  const ref = useRef<HTMLDialogElement>(null);
  const primary = useRef<HTMLButtonElement>(null);
  const { fs } = usePuterStore();

  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (match && !dialog.open) {
      dialog.showModal();
      primary.current?.focus(); // not the close button
    } else if (!match && dialog.open) dialog.close();
  }, [match]);

  const parent = match?.parent;
  const oldUrl = useObjectUrl(
    parent ? () => fs.read(parent.imagePath).then((blob) => (blob ? URL.createObjectURL(blob) : '')) : null,
    [parent?.imagePath],
  );
  const newUrl = useObjectUrl(match && file ? () => pdfThumbnail(file) : null, [match, file]);

  const version = parent?.revision?.version ?? 1;
  const next = version + 1;
  const score = parent?.feedback ? computePoints(parent.feedback, match!.progress.statuses, match!.progress.disputes).current : null;
  const job = [parent?.companyName?.trim(), parent?.jobTitle?.trim()].filter(Boolean).join(' · ') || 'General review';

  return (
    <dialog
      ref={ref}
      aria-labelledby="same-job-title"
      aria-describedby="same-job-body"
      onCancel={(e) => {
        e.preventDefault();
        onCancel();
      }}
      onClick={(e) => e.target === ref.current && onCancel()}
      className="m-auto w-[min(27rem,calc(100vw-2rem))] overflow-hidden rounded-[30px] border border-border bg-surface p-0 text-ink shadow-[0_40px_120px_-30px_rgba(168,85,247,0.7)] backdrop:bg-base/75 backdrop:backdrop-blur-md open:animate-in open:fade-in open:zoom-in-95 open:duration-200"
    >
      {parent && (
        <>
          {/* the old version, with the new one landing on top of it */}
          <div className="relative flex h-60 items-end justify-center overflow-hidden bg-[radial-gradient(60%_80%_at_62%_70%,rgba(236,72,153,0.35),transparent_70%),radial-gradient(55%_75%_at_35%_60%,rgba(124,58,237,0.4),transparent_70%)] pb-0">
            <button
              type="button"
              onClick={onCancel}
              aria-label="Close"
              className="absolute right-4 top-4 z-20 rounded-full bg-base/50 p-2 text-muted backdrop-blur transition-colors hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/70"
            >
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" className="h-4 w-4">
                <path d="M6 6l12 12M18 6L6 18" />
              </svg>
            </button>

            <div className="relative flex translate-y-6 items-end">
              {/* v1 */}
              <motion.div
                initial={{ opacity: 0, rotate: -2, x: 10 }}
                animate={{ opacity: 1, rotate: -8, x: 22 }}
                transition={{ type: 'spring', stiffness: 220, damping: 20 }}
                className="relative w-32 origin-bottom-right rounded-xl p-[3px] opacity-90 shadow-[0_20px_40px_-15px_rgba(0,0,0,0.8)] ring-1 ring-white/10 brightness-75"
              >
                <Page src={oldUrl} alt={`Version ${version} of your resume`} />
                <span className="absolute left-1/2 top-3 -translate-x-1/2 whitespace-nowrap rounded-full bg-base/90 px-2.5 py-1 text-xs font-bold tabular-nums text-ink shadow">
                  v{version}
                  {score !== null && <span className="text-muted"> · {score}</span>}
                </span>
              </motion.div>

              {/* the new upload */}
              <motion.div
                initial={{ opacity: 0, rotate: 14, y: 50, x: -10 }}
                animate={{ opacity: 1, rotate: 6, y: 0, x: -22 }}
                transition={{ type: 'spring', stiffness: 200, damping: 16, delay: 0.12 }}
                className="relative z-10 w-32 origin-bottom-left rounded-xl bg-gradient-to-br from-violet via-pink to-orange p-[3px] shadow-[0_24px_50px_-12px_rgba(236,72,153,0.75)]"
              >
                <Page src={newUrl} alt="Your new upload" />
                <span className="absolute left-1/2 top-3 -translate-x-1/2 rounded-full bg-gradient-to-r from-violet via-pink to-orange px-2.5 py-1 text-xs font-bold text-white shadow-[0_4px_14px_-2px_rgba(236,72,153,0.7)]">
                  v{next}
                </span>
                <motion.span
                  aria-hidden
                  className="absolute -right-3 -top-3 text-[#f9a8d4]"
                  initial={{ scale: 0, rotate: -60 }}
                  animate={{ scale: 1, rotate: 0 }}
                  transition={{ type: 'spring', stiffness: 300, damping: 12, delay: 0.4 }}
                >
                  <Sparkle className="h-6 w-6 drop-shadow-[0_0_8px_rgba(236,72,153,0.9)]" />
                </motion.span>
                <motion.span
                  aria-hidden
                  className="absolute -left-4 top-10 text-[#c4b5fd]"
                  initial={{ scale: 0 }}
                  animate={{ scale: 1 }}
                  transition={{ type: 'spring', stiffness: 300, damping: 12, delay: 0.55 }}
                >
                  <Sparkle className="h-3.5 w-3.5" />
                </motion.span>
              </motion.div>
            </div>
            {/* the pages fade into the card */}
            <div className="pointer-events-none absolute inset-x-0 bottom-0 z-10 h-9 bg-gradient-to-t from-surface to-transparent" />
          </div>

          <div className="relative z-10 flex flex-col items-center gap-4 px-6 pb-6 pt-1 text-center">
            <div className="flex max-w-full items-center gap-2 rounded-full border border-border bg-surface-2/60 py-1 pl-1 pr-3">
              <CompanyLogo name={parent.companyName || parent.jobTitle} size={22} />
              <span className="truncate text-xs font-semibold text-muted">{job}</span>
            </div>

            <div className="flex flex-col gap-1.5">
              <h2 id="same-job-title" className="text-2xl! font-bold text-ink!">
                Is this version {next}?
              </h2>
              <p id="same-job-body" className="text-sm leading-6 text-muted">
                You've analyzed this job before
                {parent.createdAt ? ` (${timeAgo(parent.createdAt)})` : ''}. Add this as v{next} to see what changed. Your passes carry over.
              </p>
            </div>

            <div className="flex w-full flex-col items-center gap-1">
              <motion.button
                ref={primary}
                type="button"
                onClick={onVersion}
                whileHover={{ scale: 1.02 }}
                whileTap={{ scale: 0.98 }}
                className="primary-button flex items-center justify-center gap-2 py-3.5 text-base font-semibold text-white shadow-[0_12px_30px_-10px_rgba(236,72,153,0.8)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/70 focus-visible:ring-offset-2 focus-visible:ring-offset-surface"
              >
                <Sparkle className="h-4 w-4" />
                Save as version {next}
              </motion.button>
              <button
                type="button"
                onClick={onSeparate}
                className="rounded-full px-4 py-2.5 text-sm font-semibold text-muted transition-colors hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/70"
              >
                No, make a separate card
              </button>
            </div>
          </div>
        </>
      )}
    </dialog>
  );
};

export default SameJobDialog;
