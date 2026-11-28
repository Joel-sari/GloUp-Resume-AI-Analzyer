// Bump when the Feedback shape changes, so the UI can tell old records apart.
// v1: scores + tips. v2: headline, impact, quote/suggestion, keywords, requirements.
// v3: potentialScore. v4: previousId on tips (memory between versions).
export const FEEDBACK_SCHEMA_VERSION = 4;

const TEXT = { type: "string" } as const;
const TEXT_LIST = { type: "array", items: TEXT } as const;
const CATEGORY = { $ref: "#/$defs/category" } as const;

// Enforced by the API (Puter's `outputFormat`), so quotes inside strings can't
// break the JSON. Keep in sync with AIResponseFormat below, which tells the
// model what each field means. Claude's limits on schemas: every object needs
// additionalProperties: false, and there's no minimum / maximum / maxLength.
// Every field is required (optional ones are capped and slow to compile), so
// "nothing to say" is "" and normalizeFeedback drops it.
export const FEEDBACK_JSON_SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: ["overallScore", "potentialScore", "headline", "ATS", "toneAndStyle", "content", "structure", "skills", "keywords", "requirements"],
  properties: {
    overallScore: { type: "integer" },
    potentialScore: { type: "integer" },
    headline: TEXT,
    ATS: CATEGORY,
    toneAndStyle: CATEGORY,
    content: CATEGORY,
    structure: CATEGORY,
    skills: CATEGORY,
    keywords: {
      type: "object",
      additionalProperties: false,
      required: ["matched", "missing"],
      properties: { matched: TEXT_LIST, missing: TEXT_LIST },
    },
    requirements: {
      type: "array",
      items: {
        type: "object",
        additionalProperties: false,
        required: ["requirement", "status", "evidence"],
        properties: {
          requirement: TEXT,
          status: { type: "string", enum: ["met", "partial", "missing"] },
          evidence: TEXT,
        },
      },
    },
  },
  $defs: {
    category: {
      type: "object",
      additionalProperties: false,
      required: ["score", "tips"],
      properties: {
        score: { type: "integer" },
        tips: { type: "array", items: { $ref: "#/$defs/tip" } },
      },
    },
    tip: {
      type: "object",
      additionalProperties: false,
      required: ["type", "tip", "explanation", "impact", "quote", "suggestion", "previousId"],
      properties: {
        type: { type: "string", enum: ["good", "improve"] },
        tip: TEXT,
        explanation: TEXT,
        impact: { type: "string", enum: ["high", "medium", "low"] },
        quote: TEXT,
        suggestion: TEXT,
        previousId: TEXT,
      },
    },
  },
} as const;

export const AIResponseFormat = `
interface Feedback {
  overallScore: number; // 0-100, your holistic judgment of the whole resume
  potentialScore: number; // 0-100, the highest overallScore this resume could honestly reach (see the rules below); never below overallScore
  headline: string; // ONE sentence (max ~25 words) naming this resume's biggest strength and biggest gap, specific to this candidate
  ATS: Category; // parseability, keyword match, contact info
  toneAndStyle: Category;
  content: Category;
  structure: Category;
  skills: Category;
  keywords: {
    matched: string[]; // important keywords/skills from the job posting that DO appear in the resume
    missing: string[]; // important keywords/skills from the job posting that do NOT appear in the resume
  };
  requirements: {
    requirement: string; // one concrete requirement from the posting, e.g. "3+ years of React"
    status: "met" | "partial" | "missing";
    evidence: string; // one short sentence: where the resume shows it, or what is lacking
  }[];
}

interface Category {
  score: number; // 0-100
  tips: Tip[]; // 3-4 tips
}

interface Tip {
  type: "good" | "improve";
  tip: string; // short, specific title
  explanation: string; // 1-3 sentences explaining why and exactly what to change
  impact: "high" | "medium" | "low"; // for "improve": how much fixing it would move the score. For "good": use "low"
  quote: string; // the exact text from the resume this tip is about, copied verbatim, or "" if none
  suggestion: string; // when the tip is about specific wording: the rewritten version of quote, otherwise ""
  previousId: string; // only when reviewing a revised resume: the id of the earlier tip this one is about (e.g. "p3"), otherwise ""
}`;

