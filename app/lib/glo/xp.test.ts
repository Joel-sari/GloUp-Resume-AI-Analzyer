import { describe, expect, it } from "vitest";
import { computeXp, weekOf, XP } from "./xp";
import { migrateTrack1, tierFor, TIERS, tierOf } from "./rewards";
import { feedbackWith, fix, prior, resume } from "../testFixtures";
import { fixKey } from "../progress";

const WEEK = 7 * 24 * 60 * 60 * 1000;

describe("computeXp", () => {
  const tip = fix("Quantify the deploy work", { impact: "high" });
  const v1 = { ...resume("v1"), feedback: feedbackWith([tip]) };

  it("an untouched analysis earns only its upload week", () => {
    const xp = computeXp({ resumes: [v1], progress: {}, now: v1.createdAt! });
    expect(xp).toMatchObject({ fixes: 0, gains: 0, landed: 0, rechecks: 0, streak: XP.week, streakWeeks: 1 });
  });

  it("resolving a fix earns its points; undoing takes them back (no farming)", () => {
    const key = fixKey("content", tip);
    const resolved = computeXp({ resumes: [v1], progress: { v1: { statuses: { [key]: "resolved" }, disputes: {} } } });
    expect(resolved.fixes).toBeGreaterThan(0);
    const undone = computeXp({ resumes: [v1], progress: { v1: { statuses: {}, disputes: {} } } });
    expect(undone.fixes).toBe(0);
  });

  it("a recheck you won counts once, not again when it carries into the next version", () => {
    const key = fixKey("content", tip);
    const won = { reason: "r", userIsRight: true, reply: "", at: 1 };
    const xp = computeXp({
      resumes: [v1, { ...resume("v2", { version: 2, parent: "v1", root: "v1" }), feedback: feedbackWith([tip]) }],
      progress: { v1: { statuses: {}, disputes: { [key]: won } }, v2: { statuses: {}, disputes: { [key]: { ...won, fromVersion: 1 } } } },
    });
    expect(xp.rechecks).toBe(XP.recheckWon);
  });

  it("a new version earns for real score gains and landed fixes, not for the upload itself", () => {
    const up = { ...resume("v2", { version: 2, parent: "v1", root: "v1" }), feedback: feedbackWith([], { overallScore: 76 }) };
    up.revision!.previous.score = 70;
    up.revision!.history = [prior("p1", "resolved"), prior("p2", "open")];
    const xp = computeXp({ resumes: [up], progress: {} });
    expect(xp.gains).toBe(6 * XP.pointGained);
    expect(xp.landed).toBe(2 * XP.fixLanded);

    const same = { ...up, feedback: feedbackWith([], { overallScore: 71 }) }; // +1 is AI wobble
    expect(computeXp({ resumes: [same], progress: {} }).gains).toBe(0);
  });

  it("weeks in a row grow the weekly bonus, up to a cap", () => {
    const start = Date.UTC(2026, 10, 2); // a Monday
    const weeks = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9].map((i) => weekOf(start + i * WEEK));
    const xp = computeXp({ resumes: [], progress: {}, activeWeeks: weeks, now: start + 9 * WEEK });
    // 100, 125, ... capped at 300
    expect(xp.streak).toBe(100 + 125 + 150 + 175 + 200 + 225 + 250 + 275 + 300 + 300);
    expect(xp.streakWeeks).toBe(10);
  });

  it("the streak shows 0 once a week is skipped", () => {
    const start = Date.UTC(2026, 10, 2);
    const xp = computeXp({ resumes: [], progress: {}, activeWeeks: [weekOf(start)], now: start + 3 * WEEK });
    expect(xp.streakWeeks).toBe(0);
    expect(xp.streak).toBe(XP.week); // earned XP is kept
  });
});

describe("the reward track", () => {
  it("is in order, starts free and puts forms on the milestone tiers", () => {
    expect(TIERS.map((t) => t.tier)).toEqual(Array.from({ length: 20 }, (_, i) => i + 1));
    expect(TIERS[0].xp).toBe(0);
    TIERS.slice(1).forEach((t, i) => expect(t.xp).toBeGreaterThan(TIERS[i].xp));
    expect([tierOf("form", "spark"), tierOf("form", "glo"), tierOf("form", "nova"), tierOf("form", "constellation")]).toEqual([1, 6, 13, 20]);
  });

  it("tierFor reports the tier and progress to the next", () => {
    expect(tierFor(0)).toMatchObject({ tier: 1, toNext: 100 });
    expect(tierFor(160)).toMatchObject({ tier: 2, progress: 0.5, toNext: 60 });
    expect(tierFor(99999)).toMatchObject({ tier: 20, next: null, progress: 1 });
  });
});

describe("moving saved claims from the 15-tier track", () => {
  it("keeps every reward someone had claimed", () => {
    // old tiers 1-5: Spark+Sunset, Mint+Bow tie, Ice+Wave, Glasses, Star
    const { claimed } = migrateTrack1([1, 2, 3, 4, 5], 5);
    const owned = TIERS.filter((t) => claimed.includes(t.tier)).flatMap((t) => t.rewards.map((r) => r.id));
    for (const id of ["spark", "sunset", "mint", "bowtie", "ice", "wave", "glasses", "glo"]) expect(owned).toContain(id);
    expect(claimed).toEqual([1, 2, 3, 4, 5, 6, 8]);
  });

  it("a reward sharing a new tier with one you had comes along", () => {
    // old tier 9 was Halo + Shades; Shades now shares tier 14 with Hype
    const { claimed } = migrateTrack1([1, 9], 9);
    expect(claimed).toEqual([1, 12, 14]);
  });

  it("moves 'last seen' to where that much XP lands now, and leaves new records alone", () => {
    expect(migrateTrack1([1], 10).seenTier).toBe(tierFor(2400).tier);
    expect(migrateTrack1([1], 1)).toEqual({ claimed: [1], seenTier: 1 });
  });
});
