export interface SavedTicket {
  token: string;
  number: string;
  service: string;
  orgSlug: string;
  orgName: string;
  createdAt: string;
}

const STORAGE_KEY = "smartflow.tickets";

export function loadTickets(): SavedTicket[] {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as SavedTicket[]) : [];
  } catch {
    return [];
  }
}

function persist(tickets: SavedTicket[]) {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(tickets.slice(0, 20)));
  } catch {
    /* storage unavailable */
  }
  window.dispatchEvent(new CustomEvent("smartflow:tickets"));
}

export function saveTicket(ticket: SavedTicket) {
  const existing = loadTickets().filter((item) => item.token !== ticket.token);
  persist([ticket, ...existing]);
}

export function removeTicket(token: string) {
  persist(loadTickets().filter((item) => item.token !== token));
}

export function ticketPath(token: string) {
  return `/t/${token}`;
}
