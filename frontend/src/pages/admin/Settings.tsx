import { useEffect, useMemo, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Building2,
  Clock,
  Copy,
  ExternalLink,
  Globe,
  ListChecks,
  LoaderCircle,
  MapPin,
  Save,
  ScrollText,
  ShieldCheck,
} from "lucide-react";
import { toast } from "sonner";
import { PageHeader } from "@/components/layout/PageHeader";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { EmptyState, ErrorState, PageLoader, Skeleton } from "@/components/ui/feedback";
import { Field, Input, Textarea } from "@/components/ui/input";
import { Select } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { Table, TBody, Td, Th, THead, Tr } from "@/components/ui/table";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useOrg } from "@/hooks/useOrg";
import { api, ApiError } from "@/lib/api";
import { actionLabels, formatDateTime, timeAgo } from "@/lib/utils";
import { TIMEZONES } from "@/lib/timezones";
import type { AuditEntry, OperatingHour, OrgProfile, Settings as QueueSettings } from "@/lib/types";

const WEEKDAYS = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];

export default function Settings() {
  const { org } = useOrg();
  const queryClient = useQueryClient();
  const [tab, setTab] = useState("general");

  const profile = useQuery<OrgProfile>({
    queryKey: ["org-profile", org?.slug],
    queryFn: () => api.get<OrgProfile>(`/api/orgs/${org?.slug}`),
    enabled: Boolean(org?.slug),
  });

  const audit = useQuery<AuditEntry[]>({
    queryKey: ["audit", org?.slug],
    queryFn: () => api.get<AuditEntry[]>(`/api/orgs/${org?.slug}/audit?limit=50`),
    enabled: Boolean(org?.slug) && tab === "audit",
  });

  const publicUrl = `${window.location.origin}/q/${org?.slug ?? ""}`;

  const copyPublicLink = async () => {
    try {
      await navigator.clipboard.writeText(publicUrl);
      toast.success("Public link copied");
    } catch {
      toast.error("Could not copy the link");
    }
  };

  if (profile.isError) {
    return <ErrorState title="Settings unavailable" message="Could not load organization settings." onRetry={() => profile.refetch()} />;
  }

  const refreshOrg = async () => {
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: ["org-profile"] }),
      queryClient.invalidateQueries({ queryKey: ["me"] }),
      queryClient.invalidateQueries({ queryKey: ["public-org"] }),
      queryClient.invalidateQueries({ queryKey: ["audit"] }),
    ]);
  };

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Workspace"
        title="Settings"
        description="How your organization presents itself, how the queue behaves, and a complete audit trail."
        actions={
          <>
            <button
              onClick={copyPublicLink}
              className="inline-flex h-10 items-center gap-2 rounded-xl border border-line bg-white px-4 text-sm font-semibold text-slate-700 shadow-sm transition hover:bg-slate-50"
            >
              <Copy className="h-4 w-4 text-slate-400" /> Copy public link
            </button>
            <a
              href={`/q/${org?.slug}`}
              target="_blank"
              rel="noreferrer"
              className="inline-flex h-10 items-center gap-2 rounded-xl bg-ink-900 px-4 text-sm font-semibold text-white shadow-sm transition hover:bg-ink-800"
            >
              Customer page <ExternalLink className="h-3.5 w-3.5 opacity-60" />
            </a>
          </>
        }
      />

      <Tabs value={tab} onValueChange={setTab}>
        <TabsList className="w-full justify-start overflow-x-auto">
          <TabsTrigger value="general">
            <span className="inline-flex items-center gap-1.5"><Building2 className="h-3.5 w-3.5" /> General</span>
          </TabsTrigger>
          <TabsTrigger value="rules">
            <span className="inline-flex items-center gap-1.5"><ListChecks className="h-3.5 w-3.5" /> Queue rules</span>
          </TabsTrigger>
          <TabsTrigger value="hours">
            <span className="inline-flex items-center gap-1.5"><Clock className="h-3.5 w-3.5" /> Opening hours</span>
          </TabsTrigger>
          <TabsTrigger value="audit">
            <span className="inline-flex items-center gap-1.5"><ScrollText className="h-3.5 w-3.5" /> Audit log</span>
          </TabsTrigger>
        </TabsList>

        <TabsContent value="general">
          {profile.isLoading || !profile.data ? (
            <Skeleton className="h-96 rounded-2xl" />
          ) : (
            <GeneralForm profile={profile.data} onSaved={refreshOrg} />
          )}
        </TabsContent>

        <TabsContent value="rules">
          {profile.isLoading || !profile.data ? (
            <Skeleton className="h-80 rounded-2xl" />
          ) : (
            <QueueRulesForm orgSlug={org?.slug ?? ""} settings={profile.data.settings} onSaved={refreshOrg} />
          )}
        </TabsContent>

        <TabsContent value="hours">
          {profile.isLoading || !profile.data ? (
            <Skeleton className="h-96 rounded-2xl" />
          ) : (
            <HoursForm orgSlug={org?.slug ?? ""} hours={profile.data.operating_hours} onSaved={refreshOrg} />
          )}
        </TabsContent>

        <TabsContent value="audit">
          <Card>
            <CardHeader
              title="Audit log"
              description="Every queue and configuration action, newest first"
              action={
                <Button variant="secondary" size="sm" onClick={() => audit.refetch()} disabled={audit.isFetching}>
                  Refresh
                </Button>
              }
            />
            {audit.isLoading ? (
              <div className="space-y-2 p-5">
                {[0, 1, 2, 3, 4].map((row) => <Skeleton key={row} className="h-9 w-full" />)}
              </div>
            ) : audit.data && audit.data.length > 0 ? (
              <Table className="mt-2">
                <THead>
                  <Th>Action</Th>
                  <Th>Actor</Th>
                  <Th>Entity</Th>
                  <Th align="right">When</Th>
                </THead>
                <TBody>
                  {audit.data.map((entry) => (
                    <Tr key={entry.id}>
                      <Td>
                        <p className="text-[12px] font-medium text-slate-800">{actionLabels[entry.action] ?? entry.action}</p>
                        <p className="font-mono text-[9.5px] text-slate-400">{entry.action}</p>
                      </Td>
                      <Td className="text-[11.5px] text-slate-500">{entry.actor ?? "System"}</Td>
                      <Td className="text-[11.5px] text-slate-500">{entry.entity_type}</Td>
                      <Td align="right">
                        <p className="text-[11px] text-slate-500">{formatDateTime(entry.created_at)}</p>
                        <p className="text-[9.5px] text-slate-400">{timeAgo(entry.created_at)}</p>
                      </Td>
                    </Tr>
                  ))}
                </TBody>
              </Table>
            ) : (
              <EmptyState
                icon={<ScrollText className="h-5 w-5" />}
                title="No audit entries yet"
                description="Queue actions, configuration changes and employee updates will be recorded here."
              />
            )}
          </Card>

          <div className="mt-4 flex items-start gap-3 rounded-2xl border border-line bg-white px-4 py-3.5 text-[11.5px] leading-relaxed text-muted">
            <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-emerald-500" />
            Sessions use HttpOnly, SameSite cookies with short-lived access tokens. Passwords are hashed with scrypt;
            plaintext credentials are never stored or logged.
          </div>
        </TabsContent>
      </Tabs>
    </div>
  );
}

