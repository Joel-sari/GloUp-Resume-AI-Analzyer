// importJobFromUrl(): the one function the app calls to turn a link into a job.
// It asks our server route to read the page, and when the page had no
// structured job data, has the AI pick the posting out of the raw text.

import { usePuterStore } from "~/lib/puter";
import { parseFeedbackJSON } from "~/lib/feedback";
import type { ImportedJob, JobImportErrorCode, JobImportResponse } from "./types";
import { blockedMessageFor, normalizeJobUrl } from "./sites";

export type { ImportedJob } from "./types";

/** A failed import. `message` is written for the user. */
export class JobImportError extends Error {
  constructor(public code: JobImportErrorCode, message: string) {
    super(message);
  }
}

export type JobImportStage = "reading" | "tidying";

interface ImportOptions {
  /** Called as the import moves along, for progress text. */
  onStage?: (stage: JobImportStage) => void;
  signal?: AbortSignal;
  /** Where the server route lives. Defaults to this site; a browser extension would pass the full URL. */
  endpoint?: string;
}

/** Read a job posting from a link. Throws a JobImportError with a user-facing message. */
export async function importJobFromUrl(input: string, { onStage, signal, endpoint = "/api/job-import" }: ImportOptions = {}): Promise<ImportedJob> {
  const url = normalizeJobUrl(input);
  if (!url) throw new JobImportError("invalid-url", "That doesn't look like a link.");

  onStage?.("reading");
  let data: JobImportResponse | null;
  try {
    const res = await fetch(`${endpoint}?url=${encodeURIComponent(url)}`, { signal, headers: { Accept: "application/json" } });
    data = await res.json().catch(() => null);
  } catch (err) {
    if (signal?.aborted) throw err;
    throw new JobImportError("unreachable", "Check your connection and try again.");
  }
  if (!data) throw new JobImportError("unreachable", "Something went wrong. Try again.");
  if (!data.ok) throw new JobImportError(data.code, data.message);

  if (data.job.method !== "page-text") return data.job;
  onStage?.("tidying");
  const tidied = await tidyWithAI(data.job);
  if (signal?.aborted) throw new DOMException("Aborted", "AbortError");
  return tidied;
}

// ---------------------------------------------------------------------------

const TIDY_SCHEMA = {
  type: "object",
  properties: {
    isJobPosting: { type: "boolean", description: "true only if the page is one specific job opening" },
    companyName: { type: "string" },
    jobTitle: { type: "string" },
    location: { type: "string", description: "empty string if not stated" },
    description: { type: "string" },
  },
  required: ["isJobPosting", "companyName", "jobTitle", "location", "description"],
  additionalProperties: false,
} as const;

const tidyPrompt = (job: ImportedJob) => `Below is the visible text of the web page at ${job.url}.
Page title: ${job.jobTitle || "(none)"}
Site name: ${job.companyName || "(none)"}

Decide whether this page is a single, specific job posting (not a list of jobs, a company homepage, a login page or an article).

If it is, extract it:
- companyName: the hiring company (not the job board).
- jobTitle: the role's title only, without the company or location.
- location: where the job is, or "Remote", or "" if not stated.
- description: the full posting copied faithfully, including the role summary, responsibilities, requirements, qualifications, nice-to-haves, pay and benefits. Leave out navigation, cookie notices, "similar jobs", application form fields, legal footers and share buttons. Keep the original wording and order; do not summarize, rephrase or add anything. Put each bullet on its own line starting with "• ".

If it is not a single job posting, set isJobPosting to false and leave the other fields empty.

PAGE TEXT:
"""
${job.description}
"""`;

interface TidyResult {
  isJobPosting?: boolean;
  companyName?: string;
  jobTitle?: string;
  location?: string;
  description?: string;
}

const tidyWithAI = async (job: ImportedJob): Promise<ImportedJob> => {
  const untidied = (): ImportedJob => ({
    ...job,
    warning: "Some extra text from the page may have slipped in. Give it a quick look.",
  });

  let result: TidyResult;
  try {
    const response = await usePuterStore.getState().ai.chat(tidyPrompt(job), {
      model: "claude-haiku-5-5",
      reasoning_effort: "low",
      max_tokens: 6000,
      normalize: true,
      outputFormat: { type: "json_schema", schema: TIDY_SCHEMA },
    });
    const content = response?.message?.content;
    const text = typeof content === "string" ? content : "";
    if (!text) return untidied();
    result = parseFeedbackJSON(text) as TidyResult;
  } catch (err) {
    console.error("Couldn't tidy the imported page", err);
    return untidied();
  }

  if (!result.isJobPosting) {
    const host = new URL(job.url).hostname;
    throw new JobImportError(
      "not-a-job",
      blockedMessageFor(host) ?? "Make sure the link opens one specific job.",
    );
  }

  const description = result.description?.trim() ?? "";
  // a reply far shorter than the page probably dropped content: keep the raw text instead
  if (description.length < 200) return untidied();
  return {
    ...job,
    companyName: result.companyName?.trim() || job.companyName,
    jobTitle: result.jobTitle?.trim() || job.jobTitle,
    location: result.location?.trim() || undefined,
    description,
  };
};
