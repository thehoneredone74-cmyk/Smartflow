import { cn } from "@/lib/utils";

type Variant = "primary" | "accent" | "secondary" | "ghost" | "danger" | "dark" | "subtle" | "outline";
type Size = "sm" | "md" | "lg" | "xl" | "icon";

export function buttonStyles({
  variant = "primary",
  size = "md",
  className,
}: { variant?: Variant; size?: Size; className?: string } = {}) {
  const base =
    "inline-flex select-none items-center justify-center gap-2 rounded-xl font-semibold transition-all duration-150 disabled:pointer-events-none disabled:opacity-50 active:translate-y-px whitespace-nowrap";
  const variants: Record<Variant, string> = {
    primary: "bg-brand-600 text-white shadow-sm hover:bg-brand-700",
    accent: "bg-coral-500 text-white shadow-sm hover:bg-coral-600",
    secondary: "bg-white text-slate-700 ring-1 ring-line shadow-sm hover:bg-slate-50",
    ghost: "text-slate-600 hover:bg-slate-100 hover:text-slate-900",
    danger: "bg-rose-600 text-white shadow-sm hover:bg-rose-700",
    dark: "bg-ink-900 text-white shadow-sm hover:bg-ink-800",
    subtle: "bg-brand-50 text-brand-700 hover:bg-brand-100",
    outline: "bg-transparent text-slate-700 ring-1 ring-slate-300 hover:bg-slate-50",
  };
  const sizes: Record<Size, string> = {
    sm: "h-8 px-3 text-xs",
    md: "h-10 px-4 text-sm",
    lg: "h-11 px-5 text-sm",
    xl: "h-12 px-6 text-[15px]",
    icon: "h-9 w-9",
  };
  return cn(base, variants[variant], sizes[size], className);
}

export function Button({
  variant,
  size,
  className,
  ...props
}: React.ButtonHTMLAttributes<HTMLButtonElement> & { variant?: Variant; size?: Size }) {
  return <button className={buttonStyles({ variant, size, className })} {...props} />;
}
