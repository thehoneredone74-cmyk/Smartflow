import { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import {
  ArrowRight,
  CircleCheck,
  CircleAlert,
  Inbox,
  Monitor,
  RefreshCw,
  Search,
  Timer,
  Users,
} from "lucide-react";
import { PageHeader } from "@/components/layout/PageHeader";
import { Badge, PriorityBadge, StatusBadge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardHeader } from "@/components/ui/card";
import { EmptyState, ErrorState, Skeleton, TableSkeleton } from "@/components/ui/feedback";
import { Input, Select } from "@/components/ui/input";
import { Table, TBody, Td, Th, THead, Tr } from "@/components/ui/table";
import { useOrg } from "@/hooks/useOrg";
import { api } from "@/lib/api";
import { cn, minutesLabel } from "@/lib/utils";
import type { StaffState } from "@/lib/types";

export default function LiveQueues() {
  const { org } = useOrg();
  const [serviceFilter, setServiceFilter] = useState("all");
  const [search, setSearch] = useState("");

  const query = useQuery<StaffState>({
    queryKey: ["staff-state", org?.slug],
    queryFn: () => api.get<StaffState>(`/api/orgs/${org?.slug}/staff/state`),
    enabled: Boolean(org?.slug),
    refetchInterval: 15_000,
  });

  const state = query.data;

  const services = useMemo(() => {
    if (!state) return [];
    const map = new Map<string, string>();
    state.waiting.forEach((ticket) => map.set(ticket.service_id, ticket.service));
    state.counters.forEach((counter) => counter.services.forEach((service) => map.set(service.id, service.name)));
    return Array.from(map.entries());
  }, [state]);

  const waiting = useMemo(() => {
    if (!state) return [];
    const term = search.trim().toLowerCase();
    return state.waiting.filter((ticket) => {
      if (serviceFilter !== "all" && ticket.service_id !== serviceFilter) return false;
      if (!term) return true;
      return (
        ticket.number.toLowerCase().includes(term) ||
        ticket.service.toLowerCase().includes(term) ||
        (ticket.customer_name ?? "").toLowerCase().includes(term)
      );
    });
  }, [state, serviceFilter, search]);

  if (query.isError) {
    return <ErrorState title="Live queues unavailable" message="Could not load the queue state." onRetry={() => query.refetch()} />;
  }

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Operations"
        title="Live queues"
        description="Every counter, every waiting ticket, refreshed as the queue moves."
        actions={
          <>
            <Button variant="secondary" size="md" onClick={() => query.refetch()} disabled={query.isFetching}>
              <RefreshCw className={cn("h-4 w-4", query.isFetching && "animate-spin")} />
              Refresh
            </Button>
            <a
              href={`/display/${org?.slug}`}
              target="_blank"
              rel="noreferrer"
              className="inline-flex h-10 items-center gap-2 rounded-xl bg-ink-900 px-4 text-sm font-semibold text-white shadow-sm transition hover:bg-ink-800"
            >
              <Monitor className="h-4 w-4" /> Display
            </a>
          </>
        }
      />

      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <SummaryTile
          icon={<Users className="h-4 w-4" />}
          label="Waiting now"
          value={state ? state.metrics.waiting_total : "—"}
          tone="brand"
        />
        <SummaryTile
          icon={<CircleCheck className="h-4 w-4" />}
          label="Served today"
          value={state ? state.metrics.served_today : "—"}
          tone="green"
        />
        <SummaryTile
          icon={<CircleAlert className="h-4 w-4" />}
          label="No-shows today"
          value={state ? state.metrics.no_show_today : "—"}
          tone="amber"
        />
        <SummaryTile
          icon={<Timer className="h-4 w-4" />}
          label="Avg service"
          value={state ? minutesLabel(state.metrics.avg_service_minutes) : "—"}
          tone="violet"
        />
      </div>

      {state?.next_ticket ? (
        <div className="flex flex-wrap items-center gap-4 rounded-2xl border border-brand-200 bg-brand-50/70 px-5 py-4">
          <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-white text-brand-600 shadow-sm">
            <ArrowRight className="h-4 w-4" />
          </span>
          <div className="min-w-0 flex-1">
            <p className="text-[10px] font-semibold uppercase tracking-[0.12em] text-brand-700/70">Next to be called</p>
            <p className="mt-0.5 flex flex-wrap items-center gap-2">
              <span className="font-mono text-[18px] font-semibold text-brand-900">{state.next_ticket.number}</span>
              <span className="text-[12px] text-brand-900/70">{state.next_ticket.service}</span>
              <PriorityBadge priority={state.next_ticket.priority} />
            </p>
          </div>
          <div className="text-right text-[11px] text-brand-900/60">
            <p>Waiting {minutesLabel(state.next_ticket.wait_minutes)}</p>
            {state.next_ticket.customer_name ? <p className="font-medium text-brand-900/80">{state.next_ticket.customer_name}</p> : null}
          </div>
          <Link
            to="/staff"
            className="inline-flex h-9 items-center gap-1.5 rounded-xl bg-brand-600 px-3.5 text-[12px] font-semibold text-white transition hover:bg-brand-700"
          >
            Open staff desk <ArrowRight className="h-3.5 w-3.5" />
          </Link>
        </div>
      ) : null}

      <section>
        <div className="mb-3 flex items-center justify-between">
          <h3 className="text-[13px] font-semibold text-slate-800">Counters</h3>
          <span className="text-[11px] text-slate-400">
            {state ? `${state.counters.filter((counter) => counter.is_open).length} open of ${state.counters.length}` : ""}
          </span>
        </div>
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
          {query.isLoading
            ? [0, 1, 2, 3].map((key) => <Skeleton key={key} className="h-44 rounded-2xl" />)
            : state?.counters.length === 0
              ? (
                <Card className="col-span-full">
                  <EmptyState
                    icon={<Monitor className="h-5 w-5" />}
                    title="No counters yet"
                    description="Add counters and assign services so staff can call tickets."
                    action={<Link to="/admin/counters"><Button size="sm" variant="secondary">Manage counters</Button></Link>}
                  />
                </Card>
              )
              : state?.counters.map((counter) => {
                  const current = state?.active.find((ticket) => ticket.counter_id === counter.id);
                  return (
                    <Card key={counter.id} className={cn("p-4", !counter.is_open && "opacity-75")}>
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <p className="text-[13px] font-semibold text-slate-900">{counter.name}</p>
                          <p className="mt-0.5 text-[10.5px] text-slate-400">
                            {counter.services.length} service{counter.services.length === 1 ? "" : "s"}
                          </p>
                        </div>
                        <Badge tone={counter.is_open ? "green" : "slate"} dot>
                          {counter.is_open ? "Open" : "Closed"}
                        </Badge>
                      </div>
                      <div className="mt-2 flex flex-wrap gap-1">
                        {counter.services.map((service) => (
                          <span key={service.id} className="rounded-md bg-slate-50 px-1.5 py-0.5 text-[9.5px] font-medium text-slate-500 ring-1 ring-line">
                            {service.name}
                          </span>
                        ))}
                      </div>
                      <div className="mt-4 rounded-xl border border-line bg-surface/60 p-3">
                        {current ? (
                          <>
                            <div className="flex items-center justify-between">
                              <span className="font-mono text-[18px] font-semibold text-slate-900">{current.number}</span>
                              <StatusBadge status={current.status} />
                            </div>
                            <p className="mt-1 truncate text-[10.5px] text-slate-500">
                              {current.service}
                              {current.customer_name ? ` · ${current.customer_name}` : ""}
                            </p>
                          </>
                        ) : (
                          <div className="py-1.5 text-center">
                            <p className="text-[11px] font-medium text-slate-400">{counter.is_open ? "Idle — ready for next" : "Counter closed"}</p>
                          </div>
                        )}
                      </div>
                    </Card>
                  );
                })}
        </div>
      </section>

      <Card>
        <CardHeader
          title="Waiting queue"
          description={state ? `${state.waiting.length} ticket${state.waiting.length === 1 ? "" : "s"} in line` : "Loading queue"}
          action={
            <div className="flex items-center gap-2">
              <div className="relative hidden sm:block">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
                <Input
                  value={search}
                  onChange={(event) => setSearch(event.target.value)}
                  placeholder="Search ticket or name"
                  className="h-9 w-52 pl-9 text-[12px]"
                />
              </div>
              <Select
                value={serviceFilter}
                onChange={(event) => setServiceFilter(event.target.value)}
                className="h-9 w-40 text-[12px]"
              >
                <option value="all">All services</option>
                {services.map(([id, name]) => (
                  <option key={id} value={id}>{name}</option>
                ))}
              </Select>
            </div>
          }
        />
        {query.isLoading ? (
          <div className="mt-3"><TableSkeleton rows={6} cols={5} /></div>
        ) : waiting.length === 0 ? (
          <EmptyState
            icon={<Inbox className="h-5 w-5" />}
            title={state?.waiting.length ? "No tickets match this filter" : "Queue is clear"}
            description={
              state?.waiting.length
                ? "Try another service or clear the search."
                : "Customers can join from the public link or QR code. New tickets will appear instantly."
            }
          />
        ) : (
          <Table className="mt-2">
            <THead>
              <Th>#</Th>
              <Th>Ticket</Th>
              <Th>Service</Th>
              <Th>Customer</Th>
              <Th>Waiting</Th>
              <Th>Priority</Th>
            </THead>
            <TBody>
              {waiting.map((ticket, index) => (
                <Tr key={ticket.id}>
                  <Td className="w-10 text-[11px] text-slate-400 tabular">{index + 1}</Td>
                  <Td>
                    <span className="inline-flex rounded-lg bg-slate-900 px-2 py-1 font-mono text-[11px] font-semibold text-white">
                      {ticket.number}
                    </span>
                  </Td>
                  <Td className="text-[12px]">{ticket.service}</Td>
                  <Td className="text-[12px] text-slate-500">{ticket.customer_name ?? "—"}</Td>
                  <Td className="text-[12px] tabular">{minutesLabel(ticket.wait_minutes)}</Td>
                  <Td><PriorityBadge priority={ticket.priority} /></Td>
                </Tr>
              ))}
            </TBody>
          </Table>
        )}
      </Card>
    </div>
  );
}

function SummaryTile({
  icon,
  label,
  value,
  tone,
}: {
  icon: React.ReactNode;
  label: string;
  value: React.ReactNode;
  tone: "brand" | "green" | "amber" | "violet";
}) {
  const tones = {
    brand: "bg-brand-50 text-brand-600",
    green: "bg-emerald-50 text-emerald-600",
    amber: "bg-amber-50 text-amber-600",
    violet: "bg-violet-50 text-violet-600",
  };
  return (
    <Card className="flex items-center gap-3 p-4">
      <span className={cn("flex h-9 w-9 shrink-0 items-center justify-center rounded-xl", tones[tone])}>{icon}</span>
      <div>
        <p className="text-[10.5px] font-medium text-slate-500">{label}</p>
        <p className="text-[18px] font-semibold leading-tight text-ink-900 tabular">{value}</p>
      </div>
    </Card>
  );
}
