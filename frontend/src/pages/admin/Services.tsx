import { useEffect, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Layers, LoaderCircle, Pencil, Plus, Timer, Trash2, Zap } from "lucide-react";
import { toast } from "sonner";
import { PageHeader } from "@/components/layout/PageHeader";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { ConfirmDialog, Modal } from "@/components/ui/dialog";
import { EmptyState, ErrorState, TableSkeleton } from "@/components/ui/feedback";
import { Field, Input, Textarea } from "@/components/ui/input";
import { Switch as Toggle } from "@/components/ui/switch";
import { Table, TBody, Td, Th, THead, Tr } from "@/components/ui/table";
import { useOrg } from "@/hooks/useOrg";
import { api, ApiError } from "@/lib/api";
import type { Service } from "@/lib/types";

interface ServiceForm {
  name: string;
  description: string;
  prefix: string;
  avg_duration_minutes: number;
  allow_priority: boolean;
  is_active: boolean;
  sort_order: number;
}

const emptyForm: ServiceForm = {
  name: "",
  description: "",
  prefix: "",
  avg_duration_minutes: 10,
  allow_priority: false,
  is_active: true,
  sort_order: 0,
};

export default function Services() {
  const { org } = useOrg();
  const queryClient = useQueryClient();
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<Service | null>(null);
  const [deleting, setDeleting] = useState<Service | null>(null);
  const [deleteBusy, setDeleteBusy] = useState(false);
  const [toggling, setToggling] = useState<string | null>(null);

  const query = useQuery<Service[]>({
    queryKey: ["services", org?.slug],
    queryFn: () => api.get<Service[]>(`/api/orgs/${org?.slug}/services`),
    enabled: Boolean(org?.slug),
  });

  const services = query.data ?? [];
  const active = services.filter((service) => service.is_active);

  const invalidate = async () => {
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: ["services"] }),
      queryClient.invalidateQueries({ queryKey: ["dashboard"] }),
      queryClient.invalidateQueries({ queryKey: ["staff-state"] }),
      queryClient.invalidateQueries({ queryKey: ["analytics"] }),
      queryClient.invalidateQueries({ queryKey: ["public-org"] }),
    ]);
  };

  const openCreate = () => {
    setEditing(null);
    setModalOpen(true);
  };

  const openEdit = (service: Service) => {
    setEditing(service);
    setModalOpen(true);
  };

  const toggleActive = async (service: Service, next: boolean) => {
    setToggling(service.id);
    try {
      await api.patch(`/api/orgs/${org?.slug}/services/${service.id}`, { is_active: next });
      await invalidate();
      toast.success(next ? `${service.name} is now bookable` : `${service.name} is paused`);
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : "Could not update the service");
    } finally {
      setToggling(null);
    }
  };

  const handleDelete = async () => {
    if (!deleting) return;
    setDeleteBusy(true);
    try {
      await api.del(`/api/orgs/${org?.slug}/services/${deleting.id}`);
      await invalidate();
      toast.success(`${deleting.name} deleted`);
      setDeleting(null);
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : "Could not delete the service");
    } finally {
      setDeleteBusy(false);
    }
  };

  if (query.isError) {
    return <ErrorState title="Services unavailable" message="Could not load the service catalog." onRetry={() => query.refetch()} />;
  }

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Configuration"
        title="Services"
        description="Each service gets its own ticket prefix, queue line and average service time."
        actions={
          <Button onClick={openCreate}>
            <Plus className="h-4 w-4" /> New service
          </Button>
        }
      />

      <div className="flex flex-wrap gap-2">
        <span className="inline-flex items-center gap-1.5 rounded-full border border-line bg-white px-3 py-1.5 text-[11px] font-medium text-slate-600">
          <Layers className="h-3.5 w-3.5 text-slate-400" /> {services.length} service{services.length === 1 ? "" : "s"}
        </span>
        <span className="inline-flex items-center gap-1.5 rounded-full border border-line bg-white px-3 py-1.5 text-[11px] font-medium text-slate-600">
          <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" /> {active.length} active
        </span>
        <span className="inline-flex items-center gap-1.5 rounded-full border border-line bg-white px-3 py-1.5 text-[11px] font-medium text-slate-600">
          <Timer className="h-3.5 w-3.5 text-slate-400" /> Default service time is per service
        </span>
      </div>

      <Card>
        {query.isLoading ? (
          <TableSkeleton rows={5} cols={5} />
        ) : services.length === 0 ? (
          <EmptyState
            icon={<Layers className="h-5 w-5" />}
            title="No services yet"
            description="Create the first service line your customers can join — for example Consultation, Pharmacy or Account opening."
            action={<Button size="sm" onClick={openCreate}><Plus className="h-3.5 w-3.5" /> Create service</Button>}
          />
        ) : (
          <Table>
            <THead>
              <Th>Service</Th>
              <Th>Prefix</Th>
              <Th>Avg. service</Th>
              <Th>Priority</Th>
              <Th>Bookable</Th>
              <Th align="right">Actions</Th>
            </THead>
            <TBody>
              {services.map((service) => (
                <Tr key={service.id}>
                  <Td>
                    <div className="flex items-start gap-3">
                      <span className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-brand-50 text-[11px] font-bold text-brand-600">
                        {service.prefix}
                      </span>
                      <div className="min-w-0">
                        <p className="truncate text-[12.5px] font-semibold text-slate-800">{service.name}</p>
                        <p className="max-w-xs truncate text-[11px] text-slate-400">
                          {service.description || "No description"}
                        </p>
                      </div>
                    </div>
                  </Td>
                  <Td>
                    <span className="rounded-md bg-slate-100 px-1.5 py-0.5 font-mono text-[10.5px] font-semibold text-slate-600">
                      {service.prefix}-001
                    </span>
                  </Td>
                  <Td className="text-[12px] text-slate-500 tabular">{service.avg_duration_minutes} min</Td>
                  <Td>
                    {service.allow_priority ? (
                      <Badge tone="violet"><Zap className="h-3 w-3" /> Allowed</Badge>
                    ) : (
                      <span className="text-[11px] text-slate-400">Standard only</span>
                    )}
                  </Td>
                  <Td>
                    <Toggle
                      checked={service.is_active}
                      disabled={toggling === service.id}
                      onCheckedChange={(next) => toggleActive(service, next)}
                    />
                  </Td>
                  <Td align="right">
                    <div className="flex items-center justify-end gap-1">
                      <button
                        onClick={() => openEdit(service)}
                        className="rounded-lg p-2 text-slate-400 transition hover:bg-slate-100 hover:text-slate-700"
                        title="Edit service"
                      >
                        <Pencil className="h-3.5 w-3.5" />
                      </button>
                      <button
                        onClick={() => setDeleting(service)}
                        className="rounded-lg p-2 text-slate-400 transition hover:bg-rose-50 hover:text-rose-600"
                        title="Delete service"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </Td>
                </Tr>
              ))}
            </TBody>
          </Table>
        )}
      </Card>

      <ServiceModal
        open={modalOpen}
        onOpenChange={setModalOpen}
        service={editing}
        onSaved={async () => {
          setModalOpen(false);
          await invalidate();
        }}
      />

      <ConfirmDialog
        open={Boolean(deleting)}
        onOpenChange={(open) => !open && setDeleting(null)}
        title="Delete this service?"
        description={
          <>
            <span className="font-semibold text-slate-800">{deleting?.name}</span> will be removed permanently.
            Services with ticket history cannot be deleted — deactivate them instead so the queue and analytics stay
            intact.
          </>
        }
        confirmLabel="Delete service"
        destructive
        loading={deleteBusy}
        onConfirm={handleDelete}
      />
    </div>
  );
}

