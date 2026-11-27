import { useEffect, useMemo, useState } from "react";
import { Link, NavLink, Outlet, useLocation, useNavigate } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Bell,
  Building2,
  CalendarDays,
  ChartNoAxesCombined,
  CheckCheck,
  ChevronDown,
  CircleUser,
  ExternalLink,
  History,
  Layers,
  LayoutDashboard,
  ListOrdered,
  LogOut,
  Menu,
  Monitor,
  MonitorSmartphone,
  Radio,
  Settings,
  Users,
  X,
  type LucideIcon,
} from "lucide-react";
import { toast } from "sonner";
import { Logo } from "@/components/Logo";
import { Dropdown, DropdownContent, DropdownItem, DropdownLabel, DropdownSeparator, DropdownTrigger } from "@/components/ui/dropdown";
import { useAuth } from "@/hooks/useAuth";
import { useOrg } from "@/hooks/useOrg";
import { useQueueEvents } from "@/hooks/useRealtime";
import { api } from "@/lib/api";
import { cn, initials, timeAgo, todayLabel } from "@/lib/utils";
import type { NotificationFeed } from "@/lib/types";

const adminNav: Array<{ to: string; label: string; icon: LucideIcon; end?: boolean }> = [
  { to: "/admin/dashboard", label: "Dashboard", icon: LayoutDashboard },
  { to: "/admin/queues", label: "Live Queues", icon: ListOrdered },
  { to: "/admin/services", label: "Services", icon: Layers },
  { to: "/admin/counters", label: "Counters", icon: MonitorSmartphone },
  { to: "/admin/employees", label: "Employees", icon: Users },
  { to: "/admin/analytics", label: "Analytics", icon: ChartNoAxesCombined },
  { to: "/admin/settings", label: "Settings", icon: Settings },
  { to: "/profile", label: "Profile", icon: CircleUser },
];

const staffNav: Array<{ to: string; label: string; icon: LucideIcon; end?: boolean }> = [
  { to: "/staff", label: "Live Desk", icon: Radio, end: true },
  { to: "/staff/history", label: "Today's History", icon: History, end: false },
  { to: "/profile", label: "Profile", icon: CircleUser, end: false },
];

const pageMeta: Array<[string, string, string]> = [
  ["/admin/dashboard", "Dashboard", "A live pulse of today's service floor."],
  ["/admin/queues", "Live Queues", "Every waiting ticket, counter and call in real time."],
  ["/admin/services", "Services", "Design the queue lines your customers join."],
  ["/admin/counters", "Counters", "Open desks, map services and keep the floor moving."],
  ["/admin/employees", "Employees", "Manage your team, roles and counter assignments."],
  ["/admin/analytics", "Analytics", "Operational truth, computed from every ticket."],
  ["/admin/settings", "Settings", "Queue rules, opening hours and organization profile."],
  ["/staff/history", "Today's History", "Everything you served on this shift."],
  ["/staff", "Live Desk", "Call, serve and complete — one clear flow."],
  ["/profile", "Profile", "Your account and security."],
];

function useMeta(pathname: string) {
  return useMemo(() => {
    const match = pageMeta.find(([prefix]) => pathname === prefix || pathname.startsWith(`${prefix}/`));
    return match ?? ["", "Workspace", ""];
  }, [pathname]);
}