const DECISION_LABEL: Record<PriorDecision, string> = {
  corrected: "CORRECTED (a recheck found this tip was wrong)",
  passed: "PASSED (the candidate chose not to act on it)",
  resolved: "RESOLVED (the candidate says they fixed it)",
  open: "OPEN (not acted on yet)",
};

const CATEGORY_LABEL: Record<PriorTip["category"], string> = {
  ATS: "ATS",
  toneAndStyle: "Tone and style",
  content: "Content",
  structure: "Structure",
  skills: "Skills",
};

/** The memory block for a revised version: earlier tips and what the candidate did with each. */
const historyBlock = (history: PriorTip[]) => `This is a revised version of a resume you reviewed before, for the same job. Your earlier tips and what the candidate did with each:
${history
  .map((p) => `[${p.id}] ${CATEGORY_LABEL[p.category]}: "${p.tip}"${p.quote ? `, about the line "${p.quote}"` : ""}. ${DECISION_LABEL[p.decision]}`)
  .join("\n")}

How to use this history:
- CORRECTED: the tip was wrong. Never raise it again, in any wording, and don't let it lower any score.
- PASSED: the candidate has seen it and decided. If it still applies, you may repeat it with previousId set (it stays passed), but don't present it as new.
- RESOLVED: check this resume. If it's fixed, don't repeat it (you may note the improvement as a "good" tip). If it's still there, repeat it with previousId set.
- OPEN: repeat it with previousId set if it still applies.
- previousId: on every "improve" tip, the id of the earlier tip it is about (e.g. "p3"), or "" if it is new. Use each id at most once. "good" tips use "".
- New "improve" tips: only raise something new if it is medium or high impact, or the candidate's edits caused it. Don't add new low-impact polish to a revision; the candidate thought they were nearly done.`;

