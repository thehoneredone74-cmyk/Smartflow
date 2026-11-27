import { Link } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import {
  ArrowRight,
  ChartNoAxesCombined,
  CircleCheck,
  Clock,
  ExternalLink,
  ListOrdered,
  Monitor,
  Radio,
  Ticket,
  Timer,
  Users,
} from "lucide-react";
import { HourlyChart, PeakHeatmap, ServiceDonut, ServicePerformanceBars } from "@/components/charts";
import { PageHeader } from "@/components/layout/PageHeader";
import { PriorityBadge, StatusBadge } from "@/components/ui/badge";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { EmptyState, ErrorState, Skeleton, TableSkeleton } from "@/components/ui/feedback";
import { StatCard } from "@/components/ui/stat-card";
import { Table, TBody, Td, Th, THead, Tr } from "@/components/ui/table";
import { useAuth } from "@/hooks/useAuth";
import { useOrg } from "@/hooks/useOrg";
import { api } from "@/lib/api";
import { actionLabels, greeting, minutesLabel, timeAgo, todayLabel } from "@/lib/utils";
import type { Dashboard } from "@/lib/types";

export default function AdminDashboard() {
  const { me } = useAuth();
  const { org } = useOrg();

  const query = useQuery<Dashboard>({
    queryKey: ["dashboard", org?.slug],
    queryFn: () => api.get<Dashboard>(`/api/orgs/${org?.slug}/dashboard?days=1`),
    enabled: Boolean(org?.slug),
    refetchInterval: 30_000,
  });

  const data = query.data;
  const loading = query.isLoading;
  const firstName = me?.user.full_name.split(" ")[0] ?? "";

  if (query.isError) {
    return <ErrorState title="Dashboard unavailable" message="Could not load today's queue data." onRetry={() => query.refetch()} />;
  }

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow={`Today · ${todayLabel()}`}
        title={`${greeting()}, ${firstName}`}
        description={
          data
            ? `${data.metrics.waiting_now} people are waiting right now · ${data.metrics.active_counters} of ${data.metrics.total_counters} counters open.`
            : "A live pulse of today's service floor."
        }
        actions={
          <>
            <a
              href={`/display/${org?.slug}`}
              target="_blank"
              rel="noreferrer"
              className="inline-flex h-10 items-center gap-2 rounded-xl border border-line bg-white px-4 text-sm font-semibold text-slate-700 shadow-sm transition hover:bg-slate-50"
            >
              <Monitor className="h-4 w-4 text-slate-400" />
              Display
              <ExternalLink className="h-3 w-3 text-slate-300" />
            </a>
            <Link
              to="/admin/analytics"
              className="inline-flex h-10 items-center gap-2 rounded-xl bg-ink-900 px-4 text-sm font-semibold text-white shadow-sm transition hover:bg-ink-800"
            >
              <ChartNoAxesCombined className="h-4 w-4" />
              Analytics
            </Link>
          </>
        }
      />

      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard
          label="Tickets today"
          value={data ? data.metrics.tokens_today.toLocaleString() : "—"}
          icon={<Ticket className="h-4 w-4" />}
          delta={data?.deltas.tokens ?? null}
          loading={loading}
        />
        <StatCard
          label="Served today"
          value={data ? data.metrics.served_today.toLocaleString() : "—"}
          icon={<CircleCheck className="h-4 w-4" />}
          delta={data?.deltas.served ?? null}
          loading={loading}
          accent="green"
        />
        <StatCard
          label="Waiting now"
          value={data ? data.metrics.waiting_now.toLocaleString() : "—"}
          icon={<Users className="h-4 w-4" />}
          hint={data ? `Peak today ${data.metrics.peak_queue}` : undefined}
          loading={loading}
          accent="amber"
        />
        <StatCard
          label="Average wait"
          value={data ? minutesLabel(data.metrics.avg_wait_minutes) : "—"}
          icon={<Timer className="h-4 w-4" />}
          hint={data ? `${minutesLabel(data.metrics.avg_service_minutes)} average service` : undefined}
          loading={loading}
          accent="violet"
        />
      </div>

      <div className="grid gap-4 xl:grid-cols-[1.55fr_1fr]">
        <Card>
          <CardHeader
            title="Ticket flow today"
            description="Tickets issued and served, by hour"
            action={
              <div className="flex items-center gap-3 text-[12px] text-slate-500">
                <span className="inline-flex items-center gap-1.5"><span className="h-2 w-2 rounded-full bg-brand-500" /> Issued</span>
                <span className="inline-flex items-center gap-1.5"><span className="h-2 w-2 rounded-full bg-emerald-500" /> Served</span>
              </div>
            }
          />
          <CardBody className="pt-3">
            {loading ? <Skeleton className="h-[230px] w-full" /> : <HourlyChart data={data?.hourly ?? []} />}
          </CardBody>
        </Card>

        <Card>
          <CardHeader title="Service mix" description="Today's tickets by service" />
          <CardBody className="pt-4">
            {loading ? (
              <Skeleton className="h-[180px] w-full" />
            ) : (
              <ServiceDonut data={data?.service_distribution ?? []} total={data?.metrics.tokens_today ?? 0} />
            )}
          </CardBody>
        </Card>
      </div>

      <div className="grid gap-4 xl:grid-cols-[1.55fr_1fr]">
        <Card>
          <CardHeader
            title="Live queue"
            description="Next people in line, priority first"
            action={
              <Link to="/admin/queues" className="inline-flex items-center gap-1 text-[12px] font-semibold text-brand-600 hover:text-brand-700">
                Manage queue <ArrowRight className="h-3 w-3" />
              </Link>
            }
          />
          {loading ? (
            <div className="mt-3"><TableSkeleton rows={5} cols={5} /></div>
          ) : data && data.live_queue.length > 0 ? (
            <Table className="mt-2">
              <THead>
                <Th>Ticket</Th>
                <Th>Service</Th>
                <Th>Waiting</Th>
                <Th>Priority</Th>
                <Th align="right">Status</Th>
              </THead>
              <TBody>
                {data.live_queue.map((ticket) => (
                  <Tr key={ticket.id}>
                    <Td>
                      <span className="inline-flex rounded-lg bg-slate-900 px-2 py-1 font-mono text-[12px] font-semibold text-white">
                        {ticket.number}
                      </span>
                    </Td>
                    <Td className="text-[12px]">{ticket.service}</Td>
                    <Td className="text-[12px] text-slate-500 tabular">{minutesLabel(ticket.wait_minutes)}</Td>
                    <Td><PriorityBadge priority={ticket.priority} /></Td>
                    <Td align="right"><StatusBadge status={ticket.status} /></Td>
                  </Tr>
                ))}
              </TBody>
            </Table>
          ) : (
            <EmptyState
              icon={<ListOrdered className="h-5 w-5" />}
              title="The queue is clear"
              description="New tickets will appear here the moment a customer joins."
            />
          )}
        </Card>

        <div className="space-y-4">
          <Card>
            <CardHeader title="Service performance" description="Served vs waiting today" />
            <CardBody className="pt-4">
              {loading ? <Skeleton className="h-40 w-full" /> : <ServicePerformanceBars data={data?.services ?? []} />}
            </CardBody>
          </Card>

          <Card>
            <CardHeader title="Today at a glance" />
            <CardBody className="space-y-3 pt-4">
              {loading || !data ? (
                <Skeleton className="h-28 w-full" />
              ) : (
                <>
                  <div>
                    <div className="flex items-center justify-between text-[12.5px]">
                      <span className="text-slate-500">Completion rate</span>
                      <span className="font-semibold text-slate-800 tabular">{data.metrics.completion_rate.toFixed(1)}%</span>
                    </div>
                    <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-slate-100">
                      <div className="h-full rounded-full bg-emerald-500" style={{ width: `${Math.min(100, data.metrics.completion_rate)}%` }} />
                    </div>
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <MiniStat label="Cancelled" value={data.metrics.cancelled_today} />
                    <MiniStat label="No-shows" value={data.metrics.no_show_today} />
                    <MiniStat label="Open counters" value={`${data.metrics.active_counters}/${data.metrics.total_counters}`} />
                    <MiniStat label="Peak queue" value={data.metrics.peak_queue} />
                  </div>
                </>
              )}
            </CardBody>
          </Card>
        </div>
      </div>

      <div className="grid gap-4 xl:grid-cols-[1fr_1.3fr]">
        <Card>
          <CardHeader
            title="Recent activity"
            description="Every queue action is audited"
            action={
              <Link to="/admin/settings" className="text-[12px] font-semibold text-brand-600 hover:text-brand-700">
                Audit log
              </Link>
            }
          />
          <CardBody className="pt-2">
            {loading ? (
              <div className="space-y-3">
                {[0, 1, 2, 3].map((row) => <Skeleton key={row} className="h-9 w-full" />)}
              </div>
            ) : data && data.recent_activity.length > 0 ? (
              <div className="divide-y divide-line/70">
                {data.recent_activity.map((entry, index) => (
                  <div key={index} className="flex items-start gap-3 py-2.5">
                    <span className="mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-lg bg-slate-50 text-slate-400 ring-1 ring-line">
                      <Radio className="h-3 w-3" />
                    </span>
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-[12.5px] font-medium text-slate-700">
                        {actionLabels[entry.action] ?? entry.action}
                      </p>
                      <p className="text-[11.5px] text-slate-400">{entry.actor ?? "System"}</p>
                    </div>
                    <span className="shrink-0 text-[11.5px] text-slate-400">{timeAgo(entry.created_at)}</span>
                  </div>
                ))}
              </div>
            ) : (
              <p className="py-8 text-center text-xs text-muted">No activity recorded yet today.</p>
            )}
          </CardBody>
        </Card>

        <Card>
          <CardHeader
            title="Peak hours"
            description="Ticket volume by weekday and hour, last 28 days"
            action={<span className="hidden items-center gap-1 text-[11.5px] text-slate-400 sm:inline-flex"><Clock className="h-3 w-3" /> org timezone</span>}
          />
          <CardBody className="pt-4">
            {loading ? <Skeleton className="h-40 w-full" /> : <PeakHeatmap data={data?.peak_hours ?? []} />}
          </CardBody>
        </Card>
      </div>
    </div>
  );
}

function MiniStat({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <div className="rounded-xl border border-line bg-surface/60 px-3 py-2">
      <p className="text-[11px] font-semibold uppercase tracking-[0.08em] text-slate-400">{label}</p>
      <p className="mt-0.5 text-[15px] font-semibold text-slate-800 tabular">{value}</p>
    </div>
  );
}
