"use client";

import { useActionState } from "react";
import { Button } from "@/components/work/ui/button";
import { Input } from "@/components/work/ui/input";
import { saveImplementationHours } from "./implementation-actions";

export type ImplementationService = {
  id: string;
  monthly_minutes: number;
  monthly_minimum_minutes: number;
  period_minutes: number | null;
  starts_on: string | null;
  ends_on: string | null;
};

function hours(minutes: number | null | undefined) {
  return minutes == null ? "" : Number((minutes / 60).toFixed(4));
}

export function ImplementationForm({ clientId, service }: { clientId: string; service?: ImplementationService }) {
  const [message, action, pending] = useActionState(saveImplementationHours.bind(null, clientId, service?.id ?? null), null);
  return <form action={action} className="space-y-3">
    {!service && <label className="block text-sm">Servicio
      <Input name="name" maxLength={120} required />
    </label>}
    <div className="grid gap-2 sm:grid-cols-3">
      <label className="text-sm">Mínimo mensual (h)
        <Input name="monthlyMinimum" type="number" min={0} max={744} step="any" defaultValue={hours(service?.monthly_minimum_minutes) || 0} required />
      </label>
      <label className="text-sm">Máximo mensual (h)
        <Input name="monthlyMaximum" type="number" min={0} max={744} step="any" defaultValue={hours(service?.monthly_minutes)} required />
      </label>
      <label className="text-sm">Cupo total del plan (h)
        <Input name="periodHours" type="number" min={0} max={8784} step="any" defaultValue={hours(service?.period_minutes)} placeholder="Opcional" />
      </label>
      <label className="text-sm">Inicio del plan
        <Input name="startsOn" type="date" defaultValue={service?.starts_on ?? ""} />
      </label>
      <label className="text-sm">Fin del plan
        <Input name="endsOn" type="date" defaultValue={service?.ends_on ?? ""} />
      </label>
    </div>
    <Button type="submit" size="sm" variant={service ? "outline" : "default"} disabled={pending}>
      {pending ? "Guardando…" : service ? "Guardar plan" : "Agregar servicio"}
    </Button>
    {message && <p role="status" className="text-sm text-muted-foreground">{message}</p>}
  </form>;
}
