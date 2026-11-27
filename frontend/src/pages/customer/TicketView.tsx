import { useEffect, useRef, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { QRCodeSVG } from "qrcode.react";
import {
  ArrowLeft,
  Bell,
  BellRing,
  Check,
  ChevronRight,
  CircleAlert,
  Clock,
  Copy,
  LoaderCircle,
  MapPin,
  Printer,
  RotateCcw,
  Share2,
  Sparkles,
  Ticket,
  Timer,
  Users,
  XCircle,
} from "lucide-react";
import { toast } from "sonner";
import { CustomerHeader } from "@/components/customer/CustomerHeader";
import { PriorityBadge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/dialog";
import { ErrorState, PageLoader } from "@/components/ui/feedback";
import { useSocket } from "@/hooks/useRealtime";
import { api, ApiError } from "@/lib/api";
import { removeTicket } from "@/lib/tickets";
import { cn, formatTime, minutesLabel } from "@/lib/utils";
import type { TicketSnapshot, TicketStatus } from "@/lib/types";

const STATUS_SHORT: Record<TicketStatus, string> = {
  waiting: "Waiting",
  called: "Called",
  serving: "Serving",
  completed: "Completed",
  cancelled: "Cancelled",
  no_show: "No-show",
};

const STATUS_COPY: Record<TicketStatus, { title: string; body: string }> = {
  waiting: { title: "You're in line", body: "Keep this link open. We'll update your position automatically." },
  called: { title: "It's your turn", body: "Please proceed to the counter shown on your ticket." },
  serving: { title: "You're being served", body: "Your ticket is at the counter now." },
  completed: { title: "All done", body: "Thanks for visiting. This ticket is complete." },
  cancelled: { title: "Ticket cancelled", body: "This ticket is no longer active in the queue." },
  no_show: { title: "Marked as no-show", body: "Staff closed this ticket because it was not at the counter." },
};

const STEPS: Array<{ key: TicketStatus; label: string }> = [
  { key: "waiting", label: "Joined" },
  { key: "called", label: "Called" },
  { key: "serving", label: "Serving" },
  { key: "completed", label: "Done" },
];

export default function TicketView() {
  const { token = "" } = useParams();
  const queryClient = useQueryClient();
  const [confirmCancel, setConfirmCancel] = useState(false);
  const [cancelling, setCancelling] = useState(false);
  const prevStatus = useRef<TicketStatus | null>(null);
  const prevAlmost = useRef(false);
  const prevCounter = useRef<string | null>(null);

  const query = useQuery<TicketSnapshot>({
    queryKey: ["ticket", token],
    queryFn: () => api.get<TicketSnapshot>(`/api/public/tickets/${token}`),
    refetchInterval: 20_000,
    retry: 1,
  });

  const { connected } = useSocket(token ? `/ws/ticket/${token}` : null, {
    onMessage: (message) => {
      if (message?.type === "ticket.updated" && message.ticket) {
        queryClient.setQueryData<TicketSnapshot>(["ticket", token], (old) => ({
          ...message.ticket,
          can_cancel:
            old?.can_cancel && (message.ticket.status === "waiting" || message.ticket.status === "called"),
        }));
      }
    },
  });

  const ticket = query.data;

  useEffect(() => {
    if (!ticket) return;
    document.title = `${ticket.number} · ${ticket.org.name}`;
    return () => {
      document.title = "SmartFlow — Queues Made Quiet";
    };
  }, [ticket?.number, ticket?.org.name]);

  useEffect(() => {
    if (!ticket) return;
    const status = ticket.status;
    const previous = prevStatus.current;
    const counterName = ticket.counter?.name ?? null;

    if (typeof Notification !== "undefined" && Notification.permission === "granted") {
      if (previous && previous !== status && (status === "called" || status === "serving")) {
        new Notification(status === "called" ? `Ticket ${ticket.number} called` : `Ticket ${ticket.number} is being served`, {
          body: counterName ? `Please go to ${counterName}.` : "Please proceed to the counter.",
          tag: `smartflow-${ticket.id}`,
          icon: "/favicon.png",
        });
      } else if (
        status === "waiting" &&
        ticket.almost_your_turn &&
        !prevAlmost.current &&
        (!prevCounter.current || prevCounter.current === counterName)
      ) {
        new Notification(`You're almost up — ${ticket.number}`, {
          body: `Position ${ticket.position}. Head toward the service area.`,
          tag: `smartflow-almost-${ticket.id}`,
          icon: "/favicon.png",
        });
      }
    }

    prevStatus.current = status;
    prevAlmost.current = ticket.almost_your_turn;
    prevCounter.current = counterName;
  }, [ticket?.status, ticket?.almost_your_turn, ticket?.position, ticket?.counter?.name]);

  if (query.isLoading) {
    return (
      <div className="min-h-screen bg-surface">
        <CustomerHeader />
        <PageLoader label="Finding your ticket" />
      </div>
    );
  }

  if (query.error || !ticket) {
    const notFound = query.error instanceof ApiError && query.error.status === 404;
    return (
      <div className="min-h-screen bg-surface">
        <CustomerHeader />
        <div className="mx-auto max-w-lg px-4 py-20">
          <ErrorState
            title={notFound ? "Ticket not found" : "Could not load your ticket"}
            message={
              notFound
                ? "This tracking link is invalid or no longer available. Take a new ticket from the branch page."
                : "Check your connection and try again."
            }
            onRetry={notFound ? undefined : () => query.refetch()}
          />
          <div className="mt-4 text-center">
            <Link to="/tickets" className="text-xs font-semibold text-brand-600 hover:text-brand-700">
              View saved tickets
            </Link>
          </div>
        </div>
      </div>
    );
  }

  const copy = STATUS_COPY[ticket.status];
  const active = ticket.status === "waiting" || ticket.status === "called" || ticket.status === "serving";
  const stepIndex = ticket.status === "completed" ? 3 : STEPS.findIndex((step) => step.key === ticket.status);
  const isTerminal = ticket.status === "completed" || ticket.status === "cancelled" || ticket.status === "no_show";

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(window.location.href);
      toast.success("Ticket link copied");
    } catch {
      toast.error("Could not copy the link");
    }
  };

  const handleShare = async () => {
    if (navigator.share) {
      try {
        await navigator.share({ title: `Ticket ${ticket.number}`, url: window.location.href });
      } catch {
        /* user dismissed the share sheet */
      }
    } else {
      await handleCopy();
    }
  };

  const enableAlerts = async () => {
    if (!("Notification" in window)) {
      toast.error("This browser does not support notifications");
      return;
    }
    const permission = await Notification.requestPermission();
    if (permission === "granted") toast.success("Queue alerts enabled");
    else toast.error("Notifications were not enabled");
  };

  const handleCancel = async () => {
    setCancelling(true);
    try {
      const updated = await api.post<TicketSnapshot>(`/api/public/tickets/${token}/cancel`);
      queryClient.setQueryData(["ticket", token], updated);
      removeTicket(token);
      toast.success("Ticket cancelled");
      setConfirmCancel(false);
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : "Could not cancel this ticket");
    } finally {
      setCancelling(false);
    }
  };

  const notificationSupported = typeof Notification !== "undefined";
  const alertsBlocked = !notificationSupported || Notification.permission === "denied";

  return (
    <div className="min-h-screen bg-surface">
      <div className="print:hidden">
        <CustomerHeader orgName={ticket.org.name} slug={ticket.org.slug} />
      </div>

      <main className="mx-auto w-full max-w-3xl px-4 pb-16 pt-5 sm:px-6 sm:pt-8">
        <div className="flex flex-wrap items-center justify-between gap-3 print:hidden">
          <Link
            to={`/q/${ticket.org.slug}`}
            className="inline-flex items-center gap-1.5 text-[12px] font-semibold text-slate-500 transition hover:text-slate-800"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            {ticket.org.name}
          </Link>
          <div className="flex items-center gap-2">
            <span
              className={cn(
                "inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[12px] font-semibold",
                connected ? "bg-emerald-50 text-emerald-700" : "bg-amber-50 text-amber-700",
              )}
            >
              <span className={cn("h-1.5 w-1.5 rounded-full", connected ? "animate-pulse-soft bg-emerald-500" : "bg-amber-500")} />
              {connected ? "Live tracking" : "Reconnecting"}
            </span>
            <button
              onClick={handleCopy}
              className="inline-flex items-center gap-1.5 rounded-xl border border-line bg-white px-2.5 py-1.5 text-[12px] font-semibold text-slate-600 transition hover:bg-slate-50"
            >
              <Copy className="h-3.5 w-3.5" /> Copy link
            </button>
            <button
              onClick={handleShare}
              className="inline-flex items-center gap-1.5 rounded-xl border border-line bg-white px-2.5 py-1.5 text-[12px] font-semibold text-slate-600 transition hover:bg-slate-50"
            >
              <Share2 className="h-3.5 w-3.5" /> Share
            </button>
          </div>
        </div>

        <article className="mt-4 overflow-hidden rounded-[26px] border border-line bg-white shadow-float">
          <div className="ticket-hero relative overflow-hidden bg-ink-950 px-6 py-7 text-white sm:px-8 sm:py-9">
            <div className="pointer-events-none absolute inset-0 grid-lines opacity-40" />
            <div className="print-hide pointer-events-none absolute -right-16 -top-20 h-64 w-64 rounded-full bg-coral-500/15 blur-3xl" />
            <div className="relative">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <p className="text-[11.5px] font-semibold uppercase tracking-[0.18em] text-white/35">Digital ticket</p>
                  <div className="mt-1 flex items-center gap-2.5">
                    <p className="text-[13px] font-semibold text-white/80">{ticket.service_name}</p>
                    <PriorityBadge priority={ticket.priority} />
                  </div>
                </div>
                <StatusPill status={ticket.status} />
              </div>

              <p className="mt-5 font-mono text-[64px] font-semibold leading-none tracking-[0.02em] tabular sm:text-[80px]">
                {ticket.number}
              </p>
              {ticket.customer_name ? (
                <p className="mt-2 text-[12px] text-white/40">for {ticket.customer_name}</p>
              ) : null}

              <div className="mt-7 grid grid-cols-3 divide-x divide-white/10 rounded-2xl border border-white/10 bg-white/[0.03] py-3.5">
                <div className="px-4">
                  <p className="text-[11px] font-semibold uppercase tracking-[0.12em] text-white/30">
                    {ticket.status === "waiting" ? "Position" : "Ticket state"}
                  </p>
                  <p className="mt-1 text-lg font-semibold tabular">
                    {ticket.status === "waiting" ? (ticket.position ? `#${ticket.position}` : "—") : STATUS_SHORT[ticket.status]}
                  </p>
                </div>
                <div className="px-4">
                  <p className="text-[11px] font-semibold uppercase tracking-[0.12em] text-white/30">People ahead</p>
                  <p className="mt-1 text-lg font-semibold tabular">{ticket.status === "waiting" ? ticket.people_ahead : "—"}</p>
                </div>
                <div className="px-4">
                  <p className="text-[11px] font-semibold uppercase tracking-[0.12em] text-white/30">
                    {ticket.counter ? "Counter" : "Est. wait"}
                  </p>
                  <p className="mt-1 truncate text-lg font-semibold tabular">
                    {ticket.counter
                      ? ticket.counter.name
                      : ticket.status === "waiting"
                        ? minutesLabel(ticket.estimated_wait_minutes)
                        : "—"}
                  </p>
                </div>
              </div>

              {ticket.almost_your_turn && active ? (
                <div className="mt-4 flex items-center gap-2.5 rounded-xl border border-amber-400/20 bg-amber-400/10 px-3.5 py-2.5">
                  <BellRing className="h-4 w-4 shrink-0 animate-pulse-soft text-amber-300" />
                  <p className="text-[12px] font-medium text-amber-100">
                    You're almost up. Please stay close to the service area.
                  </p>
                </div>
              ) : null}
            </div>
          </div>

          <div className="grid gap-6 p-6 sm:grid-cols-[1fr_auto] sm:p-8">
            <div className="min-w-0">
              <h1 className="text-[20px] font-semibold tracking-tight text-ink-900">{copy.title}</h1>
              <p className="mt-1 max-w-sm text-[12.5px] leading-relaxed text-muted">{copy.body}</p>

              {ticket.counter && (ticket.status === "called" || ticket.status === "serving") ? (
                <div className="mt-4 inline-flex items-center gap-2 rounded-xl bg-emerald-50 px-3.5 py-2.5 ring-1 ring-emerald-100">
                  <MapPin className="h-4 w-4 text-emerald-600" />
                  <span className="text-[12px] font-semibold text-emerald-800">Go to {ticket.counter.name}</span>
                </div>
              ) : null}

              <div className="mt-6">
                <div className="flex items-center">
                  {STEPS.map((step, index) => {
                    const done = stepIndex >= 0 && index < stepIndex;
                    const current = stepIndex === index;
                    const dead = ticket.status === "cancelled" || ticket.status === "no_show";
                    return (
                      <div key={step.key} className={cn("flex flex-1 items-center", index === STEPS.length - 1 && "flex-none")}>
                        <div className="flex flex-col items-center gap-1.5">
                          <span
                            className={cn(
                              "flex h-6 w-6 items-center justify-center rounded-full border text-[11.5px] font-semibold transition",
                              dead
                                ? "border-slate-200 bg-slate-50 text-slate-300"
                                : done
                                  ? "border-emerald-500 bg-emerald-500 text-white"
                                  : current
                                    ? "border-coral-500 bg-coral-500 text-white shadow-[0_0_0_4px_rgba(234,90,56,0.14)]"
                                    : "border-slate-200 bg-white text-slate-300",
                            )}
                          >
                            {done ? <Check className="h-3 w-3" /> : index + 1}
                          </span>
                          <span className={cn("text-[11px] font-medium", current ? "text-slate-800" : "text-slate-400")}>
                            {step.label}
                          </span>
                        </div>
                        {index < STEPS.length - 1 ? (
                          <div className={cn("mx-2 mb-5 h-px flex-1", done ? "bg-emerald-300" : "bg-line")} />
                        ) : null}
                      </div>
                    );
                  })}
                </div>
              </div>

              <div className="mt-6 grid grid-cols-2 gap-x-4 gap-y-2.5 border-t border-line pt-4 text-[12.5px]">
                <MetaRow icon={<Clock className="h-3.5 w-3.5" />} label="Joined" value={formatTime(ticket.created_at)} />
                <MetaRow icon={<Timer className="h-3.5 w-3.5" />} label="Waiting" value={minutesLabel(ticket.waiting_minutes)} />
                <MetaRow icon={<Users className="h-3.5 w-3.5" />} label="Service" value={ticket.service_name} />
                <MetaRow icon={<Ticket className="h-3.5 w-3.5" />} label="TZ" value={ticket.org.timezone.replace("_", " ")} />
              </div>

              {active && notificationSupported && Notification.permission !== "granted" ? (
                <div className="mt-5 flex items-start gap-3 rounded-xl border border-line bg-surface/70 px-3.5 py-3 print:hidden">
                  <Bell className="mt-0.5 h-4 w-4 shrink-0 text-slate-400" />
                  <div className="min-w-0 flex-1">
                    <p className="text-[12.5px] font-semibold text-slate-700">Get alerted when it's your turn</p>
                    <p className="mt-0.5 text-[12px] leading-relaxed text-muted">
                      {alertsBlocked
                        ? "Notifications are blocked in this browser. Keep this page open to watch your position."
                        : "Allow browser notifications for this ticket. No phone number required."}
                    </p>
                  </div>
                  {!alertsBlocked ? (
                    <button onClick={enableAlerts} className="shrink-0 rounded-lg bg-white px-2.5 py-1.5 text-[12px] font-semibold text-brand-600 shadow-xs ring-1 ring-line hover:bg-brand-50">
                      Enable
                    </button>
                  ) : null}
                </div>
              ) : null}
            </div>

            <div className="flex flex-col items-center gap-3 sm:w-[168px]">
              <div className="rounded-2xl border border-line bg-white p-3 shadow-card">
                <QRCodeSVG value={window.location.href} size={128} bgColor="#fffdf7" fgColor="#0a1322" level="M" />
              </div>
              <p className="max-w-[160px] text-center text-[11.5px] leading-relaxed text-slate-400">
                Scan to reopen this ticket on another device
              </p>
              <button
                onClick={() => window.print()}
                className="inline-flex items-center gap-1.5 rounded-xl border border-line bg-white px-3 py-2 text-[12px] font-semibold text-slate-600 transition hover:bg-slate-50 print:hidden"
              >
                <Printer className="h-3.5 w-3.5" /> Print ticket
              </button>
            </div>
          </div>
        </article>

        <div className="mt-4 flex flex-col items-center justify-between gap-3 rounded-2xl border border-line bg-white px-5 py-4 shadow-card sm:flex-row print:hidden">
          <div className="flex items-center gap-2 text-[12.5px] text-muted">
            <Sparkles className="h-4 w-4 text-coral-500" />
            {isTerminal
              ? "This ticket is closed. You can take a new one whenever you need."
              : "Your position updates automatically — no need to refresh."}
          </div>
          <div className="flex items-center gap-2">
            {isTerminal ? (
              <Link to={`/q/${ticket.org.slug}`}>
                <Button size="sm" variant="secondary">
                  <RotateCcw className="h-3.5 w-3.5" /> Take another ticket
                </Button>
              </Link>
            ) : null}
            {ticket.can_cancel ? (
              <Button size="sm" variant="ghost" className="text-rose-600 hover:bg-rose-50" onClick={() => setConfirmCancel(true)}>
                <XCircle className="h-3.5 w-3.5" /> Cancel ticket
              </Button>
            ) : null}
          </div>
        </div>

        <div className="mt-5 flex items-center justify-center gap-2 text-[12px] text-slate-400 print:hidden">
          <span>Keep this link private — anyone with it can view your ticket.</span>
          <Link to="/tickets" className="inline-flex items-center gap-0.5 font-semibold text-slate-500 hover:text-slate-800">
            My tickets <ChevronRight className="h-3 w-3" />
          </Link>
        </div>
      </main>

      <ConfirmDialog
        open={confirmCancel}
        onOpenChange={setConfirmCancel}
        title="Cancel this ticket?"
        description={
          <>
            Ticket <span className="font-semibold text-slate-800">{ticket.number}</span> will leave the queue and
            cannot be restored. You can take a new ticket at any time.
          </>
        }
        confirmLabel="Cancel ticket"
        cancelLabel="Keep waiting"
        destructive
        loading={cancelling}
        onConfirm={handleCancel}
      />
    </div>
  );
}

