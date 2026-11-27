import { useEffect, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Copy,
  Eye,
  EyeOff,
  KeyRound,
  LoaderCircle,
  Pencil,
  Plus,
  ShieldCheck,
  Users,
} from "lucide-react";
import { toast } from "sonner";
import { PageHeader } from "@/components/layout/PageHeader";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Modal } from "@/components/ui/dialog";
import { EmptyState, ErrorState, TableSkeleton } from "@/components/ui/feedback";
import { Field, Input, Select } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { Table, TBody, Td, Th, THead, Tr } from "@/components/ui/table";
import { useAuth } from "@/hooks/useAuth";
import { useOrg } from "@/hooks/useOrg";
import { api, ApiError } from "@/lib/api";
import { cn, formatDate, initials } from "@/lib/utils";
import type { Counter, Employee, Role } from "@/lib/types";

interface EmployeeForm {
  full_name: string;
  email: string;
  password: string;
  role: Exclude<Role, "owner">;
  is_active: boolean;
  counter_ids: string[];
}

const emptyForm: EmployeeForm = {
  full_name: "",
  email: "",
  password: "",
  role: "staff",
  is_active: true,
  counter_ids: [],
};

function generatePassword(): string {
  const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789!@#$%&*";
  const bytes = new Uint8Array(16);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, (byte) => alphabet[byte % alphabet.length]).join("");
}

