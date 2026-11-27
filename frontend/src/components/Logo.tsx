import { cn } from "@/lib/utils";

export function LogoMark({ className, tone = "light" }: { className?: string; tone?: "light" | "dark" }) {
  return (
    <img
      src={tone === "dark" ? "/logo-deer-cream.png" : "/logo-deer-navy.png"}
      alt=""
      aria-hidden="true"
      className={cn("h-9 w-auto select-none", className)}
      draggable={false}
    />
  );
}

export function Logo({
  className,
  tone = "light",
  showWordmark = true,
  compact = false,
}: {
  className?: string;
  tone?: "light" | "dark";
  showWordmark?: boolean;
  compact?: boolean;
}) {
  return (
    <span className={cn("flex items-center gap-2.5", className)}>
      <LogoMark tone={tone} />
      {showWordmark ? (
        <span className="flex flex-col leading-none">
          <span
            className={cn(
              "text-[17px] font-semibold tracking-[-0.02em]",
              tone === "dark" ? "text-white" : "text-ink-900",
            )}
          >
            SmartFlow
          </span>
          {!compact ? (
            <span
              className={cn(
                "mt-1 font-display text-[12px] italic tracking-wide",
                tone === "dark" ? "text-coral-300" : "text-coral-600",
              )}
            >
              Queues made quiet
            </span>
          ) : null}
        </span>
      ) : null}
    </span>
  );
}