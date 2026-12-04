"use client";

import { useActionState, useState } from "react";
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

export function AssignForm({ services, projects, people }: {
  services: { id: string; name: string; client_id: string; client_name: string }[];
  projects: { id: string; name: string; client_id: string }[];
  people: { id: string; name: string }[];
}) {
  const [message, action, pending] = useActionState(assignImplementation, null);
  const [serviceId, setServiceId] = useState("");
  const service = services.find((item) => item.id === serviceId);
  return <form action={action} className="grid gap-3 md:grid-cols-2">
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
    <TimeFields label="Presupuesto asignado" />
    {message && <p role="alert" className="text-sm text-destructive md:col-span-2">{message}</p>}
    <div className="md:col-span-2"><Button disabled={pending}>{pending ? "Asignando…" : "Asignar trabajo"}</Button></div>
  </form>;
}

export function DeliveryForm({ id }: { id: string }) {
  const [message, action, pending] = useActionState(submitImplementation.bind(null, id), null);
  return <form action={action} className="space-y-2">
    <label className="block text-sm">Nota o enlace de entrega<Textarea name="delivery" maxLength={4000} required /></label>
    <TimeFields label="Tiempo utilizado" />
    {message && <p role="alert" className="text-sm text-destructive">{message}</p>}
    <Button size="sm" disabled={pending}>{pending ? "Enviando…" : "Enviar a aprobación"}</Button>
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
