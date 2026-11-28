interface Job {
  title: string;
  description: string;
  location: string;
  requiredSkills: string[];
}

type TipType = "good" | "improve";
type TipImpact = "high" | "medium" | "low";

interface FeedbackTip {
  type: TipType;
  tip: string; // short title
  explanation?: string; // older ATS tips have no explanation
  impact?: TipImpact; // "improve" tips only (schema v2+)
  quote?: string; // exact line from the resume the tip is about (v2+)
  suggestion?: string; // rewritten version of `quote`; [brackets] = user fills in (v2+)
  previousId?: string; // revised versions: the PriorTip this one is about (v4+)
}

interface FeedbackCategory {
  score: number;
  tips: FeedbackTip[];
}

interface JobRequirement {
  requirement: string;
  status: "met" | "partial" | "missing";
  evidence: string;
}

interface Feedback {
  overallScore: number;
  potentialScore?: number; // best score reachable with honest edits (v3+)
  headline?: string; // one personal sentence about the resume (v2+)
  ATS: FeedbackCategory;
  toneAndStyle: FeedbackCategory;
  content: FeedbackCategory;
  structure: FeedbackCategory;
  skills: FeedbackCategory;
  keywords?: { matched: string[]; missing: string[] }; // empty when no job given (v2+)
  requirements?: JobRequirement[]; // empty when no job given (v2+)
}

// Facts read straight from the PDF text at upload time (no AI involved).
interface ResumeChecks {
  pageCount: number;
  wordCount: number;
  hasEmail: boolean;
  hasPhone: boolean;
  hasLinkedIn: boolean;
  hasWebsite: boolean; // GitHub, portfolio, personal site...
  bulletCount: number;
  quantifiedBullets: number; // bullets containing a number, % or $
}

// A wording fix you marked resolved, checked against the revised PDF's text.
interface WordingCheckItem {
  tip: string;
  quote: string; // the line the fix was about, from the previous version
  how: "applied" | "changed" | "unchanged"; // suggested rewrite found / old line gone / old line still there
}

// What the user did with a tip from an earlier version.
type PriorDecision = "corrected" | "passed" | "resolved" | "open";

// One tip from an earlier version, carried into the next analysis so the AI
// (and the code after it) remember what the user already decided.
interface PriorTip {
  id: string; // "p1", "p2"... what the AI refers to in previousId
  category: "ATS" | "toneAndStyle" | "content" | "structure" | "skills";
  tip: string;
  quote?: string;
  decision: PriorDecision;
  fromVersion: number; // the version the decision was made on
  dispute?: { reason: string; reply: string }; // for "corrected": the recheck that won
}

// Set on an analysis that's a revised version of an earlier one.
interface ResumeRevision {
  parentId: string;
  rootId?: string; // the first version's id, so versions stay grouped even if a middle one is deleted
  version: number; // this one's number: 2, 3, ...
  // the previous version as it stood when this one was uploaded, so the
  // comparison still works if that version is deleted later
  previous: {
    version: number;
    score: number; // its real score (with corrections)
    projected: number;
    categories: { ATS: number; toneAndStyle: number; content: number; structure: number; skills: number };
    sameJob: boolean;
  };
  wording?: {
    items: WordingCheckItem[];
    unchecked: number; // resolved fixes with no quoted line: only the new score can tell
  };
  // earlier tips and what the user did with them; only when the job is the same
  history?: PriorTip[];
}

interface Resume {
  id: string;
  companyName?: string;
  jobTitle?: string;
  jobDescription?: string;
  jobUrl?: string; // set when the posting was imported from a link
  revision?: ResumeRevision; // set when this is a revised version of another analysis
  imagePath: string;
  resumePath: string;
  feedback: Feedback | null; // null if the analysis never finished
  checks?: ResumeChecks;
  resumeText?: string; // the PDF's text, for cheap follow-up AI calls (rechecks)
  createdAt?: number; // ms since epoch
  schemaVersion?: number; // missing = v1 (before keywords/rewrites)
}
