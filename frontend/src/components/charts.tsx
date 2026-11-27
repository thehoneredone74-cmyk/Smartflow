import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Line,
  LineChart,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import type { HourPoint, ServiceStat } from "@/lib/types";
import { minutesLabel } from "@/lib/utils";

export const CHART_COLORS = ["#33547a", "#ea5a38", "#2b8f5f", "#755494", "#bc851f", "#3c7694", "#8f8a79"];

const axisProps = {
  tick: { fontSize: 11, fill: "#7b7666" },
  axisLine: false,
  tickLine: false,
};

const tooltipStyle = {
  borderRadius: 12,
  border: "1px solid #e8e1d0",
  boxShadow: "0 12px 32px -18px rgba(31,27,16,0.18)",
  fontSize: 12,
  color: "#14203a",
  backgroundColor: "#fffdf7",
};

export function HourlyChart({ data, height = 230 }: { data: HourPoint[]; height?: number }) {
  const points = data.map((point) => ({
    ...point,
    label: `${String(point.hour).padStart(2, "0")}:00`,
  }));
  return (
    <ResponsiveContainer width="100%" height={height}>
      <AreaChart data={points} margin={{ top: 8, right: 8, left: -18, bottom: 0 }}>
        <defs>
          <linearGradient id="tokensFill" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#33547a" stopOpacity={0.22} />
            <stop offset="100%" stopColor="#33547a" stopOpacity={0.01} />
          </linearGradient>
          <linearGradient id="servedFill" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#2b8f5f" stopOpacity={0.18} />
            <stop offset="100%" stopColor="#2b8f5f" stopOpacity={0.01} />
          </linearGradient>
        </defs>
        <CartesianGrid stroke="#efe9db" vertical={false} />
        <XAxis dataKey="label" {...axisProps} interval={2} />
        <YAxis {...axisProps} allowDecimals={false} width={42} />
        <Tooltip contentStyle={tooltipStyle} />
        <Area type="monotone" dataKey="tokens" name="Issued" stroke="#33547a" strokeWidth={2} fill="url(#tokensFill)" />
        <Area type="monotone" dataKey="served" name="Served" stroke="#2b8f5f" strokeWidth={2} fill="url(#servedFill)" />
      </AreaChart>
    </ResponsiveContainer>
  );
}

export function TrendChart({
  data,
  height = 230,
}: {
  data: Array<{ date: string; tokens: number; served: number }>;
  height?: number;
}) {
  const points = data.map((point) => ({
    ...point,
    label: new Date(`${point.date}T00:00:00`).toLocaleDateString([], { month: "short", day: "numeric" }),
  }));
  return (
    <ResponsiveContainer width="100%" height={height}>
      <LineChart data={points} margin={{ top: 8, right: 8, left: -18, bottom: 0 }}>
        <CartesianGrid stroke="#efe9db" vertical={false} />
        <XAxis dataKey="label" {...axisProps} interval="preserveStartEnd" minTickGap={24} />
        <YAxis {...axisProps} allowDecimals={false} width={42} />
        <Tooltip contentStyle={tooltipStyle} />
        <Line type="monotone" dataKey="tokens" name="Tickets" stroke="#33547a" strokeWidth={2.2} dot={false} activeDot={{ r: 4 }} />
        <Line type="monotone" dataKey="served" name="Served" stroke="#2b8f5f" strokeWidth={2.2} dot={false} activeDot={{ r: 4 }} />
      </LineChart>
    </ResponsiveContainer>
  );
}

export function ServiceDonut({
  data,
  total,
  height = 180,
}: {
  data: Array<{ service: string; count: number; percentage: number }>;
  total: number;
  height?: number;
}) {
  if (data.length === 0) {
    return <p className="py-12 text-center text-xs text-muted">No tickets issued yet today.</p>;
  }
  return (
    <div className="flex flex-col items-center gap-4 sm:flex-row">
      <div className="relative" style={{ width: 180, height }}>
        <ResponsiveContainer width="100%" height="100%">
          <PieChart>
            <Pie
              data={data}
              dataKey="count"
              nameKey="service"
              innerRadius={54}
              outerRadius={78}
              paddingAngle={2}
              strokeWidth={0}
            >
              {data.map((entry, index) => (
                <Cell key={entry.service} fill={CHART_COLORS[index % CHART_COLORS.length]} />
              ))}
            </Pie>
            <Tooltip contentStyle={tooltipStyle} />
          </PieChart>
        </ResponsiveContainer>
        <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center">
          <span className="text-2xl font-semibold tracking-tight text-ink-900 tabular">{total}</span>
          <span className="text-[11.5px] text-slate-400">tickets</span>
        </div>
      </div>
      <div className="w-full flex-1 space-y-1.5">
        {data.map((entry, index) => (
          <div key={entry.service} className="flex items-center gap-2 text-[12.5px]">
            <span className="h-2 w-2 rounded-full" style={{ backgroundColor: CHART_COLORS[index % CHART_COLORS.length] }} />
            <span className="min-w-0 flex-1 truncate text-slate-600">{entry.service}</span>
            <span className="font-semibold text-slate-800 tabular">{entry.count}</span>
            <span className="w-9 text-right text-slate-400 tabular">{entry.percentage.toFixed(0)}%</span>
          </div>
        ))}
      </div>
    </div>
  );
}

