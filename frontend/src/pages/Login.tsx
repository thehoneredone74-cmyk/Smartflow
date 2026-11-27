import { useState } from "react";
import { Link, Navigate, useLocation, useNavigate } from "react-router-dom";
import { ArrowRight, Check, Eye, EyeOff, LoaderCircle, ShieldCheck } from "lucide-react";
import { toast } from "sonner";
import { Logo } from "@/components/Logo";
import { Button } from "@/components/ui/button";
import { Input, Label } from "@/components/ui/input";
import { homeFor, useAuth } from "@/hooks/useAuth";
import { ApiError } from "@/lib/api";

export default function Login() {
  const { me, loading: sessionLoading, login } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (sessionLoading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-surface">
        <LoaderCircle className="h-5 w-5 animate-spin text-brand-500" />
      </div>
    );
  }

  if (me) {
    return <Navigate to={me.organizations.length === 0 ? "/no-org" : homeFor(me.organizations[0]?.role)} replace />;
  }

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      const account = await login(email.trim(), password);
      const from = (location.state as { from?: string } | null)?.from;
      const role = account.organizations[0]?.role;
      toast.success(`Welcome back, ${account.user.full_name.split(" ")[0]}`);
      const target =
        account.organizations.length === 0
          ? "/no-org"
          : from && from !== "/login"
            ? from
            : homeFor(role);
      navigate(target, { replace: true });
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Unable to sign in. Please try again.");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="grid min-h-screen bg-white lg:grid-cols-[1.02fr_1fr]">
      <aside className="relative hidden overflow-hidden bg-ink-950 p-10 text-white lg:flex lg:flex-col">
        <div className="pointer-events-none absolute inset-0 grid-lines opacity-50" />
        <div className="pointer-events-none absolute -left-32 top-1/3 h-80 w-80 rounded-full bg-brand-500/20 blur-3xl" />
        <div className="pointer-events-none absolute -right-24 bottom-10 h-64 w-64 rounded-full bg-coral-500/10 blur-3xl" />
        <Link to="/" className="relative">
          <Logo tone="dark" />
        </Link>

        <div className="relative my-auto max-w-md py-16">
          <p className="font-display text-[44px] italic leading-[1.05] tracking-tight">
            The quietest room is the one that knows exactly <span className="text-coral-300">what happens next.</span>
          </p>
          <p className="mt-5 text-[13.5px] leading-relaxed text-white/45">
            SmartFlow keeps positions, calls and service history in one transactional engine — so your team stops
            managing lines and starts serving people.
          </p>
          <div className="mt-8 space-y-3">
            {["Live queue state across every screen", "Role-aware staff and admin access", "Every action audited, end to end"].map((line) => (
              <div key={line} className="flex items-center gap-2.5 text-[12.5px] text-white/60">
                <span className="flex h-5 w-5 items-center justify-center rounded-full bg-emerald-400/10 text-emerald-300">
                  <Check className="h-3 w-3" />
                </span>
                {line}
              </div>
            ))}
          </div>
        </div>

        <div className="relative flex items-center gap-2 text-[12px] text-white/30">
          <ShieldCheck className="h-3.5 w-3.5" />
          Session cookies are HttpOnly · SameSite protected
        </div>
      </aside>

      <main className="flex flex-col px-6 py-8 sm:px-12 lg:px-16">
        <div className="flex items-center justify-between lg:justify-end">
          <Link to="/" className="lg:hidden">
            <Logo />
          </Link>
          <p className="text-[12px] text-muted">
            New here?{" "}
            <Link to="/register" className="font-semibold text-brand-600 hover:text-brand-700">
              Create a workspace
            </Link>
          </p>
        </div>

        <div className="mx-auto flex w-full max-w-[400px] flex-1 flex-col justify-center py-12">
          <div className="animate-fade-up">
            <p className="text-[12px] font-semibold uppercase tracking-[0.16em] text-coral-600">Welcome back</p>
            <h1 className="mt-2 text-[30px] font-semibold tracking-[-0.03em] text-ink-900">Sign in to SmartFlow</h1>
            <p className="mt-2 text-[13px] leading-relaxed text-muted">
              Pick up your queue where it left off. Staff and admins use the same door.
            </p>

            <form onSubmit={handleSubmit} className="mt-8 space-y-4">
              <div>
                <Label htmlFor="email">Work email</Label>
                <Input
                  id="email"
                  type="email"
                  autoComplete="email"
                  required
                  autoFocus
                  placeholder="you@organization.com"
                  value={email}
                  onChange={(event) => setEmail(event.target.value)}
                />
              </div>

              <div>
                <Label htmlFor="password">Password</Label>
                <div className="relative">
                  <Input
                    id="password"
                    type={showPassword ? "text" : "password"}
                    autoComplete="current-password"
                    required
                    placeholder="••••••••"
                    value={password}
                    onChange={(event) => setPassword(event.target.value)}
                    className="pr-11"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((value) => !value)}
                    className="absolute inset-y-0 right-0 flex w-11 items-center justify-center text-slate-400 transition hover:text-slate-600"
                    aria-label={showPassword ? "Hide password" : "Show password"}
                  >
                    {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  </button>
                </div>
              </div>

              {error ? (
                <p className="rounded-xl border border-rose-100 bg-rose-50 px-3.5 py-2.5 text-[12px] font-medium text-rose-700">
                  {error}
                </p>
              ) : null}

              <Button type="submit" size="lg" className="w-full" disabled={submitting}>
                {submitting ? <LoaderCircle className="h-4 w-4 animate-spin" /> : null}
                Sign in
                {!submitting ? <ArrowRight className="h-4 w-4" /> : null}
              </Button>
            </form>

            <div className="mt-8 rounded-xl border border-line bg-surface/70 px-4 py-3">
              <p className="text-[12px] font-semibold text-slate-600">Looking for the customer portal?</p>
              <p className="mt-0.5 text-[12px] leading-relaxed text-muted">
                Customers join through your organization's public link or QR code — no account required. Ask your
                admin for the branch link.
              </p>
            </div>

            <p className="mt-8 text-center text-[12px] text-muted">
              Protected by short-lived sessions and refresh tokens.
            </p>
          </div>
        </div>
      </main>
    </div>
  );
}
