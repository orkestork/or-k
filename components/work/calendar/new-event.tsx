"use client";

import { startTransition, useActionState, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { ArrowRight, CalendarDays, Plus } from "lucide-react";
import { toast } from "sonner";
import type { Client } from "@/types/work/domain";
import { createEventAction, type FormState } from "@/lib/work/actions";
import { Button } from "@/components/work/ui/button";
import { Textarea } from "@/components/work/ui/textarea";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from "@/components/work/ui/dialog";
import { FormMessage, nativeSelectClass, SelectField, TextInput } from "@/components/work/forms/fields";

export function NewEventButton({ clients, canScheduleMeetings, clientId }: {
  clients: Client[];
  canScheduleMeetings: boolean;
  clientId?: string;
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [kind, setKind] = useState<"meeting" | "publish">("meeting");
  const [state, action, pending] = useActionState<FormState, FormData>(createEventAction, { error: null });
  const isMeeting = kind === "meeting" && canScheduleMeetings;

  useEffect(() => {
    if (state.ok) {
      setOpen(false);
      toast.success("Evento creado");
    }
  }, [state]);

  return (
    <Dialog open={open} onOpenChange={(value) => {
      setOpen(value);
      if (value) setKind("meeting");
    }}>
      <DialogTrigger asChild><Button size="sm"><Plus aria-hidden /> Evento</Button></DialogTrigger>
      <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-xl">
        <DialogHeader className="space-y-2 border-b border-border pb-4 text-left">
          <span className="flex items-center gap-2 text-xs font-semibold uppercase tracking-widest text-primary"><CalendarDays aria-hidden className="size-4" /> Calendario</span>
          <DialogTitle className="font-display text-3xl uppercase">Nuevo evento.</DialogTitle>
          <DialogDescription>{isMeeting ? "Define el horario y continúa con los participantes y la agenda." : "Elige el tipo de evento y los detalles que deben aparecer en la agenda."}</DialogDescription>
        </DialogHeader>
        <form className="grid gap-4" onSubmit={(event) => {
          event.preventDefault();
          const form = new FormData(event.currentTarget);
          if (!isMeeting) {
            startTransition(() => action(form));
            return;
          }
          const draft = new URLSearchParams({
            nuevo: "1",
            titulo: String(form.get("title") ?? "").trim().slice(0, 160),
            fecha: String(form.get("date") ?? ""),
            hora: String(form.get("time") ?? ""),
            cliente: String(form.get("clientId") ?? ""),
          });
          setOpen(false);
          router.push("/work/meetings?" + draft.toString());
        }}>
          <TextInput name="title" label="Título" required />
          <div className="grid gap-3 sm:grid-cols-2">
            <TextInput name="date" label="Fecha" type="date" required />
            <TextInput name="time" label={isMeeting ? "Hora de Bogotá" : "Hora de Bogotá (opcional)"} type="time" required={isMeeting} />
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="grid gap-2 text-sm font-medium">Tipo
              <select name="kind" className={nativeSelectClass} defaultValue="meeting" onChange={(event) => setKind(event.target.value === "meeting" ? "meeting" : "publish")}>
                <option value="meeting">Reunión</option>
                <option value="delivery">Entrega</option>
                <option value="publish">Publicación</option>
                <option value="campaign">Campaña</option>
                <option value="deadline">Vencimiento</option>
              </select>
            </label>
            <SelectField name="clientId" label="Cliente" defaultValue={clientId}>
              <option value="">Interno O R-K</option>
              {clients.map((client) => <option key={client.id} value={client.id}>{client.name}</option>)}
            </SelectField>
          </div>
          {!isMeeting && <>
            <TextInput name="location" label="Ubicación o canal (opcional)" />
            <label className="grid gap-2 text-sm font-medium">Notas (opcional)
              <Textarea name="notes" rows={3} maxLength={2000} />
            </label>
          </>}
          {!isMeeting && <FormMessage error={state.error} />}
          <div className="flex justify-end border-t border-border pt-3">
            <Button type="submit" size="sm" disabled={pending}>
              {pending ? "Guardando…" : isMeeting ? <>Configurar reunión <ArrowRight aria-hidden /></> : "Crear evento"}
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
