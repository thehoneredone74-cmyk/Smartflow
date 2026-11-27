import { useState } from "react";
import { Navigate, useNavigate } from "react-router-dom";
import { useQueryClient } from "@tanstack/react-query";
import { Building2, LoaderCircle, LogOut, Mail } from "lucide-react";
import { Logo } from "@/components/Logo";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/hooks/useAuth";

export default function NoOrganization() {
  const { me, loading, logout } = useAuth();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [signingOut, setSigningOut] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (loading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-surface">
        <LoaderCircle className="h-5 w-5 animate-spin text-brand-500" />
      </div>
    );
  }

  if (!me) return <Navigate to="/login" replace />;

  const signOut = async () => {
    setSigningOut(true);
    setError(null);
    try {
      await logout();
      navigate("/login", { replace: true });
    } catch {
      queryClient.setQueryData(["me"], null);
      queryClient.clear();
      setError("We couldn't reach the server to sign you out. Please try again.");
    } finally {
      setSigningOut(false);
    }
  };

  return (
    <div className="flex min-h-screen flex-col items-center justify-center bg-surface px-6 py-12">
      <div className="w-full max-w-[440px] animate-fade-up">
        <div className="flex justify-center">
          <Logo />
        </div>

        <div className="mt-8 rounded-2xl border border-line bg-white p-8 shadow-xs">
          <div className="flex justify-center">
            <span className="flex h-12 w-12 items-center justify-center rounded-2xl bg-brand-50 text-brand-600">
              <Building2 className="h-6 w-6" />
            </span>
          </div>

          <h1 className="mt-5 text-center text-[22px] font-semibold tracking-[-0.02em] text-ink-900">
            No active workspace
          </h1>
          <p className="mt-2 text-center text-[13px] leading-relaxed text-muted">
            Your account is signed in, but it doesn't have access to any active organization right now.
          </p>

          <div className="mt-6 rounded-xl border border-line bg-surface/70 px-4 py-3">
            <p className="text-[12px] leading-relaxed text-slate-600">
              Please contact your organization administrator to restore your access. If you believe this is a
              mistake, sign out and sign in again, or reach out to the team that manages your workspace.
            </p>
            {me.user.email ? (
              <p className="mt-2 flex items-center justify-center gap-1.5 text-[12px] text-muted">
                <Mail className="h-3.5 w-3.5 text-slate-400" />
                Signed in as {me.user.email}
              </p>
            ) : null}
          </div>

          {error ? (
            <p className="mt-4 rounded-xl border border-rose-100 bg-rose-50 px-3.5 py-2.5 text-[12px] font-medium text-rose-700">
              {error}
            </p>
          ) : null}

          <Button
            variant="secondary"
            size="lg"
            className="mt-6 w-full text-rose-600 ring-rose-100 hover:bg-rose-50"
            onClick={signOut}
            disabled={signingOut}
          >
            {signingOut ? <LoaderCircle className="h-4 w-4 animate-spin" /> : <LogOut className="h-4 w-4" />}
            Sign out
          </Button>
        </div>

        <p className="mt-6 text-center text-[12px] text-muted">
          Need a new workspace? Ask your administrator, or sign out to create one.
        </p>
      </div>
    </div>
  );
}