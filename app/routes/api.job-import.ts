// GET /api/job-import?url=<job posting link>  →  JobImportResponse (JSON)
//
// A resource route: it has no page, only this loader, which runs on the server.
// The browser calls it through importJobFromUrl() in ~/lib/jobImport/importJob.

import type { Route } from "./+types/api.job-import";
import { importJobPosting, JobImportFailure } from "~/lib/jobImport/importJob.server";
import type { JobImportErrorCode, JobImportResponse } from "~/lib/jobImport/types";

// Light abuse protection: each server instance allows a burst of imports per
// IP per minute. Instances don't share this, so it's a speed bump, not a hard
// cap; a real per-user limit comes with the server-side accounts work.
const WINDOW_MS = 60_000;
const MAX_PER_WINDOW = 15;
const recent = new Map<string, number[]>();

const allow = (ip: string) => {
  const now = Date.now();
  const hits = (recent.get(ip) ?? []).filter((t) => now - t < WINDOW_MS);
  if (hits.length >= MAX_PER_WINDOW) return false;
  hits.push(now);
  recent.set(ip, hits);
  if (recent.size > 5_000) recent.clear(); // don't grow forever on a long-lived instance
  return true;
};

const STATUS: Record<JobImportErrorCode, number> = {
  "invalid-url": 400,
  blocked: 422,
  "not-found": 404,
  unreachable: 502,
  unreadable: 422,
  "not-a-job": 422,
  "rate-limited": 429,
};

const reply = (body: JobImportResponse, status = 200) =>
  Response.json(body, {
    status,
    // the same link gives the same answer for a few minutes; never shared between users
    headers: { "Cache-Control": body.ok ? "private, max-age=300" : "no-store" },
  });

export async function loader({ request }: Route.LoaderArgs) {
  const link = new URL(request.url).searchParams.get("url") ?? "";
  const ip = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "local";

  if (!allow(ip)) {
    return reply({ ok: false, code: "rate-limited", message: "Wait a minute, then try again." }, 429);
  }

  try {
    return reply({ ok: true, job: await importJobPosting(link) });
  } catch (err) {
    if (err instanceof JobImportFailure) return reply({ ok: false, code: err.code, message: err.message }, STATUS[err.code]);
    console.error("Job import failed", err);
    return reply({ ok: false, code: "unreachable", message: "Something went wrong. Try again." }, 500);
  }
}
