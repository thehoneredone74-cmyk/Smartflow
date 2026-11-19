import {
  createContext,
  useCallback,
  useContext,
  useMemo,
  type ReactNode,
} from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { api, ApiError } from "@/lib/api";
import type { Me, OrgSummary } from "@/lib/types";

interface AuthContextValue {
  me: Me | null;
  org: OrgSummary | null;
  loading: boolean;
  error: ApiError | null;
  login: (email: string, password: string) => Promise<Me>;
  register: (payload: RegisterPayload) => Promise<Me>;
  logout: () => Promise<void>;
  refresh: () => Promise<void>;
}

export interface RegisterPayload {
  org_name: string;
  slug?: string;
  admin_name: string;
  email: string;
  password: string;
  timezone: string;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const queryClient = useQueryClient();
  const query = useQuery<Me>({
    queryKey: ["me"],
    queryFn: () => api.get<Me>("/api/auth/me"),
    retry: false,
    staleTime: 60_000,
  });

  const login = useCallback(
    async (email: string, password: string) => {
      const me = await api.post<Me>("/api/auth/login", { email, password });
      queryClient.setQueryData(["me"], me);
      return me;
    },
    [queryClient],
  );

  const register = useCallback(
    async (payload: RegisterPayload) => {
      const me = await api.post<Me>("/api/auth/register", payload);
      queryClient.setQueryData(["me"], me);
      return me;
    },
    [queryClient],
  );

  const logout = useCallback(async () => {
    await api.post("/api/auth/logout");
    queryClient.setQueryData(["me"], null);
    queryClient.clear();
  }, [queryClient]);

  const refresh = useCallback(async () => {
    await queryClient.invalidateQueries({ queryKey: ["me"] });
  }, [queryClient]);

  const value = useMemo<AuthContextValue>(
    () => ({
      me: query.data ?? null,
      org: query.data?.organizations?.[0] ?? null,
      loading: query.isLoading,
      error: (query.error as ApiError | null) ?? null,
      login,
      register,
      logout,
      refresh,
    }),
    [query.data, query.isLoading, query.error, login, register, logout, refresh],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (!context) throw new Error("useAuth must be used inside AuthProvider");
  return context;
}

export function homeFor(role: string | undefined): string {
  return role === "staff" ? "/staff" : "/admin";
}
