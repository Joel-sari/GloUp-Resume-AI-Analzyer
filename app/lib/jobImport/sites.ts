// Knowledge about job sites that both the server and the browser need.

/**
 * Turn what the user pasted into a clean link, or null if there isn't one.
 * Accepts "jobs.lever.co/acme/123", a bare www. link, or a sentence that
 * contains a link ("check this out https://…").
 */
export const normalizeJobUrl = (input: string): string | null => {
  const text = input.trim();
  const candidate = text.match(/https?:\/\/[^\s<>"']+/i)?.[0] ?? text.split(/\s+/)[0] ?? "";
  if (!candidate) return null;
  const withScheme = /^https?:\/\//i.test(candidate) ? candidate : `https://${candidate}`;
  try {
    const url = new URL(withScheme);
    if (url.protocol !== "https:" && url.protocol !== "http:") return null;
    // needs a real-looking host: "foo" alone is almost certainly a typo
    if (!url.hostname.includes(".")) return null;
    url.hash = "";
    return url.toString();
  } catch {
    return null;
  }
};

const hostIs = (host: string, domain: string) => host === domain || host.endsWith(`.${domain}`);

// Known applicant-tracking systems and job boards, for the "Imported from …" label.
const SITE_LABELS: [domain: string, label: string][] = [
  ["greenhouse.io", "Greenhouse"],
  ["lever.co", "Lever"],
  ["ashbyhq.com", "Ashby"],
  ["myworkdayjobs.com", "Workday"],
  ["myworkdaysite.com", "Workday"],
  ["smartrecruiters.com", "SmartRecruiters"],
  ["workable.com", "Workable"],
  ["icims.com", "iCIMS"],
  ["bamboohr.com", "BambooHR"],
  ["rippling.com", "Rippling"],
  ["jobvite.com", "Jobvite"],
  ["recruitee.com", "Recruitee"],
  ["breezy.hr", "Breezy"],
  ["teamtailor.com", "Teamtailor"],
  ["personio.de", "Personio"],
  ["personio.com", "Personio"],
  ["wellfound.com", "Wellfound"],
  ["ycombinator.com", "Y Combinator"],
  ["linkedin.com", "LinkedIn"],
  ["indeed.com", "Indeed"],
  ["glassdoor.com", "Glassdoor"],
];

export const sourceLabelFor = (host: string) =>
  SITE_LABELS.find(([domain]) => hostIs(host, domain))?.[1] ?? host.replace(/^www\./, "");

// Sites that block automated visitors or put postings behind a login. They
// still get tried (it sometimes works), but on failure the user gets a
// message that tells them what to do instead of a generic error.
const BLOCKING_SITES: [domain: string, message: string][] = [
  [
    "linkedin.com",
    "Tip: click Apply on LinkedIn and paste the company's link instead.",
  ],
  ["indeed.com", "Try the company's own careers page instead."],
  ["glassdoor.com", "Try the company's own careers page instead."],
  ["ziprecruiter.com", "Try the company's own careers page instead."],
  ["joinhandshake.com", "Handshake needs you signed in. Paste the description instead."],
];

/** A site-specific "here's what to do" message for sites known to block us, or null. */
export const blockedMessageFor = (host: string) =>
  BLOCKING_SITES.find(([domain]) => hostIs(host, domain))?.[1] ?? null;