function ServiceModal({
  open,
  onOpenChange,
  service,
  onSaved,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  service: Service | null;
  onSaved: () => Promise<void> | void;
}) {
  const { org } = useOrg();
  const [form, setForm] = useState<ServiceForm>(emptyForm);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setError(null);
    if (service) {
      setForm({
        name: service.name,
        description: service.description ?? "",
        prefix: service.prefix,
        avg_duration_minutes: service.avg_duration_minutes,
        allow_priority: service.allow_priority,
        is_active: service.is_active,
        sort_order: service.sort_order,
      });
    } else {
      setForm(emptyForm);
    }
  }, [open, service]);

  const set = <K extends keyof ServiceForm>(key: K, value: ServiceForm[K]) =>
    setForm((current) => ({ ...current, [key]: value }));

  const handleSubmit = async () => {
    setError(null);
    if (!form.name.trim()) {
      setError("Give the service a name.");
      return;
    }
    if (!/^[A-Z0-9]{1,2}$/.test(form.prefix.toUpperCase())) {
      setError("Prefix must be 1–2 letters or digits.");
      return;
    }
    setSaving(true);
    try {
      const payload = {
        name: form.name.trim(),
        description: form.description.trim() || null,
        prefix: form.prefix.toUpperCase(),
        avg_duration_minutes: Number(form.avg_duration_minutes),
        allow_priority: form.allow_priority,
        is_active: form.is_active,
        sort_order: Number(form.sort_order),
      };
      if (service) {
        await api.patch(`/api/orgs/${org?.slug}/services/${service.id}`, payload);
        toast.success(`${payload.name} updated`);
      } else {
        await api.post(`/api/orgs/${org?.slug}/services`, payload);
        toast.success(`${payload.name} created`);
      }
      await onSaved();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Could not save the service.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      open={open}
      onOpenChange={onOpenChange}
      title={service ? "Edit service" : "New service"}
      description="Ticket numbers are generated per service each day using the prefix."
      footer={
        <>
          <Button variant="secondary" onClick={() => onOpenChange(false)} disabled={saving}>Cancel</Button>
          <Button onClick={handleSubmit} disabled={saving}>
            {saving ? <LoaderCircle className="h-4 w-4 animate-spin" /> : null}
            {service ? "Save changes" : "Create service"}
          </Button>
        </>
      }
    >
      <div className="space-y-4">
        <Field label="Service name">
          <Input
            value={form.name}
            onChange={(event) => set("name", event.target.value)}
            placeholder="Consultation"
            maxLength={120}
          />
        </Field>
        <Field label="Description" hint="optional">
          <Textarea
            value={form.description}
            onChange={(event) => set("description", event.target.value)}
            placeholder="A short line shown on the customer portal."
            maxLength={400}
            className="min-h-20"
          />
        </Field>
        <div className="grid gap-4 sm:grid-cols-3">
          <Field label="Ticket prefix" hint="1–2 chars">
            <Input
              value={form.prefix}
              onChange={(event) => set("prefix", event.target.value.toUpperCase().slice(0, 2))}
              placeholder="A"
              maxLength={2}
              className="font-mono"
            />
          </Field>
          <Field label="Avg. service" hint="minutes">
            <Input
              type="number"
              min={1}
              max={240}
              value={form.avg_duration_minutes}
              onChange={(event) => set("avg_duration_minutes", Number(event.target.value))}
            />
          </Field>
          <Field label="Sort order">
            <Input
              type="number"
              min={0}
              max={999}
              value={form.sort_order}
              onChange={(event) => set("sort_order", Number(event.target.value))}
            />
          </Field>
        </div>
        <div className="space-y-3 rounded-xl border border-line bg-surface/60 p-3.5">
          <Toggle
            checked={form.allow_priority}
            onCheckedChange={(checked) => set("allow_priority", checked)}
            label="Allow priority tickets"
            description="Priority customers are called before standard tickets for this service."
          />
          <Toggle
            checked={form.is_active}
            onCheckedChange={(checked) => set("is_active", checked)}
            label="Bookable by customers"
            description="Inactive services are hidden from the public portal."
          />
        </div>
        {error ? <p className="rounded-xl border border-rose-100 bg-rose-50 px-3 py-2 text-[11.5px] font-medium text-rose-700">{error}</p> : null}
      </div>
    </Modal>
  );
}
