import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { ArrowRight, Clock, Ticket, Timer, Trash2, Users } from "lucide-react";
import { CustomerHeader } from "@/components/customer/CustomerHeader";
import { Logo } from "@/components/Logo";
import { StatusBadge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { EmptyState, Skeleton } from "@/components/ui/feedback";
import { api } from "@/lib/api";
import { loadTickets, removeTicket, ticketPath, type SavedTicket } from "@/lib/tickets";
import { formatDateTime, minutesLabel } from "@/lib/utils";
import type { TicketSnapshot } from "@/lib/types";

export default function MyTickets() {
  const [tickets, setTickets] = useState<SavedTicket[]>(() => loadTickets());

  useEffect(() => {
    const sync = () => setTickets(loadTickets());
    window.addEventListener("smartflow:tickets", sync);
    window.addEventListener("storage", sync);
    return () => {
      window.removeEventListener("smartflow:tickets", sync);
      window.removeEventListener("storage", sync);
    };
  }, []);

  return (
    <div className="min-h-screen bg-surface">
      <CustomerHeader />
      <main className="mx-auto w-full max-w-3xl px-4 pb-16 pt-8 sm:px-6">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <p className="text-[12px] font-semibold uppercase tracking-[0.14em] text-brand-600">Saved on this device</p>
            <h1 className="mt-1.5 text-[26px] font-semibold tracking-[-0.03em] text-ink-900">My tickets</h1>
            <p className="mt-1 text-[12px] text-muted">Tickets you took from a branch link on this browser.</p>
          </div>
          <Link to="/" className="text-[12.5px] font-semibold text-brand-600 hover:text-brand-700">
            SmartFlow home
          </Link>
        </div>

        <div className="mt-6 space-y-3">
          {tickets.length === 0 ? (
            <div className="rounded-2xl border border-line bg-white shadow-card">
              <EmptyState
                icon={<Ticket className="h-5 w-5" />}
                title="No saved tickets yet"
                description="Scan the QR code at your branch or open the link they shared. Your tickets will appear here automatically."
                action={
                  <Link to="/">
                    <Button variant="secondary" size="sm">Explore SmartFlow</Button>
                  </Link>
                }
              />
            </div>
          ) : (
            tickets.map((ticket) => (
              <SavedTicketCard
                key={ticket.token}
                saved={ticket}
                onRemove={() => removeTicket(ticket.token)}
              />
            ))
          )}
        </div>

        <div className="mt-8 flex items-center justify-between border-t border-line pt-5 text-[12px] text-slate-400">
          <span>Tickets are stored in this browser only.</span>
          <Logo showWordmark={false} />
        </div>
      </main>
    </div>
  );
}

function SavedTicketCard({ saved, onRemove }: { saved: SavedTicket; onRemove: () => void }) {
  const query = useQuery<TicketSnapshot>({
    queryKey: ["saved-ticket", saved.token],
    queryFn: () => api.get<TicketSnapshot>(`/api/public/tickets/${saved.token}`),
    retry: 0,
    refetchInterval: 60_000,
  });

  const ticket = query.data;
  const missing = query.isError;
  const active = ticket?.status === "waiting" || ticket?.status === "called" || ticket?.status === "serving";

  return (
    <div className="rounded-2xl border border-line bg-white p-4 shadow-card transition hover:border-slate-300 sm:p-5">
      <div className="flex items-start gap-4">
        <Link
          to={ticketPath(saved.token)}
          className="flex h-14 w-14 shrink-0 items-center justify-center rounded-xl bg-ink-900 font-mono text-[15px] font-semibold text-white"
        >
          {saved.number}
        </Link>
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <Link to={ticketPath(saved.token)} className="text-[14px] font-semibold text-slate-900 hover:text-brand-700">
              {saved.service}
            </Link>
            {ticket ? <StatusBadge status={ticket.status} /> : missing ? (
              <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-[11.5px] font-semibold text-slate-500">No longer available</span>
            ) : null}
          </div>
          <p className="mt-0.5 truncate text-[12.5px] text-muted">{saved.orgName}</p>

          {query.isLoading ? (
            <Skeleton className="mt-3 h-3 w-48" />
          ) : ticket ? (
            <div className="mt-2.5 flex flex-wrap items-center gap-x-4 gap-y-1.5 text-[12px] text-slate-500">
              <span className="inline-flex items-center gap-1"><Clock className="h-3.5 w-3.5 text-slate-400" /> {formatDateTime(ticket.created_at)}</span>
              {ticket.status === "waiting" ? (
                <>
                  <span className="inline-flex items-center gap-1"><Users className="h-3.5 w-3.5 text-slate-400" /> {ticket.people_ahead} ahead</span>
                  <span className="inline-flex items-center gap-1"><Timer className="h-3.5 w-3.5 text-slate-400" /> ≈ {minutesLabel(ticket.estimated_wait_minutes)}</span>
                </>
              ) : ticket.counter ? (
                <span className="inline-flex items-center gap-1">{ticket.counter.name}</span>
              ) : null}
            </div>
          ) : (
            <p className="mt-2 text-[12px] text-muted">This ticket link is no longer valid.</p>
          )}
        </div>

        <div className="flex shrink-0 flex-col items-end gap-2">
          <Link
            to={ticketPath(saved.token)}
            className="inline-flex items-center gap-1 rounded-xl bg-slate-900 px-3 py-2 text-[12px] font-semibold text-white transition hover:bg-ink-800"
          >
            {active ? "Track" : "Open"} <ArrowRight className="h-3 w-3" />
          </Link>
          <button
            onClick={onRemove}
            className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[11.5px] font-medium text-slate-400 transition hover:bg-rose-50 hover:text-rose-600"
          >
            <Trash2 className="h-3 w-3" /> Remove
          </button>
        </div>
      </div>
    </div>
  );
}
