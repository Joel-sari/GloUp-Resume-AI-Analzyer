import { useEffect, useRef, useState, type ClipboardEvent, type ReactNode } from "react";
import { AnimatePresence, motion, useAnimate } from "motion/react";
import CompanyLogo from "~/components/ui/CompanyLogo";
import { importJobFromUrl, JobImportError, type ImportedJob, type JobImportStage } from "~/lib/jobImport/importJob";
import type { JobImportErrorCode } from "~/lib/jobImport/types";
import { normalizeJobUrl } from "~/lib/jobImport/sites";
import { gloReact, gloSetback } from "~/lib/glo/store";

interface JobLinkImportProps {
  /** Called with the posting once it has been read. */
  onImport: (job: ImportedJob) => void;
  /** Told when an import starts and stops, e.g. to show the fields as loading. */
  onLoadingChange?: (loading: boolean) => void;
  /** When given, failed imports offer a "paste the description instead" button that calls this. */
  onFallback?: () => void;
  /** Start importing as soon as a link is pasted (default true). */
  importOnPaste?: boolean;
  /** Field label; pass "" to hide it. */
  label?: string;
  id?: string;
  className?: string;
}

type Status =
  | { kind: "idle" }
  | { kind: "loading"; stage: JobImportStage; host: string }
  | { kind: "done"; job: ImportedJob }
  | { kind: "error"; code: JobImportErrorCode; message: string };

/** After this long, reassure the user that a slow site isn't a frozen app. */
const SLOW_AFTER_MS = 5000;

// How each kind of failure is presented. "warn" (amber) is for sites that
// won't let us in, which isn't anyone's fault; "error" (red) is for failures.
const ERROR_LOOK: Record<Exclude<JobImportErrorCode, "invalid-url">, { title: string; tone: "warn" | "error"; retry?: boolean; icon: ReactNode }> = {
  blocked: {
    title: "Can't import from this site",
    tone: "warn",
    icon: <path d="M7 11V8a5 5 0 0 1 10 0v3M6 11h12v9H6z" />,
  },
  "not-found": {
    title: "This job is no longer posted",
    tone: "warn",
    icon: <path d="M11 4a7 7 0 1 0 0 14 7 7 0 0 0 0-14zM20 20l-4-4M8.5 8.5l5 5M13.5 8.5l-5 5" />,
  },
  unreadable: {
    title: "No job found on that page",
    tone: "warn",
    icon: <path d="M11 4a7 7 0 1 0 0 14 7 7 0 0 0 0-14zM20 20l-4-4" />,
  },
  "not-a-job": {
    title: "That's not a job posting",
    tone: "warn",
    icon: <path d="M9 7h6M9 11h6M9 15h3M6 3h12v18H6z" />,
  },
  unreachable: {
    title: "Couldn't reach that site",
    tone: "error",
    retry: true,
    icon: <path d="M12 8v5M12 16.5v.5M10.3 3.9 2.6 17.5A2 2 0 0 0 4.3 20.5h15.4a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0z" />,
  },
  "rate-limited": {
    title: "Too many imports",
    tone: "warn",
    retry: true,
    icon: <path d="M12 7v5l3 2M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18z" />,
  },
};

const hostOf = (link: string) => {
  const url = normalizeJobUrl(link);
  return url ? new URL(url).hostname.replace(/^www\./, "") : "";
};

/**
 * A link field that turns a job posting URL into an ImportedJob.
 * It doesn't touch any form itself: the parent decides what to fill in.
 */
