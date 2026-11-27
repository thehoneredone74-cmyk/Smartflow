import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  ArrowRight,
  CircleCheckBig,
  Clock,
  History,
  LoaderCircle,
  MoveRight,
  Search,
  Timer,
  TriangleAlert,
  UserRound,
  Users,
} from "lucide-react";
import { toast } from "sonner";
import { PageHeader } from "@/components/layout/PageHeader";
import { Badge, PriorityBadge, StatusBadge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { ConfirmDialog, Modal } from "@/components/ui/dialog";
import { EmptyState, ErrorState, Skeleton } from "@/components/ui/feedback";
import { Field, Input, Select, Textarea } from "@/components/ui/input";
import { StatCard } from "@/components/ui/stat-card";
import { Table, TBody, Td, Th, THead, Tr } from "@/components/ui/table";
import { useAuth } from "@/hooks/useAuth";
import { useOrg } from "@/hooks/useOrg";
import { api, ApiError } from "@/lib/api";
import { cn, formatTime, minutesLabel } from "@/lib/utils";
import type { StaffState, StaffTicketRow } from "@/lib/types";

export default function StaffDesk() {
  const { org } = useOrg();
  const { me } = useAuth();
  const queryClient = useQueryClient();

  const state = useQuery<StaffState>({
    queryKey: ["staff-state", org?.slug],
    queryFn: () => api.get<StaffState>(`/api/orgs/${org?.slug}/staff/state`),
    enabled: Boolean(org?.slug),
    refetchInterval: 20_000,
  });

  const storageKey = `smartflow.counter:${org?.slug ?? ""}:${me?.user.id ?? ""}`;
  const [counterId, setCounterId] = useState<string | null>(null);
  const [serviceFilter, setServiceFilter] = useState("");
  const [search, setSearch] = useState("");
  const [calling, setCalling] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [skipTicket, setSkipTicket] = useState<StaffTicketRow | null>(null);
  const [skipReason, setSkipReason] = useState("");
  const [cancelTicket, setCancelTicket] = useState<StaffTicketRow | null>(null);
  const [transferTicket, setTransferTicket] = useState<StaffTicketRow | null>(null);
  const [transferServiceId, setTransferServiceId] = useState("");

  const counters = state.data?.counters ?? [];

  useEffect(() => {
    if (!counters.length) return;
    setCounterId((current) => {
      if (current && counters.some((counter) => counter.id === current)) return current;
      try {
        const stored = window.localStorage.getItem(storageKey);
        if (stored && counters.some((counter) => counter.id === stored)) return stored;
      } catch {
        /* storage unavailable */
      }
      return counters[0].id;
    });
  }, [counters, storageKey]);

  useEffect(() => {
    if (!counterId) return;
    try {
      window.localStorage.setItem(storageKey, counterId);
    } catch {
      /* storage unavailable */
    }
    setServiceFilter("");
  }, [counterId, storageKey]);

  useEffect(() => {
    setTransferServiceId("");
  }, [transferTicket?.id]);

  const counter = counters.find((item) => item.id === counterId) ?? null;
  const activeHere = (state.data?.active ?? []).filter((ticket) => ticket.counter_id === counterId);
  const counterServiceIds = new Set((counter?.services ?? []).map((service) => service.id));

  const filteredWaiting = useMemo(() => {
    const rows = (state.data?.waiting ?? []).filter(
      (row) => counterServiceIds.size === 0 || counterServiceIds.has(row.service_id),
    );
    const query = search.trim().toLowerCase();
    if (!query) return rows;
    return rows.filter((row) =>
      [row.number, row.service, row.customer_name ?? ""].join(" ").toLowerCase().includes(query),
    );
  }, [state.data?.waiting, search, counterId]);

  const refresh = () => {
    queryClient.invalidateQueries({ queryKey: ["staff-state"] });
    queryClient.invalidateQueries({ queryKey: ["staff-history"] });
    queryClient.invalidateQueries({ queryKey: ["admin-queues"] });
  };

  const callNext = async () => {
    if (!counter) return;
    setCalling(true);
    try {
      const result = await api.post<{ ticket: { number: string; customer_name: string | null } }>(
        `/api/orgs/${org?.slug}/staff/call-next`,
        { counter_id: counter.id, service_id: serviceFilter || null },
      );
      toast.success(`Now calling ${result.ticket.number}`, {
        description: result.ticket.customer_name ?? "Next customer in line",
      });
      refresh();
    } catch (error) {
      toast.error(error instanceof ApiError ? error.message : "Could not call the next ticket.");
    } finally {
      setCalling(false);
    }
  };

  const runAction = async (
    ticket: StaffTicketRow,
    action: "recall" | "start" | "complete" | "skip" | "cancel",
    body?: Record<string, unknown>,
  ): Promise<boolean> => {
    setBusy(`${action}:${ticket.id}`);
    try {
      await api.post(`/api/orgs/${org?.slug}/staff/tickets/${ticket.id}/${action}`, body);
      const messages: Record<typeof action, string> = {
        recall: `${ticket.number} recalled`,
        start: `Serving ${ticket.number}`,
        complete: `${ticket.number} completed`,
        skip: `${ticket.number} marked as no-show`,
        cancel: `${ticket.number} cancelled`,
      };
      toast.success(messages[action]);
      refresh();
      return true;
    } catch (error) {
      toast.error(error instanceof ApiError ? error.message : "That action could not be completed.");
      return false;
    } finally {
      setBusy(null);
    }
  };

  const transfer = async () => {
    if (!transferTicket || !transferServiceId) return;
    setBusy(`transfer:${transferTicket.id}`);
    try {
      await api.post(`/api/orgs/${org?.slug}/staff/tickets/${transferTicket.id}/transfer`, {
        service_id: transferServiceId,
      });
      toast.success(`${transferTicket.number} transferred`);
      setTransferTicket(null);
      refresh();
    } catch (error) {
      toast.error(error instanceof ApiError ? error.message : "Could not transfer this ticket.");
    } finally {
      setBusy(null);
    }
  };

  if (state.isError) {
    return (
      <ErrorState
        title="Live desk unavailable"
        message="Could not load the live queue."
        onRetry={() => state.refetch()}
      />
    );
  }

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Staff"
        title="Live desk"
        description={
          counter
            ? `You are working ${counter.name}. Counters and queues update live as tickets move.`
            : "Pick a counter to begin calling customers."
        }
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <a
              href="/staff/history"
              className="inline-flex h-10 items-center gap-2 rounded-xl border border-line bg-white px-3.5 text-sm font-semibold text-slate-600 shadow-sm transition hover:bg-slate-50"
            >
              <History className="h-4 w-4 text-slate-400" /> My history
            </a>
            <Button variant="accent" size="lg" onClick={callNext} disabled={!counter || calling} className="min-w-44">
              {calling ? <LoaderCircle className="h-4 w-4 animate-spin" /> : <ArrowRight className="h-4 w-4" />}
              Call next
            </Button>
          </div>
        }
      />

      {!state.isLoading && !counters.length ? (
        <Card>
          <EmptyState
            icon={<UserRound className="h-5 w-5" />}
            title="No counters assigned"
            description="Your account is active, but an administrator has not assigned a counter to you yet. Ask them to assign one under Employees."
          />
        </Card>
      ) : (
        <>
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <StatCard label="Waiting now" value={state.data?.metrics.waiting_total ?? 0} icon={<Users className="h-4 w-4" />} loading={state.isLoading} hint="across your services" />
            <StatCard label="Served today" value={state.data?.metrics.served_today ?? 0} icon={<CircleCheckBig className="h-4 w-4" />} loading={state.isLoading} accent="green" hint="completed by you" />
            <StatCard label="No-shows" value={state.data?.metrics.no_show_today ?? 0} icon={<TriangleAlert className="h-4 w-4" />} loading={state.isLoading} accent="amber" hint="today" />
            <StatCard label="Avg. service" value={minutesLabel(state.data?.metrics.avg_service_minutes ?? 0)} icon={<Timer className="h-4 w-4" />} loading={state.isLoading} accent="violet" hint="your completed tickets" />
          </div>

          <div className="grid gap-4 lg:grid-cols-[1.05fr_1fr]">
            <Card className="overflow-hidden">
              <CardHeader
                title="Your counter"
                description={counter ? counter.name : "No counter selected"}
                action={
                  <Select
                    value={counterId ?? ""}
                    onChange={(event) => setCounterId(event.target.value)}
                    className="h-9 w-44 text-xs"
                  >
                    {counters.map((item) => (
                      <option key={item.id} value={item.id}>
                        {item.name}
                      </option>
                    ))}
                  </Select>
                }
              />
              <div className="px-5 pb-5 pt-2">
                {!counter ? (
                  <Skeleton className="h-64 rounded-2xl" />
                ) : (
                  <>
                    <div className="mb-3 flex items-center justify-between gap-3">
                      <p className="text-[12px] font-medium text-slate-400">Next ticket service</p>
                      <Select
                        value={serviceFilter}
                        onChange={(event) => setServiceFilter(event.target.value)}
                        className="h-8 w-48 text-[12.5px]"
                      >
                        <option value="">Any service</option>
                        {counter.services.map((service) => (
                          <option key={service.id} value={service.id}>
                            {service.name}
                          </option>
                        ))}
                      </Select>
                    </div>

                    {activeHere.length ? (
                      <div className="space-y-3">
                        {activeHere.map((ticket) => {
                          const pending = (action: string) => busy === `${action}:${ticket.id}`;
                          return (
                            <div key={ticket.id} className="rounded-2xl bg-ink-950 p-5 text-white">
                              <div className="flex items-start justify-between gap-3">
                                <div>
                                  <div className="flex items-center gap-2">
                                    <StatusBadge status={ticket.status} />
                                    <PriorityBadge priority={ticket.priority} />
                                  </div>
                                  <p className="mt-3 font-mono text-5xl font-semibold leading-none tracking-tight tabular">{ticket.number}</p>
                                  <p className="mt-2 text-[12.5px] font-medium text-white/70">{ticket.service}</p>
                                  <p className="mt-0.5 text-[12px] text-white/40">
                                    {ticket.customer_name || "Walk-in customer"} · waited {minutesLabel(ticket.wait_minutes)}
                                  </p>
                                </div>
                                <div className="text-right">
                                  <p className="text-[11.5px] uppercase tracking-wider text-white/40">Counter</p>
                                  <p className="mt-1 text-sm font-semibold">{ticket.counter}</p>
                                  <p className="mt-3 text-[11.5px] text-white/40">
                                    {ticket.status === "called" ? "Waiting for customer" : "In service"}
                                  </p>
                                </div>
                              </div>

                              <div className="mt-5 flex flex-wrap gap-2 border-t border-white/10 pt-4">
                                {ticket.status === "called" ? (
                                  <>
                                    <Button
                                      variant="secondary"
                                      size="md"
                                      onClick={() => runAction(ticket, "recall")}
                                      disabled={Boolean(busy)}
                                      className="bg-white/10 text-white ring-white/15 hover:bg-white/15"
                                    >
                                      {pending("recall") ? <LoaderCircle className="h-3.5 w-3.5 animate-spin" /> : <MoveRight className="h-3.5 w-3.5" />}
                                      Recall
                                    </Button>
                                    <Button
                                      size="md"
                                      onClick={() => runAction(ticket, "start")}
                                      disabled={Boolean(busy)}
                                      className="bg-emerald-500 hover:bg-emerald-600"
                                    >
                                      {pending("start") ? <LoaderCircle className="h-3.5 w-3.5 animate-spin" /> : <CircleCheckBig className="h-3.5 w-3.5" />}
                                      Start serving
                                    </Button>
                                  </>
                                ) : (
                                  <Button
                                    size="md"
                                    onClick={() => runAction(ticket, "complete")}
                                    disabled={Boolean(busy)}
                                    className="bg-emerald-500 hover:bg-emerald-600"
                                  >
                                    {pending("complete") ? <LoaderCircle className="h-3.5 w-3.5 animate-spin" /> : <CircleCheckBig className="h-3.5 w-3.5" />}
                                    Complete service
                                  </Button>
                                )}
                                <Button
                                  variant="ghost"
                                  size="sm"
                                  onClick={() => {
                                    setSkipReason("");
                                    setSkipTicket(ticket);
                                  }}
                                  disabled={Boolean(busy)}
                                  className="text-white/60 hover:bg-white/10 hover:text-white"
                                >
                                  No show
                                </Button>
                                <Button
                                  variant="ghost"
                                  size="sm"
                                  onClick={() => {
                                    setTransferServiceId("");
                                    setTransferTicket(ticket);
                                  }}
                                  disabled={Boolean(busy)}
                                  className="text-white/60 hover:bg-white/10 hover:text-white"
                                >
                                  Transfer
                                </Button>
                                <button
                                  onClick={() => setCancelTicket(ticket)}
                                  disabled={Boolean(busy)}
                                  className="ml-auto rounded-lg px-2 py-1 text-[12px] font-semibold text-rose-300/80 transition hover:bg-rose-500/10 hover:text-rose-200 disabled:opacity-50"
                                >
                                  Cancel ticket
                                </button>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    ) : (
                      <div className="rounded-2xl border border-dashed border-line bg-surface/50 px-5 py-12 text-center">
                        <span className="mx-auto flex h-11 w-11 items-center justify-center rounded-2xl bg-white text-brand-600 shadow-sm ring-1 ring-line">
                          <ArrowRight className="h-5 w-5" />
                        </span>
                        <p className="mt-4 text-[13.5px] font-semibold text-slate-800">Desk is clear</p>
                        <p className="mx-auto mt-1 max-w-xs text-[12.5px] leading-relaxed text-slate-400">
                          {state.data?.metrics.waiting_total
                            ? `${state.data.metrics.waiting_total} customer${state.data.metrics.waiting_total === 1 ? "" : "s"} waiting across your services.`
                            : "No one is waiting. The next ticket will appear here the moment it's taken."}
                        </p>
                        <Button variant="accent" onClick={callNext} disabled={!counter || calling} className="mt-4">
                          {calling ? <LoaderCircle className="h-4 w-4 animate-spin" /> : <ArrowRight className="h-4 w-4" />}
                          Call next customer
                        </Button>
                      </div>
                    )}
                  </>
                )}
              </div>
            </Card>

            <Card className="overflow-hidden">
              <CardHeader
                title="Waiting queue"
                description={counter ? `Waiting for ${counter.services.map((service) => service.name).join(", ") || "this counter"}` : "Select a counter"}
                action={<Badge tone="brand">{filteredWaiting.length} waiting</Badge>}
              />
              <div className="px-5 pb-2 pt-2">
                <div className="relative">
                  <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
                  <Input
                    value={search}
                    onChange={(event) => setSearch(event.target.value)}
                    placeholder="Search number, service or customer"
                    className="h-9 pl-9 text-[12px]"
                  />
                </div>
              </div>
              {state.isLoading ? (
                <div className="space-y-2 p-4">
                  {[0, 1, 2, 3].map((row) => <Skeleton key={row} className="h-10 w-full" />)}
                </div>
              ) : filteredWaiting.length ? (
                <div className="max-h-[430px] overflow-y-auto">
                  <Table>
                    <THead>
                      <Th>Ticket</Th>
                      <Th>Service</Th>
                      <Th align="right">Waited</Th>
                    </THead>
                    <TBody>
                      {filteredWaiting.map((row) => (
                        <Tr key={row.id} className={cn(filteredWaiting[0]?.id === row.id && "bg-brand-50/40")}>
                          <Td>
                            <div className="flex items-center gap-2">
                              <span className="font-mono text-[12px] font-semibold text-slate-800">{row.number}</span>
                              <PriorityBadge priority={row.priority} />
                            </div>
                            <p className="mt-0.5 text-[11.5px] text-slate-400">
                              {row.customer_name || "Walk-in"}
                              {filteredWaiting[0]?.id === row.id ? " · next up" : ""}
                            </p>
                          </Td>
                          <Td>
                            <p className="text-[12.5px] text-slate-600">{row.service}</p>
                          </Td>
                          <Td align="right">
                            <p className={cn("text-[12.5px] font-medium", row.wait_minutes >= 20 ? "text-amber-600" : "text-slate-500")}>
                              {minutesLabel(row.wait_minutes)}
                            </p>
                            <p className="text-[11px] text-slate-400">{formatTime(row.created_at)}</p>
                          </Td>
                        </Tr>
                      ))}
                    </TBody>
                  </Table>
                </div>
              ) : (
                <EmptyState
                  icon={<Clock className="h-5 w-5" />}
                  title={search ? "No matching tickets" : "The queue is empty"}
                  description={search ? "Try a different number or name." : "New tickets will show up here in real time."}
                />
              )}
              <div className="flex items-center justify-between gap-2 border-t border-line px-5 py-3 text-[12px] text-slate-400">
                <span>Priority tickets are called first, then first-come-first-served.</span>
                <Link to="/staff/history" className="font-semibold text-brand-600 hover:text-brand-700">
                  History
                </Link>
              </div>
            </Card>
          </div>
        </>
      )}

      <Modal
        open={Boolean(skipTicket)}
        onOpenChange={(open) => !open && setSkipTicket(null)}
        title={`Mark ${skipTicket?.number ?? ""} as no-show?`}
        description="The ticket will be closed and the customer will lose their place in the queue."
        size="sm"
        footer={
          <>
            <Button variant="secondary" onClick={() => setSkipTicket(null)} disabled={Boolean(busy)}>
              Keep waiting
            </Button>
            <Button
              variant="danger"
              onClick={async () => {
                if (!skipTicket) return;
                const ok = await runAction(skipTicket, "skip", { reason: skipReason.trim() || "skipped" });
                if (ok) setSkipTicket(null);
              }}
              disabled={Boolean(busy)}
            >
              {busy?.startsWith("skip:") ? <LoaderCircle className="h-4 w-4 animate-spin" /> : null}
              Mark no-show
            </Button>
          </>
        }
      >
        <Field label="Reason" hint="optional, recorded in the audit log">
          <Textarea
            value={skipReason}
            onChange={(event) => setSkipReason(event.target.value)}
            placeholder="Did not respond after three calls"
            maxLength={300}
          />
        </Field>
      </Modal>

      <Modal
        open={Boolean(transferTicket)}
        onOpenChange={(open) => !open && setTransferTicket(null)}
        title={`Transfer ${transferTicket?.number ?? ""}`}
        description="The ticket returns to the waiting queue for the selected service."
        size="sm"
        footer={
          <>
            <Button variant="secondary" onClick={() => setTransferTicket(null)} disabled={Boolean(busy)}>
              Cancel
            </Button>
            <Button onClick={transfer} disabled={!transferServiceId || Boolean(busy)}>
              {busy?.startsWith("transfer:") ? <LoaderCircle className="h-4 w-4 animate-spin" /> : <MoveRight className="h-4 w-4" />}
              Transfer ticket
            </Button>
          </>
        }
      >
        <Field label="Transfer to service">
          <Select value={transferServiceId} onChange={(event) => setTransferServiceId(event.target.value)}>
            <option value="">Choose a service…</option>
            {(counter?.services ?? [])
              .filter((service) => service.name !== transferTicket?.service)
              .map((service) => (
                <option key={service.id} value={service.id}>
                  {service.name}
                </option>
              ))}
          </Select>
        </Field>
        {counter && counter.services.length < 2 ? (
          <p className="mt-3 rounded-xl bg-amber-50 px-3 py-2 text-[12px] text-amber-700">
            This counter only serves one service. Add another service to the counter to enable transfers.
          </p>
        ) : null}
      </Modal>

      <ConfirmDialog
        open={Boolean(cancelTicket)}
        onOpenChange={(open) => !open && setCancelTicket(null)}
        title={`Cancel ${cancelTicket?.number ?? "this ticket"}?`}
        description="The customer will be removed from the queue. This cannot be undone; they will need a new ticket."
        confirmLabel="Cancel ticket"
        destructive
        loading={Boolean(busy)}
        onConfirm={async () => {
          if (!cancelTicket) return;
          const ok = await runAction(cancelTicket, "cancel");
          if (ok) setCancelTicket(null);
        }}
      />
    </div>
  );
}