export function WaitBarChart({ data, height = 200 }: { data: Array<{ service: string; minutes: number }>; height?: number }) {
  if (data.length === 0) {
    return <p className="py-12 text-center text-xs text-muted">No waiting tickets to estimate.</p>;
  }
  return (
    <ResponsiveContainer width="100%" height={height}>
      <BarChart data={data} layout="vertical" margin={{ top: 4, right: 16, left: 8, bottom: 0 }}>
        <CartesianGrid stroke="#efe9db" horizontal={false} />
        <XAxis type="number" {...axisProps} allowDecimals={false} />
        <YAxis type="category" dataKey="service" {...axisProps} width={92} tick={{ fontSize: 10, fill: "#6f6b5c" }} />
        <Tooltip contentStyle={tooltipStyle} formatter={(value) => [minutesLabel(Number(value)), "Wait"]} />
        <Bar dataKey="minutes" radius={[0, 6, 6, 0]} fill="#33547a" barSize={18} />
      </BarChart>
    </ResponsiveContainer>
  );
}

export function PeakHeatmap({ data }: { data: Array<{ dow: number; hour: number; count: number }> }) {
  const days = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
  const lookup = new Map(data.map((cell) => [`${cell.dow}-${cell.hour}`, cell.count]));
  const max = Math.max(1, ...data.map((cell) => cell.count));
  return (
    <div className="overflow-x-auto">
      <div className="min-w-[560px]">
        <div className="mb-1.5 flex pl-9">
          {Array.from({ length: 24 }).map((_, hour) => (
            <span key={hour} className="w-full text-center text-[10.5px] text-slate-400">
              {hour % 3 === 0 ? `${hour}` : ""}
            </span>
          ))}
        </div>
        <div className="space-y-1">
          {days.map((day, dow) => (
            <div key={day} className="flex items-center gap-1.5">
              <span className="w-7 shrink-0 text-[11px] font-medium text-slate-500">{day}</span>
              <div className="flex flex-1 gap-1">
                {Array.from({ length: 24 }).map((_, hour) => {
                  const count = lookup.get(`${dow}-${hour}`) ?? 0;
                  const intensity = count / max;
                  return (
                    <span
                      key={hour}
                      title={`${day} ${String(hour).padStart(2, "0")}:00 · ${count} tickets`}
                      className="h-5 flex-1 rounded-[3px]"
                      style={{
                        backgroundColor: count === 0 ? "#f0ede3" : `rgba(51, 84, 122, ${0.16 + intensity * 0.84})`,
                      }}
                    />
                  );
                })}
              </div>
            </div>
          ))}
        </div>
        <div className="mt-3 flex items-center justify-end gap-1.5 text-[11px] text-slate-400">
          <span>Low</span>
          {[0.15, 0.35, 0.55, 0.75, 1].map((step) => (
            <span key={step} className="h-2.5 w-4 rounded-[2px]" style={{ backgroundColor: `rgba(51, 84, 122, ${step})` }} />
          ))}
          <span>High</span>
        </div>
      </div>
    </div>
  );
}

export function ServicePerformanceBars({ data }: { data: ServiceStat[] }) {
  const max = Math.max(1, ...data.map((service) => Math.max(service.waiting, service.served)));
  return (
    <div className="space-y-3">
      {data.length === 0 ? <p className="py-6 text-center text-xs text-muted">No services configured.</p> : null}
      {data.map((service) => (
        <div key={service.id}>
          <div className="mb-1.5 flex items-center justify-between text-[12.5px]">
            <span className="flex items-center gap-1.5 font-medium text-slate-700">
              <span className="rounded bg-slate-100 px-1.5 py-0.5 font-mono text-[11px] text-slate-500">{service.prefix}</span>
              {service.name}
            </span>
            <span className="text-slate-400">
              {service.served} served · {service.waiting} waiting
            </span>
          </div>
          <div className="flex h-2 gap-1 overflow-hidden rounded-full bg-slate-100">
            <div
              className="h-full rounded-full bg-brand-500"
              style={{ width: `${(service.served / max) * 100}%` }}
              title={`${service.served} served`}
            />
            <div
              className="h-full rounded-full bg-amber-400"
              style={{ width: `${(service.waiting / max) * 100}%` }}
              title={`${service.waiting} waiting`}
            />
          </div>
        </div>
      ))}
    </div>
  );
}
