import { Link } from "react-router-dom";
import {
  ArrowRight,
  ChartNoAxesCombined,
  Check,
  Clock,
  Layers,
  Monitor,
  QrCode,
  Radio,
  ShieldCheck,
  Sparkles,
  Ticket,
  Timer,
  Users,
  Zap,
} from "lucide-react";
import { Logo } from "@/components/Logo";
import { buttonStyles } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";

const navLinks = [
  { href: "#product", label: "Product" },
  { href: "#surfaces", label: "Surfaces" },
  { href: "#flow", label: "How it works" },
  { href: "#roles", label: "For teams" },
];

const surfaces = [
  {
    icon: Ticket,
    title: "Customer portal",
    copy: "Join from a link or QR code, get a numbered ticket, and watch position and ETA update live.",
    to: "/q/meridian-bank",
    label: "Try the customer demo",
  },
  {
    icon: Monitor,
    title: "Public display",
    copy: "A TV-ready board with called numbers, counters and optional spoken announcements.",
    to: "/display/meridian-bank",
    label: "Open the display demo",
  },
  {
    icon: Radio,
    title: "Staff desk",
    copy: "Call next, recall, start, complete, skip or transfer — with a full audit trail behind every tap.",
    to: "/login",
    label: "Sign in as staff",
  },
  {
    icon: ChartNoAxesCombined,
    title: "Admin console",
    copy: "Live queues, services, counters, people and analytics computed from the actual queue engine.",
    to: "/login",
    label: "Sign in as admin",
  },
];

