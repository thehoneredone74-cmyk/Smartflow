import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Layers, LoaderCircle, MonitorSmartphone, Pencil, Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { PageHeader } from "@/components/layout/PageHeader";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { ConfirmDialog, Modal } from "@/components/ui/dialog";
import { EmptyState, ErrorState, Skeleton } from "@/components/ui/feedback";
import { Field, Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { useOrg } from "@/hooks/useOrg";
import { api, ApiError } from "@/lib/api";
import type { Counter, Service } from "@/lib/types";

interface CounterForm {
  name: string;
  service_ids: string[];
  is_open: boolean;
}

const emptyForm: CounterForm = { name: "", service_ids: [], is_open: true };

export default function Counters() {
  const { org } = useOrg();
  const queryClient = useQueryClient();
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<Counter | null>(null);
  const [deleting, setDeleting] = useState<Counter | null>(null);
  const [deleteBusy, setDeleteBusy] = useState(false);
  const [toggling, setToggling] = useState<string | null>(null);

  const counters = useQuery<Counter[]>({
    queryKey: ["counters", org?.slug],
    queryFn: () => api.get<Counter[]>(`/api/orgs/${org?.slug}/counters`),
    enabled: Boolean(org?.slug),
  });
  const services = useQuery<Service[]>({
    queryKey: ["services", org?.slug],
    queryFn: () => api.get<Service[]>(`/api/orgs/${org?.slug}/services`),
    enabled: Boolean(org?.slug),
  });

  const rows = counters.data ?? [];
  const serviceList = services.data ?? [];

  const invalidate = async () => {
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: ["counters"] }),
      queryClient.invalidateQueries({ queryKey: ["staff-state"] }),
      queryClient.invalidateQueries({ queryKey: ["dashboard"] }),
      queryClient.invalidateQueries({ queryKey: ["analytics"] }),
    ]);
  };

  const toggleOpen = async (counter: Counter, next: boolean) => {
    setToggling(counter.id);
    try {
      await api.patch(`/api/orgs/${org?.slug}/counters/${counter.id}`, { is_open: next });
      await invalidate();
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : "Could not update the counter");
    } finally {
      setToggling(null);
    }
  };

  const handleDelete = async () => {
    if (!deleting) return;
    setDeleteBusy(true);
    try {
      await api.del(`/api/orgs/${org?.slug}/counters/${deleting.id}`);
      await invalidate();
      toast.success(`${deleting.name} deleted`);
      setDeleting(null);
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : "Could not delete the counter");
    } finally {
      setDeleteBusy(false);
    }
  };

  if (counters.isError) {
    return <ErrorState title="Counters unavailable" message="Could not load the counter list." onRetry={() => counters.refetch()} />;
  }

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Service floor"
        title="Counters"
        description="Counters are the physical desks where staff call and serve tickets."
        actions={
          <Button onClick={() => { setEditing(null); setModalOpen(true); }} disabled={serviceList.length === 0}>
            <Plus className="h-4 w-4" /> New counter
          </Button>
        }
      />

      {serviceList.length === 0 && !services.isLoading ? (
        <div className="flex items-center gap-3 rounded-2xl border border-amber-200 bg-amber-50 px-4 py-3 text-[12px] text-amber-800">
          <Layers className="h-4 w-4 shrink-0 text-amber-600" />
          <span>
            Create at least one service before adding a counter.{" "}
            <Link to="/admin/services" className="font-semibold underline underline-offset-2">Go to services</Link>
          </span>
        </div>
      ) : null}

      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
        {counters.isLoading
          ? [0, 1, 2].map((key) => <Skeleton key={key} className="h-48 rounded-2xl" />)
          : rows.length === 0
            ? (
              <Card className="col-span-full">
                <EmptyState
                  icon={<MonitorSmartphone className="h-5 w-5" />}
                  title="No counters yet"
                  description="Add the desks at your branch, attach the services they handle, and staff can start calling tickets."
                  action={<Button size="sm" onClick={() => setModalOpen(true)} disabled={serviceList.length === 0}><Plus className="h-3.5 w-3.5" /> Add counter</Button>}
                />
              </Card>
            )
            : rows.map((counter) => (
                <Card key={counter.id} className="flex flex-col p-5">
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex items-center gap-3">
                      <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-ink-900 text-white">
                        <MonitorSmartphone className="h-4 w-4" />
                      </span>
                      <div>
                        <p className="text-[14px] font-semibold text-slate-900">{counter.name}</p>
                        <p className="text-[10.5px] text-slate-400">{counter.services.length} linked service{counter.services.length === 1 ? "" : "s"}</p>
                      </div>
                    </div>
                    <Badge tone={counter.is_open ? "green" : "slate"} dot>{counter.is_open ? "Open" : "Closed"}</Badge>
                  </div>

                  <div className="mt-4 flex-1">
                    {counter.services.length > 0 ? (
                      <div className="flex flex-wrap gap-1.5">
                        {counter.services.map((service) => (
                          <span key={service.id} className="inline-flex items-center gap-1 rounded-lg bg-slate-50 px-2 py-1 text-[10.5px] font-medium text-slate-600 ring-1 ring-line">
                            <span className="font-mono text-[9px] text-slate-400">{service.prefix}</span>
                            {service.name}
                          </span>
                        ))}
                      </div>
                    ) : (
                      <p className="rounded-xl border border-dashed border-line px-3 py-3 text-center text-[11px] text-slate-400">
                        No services linked — staff cannot call tickets here.
                      </p>
                    )}
                  </div>

                  <div className="mt-4 flex items-center justify-between border-t border-line pt-3">
                    <Switch
                      checked={counter.is_open}
                      disabled={toggling === counter.id}
                      onCheckedChange={(next) => toggleOpen(counter, next)}
                      label="Open"
                    />
                    <div className="flex items-center gap-1">
                      <button
                        onClick={() => { setEditing(counter); setModalOpen(true); }}
                        className="rounded-lg p-2 text-slate-400 transition hover:bg-slate-100 hover:text-slate-700"
                        title="Edit counter"
                      >
                        <Pencil className="h-3.5 w-3.5" />
                      </button>
                      <button
                        onClick={() => setDeleting(counter)}
                        className="rounded-lg p-2 text-slate-400 transition hover:bg-rose-50 hover:text-rose-600"
                        title="Delete counter"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                </Card>
              ))}
      </div>

      <CounterModal
        open={modalOpen}
        onOpenChange={setModalOpen}
        counter={editing}
        services={serviceList}
        onSaved={async () => {
          setModalOpen(false);
          await invalidate();
        }}
      />

      <ConfirmDialog
        open={Boolean(deleting)}
        onOpenChange={(open) => !open && setDeleting(null)}
        title="Delete this counter?"
        description={
          <>
            <span className="font-semibold text-slate-800">{deleting?.name}</span> will be removed. Counters with
            ticket history or assigned employees cannot be deleted — close them instead.
          </>
        }
        confirmLabel="Delete counter"
        destructive
        loading={deleteBusy}
        onConfirm={handleDelete}
      />
    </div>
  );
}

