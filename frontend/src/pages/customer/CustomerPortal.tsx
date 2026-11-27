import { useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  ArrowRight,
  CalendarDays,
  Check,
  CircleAlert,
  Clock,
  LoaderCircle,
  Mail,
  MapPin,
  Phone,
  Radio,
  Sparkles,
  Timer,
  Users,
} from "lucide-react";
import { CustomerHeader } from "@/components/customer/CustomerHeader";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input, Label, Textarea } from "@/components/ui/input";
import { ErrorState, PageLoader, Skeleton } from "@/components/ui/feedback";
import { useSocket } from "@/hooks/useRealtime";
import { api, ApiError } from "@/lib/api";
import { saveTicket } from "@/lib/tickets";
import { cn, minutesLabel, serviceInitials } from "@/lib/utils";
import type { JoinedTicket, PublicOrg } from "@/lib/types";

const WEEKDAYS = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];
const todayIndex = () => (new Date().getDay() + 6) % 7;

export default function CustomerPortal() {
  const { slug = "" } = useParams();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [priority, setPriority] = useState(false);
  const [joining, setJoining] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const org = useQuery<PublicOrg>({
    queryKey: ["public-org", slug],
    queryFn: () => api.get<PublicOrg>(`/api/public/orgs/${slug}`),
    refetchInterval: 30_000,
    retry: 1,
  });

  const { connected } = useSocket(slug ? `/ws/display/${slug}` : null, {
    onMessage: () => queryClient.invalidateQueries({ queryKey: ["public-org", slug] }),
  });

  if (org.isLoading) {
    return (
      <div className="min-h-screen bg-surface">
        <CustomerHeader />
        <div className="mx-auto max-w-5xl px-4 py-8">
          <Skeleton className="h-52 w-full rounded-3xl" />
          <div className="mt-6 grid gap-4 lg:grid-cols-[1fr_340px]">
            <div className="space-y-3">
              <Skeleton className="h-24 rounded-2xl" />
              <Skeleton className="h-24 rounded-2xl" />
              <Skeleton className="h-24 rounded-2xl" />
            </div>
            <Skeleton className="h-72 rounded-2xl" />
          </div>
        </div>
      </div>
    );
  }

  if (org.error || !org.data) {
    const notFound = org.error instanceof ApiError && org.error.status === 404;
    return (
      <div className="min-h-screen bg-surface">
        <CustomerHeader />
        <div className="mx-auto max-w-lg px-4 py-20">
          <ErrorState
            title={notFound ? "This queue link is not active" : "Could not load the queue"}
            message={
              notFound
                ? "The organization may have changed its public link. Ask the branch for an updated QR code."
                : "Check your connection and try again."
            }
            onRetry={notFound ? undefined : () => org.refetch()}
          />
          <div className="mt-4 text-center">
            <Link to="/" className="text-xs font-semibold text-brand-600 hover:text-brand-700">
              Go to SmartFlow home
            </Link>
          </div>
        </div>
      </div>
    );
  }

  const data = org.data;
  const selected = data.services.find((service) => service.id === selectedId) ?? null;
  const totalWaiting = data.services.reduce((sum, service) => sum + service.waiting, 0);
  const fastest = data.services.reduce<number | null>(
    (best, service) => (best === null || service.estimated_wait_minutes < best ? service.estimated_wait_minutes : best),
    null,
  );

  const handleJoin = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!selected) {
      setError("Choose a service first.");
      return;
    }
    setError(null);
    setJoining(true);
    try {
      const joined = await api.post<JoinedTicket>(`/api/public/orgs/${slug}/tickets`, {
        service_id: selected.id,
        priority: priority ? "priority" : "normal",
        customer_name: name.trim() || null,
        customer_phone: phone.trim() || null,
      });
      saveTicket({
        token: joined.tracking_token,
        number: joined.ticket.number,
        service: joined.ticket.service_name,
        orgSlug: data.organization.slug,
        orgName: data.organization.name,
        createdAt: new Date().toISOString(),
      });
      if ("Notification" in window && Notification.permission === "default") {
        Notification.requestPermission().catch(() => undefined);
      }
      await queryClient.invalidateQueries({ queryKey: ["public-org", slug] });
      navigate(`/t/${joined.tracking_token}`, { replace: false });
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Could not issue the ticket. Please try again.");
    } finally {
      setJoining(false);
    }
  };

  return (
    <div className="min-h-screen bg-surface">
      <CustomerHeader orgName={data.organization.name} slug={slug} />

      <main className="mx-auto w-full max-w-5xl px-4 pb-16 pt-5 sm:px-6 sm:pt-8">
        <section className="relative overflow-hidden rounded-[26px] bg-ink-950 p-6 text-white shadow-float sm:p-9">
          <div className="pointer-events-none absolute inset-0 grid-lines opacity-40" />
          <div className="pointer-events-none absolute -right-20 -top-24 h-72 w-72 rounded-full bg-coral-500/20 blur-3xl" />
          <div className="relative flex flex-col gap-8 sm:flex-row sm:items-end sm:justify-between">
            <div className="max-w-lg">
              <div className="flex flex-wrap items-center gap-2">
                <span
                  className={cn(
                    "inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[11.5px] font-semibold ring-1 ring-inset",
                    data.is_open
                      ? "bg-emerald-400/10 text-emerald-300 ring-emerald-400/20"
                      : "bg-amber-400/10 text-amber-300 ring-amber-400/20",
                  )}
                >
                  <span className={cn("h-1.5 w-1.5 rounded-full", data.is_open ? "animate-pulse-soft bg-emerald-400" : "bg-amber-400")} />
                  {data.is_open ? "Open now" : "Closed — online tickets accepted"}
                </span>
                <span className="inline-flex items-center gap-1.5 rounded-full bg-white/[0.06] px-2.5 py-1 text-[11.5px] font-medium text-white/50 ring-1 ring-inset ring-white/10">
                  <Radio className="h-3 w-3" /> {connected ? "Live queue" : "Syncing"}
                </span>
              </div>
              <h1 className="mt-4 text-[30px] font-semibold leading-[1.08] tracking-[-0.03em] sm:text-[38px]">
                {data.organization.name}
              </h1>
              <p className="mt-2 max-w-md text-[13px] leading-relaxed text-white/50">
                {data.organization.description ||
                  "Take a digital ticket, keep your phone in your pocket, and come back when it is almost your turn."}
              </p>
              <div className="mt-5 flex flex-wrap gap-x-5 gap-y-2 text-[12px] text-white/40">
                {data.organization.address ? (
                  <span className="inline-flex items-center gap-1.5"><MapPin className="h-3.5 w-3.5" /> {data.organization.address}</span>
                ) : null}
                {data.organization.contact_phone ? (
                  <span className="inline-flex items-center gap-1.5"><Phone className="h-3.5 w-3.5" /> {data.organization.contact_phone}</span>
                ) : null}
                {data.organization.contact_email ? (
                  <span className="inline-flex items-center gap-1.5"><Mail className="h-3.5 w-3.5" /> {data.organization.contact_email}</span>
                ) : null}
              </div>
            </div>
            <div className="flex gap-3">
              <div className="rounded-2xl border border-white/10 bg-white/[0.04] px-4 py-3 backdrop-blur-sm">
                <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-white/35">Waiting now</p>
                <p className="mt-1 text-2xl font-semibold tabular">{totalWaiting}</p>
              </div>
              <div className="rounded-2xl border border-white/10 bg-white/[0.04] px-4 py-3 backdrop-blur-sm">
                <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-white/35">Shortest wait</p>
                <p className="mt-1 text-2xl font-semibold tabular">{fastest === null ? "—" : minutesLabel(fastest)}</p>
              </div>
            </div>
          </div>
        </section>

        <div className="mt-6 grid gap-5 lg:grid-cols-[1fr_352px] lg:items-start">
          <div className="space-y-5 lg:col-start-1 lg:row-start-1">
            <section>
              <div className="mb-3 flex items-end justify-between">
                <div>
                  <h2 className="text-[15px] font-semibold tracking-tight text-ink-900">Choose a service</h2>
                  <p className="text-[12.5px] text-muted">Pick what you came for. Your position starts as soon as you join.</p>
                </div>
                <span className="hidden text-[12px] text-slate-400 sm:block">{data.services.length} available</span>
              </div>

              <div className="space-y-2.5">
                {data.services.length === 0 ? (
                  <div className="rounded-2xl border border-line bg-white p-8 text-center">
                    <p className="text-sm font-semibold text-slate-800">No services are open right now</p>
                    <p className="mt-1 text-xs text-muted">Ask a team member at the branch, or check back shortly.</p>
                  </div>
                ) : (
                  data.services.map((service) => {
                    const active = service.id === selectedId;
                    return (
                      <button
                        key={service.id}
                        type="button"
                        onClick={() => {
                          setSelectedId(service.id);
                          setPriority(false);
                          setError(null);
                        }}
                        className={cn(
                          "group flex w-full items-start gap-3.5 rounded-2xl border bg-white p-4 text-left transition",
                          active
                            ? "border-coral-500 shadow-[0_0_0_4px_rgba(234,90,56,0.12)]"
                            : "border-line shadow-card hover:border-slate-300",
                        )}
                      >
                        <span
                          className={cn(
                            "flex h-11 w-11 shrink-0 items-center justify-center rounded-xl text-[13px] font-bold",
                            active ? "bg-brand-600 text-white" : "bg-brand-50 text-brand-600",
                          )}
                        >
                          {service.prefix}
                        </span>
                        <span className="min-w-0 flex-1">
                          <span className="flex flex-wrap items-center gap-2">
                            <span className="text-[14px] font-semibold text-slate-900">{service.name}</span>
                            {service.allow_priority ? <Badge tone="violet">Priority available</Badge> : null}
                          </span>
                          <span className="mt-0.5 block text-[12.5px] leading-relaxed text-muted">
                            {service.description || "Walk-in service"}
                          </span>
                          <span className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-[12px] text-slate-500">
                            <span className="inline-flex items-center gap-1"><Users className="h-3.5 w-3.5 text-slate-400" /> {service.waiting} waiting</span>
                            <span className="inline-flex items-center gap-1"><Timer className="h-3.5 w-3.5 text-slate-400" /> ≈ {minutesLabel(service.estimated_wait_minutes)}</span>
                            <span className="inline-flex items-center gap-1"><Clock className="h-3.5 w-3.5 text-slate-400" /> {service.avg_duration_minutes} min avg service</span>
                          </span>
                        </span>
                        <span
                          className={cn(
                            "mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full border transition",
                            active ? "border-coral-600 bg-coral-500 text-white" : "border-slate-200 text-transparent",
                          )}
                        >
                          <Check className="h-3 w-3" />
                        </span>
                      </button>
                    );
                  })
                )}
              </div>
            </section>

            {!data.is_open ? (
              <div className="flex items-start gap-3 rounded-2xl border border-amber-200 bg-amber-50 px-4 py-3.5">
                <CircleAlert className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
                <div>
                  <p className="text-[12px] font-semibold text-amber-800">Outside opening hours</p>
                  <p className="mt-0.5 text-[12.5px] leading-relaxed text-amber-700/80">
                    You can still take a ticket now. Your number keeps its place once service begins.
                  </p>
                </div>
              </div>
            ) : null}
          </div>

          <form onSubmit={handleJoin} className="lg:sticky lg:top-24 lg:col-start-2 lg:row-start-1 lg:row-span-2">
            <div className="rounded-2xl border border-line bg-white p-5 shadow-card">
              <div className="flex items-center justify-between">
                <div>
                  <p className="text-[12px] font-semibold uppercase tracking-[0.12em] text-slate-400">Your ticket</p>
                  <p className="mt-0.5 text-[13px] font-semibold text-slate-800">
                    {selected ? selected.name : "Select a service"}
                  </p>
                </div>
                <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-brand-50 text-brand-600">
                  <Sparkles className="h-4 w-4" />
                </span>
              </div>

              <div className="mt-4 rounded-2xl border border-dashed border-line bg-surface/60 px-4 py-5 text-center">
                <p className="font-mono text-[34px] font-semibold tracking-[0.06em] text-slate-300">
                  {selected ? `${selected.prefix}—` : "—"}
                </p>
                <p className="mt-1 text-[12px] text-slate-400">
                  {selected ? "Number assigned when you join" : "Choose a service to preview"}
                </p>
              </div>

              {selected ? (
                <div className="mt-4 space-y-2 text-[12px]">
                  <div className="flex items-center justify-between">
                    <span className="text-muted">People ahead</span>
                    <span className="font-semibold text-slate-800 tabular">{selected.waiting}</span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="text-muted">Estimated wait</span>
                    <span className="font-semibold text-slate-800 tabular">≈ {minutesLabel(selected.estimated_wait_minutes)}</span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="text-muted">Service time</span>
                    <span className="font-semibold text-slate-800 tabular">~{selected.avg_duration_minutes} min</span>
                  </div>
                </div>
              ) : null}

              <div className="mt-4 space-y-3 border-t border-line pt-4">
                <div>
                  <Label htmlFor="customerName" hint="optional">Your name</Label>
                  <Input
                    id="customerName"
                    placeholder="Amara Diallo"
                    value={name}
                    onChange={(event) => setName(event.target.value)}
                    maxLength={120}
                  />
                </div>
                <div>
                  <Label htmlFor="customerPhone" hint="optional">Phone</Label>
                  <Input
                    id="customerPhone"
                    type="tel"
                    placeholder="+1 555 0100"
                    value={phone}
                    onChange={(event) => setPhone(event.target.value)}
                    maxLength={40}
                  />
                </div>
                <p className="text-[12px] leading-relaxed text-slate-400">
                  Your name helps staff recognize you. Keep this browser or your ticket link to track your place.
                </p>
              </div>

              {selected?.allow_priority ? (
                <label className="mt-4 flex cursor-pointer items-start gap-2.5 rounded-xl border border-violet-100 bg-violet-50/60 px-3 py-2.5">
                  <input
                    type="checkbox"
                    checked={priority}
                    onChange={(event) => setPriority(event.target.checked)}
                    className="mt-0.5 h-4 w-4 rounded accent-violet-600"
                  />
                  <span>
                    <span className="block text-[12.5px] font-semibold text-violet-800">Priority access</span>
                    <span className="block text-[12px] leading-relaxed text-violet-700/70">
                      Only for pre-approved customers. Staff may verify eligibility at the counter.
                    </span>
                  </span>
                </label>
              ) : null}

              {error ? (
                <p className="mt-4 rounded-xl border border-rose-100 bg-rose-50 px-3 py-2 text-[12.5px] font-medium text-rose-700">
                  {error}
                </p>
              ) : null}

              <Button type="submit" variant="accent" size="xl" className="mt-4 w-full" disabled={joining || !selected}>
                {joining ? <LoaderCircle className="h-4 w-4 animate-spin" /> : null}
                {joining ? "Issuing ticket…" : "Join the queue"}
                {!joining && selected ? <ArrowRight className="h-4 w-4" /> : null}
              </Button>
              <p className="mt-3 text-center text-[11.5px] leading-relaxed text-slate-400">
                By joining you agree to be called at this branch. You can cancel from your ticket while waiting.
              </p>
            </div>

            <div className="mt-3 flex items-center justify-center gap-3 text-[12px] text-slate-400">
              <span className="inline-flex items-center gap-1"><Radio className="h-3 w-3" /> Live updates</span>
              <span className="h-3 w-px bg-line" />
              <span>No account needed</span>
            </div>
          </form>

          <section className="rounded-2xl border border-line bg-white p-4 shadow-card lg:col-start-1 lg:row-start-2">
            <div className="flex items-center gap-2">
              <CalendarDays className="h-4 w-4 text-slate-400" />
              <h2 className="text-[13px] font-semibold text-slate-800">Opening hours</h2>
              <span className="ml-auto text-[12px] text-slate-400">{data.organization.timezone.replace("_", " ")}</span>
            </div>
            <div className="mt-3 divide-y divide-line/70">
              {[0, 1, 2, 3, 4, 5, 6].map((weekday) => {
                const hours = data.operating_hours.find((item) => item.weekday === weekday);
                const isToday = weekday === todayIndex();
                return (
                  <div
                    key={weekday}
                    className={cn(
                      "flex items-center justify-between py-2 text-[12px]",
                      isToday ? "font-semibold text-slate-900" : "text-slate-500",
                    )}
                  >
                    <span className="flex items-center gap-2">
                      {WEEKDAYS[weekday]}
                      {isToday ? <span className="rounded-full bg-brand-50 px-1.5 py-0.5 text-[11px] font-bold uppercase tracking-wide text-brand-600">Today</span> : null}
                    </span>
                    <span className={cn(!hours || hours.is_closed ? "text-slate-400" : "")}>
                      {!hours || hours.is_closed ? "Closed" : `${hours.open_time} – ${hours.close_time}`}
                    </span>
                  </div>
                );
              })}
            </div>
          </section>
        </div>
      </main>

      <footer className="border-t border-line bg-white">
        <div className="mx-auto flex max-w-5xl flex-col items-center justify-between gap-3 px-4 py-6 text-[12px] text-slate-400 sm:flex-row sm:px-6">
          <span>Powered by SmartFlow · Queues made quiet.</span>
          <div className="flex items-center gap-4">
            <Link to={`/display/${slug}`} className="hover:text-slate-700">Display screen</Link>
            <Link to="/tickets" className="hover:text-slate-700">My tickets</Link>
          </div>
        </div>
      </footer>
    </div>
  );
}
