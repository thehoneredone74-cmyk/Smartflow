import { cn } from "@/lib/utils";

export function LogoMark({ className, tone = "light" }: { className?: string; tone?: "light" | "dark" }) {
  const isDark = tone === "dark";
  return (
    <span
      className={cn(
        "flex h-8 w-8 items-center justify-center rounded-[10px] shadow-sm",
        isDark ? "bg-white/10 ring-1 ring-white/15" : "bg-ink-900",
        className,
      )}
    >
      <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" aria-hidden="true">
        <path
          d="M4 7.5h9M4 12h13.5M4 16.5h7"
          stroke="white"
          strokeWidth="2.2"
          strokeLinecap="round"
          opacity="0.5"
        />
        <circle cx="18.5" cy="7.5" r="2.2" fill={isDark ? "#9db6ff" : "#5b8dff"} />
        <circle cx="8.5" cy="16.5" r="2.2" fill={isDark ? "#9db6ff" : "#5b8dff"} />
      </svg>
    </span>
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
        <span className="flex items-baseline gap-1 leading-none">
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
                "font-display text-[15px] italic",
                tone === "dark" ? "text-brand-300" : "text-brand-500",
              )}
            >
              OS
            </span>
          ) : null}
        </span>
      ) : null}
    </span>
  );
}
