"use client";

import { useActionState } from "react";
import { Button } from "@/components/work/ui/button";
import { Input } from "@/components/work/ui/input";
import { saveImplementationHours } from "./implementation-actions";

export function ImplementationForm({ clientId, service }: {
  clientId: string;
  service?: { id: string; monthly_minutes: number };
}) {
  const [message, action, pending] = useActionState(saveImplementationHours.bind(null, clientId, service?.id ?? null), null);
  return <form action={action} className="space-y-2">
    <div className="flex flex-wrap items-end gap-2">
      {!service && <label className="min-w-40 flex-1 text-sm">Servicio
        <Input name="name" maxLength={120} required />
      </label>}
      <label className="w-24 text-sm">Horas
        <Input name="hours" type="number" min={0} max={744} defaultValue={Math.floor((service?.monthly_minutes ?? 0) / 60)} required />
      </label>
      <label className="w-24 text-sm">Minutos
        <Input name="minutes" type="number" min={0} max={59} defaultValue={(service?.monthly_minutes ?? 0) % 60} required />
      </label>
      <Button type="submit" size="sm" variant={service ? "outline" : "default"} disabled={pending}>
        {pending ? "Guardando…" : service ? "Guardar cupo" : "Agregar servicio"}
      </Button>
    </div>
    {message && <p role="status" className="text-sm text-muted-foreground">{message}</p>}
  </form>;
}
