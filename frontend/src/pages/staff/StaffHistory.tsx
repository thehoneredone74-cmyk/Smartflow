import { useState } from "react";
import { Link } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { ArrowLeft, CircleCheckBig, Clock, LoaderCircle, Timer, TriangleAlert } from "lucide-react";
import { PageHeader } from "@/components/layout/PageHeader";
import { StatusBadge } from "@/components/ui/badge";
import { Card, CardHeader } from "@/components/ui/card";
import { EmptyState, ErrorState, Skeleton } from "@/components/ui/feedback";
import { Input } from "@/components/ui/input";
import { StatCard } from "@/components/ui/stat-card";
import { Table, TBody, Td, Th, THead, Tr } from "@/components/ui/table";
import { useOrg } from "@/hooks/useOrg";
import { api } from "@/lib/api";
import { formatDateTime, formatTime, minutesLabel } from "@/lib/utils";
import type { TicketStatus } from "@/lib/types";

interface HistoryItem {
  id: string;
  number: string;
  service: string;
  status: TicketStatus;
  priority: string;
  created_at: string;
  called_at: string | null;
  completed_at: string | null;
  wait_minutes: number;
  service_minutes: number;
}

interface HistoryResponse {
  date: string;
  items: HistoryItem[];
}

function todayInput(): string {
  const now = new Date();
  const offset = now.getTimezoneOffset();
  return new Date(now.getTime() - offset * 60_000).toISOString().slice(0, 10);
}

export default function StaffHistory() {
  const { org } = useOrg();
  const [day, setDay] = useState(todayInput());

  const history = useQuery<HistoryResponse>({
    queryKey: ["staff-history", org?.slug, day],
    queryFn: () => api.get<HistoryResponse>(`/api/orgs/${org?.slug}/staff/history?day=${day}`),
    enabled: Boolean(org?.slug && day),
  });

  const items = history.data?.items ?? [];
  const completed = items.filter((item) => item.status === "completed");
  const noShows = items.filter((item) => item.status === "no_show");
  const avgService = completed.length
    ? Math.round((completed.reduce((sum, item) => sum + item.service_minutes, 0) / completed.length) * 10) / 10
    : 0;

  if (history.isError) {
    return (
      <ErrorState
        title="History unavailable"
        message="Could not load your service history."
        onRetry={() => history.refetch()}
      />
    );
  }

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Staff"
        title="My history"
        description="Every ticket you completed or closed, grouped by the day it was created."
        actions={
          <div className="flex items-center gap-2">
            <Link
              to="/staff"
              className="inline-flex h-10 items-center gap-2 rounded-xl border border-line bg-white px-3.5 text-sm font-semibold text-slate-600 shadow-sm transition hover:bg-slate-50"
            >
              <ArrowLeft className="h-4 w-4 text-slate-400" /> Live desk
            </Link>
            <div className="relative">
              {history.isFetching ? (
                <LoaderCircle className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 animate-spin text-slate-400" />
              ) : (
                <Clock className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
              )}
              <Input
                type="date"
                value={day}
                max={todayInput()}
                onChange={(event) => setDay(event.target.value)}
                className="h-10 w-44 pl-9 text-[12px]"
              />
            </div>
            <button
              onClick={() => setDay(todayInput())}
              className="h-10 rounded-xl px-2 text-[11.5px] font-semibold text-brand-600 transition hover:text-brand-700"
            >
              Today
            </button>
          </div>
        }
      />

      <div className="grid gap-4 sm:grid-cols-3">
        <StatCard label="Completed" value={completed.length} icon={<CircleCheckBig className="h-4 w-4" />} accent="green" loading={history.isLoading} hint="tickets you served" />
        <StatCard label="No-shows" value={noShows.length} icon={<TriangleAlert className="h-4 w-4" />} accent="amber" loading={history.isLoading} hint="closed by you" />
        <StatCard label="Avg. service" value={minutesLabel(avgService)} icon={<Timer className="h-4 w-4" />} accent="violet" loading={history.isLoading} hint="per completed ticket" />
      </div>

      <Card>
        <CardHeader
          title={`Tickets on ${history.data?.date ?? day}`}
          description={`${items.length} record${items.length === 1 ? "" : "s"} · wait is measured until the customer was called`}
        />
        {history.isLoading ? (
          <div className="space-y-2 p-5">
            {[0, 1, 2, 3, 4].map((row) => <Skeleton key={row} className="h-10 w-full" />)}
          </div>
        ) : items.length ? (
          <Table className="mt-2">
            <THead>
              <Th>Ticket</Th>
              <Th>Service</Th>
              <Th>Status</Th>
              <Th>Created</Th>
              <Th align="right">Wait</Th>
              <Th align="right">Service time</Th>
            </THead>
            <TBody>
              {items.map((item) => (
                <Tr key={item.id}>
                  <Td>
                    <span className="font-mono text-[12px] font-semibold text-slate-800">{item.number}</span>
                  </Td>
                  <Td className="text-[11.5px] text-slate-600">{item.service}</Td>
                  <Td><StatusBadge status={item.status} /></Td>
                  <Td>
                    <p className="text-[11px] text-slate-500">{formatTime(item.created_at)}</p>
                    <p className="text-[9.5px] text-slate-400">{formatDateTime(item.created_at)}</p>
                  </Td>
                  <Td align="right" className="text-[11.5px] text-slate-500 tabular">{minutesLabel(item.wait_minutes)}</Td>
                  <Td align="right" className="text-[11.5px] text-slate-500 tabular">
                    {item.status === "completed" ? minutesLabel(item.service_minutes) : "—"}
                  </Td>
                </Tr>
              ))}
            </TBody>
          </Table>
        ) : (
          <EmptyState
            icon={<CircleCheckBig className="h-5 w-5" />}
            title="Nothing recorded for this day"
            description="Completed and no-show tickets you handle will appear here."
          />
        )}
      </Card>
    </div>
  );
}