export default function Employees() {
  const { org } = useOrg();
  const { me } = useAuth();
  const queryClient = useQueryClient();
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<Employee | null>(null);
  const [toggling, setToggling] = useState<string | null>(null);

  const employees = useQuery<Employee[]>({
    queryKey: ["employees", org?.slug],
    queryFn: () => api.get<Employee[]>(`/api/orgs/${org?.slug}/employees`),
    enabled: Boolean(org?.slug),
  });
  const counters = useQuery<Counter[]>({
    queryKey: ["counters", org?.slug],
    queryFn: () => api.get<Counter[]>(`/api/orgs/${org?.slug}/counters`),
    enabled: Boolean(org?.slug),
  });

  const rows = employees.data ?? [];
  const counterList = counters.data ?? [];
  const counterNames = new Map(counterList.map((counter) => [counter.id, counter.name]));

  const invalidate = async () => {
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: ["employees"] }),
      queryClient.invalidateQueries({ queryKey: ["staff-state"] }),
    ]);
  };

  const toggleActive = async (employee: Employee, next: boolean) => {
    setToggling(employee.id);
    try {
      await api.patch(`/api/orgs/${org?.slug}/employees/${employee.id}`, { is_active: next });
      await invalidate();
      toast.success(next ? `${employee.full_name} reactivated` : `${employee.full_name} deactivated`);
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : "Could not update the employee");
    } finally {
      setToggling(null);
    }
  };

  if (employees.isError) {
    return <ErrorState title="Employees unavailable" message="Could not load the team list." onRetry={() => employees.refetch()} />;
  }

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="People"
        title="Employees"
        description="Staff and admins sign in with their own account. Counter assignments decide which queues they can call."
        actions={
          <Button onClick={() => { setEditing(null); setModalOpen(true); }}>
            <Plus className="h-4 w-4" /> Add employee
          </Button>
        }
      />

      <div className="flex flex-wrap gap-2">
        <span className="inline-flex items-center gap-1.5 rounded-full border border-line bg-white px-3 py-1.5 text-[12px] font-medium text-slate-600">
          <Users className="h-3.5 w-3.5 text-slate-400" /> {rows.length} member{rows.length === 1 ? "" : "s"}
        </span>
        <span className="inline-flex items-center gap-1.5 rounded-full border border-line bg-white px-3 py-1.5 text-[12px] font-medium text-slate-600">
          <ShieldCheck className="h-3.5 w-3.5 text-slate-400" /> {rows.filter((row) => row.role === "admin").length} admin{rows.filter((row) => row.role === "admin").length === 1 ? "" : "s"}
        </span>
        <span className="inline-flex items-center gap-1.5 rounded-full border border-line bg-white px-3 py-1.5 text-[12px] font-medium text-slate-600">
          <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" /> {rows.filter((row) => row.is_active).length} active
        </span>
      </div>

      <Card>
        {employees.isLoading ? (
          <TableSkeleton rows={5} cols={5} />
        ) : rows.length === 0 ? (
          <EmptyState
            icon={<Users className="h-5 w-5" />}
            title="No team members yet"
            description="Add staff, assign them to counters, and they can start serving the queue."
            action={<Button size="sm" onClick={() => setModalOpen(true)}><Plus className="h-3.5 w-3.5" /> Add employee</Button>}
          />
        ) : (
          <Table>
            <THead>
              <Th>Employee</Th>
              <Th>Role</Th>
              <Th>Counters</Th>
              <Th>Joined</Th>
              <Th>Active</Th>
              <Th align="right">Actions</Th>
            </THead>
            <TBody>
              {rows.map((employee) => {
                const isOwner = employee.role === "owner";
                const isSelf = employee.email === me?.user.email;
                const locked = isOwner || isSelf;
                return (
                  <Tr key={employee.id} className={cn(!employee.is_active && "opacity-65")}>
                    <Td>
                      <div className="flex items-center gap-3">
                        <span
                          className={cn(
                            "flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-[12px] font-bold",
                            employee.role === "owner"
                              ? "bg-ink-900 text-white"
                              : employee.role === "admin"
                                ? "bg-violet-100 text-violet-700"
                                : "bg-brand-100 text-brand-700",
                          )}
                        >
                          {initials(employee.full_name)}
                        </span>
                        <div className="min-w-0">
                          <p className="flex items-center gap-1.5 truncate text-[12.5px] font-semibold text-slate-800">
                            {employee.full_name}
                            {isSelf ? <span className="rounded bg-slate-100 px-1 py-0.5 text-[10.5px] font-bold uppercase text-slate-500">You</span> : null}
                          </p>
                          <p className="truncate text-[12px] text-slate-400">{employee.email}</p>
                        </div>
                      </div>
                    </Td>
                    <Td>
                      <Badge tone={employee.role === "owner" ? "slate" : employee.role === "admin" ? "violet" : "brand"}>
                        {employee.role === "owner" ? "Owner" : employee.role === "admin" ? "Admin" : "Staff"}
                      </Badge>
                    </Td>
                    <Td>
                      {employee.counter_ids.length === 0 ? (
                        <span className="text-[12px] text-slate-400">{employee.role === "staff" ? "Unassigned" : "All counters"}</span>
                      ) : (
                        <div className="flex flex-wrap gap-1">
                          {employee.counter_ids.map((id) => (
                            <span key={id} className="rounded-md bg-slate-50 px-1.5 py-0.5 text-[11.5px] font-medium text-slate-600 ring-1 ring-line">
                              {counterNames.get(id) ?? "Counter"}
                            </span>
                          ))}
                        </div>
                      )}
                    </Td>
                    <Td className="text-[12.5px] text-slate-400">{formatDate(employee.created_at)}</Td>
                    <Td>
                      {isOwner ? (
                        <Badge tone="green" dot>Active</Badge>
                      ) : (
                        <Switch
                          checked={employee.is_active}
                          disabled={locked || toggling === employee.id}
                          onCheckedChange={(next) => toggleActive(employee, next)}
                        />
                      )}
                    </Td>
                    <Td align="right">
                      <button
                        onClick={() => { setEditing(employee); setModalOpen(true); }}
                        disabled={locked}
                        title={isOwner ? "The owner account cannot be modified here" : isSelf ? "Edit your own profile from the Profile page" : "Edit employee"}
                        className="rounded-lg p-2 text-slate-400 transition hover:bg-slate-100 hover:text-slate-700 disabled:cursor-not-allowed disabled:opacity-30"
                      >
                        <Pencil className="h-3.5 w-3.5" />
                      </button>
                    </Td>
                  </Tr>
                );
              })}
            </TBody>
          </Table>
        )}
      </Card>

      <div className="rounded-2xl border border-line bg-white p-4 shadow-card">
        <p className="text-[12.5px] font-semibold text-slate-700">Roles explained</p>
        <div className="mt-2 grid gap-3 text-[12px] leading-relaxed text-muted sm:grid-cols-3">
          <p><span className="font-semibold text-slate-600">Owner</span> — created with the workspace; full control and cannot be edited here.</p>
          <p><span className="font-semibold text-slate-600">Admin</span> — manages services, counters, employees and sees all analytics.</p>
          <p><span className="font-semibold text-slate-600">Staff</span> — operates assigned counters and the live queue only.</p>
        </div>
      </div>

      <EmployeeModal
        open={modalOpen}
        onOpenChange={setModalOpen}
        employee={editing}
        counters={counterList}
        onSaved={async () => {
          setModalOpen(false);
          await invalidate();
        }}
      />
    </div>
  );
}

