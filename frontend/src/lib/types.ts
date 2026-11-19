export type Role = "owner" | "admin" | "staff";

export interface OrgSummary {
  id: string;
  slug: string;
  name: string;
  role: Role;
}

export interface Membership {
  org_id: string;
  role: Role;
  is_active: boolean;
}

export interface Me {
  user: {
    id: string;
    email: string;
    full_name: string;
    is_active: boolean;
    memberships: Membership[];
  };
  organizations: OrgSummary[];
}

export interface Service {
  id: string;
  name: string;
  description: string | null;
  prefix: string;
  avg_duration_minutes: number;
  allow_priority: boolean;
  is_active: boolean;
  sort_order: number;
}

export interface Counter {
  id: string;
  name: string;
  is_open: boolean;
  services: Service[];
}

export interface Employee {
  id: string;
  full_name: string;
  email: string;
  role: Role;
  is_active: boolean;
  counter_ids: string[];
  created_at: string | null;
}

export interface Settings {
  almost_turn_threshold: number;
  alert_threshold: number;
  eta_history_days: number;
  priority_enabled: boolean;
  allow_public_cancel: boolean;
}

export interface OperatingHour {
  weekday: number;
  open_time: string;
  close_time: string;
  is_closed: boolean;
}

export interface OrgProfile {
  organization: {
    id: string;
    slug: string;
    name: string;
    description: string | null;
    logo_url: string | null;
    contact_email: string | null;
    contact_phone: string | null;
    address: string | null;
    timezone: string;
    is_active: boolean;
  };
  settings: Settings;
  operating_hours: OperatingHour[];
  role: Role;
}

export interface TicketSnapshot {
  id: string;
  number: string;
  status: TicketStatus;
  priority: "normal" | "priority" | "emergency";
  service_id: string;
  service_name: string;
  service_prefix: string;
  counter: { id: string; name: string } | null;
  position: number;
  people_ahead: number;
  estimated_wait_minutes: number;
  waiting_minutes: number;
  almost_your_turn: boolean;
  customer_name: string | null;
  created_at: string;
  called_at: string | null;
  serving_started_at: string | null;
  completed_at: string | null;
  org: { name: string; slug: string; timezone: string };
  can_cancel?: boolean;
}

export type TicketStatus =
  | "waiting"
  | "called"
  | "serving"
  | "completed"
  | "cancelled"
  | "no_show";

export interface PublicOrg {
  organization: {
    name: string;
    slug: string;
    description: string | null;
    logo_url: string | null;
    contact_email: string | null;
    contact_phone: string | null;
    address: string | null;
    timezone: string;
  };
  is_open: boolean;
  allow_public_cancel: boolean;
  services: Array<{
    id: string;
    name: string;
    description: string | null;
    prefix: string;
    avg_duration_minutes: number;
    allow_priority: boolean;
    waiting: number;
    estimated_wait_minutes: number;
  }>;
  operating_hours: OperatingHour[];
}

export interface JoinedTicket {
  ticket: TicketSnapshot;
  tracking_token: string;
}

export interface HourPoint {
  hour: number;
  tokens: number;
  served: number;
  cancelled: number;
}

export interface ServiceStat {
  id: string;
  name: string;
  prefix: string;
  is_active: boolean;
  waiting: number;
  served: number;
  avg_wait_minutes: number;
  avg_service_minutes: number;
}

export interface LiveTicket {
  id: string;
  number: string;
  service: string;
  counter: string | null;
  wait_minutes: number;
  priority: string;
  status: TicketStatus;
}

export interface Dashboard {
  period_days: number;
  today: string;
  metrics: {
    tokens_today: number;
    served_today: number;
    waiting_now: number;
    avg_wait_minutes: number;
    avg_service_minutes: number;
    active_counters: number;
    total_counters: number;
    cancelled_today: number;
    no_show_today: number;
    completion_rate: number;
    peak_queue: number;
  };
  deltas: { tokens: number | null; served: number | null };
  hourly: HourPoint[];
  service_distribution: Array<{ service: string; count: number; percentage: number }>;
  live_queue: LiveTicket[];
  services: ServiceStat[];
  recent_activity: Array<{
    action: string;
    actor: string | null;
    entity_type: string;
    meta: Record<string, unknown> | null;
    created_at: string;
  }>;
  peak_hours: Array<{ dow: number; hour: number; count: number }>;
  wait_by_service: Array<{ service: string; minutes: number }>;
  counters?: Array<{
    counter: string;
    completed: number;
    no_show: number;
    avg_service_minutes: number;
    avg_wait_minutes: number;
  }>;
  daily?: Array<{ date: string; tokens: number; served: number }>;
}

export interface StaffTicketRow {
  id: string;
  number: string;
  service_id: string;
  service: string;
  ticket_service?: string;
  counter: string | null;
  counter_id: string | null;
  status: TicketStatus;
  priority: string;
  wait_minutes: number;
  created_at: string;
  customer_name: string | null;
}

export interface StaffState {
  role: Role;
  counters: Array<{
    id: string;
    name: string;
    is_open: boolean;
    services: Array<{ id: string; name: string; prefix: string }>;
  }>;
  active: StaffTicketRow[];
  waiting: StaffTicketRow[];
  next_ticket: StaffTicketRow | null;
  metrics: {
    waiting_total: number;
    served_today: number;
    no_show_today: number;
    avg_service_minutes: number;
    almost_turn_threshold: number;
  };
  today: string;
}

export interface NotificationFeed {
  unread: number;
  items: Array<{
    id: string;
    type: string;
    title: string;
    body: string;
    read: boolean;
    created_at: string;
  }>;
}

export interface AuditEntry {
  id: string;
  action: string;
  actor: string | null;
  entity_type: string;
  entity_id: string | null;
  meta: Record<string, unknown> | null;
  created_at: string;
}

export interface DisplayPayload {
  org: { name: string; slug: string; logo_url?: string | null; timezone?: string };
  now: string;
  waiting_count: number;
  recent: Array<{
    id: string;
    number: string;
    counter: string | null;
    service: string;
    status: string;
    called_at: string | null;
  }>;
}
