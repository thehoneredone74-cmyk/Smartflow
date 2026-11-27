import { useEffect, useRef, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowUpRight, Maximize, Volume2, VolumeX, Wifi, WifiOff } from "lucide-react";
import { Logo } from "@/components/Logo";
import { ErrorState, PageLoader } from "@/components/ui/feedback";
import { useNow, useSocket } from "@/hooks/useRealtime";
import { api } from "@/lib/api";
import { cn } from "@/lib/utils";
import type { DisplayPayload } from "@/lib/types";

function timeParts(now: Date, timezone?: string) {
  try {
    const zone = timezone || undefined;
    const time = new Intl.DateTimeFormat("en-GB", {
      hour: "2-digit",
      minute: "2-digit",
      hour12: false,
      timeZone: zone,
    }).format(now);
    const date = new Intl.DateTimeFormat("en-US", {
      weekday: "long",
      month: "long",
      day: "numeric",
      timeZone: zone,
    }).format(now);
    return { time, date };
  } catch {
    return {
      time: now.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }),
      date: now.toLocaleDateString([], { weekday: "long", month: "long", day: "numeric" }),
    };
  }
}

function speakTicket(number: string, counter: string | null) {
  if (typeof window === "undefined" || !("speechSynthesis" in window)) return;
  const spoken = number
    .split("")
    .map((char) => (char === "-" ? " " : char))
    .join(" ");
  const message = `Ticket ${spoken}. Please proceed to ${counter ?? "the service counter"}.`;
  const utterance = new SpeechSynthesisUtterance(message);
  utterance.rate = 0.92;
  utterance.pitch = 1;
  utterance.volume = 1;
  window.speechSynthesis.cancel();
  window.speechSynthesis.speak(utterance);
}