export default function Landing() {
  return (
    <div className="min-h-screen overflow-x-clip bg-ink-950 text-white">
      <div className="pointer-events-none fixed inset-0 grid-lines opacity-60" />
      <div className="pointer-events-none fixed inset-x-0 top-0 h-[560px] bg-[radial-gradient(55%_50%_at_72%_-12%,rgba(234,90,56,0.17),transparent_70%),radial-gradient(70%_60%_at_28%_-10%,rgba(65,103,143,0.34),transparent_70%)]" />

      <header className="sticky top-0 z-50 border-b border-white/[0.07] bg-ink-950/70 backdrop-blur-xl">
        <div className="mx-auto flex h-[68px] max-w-6xl items-center gap-8 px-5">
          <Link to="/">
            <Logo tone="dark" />
          </Link>
          <nav className="hidden items-center gap-6 md:flex">
            {navLinks.map((item) => (
              <a
                key={item.href}
                href={item.href}
                className="text-[13px] font-medium text-white/55 transition hover:text-white"
              >
                {item.label}
              </a>
            ))}
          </nav>
          <div className="ml-auto flex items-center gap-2.5">
            <Link
              to="/login"
              className="rounded-xl px-3.5 py-2 text-[13px] font-semibold text-white/70 transition hover:bg-white/[0.06] hover:text-white"
            >
              Sign in
            </Link>
            <Link to="/register" className={buttonStyles({ variant: "accent", size: "md" })}>
              Start free
              <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          </div>
        </div>
      </header>

      <main className="relative">
        <section className="mx-auto grid max-w-6xl items-center gap-14 px-5 pb-20 pt-16 lg:grid-cols-[1.05fr_0.95fr] lg:pb-28 lg:pt-24">
          <div className="animate-fade-up">
            <div className="inline-flex items-center gap-2 rounded-full border border-white/10 bg-white/[0.04] px-3 py-1.5 text-[12px] font-semibold text-white/65">
              <Sparkles className="h-3.5 w-3.5 text-coral-400" />
              Digital queue management for real service floors
            </div>
            <h1 className="mt-6 max-w-xl text-balance text-[44px] font-semibold leading-[1.03] tracking-[-0.035em] sm:text-[58px]">
              Every line, finally
              <span className="font-display italic text-coral-400"> quiet.</span>
            </h1>
            <p className="mt-5 max-w-lg text-[15px] leading-relaxed text-white/55">
              SmartFlow turns walk-in chaos into a calm, measurable flow. One queue engine powers the customer
              ticket, the staff desk, the branch display and the admin console — live, isolated by tenant, and
              audited end to end.
            </p>
            <div className="mt-8 flex flex-wrap items-center gap-3">
              <Link to="/register" className={buttonStyles({ variant: "accent", size: "lg" })}>
                Create your workspace
                <ArrowRight className="h-4 w-4" />
              </Link>
              <Link
                to="/q/meridian-bank"
                className="inline-flex h-11 items-center gap-2 rounded-xl border border-white/15 bg-white/[0.04] px-5 text-sm font-semibold text-white/80 transition hover:bg-white/[0.08] hover:text-white"
              >
                <QrCode className="h-4 w-4 text-coral-400" />
                Open a live ticket
              </Link>
            </div>
            <div className="mt-7 flex flex-wrap items-center gap-x-6 gap-y-2 text-[12px] font-medium text-white/40">
              <span className="inline-flex items-center gap-1.5">
                <Check className="h-3.5 w-3.5 text-emerald-400" /> No credit card
              </span>
              <span className="inline-flex items-center gap-1.5">
                <Check className="h-3.5 w-3.5 text-emerald-400" /> Multi-tenant from day one
              </span>
              <span className="inline-flex items-center gap-1.5">
                <Check className="h-3.5 w-3.5 text-emerald-400" /> Full audit trail
              </span>
            </div>
          </div>

          <HeroPreview />
        </section>

        <section className="border-y border-white/[0.07] bg-white/[0.015]">
          <div className="mx-auto grid max-w-6xl grid-cols-2 gap-px px-5 py-8 sm:grid-cols-4">
            {[
              { value: "4", label: "surfaces, one engine" },
              { value: "<1s", label: "realtime propagation" },
              { value: "RBAC", label: "role-aware access" },
              { value: "100%", label: "actions audited" },
            ].map((stat) => (
              <div key={stat.label} className="px-4 py-3 text-center sm:border-l sm:border-white/[0.07] sm:first:border-l-0">
                <p className="text-2xl font-semibold tracking-tight">{stat.value}</p>
                <p className="mt-1 text-[12px] text-white/40">{stat.label}</p>
              </div>
            ))}
          </div>
        </section>

        <section id="product" className="mx-auto max-w-6xl px-5 py-20 lg:py-24">
          <div className="max-w-2xl">
            <Badge tone="brand" className="bg-brand-500/10 text-brand-300 ring-brand-400/20">
              The operating layer
            </Badge>
            <h2 className="mt-4 text-balance text-3xl font-semibold tracking-[-0.03em] sm:text-[40px] sm:leading-[1.1]">
              Built on one truthful queue.
            </h2>
            <p className="mt-3 text-[14px] leading-relaxed text-white/50">
              No spreadsheet positions. No “please wait” guesswork. Every number, ETA and call is derived from the
              same transactional engine, so customers and staff never see different realities.
            </p>
          </div>

          <div className="mt-10 grid gap-4 lg:grid-cols-3">
            {[
              {
                icon: Zap,
                title: "Positions you can trust",
                copy: "Positions are computed from actual waiting tickets, with priority and FIFO ordering enforced inside the engine — never a display-only illusion.",
              },
              {
                icon: Clock,
                title: "ETAs that learn",
                copy: "Estimated waits combine the real queue ahead with each service's completed-service history, falling back to service defaults when data is thin.",
              },
              {
                icon: ShieldCheck,
                title: "Safe under pressure",
                copy: "Row-level locking, per-service sequences and atomic transitions prevent duplicate ticket numbers and double assignments at rush hour.",
              },
            ].map((feature) => (
              <div
                key={feature.title}
                className="group rounded-2xl border border-white/[0.08] bg-white/[0.025] p-6 transition hover:border-white/15 hover:bg-white/[0.04]"
              >
                <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-brand-500/12 text-brand-300 ring-1 ring-brand-400/20">
                  <feature.icon className="h-[18px] w-[18px]" />
                </span>
                <h3 className="mt-4 text-[15px] font-semibold">{feature.title}</h3>
                <p className="mt-2 text-[13px] leading-relaxed text-white/45">{feature.copy}</p>
              </div>
            ))}
          </div>
        </section>

        <section id="surfaces" className="border-t border-white/[0.07] py-20 lg:py-24">
          <div className="mx-auto max-w-6xl px-5">
            <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
              <div className="max-w-xl">
                <Badge tone="green" className="bg-emerald-400/10 text-emerald-300 ring-emerald-400/20">
                  One source of truth
                </Badge>
                <h2 className="mt-4 text-3xl font-semibold tracking-[-0.03em] sm:text-[38px]">
                  Four surfaces. Zero drift.
                </h2>
              </div>
              <p className="max-w-sm text-[13px] leading-relaxed text-white/45">
                Each interface is tuned to who is looking at it, but all of them read the same live state over
                authenticated WebSockets.
              </p>
            </div>

            <div className="mt-10 grid gap-4 sm:grid-cols-2">
              {surfaces.map((surface) => (
                <Link
                  key={surface.title}
                  to={surface.to}
                  className="group flex items-start gap-4 rounded-2xl border border-white/[0.08] bg-white/[0.025] p-5 transition hover:-translate-y-0.5 hover:border-coral-400/30 hover:bg-white/[0.05]"
                >
                  <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-white/[0.06] text-white/70 ring-1 ring-white/10 transition group-hover:text-coral-300">
                    <surface.icon className="h-5 w-5" />
                  </span>
                  <span>
                    <span className="flex items-center gap-2 text-[15px] font-semibold">
                      {surface.title}
                      <ArrowRight className="h-3.5 w-3.5 -translate-x-1 text-white/25 opacity-0 transition group-hover:translate-x-0 group-hover:opacity-100" />
                    </span>
                    <span className="mt-1 block text-[12.5px] leading-relaxed text-white/45">{surface.copy}</span>
                    <span className="mt-2 block text-[12px] font-semibold text-coral-300/90">{surface.label}</span>
                  </span>
                </Link>
              ))}
            </div>
          </div>
        </section>

        <section id="flow" className="mx-auto max-w-6xl px-5 py-20 lg:py-24">
          <div className="grid gap-12 lg:grid-cols-[0.9fr_1.1fr] lg:items-center">
            <div>
              <Badge tone="violet" className="bg-violet-400/10 text-violet-300 ring-violet-400/20">
                From walk-in to served
              </Badge>
              <h2 className="mt-4 text-3xl font-semibold tracking-[-0.03em] sm:text-[38px]">
                A flow your team can feel.
              </h2>
              <p className="mt-3 max-w-md text-[13.5px] leading-relaxed text-white/45">
                The staff dashboard is built around one primary action: call the next person. Everything else is a
                deliberate transition with a reason — never a dead end.
              </p>
              <div className="mt-7 space-y-4">
                {[
                  ["01", "Customer joins", "Scan the branch QR, choose a service, receive a numbered ticket and a private tracking link."],
                  ["02", "Staff calls next", "Priority and arrival order decide the next ticket. Call, recall, start, complete, skip or transfer."],
                  ["03", "Everyone sees it", "Positions, counters, ETAs and the public display update in under a second."],
                ].map(([step, title, copy]) => (
                  <div key={step} className="flex gap-4">
                    <span className="font-display text-xl italic text-coral-400/80">{step}</span>
                    <div>
                      <p className="text-[13.5px] font-semibold">{title}</p>
                      <p className="mt-0.5 text-[12.5px] leading-relaxed text-white/40">{copy}</p>
                    </div>
                  </div>
                ))}
              </div>
            </div>

            <div className="relative rounded-3xl border border-white/10 bg-gradient-to-b from-white/[0.05] to-white/[0.015] p-2 shadow-float">
              <div className="rounded-[20px] border border-white/[0.07] bg-ink-900/80 p-5">
                <div className="flex items-center justify-between">
                  <div>
                    <p className="text-[11.5px] font-semibold uppercase tracking-[0.16em] text-white/30">Now serving</p>
                    <p className="mt-2 text-6xl font-semibold tracking-[-0.04em] tabular">A-042</p>
                  </div>
                  <div className="text-right">
                    <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-400/10 px-2.5 py-1 text-[11.5px] font-semibold text-emerald-300 ring-1 ring-emerald-400/20">
                      <span className="h-1.5 w-1.5 animate-pulse-soft rounded-full bg-emerald-400" />
                      Serving
                    </span>
                    <p className="mt-2 text-[12px] text-white/35">Counter 03</p>
                    <p className="text-[12px] text-white/35">Consultation</p>
                  </div>
                </div>
                <div className="mt-6 space-y-2">
                  {[
                    ["A-043", "Up next", "2 min"],
                    ["A-044", "Waiting", "9 min"],
                    ["B-018", "Waiting", "6 min"],
                  ].map(([num, status, eta], index) => (
                    <div
                      key={num}
                      className="flex items-center gap-3 rounded-xl border border-white/[0.06] bg-white/[0.025] px-3.5 py-2.5"
                    >
                      <span className="w-12 text-[13px] font-semibold tabular">{num}</span>
                      <span className="flex-1 text-[12px] text-white/40">{status}</span>
                      <span className="flex items-center gap-1 text-[11.5px] text-white/30">
                        <Timer className="h-3 w-3" /> {eta}
                      </span>
                      {index === 0 ? <span className="h-1.5 w-1.5 rounded-full bg-coral-400" /> : null}
                    </div>
                  ))}
                </div>
                <div className="mt-5 grid grid-cols-3 divide-x divide-white/[0.07] rounded-xl border border-white/[0.07] bg-white/[0.02] py-3">
                  {[
                    ["12", "waiting"],
                    ["88", "served"],
                    ["4", "open desks"],
                  ].map(([value, label]) => (
                    <div key={label} className="px-3 text-center">
                      <p className="text-lg font-semibold tabular">{value}</p>
                      <p className="text-[11.5px] text-white/35">{label}</p>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </div>
        </section>

        <section id="roles" className="border-t border-white/[0.07] bg-white/[0.015] py-20 lg:py-24">
          <div className="mx-auto max-w-6xl px-5">
            <h2 className="max-w-lg text-3xl font-semibold tracking-[-0.03em] sm:text-[38px]">
              Made for the people on the floor.
            </h2>
            <div className="mt-10 grid gap-4 lg:grid-cols-3">
              {[
                {
                  icon: Users,
                  title: "For owners & admins",
                  points: ["Live operational dashboard", "Service and counter design", "Employees, roles and assignments", "Analytics from real ticket history", "Opening hours and queue rules"],
                },
                {
                  icon: Radio,
                  title: "For front-line staff",
                  points: ["One-tap call next", "Recall and serving states", "Skip no-shows with a reason", "Transfer between services", "Personal daily history"],
                },
                {
                  icon: Ticket,
                  title: "For customers",
                  points: ["No app install required", "Numbered digital ticket", "Live position and ETA", "Private tracking link", "Cancel before being called"],
                },
              ].map((role) => (
                <div key={role.title} className="rounded-2xl border border-white/[0.08] bg-ink-950/40 p-6">
                  <role.icon className="h-5 w-5 text-brand-300" />
                  <h3 className="mt-4 text-[15px] font-semibold">{role.title}</h3>
                  <ul className="mt-4 space-y-2.5">
                    {role.points.map((point) => (
                      <li key={point} className="flex items-start gap-2 text-[12.5px] text-white/45">
                        <Check className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-400/80" />
                        {point}
                      </li>
                    ))}
                  </ul>
                </div>
              ))}
            </div>
          </div>
        </section>

        <section className="mx-auto max-w-6xl px-5 py-20">
          <div className="relative overflow-hidden rounded-[28px] border border-coral-400/20 bg-gradient-to-br from-brand-600/25 via-ink-900 to-ink-950 px-6 py-14 text-center shadow-float sm:px-12">
            <div className="pointer-events-none absolute inset-0 grid-lines opacity-40" />
            <div className="pointer-events-none absolute -right-24 -top-24 h-72 w-72 rounded-full bg-coral-500/15 blur-3xl" />
            <div className="relative">
              <p className="font-display text-4xl italic text-white sm:text-5xl">
                Queues made <span className="text-coral-400">quiet.</span>
              </p>
              <p className="mx-auto mt-3 max-w-md text-[13.5px] leading-relaxed text-white/55">
                Set up a workspace in minutes, print your branch QR, and give every customer a number they can
                trust.
              </p>
              <div className="mt-7 flex flex-wrap items-center justify-center gap-3">
                <Link to="/register" className={buttonStyles({ variant: "accent", size: "lg" })}>
                  Start free
                  <ArrowRight className="h-4 w-4" />
                </Link>
                <Link
                  to="/login"
                  className="inline-flex h-11 items-center rounded-xl border border-white/15 bg-white/[0.04] px-5 text-sm font-semibold text-white/80 transition hover:bg-white/[0.08]"
                >
                  Sign in to a workspace
                </Link>
              </div>
            </div>
          </div>
        </section>

        <footer className="border-t border-white/[0.07]">
          <div className="mx-auto max-w-6xl overflow-hidden px-5 pt-10">
            <p
              aria-hidden="true"
              className="select-none bg-gradient-to-b from-white/[0.10] via-brand-300/[0.12] to-coral-400/[0.16] bg-clip-text text-center font-display text-[19vw] italic leading-[0.85] tracking-tight text-transparent lg:text-[220px]"
            >
              SmartFlow
            </p>
          </div>
          <div className="mx-auto flex max-w-6xl flex-col gap-6 px-5 py-10 sm:flex-row sm:items-center sm:justify-between">
            <Logo tone="dark" />
            <div className="flex flex-wrap items-center gap-x-6 gap-y-2 text-[12.5px] text-white/35">
              <a href="#product" className="hover:text-white/70">Product</a>
              <a href="#surfaces" className="hover:text-white/70">Surfaces</a>
              <a href="#roles" className="hover:text-white/70">For teams</a>
              <Link to="/login" className="hover:text-white/70">Sign in</Link>
              <span>© {new Date().getFullYear()} SmartFlow</span>
            </div>
          </div>
        </footer>
      </main>
    </div>
  );
}

function HeroPreview() {
  return (
    <div className="relative mx-auto w-full max-w-[520px] animate-fade-up [animation-delay:120ms]">
      <div className="absolute -inset-10 rounded-full bg-coral-500/10 blur-3xl" />
      <div className="absolute -left-16 top-10 h-56 w-56 rounded-full bg-brand-500/20 blur-3xl" />
      <div className="relative rounded-[28px] border border-white/10 bg-white/[0.045] p-2 shadow-float backdrop-blur-sm">
        <div className="overflow-hidden rounded-[22px] border border-white/[0.08] bg-ink-900/95">
          <div className="flex items-center justify-between border-b border-white/[0.07] px-4 py-3">
            <div className="flex items-center gap-2">
              <span className="flex h-6 w-6 items-center justify-center rounded-lg bg-brand-500/15 text-[11.5px] font-bold text-brand-300">
                M
              </span>
              <div>
                <p className="text-[12px] font-semibold text-white/85">Meridian Bank</p>
                <p className="text-[11px] text-white/35">Main branch · Consultation</p>
              </div>
            </div>
            <span className="inline-flex items-center gap-1 rounded-full bg-emerald-400/10 px-2 py-0.5 text-[11px] font-semibold text-emerald-300">
              <span className="h-1 w-1 animate-pulse-soft rounded-full bg-emerald-400" /> LIVE
            </span>
          </div>

          <div className="grid grid-cols-[1.15fr_0.85fr] gap-3 p-4">
            <div className="rounded-2xl border border-white/[0.08] bg-gradient-to-b from-white/[0.06] to-transparent p-4">
              <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-white/30">Your ticket</p>
              <p className="mt-2 text-5xl font-semibold tracking-[-0.04em] tabular">A-042</p>
              <div className="mt-3 flex items-center gap-2">
                <span className="rounded-full bg-amber-400/10 px-2 py-0.5 text-[11px] font-semibold text-amber-300 ring-1 ring-amber-400/20">
                  Almost your turn
                </span>
              </div>
              <div className="mt-4 space-y-2">
                <div className="flex items-center justify-between text-[11.5px]">
                  <span className="text-white/35">Position</span>
                  <span className="font-semibold text-white/80">2nd in line</span>
                </div>
                <div className="h-1.5 overflow-hidden rounded-full bg-white/[0.07]">
                  <div className="h-full w-[72%] rounded-full bg-gradient-to-r from-brand-400 to-coral-400" />
                </div>
                <div className="flex items-center justify-between text-[11.5px]">
                  <span className="text-white/35">Estimated wait</span>
                  <span className="font-semibold text-white/80">≈ 9 min</span>
                </div>
              </div>
            </div>

            <div className="space-y-2">
              <div className="rounded-xl border border-white/[0.07] bg-white/[0.03] p-3">
                <p className="text-[11px] uppercase tracking-[0.12em] text-white/30">Now serving</p>
                <p className="mt-1 text-xl font-semibold tabular">A-040</p>
                <p className="text-[11px] text-white/35">Counter 03</p>
              </div>
              <div className="rounded-xl border border-white/[0.07] bg-white/[0.03] p-3">
                <p className="text-[11px] uppercase tracking-[0.12em] text-white/30">Waiting</p>
                <p className="mt-1 text-xl font-semibold tabular">12</p>
                <p className="text-[11px] text-white/35">across 3 services</p>
              </div>
              <div className="flex items-center justify-between rounded-xl border border-white/[0.07] bg-white/[0.03] p-3">
                <QrCode className="h-8 w-8 text-white/40" />
                <div className="text-right">
                  <p className="text-[11px] text-white/30">Scan to join</p>
                  <p className="text-[11px] font-semibold text-brand-300">smartflow.link</p>
                </div>
              </div>
            </div>
          </div>

          <div className="flex items-center justify-between border-t border-white/[0.07] px-4 py-2.5 text-[11px] text-white/30">
            <span>Live updates over WebSocket</span>
            <span className="flex items-center gap-1"><Layers className="h-3 w-3" /> Tenant-isolated</span>
          </div>
        </div>
      </div>

      <div className="absolute -bottom-6 -left-4 hidden w-52 rotate-[-4deg] rounded-2xl border border-line bg-white p-3.5 shadow-float sm:block">
        <div className="flex items-center justify-between">
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-[0.12em] text-slate-400">Ticket issued</p>
            <p className="mt-0.5 text-lg font-semibold tracking-tight text-ink-900 tabular">A-043</p>
          </div>
          <span className="flex h-8 w-8 items-center justify-center rounded-full bg-emerald-50 text-emerald-600">
            <Check className="h-4 w-4" />
          </span>
        </div>
        <p className="mt-1 text-[11.5px] text-slate-400">Saved to your link · updates live</p>
      </div>
    </div>
  );
}
