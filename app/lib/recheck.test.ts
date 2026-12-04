import { describe, expect, it } from "vitest";
import { decideRecheck, type RecheckAnswers } from "./recheck";
import { canRedoRecheck, RECHECK_RULES } from "./progress";

const answers = (over: Partial<RecheckAnswers> = {}): RecheckAnswers => ({
  tipKind: "judgment",
  ruleBroken: false,
  appliesHere: true,
  resumeShows: "unclear",
  argumentValid: false,
  concreteHarm: "",
  replyIfUserRight: "You're right.",
  replyIfFeedbackStands: "It stands.",
  ...over,
});

const HARM = "Recruiters for this backend role scan for Go first, and it only appears in your skills list.";

describe("decideRecheck", () => {
  it("a broken rule (location, years, fine dates, standard order) is always your win", () => {
    expect(decideRecheck(answers({ ruleBroken: true, concreteHarm: HARM }))).toEqual({ userIsRight: true, basis: "rule" });
  });

  it("feedback that doesn't apply to this job is your win", () => {
    expect(decideRecheck(answers({ tipKind: "fact", resumeShows: "feedback", appliesHere: false }))).toEqual({ userIsRight: true, basis: "job" });
  });

  it("a fact: whatever the resume shows wins, whatever the arguments", () => {
    expect(decideRecheck(answers({ tipKind: "fact", resumeShows: "user", concreteHarm: HARM }))).toEqual({ userIsRight: true, basis: "fact" });
    expect(decideRecheck(answers({ tipKind: "fact", resumeShows: "feedback", argumentValid: true }))).toEqual({ userIsRight: false, basis: "fact" });
  });

  it("a fact the resume can't settle is weighed like a judgment call", () => {
    expect(decideRecheck(answers({ tipKind: "fact", resumeShows: "unclear", argumentValid: true }))).toEqual({ userIsRight: true, basis: "judgment" });
  });

  it("a judgment call: a valid argument wins unless the AI names a specific harm", () => {
    // the SHPE case: "reasonable" argument, no real harm → you win (the old rules said no)
    expect(decideRecheck(answers({ argumentValid: true }))).toEqual({ userIsRight: true, basis: "judgment" });
    expect(decideRecheck(answers({ argumentValid: true, concreteHarm: HARM }))).toEqual({ userIsRight: false, basis: "judgment" });
    expect(decideRecheck(answers({ argumentValid: false }))).toEqual({ userIsRight: false, basis: "judgment" });
  });

  it("a filler 'harm' doesn't count", () => {
    expect(decideRecheck(answers({ argumentValid: true, concreteHarm: "Could be stronger." }))).toEqual({ userIsRight: true, basis: "judgment" });
  });
});

describe("one redo for old-rules losses", () => {
  const dispute = (over = {}) => ({ reason: "It's standard for a student.", userIsRight: false, reply: "No.", at: 1, ...over });

  it("an old loss (no rules recorded) can be rechecked once more", () => {
    expect(canRedoRecheck(dispute())).toBe(true);
  });

  it("a new-rules verdict, or any win, can't", () => {
    expect(canRedoRecheck(dispute({ rules: RECHECK_RULES }))).toBe(false);
    expect(canRedoRecheck(dispute({ userIsRight: true }))).toBe(false);
    expect(canRedoRecheck(undefined)).toBe(false);
  });
});