export default function DisplayScreen() {
  const { slug = "" } = useParams();
  const [audio, setAudio] = useState(() => {
    try {
      return window.localStorage.getItem("smartflow.display.audio") === "on";
    } catch {
      return false;
    }
  });
  const [isFullscreen, setIsFullscreen] = useState(false);
  const announced = useRef<Set<string>>(new Set());
  const initialized = useRef(false);
  const now = useNow(1000);
  const queryClient = useQueryClient();

  const query = useQuery<DisplayPayload>({
    queryKey: ["display", slug],
    queryFn: () => api.get<DisplayPayload>(`/api/public/orgs/${slug}/display`),
    refetchInterval: 30_000,
    retry: 1,
  });

  const payload = query.data;

  const { connected } = useSocket(slug ? `/ws/display/${slug}` : null, {
    onMessage: (message) => {
      if (message?.type === "display.updated" && message.payload) {
        queryClient.setQueryData(["display", slug], message.payload);
      }
    },
  });

  useEffect(() => {
    const onFullscreen = () => setIsFullscreen(Boolean(document.fullscreenElement));
    document.addEventListener("fullscreenchange", onFullscreen);
    return () => document.removeEventListener("fullscreenchange", onFullscreen);
  }, []);

  useEffect(() => {
    if (payload) document.title = `${payload.org.name} · Queue display`;
    return () => {
      document.title = "SmartFlow — Queues Made Quiet";
    };
  }, [payload?.org.name]);

  useEffect(() => {
    if (!payload) return;
    if (!initialized.current) {
      payload.recent.forEach((item) => announced.current.add(item.id));
      initialized.current = true;
      return;
    }
    const fresh = payload.recent.filter((item) => !announced.current.has(item.id));
    fresh.forEach((item) => announced.current.add(item.id));
    if (audio && fresh.length > 0) {
      const item = fresh.find((row) => row.status === "called") ?? fresh[0];
      speakTicket(item.number, item.counter);
    }
  }, [payload, audio]);

  const toggleAudio = () => {
    const next = !audio;
    setAudio(next);
    try {
      window.localStorage.setItem("smartflow.display.audio", next ? "on" : "off");
    } catch {
      /* storage unavailable */
    }
    if (!next && "speechSynthesis" in window) window.speechSynthesis.cancel();
  };

  const toggleFullscreen = async () => {
    try {
      if (document.fullscreenElement) await document.exitFullscreen();
      else await document.documentElement.requestFullscreen();
    } catch {
      /* fullscreen may be blocked */
    }
  };

  if (query.isLoading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-ink-950">
        <PageLoader label="Connecting the display" />
      </div>
    );
  }

  if (query.error || !payload) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-ink-950 px-6">
        <ErrorState
          title="Display unavailable"
          message="This display link is invalid or the organization is not active. Check the address or ask an administrator."
          onRetry={() => query.refetch()}
        />
      </div>
    );
  }

  const { time, date } = timeParts(now, payload.org.timezone);
  const primary = payload.recent[0] ?? null;
  const others = payload.recent.slice(1, 6);
  const isServing = primary?.status === "serving";

  return (
    <div className="relative min-h-screen overflow-hidden bg-ink-950 text-white">
      <div className="pointer-events-none absolute inset-0 grid-lines opacity-40" />
      <div className="pointer-events-none absolute -left-40 top-0 h-[560px] w-[560px] rounded-full bg-brand-600/20 blur-3xl" />
      <div className="pointer-events-none absolute -right-40 bottom-0 h-[560px] w-[560px] rounded-full bg-coral-500/10 blur-3xl" />

      <div className="relative flex min-h-screen flex-col px-5 py-5 sm:px-8 lg:px-12 lg:py-7">
        <header className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-4">
            <Logo tone="dark" />
            <span className="hidden h-8 w-px bg-white/15 sm:block" />
            <div className="hidden sm:block">
              <p className="text-[clamp(1rem,1.6vw,1.6rem)] font-semibold leading-tight text-white/95">
                {payload.org.name}
              </p>
              <p className="text-[clamp(0.75rem,1vw,1rem)] uppercase tracking-[0.18em] text-coral-300/90">
                Queue display
              </p>
            </div>
          </div>

          <div className="flex items-center gap-4 sm:gap-6">
            <div className="hidden items-center gap-2 rounded-full border border-white/10 bg-white/[0.05] px-4 py-2 text-[clamp(0.8rem,1.1vw,1.1rem)] font-semibold sm:flex">
              {connected ? <Wifi className="h-4 w-4 text-emerald-300" /> : <WifiOff className="h-4 w-4 text-amber-300" />}
              <span className={connected ? "text-emerald-200" : "text-amber-200"}>
                {connected ? "Live" : "Reconnecting"}
              </span>
            </div>
            <div className="text-right">
              <p className="font-mono text-[clamp(1.8rem,3.2vw,3.2rem)] font-semibold leading-none tabular">{time}</p>
              <p className="mt-1 text-[clamp(0.75rem,1vw,1rem)] text-white/55">{date}</p>
            </div>
            <div className="flex items-center gap-2">
              <button
                onClick={toggleAudio}
                title={audio ? "Mute announcements" : "Enable spoken announcements"}
                className={cn(
                  "flex h-12 items-center gap-2 rounded-xl border px-4 text-[clamp(0.8rem,1.05vw,1.05rem)] font-semibold transition",
                  audio
                    ? "border-coral-400/40 bg-coral-500/15 text-coral-200 hover:bg-coral-500/25"
                    : "border-white/15 bg-white/[0.05] text-white/60 hover:text-white",
                )}
              >
                {audio ? <Volume2 className="h-5 w-5" /> : <VolumeX className="h-5 w-5" />}
                <span className="hidden md:inline">{audio ? "Sound on" : "Sound off"}</span>
              </button>
              <button
                onClick={toggleFullscreen}
                title={isFullscreen ? "Exit full screen" : "Full screen"}
                className="flex h-12 w-12 items-center justify-center rounded-xl border border-white/15 bg-white/[0.05] text-white/60 transition hover:text-white"
              >
                <Maximize className="h-5 w-5" />
              </button>
            </div>
          </div>
        </header>

        <main className="mt-6 grid flex-1 gap-4 lg:mt-8 lg:grid-cols-[1.6fr_1fr] lg:gap-6">
          <section className="relative flex flex-col justify-between overflow-hidden rounded-[26px] border border-white/10 bg-gradient-to-br from-white/[0.06] via-white/[0.02] to-transparent p-6 sm:p-9">
            <div className="pointer-events-none absolute -right-24 -top-24 h-80 w-80 rounded-full bg-coral-500/[0.08] blur-3xl" />
            <div className="relative flex items-start justify-between gap-4">
              <div>
                <p className="text-[clamp(0.95rem,1.5vw,1.5rem)] font-semibold uppercase tracking-[0.24em] text-coral-300">
                  Now serving
                </p>
                <p className="mt-1.5 text-[clamp(1rem,1.5vw,1.5rem)] text-white/65">
                  {primary ? `${primary.service}${primary.counter ? ` · ${primary.counter}` : ""}` : "The desk is ready for the next ticket"}
                </p>
              </div>
              {primary ? (
                <span
                  className={cn(
                    "inline-flex shrink-0 items-center gap-2 rounded-full px-4 py-1.5 text-[clamp(0.85rem,1.2vw,1.2rem)] font-semibold uppercase tracking-[0.1em] ring-1 ring-inset",
                    isServing
                      ? "bg-emerald-400/10 text-emerald-200 ring-emerald-400/30"
                      : "bg-amber-400/10 text-amber-200 ring-amber-400/30",
                  )}
                >
                  <span className={cn("h-2 w-2 animate-pulse-soft rounded-full", isServing ? "bg-emerald-400" : "bg-amber-400")} />
                  {isServing ? "In service" : "Called"}
                </span>
              ) : null}
            </div>

            <div className="relative py-6 sm:py-8">
              <p className="font-mono text-[clamp(5.5rem,16vw,14rem)] font-semibold leading-[0.85] tracking-[-0.02em] tabular">
                {primary?.number ?? "—"}
              </p>
              {primary?.counter ? (
                <div className="mt-6 inline-flex items-center gap-3 rounded-2xl border border-coral-400/30 bg-coral-500/10 px-5 py-3">
                  <span className="text-[clamp(0.85rem,1.1vw,1.1rem)] uppercase tracking-[0.16em] text-coral-200/80">
                    Go to
                  </span>
                  <span className="text-[clamp(1.4rem,2.4vw,2.4rem)] font-semibold leading-none text-white">
                    {primary.counter}
                  </span>
                </div>
              ) : null}
            </div>

            <div className="relative flex flex-wrap items-end justify-between gap-4 border-t border-white/[0.1] pt-5">
              <div>
                <p className="text-[clamp(0.8rem,1.1vw,1.1rem)] font-semibold uppercase tracking-[0.18em] text-white/55">
                  Waiting now
                </p>
                <p className="mt-1 text-[clamp(2.4rem,4.2vw,4.2rem)] font-semibold leading-none tabular">
                  {payload.waiting_count}
                </p>
              </div>
              <p className="max-w-md text-right text-[clamp(0.9rem,1.25vw,1.25rem)] leading-relaxed text-white/55">
                Please watch this screen. Numbers update automatically when staff calls the next ticket.
              </p>
            </div>
          </section>

          <section className="flex flex-col rounded-[26px] border border-white/10 bg-white/[0.03] p-5 sm:p-6">
            <div className="flex items-center justify-between">
              <p className="text-[clamp(0.9rem,1.3vw,1.3rem)] font-semibold uppercase tracking-[0.2em] text-white/70">
                Recently called
              </p>
              <span className="flex items-center gap-1.5 text-[clamp(0.75rem,1vw,1rem)] text-white/45">
                Last 12 hours <ArrowUpRight className="h-4 w-4" />
              </span>
            </div>

            <div className="mt-4 flex-1 space-y-3">
              {others.length === 0 ? (
                <div className="flex h-full min-h-48 flex-col items-center justify-center rounded-2xl border border-dashed border-white/15 px-4 text-center">
                  <p className="text-[clamp(1.05rem,1.5vw,1.5rem)] font-semibold text-white/75">No other calls yet</p>
                  <p className="mt-1.5 text-[clamp(0.85rem,1.15vw,1.15rem)] leading-relaxed text-white/50">
                    Recently called numbers will appear here as the queue moves.
                  </p>
                </div>
              ) : (
                others.map((item) => (
                  <div
                    key={item.id}
                    className="flex items-center gap-4 rounded-2xl border border-white/[0.08] bg-white/[0.04] px-4 py-3.5"
                  >
                    <span className="font-mono text-[clamp(1.5rem,2.6vw,2.6rem)] font-semibold leading-none tabular">
                      {item.number}
                    </span>
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-[clamp(0.85rem,1.15vw,1.15rem)] text-white/65">{item.service}</p>
                      <p className="text-[clamp(0.75rem,1vw,1rem)] text-white/45">
                        {item.status === "serving" ? "In service" : "Called"}
                      </p>
                    </div>
                    <span className="shrink-0 rounded-xl border border-white/15 bg-white/[0.06] px-3 py-1.5 text-[clamp(0.9rem,1.3vw,1.3rem)] font-semibold text-white/85">
                      {item.counter ?? "—"}
                    </span>
                  </div>
                ))
              )}
            </div>

            <div className="mt-4 flex items-center justify-between rounded-xl border border-white/[0.08] bg-white/[0.03] px-4 py-3 text-[clamp(0.8rem,1.05vw,1.05rem)] text-white/55">
              <span className="inline-flex items-center gap-2">
                {audio ? <Volume2 className="h-4 w-4 text-coral-300" /> : <VolumeX className="h-4 w-4" />}
                {audio ? "Spoken announcements on" : "Spoken announcements off"}
              </span>
              <span>{payload.org.timezone?.replace("_", " ") ?? "Local time"}</span>
            </div>
          </section>
        </main>

        <footer className="mt-5 flex flex-wrap items-center justify-between gap-3 border-t border-white/[0.08] pt-4 text-[clamp(0.85rem,1.15vw,1.15rem)] text-white/50">
          <span>
            {payload.org.name} · Please have your documents ready when your number is called.
          </span>
          <span className="inline-flex items-center gap-4">
            <Link to={`/q/${payload.org.slug}`} className="font-semibold text-coral-300/90 hover:text-coral-200">
              Take a ticket
            </Link>
            <span>Powered by SmartFlow</span>
          </span>
        </footer>
      </div>
    </div>
  );
}