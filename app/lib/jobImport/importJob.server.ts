// Reads a job posting from any link. Runs on the server only (the .server
// suffix keeps it out of the browser bundle): browsers can't read other
// sites' pages because of CORS, but a server can.
//
// How a link is read, best source first:
//   1. A dedicated adapter, when the job board has a public API and its pages
//      carry no structured data (Greenhouse, SmartRecruiters). See ADAPTERS.
//   2. The page's schema.org JobPosting block. Google for Jobs requires it, so
//      most career sites ship it: Lever, Ashby, Workday, iCIMS, plenty of
//      custom ones.
//   3. The page's visible text. The browser then asks the AI to pull the
//      posting out of it (and to say if it isn't a posting at all).
//
// To support another site, add an entry to ADAPTERS.

import { lookup } from "node:dns/promises";
import { isIP } from "node:net";
import type { ImportedJob, JobImportErrorCode } from "./types";
import { decodeEntities, htmlToText, toPlainText } from "./text";
import { blockedMessageFor, normalizeJobUrl, sourceLabelFor } from "./sites";

/** An import failure with a message written for the user. */
export class JobImportFailure extends Error {
  constructor(public code: JobImportErrorCode, message: string) {
    super(message);
  }
}

const fail = (code: JobImportErrorCode, message: string): never => {
  throw new JobImportFailure(code, message);
};

const TIMEOUT_MS = 12_000; // for the whole import, redirects included
const MAX_REDIRECTS = 5;
const MAX_BYTES = 3_000_000; // job pages are ~50–800 KB; this stops someone pointing us at a huge file
const MAX_DESCRIPTION = 20_000; // characters; the longest real postings are ~12k
const MAX_PAGE_TEXT = 15_000; // what gets sent to the AI for tidying
const USER_AGENT = "Mozilla/5.0 (compatible; GloUpJobImport/1.0; +https://gloupresume.com)";

// ---------------------------------------------------------------------------
// Safe fetching
//
// The server fetches links that users type, so it must never be tricked into
// requesting something private (localhost, the cloud provider's metadata
// address, internal networks). Every hop of a redirect is checked.
// ---------------------------------------------------------------------------

const isPrivateIPv4 = (ip: string) => {
  const [a, b] = ip.split(".").map(Number);
  return (
    a === 0 || a === 10 || a === 127 || a >= 224 || // "this" network, private, loopback, multicast/reserved
    (a === 100 && b >= 64 && b <= 127) || // carrier-grade NAT
    (a === 169 && b === 254) || // link-local, incl. the cloud metadata address
    (a === 172 && b >= 16 && b <= 31) ||
    (a === 192 && b === 168) ||
    (a === 198 && (b === 18 || b === 19)) // benchmarking
  );
};

const isPrivateAddress = (ip: string): boolean => {
  if (isIP(ip) === 4) return isPrivateIPv4(ip);
  const v6 = ip.toLowerCase();
  // IPv4 written as IPv6, either ::ffff:127.0.0.1 or the normalized ::ffff:7f00:1
  const mapped = v6.match(/^::ffff:(\d+\.\d+\.\d+\.\d+)$/)?.[1];
  if (mapped) return isPrivateIPv4(mapped);
  const mappedHex = v6.match(/^::ffff:([0-9a-f]{1,4}):([0-9a-f]{1,4})$/);
  if (mappedHex) {
    const [hi, lo] = [parseInt(mappedHex[1], 16), parseInt(mappedHex[2], 16)];
    return isPrivateIPv4(`${hi >> 8}.${hi & 255}.${lo >> 8}.${lo & 255}`);
  }
  return (
    v6 === "::" || v6 === "::1" ||
    /^f[cd]/.test(v6) || // unique local (fc00::/7)
    /^fe[89ab]/.test(v6) || // link-local (fe80::/10)
    /^ff/.test(v6) || // multicast
    v6.startsWith("64:ff9b:") // NAT64, could reach private IPv4
  );
};

const assertPublicUrl = async (url: URL) => {
  if (url.protocol !== "https:" && url.protocol !== "http:") fail("invalid-url", "That doesn't look like a web link.");
  if (url.username || url.password) fail("invalid-url", "That link can't be imported.");
  if (url.port && url.port !== "80" && url.port !== "443") fail("invalid-url", "That link can't be imported.");

  const host = url.hostname.replace(/^\[|\]$/g, "");
  const addresses = isIP(host)
    ? [host]
    : await lookup(host, { all: true }).then(
        (found) => found.map((a) => a.address),
        () => fail("unreachable", "Check the link for typos."),
      );
  if (!addresses.length || addresses.some(isPrivateAddress)) fail("invalid-url", "That link can't be imported.");
};

