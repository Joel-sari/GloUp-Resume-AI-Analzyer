// Versions of one resume for one job, grouped into one dashboard card.
// A revised upload points at the version before it (revision.parentId) and
// at the first version (revision.rootId), so a group survives deleting a
// version in the middle. Older records only have parentId, so we also walk
// those links back. Pure, so it can move to a server unchanged.

import { isSameJob } from "./revision";

export interface VersionGroup {
  /** the first version's id (even if that version was deleted); names the group */
  id: string;
  /** oldest first */
  versions: Resume[];
  /** the one the card shows: the newest finished analysis (or the newest at all, if none finished) */
  latest: Resume;
}

const versionOf = (r: Resume) => r.revision?.version ?? 1;

export function groupVersions(resumes: Resume[]): VersionGroup[] {
  const byId = new Map(resumes.map((r) => [r.id, r]));

  // walk parent links back as far as they go, then use the recorded first version
  const rootOf = (r: Resume) => {
    let current = r;
    const seen = new Set([r.id]);
    while (current.revision?.parentId) {
      const parent = byId.get(current.revision.parentId);
      if (!parent || seen.has(parent.id)) break; // deleted, or a loop in hand-edited data
      seen.add(parent.id);
      current = parent;
    }
    return current.revision?.rootId ?? current.id;
  };

  const groups = new Map<string, Resume[]>();
  for (const r of resumes) {
    const root = rootOf(r);
    groups.set(root, [...(groups.get(root) ?? []), r]);
  }

  return [...groups.entries()].map(([id, list]) => {
    const versions = [...list].sort((a, b) => versionOf(a) - versionOf(b) || (a.createdAt ?? 0) - (b.createdAt ?? 0));
    const finished = versions.filter((r) => r.feedback);
    return { id, versions, latest: (finished.length ? finished : versions).at(-1)! };
  });
}

/**
 * An earlier analysis for this same job, to offer saving the new upload as its
 * next version instead of a second card. The most recently used one wins if
 * there are several; only finished analyses count (a version needs a score to
 * compare with).
 */
export function findSameJob(
  resumes: Resume[],
  job: { companyName: string; jobTitle: string; jobDescription: string },
): VersionGroup | null {
  const lastUsed = (g: VersionGroup) => Math.max(...g.versions.map((v) => v.createdAt ?? 0));
  const matches = groupVersions(resumes).filter((g) => g.latest.feedback && isSameJob(g.latest, job));
  return matches.sort((a, b) => lastUsed(b) - lastUsed(a))[0] ?? null;
}
