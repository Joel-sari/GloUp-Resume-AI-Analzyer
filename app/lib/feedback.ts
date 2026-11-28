// Turning the model's reply into a Feedback object the UI can trust.
// Models occasionally wrap JSON in prose or fences, skip a field, or return a
// score as a string; older saved records also lack the newer fields.

/** An error whose message is written for the user. */
export class AnalysisError extends Error {}

/** Pull the JSON object out of the model's text reply. Throws the original parse error if it can't. */
export const parseFeedbackJSON = (text: string): unknown => {
  const cleaned = text.trim().replace(/^```(?:json)?\s*/i, "").replace(/```\s*$/, "");
  try {
    return JSON.parse(cleaned);
  } catch (original) {
    // fall back to the outermost {...} in case the model added commentary
    const start = cleaned.indexOf("{");
    const end = cleaned.lastIndexOf("}");
    try {
      if (start !== -1 && end > start) return JSON.parse(cleaned.slice(start, end + 1));
    } catch {
      // The slice's error describes text we cut ourselves, so report the original.
    }
    throw original;
  }
};

/** Turn the AI's response into Feedback, or throw an AnalysisError saying what went wrong. */
export const readFeedback = ({ message, finish_reason, stopReason, usage }: AIResponse): Feedback => {
  const content = message?.content;
  // normalize: true gives a string; other providers may return blocks, and
  // there's no text at all if the cap was used up while thinking.
  const text =
    typeof content === "string"
      ? content
      : (content?.find((b: { type?: string }) => b?.type === "text")?.text ?? "");

  const reject = (userMessage: string, cause?: unknown): never => {
    // no reply text in the log: it quotes the user's resume
    console.error("Analysis failed", { finish_reason, stopReason, usage, replyLength: text.length, cause });
    throw new AnalysisError(userMessage);
  };

  // Check both: un-normalized Claude results always say finish_reason "stop".
  if (finish_reason === "length" || stopReason === "max_tokens") {
    // Puter lowers max_tokens to what the user's balance can pay for, so this
    // can happen well before our own cap.
    return reject(
      "The review was cut off before it finished. This can happen when your Puter AI allowance is low. Check your balance on puter.com, or try a shorter job description.",
    );
  }
  if (finish_reason === "content_filter" || stopReason === "refusal") {
    return reject("The AI declined to review this one. Check the resume and job description, then try again.");
  }

  let parsed: unknown;
  try {
    parsed = parseFeedbackJSON(text);
  } catch (err) {
    return reject("The AI sent back a review we couldn't read. Please try again.", err);
  }
  return normalizeFeedback(parsed) ?? reject("The AI's review was incomplete. Please try again.");
};

/** A message we can show for anything thrown during an analysis. */
export const describeError = (err: unknown): string => {
  if (err instanceof AnalysisError) return err.message;
  // Puter rejects with plain objects: { message, code } or { error: { message, code } }
  const e = err as { message?: unknown; error?: { message?: unknown } | string } | null;
  const nested = typeof e?.error === "string" ? e.error : e?.error?.message;
  const message = [e?.message, nested].find((m): m is string => typeof m === "string" && m !== "");
  return message ?? "Something went wrong during analysis. Please try again.";
};

const clampScore = (value: unknown) => {
  const n = typeof value === "number" ? value : Number(value);
  return Number.isFinite(n) ? Math.round(Math.min(100, Math.max(0, n))) : 0;
};

const str = (value: unknown) => (typeof value === "string" ? value.trim() : "");
const strList = (value: unknown) =>
  Array.isArray(value) ? value.map(str).filter(Boolean) : [];

const IMPACTS = ["high", "medium", "low"];

// Location never counts against a candidate (see the prompt). Older analyses
// may still list it as a requirement, so those are dropped on load.
const LOCATION_REQUIREMENT =
  /\b(relocat\w*|on-?site|in-office|in office|in-person|commut\w*|time ?zones?|located in|based in|live (in|near)|reside\w*|work authori[sz]ation|authori[sz]ed to work|(visa|immigration) sponsorship|sponsor\w* (a |your |for )?(work )?visas?|work visas?|citizenship)\b/i;
const STATUSES = ["met", "partial", "missing"];

const normalizeTip = (raw: any): FeedbackTip | null => {
  const tip = str(raw?.tip);
  if (!tip) return null;
  // structured outputs don't guarantee the capitalization of enum values
  const type: TipType = str(raw?.type).toLowerCase() === "good" ? "good" : "improve";
  const impact = str(raw?.impact).toLowerCase();
  return {
    type,
    tip,
    explanation: str(raw?.explanation) || undefined,
    impact: type === "improve" && IMPACTS.includes(impact) ? (impact as TipImpact) : undefined,
    quote: str(raw?.quote) || undefined,
    suggestion: str(raw?.suggestion) || undefined,
    previousId: str(raw?.previousId) || undefined,
  };
};

const normalizeCategory = (raw: any): FeedbackCategory => ({
  score: clampScore(raw?.score),
  tips: Array.isArray(raw?.tips)
    ? raw.tips.map(normalizeTip).filter((t: FeedbackTip | null): t is FeedbackTip => t !== null)
    : [],
});

/**
 * Validate and fill in a feedback object. Returns null when it isn't
 * recognizably feedback at all (no overall score).
 */
export const normalizeFeedback = (raw: any): Feedback | null => {
  if (!raw || typeof raw !== "object" || raw.overallScore === undefined) return null;

  const overallScore = clampScore(raw.overallScore);
  return {
    overallScore,
    // older records don't have it; a potential below the score makes no sense
    potentialScore: raw.potentialScore === undefined ? undefined : Math.max(overallScore, clampScore(raw.potentialScore)),
    headline: str(raw.headline) || undefined,
    ATS: normalizeCategory(raw.ATS),
    toneAndStyle: normalizeCategory(raw.toneAndStyle),
    content: normalizeCategory(raw.content),
    structure: normalizeCategory(raw.structure),
    skills: normalizeCategory(raw.skills),
    keywords: raw.keywords
      ? { matched: strList(raw.keywords.matched), missing: strList(raw.keywords.missing) }
      : undefined,
    requirements: Array.isArray(raw.requirements)
      ? raw.requirements
          .map((r: any) => ({
            requirement: str(r?.requirement),
            status: STATUSES.includes(str(r?.status).toLowerCase()) ? str(r.status).toLowerCase() : "partial",
            evidence: str(r?.evidence),
          }))
          .filter((r: JobRequirement) => r.requirement && !LOCATION_REQUIREMENT.test(r.requirement))
      : undefined,
  };
};
