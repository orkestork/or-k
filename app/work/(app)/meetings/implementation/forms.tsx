"use client";

import { useActionState, useRef, useState, useTransition, type FormEvent } from "react";
import { toast } from "sonner";
import { createClient } from "@/lib/work/supabase/client";
import {
  implementationBucket, implementationFileTypes, maxImplementationFiles, maxImplementationFileBytes,
  type ImplementationAttachment,
} from "@/lib/work/implementation";
import { Button } from "@/components/work/ui/button";
import { Input } from "@/components/work/ui/input";
import { Textarea } from "@/components/work/ui/textarea";
import { nativeSelectClass } from "@/components/work/forms/fields";
import { assignImplementation, reviewImplementation, submitImplementation } from "./actions";

function TimeFields({ label }: { label: string }) {
  return <fieldset className="flex flex-wrap gap-2">
    <legend className="mb-1 text-sm font-medium">{label}</legend>
    <label className="w-24 text-sm">Horas
      <Input name="hours" type="number" min={0} max={744} defaultValue={0} required />
    </label>
    <label className="w-24 text-sm">Minutos
      <Input name="minutes" type="number" min={0} max={59} defaultValue={0} required />
    </label>
  </fieldset>;
}

export function AssignForm({ services, projects, people, userId }: {
  services: { id: string; name: string; client_id: string; client_name: string }[];
  projects: { id: string; name: string; client_id: string }[];
  people: { id: string; name: string }[];
  userId: string;
}) {
  const [message, setMessage] = useState("");
  const [pending, startTransition] = useTransition();
  const [milestones, setMilestones] = useState<string[]>([]);
  const [starts, setStarts] = useState("");
  const [due, setDue] = useState("");
  const draft = useRef<string | null>(null);
  const staged = useRef<{ source: File; file: ImplementationAttachment }[]>([]);
  const [serviceId, setServiceId] = useState("");
  const service = services.find((item) => item.id === serviceId);
  const days = starts && due && due >= starts
    ? Math.round((Date.parse(due) - Date.parse(starts)) / 86_400_000) + 1 : null;

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const element = event.currentTarget;
    const form = new FormData(element);
    const files = form.getAll("files").filter((file): file is File => file instanceof File && Boolean(file.name));
    if (files.length > maxImplementationFiles || files.some((file) => file.size < 1 ||
      file.size > maxImplementationFileBytes || file.name.length > 255 ||
      !implementationFileTypes[file.name.split(".").pop()?.toLowerCase() ?? ""])) {
      setMessage("Puedes adjuntar hasta 8 imágenes o documentos de 10 MB cada uno.");
      return;
    }
    form.delete("files");
    const draftId = draft.current ??= crypto.randomUUID();
    const bucket = createClient().storage.from(implementationBucket);
    setMessage("");

    startTransition(async () => {
      try {
        const attachments: ImplementationAttachment[] = [];
        for (const source of files) {
          const previous = staged.current.find((item) => item.source.name === source.name &&
            item.source.size === source.size && item.source.lastModified === source.lastModified);
          if (previous) {
            attachments.push(previous.file);
            continue;
          }
          const path = `${userId}/${draftId}/${crypto.randomUUID()}`;
          const contentType = implementationFileTypes[source.name.split(".").pop()?.toLowerCase() ?? ""];
          const { error } = await bucket.upload(path, source, { contentType });
          if (error) {
            setMessage(`No se pudo subir “${source.name}”. Intenta de nuevo.`);
            return;
          }
          const file = { path, name: source.name };
          staged.current.push({ source, file });
          attachments.push(file);
        }
        const result = await assignImplementation(draftId, form, attachments);
        if (!result.accepted) {
          setMessage(result.error ?? "No se pudo confirmar la asignación.");
          return;
        }
        const unused = staged.current.map(({ file }) => file.path).filter((path) => !result.accepted.includes(path));
        staged.current = [];
        draft.current = null;
        element.reset();
        setServiceId("");
        setMilestones([]);
        setStarts("");
        setDue("");
        toast.success("Trabajo asignado. El responsable recibió una notificación.");
        if (unused.length) await bucket.remove(unused);
      } catch {
        setMessage("No se pudo completar la operación. Intenta de nuevo.");
      }
    });
  }

  return <form onSubmit={handleSubmit}>
    <fieldset disabled={pending} className="grid gap-3 md:grid-cols-2">
    <label className="text-sm">Trabajo<Input name="title" maxLength={160} required /></label>
    <label className="text-sm">Cliente y servicio
      <select name="service" className={nativeSelectClass} value={serviceId} required onChange={(event) => setServiceId(event.target.value)}>
        <option value="">Selecciona un servicio</option>
        {services.map((item) => <option key={item.id} value={item.id}>{item.client_name} · {item.name}</option>)}
      </select>
    </label>
    <label className="text-sm">Proyecto (opcional)
      <select name="project" key={service?.client_id} className={nativeSelectClass}>
        <option value="">Sin proyecto asociado</option>
        {projects.filter((item) => item.client_id === service?.client_id).map((item) =>
          <option key={item.id} value={item.id}>{item.name}</option>)}
      </select>
    </label>
    <label className="text-sm">Responsable
      <select name="assignee" className={nativeSelectClass} required defaultValue="">
        <option value="">Selecciona una persona</option>
        {people.map((person) => <option key={person.id} value={person.id}>{person.name}</option>)}
      </select>
    </label>
    <label className="text-sm md:col-span-2">Instrucciones<Textarea name="instructions" maxLength={4000} /></label>
    <label className="text-sm md:col-span-2">Enlaces de referencia
      <Textarea name="references" placeholder="Un enlace por línea" maxLength={24000} />
    </label>
    <label className="text-sm md:col-span-2">Imágenes, informes, actas y documentos
      <Input name="files" type="file" multiple accept={Object.keys(implementationFileTypes).map((extension) => "." + extension).join(",")} />
      <span className="text-xs text-muted-foreground">Hasta 8 archivos, 10 MB por archivo.</span>
    </label>
    <label className="text-sm">Inicio previsto
      <Input name="starts" type="date" required value={starts} onChange={(event) => setStarts(event.target.value)} />
    </label>
    <label className="text-sm">Fecha límite de entrega
      <Input name="due" type="date" required min={starts || undefined} value={due} onChange={(event) => setDue(event.target.value)} />
    </label>
    {days !== null && <p className="text-sm text-muted-foreground md:col-span-2">{days} {days === 1 ? "día calendario" : "días calendario"}</p>}
    <fieldset className="space-y-2 md:col-span-2">
      <legend className="mb-1 text-sm font-medium">Hitos del cronograma</legend>
      {milestones.map((id, index) => <div key={id} className="flex flex-wrap items-end gap-2">
        <label className="min-w-48 flex-1 text-sm">Hito {index + 1}
          <Input name="milestoneLabel" maxLength={160} required />
        </label>
        <label className="text-sm">Fecha
          <Input name="milestoneDate" type="date" min={starts || undefined} max={due || undefined} required />
        </label>
        <Button type="button" variant="outline" aria-label={`Quitar hito ${index + 1}`}
          onClick={() => setMilestones((current) => current.filter((item) => item !== id))}>Quitar</Button>
      </div>)}
      {milestones.length < 8 && <Button type="button" variant="outline" size="sm" onClick={() => {
        const id = crypto.randomUUID();
        setMilestones((current) => [...current, id]);
      }}>Agregar hito</Button>}
    </fieldset>
    <TimeFields label="Presupuesto asignado" />
    {message && <p role="alert" className="text-sm text-destructive md:col-span-2">{message}</p>}
    <div className="md:col-span-2"><Button disabled={pending}>{pending ? "Guardando asignación…" : "Asignar trabajo"}</Button></div>
    </fieldset>
  </form>;
}

export function DeliveryForm({ id, disabled }: { id: string; disabled?: boolean }) {
  const [message, action, pending] = useActionState(submitImplementation.bind(null, id), null);
  return <form action={action} className="space-y-2">
    <label className="block text-sm">Nota o enlace de entrega<Textarea name="delivery" maxLength={4000} required /></label>
    {message && <p role="alert" className="text-sm text-destructive">{message}</p>}
    <Button size="sm" disabled={pending || disabled}>{pending ? "Finalizando…" : "Finalizar y enviar a aprobación"}</Button>
  </form>;
}

export function ReviewForm({ id, submittedAt, approve }: { id: string; submittedAt: string; approve: boolean }) {
  const [message, action, pending] = useActionState(reviewImplementation.bind(null, id, submittedAt, approve), null);
  return <form action={action} className="space-y-1">
    <Button size="sm" variant={approve ? "default" : "outline"} disabled={pending}>
      {pending ? "Guardando…" : approve ? "Aprobar y descontar horas" : "Devolver al responsable"}
    </Button>
    {message && <p role="alert" className="text-sm text-destructive">{message}</p>}
  </form>;
}
