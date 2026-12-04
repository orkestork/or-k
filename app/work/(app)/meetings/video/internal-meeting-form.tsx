"use client";

import { useActionState, useState } from "react";
import { Button } from "@/components/work/ui/button";
import { Input } from "@/components/work/ui/input";
import { createInternalMeeting } from "../actions";

export function InternalMeetingForm({ staff }: { staff: { id: string; name: string }[] }) {
  const [error, action, pending] = useActionState(createInternalMeeting, null);
  const [title, setTitle] = useState("");
  const [invitees, setInvitees] = useState<string[]>([]);
  const [scheduled, setScheduled] = useState("");

  return (
    <form action={action} className="grid grid-cols-1 gap-4">
      <label className="grid grid-cols-1 gap-1.5 text-sm font-medium">
        Título
        <Input name="title" value={title} onChange={(event) => setTitle(event.target.value)} required maxLength={200} placeholder="Seguimiento de equipo" />
      </label>
      <fieldset className="grid min-w-0 grid-cols-1 gap-2">
        <legend className="mb-2 text-sm font-medium">Invitar al equipo</legend>
        <div className="grid max-h-52 gap-1 overflow-y-auto rounded-md border border-border p-2">
          {staff.map(({ id, name }) => (
            <label key={id} className="flex items-center gap-2 rounded px-2 py-1.5 text-sm hover:bg-muted">
              <input type="checkbox" name="invitees" value={id} checked={invitees.includes(id)}
                onChange={(event) => setInvitees(event.target.checked ? [...invitees, id] : invitees.filter((invitee) => invitee !== id))} />
              <span className="min-w-0 wrap-anywhere">{name}</span>
            </label>
          ))}
        </div>
      </fieldset>
      <label className="grid grid-cols-1 gap-1.5 text-sm font-medium">
        Fecha y hora de Bogotá (opcional)
        <Input type="datetime-local" name="scheduled" value={scheduled} onChange={(event) => setScheduled(event.target.value)} />
      </label>
      <p className="text-sm text-muted-foreground">
        Los invitados reciben el acceso en su bandeja de O R-K. Deja la fecha vacía para empezar ahora.
      </p>
      {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
      <Button type="submit" disabled={pending || !invitees.length} className="justify-self-start">
        {pending ? "Creando reunión…" : scheduled ? "Programar e invitar" : "Iniciar e invitar"}
      </Button>
    </form>
  );
}