const JobLinkImport = ({
  onImport,
  onLoadingChange,
  onFallback,
  importOnPaste = true,
  label = "Job posting link",
  id = "job-link",
  className = "",
}: JobLinkImportProps) => {
  const [url, setUrl] = useState("");
  const [status, setStatus] = useState<Status>({ kind: "idle" });
  const [slow, setSlow] = useState(false);
  const controller = useRef<AbortController | null>(null);
  const [fieldRef, animate] = useAnimate<HTMLDivElement>();

  const loading = status.kind === "loading";

  // stop an import in flight if the field goes away
  useEffect(() => () => controller.current?.abort(), []);

  // tell the parent, and start the "this site is slow" timer
  useEffect(() => {
    onLoadingChange?.(loading);
    setSlow(false);
    if (!loading) return;
    const timer = setTimeout(() => setSlow(true), SLOW_AFTER_MS);
    return () => clearTimeout(timer);
  }, [loading]);

  const shake = () => {
    if (fieldRef.current) animate(fieldRef.current, { x: [0, -7, 7, -5, 5, -2, 0] }, { duration: 0.4 });
  };

  const run = async (link = url) => {
    if (!link.trim()) return;
    const host = hostOf(link);
    if (!host) {
      setStatus({ kind: "error", code: "invalid-url", message: "That doesn't look like a link." });
      shake();
      gloReact("curious", "Hmm, that's not a link.");
      return;
    }

    controller.current?.abort(); // a newer import replaces an older one
    const current = new AbortController();
    controller.current = current;

    setStatus({ kind: "loading", stage: "reading", host });
    try {
      const job = await importJobFromUrl(link, {
        signal: current.signal,
        onStage: (stage) => !current.signal.aborted && setStatus({ kind: "loading", stage, host }),
      });
      if (current.signal.aborted) return;
      setUrl(job.url);
      setStatus({ kind: "done", job });
      onImport(job);
    } catch (err) {
      if (current.signal.aborted) return;
      const known = err instanceof JobImportError;
      setStatus({
        kind: "error",
        code: known ? err.code : "unreachable",
        message: known ? err.message : "Something went wrong. Try again.",
      });
      if (known && err.code === "invalid-url") shake();
      // Glo reacts too: surprised, then points you at the fallback
      const code = known ? err.code : "unreachable";
      if (code === "invalid-url") gloReact("curious", "Hmm, that's not a link.");
      else if (code === "blocked") gloSetback("That site blocked me!", "Paste the posting instead?", "shocked");
      else if (code === "not-found") gloSetback("That posting is gone!", "Paste it if you have it.", "shocked");
      else gloSetback("I couldn't read that one.", "Paste the posting instead?", "shocked");
    }
  };

  const cancel = () => {
    controller.current?.abort();
    setStatus({ kind: "idle" });
  };

  const handlePaste = (e: ClipboardEvent<HTMLInputElement>) => {
    if (!importOnPaste || loading) return;
    const link = normalizeJobUrl(e.clipboardData.getData("text"));
    if (!link) return;
    e.preventDefault();
    setUrl(link);
    void run(link);
  };

  const badLink = status.kind === "error" && status.code === "invalid-url";

  return (
    <div className={`form-div ${className}`}>
      {label && (
        <label htmlFor={id}>
          {label} <span className="font-normal text-muted">(optional)</span>
        </label>
      )}

      <div ref={fieldRef} className="relative w-full">
        <span className={`pointer-events-none absolute left-4 top-1/2 z-10 -translate-y-1/2 transition-colors ${badLink ? "text-badge-red-text" : "text-muted"}`}>
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="h-4 w-4">
            <path d="M10 13a5 5 0 0 0 7.5.5l3-3a5 5 0 0 0-7-7l-1.7 1.7" />
            <path d="M14 11a5 5 0 0 0-7.5-.5l-3 3a5 5 0 0 0 7 7l1.7-1.7" />
          </svg>
        </span>
        <input
          id={id}
          type="url"
          inputMode="url"
          autoComplete="url"
          spellCheck={false}
          placeholder="Paste a link to the job posting"
          value={url}
          readOnly={loading}
          onChange={(e) => {
            setUrl(e.target.value);
            if (status.kind === "error") setStatus({ kind: "idle" });
          }}
          onPaste={handlePaste}
          onKeyDown={(e) => {
            // Enter imports instead of submitting the surrounding form
            if (e.key === "Enter") {
              e.preventDefault();
              if (!loading) void run();
            }
            if (e.key === "Escape" && loading) cancel();
          }}
          aria-invalid={badLink}
          aria-describedby={`${id}-status`}
          className={`pl-10! pr-28! transition-[border-color,box-shadow] ${badLink ? "border-badge-red-text/70! shadow-[0_0_0_3px_color-mix(in_oklab,var(--color-badge-red-text)_18%,transparent)]" : ""} ${loading ? "text-muted!" : ""}`}
        />
        <button
          type="button"
          onClick={() => run()}
          disabled={loading || !url.trim()}
          className={`absolute right-2 top-1/2 inline-flex min-w-[92px] -translate-y-1/2 items-center justify-center gap-2 rounded-full px-4 py-2 text-sm font-semibold transition-all ${
            loading
              ? "cursor-wait border border-border bg-surface-2 text-muted"
              : "primary-gradient text-white hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-40"
          }`}
        >
          {loading && <span className="h-3.5 w-3.5 animate-spin rounded-full border-2 border-muted/40 border-t-accent motion-reduce:animate-none" />}
          {loading ? "Importing" : "Import"}
        </button>
      </div>

      <div id={`${id}-status`} aria-live="polite" className="w-full text-sm">
        <AnimatePresence mode="wait" initial={false}>
          <motion.div
            key={status.kind === "loading" ? "loading" : status.kind === "error" ? `error-${status.code}` : status.kind}
            initial={{ opacity: 0, y: -6, height: 0 }}
            animate={{ opacity: 1, y: 0, height: "auto" }}
            exit={{ opacity: 0, y: 6, height: 0 }}
            transition={{ duration: 0.22, ease: [0.22, 1, 0.36, 1] }}
            className="overflow-hidden"
          >
            {status.kind === "idle" && (
              <p className="pt-0.5 text-xs text-muted">Most job links work, but some sites block imports.</p>
            )}

            {status.kind === "loading" && <LoadingCard stage={status.stage} host={status.host} slow={slow} onCancel={cancel} />}

            {status.kind === "error" &&
              (status.code === "invalid-url" ? (
                <p role="alert" className="pt-0.5 font-medium text-badge-red-text">{status.message}</p>
              ) : (
                <ErrorCard
                  code={status.code}
                  message={status.message}
                  onRetry={() => run()}
                  onFallback={onFallback}
                />
              ))}

            {status.kind === "done" && (
              <div className="flex flex-col gap-2">
                <div className="flex items-center gap-3 rounded-2xl border border-badge-green-text/30 bg-badge-green px-3 py-2">
                  <CompanyLogo name={status.job.companyName || status.job.jobTitle} size={32} />
                  <p className="min-w-0 flex-1 leading-tight">
                    <span className="block truncate font-semibold text-ink">
                      {[status.job.jobTitle, status.job.companyName].filter(Boolean).join(" at ") || "Job posting"}
                    </span>
                    <span className="block truncate text-xs text-muted">
                      ✓ Imported from {status.job.sourceLabel}
                      {status.job.location ? ` · ${status.job.location}` : ""}. Edit anything below.
                    </span>
                  </p>
                </div>
                {status.job.warning && <p className="text-xs font-medium text-badge-yellow-text">{status.job.warning}</p>}
              </div>
            )}
          </motion.div>
        </AnimatePresence>
      </div>
    </div>
  );
};

