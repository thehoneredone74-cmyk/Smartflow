import { useMemo, useState } from "react";
import { Link, Navigate, useNavigate } from "react-router-dom";
import { ArrowRight, Building2, Check, Eye, EyeOff, LoaderCircle, ShieldCheck, Sparkles } from "lucide-react";
import { toast } from "sonner";
import { Logo } from "@/components/Logo";
import { Button } from "@/components/ui/button";
import { Input, Label, Select } from "@/components/ui/input";
import { homeFor, useAuth } from "@/hooks/useAuth";
import { ApiError } from "@/lib/api";
import { TIMEZONES, detectTimezone } from "@/lib/timezones";

function slugify(value: string): string {
  return value
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 58);
}

export default function Register() {
  const { me, loading: sessionLoading, register } = useAuth();
  const navigate = useNavigate();
  const detectedZone = useMemo(() => detectTimezone(), []);
  const timezoneOptions = useMemo(
    () => (TIMEZONES.includes(detectedZone) ? TIMEZONES : [detectedZone, ...TIMEZONES]),
    [detectedZone],
  );

  const [orgName, setOrgName] = useState("");
  const [slug, setSlug] = useState("");
  const [slugTouched, setSlugTouched] = useState(false);
  const [adminName, setAdminName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [timezone, setTimezone] = useState(detectedZone);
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

  if (me) return <Navigate to={me.organizations.length === 0 ? "/no-org" : homeFor(me.organizations[0]?.role)} replace />;

  const effectiveSlug = slugTouched ? slug : slugify(orgName);
  const slugValid = /^[a-z0-9](?:[a-z0-9-]{1,58}[a-z0-9])?$/.test(effectiveSlug);
  const passwordsMatch = password.length === 0 || password === confirm;

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    setError(null);
    if (effectiveSlug && !slugValid) {
      setError("Workspace URL must use lowercase letters, numbers and dashes (3–60 characters).");
      return;
    }
    if (password !== confirm) {
      setError("Passwords do not match.");
      return;
    }
    setSubmitting(true);
    try {
      const account = await register({
        org_name: orgName.trim(),
        slug: effectiveSlug || undefined,
        admin_name: adminName.trim(),
        email: email.trim(),
        password,
        timezone,
      });
      toast.success("Workspace created — welcome to SmartFlow");
      navigate(homeFor(account.organizations[0]?.role), { replace: true });
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Could not create the workspace. Please try again.");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="grid min-h-screen bg-white lg:grid-cols-[0.92fr_1.08fr]">
      <aside className="relative hidden overflow-hidden bg-ink-950 p-10 text-white lg:flex lg:flex-col">
        <div className="pointer-events-none absolute inset-0 grid-lines opacity-50" />
        <div className="pointer-events-none absolute -right-24 top-16 h-72 w-72 rounded-full bg-brand-500/20 blur-3xl" />
        <Link to="/" className="relative">
          <Logo tone="dark" />
        </Link>
        <div className="relative my-auto max-w-md py-16">
          <span className="inline-flex items-center gap-1.5 rounded-full border border-white/10 bg-white/[0.04] px-3 py-1 text-[11.5px] font-semibold text-white/60">
            <Sparkles className="h-3 w-3 text-coral-400" /> Your workspace in minutes
          </span>
          <p className="mt-5 font-display text-[42px] italic leading-[1.06] tracking-tight">
            One branch. One queue. One <span className="text-coral-300">calm rhythm.</span>
          </p>
          <p className="mt-5 text-[13.5px] leading-relaxed text-white/45">
            Start with services, counters and your team. Your public booking link and display screen are ready the
            moment you finish setup.
          </p>
          <div className="mt-8 rounded-2xl border border-white/[0.08] bg-white/[0.03] p-4">
            <div className="flex items-center gap-2 text-[12px] font-semibold text-white/70">
              <Building2 className="h-3.5 w-3.5 text-brand-300" /> What you get
            </div>
            <ul className="mt-3 grid gap-2 text-[12.5px] text-white/45">
              {["Admin console and live dashboard", "Staff desk with queue actions", "Public ticket page and TV display", "Real analytics from day one"].map((item) => (
                <li key={item} className="flex items-center gap-2">
                  <Check className="h-3.5 w-3.5 text-emerald-400/80" /> {item}
                </li>
              ))}
            </ul>
          </div>
        </div>
        <div className="relative flex items-center gap-2 text-[12px] text-white/30">
          <ShieldCheck className="h-3.5 w-3.5" /> Tenant data is isolated at the query layer
        </div>
      </aside>

      <main className="flex flex-col px-6 py-8 sm:px-12 lg:px-14">
        <div className="flex items-center justify-between lg:justify-end">
          <Link to="/" className="lg:hidden">
            <Logo />
          </Link>
          <p className="text-[12px] text-muted">
            Already have a workspace?{" "}
            <Link to="/login" className="font-semibold text-brand-600 hover:text-brand-700">
              Sign in
            </Link>
          </p>
        </div>

        <div className="mx-auto w-full max-w-[460px] flex-1 py-10">
          <div className="animate-fade-up">
            <p className="text-[12px] font-semibold uppercase tracking-[0.16em] text-coral-600">Get started</p>
            <h1 className="mt-2 text-[30px] font-semibold tracking-[-0.03em] text-ink-900">Create your workspace</h1>
            <p className="mt-2 text-[13px] leading-relaxed text-muted">
              You will be the owner. Invite staff and admins after setup.
            </p>

            <form onSubmit={handleSubmit} className="mt-8 space-y-5">
              <div className="space-y-4 rounded-2xl border border-line bg-white p-4 shadow-xs">
                <p className="text-[12px] font-semibold uppercase tracking-[0.1em] text-slate-400">Organization</p>
                <div>
                  <Label htmlFor="orgName">Organization name</Label>
                  <Input
                    id="orgName"
                    required
                    minLength={2}
                    placeholder="Meridian Bank"
                    value={orgName}
                    onChange={(event) => setOrgName(event.target.value)}
                  />
                </div>
                <div className="grid gap-4 sm:grid-cols-2">
                  <div>
                    <Label htmlFor="slug" hint="public link">
                      Workspace URL
                    </Label>
                    <Input
                      id="slug"
                      placeholder="meridian-bank"
                      value={slugTouched ? slug : effectiveSlug}
                      onChange={(event) => {
                        setSlugTouched(true);
                        setSlug(slugify(event.target.value));
                      }}
                      aria-invalid={Boolean(effectiveSlug) && !slugValid}
                    />
                    <p className="mt-1 truncate text-[11.5px] text-slate-400">Public link: /q/{effectiveSlug || "your-workspace"}</p>
                  </div>
                  <div>
                    <Label htmlFor="timezone">Timezone</Label>
                    <Select id="timezone" value={timezone} onChange={(event) => setTimezone(event.target.value)}>
                      {timezoneOptions.map((zone) => (
                        <option key={zone} value={zone}>
                          {zone.replace("_", " ")}
                        </option>
                      ))}
                    </Select>
                  </div>
                </div>
              </div>

              <div className="space-y-4 rounded-2xl border border-line bg-white p-4 shadow-xs">
                <p className="text-[12px] font-semibold uppercase tracking-[0.1em] text-slate-400">Owner account</p>
                <div>
                  <Label htmlFor="adminName">Full name</Label>
                  <Input
                    id="adminName"
                    required
                    minLength={2}
                    placeholder="Amara Diallo"
                    value={adminName}
                    onChange={(event) => setAdminName(event.target.value)}
                  />
                </div>
                <div>
                  <Label htmlFor="email">Work email</Label>
                  <Input
                    id="email"
                    type="email"
                    required
                    autoComplete="email"
                    placeholder="you@organization.com"
                    value={email}
                    onChange={(event) => setEmail(event.target.value)}
                  />
                </div>
                <div className="grid gap-4 sm:grid-cols-2">
                  <div>
                    <Label htmlFor="password" hint="8+ chars">
                      Password
                    </Label>
                    <div className="relative">
                      <Input
                        id="password"
                        type={showPassword ? "text" : "password"}
                        required
                        minLength={8}
                        autoComplete="new-password"
                        placeholder="••••••••"
                        value={password}
                        onChange={(event) => setPassword(event.target.value)}
                        className="pr-10"
                      />
                      <button
                        type="button"
                        onClick={() => setShowPassword((value) => !value)}
                        className="absolute inset-y-0 right-0 flex w-10 items-center justify-center text-slate-400 hover:text-slate-600"
                        aria-label={showPassword ? "Hide password" : "Show password"}
                      >
                        {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                      </button>
                    </div>
                  </div>
                  <div>
                    <Label htmlFor="confirm">Confirm password</Label>
                    <Input
                      id="confirm"
                      type={showPassword ? "text" : "password"}
                      required
                      autoComplete="new-password"
                      placeholder="••••••••"
                      value={confirm}
                      onChange={(event) => setConfirm(event.target.value)}
                      aria-invalid={!passwordsMatch}
                    />
                    {!passwordsMatch ? <p className="mt-1 text-[11.5px] font-medium text-rose-600">Passwords do not match</p> : null}
                  </div>
                </div>
              </div>

              {error ? (
                <p className="rounded-xl border border-rose-100 bg-rose-50 px-3.5 py-2.5 text-[12px] font-medium text-rose-700">
                  {error}
                </p>
              ) : null}

              <Button type="submit" variant="accent" size="lg" className="w-full" disabled={submitting}>
                {submitting ? <LoaderCircle className="h-4 w-4 animate-spin" /> : null}
                Create workspace
                {!submitting ? <ArrowRight className="h-4 w-4" /> : null}
              </Button>
              <p className="text-center text-[12px] leading-relaxed text-slate-400">
                By creating a workspace you agree to operate it responsibly. You can change your organization
                details and queue rules at any time.
              </p>
            </form>
          </div>
        </div>
      </main>
    </div>
  );
}