/** Read a response body, stopping at MAX_BYTES. */
const readCapped = async (res: Response) => {
  if (!res.body) return "";
  const reader = res.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  while (total < MAX_BYTES) {
    const { done, value } = await reader.read();
    if (done) break;
    chunks.push(value);
    total += value.byteLength;
  }
  await reader.cancel().catch(() => {});
  const bytes = new Uint8Array(Math.min(total, MAX_BYTES));
  let offset = 0;
  for (const chunk of chunks) {
    const room = bytes.length - offset;
    if (room <= 0) break;
    bytes.set(chunk.subarray(0, room), offset);
    offset += Math.min(chunk.byteLength, room);
  }
  return new TextDecoder().decode(bytes);
};

interface Fetched {
  url: URL; // after redirects
  contentType: string;
  body: string;
}

/** GET a public URL, following redirects safely, and turn bad statuses into friendly errors. */
const fetchPublic = async (start: URL, accept: string, signal: AbortSignal): Promise<Fetched> => {
  let url = start;
  for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
    await assertPublicUrl(url);

    let res: Response;
    try {
      res = await fetch(url, {
        redirect: "manual",
        signal,
        headers: { "User-Agent": USER_AGENT, Accept: accept, "Accept-Language": "en-US,en;q=0.8" },
      });
    } catch {
      return fail("unreachable", signal.aborted ? "The site took too long to answer." : "Check the link and try again.");
    }

    const location = res.headers.get("location");
    if (res.status >= 300 && res.status < 400 && location) {
      await res.body?.cancel().catch(() => {});
      url = new URL(location, url);
      continue;
    }

    if (!res.ok) {
      await res.body?.cancel().catch(() => {});
      const blocked = blockedMessageFor(url.hostname);
      if (res.status === 404 || res.status === 410) {
        return fail("not-found", "It may have closed. Double-check the link.");
      }
      if ([401, 403, 429, 999].includes(res.status) || blocked) {
        return fail("blocked", blocked ?? "");
      }
      return fail("unreachable", "The site had a problem. Try again in a bit.");
    }

    return { url, contentType: res.headers.get("content-type") ?? "", body: await readCapped(res) };
  }
  return fail("unreachable", "That link keeps redirecting.");
};

const fetchJSON = async <T,>(url: string, signal: AbortSignal): Promise<T> => {
  const { body } = await fetchPublic(new URL(url), "application/json", signal);
  try {
    return JSON.parse(body) as T;
  } catch {
    return fail("unreachable", "The job board sent something odd. Try again.");
  }
};

// ---------------------------------------------------------------------------
// Adapters for job boards whose pages don't carry structured data
// ---------------------------------------------------------------------------

interface Adapter {
  /** Shown to the user as "Imported from …". */
  label: string;
  /** Pull the ids this adapter needs out of the link, or null if it isn't one of its links. */
  match: (url: URL) => Record<string, string> | null;
  load: (params: Record<string, string>, url: URL, signal: AbortSignal) => Promise<Omit<ImportedJob, "url" | "sourceLabel" | "method">>;
}

const greenhouse: Adapter = {
  label: "Greenhouse",
  match: (url) => {
    if (!/^(boards|job-boards)\.greenhouse\.io$/.test(url.hostname)) return null;
    // /{board}/jobs/{id}
    const path = url.pathname.match(/^\/([\w-]+)\/jobs\/(\d+)/);
    if (path) return { board: path[1], id: path[2] };
    // /embed/job_app?for={board}&token={id}
    const board = url.searchParams.get("for");
    const id = url.searchParams.get("token") ?? url.searchParams.get("gh_jid");
    return board && id && /^\d+$/.test(id) ? { board, id } : null;
  },
  load: async ({ board, id }, _url, signal) => {
    const job = await fetchJSON<{ title?: string; company_name?: string; location?: { name?: string }; content?: string }>(
      `https://boards-api.greenhouse.io/v1/boards/${encodeURIComponent(board)}/jobs/${id}`,
      signal,
    );
    return {
      jobTitle: job.title ?? "",
      companyName: job.company_name ?? titleCase(board),
      location: job.location?.name,
      description: toPlainText(job.content ?? ""), // entity-encoded HTML
    };
  },
};