function GeneralForm({ profile, onSaved }: { profile: OrgProfile; onSaved: () => Promise<void> }) {
  const { org } = useOrg();
  const [form, setForm] = useState({
    name: profile.organization.name,
    description: profile.organization.description ?? "",
    logo_url: profile.organization.logo_url ?? "",
    contact_email: profile.organization.contact_email ?? "",
    contact_phone: profile.organization.contact_phone ?? "",
    address: profile.organization.address ?? "",
    timezone: profile.organization.timezone,
  });
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const timezoneOptions = useMemo(
    () => (TIMEZONES.includes(form.timezone) ? TIMEZONES : [form.timezone, ...TIMEZONES]),
    [form.timezone],
  );

  const set = <K extends keyof typeof form>(key: K, value: (typeof form)[K]) =>
    setForm((current) => ({ ...current, [key]: value }));

  const handleSave = async () => {
    setError(null);
    if (form.name.trim().length < 2) {
      setError("Organization name must be at least 2 characters.");
      return;
    }
    setSaving(true);
    try {
      await api.patch(`/api/orgs/${org?.slug}`, {
        name: form.name.trim(),
        description: form.description.trim() || null,
        logo_url: form.logo_url.trim() || null,
        contact_email: form.contact_email.trim() || null,
        contact_phone: form.contact_phone.trim() || null,
        address: form.address.trim() || null,
        timezone: form.timezone,
      });
      await onSaved();
      toast.success("Organization updated");
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Could not save organization details.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="grid gap-4 xl:grid-cols-[1.5fr_1fr]">
      <Card>
        <CardHeader title="Organization profile" description="Shown on the customer portal and display screen" />
        <CardBody className="space-y-4 pt-4">
          <div className="flex items-center gap-4 rounded-xl border border-line bg-surface/60 p-3.5">
            {form.logo_url ? (
              <img src={form.logo_url} alt="" className="h-12 w-12 rounded-xl border border-line bg-white object-contain p-1" />
            ) : (
              <span className="flex h-12 w-12 items-center justify-center rounded-xl bg-ink-900 text-white">
                <Building2 className="h-5 w-5" />
              </span>
            )}
            <div className="min-w-0 flex-1">
              <p className="truncate text-[13px] font-semibold text-slate-800">{form.name || "Organization name"}</p>
              <p className="truncate text-[11px] text-slate-400">/q/{org?.slug}</p>
            </div>
            <Badge tone="brand">Public</Badge>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Organization name">
              <Input value={form.name} onChange={(event) => set("name", event.target.value)} maxLength={140} />
            </Field>
            <Field label="Timezone">
              <Select value={form.timezone} onChange={(event) => set("timezone", event.target.value)}>
                {timezoneOptions.map((zone) => (
                  <option key={zone} value={zone}>{zone.replace("_", " ")}</option>
                ))}
              </Select>
            </Field>
          </div>

          <Field label="Description" hint="optional">
            <Textarea
              value={form.description}
              onChange={(event) => set("description", event.target.value)}
              placeholder="A short welcome shown to customers before they join."
              maxLength={2000}
              className="min-h-24"
            />
          </Field>

          <Field label="Logo URL" hint="optional">
            <div className="relative">
              <Globe className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
              <Input
                value={form.logo_url}
                onChange={(event) => set("logo_url", event.target.value)}
                placeholder="https://…/logo.png"
                className="pl-9"
                maxLength={500}
              />
            </div>
          </Field>

          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Contact email" hint="optional">
              <Input
                type="email"
                value={form.contact_email}
                onChange={(event) => set("contact_email", event.target.value)}
                placeholder="hello@organization.com"
                maxLength={160}
              />
            </Field>
            <Field label="Contact phone" hint="optional">
              <Input
                value={form.contact_phone}
                onChange={(event) => set("contact_phone", event.target.value)}
                placeholder="+1 555 0100"
                maxLength={40}
              />
            </Field>
          </div>

          <Field label="Address" hint="optional">
            <div className="relative">
              <MapPin className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
              <Input
                value={form.address}
                onChange={(event) => set("address", event.target.value)}
                placeholder="12 Market Street, Downtown"
                className="pl-9"
                maxLength={300}
              />
            </div>
          </Field>

          {error ? <p className="rounded-xl border border-rose-100 bg-rose-50 px-3 py-2 text-[11.5px] font-medium text-rose-700">{error}</p> : null}

          <div className="flex items-center justify-end gap-2 border-t border-line pt-4">
            <Button variant="secondary" onClick={() => setForm({
              name: profile.organization.name,
              description: profile.organization.description ?? "",
              logo_url: profile.organization.logo_url ?? "",
              contact_email: profile.organization.contact_email ?? "",
              contact_phone: profile.organization.contact_phone ?? "",
              address: profile.organization.address ?? "",
              timezone: profile.organization.timezone,
            })} disabled={saving}>
              Reset
            </Button>
            <Button onClick={handleSave} disabled={saving}>
              {saving ? <LoaderCircle className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
              Save changes
            </Button>
          </div>
        </CardBody>
      </Card>

      <div className="space-y-4">
        <Card>
          <CardHeader title="Public presence" description="Share these with customers and staff" />
          <CardBody className="space-y-3 pt-4">
            <a
              href={`/q/${org?.slug}`}
              target="_blank"
              rel="noreferrer"
              className="flex items-center justify-between rounded-xl border border-line px-3.5 py-3 transition hover:border-brand-300 hover:bg-brand-50/40"
            >
              <div>
                <p className="text-[11.5px] font-semibold text-slate-800">Customer portal</p>
                <p className="text-[10.5px] text-slate-400">/q/{org?.slug}</p>
              </div>
              <ExternalLink className="h-4 w-4 text-slate-400" />
            </a>
            <a
              href={`/display/${org?.slug}`}
              target="_blank"
              rel="noreferrer"
              className="flex items-center justify-between rounded-xl border border-line px-3.5 py-3 transition hover:border-brand-300 hover:bg-brand-50/40"
            >
              <div>
                <p className="text-[11.5px] font-semibold text-slate-800">Display screen</p>
                <p className="text-[10.5px] text-slate-400">/display/{org?.slug}</p>
              </div>
              <ExternalLink className="h-4 w-4 text-slate-400" />
            </a>
            <p className="text-[10.5px] leading-relaxed text-slate-400">
              Print the customer link as a QR code at reception. The slug is permanent; its identifier is
              tenant-isolated.
            </p>
          </CardBody>
        </Card>

        <Card>
          <CardHeader title="Session security" />
          <CardBody className="pt-3">
            <div className="flex items-start gap-2.5 text-[11px] leading-relaxed text-muted">
              <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-emerald-500" />
              Access tokens last 30 minutes and refresh automatically. Signing out clears both session cookies.
            </div>
          </CardBody>
        </Card>
      </div>
    </div>
  );
}

function QueueRulesForm({
  orgSlug,
  settings,
  onSaved,
}: {
  orgSlug: string;
  settings: QueueSettings;
  onSaved: () => Promise<void>;
}) {
  const [form, setForm] = useState(settings);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => setForm(settings), [settings]);

  const handleSave = async () => {
    setError(null);
    if (form.alert_threshold < 1) {
      setError("Alert threshold must be at least 1.");
      return;
    }
    if (form.eta_history_days < 1) {
      setError("ETA history window must be at least 1 day.");
      return;
    }
    setSaving(true);
    try {
      await api.put(`/api/orgs/${orgSlug}/settings`, form);
      await onSaved();
      toast.success("Queue rules updated");
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Could not save queue rules.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <Card>
      <CardHeader title="Queue rules" description="These thresholds apply to every service in this workspace." />
      <CardBody className="space-y-5 pt-4">
        <div className="grid gap-4 sm:grid-cols-3">
          <Field label="Almost-turn threshold" hint="positions">
            <Input
              type="number"
              min={0}
              max={20}
              value={form.almost_turn_threshold}
              onChange={(event) => setForm((current) => ({ ...current, almost_turn_threshold: Number(event.target.value) }))}
            />
            <p className="mt-1 text-[10px] leading-relaxed text-slate-400">
              Customers see “almost your turn” at this many people ahead.
            </p>
          </Field>
          <Field label="Admin alert threshold" hint="waiting">
            <Input
              type="number"
              min={1}
              max={500}
              value={form.alert_threshold}
              onChange={(event) => setForm((current) => ({ ...current, alert_threshold: Number(event.target.value) }))}
            />
            <p className="mt-1 text-[10px] leading-relaxed text-slate-400">
              Admins are notified when the queue reaches this size.
            </p>
          </Field>
          <Field label="ETA history window" hint="days">
            <Input
              type="number"
              min={1}
              max={365}
              value={form.eta_history_days}
              onChange={(event) => setForm((current) => ({ ...current, eta_history_days: Number(event.target.value) }))}
            />
            <p className="mt-1 text-[10px] leading-relaxed text-slate-400">
              Completed services inside this window train the ETA estimate.
            </p>
          </Field>
        </div>

        <div className="space-y-3 rounded-xl border border-line bg-surface/60 p-4">
          <Switch
            checked={form.priority_enabled}
            onCheckedChange={(checked) => setForm((current) => ({ ...current, priority_enabled: checked }))}
            label="Enable priority tickets"
            description="Priority tickets are called first. Individual services must also allow priority."
          />
          <div className="h-px bg-line" />
          <Switch
            checked={form.allow_public_cancel}
            onCheckedChange={(checked) => setForm((current) => ({ ...current, allow_public_cancel: checked }))}
            label="Allow customers to cancel their own ticket"
            description="Customers can leave the queue before being served. Staff can always cancel."
          />
        </div>

        {error ? <p className="rounded-xl border border-rose-100 bg-rose-50 px-3 py-2 text-[11.5px] font-medium text-rose-700">{error}</p> : null}

        <div className="flex justify-end border-t border-line pt-4">
          <Button onClick={handleSave} disabled={saving}>
            {saving ? <LoaderCircle className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
            Save queue rules
          </Button>
        </div>
      </CardBody>
    </Card>
  );
}

function HoursForm({
  orgSlug,
  hours,
  onSaved,
}: {
  orgSlug: string;
  hours: OperatingHour[];
  onSaved: () => Promise<void>;
}) {
  const [days, setDays] = useState<OperatingHour[]>(hours);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => setDays(hours), [hours]);

  const update = (weekday: number, patch: Partial<OperatingHour>) => {
    setDays((current) =>
      current.map((day) => (day.weekday === weekday ? { ...day, ...patch } : day)),
    );
  };

  const handleSave = async () => {
    setError(null);
    setSaving(true);
    try {
      await api.put(`/api/orgs/${orgSlug}/operating-hours`, { days });
      await onSaved();
      toast.success("Opening hours updated");
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Could not save opening hours.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <Card>
      <CardHeader
        title="Opening hours"
        description="Customers can take tickets outside these hours; the portal marks the branch as closed."
      />
      <CardBody className="pt-4">
        <div className="divide-y divide-line rounded-xl border border-line">
          {WEEKDAYS.map((label, weekday) => {
            const day = days.find((item) => item.weekday === weekday) ?? {
              weekday,
              open_time: "09:00",
              close_time: "17:00",
              is_closed: false,
            };
            return (
              <div key={weekday} className="flex flex-wrap items-center gap-3 px-4 py-3">
                <span className="w-24 text-[12px] font-semibold text-slate-700">{label}</span>
                <div className="flex items-center gap-2">
                  <Input
                    type="time"
                    value={day.open_time}
                    disabled={day.is_closed}
                    onChange={(event) => update(weekday, { open_time: event.target.value })}
                    className="h-9 w-28 text-[12px]"
                  />
                  <span className="text-[11px] text-slate-400">to</span>
                  <Input
                    type="time"
                    value={day.close_time}
                    disabled={day.is_closed}
                    onChange={(event) => update(weekday, { close_time: event.target.value })}
                    className="h-9 w-28 text-[12px]"
                  />
                </div>
                <div className="ml-auto flex items-center gap-2">
                  <span className={`text-[10.5px] font-semibold ${day.is_closed ? "text-slate-400" : "text-emerald-600"}`}>
                    {day.is_closed ? "Closed" : "Open"}
                  </span>
                  <Switch
                    checked={!day.is_closed}
                    onCheckedChange={(open) => update(weekday, { is_closed: !open })}
                  />
                </div>
              </div>
            );
          })}
        </div>

        {error ? <p className="mt-4 rounded-xl border border-rose-100 bg-rose-50 px-3 py-2 text-[11.5px] font-medium text-rose-700">{error}</p> : null}

        <div className="mt-4 flex justify-end border-t border-line pt-4">
          <Button onClick={handleSave} disabled={saving}>
            {saving ? <LoaderCircle className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
            Save hours
          </Button>
        </div>
      </CardBody>
    </Card>
  );
}