function EmployeeModal({
  open,
  onOpenChange,
  employee,
  counters,
  onSaved,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  employee: Employee | null;
  counters: Counter[];
  onSaved: () => Promise<void> | void;
}) {
  const { org } = useOrg();
  const [form, setForm] = useState<EmployeeForm>(emptyForm);
  const [showPassword, setShowPassword] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setError(null);
    setShowPassword(false);
    if (employee) {
      setForm({
        full_name: employee.full_name,
        email: employee.email,
        password: "",
        role: employee.role === "admin" ? "admin" : "staff",
        is_active: employee.is_active,
        counter_ids: employee.counter_ids,
      });
    } else {
      setForm(emptyForm);
    }
  }, [open, employee]);

  const toggleCounter = (id: string) => {
    setForm((current) => ({
      ...current,
      counter_ids: current.counter_ids.includes(id)
        ? current.counter_ids.filter((item) => item !== id)
        : [...current.counter_ids, id],
    }));
  };

  const handleSubmit = async () => {
    setError(null);
    if (!form.full_name.trim()) {
      setError("Enter the employee's full name.");
      return;
    }
    if (!employee && (!form.email.trim() || !form.email.includes("@"))) {
      setError("Enter a valid work email.");
      return;
    }
    if (!employee && form.password.length < 8) {
      setError("The temporary password must be at least 8 characters.");
      return;
    }
    if (employee && form.password && form.password.length < 8) {
      setError("The new password must be at least 8 characters.");
      return;
    }
    if (form.role === "staff" && form.counter_ids.length === 0) {
      setError("Staff members need at least one counter assignment.");
      return;
    }
    setSaving(true);
    try {
      if (employee) {
        const payload: Record<string, unknown> = {
          full_name: form.full_name.trim(),
          role: form.role,
          is_active: form.is_active,
          counter_ids: form.counter_ids,
        };
        if (form.password) payload.password = form.password;
        await api.patch(`/api/orgs/${org?.slug}/employees/${employee.id}`, payload);
        toast.success(`${payload.full_name} updated`);
      } else {
        await api.post(`/api/orgs/${org?.slug}/employees`, {
          full_name: form.full_name.trim(),
          email: form.email.trim(),
          password: form.password,
          role: form.role,
          counter_ids: form.counter_ids,
        });
        toast.success(`${form.full_name.trim()} added to the team`);
      }
      await onSaved();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Could not save the employee.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      open={open}
      onOpenChange={onOpenChange}
      title={employee ? "Edit employee" : "Add employee"}
      description={
        employee
          ? "Update role, counter access and account status. Leave the password blank to keep it unchanged."
          : "They will sign in with this email and a temporary password you share securely."
      }
      footer={
        <>
          <Button variant="secondary" onClick={() => onOpenChange(false)} disabled={saving}>Cancel</Button>
          <Button onClick={handleSubmit} disabled={saving}>
            {saving ? <LoaderCircle className="h-4 w-4 animate-spin" /> : null}
            {employee ? "Save changes" : "Add employee"}
          </Button>
        </>
      }
    >
      <div className="space-y-4">
        <Field label="Full name">
          <Input
            value={form.full_name}
            onChange={(event) => setForm((current) => ({ ...current, full_name: event.target.value }))}
            placeholder="Yusuf Rahman"
            maxLength={120}
          />
        </Field>

        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Work email">
            <Input
              type="email"
              value={form.email}
              disabled={Boolean(employee)}
              onChange={(event) => setForm((current) => ({ ...current, email: event.target.value }))}
              placeholder="name@organization.com"
            />
          </Field>
          <Field label="Role">
            <Select
              value={form.role}
              onChange={(event) => setForm((current) => ({ ...current, role: event.target.value as "staff" | "admin" }))}
            >
              <option value="staff">Staff — live queue only</option>
              <option value="admin">Admin — full workspace access</option>
            </Select>
          </Field>
        </div>

        <Field label={employee ? "Reset password" : "Temporary password"} hint={employee ? "optional" : "8+ chars"}>
          <div className="relative">
            <Input
              type={showPassword ? "text" : "password"}
              value={form.password}
              onChange={(event) => setForm((current) => ({ ...current, password: event.target.value }))}
              placeholder={employee ? "Leave blank to keep current password" : "••••••••"}
              className="pr-20"
              autoComplete="new-password"
            />
            <div className="absolute inset-y-0 right-0 flex items-center gap-1 pr-1">
              <button
                type="button"
                onClick={() => setShowPassword((value) => !value)}
                className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-600"
                title={showPassword ? "Hide password" : "Show password"}
              >
                {showPassword ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
              </button>
              <button
                type="button"
                onClick={() => {
                  const generated = generatePassword();
                  setForm((current) => ({ ...current, password: generated }));
                  setShowPassword(true);
                }}
                className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-600"
                title="Generate a secure password"
              >
                <KeyRound className="h-3.5 w-3.5" />
              </button>
              {form.password ? (
                <button
                  type="button"
                  onClick={async () => {
                    try {
                      await navigator.clipboard.writeText(form.password);
                      toast.success("Password copied");
                    } catch {
                      toast.error("Could not copy the password");
                    }
                  }}
                  className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-600"
                  title="Copy password"
                >
                  <Copy className="h-3.5 w-3.5" />
                </button>
              ) : null}
            </div>
          </div>
        </Field>

        <div>
          <p className="mb-1.5 text-xs font-semibold text-slate-600">Counter assignments</p>
          <div className="max-h-40 space-y-1 rounded-xl border border-line p-2">
            {counters.map((counter) => {
              const checked = form.counter_ids.includes(counter.id);
              return (
                <label key={counter.id} className="flex cursor-pointer items-center gap-2.5 rounded-lg px-2 py-1.5 transition hover:bg-slate-50">
                  <input
                    type="checkbox"
                    checked={checked}
                    onChange={() => toggleCounter(counter.id)}
                    className="h-4 w-4 rounded accent-brand-600"
                  />
                  <span className="flex-1 text-[12px] font-medium text-slate-700">{counter.name}</span>
                  {!counter.is_open ? <Badge tone="slate">Closed</Badge> : null}
                </label>
              );
            })}
            {counters.length === 0 ? <p className="px-2 py-3 text-center text-[12px] text-slate-400">No counters configured.</p> : null}
          </div>
          <p className="mt-1.5 text-[12px] text-slate-400">
            {form.role === "staff" ? "Required for staff — they only see assigned counters." : "Optional for admins — they can operate any counter."}
          </p>
        </div>

        {employee ? (
          <div className="rounded-xl border border-line bg-surface/60 p-3.5">
            <Switch
              checked={form.is_active}
              onCheckedChange={(checked) => setForm((current) => ({ ...current, is_active: checked }))}
              label="Account is active"
              description="Deactivating revokes sign-in and clears counter assignments."
            />
          </div>
        ) : null}

        {error ? <p className="rounded-xl border border-rose-100 bg-rose-50 px-3 py-2 text-[12.5px] font-medium text-rose-700">{error}</p> : null}
      </div>
    </Modal>
  );
}