// ---------------------------------------------------------------------------

const LoadingCard = ({ stage, host, slow, onCancel }: { stage: JobImportStage; host: string; slow: boolean; onCancel: () => void }) => {
  const steps: { key: JobImportStage; label: string }[] = [
    { key: "reading", label: `Reading ${host}` },
    // only some pages need the AI step, so it appears when it starts
    ...(stage === "tidying" ? [{ key: "tidying" as const, label: "Picking out the job details with AI" }] : []),
  ];

  return (
    <div className="relative overflow-hidden rounded-2xl border border-border bg-surface-2/50 px-3 py-2.5">
      <div className="flex items-start gap-3">
        <CompanyLogo name={host.split(".").slice(-2, -1)[0] ?? host} size={32} />
        <div className="min-w-0 flex-1">
          <ol className="flex flex-col gap-1">
            {steps.map((step) => {
              const done = step.key !== stage;
              return (
                <motion.li
                  key={step.key}
                  initial={{ opacity: 0, x: -6 }}
                  animate={{ opacity: 1, x: 0 }}
                  className={`flex items-center gap-2 truncate ${done ? "text-muted" : "font-semibold text-ink"}`}
                >
                  {done ? (
                    <span className="text-badge-green-text">✓</span>
                  ) : step.key === "tidying" ? (
                    <svg viewBox="0 0 24 24" fill="currentColor" className="h-3.5 w-3.5 shrink-0 animate-pulse text-accent motion-reduce:animate-none">
                      <path d="M12 3l1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8L12 3z" />
                    </svg>
                  ) : (
                    <span className="h-1.5 w-1.5 shrink-0 animate-pulse rounded-full bg-accent motion-reduce:animate-none" />
                  )}
                  <span className="truncate">{step.label}{done ? "" : "…"}</span>
                </motion.li>
              );
            })}
          </ol>
          <AnimatePresence>
            {slow && (
              <motion.p initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="mt-1 text-xs text-muted">
                Still working. Some career sites are slow to answer.
              </motion.p>
            )}
          </AnimatePresence>
        </div>
        <button
          type="button"
          onClick={onCancel}
          aria-label="Cancel import"
          className="shrink-0 rounded-full border border-border px-2.5 py-1 text-xs font-semibold text-muted transition-colors hover:border-badge-red-text/50 hover:text-ink"
        >
          Cancel
        </button>
      </div>

      {/* indeterminate progress bar */}
      <span className="absolute inset-x-0 bottom-0 h-0.5 overflow-hidden bg-border/40">
        <motion.span
          className="absolute inset-y-0 left-0 w-1/3 rounded-full primary-gradient"
          animate={{ x: ["-100%", "300%"] }}
          transition={{ duration: 1.3, repeat: Infinity, ease: "easeInOut" }}
        />
      </span>
    </div>
  );
};