interface SmartRecruitersSection { title?: string; text?: string }
const smartRecruiters: Adapter = {
  label: "SmartRecruiters",
  match: (url) => {
    if (!/^(jobs|careers)\.smartrecruiters\.com$/.test(url.hostname)) return null;
    // /{Company}/{id}-{slug}
    const path = url.pathname.match(/^\/([\w-]+)\/(\d+)/);
    return path ? { company: path[1], id: path[2] } : null;
  },
  load: async ({ company, id }, _url, signal) => {
    const job = await fetchJSON<{
      name?: string;
      company?: { name?: string };
      location?: { city?: string; region?: string; country?: string; remote?: boolean };
      jobAd?: { sections?: Record<string, SmartRecruitersSection> };
    }>(`https://api.smartrecruiters.com/v1/companies/${encodeURIComponent(company)}/postings/${id}`, signal);

    const sections = job.jobAd?.sections ?? {};
    const description = ["jobDescription", "qualifications", "additionalInformation", "companyDescription"]
      .map((key) => sections[key])
      .filter((s): s is SmartRecruitersSection => !!s?.text)
      .map((s) => `${s.title ? `${toPlainText(s.title)}\n` : ""}${toPlainText(s.text!)}`)
      .join("\n\n");
    const loc = job.location;
    return {
      jobTitle: job.name ?? "",
      companyName: job.company?.name ?? company,
      location: loc?.remote ? "Remote" : [loc?.city, loc?.region, loc?.country?.toUpperCase()].filter(Boolean).join(", ") || undefined,
      description,
    };
  },
};

const ADAPTERS: Adapter[] = [greenhouse, smartRecruiters];

// ---------------------------------------------------------------------------
// Generic: schema.org JobPosting
// ---------------------------------------------------------------------------

type JsonObject = Record<string, unknown>;
const isObject = (v: unknown): v is JsonObject => typeof v === "object" && v !== null && !Array.isArray(v);
const str = (v: unknown) => (typeof v === "string" ? v : typeof v === "number" ? String(v) : "");

