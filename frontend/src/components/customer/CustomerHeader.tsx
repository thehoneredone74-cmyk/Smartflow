import { Link } from "react-router-dom";
import { Ticket } from "lucide-react";
import { Logo } from "@/components/Logo";
import { cn } from "@/lib/utils";

export function CustomerHeader({
  orgName,
  slug,
  className,
}: {
  orgName?: string | null;
  slug?: string | null;
  className?: string;
}) {
  return (
    <header className={cn("sticky top-0 z-30 border-b border-line/80 bg-white/85 backdrop-blur-xl", className)}>
      <div className="mx-auto flex h-16 w-full max-w-5xl items-center gap-3 px-4 sm:px-6">
        <Link to="/" aria-label="SmartFlow home">
          <Logo showWordmark={false} />
        </Link>
        <span className="hidden h-5 w-px bg-line sm:block" />
        <Link
          to={slug ? `/q/${slug}` : "/tickets"}
          className="min-w-0 truncate text-[13px] font-semibold text-slate-700 transition hover:text-brand-700"
        >
          {orgName || "Customer portal"}
        </Link>
        <div className="ml-auto flex items-center gap-1.5">
          <Link
            to="/tickets"
            className="inline-flex items-center gap-1.5 rounded-xl px-3 py-2 text-[12px] font-semibold text-slate-600 transition hover:bg-slate-100"
          >
            <Ticket className="h-3.5 w-3.5" />
            My tickets
          </Link>
          <Link
            to="/login"
            className="hidden rounded-xl px-3 py-2 text-[12px] font-semibold text-slate-500 transition hover:bg-slate-100 sm:inline-flex"
          >
            Staff sign in
          </Link>
        </div>
      </div>
    </header>
  );
}
