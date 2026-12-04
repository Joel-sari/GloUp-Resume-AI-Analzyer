import { describe, expect, it } from "vitest";
import { findSameJob, groupVersions } from "./versions";
import { resume } from "./testFixtures";

describe("groupVersions", () => {
  const v1 = resume("v1");
  const v2 = resume("v2", { version: 2, parent: "v1", root: "v1" });
  const v3 = resume("v3", { version: 3, parent: "v2", root: "v1" });
  const other = resume("other", { job: { companyName: "Stripe" } });

  it("puts every version of one resume+job on one card, oldest first", () => {
    const groups = groupVersions([v3, other, v1, v2]);
    expect(groups).toHaveLength(2);
    const airbnb = groups.find((g) => g.id === "v1")!;
    expect(airbnb.versions.map((v) => v.id)).toEqual(["v1", "v2", "v3"]);
    expect(airbnb.latest.id).toBe("v3");
  });

  it("keeps the group together when a middle version is deleted", () => {
    const groups = groupVersions([v1, v3]);
    expect(groups).toHaveLength(1);
    expect(groups[0].versions.map((v) => v.id)).toEqual(["v1", "v3"]);
  });

  it("keeps the group together when the first version is deleted", () => {
    const groups = groupVersions([v2, v3]);
    expect(groups).toHaveLength(1);
    expect(groups[0].id).toBe("v1");
  });

  it("shows the newest finished analysis, not one that never finished", () => {
    const v4 = resume("v4", { version: 4, parent: "v3", root: "v1", finished: false });
    expect(groupVersions([v1, v2, v3, v4])[0].latest.id).toBe("v3");
  });

  it("older records without rootId are grouped by walking parent links", () => {
    const old2 = { ...v2, revision: { ...v2.revision!, rootId: undefined } };
    const groups = groupVersions([v1, old2]);
    expect(groups).toHaveLength(1);
  });
});

describe("findSameJob", () => {
  const job = {
    companyName: "airbnb",
    jobTitle: "software engineering intern",
    jobDescription: "Build product features with React and TypeScript for millions of guests and hosts!",
  };

  it("finds an earlier analysis of the same job, ignoring case and punctuation", () => {
    expect(findSameJob([resume("a")], job)?.id).toBe("a");
  });

  it("continues from the newest version of that job", () => {
    const found = findSameJob([resume("a"), resume("b", { version: 2, parent: "a", root: "a" })], job);
    expect(found?.latest.id).toBe("b");
  });

  it("ignores other jobs and analyses that never finished", () => {
    expect(findSameJob([resume("a", { job: { jobTitle: "Data Science Intern" } })], job)).toBeNull();
    expect(findSameJob([resume("a", { finished: false })], job)).toBeNull();
  });
});
