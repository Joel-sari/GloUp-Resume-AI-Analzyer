import { useRef } from 'react'
import CompanyLogo from '~/components/ui/CompanyLogo'

interface TargetRoleProps {
  jobTitle?: string;
  companyName?: string;
  jobDescription?: string;
  /** Link to the original posting, when it was imported from one. */
  jobUrl?: string;
}

/**
 * The page's headline: the job this resume was scored against, big, with the
 * company's logo ("Arcesium LLC" over "Software Engineer Intern"). When
 * there's a posting, "View posting" opens it in a modal (native <dialog>:
 * Esc to close, focus trapping and a backdrop for free).
 */
const TargetRole = ({ jobTitle, companyName, jobDescription, jobUrl }: TargetRoleProps) => {
  const ref = useRef<HTMLDialogElement>(null);
  const title = jobTitle?.trim();
  const company = companyName?.trim();
  const posting = jobDescription?.trim();
  const label = title && company ? `${title} at ${company}` : title || company;
  // big line: the company if there is one, else the title; small line: the rest
  const heading = company || title || 'General review';
  const sub = company ? title : title ? '' : 'No job posting, scored on its own merits';

  return (
    <>
      <div className="flex min-w-0 items-center gap-4">
        <span className="shrink-0 overflow-hidden rounded-2xl shadow-[0_12px_32px_-12px_rgba(168,85,247,0.6)]">
          <CompanyLogo name={company || title} size={56} />
        </span>
        <div className="flex min-w-0 flex-col gap-1">
          <h1 className="truncate text-3xl! font-bold! leading-tight! tracking-tight! text-ink sm:text-4xl!">{heading}</h1>
          <p className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1 text-base text-muted">
            {sub && <span className="truncate">{sub}</span>}
            {posting && (
              <button
                type="button"
                onClick={() => ref.current?.showModal()}
                className="inline-flex shrink-0 items-center gap-1 text-sm font-semibold text-accent underline-offset-4 hover:underline"
              >
                View posting
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" className="h-3.5 w-3.5" aria-hidden>
                  <path d="M9 6l6 6-6 6" />
                </svg>
              </button>
            )}
          </p>
        </div>
      </div>

      <dialog
        ref={ref}
        // the dialog element itself is only "hit" when clicking the backdrop
        onClick={(e) => e.target === ref.current && ref.current.close()}
        className="m-auto w-[min(42rem,calc(100vw-2rem))] rounded-[28px] border border-border bg-surface p-0 text-ink shadow-[0_40px_120px_-30px_rgba(168,85,247,0.6)] backdrop:bg-base/70 backdrop:backdrop-blur-sm open:animate-in open:fade-in open:zoom-in-95 open:duration-200"
      >
        <div className="flex max-h-[80vh] flex-col">
          <div className="flex items-start justify-between gap-4 border-b border-border px-6 py-4">
            <div>
              <p className="text-xs font-semibold uppercase tracking-[0.16em] text-accent">The posting</p>
              {label && <p className="text-lg font-semibold text-ink">{label}</p>}
              {jobUrl && (
                <a
                  href={jobUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="mt-1 inline-flex items-center gap-1 text-xs font-semibold text-accent hover:underline"
                >
                  Open the original posting
                  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" className="h-3 w-3">
                    <path d="M7 17L17 7M9 7h8v8" />
                  </svg>
                </a>
              )}
            </div>
            <button
              type="button"
              onClick={() => ref.current?.close()}
              aria-label="Close"
              className="rounded-full border border-border p-2 text-muted transition-colors hover:border-accent/50 hover:text-ink"
            >
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" className="h-4 w-4">
                <path d="M6 6l12 12M18 6L6 18" />
              </svg>
            </button>
          </div>
          <p className="overflow-y-auto whitespace-pre-line px-6 py-5 text-sm leading-7 text-muted">{posting}</p>
        </div>
      </dialog>
    </>
  );
};

export default TargetRole
