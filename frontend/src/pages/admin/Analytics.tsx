import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import {
  ChartNoAxesCombined,
  CircleCheck,
  Download,
  LoaderCircle,
  Timer,
  Ticket,
  TrendingUp,
} from "lucide-react";
import { toast } from "sonner";
import {
  HourlyChart,
  PeakHeatmap,
  ServiceDonut,
  TrendChart,
  WaitBarChart,
} from "@/components/charts";
import { PageHeader } from "@/components/layout/PageHeader";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { EmptyState, ErrorState, Skeleton } from "@/components/ui/feedback";
import { StatCard } from "@/components/ui/stat-card";
import { Table, TBody, Td, Th, THead, Tr } from "@/components/ui/table";
import { useOrg } from "@/hooks/useOrg";
import { api } from "@/lib/api";
import { cn, minutesLabel } from "@/lib/utils";
import type { Dashboard } from "@/lib/types";

const PERIODS = [7, 30, 90];

export default function Analytics() {
  const { org } = useOrg();
  const [days, setDays] = useState(7);

  const query = useQuery<Dashboard>({
    queryKey: ["analytics", org?.slug, days],
    queryFn: () => api.get<Dashboard>(`/api/orgs/${org?.slug}/analytics?days=${days}`),
    enabled: Boolean(org?.slug),
    refetchInterval: 60_000,
  });

  const data = query.data;

  const exportCsv = () => {
    if (!data?.daily?.length) {
      toast.error("No daily data to export yet");
      return;
    }
    const lines = [
      "date,tickets,served",
      ...data.daily.map((row) => `${row.date},${row.tokens},${row.served}`),
    ];
    const blob = new Blob([lines.join("\n")], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = `smartflow-${org?.slug ?? "analytics"}-${days}d.csv`;
    anchor.click();
    URL.revokeObjectURL(url);
    toast.success("Report exported");
  };

  if (query.isError) {
    return <ErrorState title="Analytics unavailable" message="Could not compute analytics for this period." onRetry={() => query.refetch()} />;
  }

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Intelligence"
        title="Analytics"
        description="Computed directly from ticket history — no synthetic numbers, no sample data."
        actions={
          <>
            <div className="inline-flex items-center rounded-xl border border-line bg-white p-1 shadow-xs">
              {PERIODS.map((period) => (
                <button
                  key={period}
                  onClick={() => setDays(period)}
                  className={cn(
                    "rounded-lg px-3 py-1.5 text-[11.5px] font-semibold transition",
                    days === period ? "bg-ink-900 text-white" : "text-slate-500 hover:text-slate-800",
                  )}
                >
                  {period} days
                </button>
              ))}
            </div>
            <button
              onClick={exportCsv}
              className="inline-flex h-10 items-center gap-2 rounded-xl border border-line bg-white px-4 text-sm font-semibold text-slate-700 shadow-sm transition hover:bg-slate-50"
            >
              <Download className="h-4 w-4" /> Export CSV
            </button>
          </>
        }
      />

      <div className="flex items-center gap-2 rounded-xl border border-line bg-white/70 px-3.5 py-2 text-[11px] text-muted">
        <TrendingUp className="h-3.5 w-3.5 text-brand-500" />
        Headline metrics reflect <span className="font-semibold text-slate-700">today</span> in
        <span className="font-semibold text-slate-700">{org?.name}</span> timezone. Trends cover the last {days} days.
      </div>

      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard
          label="Tickets today"
          value={data ? data.metrics.tokens_today.toLocaleString() : "—"}
          icon={<Ticket className="h-4 w-4" />}
          delta={data?.deltas.tokens ?? null}
          loading={query.isLoading}
        />
        <StatCard
          label="Served today"
          value={data ? data.metrics.served_today.toLocaleString() : "—"}
          icon={<CircleCheck className="h-4 w-4" />}
          delta={data?.deltas.served ?? null}
          loading={query.isLoading}
          accent="green"
        />
        <StatCard
          label="Average wait today"
          value={data ? minutesLabel(data.metrics.avg_wait_minutes) : "—"}
          icon={<Timer className="h-4 w-4" />}
          hint={data ? `${minutesLabel(data.metrics.avg_service_minutes)} avg service` : undefined}
          loading={query.isLoading}
          accent="violet"
        />
        <StatCard
          label="Completion rate today"
          value={data ? `${data.metrics.completion_rate.toFixed(1)}%` : "—"}
          icon={<ChartNoAxesCombined className="h-4 w-4" />}
          hint={data ? `${data.metrics.cancelled_today} cancelled · ${data.metrics.no_show_today} no-shows` : undefined}
          loading={query.isLoading}
          accent="amber"
        />
      </div>

      <div className="grid gap-4 xl:grid-cols-[1.6fr_1fr]">
        <Card>
          <CardHeader
            title={`Ticket volume · last ${days} days`}
            description="Daily tickets issued and completed"
            action={
              <div className="flex items-center gap-3 text-[10.5px] text-slate-500">
                <span className="inline-flex items-center gap-1.5"><span className="h-2 w-2 rounded-full bg-brand-500" /> Issued</span>
                <span className="inline-flex items-center gap-1.5"><span className="h-2 w-2 rounded-full bg-emerald-500" /> Served</span>
              </div>
            }
          />
          <CardBody className="pt-3">
            {query.isLoading ? <Skeleton className="h-[230px] w-full" /> : <TrendChart data={data?.daily ?? []} />}
          </CardBody>
        </Card>

        <Card>
          <CardHeader title="Service mix today" description="Share of today's tickets" />
          <CardBody className="pt-4">
            {query.isLoading ? (
              <Skeleton className="h-[180px] w-full" />
            ) : (
              <ServiceDonut data={data?.service_distribution ?? []} total={data?.metrics.tokens_today ?? 0} />
            )}
          </CardBody>
        </Card>
      </div>

      <div className="grid gap-4 xl:grid-cols-2">
        <Card>
          <CardHeader title="Hourly flow today" description="Issued versus served, by hour" />
          <CardBody className="pt-3">
            {query.isLoading ? <Skeleton className="h-[220px] w-full" /> : <HourlyChart data={data?.hourly ?? []} />}
          </CardBody>
        </Card>

        <Card>
          <CardHeader title="Current wait by service" description="Waiting tickets × average service time" />
          <CardBody className="pt-3">
            {query.isLoading ? <Skeleton className="h-[200px] w-full" /> : <WaitBarChart data={data?.wait_by_service ?? []} />}
          </CardBody>
        </Card>
      </div>

      <Card>
        <CardHeader
          title="Counter performance"
          description={`Service outcomes for the last ${days} days`}
        />
        {query.isLoading ? (
          <div className="space-y-2 p-5">
            {[0, 1, 2, 3].map((row) => <Skeleton key={row} className="h-8 w-full" />)}
          </div>
        ) : data && data.counters && data.counters.length > 0 ? (
          <Table className="mt-2">
            <THead>
              <Th>Counter</Th>
              <Th align="right">Completed</Th>
              <Th align="right">No-shows</Th>
              <Th align="right">Avg. service</Th>
              <Th align="right">Avg. wait</Th>
            </THead>
            <TBody>
              {data.counters.map((counter) => (
                <Tr key={counter.counter}>
                  <Td className="text-[12px] font-medium text-slate-800">{counter.counter}</Td>
                  <Td align="right" className="text-[12px] tabular">{counter.completed}</Td>
                  <Td align="right" className="text-[12px] tabular">{counter.no_show}</Td>
                  <Td align="right" className="text-[12px] tabular">{minutesLabel(counter.avg_service_minutes)}</Td>
                  <Td align="right" className="text-[12px] tabular">{minutesLabel(counter.avg_wait_minutes)}</Td>
                </Tr>
              ))}
            </TBody>
          </Table>
        ) : (
          <EmptyState
            icon={<LoaderCircle className="h-5 w-5" />}
            title="No counter data yet"
            description="Counter performance appears after tickets are called and completed."
          />
        )}
      </Card>

      <Card>
        <CardHeader
          title="Peak hours"
          description="Ticket volume by weekday and hour — last 28 days"
        />
        <CardBody className="pt-4">
          {query.isLoading ? <Skeleton className="h-40 w-full" /> : <PeakHeatmap data={data?.peak_hours ?? []} />}
        </CardBody>
      </Card>
    </div>
  );
}