export function AppShell() {
  const { me, logout } = useAuth();
  const { org, organizations, role, chooseOrg } = useOrg();
  const { connected } = useQueueEvents(org?.slug ?? null);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const location = useLocation();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [, title, subtitle] = useMeta(location.pathname);
  const isStaff = role === "staff";

  useEffect(() => {
    setMobileOpen(false);
    window.scrollTo({ top: 0 });
  }, [location.pathname]);

  const notifications = useQuery<NotificationFeed>({
    queryKey: ["notifications", org?.slug],
    queryFn: () => api.get<NotificationFeed>(`/api/orgs/${org?.slug}/notifications`),
    enabled: Boolean(org?.slug),
    refetchInterval: 30_000,
  });

  if (!me || !org) return null;

  const unread = notifications.data?.unread ?? 0;

  const markRead = async (id: string) => {
    try {
      await api.post(`/api/orgs/${org.slug}/notifications/${id}/read`);
      await queryClient.invalidateQueries({ queryKey: ["notifications"] });
    } catch {
      toast.error("Could not update the notification");
    }
  };

  const markAll = async () => {
    try {
      await api.post(`/api/orgs/${org.slug}/notifications/read-all`);
      await queryClient.invalidateQueries({ queryKey: ["notifications"] });
    } catch {
      toast.error("Could not update notifications");
    }
  };

  const handleLogout = async () => {
    setMenuOpen(false);
    try {
      await logout();
    } catch {
      /* clear the local session view regardless */
    }
    navigate("/login", { replace: true });
  };

  const publicPath = `/q/${org.slug}`;
  const displayPath = `/display/${org.slug}`;

  const sidebar = (
    <SidebarContent
      orgName={org.name}
      role={role}
      organizations={organizations}
      activeSlug={org.slug}
      onChooseOrg={chooseOrg}
      connected={connected}
      isStaff={isStaff}
      publicPath={publicPath}
      displayPath={displayPath}
      onNavigate={() => setMobileOpen(false)}
    />
  );

  return (
    <div className="min-h-screen bg-surface">
      <aside className="fixed inset-y-0 left-0 z-40 hidden w-[264px] lg:block">{sidebar}</aside>

      {mobileOpen ? (
        <div className="fixed inset-0 z-50 lg:hidden">
          <div className="absolute inset-0 bg-ink-950/50 backdrop-blur-[2px]" onClick={() => setMobileOpen(false)} />
          <aside className="absolute inset-y-0 left-0 w-[280px] animate-fade-in shadow-float">
            <button
              onClick={() => setMobileOpen(false)}
              className="absolute right-3 top-3 z-10 rounded-lg bg-white/10 p-2 text-white/70 hover:text-white"
              aria-label="Close navigation"
            >
              <X className="h-4 w-4" />
            </button>
            {sidebar}
          </aside>
        </div>
      ) : null}

      <div className="lg:pl-[264px]">
        <header className="sticky top-0 z-30 border-b border-line bg-white/80 backdrop-blur-xl">
          <div className="flex h-16 items-center gap-3 px-4 lg:px-8">
            <button
              onClick={() => setMobileOpen(true)}
              className="rounded-xl p-2 text-slate-500 transition hover:bg-slate-100 hover:text-slate-800 lg:hidden"
              aria-label="Open navigation"
            >
              <Menu className="h-5 w-5" />
            </button>
            <div className="min-w-0">
              <h1 className="truncate text-[15px] font-semibold tracking-tight text-ink-900">{title}</h1>
              <p className="hidden truncate text-[12px] text-muted sm:block">{subtitle}</p>
            </div>

            <div className="ml-auto flex items-center gap-2">
              <span className="hidden items-center gap-1.5 rounded-full border border-line bg-white px-2.5 py-1 text-[12px] font-medium text-slate-500 md:inline-flex">
                <CalendarDays className="h-3.5 w-3.5 text-slate-400" />
                {todayLabel()}
              </span>
              <span
                className={cn(
                  "hidden items-center gap-1.5 rounded-full px-2.5 py-1 text-[12px] font-semibold sm:inline-flex",
                  connected ? "bg-emerald-50 text-emerald-700" : "bg-amber-50 text-amber-700",
                )}
                title={connected ? "Realtime connection active" : "Reconnecting to live updates"}
              >
                <span className={cn("h-1.5 w-1.5 rounded-full", connected ? "animate-pulse-soft bg-emerald-500" : "bg-amber-500")} />
                {connected ? "Live" : "Reconnecting"}
              </span>

              <Dropdown>
                <DropdownTrigger asChild>
                  <button
                    className="relative rounded-xl p-2 text-slate-500 transition hover:bg-slate-100 hover:text-slate-800"
                    aria-label="Notifications"
                  >
                    <Bell className="h-[18px] w-[18px]" />
                    {unread > 0 ? (
                      <span className="absolute -right-0.5 -top-0.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-coral-500 px-1 text-[11px] font-bold text-white ring-2 ring-white">
                        {unread > 9 ? "9+" : unread}
                      </span>
                    ) : null}
                  </button>
                </DropdownTrigger>
                <DropdownContent align="end" className="w-[360px] p-0">
                  <div className="flex items-center justify-between border-b border-line px-4 py-3">
                    <div>
                      <p className="text-sm font-semibold text-slate-900">Notifications</p>
                      <p className="text-[12px] text-muted">{unread ? `${unread} unread` : "You are all caught up"}</p>
                    </div>
                    {unread > 0 ? (
                      <button
                        onClick={markAll}
                        className="inline-flex items-center gap-1 text-[12px] font-semibold text-brand-600 hover:text-brand-700"
                      >
                        <CheckCheck className="h-3.5 w-3.5" />
                        Mark all read
                      </button>
                    ) : null}
                  </div>
                  <div className="max-h-[360px] overflow-y-auto p-1.5">
                    {notifications.isLoading ? (
                      <div className="space-y-2 p-3">
                        <div className="h-3 w-2/3 animate-pulse rounded bg-slate-100" />
                        <div className="h-3 w-1/2 animate-pulse rounded bg-slate-100" />
                      </div>
                    ) : notifications.data?.items.length ? (
                      notifications.data.items.map((item) => (
                        <button
                          key={item.id}
                          onClick={() => !item.read && markRead(item.id)}
                          className={cn(
                            "flex w-full gap-2.5 rounded-xl px-2.5 py-2.5 text-left transition hover:bg-slate-50",
                            !item.read && "bg-brand-50/40",
                          )}
                        >
                          <span className={cn("mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full", item.read ? "bg-slate-200" : "bg-brand-500")} />
                          <span className="min-w-0 flex-1">
                            <span className="flex items-baseline justify-between gap-2">
                              <span className="truncate text-[12px] font-semibold text-slate-800">{item.title}</span>
                              <span className="shrink-0 text-[11.5px] text-slate-400">{timeAgo(item.created_at)}</span>
                            </span>
                            <span className="mt-0.5 line-clamp-2 block text-[12px] leading-relaxed text-muted">{item.body}</span>
                          </span>
                        </button>
                      ))
                    ) : (
                      <p className="px-4 py-8 text-center text-xs text-muted">Queue alerts and assignments will appear here.</p>
                    )}
                  </div>
                  <div className="border-t border-line px-4 py-2.5">
                    <Link to={isStaff ? "/staff" : "/admin/queues"} className="text-[12px] font-semibold text-brand-600 hover:text-brand-700">
                      Open {isStaff ? "live desk" : "live queues"} →
                    </Link>
                  </div>
                </DropdownContent>
              </Dropdown>

              <Dropdown open={menuOpen} onOpenChange={setMenuOpen}>
                <DropdownTrigger asChild>
                  <button className="flex items-center gap-2 rounded-xl p-1 pl-1.5 transition hover:bg-slate-100">
                    <span className="flex h-8 w-8 items-center justify-center rounded-full bg-brand-100 text-[12px] font-bold text-brand-700">
                      {initials(me.user.full_name)}
                    </span>
                    <span className="hidden text-left xl:block">
                      <span className="block max-w-[140px] truncate text-[12px] font-semibold leading-tight text-slate-800">
                        {me.user.full_name}
                      </span>
                      <span className="block text-[11.5px] capitalize leading-tight text-muted">{role}</span>
                    </span>
                    <ChevronDown className="hidden h-3.5 w-3.5 text-slate-400 xl:block" />
                  </button>
                </DropdownTrigger>
                <DropdownContent align="end" className="w-60">
                  <div className="px-2.5 py-2">
                    <p className="truncate text-[13px] font-semibold text-slate-900">{me.user.full_name}</p>
                    <p className="truncate text-[12px] text-muted">{me.user.email}</p>
                  </div>
                  <DropdownSeparator />
                  <DropdownItem icon={<CircleUser className="h-4 w-4" />} onSelect={() => navigate("/profile")}>
                    Profile & security
                  </DropdownItem>
                  <DropdownItem
                    icon={<ExternalLink className="h-4 w-4" />}
                    onSelect={() => window.open(publicPath, "_blank", "noopener")}
                  >
                    Customer portal
                  </DropdownItem>
                  <DropdownItem
                    icon={<Monitor className="h-4 w-4" />}
                    onSelect={() => window.open(displayPath, "_blank", "noopener")}
                  >
                    Display screen
                  </DropdownItem>
                  <DropdownSeparator />
                  <DropdownItem icon={<LogOut className="h-4 w-4" />} destructive onSelect={handleLogout}>
                    Sign out
                  </DropdownItem>
                </DropdownContent>
              </Dropdown>
            </div>
          </div>
        </header>

        <main className="mx-auto w-full max-w-[1280px] px-4 py-6 lg:px-8 lg:py-8">
          <Outlet />
        </main>
      </div>
    </div>
  );
}