function CounterModal({
  open,
  onOpenChange,
  counter,
  services,
  onSaved,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  counter: Counter | null;
  services: Service[];
  onSaved: () => Promise<void> | void;
}) {
  const { org } = useOrg();
  const [form, setForm] = useState<CounterForm>(emptyForm);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setError(null);
    if (counter) {
      setForm({
        name: counter.name,
        service_ids: counter.services.map((service) => service.id),
        is_open: counter.is_open,
      });
    } else {
      setForm(emptyForm);
    }
  }, [open, counter]);

  const toggleService = (id: string) => {
    setForm((current) => ({
      ...current,
      service_ids: current.service_ids.includes(id)
        ? current.service_ids.filter((item) => item !== id)
        : [...current.service_ids, id],
    }));
  };

  const handleSubmit = async () => {
    setError(null);
    if (!form.name.trim()) {
      setError("Give the counter a name.");
      return;
    }
    setSaving(true);
    try {
      const payload = { name: form.name.trim(), service_ids: form.service_ids, is_open: form.is_open };
      if (counter) {
        await api.patch(`/api/orgs/${org?.slug}/counters/${counter.id}`, payload);
        toast.success(`${payload.name} updated`);
      } else {
        await api.post(`/api/orgs/${org?.slug}/counters`, payload);
        toast.success(`${payload.name} created`);
      }
      await onSaved();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Could not save the counter.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      open={open}
      onOpenChange={onOpenChange}
      title={counter ? "Edit counter" : "New counter"}
      description="Link the services this desk can serve. Staff assigned here can call those queues."
      footer={
        <>
          <Button variant="secondary" onClick={() => onOpenChange(false)} disabled={saving}>Cancel</Button>
          <Button onClick={handleSubmit} disabled={saving}>
            {saving ? <LoaderCircle className="h-4 w-4 animate-spin" /> : null}
            {counter ? "Save changes" : "Create counter"}
          </Button>
        </>
      }
    >
      <div className="space-y-4">
        <Field label="Counter name">
          <Input
            value={form.name}
            onChange={(event) => setForm((current) => ({ ...current, name: event.target.value }))}
            placeholder="Counter 1"
            maxLength={80}
          />
        </Field>

        <div>
          <p className="mb-1.5 text-xs font-semibold text-slate-600">Services handled</p>
          <div className="max-h-52 space-y-1.5 overflow-y-auto rounded-xl border border-line p-2">
            {services.map((service) => {
              const checked = form.service_ids.includes(service.id);
              return (
                <label
                  key={service.id}
                  className="flex cursor-pointer items-center gap-2.5 rounded-lg px-2 py-2 transition hover:bg-slate-50"
                >
                  <input
                    type="checkbox"
                    checked={checked}
                    onChange={() => toggleService(service.id)}
                    className="h-4 w-4 rounded accent-brand-600"
                  />
                  <span className="flex h-6 w-6 items-center justify-center rounded-md bg-slate-100 font-mono text-[9px] font-semibold text-slate-500">
                    {service.prefix}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-[12px] font-medium text-slate-700">{service.name}</span>
                    <span className="block text-[10px] text-slate-400">
                      {service.is_active ? `${service.avg_duration_minutes} min average` : "Inactive service"}
                    </span>
                  </span>
                </label>
              );
            })}
            {services.length === 0 ? <p className="px-2 py-3 text-center text-[11px] text-slate-400">No services available.</p> : null}
          </div>
          <p className="mt-1.5 text-[10.5px] text-slate-400">A counter can handle multiple services.</p>
        </div>

        <div className="rounded-xl border border-line bg-surface/60 p-3.5">
          <Switch
            checked={form.is_open}
            onCheckedChange={(checked) => setForm((current) => ({ ...current, is_open: checked }))}
            label="Counter is open"
            description="Closed counters stay visible to admins but staff cannot call tickets there."
          />
        </div>

        {error ? <p className="rounded-xl border border-rose-100 bg-rose-50 px-3 py-2 text-[11.5px] font-medium text-rose-700">{error}</p> : null}
      </div>
    </Modal>
  );
}
