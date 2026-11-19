import { ArrowDownRight, ArrowUpRight } from "lucide-react";
import { cn } from "@/lib/utils";
import { Card } from "./card";
import { Skeleton } from "./feedback";

export function StatCard({
  label,
  value,
  icon,
  hint,
  delta,
  deltaLabel = "vs yesterday",
  loading = false,
  accent = "brand",
}: {
  label: string;
  value: React.ReactNode;
  icon?: React.ReactNode;
  hint?: string;
  delta?: number | null;
  deltaLabel?: string;
  loading?: boolean;
  accent?: "brand" | "green" | "amber" | "rose" | "violet";
}) {
  const accents = {
    brand: "bg-brand-50 text-brand-600",
    green: "bg-emerald-50 text-emerald-600",
    amber: "bg-amber-50 text-amber-600",
    rose: "bg-rose-50 text-rose-600",
    violet: "bg-violet-50 text-violet-600",
  };
  const hasDelta = delta !== null && delta !== undefined;

  return (
    <Card className="relative overflow-hidden p-5">
      <div className="flex items-start justify-between gap-3">
        <p className="text-xs font-semibold text-slate-500">{label}</p>
        {icon ? (
          <span className={cn("flex h-8 w-8 items-center justify-center rounded-xl", accents[accent])}>{icon}</span>
        ) : null}
      </div>
      {loading ? (
        <Skeleton className="mt-3 h-8 w-24" />
      ) : (
        <p className="mt-2 text-[26px] font-semibold leading-none tracking-tight text-ink-900 tabular">{value}</p>
      )}
      <div className="mt-3 flex min-h-5 items-center gap-2 text-[11px]">
        {hasDelta ? (
          <span
            className={cn(
              "inline-flex items-center gap-0.5 rounded-full px-1.5 py-0.5 font-semibold",
              delta >= 0 ? "bg-emerald-50 text-emerald-700" : "bg-rose-50 text-rose-600",
            )}
          >
            {delta >= 0 ? <ArrowUpRight className="h-3 w-3" /> : <ArrowDownRight className="h-3 w-3" />}
            {Math.abs(delta).toFixed(1)}%
          </span>
        ) : null}
        <span className="text-slate-400">{hasDelta ? deltaLabel : hint}</span>
      </div>
    </Card>
  );
}
