// Small builders for unit tests (only imported by *.test.ts files).

const category = (score = 70, tips: FeedbackTip[] = []): FeedbackCategory => ({ score, tips });

export const fix = (tip: string, extra: Partial<FeedbackTip> = {}): FeedbackTip => ({
  type: "improve",
  tip,
  impact: "medium",
  quote: `Original line about ${tip.toLowerCase()}`,
  ...extra,
});

export const feedbackWith = (contentTips: FeedbackTip[] = [], overrides: Partial<Feedback> = {}): Feedback => ({
  overallScore: 70,
  potentialScore: 85,
  ATS: category(),
  toneAndStyle: category(),
  content: category(70, contentTips),
  structure: category(),
  skills: category(),
  ...overrides,
});

export const prior = (id: string, decision: PriorDecision, extra: Partial<PriorTip> = {}): PriorTip => ({
  id,
  category: "content",
  tip: `Tip ${id}`,
  decision,
  fromVersion: 1,
  ...extra,
});

let clock = 1_800_000_000_000;

/** A saved analysis; `version`/`parent`/`root` make it a revision. */
export const resume = (
  id: string,
  { version, parent, root, finished = true, job = {} }: {
    version?: number;
    parent?: string;
    root?: string;
    finished?: boolean;
    job?: Partial<Pick<Resume, "companyName" | "jobTitle" | "jobDescription">>;
  } = {},
): Resume => ({
  id,
  resumePath: `/r/${id}.pdf`,
  imagePath: `/r/${id}.webp`,
  companyName: "Airbnb",
  jobTitle: "Software Engineering Intern",
  jobDescription: "Build product features with React and TypeScript for millions of guests and hosts.",
  ...job,
  feedback: finished ? feedbackWith() : null,
  createdAt: (clock += 60_000),
  revision: parent
    ? {
        parentId: parent,
        rootId: root,
        version: version ?? 2,
        previous: { version: (version ?? 2) - 1, score: 70, projected: 75, categories: { ATS: 70, toneAndStyle: 70, content: 70, structure: 70, skills: 70 }, sameJob: true },
      }
    : undefined,
});