/** Find the first JobPosting in the page's JSON-LD blocks (top level, in arrays, or in @graph). */
const findJobPosting = (html: string): JsonObject | null => {
  const blocks = html.matchAll(/<script[^>]*type\s*=\s*["']?application\/ld\+json["']?[^>]*>([\s\S]*?)<\/script>/gi);
  const visit = (node: unknown): JsonObject | null => {
    if (Array.isArray(node)) {
      for (const item of node) {
        const found = visit(item);
        if (found) return found;
      }
      return null;
    }
    if (!isObject(node)) return null;
    const type = node["@type"];
    if (type === "JobPosting" || (Array.isArray(type) && type.includes("JobPosting"))) return node;
    return visit(node["@graph"]) ?? visit(node.mainEntity);
  };

  for (const [, raw] of blocks) {
    let data: unknown;
    try {
      data = JSON.parse(raw.trim());
    } catch {
      try {
        // some sites leave raw line breaks inside strings, which JSON forbids
        data = JSON.parse(raw.trim().replace(/[\u0000-\u001f]+/g, " "));
      } catch {
        continue;
      }
    }
    const found = visit(data);
    if (found) return found;
  }
  return null;
};

const describeLocation = (posting: JsonObject): string | undefined => {
  if (posting.jobLocationType === "TELECOMMUTE") return "Remote";
  const places = Array.isArray(posting.jobLocation) ? posting.jobLocation : [posting.jobLocation];
  const names = places.flatMap((place) => {
    if (!isObject(place)) return [];
    const address = place.address;
    if (typeof address === "string") return [address];
    if (!isObject(address)) return str(place.name) ? [str(place.name)] : [];
    const country = isObject(address.addressCountry) ? str(address.addressCountry.name) : str(address.addressCountry);
    const parts = [str(address.addressLocality), str(address.addressRegion), country].filter(Boolean);
    return parts.length ? [parts.join(", ")] : [];
  });
  return [...new Set(names)].slice(0, 3).join(" · ") || undefined;
};

const fromStructuredData = (posting: JsonObject) => {
  const org = posting.hiringOrganization;
  const company = typeof org === "string" ? org : isObject(org) ? str(org.name) : "";

  let description = toPlainText(str(posting.description));
  // some sites split the posting across these fields instead of putting it all in description
  for (const field of ["responsibilities", "qualifications", "skills", "experienceRequirements"]) {
    const extra = toPlainText(str(posting[field]));
    if (extra && !description.includes(extra.slice(0, 80))) description += `\n\n${extra}`;
  }

  return {
    jobTitle: toPlainText(str(posting.title) || str(posting.name)),
    // Workday prefixes legal-entity codes: "2100 NVIDIA USA" → "NVIDIA USA"
    companyName: toPlainText(company).replace(/^\d{2,}\s+/, ""),
    location: describeLocation(posting),
    description: description.trim(),
  };
};

// ---------------------------------------------------------------------------
// Generic: the page's visible text (tidied by the AI in the browser)
// ---------------------------------------------------------------------------

/** content="" of <meta property|name="{key}">, whatever order the attributes are in. */
const metaContent = (html: string, key: string) => {
  for (const [tag] of html.matchAll(/<meta\b[^>]*>/gi)) {
    const name = tag.match(/\b(?:property|name)\s*=\s*["']([^"']+)["']/i)?.[1];
    if (name?.toLowerCase() === key) return decodeEntities(tag.match(/\bcontent\s*=\s*["']([^"']*)["']/i)?.[1] ?? "").trim();
  }
  return "";
};

const fromPageText = (html: string) => {
  const title = metaContent(html, "og:title") || decodeEntities(html.match(/<title[^>]*>([\s\S]*?)<\/title>/i)?.[1] ?? "").trim();
  const site = metaContent(html, "og:site_name");

  // prefer the page's main content; fall back to the whole body
  const main =
    html.match(/<main\b[^>]*>([\s\S]*)<\/main>/i)?.[1] ??
    html.match(/<article\b[^>]*>([\s\S]*)<\/article>/i)?.[1] ??
    html.match(/<body\b[^>]*>([\s\S]*)<\/body>/i)?.[1] ??
    html;
  const text = htmlToText(main.replace(/<(nav|header|footer|form|aside)\b[\s\S]*?<\/\1>/gi, ""));

  if (text.length < 300) {
    fail("unreadable", "It may need a login, or load the job in a way we can't read.");
  }
  return { jobTitle: title, companyName: site, description: text.slice(0, MAX_PAGE_TEXT) };
};

// ---------------------------------------------------------------------------

const titleCase = (slug: string) => slug.replace(/[-_]+/g, " ").replace(/\b\w/g, (c) => c.toUpperCase());
const oneLine = (text: string) => text.replace(/\s+/g, " ").trim();

/** Read a job posting from a link, or throw a JobImportFailure saying why not. */
export async function importJobPosting(input: string): Promise<ImportedJob> {
  const normalized = normalizeJobUrl(input);
  if (!normalized) return fail("invalid-url", "That doesn't look like a link.");
  const url = new URL(normalized);
  const signal = AbortSignal.timeout(TIMEOUT_MS);

  const finish = (job: Omit<ImportedJob, "url" | "sourceLabel" | "method">, method: ImportedJob["method"], finalUrl: URL, label?: string): ImportedJob => {
    const result: ImportedJob = {
      url: finalUrl.toString(),
      companyName: oneLine(job.companyName),
      jobTitle: oneLine(job.jobTitle),
      description: job.description.slice(0, MAX_DESCRIPTION).trim(),
      location: job.location ? oneLine(job.location) : undefined,
      sourceLabel: label ?? sourceLabelFor(finalUrl.hostname),
      method,
    };
    if (!result.description) fail("not-a-job", "");
    return result;
  };

  // 1. a dedicated adapter for this link?
  for (const adapter of ADAPTERS) {
    const params = adapter.match(url);
    if (params) return finish(await adapter.load(params, url, signal), "api", url, adapter.label);
  }

  // 2 and 3 both need the page
  const page = await fetchPublic(url, "text/html,application/xhtml+xml;q=0.9,*/*;q=0.5", signal);
  if (!/html|xml/i.test(page.contentType)) {
    fail("unreadable", page.contentType.includes("pdf")
      ? "That link is a PDF. Copy the description from it instead."
      : "That link isn't a web page.");
  }

  // a redirect may have landed on a board we have an adapter for
  for (const adapter of ADAPTERS) {
    const params = adapter.match(page.url);
    if (params) return finish(await adapter.load(params, page.url, signal), "api", page.url, adapter.label);
  }

  const posting = findJobPosting(page.body);
  if (posting) {
    const job = fromStructuredData(posting);
    // a stub description (some sites only put a teaser in the JSON-LD) → use the page instead
    if (job.description.length >= 200) return finish(job, "structured-data", page.url);
  }

  // a company site embedding Greenhouse (stripe.com/jobs/…?gh_jid=123): find the board name in the page
  const ghId = page.url.searchParams.get("gh_jid") ?? url.searchParams.get("gh_jid");
  const ghBoard = page.body.match(/greenhouse\.io\/(?:embed\/job_board(?:\/js)?\?for=|embed\/job_app\?(?:[^"'\s]*&(?:amp;)?)?for=)([\w-]+)/)?.[1];
  if (ghId && /^\d+$/.test(ghId) && ghBoard) {
    return finish(await greenhouse.load({ board: ghBoard, id: ghId }, page.url, signal), "api", page.url, sourceLabelFor(page.url.hostname));
  }

  const blocked = blockedMessageFor(page.url.hostname);
  try {
    return finish(fromPageText(page.body), "page-text", page.url);
  } catch (err) {
    // a known login wall served us its sign-in page instead of the posting
    if (blocked) fail("blocked", blocked);
    throw err;
  }
}
