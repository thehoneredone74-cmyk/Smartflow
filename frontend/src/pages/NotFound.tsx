import { Link } from "react-router-dom";
import { ArrowLeft, Compass } from "lucide-react";
import { Logo } from "@/components/Logo";

export default function NotFound() {
  return (
    <div className="relative flex min-h-screen items-center justify-center overflow-hidden bg-ink-950 px-6 text-white">
      <div className="pointer-events-none absolute inset-0 grid-lines opacity-60" />
      <div className="pointer-events-none absolute -top-40 left-1/2 h-96 w-[42rem] -translate-x-1/2 rounded-full bg-brand-600/20 blur-[120px]" />
      <div className="relative w-full max-w-md text-center">
        <Link to="/" className="inline-flex">
          <Logo tone="dark" />
        </Link>
        <p className="mt-12 font-display text-7xl italic leading-none text-brand-300">404</p>
        <h1 className="mt-4 text-balance text-2xl font-semibold tracking-tight">This page has left the queue.</h1>
        <p className="mx-auto mt-3 max-w-sm text-[13px] leading-relaxed text-white/50">
          The link may be outdated, or the page may belong to a different workspace. Head back to safety.
        </p>
        <div className="mt-7 flex items-center justify-center gap-2">
          <Link
            to="/"
            className="inline-flex h-10 items-center gap-2 rounded-xl bg-white px-4 text-sm font-semibold text-ink-900 transition hover:bg-white/90"
          >
            <ArrowLeft className="h-4 w-4" /> Back home
          </Link>
          <Link
            to="/login"
            className="inline-flex h-10 items-center gap-2 rounded-xl border border-white/15 bg-white/5 px-4 text-sm font-semibold text-white/80 transition hover:bg-white/10"
          >
            <Compass className="h-4 w-4" /> Sign in
          </Link>
        </div>
      </div>
    </div>
  );
}
