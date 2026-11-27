import { Navigate, Outlet, useLocation } from "react-router-dom";
import { PageLoader } from "@/components/ui/feedback";
import { homeFor, useAuth } from "@/hooks/useAuth";
import { useOrg } from "@/hooks/useOrg";
import type { Role } from "@/lib/types";

export function RequireAuth() {
  const { me, loading } = useAuth();
  const location = useLocation();

  if (loading) return <PageLoader label="Checking your session" />;
  if (!me) return <Navigate to="/login" state={{ from: location.pathname }} replace />;
  if (me.organizations.length === 0 && location.pathname !== "/no-org") {
    return <Navigate to="/no-org" replace />;
  }
  return <Outlet />;
}

export function RequireRole({ roles }: { roles: Role[] }) {
  const { role } = useOrg();
  if (!role) return <Navigate to="/no-org" replace />;
  if (!roles.includes(role)) return <Navigate to={homeFor(role)} replace />;
  return <Outlet />;
}
