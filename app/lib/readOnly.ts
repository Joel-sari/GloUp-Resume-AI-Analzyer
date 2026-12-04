import { createContext, useContext } from "react";

/**
 * Set on an older version of a resume (a newer version for the same job
 * exists). Its fixes can be looked at but not changed: the newer version
 * copied the decisions when it was uploaded, so changes here would never
 * reach it. Holds where the latest version lives, for "fix it there" links.
 */
export interface ReadOnlyVersion {
  latestVersion: number;
  latestHref: string;
}

export const ReadOnlyContext = createContext<ReadOnlyVersion | null>(null);

/** Non-null when the fixes on this page are view-only. */
export const useReadOnly = () => useContext(ReadOnlyContext);
