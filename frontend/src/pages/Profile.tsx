import { useState, type FormEvent } from "react";
import { useNavigate } from "react-router-dom";
import {
  Building2,
  KeyRound,
  LoaderCircle,
  LogOut,
  Mail,
  ShieldCheck,
  UserRound,
} from "lucide-react";
import { toast } from "sonner";
import { PageHeader } from "@/components/layout/PageHeader";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { Field, Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/feedback";
import { useAuth } from "@/hooks/useAuth";
import { api, ApiError } from "@/lib/api";
import { initials } from "@/lib/utils";

type BadgeTone = "brand" | "green" | "amber" | "rose" | "slate" | "violet" | "sky";

const roleTone: Record<string, BadgeTone> = {
  owner: "violet",
  admin: "brand",
  staff: "slate",
};

export default function Profile() {
  const { me, loading, logout, refresh } = useAuth();
  const navigate = useNavigate();
  const [name, setName] = useState<string | null>(null);
  const [savingName, setSavingName] = useState(false);
  const [nameError, setNameError] = useState<string | null>(null);

  const [passwords, setPasswords] = useState({ current: "", next: "", confirm: "" });
  const [savingPassword, setSavingPassword] = useState(false);
  const [passwordError, setPasswordError] = useState<string | null>(null);

  if (loading && !me) {
    return (
      <div className="space-y-6">
        <Skeleton className="h-16 w-96 rounded-2xl" />
        <div className="grid gap-4 lg:grid-cols-[1.4fr_1fr]">
          <Skeleton className="h-80 rounded-2xl" />
          <Skeleton className="h-64 rounded-2xl" />
        </div>
      </div>
    );
  }

  if (!me) return null;

  const displayName = name ?? me.user.full_name;

  const saveName = async (event: FormEvent) => {
    event.preventDefault();
    setNameError(null);
    if (displayName.trim().length < 2) {
      setNameError("Your name must be at least 2 characters.");
      return;
    }
    setSavingName(true);
    try {
      await api.patch("/api/auth/me", { full_name: displayName.trim() });
      await refresh();
      setName(null);
      toast.success("Profile updated");
    } catch (err) {
      setNameError(err instanceof ApiError ? err.message : "Could not update your profile.");
    } finally {
      setSavingName(false);
    }
  };

  const savePassword = async (event: FormEvent) => {
    event.preventDefault();
    setPasswordError(null);
    if (passwords.next.length < 8) {
      setPasswordError("New password must be at least 8 characters.");
      return;
    }
    if (passwords.next !== passwords.confirm) {
      setPasswordError("Passwords do not match.");
      return;
    }
    setSavingPassword(true);
    try {
      await api.post("/api/auth/change-password", {
        current_password: passwords.current,
        new_password: passwords.next,
      });
      setPasswords({ current: "", next: "", confirm: "" });
      toast.success("Password changed", { description: "Use it the next time you sign in." });
    } catch (err) {
      setPasswordError(err instanceof ApiError ? err.message : "Could not change your password.");
    } finally {
      setSavingPassword(false);
    }
  };

  const signOut = async () => {
    try {
      await logout();
    } finally {
      navigate("/login", { replace: true });
    }
  };

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Account"
        title="Profile"
        description="Your identity across the SmartFlow workspace."
      />

      <div className="grid gap-4 lg:grid-cols-[1.4fr_1fr]">
        <div className="space-y-4">
          <Card>
            <CardBody className="pt-6">
              <div className="flex flex-wrap items-center gap-4">
                <span className="flex h-16 w-16 items-center justify-center rounded-2xl bg-ink-900 text-lg font-semibold tracking-wide text-white">
                  {initials(me.user.full_name)}
                </span>
                <div className="min-w-0">
                  <p className="text-[15px] font-semibold text-slate-900">{me.user.full_name}</p>
                  <p className="flex items-center gap-1.5 text-[12px] text-slate-500">
                    <Mail className="h-3.5 w-3.5 text-slate-400" /> {me.user.email}
                  </p>
                </div>
                <div className="ml-auto flex items-center gap-2">
                  {me.organizations[0] ? <Badge tone={roleTone[me.organizations[0].role] ?? "slate"}>{me.organizations[0].role}</Badge> : null}
                  {me.user.is_active ? <Badge tone="green" dot>Active</Badge> : <Badge tone="rose" dot>Disabled</Badge>}
                </div>
              </div>

              <form className="mt-6 space-y-4 border-t border-line pt-5" onSubmit={saveName}>
                <div className="grid gap-4 sm:grid-cols-2">
                  <Field label="Full name">
                    <Input
                      value={displayName}
                      onChange={(event) => setName(event.target.value)}
                      maxLength={120}
                      autoComplete="name"
                    />
                  </Field>
                  <Field label="Email address" hint="contact an admin to change">
                    <Input value={me.user.email} disabled />
                  </Field>
                </div>
                {nameError ? <p className="rounded-xl border border-rose-100 bg-rose-50 px-3 py-2 text-[12.5px] font-medium text-rose-700">{nameError}</p> : null}
                <div className="flex justify-end">
                  <Button type="submit" disabled={savingName || name === null}>
                    {savingName ? <LoaderCircle className="h-4 w-4 animate-spin" /> : <UserRound className="h-4 w-4" />}
                    Save profile
                  </Button>
                </div>
              </form>
            </CardBody>
          </Card>

          <Card>
            <CardHeader
              title="Change password"
              description="Use at least 8 characters. Other sessions keep their current tokens until they refresh."
            />
            <CardBody className="pt-4">
              <form className="space-y-4" onSubmit={savePassword}>
                <Field label="Current password">
                  <Input
                    type="password"
                    value={passwords.current}
                    onChange={(event) => setPasswords((current) => ({ ...current, current: event.target.value }))}
                    autoComplete="current-password"
                    required
                  />
                </Field>
                <div className="grid gap-4 sm:grid-cols-2">
                  <Field label="New password">
                    <Input
                      type="password"
                      value={passwords.next}
                      onChange={(event) => setPasswords((current) => ({ ...current, next: event.target.value }))}
                      autoComplete="new-password"
                      minLength={8}
                      required
                    />
                  </Field>
                  <Field label="Confirm new password">
                    <Input
                      type="password"
                      value={passwords.confirm}
                      onChange={(event) => setPasswords((current) => ({ ...current, confirm: event.target.value }))}
                      autoComplete="new-password"
                      minLength={8}
                      required
                    />
                  </Field>
                </div>
                {passwordError ? <p className="rounded-xl border border-rose-100 bg-rose-50 px-3 py-2 text-[12.5px] font-medium text-rose-700">{passwordError}</p> : null}
                <div className="flex justify-end">
                  <Button type="submit" disabled={savingPassword || !passwords.current}>
                    {savingPassword ? <LoaderCircle className="h-4 w-4 animate-spin" /> : <KeyRound className="h-4 w-4" />}
                    Update password
                  </Button>
                </div>
              </form>
            </CardBody>
          </Card>
        </div>

        <div className="space-y-4">
          <Card>
            <CardHeader title="Memberships" description="Organizations you can access" />
            <CardBody className="space-y-2 pt-4">
              {me.organizations.map((organization) => (
                <div
                  key={organization.id}
                  className="flex items-center justify-between rounded-xl border border-line px-3.5 py-3"
                >
                  <div className="flex min-w-0 items-center gap-2.5">
                    <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-brand-50 text-brand-600">
                      <Building2 className="h-4 w-4" />
                    </span>
                    <div className="min-w-0">
                      <p className="truncate text-[12px] font-semibold text-slate-800">{organization.name}</p>
                      <p className="text-[11.5px] text-slate-400">/{organization.slug}</p>
                    </div>
                  </div>
                  <Badge tone={roleTone[organization.role] ?? "slate"}>{organization.role}</Badge>
                </div>
              ))}
            </CardBody>
          </Card>

          <Card>
            <CardHeader title="Security" />
            <CardBody className="space-y-3 pt-3 text-[12px] leading-relaxed text-muted">
              <div className="flex items-start gap-2.5">
                <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-emerald-500" />
                Sessions are stored in HttpOnly cookies and rotate automatically. Password hashes use scrypt with a
                unique salt per credential.
              </div>
            </CardBody>
          </Card>

          <Card>
            <CardBody className="flex items-center justify-between gap-3 pt-5">
              <div>
                <p className="text-[12px] font-semibold text-slate-800">Sign out</p>
                <p className="text-[12px] text-slate-400">End this session on this device.</p>
              </div>
              <Button variant="secondary" onClick={signOut} className="text-rose-600 ring-rose-100 hover:bg-rose-50">
                <LogOut className="h-4 w-4" /> Sign out
              </Button>
            </CardBody>
          </Card>
        </div>
      </div>
    </div>
  );
}
