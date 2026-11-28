// Shared by the server route (which fetches the page) and the browser
// (which calls it and tidies the result). No imports, so both sides can use it.

/** A job posting pulled from a link, ready to drop into the upload form. */
export interface ImportedJob {
  /** The link the user gave (after following redirects on our side). */
  url: string;
  companyName: string;
  jobTitle: string;
  /** The posting as plain text, bullets as "• " lines. */
  description: string;
  location?: string;
  /** Human name for where it came from, e.g. "Greenhouse" or "amazon.jobs". */
  sourceLabel: string;
  /**
   * How it was read:
   * - "api": the job board's own API (cleanest)
   * - "structured-data": the page's schema.org JobPosting block (what Google for Jobs reads)
   * - "page-text": neither existed, so this is the page's raw text and still needs tidying
   */
  method: "api" | "structured-data" | "page-text";
  /** Set when the import worked but the user should double-check something. */
  warning?: string;
}

export type JobImportErrorCode =
  | "invalid-url" // not a usable http(s) link
  | "blocked" // the site refuses automated visitors or needs a login
  | "not-found" // 404 / the posting was taken down
  | "unreachable" // timeout, DNS failure, server error
  | "unreadable" // the page loaded but has no readable text (built entirely by JavaScript)
  | "not-a-job" // it's readable, but not a single job posting
  | "rate-limited"; // too many imports from this browser

export type JobImportResponse =
  | { ok: true; job: ImportedJob }
  | { ok: false; code: JobImportErrorCode; message: string };