const ErrorCard = ({
  code,
  message,
  onRetry,
  onFallback,
}: {
  code: Exclude<JobImportErrorCode, "invalid-url">;
  message: string;
  onRetry: () => void;
  onFallback?: () => void;
}) => {
  const look = ERROR_LOOK[code];
  const tone =
    look.tone === "error"
      ? { box: "border-badge-red-text/35 bg-badge-red", icon: "bg-badge-red-text/15 text-badge-red-text", title: "text-badge-red-text" }
      : { box: "border-badge-yellow-text/30 bg-badge-yellow", icon: "bg-badge-yellow-text/15 text-badge-yellow-text", title: "text-badge-yellow-text" };

  return (
    <div role="alert" className={`flex items-start gap-3 rounded-2xl border px-3 py-3 ${tone.box}`}>
      <span className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-full ${tone.icon}`}>
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="h-4 w-4">
          {look.icon}
        </svg>
      </span>
      <div className="flex min-w-0 flex-1 flex-col gap-2">
        <div>
          <p className={`font-semibold ${tone.title}`}>{look.title}</p>
          {message && <p className="text-xs leading-5 text-muted">{message}</p>}
        </div>
        {(look.retry || onFallback) && (
          <div className="flex flex-wrap gap-2">
            {look.retry && (
              <button
                type="button"
                onClick={onRetry}
                className="rounded-full border border-border bg-surface px-3 py-1 text-xs font-semibold text-ink transition-colors hover:border-accent/50"
              >
                Try again
              </button>
            )}
            {onFallback && (
              <button
                type="button"
                onClick={onFallback}
                className="rounded-full border border-border bg-surface px-3 py-1 text-xs font-semibold text-ink transition-colors hover:border-accent/50"
              >
                Paste it instead
              </button>
            )}
          </div>
        )}
      </div>
    </div>
  );
};

export default JobLinkImport;