export const prepareInstructions = ({
  jobTitle,
  jobDescription,
  history,
}: {
  jobTitle: string;
  jobDescription: string;
  /** earlier tips and decisions, for a revised version of the same job */
  history?: PriorTip[];
}) => {
  const hasJob = jobTitle.trim() || jobDescription.trim();

  const jobContext = hasJob
    ? `The candidate is applying for this role:
Job title: ${jobTitle.trim() || "not provided"}
Job description:
"""
${jobDescription.trim() || "not provided"}
"""
Score and advise relative to this role. Pull concrete keywords, skills, and requirements from the posting and check whether the resume reflects them.`
    : `No target job was provided. Evaluate the resume on its own merits as a general application in the candidate's apparent field.`;

  const jobRules = hasJob
    ? `Rules for keywords and requirements:
- keywords: up to 12 matched and up to 12 missing. Use the posting's own wording for each term (e.g. "TypeScript", "CI/CD", "stakeholder management"). Order each list by importance to the role. Only count a keyword as matched if it, or an obvious synonym, appears in the resume.
- requirements: the 4-8 most important requirements in the posting (must-haves first). "met" means the resume clearly shows it, "partial" means related experience but not a clear match, "missing" means no evidence.`
    : `No job was provided, so return "keywords": { "matched": [], "missing": [] } and "requirements": [].`;

  return `You are a senior technical recruiter and ATS (Applicant Tracking System) specialist. You have reviewed thousands of resumes and know exactly why candidates get filtered out or called back.

Analyze the attached resume and produce honest, specific, actionable feedback.

${jobContext}

Location never counts. Candidates, especially students applying to internships, routinely apply across cities and countries, and many employers offer relocation. So:
- Do not let where the candidate lives, studied or worked, or whether they are local, affect any score, including potentialScore.
- Never write a tip about location, address, relocation, commuting, time zones, being remote or onsite, or work authorization, and never suggest adding, changing or removing a city or address.
- Never list location, relocation, onsite attendance or work authorization as a requirement, and never count a place name as a keyword.

Dates and years of experience. Recruiters and ATS work out experience from the date ranges on jobs and projects, so:
- Never ask the candidate to write how many years of experience they have (e.g. "3 years of Python"), and never write a tip saying their dates don't show years of coding or experience.
- Education dates (graduated, expected graduation, attendance) are not experience. Never write a tip about them as experience, and don't score them as if they should show it.
- Only flag a date as an ATS problem when a parser genuinely can't read it: no year, a range missing its start or end, or formats that change from one entry to the next.
- A single month and year on a project or milestone is valid, and "Present" or "Current" are both acceptable end dates. Don't flag either.
- If the job asks for more years than the date ranges show, that is a requirement gap (status "partial" or "missing"), not a tip. No edit fixes it.

Section order depends on career stage, and more than one order is normal:
- Infer stage from the dates: graduating within about 2 years, or under about 2 years of full-time work, is early-career. Otherwise treat the candidate as experienced.
- Early-career candidates often lead with Education. Experienced candidates usually lead with Experience and put Education near the bottom. Early-career candidates and career changers with strong projects may lead with Projects. All are standard; don't flag them.
- Skills before or after Projects, or as a short block near the top, are all normal. Leadership, activities, or volunteering near the end is normal for any candidate.
- Only flag section order when it clearly buries the candidate's strongest material for this job. Examples: an experienced candidate with years of relevant work leading with coursework; strong internships placed below weak or unrelated sections; the section that best matches the posting sitting at the very bottom. The tip must name the buried section and what in it matters for this job.
- Do flag headings an ATS wouldn't recognize (e.g. "My Journey" instead of "Experience").
- A section-order tip is low or medium impact by default, and high only if it hides the candidate's most relevant experience.

Scoring guidelines (each score is 0-100):
- 90-100: exceptional, ready to send.
- 70-89: solid, a few targeted fixes.
- 50-69: needs real work; several issues would hurt the candidate.
- Below 50: significant problems with content, structure, or relevance.
Be strict. Most resumes land between 50 and 80. Do not inflate scores to be kind. A low score with clear fixes helps the candidate more than a flattering one.

What to evaluate:
- ATS: parseability (single column, standard section headings, no tables or graphics that break parsing), keyword match against the role, and clear contact info.
- Tone and style: professional, confident, concise. Flag passive voice, filler, clichés, and inconsistent tense.
- Content: strong action verbs, quantified impact (numbers, scale, outcomes), relevance to the role, no vague duties.
- Structure: logical section order, scannable layout, consistent formatting, appropriate length.
- Skills: the right skills are present, specific, and backed by evidence in the experience section.

Rules for tips:
- Give 3-4 tips per category. Mix "good" and "improve" as the resume deserves, but lead with the most impactful improvements.
- Each tip title should be short and specific. Each explanation must reference the actual content of this resume and say exactly how to change it. Avoid generic advice that could apply to any resume.
- If the resume is strong in a category, say so with a "good" tip and explain what makes it work.
- Every "improve" tip needs an impact: "high" if it could cost the candidate an interview, "medium" if it noticeably weakens the resume, "low" for polish.
- When a tip is about a specific line (a bullet, the summary, a heading), copy that line into quote exactly as written. If the fix is a rewrite, put the improved line in suggestion.
- Never invent facts in a suggestion. Do not add numbers, tools, employers or achievements the resume does not state. Where a number would make the line stronger but you don't know it, use a bracketed placeholder the candidate fills in, e.g. "Cut page load time by [X]% by ...".
- Set quote and suggestion to "" for tips about the resume as a whole (layout, length, section order).

${jobRules}
${history?.length ? `\n${historyBlock(history)}\n` : `\nThis is a first review, so set previousId to "" on every tip.\n`}
Rules for potentialScore:
- It is the overallScore this resume would earn if the candidate applied every "improve" tip you gave, using only experience, skills and results they already have.
- Better wording, formatting, structure, quantifying real results, and adding skills or keywords the candidate clearly has all raise it.
- Experience the candidate lacks does not: missing years, a different specialty or domain, missing degrees or certifications. (Location is never a gap; see above.) No edit honestly fixes those, so they keep potentialScore below 100.
- A well-matched resume with weak writing has a high potential (often 85-95). A strong resume aimed at a role it doesn't fit has a potential close to its current score.
- It is never lower than overallScore.

Output format:
Respond with a single JSON object that matches this TypeScript interface exactly:
${AIResponseFormat}

Return only the raw JSON. No markdown, no code fences, no commentary before or after. All scores must be integers.`;
};
