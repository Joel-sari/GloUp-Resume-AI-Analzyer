import { describe, expect, it } from "vitest";
import { bucketOf, deckRank, isSameJob, originOf, summarizeRevision } from "./revision";
import { feedbackWith, fix, prior } from "./testFixtures";

describe("summarizeRevision", () => {
  it("is null without memory (job changed, or an older record)", () => {
    expect(summarizeRevision(feedbackWith([fix("A")]), undefined)).toBeNull();
    expect(summarizeRevision(feedbackWith([fix("A")]), [])).toBeNull();
  });

  it("counts landed, still there, new and carried over", () => {
    const history = [
      prior("p1", "resolved"), // not raised again → landed
      prior("p2", "resolved"), // raised again → still there
      prior("p3", "open"), // raised again, never handled → still there
      prior("p4", "open"), // not raised again → landed (fixed without marking it)
      prior("p5", "passed"), // raised again → carried over
      prior("p6", "corrected"), // held back by memory → not "landed"
      prior("p7", "passed"), // held back by memory → not "landed"
    ];
    const feedback = feedbackWith([
      fix("Still there", { previousId: "p2" }),
      fix("Not done yet", { previousId: "p3" }),
      fix("Passed again", { previousId: "p5" }),
      fix("Brand new 1"),
      fix("Brand new 2"),
    ]);
    expect(summarizeRevision(feedback, history)).toEqual({ landed: 2, stillThere: 2, fresh: 2, carried: 1 });
  });

  it("ignores strengths", () => {
    const feedback = feedbackWith([{ type: "good", tip: "Clear headings" }]);
    expect(summarizeRevision(feedback, [prior("p1", "resolved")])).toEqual({ landed: 1, stillThere: 0, fresh: 0, carried: 0 });
  });
});

describe("deck order on a revision", () => {
  const history = [prior("p1", "resolved"), prior("p2", "open"), prior("p3", "passed"), prior("p4", "corrected")];
  const rank = (previousId?: string) => deckRank(originOf(fix("x", { previousId }), history));

  it("still there → not done yet → new → settled carry-overs", () => {
    expect(rank("p1")).toBeLessThan(rank("p2"));
    expect(rank("p2")).toBeLessThan(rank(undefined));
    expect(rank(undefined)).toBeLessThan(rank("p3"));
    expect(rank("p3")).toBe(rank("p4"));
  });

  it("the results card's buttons find the right cards", () => {
    const bucket = (previousId?: string) => bucketOf(originOf(fix("x", { previousId }), history));
    expect(bucket("p1")).toBe("stillThere");
    expect(bucket("p2")).toBe("stillThere");
    expect(bucket(undefined)).toBe("fresh");
    expect(bucket("p3")).toBeNull();
  });
});

describe("isSameJob", () => {
  // a realistic posting length: real ones run hundreds of words
  const posting =
    "Build features with React and TypeScript. Ship weekly to millions of users around the world. " +
    "Work with designers, product managers and engineers on the guest and host experience. " +
    "Write tests, review code, and improve performance and accessibility. " +
    "Requirements: pursuing a BS or MS in computer science, experience with JavaScript, " +
    "strong communication skills, and curiosity about how people travel.";
  const job = { companyName: "Airbnb", jobTitle: "SWE Intern (BS/MS)", jobDescription: posting };

  it("ignores case, punctuation and spacing", () => {
    expect(isSameJob(job, { companyName: "airbnb", jobTitle: "swe intern bs/ms", jobDescription: job.jobDescription.toUpperCase() + "  " })).toBe(true);
  });

  it("tolerates a small edit to the posting", () => {
    expect(isSameJob(job, { ...job, jobDescription: job.jobDescription.replace("weekly", "often") })).toBe(true);
  });

  it("a different title or posting is a different job", () => {
    expect(isSameJob(job, { ...job, jobTitle: "Data Intern" })).toBe(false);
    expect(isSameJob(job, { ...job, jobDescription: "Run payments infrastructure in Go and Rust at scale." })).toBe(false);
    expect(isSameJob(job, { ...job, jobDescription: "" })).toBe(false);
  });
});