function SidebarContent({
  orgName,
  role,
  organizations,
  activeSlug,
  onChooseOrg,
  connected,
  isStaff,
  publicPath,
  displayPath,
  onNavigate,
}: {
  orgName: string;
  role: string | undefined;
  organizations: Array<{ id: string; slug: string; name: string; role: string }>;
  activeSlug: string;
  onChooseOrg: (slug: string) => void;
  connected: boolean;
  isStaff: boolean;
  publicPath: string;
  displayPath: string;
  onNavigate: () => void;
}) {
  const nav = isStaff ? staffNav : adminNav;
  return (
    <div className="relative flex h-full flex-col bg-ink-950 text-white">
      <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(80%_40%_at_0%_0%,rgba(234,90,56,0.12),transparent_60%)]" />
      <div className="relative flex h-16 items-center border-b border-white/10 px-5">
        <Link to={isStaff ? "/staff" : "/admin/dashboard"} onClick={onNavigate}>
          <Logo tone="dark" />
        </Link>
      </div>

      <div className="relative px-3 pt-4">
        <Dropdown>
          <DropdownTrigger asChild>
            <button className="flex w-full items-center gap-2.5 rounded-xl border border-white/10 bg-white/[0.04] px-3 py-2.5 text-left transition hover:bg-white/[0.08]">
              <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-brand-500/15 text-brand-300">
                <Building2 className="h-3.5 w-3.5" />
              </span>
              <span className="min-w-0 flex-1">
                <span className="block truncate text-[12px] font-semibold text-white">{orgName}</span>
                <span className="block text-[11.5px] capitalize text-white/40">{role} workspace</span>
              </span>
              <ChevronDown className="h-3.5 w-3.5 text-white/40" />
            </button>
          </DropdownTrigger>
          <DropdownContent align="start" className="w-[236px]">
            <DropdownLabel>Workspaces</DropdownLabel>
            {organizations.map((item) => (
              <DropdownItem
                key={item.id}
                selected={item.slug === activeSlug}
                onSelect={() => {
                  onChooseOrg(item.slug);
                  onNavigate();
                }}
              >
                <span className="block max-w-[150px] truncate">{item.name}</span>
              </DropdownItem>
            ))}
            <DropdownSeparator />
            <DropdownItem icon={<ExternalLink className="h-4 w-4" />} onSelect={() => window.open(publicPath, "_blank", "noopener")}>
              Customer portal
            </DropdownItem>
            <DropdownItem icon={<Monitor className="h-4 w-4" />} onSelect={() => window.open(displayPath, "_blank", "noopener")}>
              Display screen
            </DropdownItem>
          </DropdownContent>
        </Dropdown>
      </div>

      <nav className="relative mt-5 flex-1 space-y-0.5 overflow-y-auto px-3 pb-4">
        <p className="px-3 pb-2 text-[11.5px] font-semibold uppercase tracking-[0.14em] text-white/30">
          {isStaff ? "Your shift" : "Workspace"}
        </p>
        {nav.map((item) => (
          <NavLink
            key={item.to}
            to={item.to}
            end={item.end}
            onClick={onNavigate}
            className={({ isActive }) =>
              cn(
                "group flex items-center gap-2.5 rounded-xl px-3 py-2.5 text-[13px] font-medium transition-colors",
                isActive
                  ? "bg-white/[0.09] text-white shadow-[inset_0_1px_0_rgba(255,255,255,0.06)]"
                  : "text-white/55 hover:bg-white/[0.05] hover:text-white",
              )
            }
          >
            {({ isActive }) => (
              <>
                <item.icon className={cn("h-4 w-4", isActive ? "text-brand-300" : "text-white/35 group-hover:text-white/70")} />
                {item.label}
                {isActive ? <span className="ml-auto h-1.5 w-1.5 rounded-full bg-coral-400" /> : null}
              </>
            )}
          </NavLink>
        ))}
      </nav>

      <div className="relative border-t border-white/10 p-3">
        <div className="rounded-xl border border-white/10 bg-white/[0.035] p-3">
          <div className="flex items-center gap-2">
            <span className={cn("h-1.5 w-1.5 rounded-full", connected ? "animate-pulse-soft bg-emerald-400" : "bg-amber-400")} />
            <span className="text-[12px] font-semibold text-white/80">{connected ? "Realtime connected" : "Reconnecting…"}</span>
          </div>
          <p className="mt-1 text-[11.5px] leading-relaxed text-white/35">
            Ticket calls, positions and analytics stream to every screen.
          </p>
        </div>
        <div className="mt-3 flex items-center justify-between px-1">
          <span className="text-[11.5px] font-medium text-white/25">SmartFlow v1.0</span>
          <span className="font-display text-[12px] italic text-coral-300/80">Queues made quiet.</span>
        </div>
      </div>
    </div>
  );
}
