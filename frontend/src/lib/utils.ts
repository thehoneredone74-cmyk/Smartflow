import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";
import type { TicketStatus } from "./types";

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

export function initials(name: string): string {
  return name
    .split(" ")
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase())
    .join("");
}

export function formatTime(value: string | null | undefined): string {
  if (!value) return "—";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "—";
  return date.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
}

export function formatDateTime(value: string | null | undefined): string {
  if (!value) return "—";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "—";
  return date.toLocaleString([], {
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

export function formatDate(value: string | null | undefined): string {
  if (!value) return "—";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "—";
  return date.toLocaleDateString([], { month: "short", day: "numeric", year: "numeric" });
}

export function todayLabel(): string {
  return new Date().toLocaleDateString([], {
    weekday: "long",
    month: "short",
    day: "numeric",
  });
}

export function minutesLabel(minutes: number | null | undefined): string {
  if (minutes === null || minutes === undefined) return "—";
  if (minutes < 1) return "<1 min";
  if (minutes < 60) return `${Math.round(minutes)} min`;
  const hours = Math.floor(minutes / 60);
  const rest = Math.round(minutes % 60);
  return rest ? `${hours}h ${rest}m` : `${hours}h`;
}

export function timeAgo(value: string): string {
  const seconds = Math.max(0, Math.floor((Date.now() - new Date(value).getTime()) / 1000));
  if (seconds < 60) return "just now";
  const minutes = Math.floor(seconds / 60);
  if (minutes < 60) return `${minutes}m ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours}h ago`;
  const days = Math.floor(hours / 24);
  return `${days}d ago`;
}

export const statusMeta: Record<
  TicketStatus,
  { label: string; className: string; dot: string }
> = {
  waiting: {
    label: "Waiting",
    className: "bg-brand-50 text-brand-700 ring-brand-200",
    dot: "bg-brand-500",
  },
  called: {
    label: "Called",
    className: "bg-amber-50 text-amber-700 ring-amber-200",
    dot: "bg-amber-500",
  },
  serving: {
    label: "Serving",
    className: "bg-emerald-50 text-emerald-700 ring-emerald-200",
    dot: "bg-emerald-500",
  },
  completed: {
    label: "Completed",
    className: "bg-slate-100 text-slate-600 ring-slate-200",
    dot: "bg-slate-400",
  },
  cancelled: {
    label: "Cancelled",
    className: "bg-rose-50 text-rose-700 ring-rose-200",
    dot: "bg-rose-500",
  },
  no_show: {
    label: "No show",
    className: "bg-orange-50 text-orange-700 ring-orange-200",
    dot: "bg-orange-500",
  },
};

export const priorityMeta: Record<string, { label: string; className: string }> = {
  normal: { label: "Normal", className: "bg-slate-100 text-slate-600" },
  priority: { label: "Priority", className: "bg-violet-100 text-violet-700" },
  emergency: { label: "Emergency", className: "bg-rose-100 text-rose-700" },
};

export const actionLabels: Record<string, string> = {
  "ticket.created": "Ticket issued",
  "ticket.called": "Ticket called",
  "ticket.started": "Service started",
  "ticket.completed": "Service completed",
  "ticket.cancelled": "Ticket cancelled",
  "ticket.no_show": "Marked no-show",
  "ticket.recalled": "Ticket recalled",
  "ticket.transferred": "Ticket transferred",
  "service.created": "Service created",
  "service.updated": "Service updated",
  "service.deleted": "Service deleted",
  "counter.created": "Counter created",
  "counter.updated": "Counter updated",
  "counter.deleted": "Counter deleted",
  "counter.opened": "Counter opened",
  "counter.closed": "Counter closed",
  "employee.created": "Employee added",
  "employee.updated": "Employee updated",
  "organization.updated": "Organization updated",
  "settings.updated": "Settings updated",
  "hours.updated": "Hours updated",
  "queue.settings_updated": "Queue rules updated",
};

export function greeting(): string {
  const hour = new Date().getHours();
  if (hour < 12) return "Good morning";
  if (hour < 18) return "Good afternoon";
  return "Good evening";
}

export function serviceInitials(name: string): string {
  return name
    .split(" ")
    .slice(0, 2)
    .map((word) => word[0]?.toUpperCase())
    .join("");
}
