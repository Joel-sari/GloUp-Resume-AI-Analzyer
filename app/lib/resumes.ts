// Reading every saved analysis from Puter's key-value store. Used by the
// dashboard, the upload page (same-job check) and the review page (version
// history), so they all parse records the same way.

import { usePuterStore } from "./puter";

/** Every saved analysis, newest first. Corrupted records are skipped. */
export async function listResumes(): Promise<Resume[]> {
  const items = ((await usePuterStore.getState().kv.list("resume:*", true)) ?? []) as KVItem[];
  const resumes = items.flatMap((item) => {
    // only resume records (other keys, like the user's profile, live in the same store)
    if (!item.key?.startsWith("resume:")) return [];
    try {
      return [JSON.parse(item.value) as Resume];
    } catch {
      return []; // skip a corrupted record rather than breaking the page
    }
  });
  // newest first; records from before createdAt existed go last
  return resumes.sort((a, b) => (b.createdAt ?? 0) - (a.createdAt ?? 0));
}