function StatusPill({ status }: { status: TicketStatus }) {
  const styles: Record<TicketStatus, string> = {
    waiting: "bg-brand-400/10 text-brand-200 ring-brand-300/20",
    called: "bg-amber-400/10 text-amber-200 ring-amber-300/20",
    serving: "bg-emerald-400/10 text-emerald-200 ring-emerald-300/20",
    completed: "bg-white/10 text-white/60 ring-white/15",
    cancelled: "bg-rose-400/10 text-rose-200 ring-rose-300/20",
    no_show: "bg-orange-400/10 text-orange-200 ring-orange-300/20",
  };
  const labels: Record<TicketStatus, string> = {
    waiting: "Waiting",
    called: "Called",
    serving: "Serving",
    completed: "Completed",
    cancelled: "Cancelled",
    no_show: "No show",
  };
  return (
    <span className={cn("inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[11.5px] font-semibold ring-1 ring-inset", styles[status])}>
      <span className="h-1.5 w-1.5 rounded-full bg-current" />
      {labels[status]}
    </span>
  );
}

function MetaRow({ icon, label, value }: { icon: React.ReactNode; label: string; value: string }) {
  return (
    <div className="flex items-center gap-1.5 text-slate-400">
      {icon}
      <span className="truncate">{label}:</span>
      <span className="truncate font-medium text-slate-700">{value}</span>
    </div>
  );
}
