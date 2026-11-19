import { createContext, useCallback, useContext, useMemo, useState } from "react";
import { useAuth } from "./useAuth";
import type { OrgSummary, Role } from "@/lib/types";

const STORAGE_KEY = "smartflow.org";

interface OrgContextValue {
  org: OrgSummary | null;
  organizations: OrgSummary[];
  role: Role | undefined;
  chooseOrg: (slug: string) => void;
}

const ActiveOrgContext = createContext<OrgContextValue | null>(null);

export function ActiveOrgProvider({ children }: { children: React.ReactNode }) {
  const { me } = useAuth();
  const [slug, setSlug] = useState<string | null>(() => {
    try {
      return window.localStorage.getItem(STORAGE_KEY);
    } catch {
      return null;
    }
  });

  const organizations = me?.organizations ?? [];
  const org = organizations.find((item) => item.slug === slug) ?? organizations[0] ?? null;

  const chooseOrg = useCallback((next: string) => {
    setSlug(next);
    try {
      window.localStorage.setItem(STORAGE_KEY, next);
    } catch {
      /* storage unavailable */
    }
  }, []);

  const value = useMemo<OrgContextValue>(
    () => ({ org, organizations, role: org?.role, chooseOrg }),
    [org, organizations, chooseOrg],
  );

  return <ActiveOrgContext.Provider value={value}>{children}</ActiveOrgContext.Provider>;
}

export function useOrg() {
  const context = useContext(ActiveOrgContext);
  if (!context) throw new Error("useOrg must be used inside ActiveOrgProvider");
  return context;
}
