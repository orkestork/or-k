"use client";

import { startTransition, useActionState, useId, useState } from "react";
import Image from "next/image";
import Link from "next/link";
import { CalendarClock, ChevronDown, Plus, UserRound, UsersRound, X } from "lucide-react";
import { Button } from "@/components/work/ui/button";
import { maxParticipantsPerSide, meetingKinds, type ParticipantSide } from "@/lib/work/meeting-participants";
import { createMeeting } from "./actions";

const input = "mt-1.5 min-h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring";
const label = "min-w-0 text-sm font-medium";
const durations = [15, 30, 45, 60, 120, 180];

const directors = [
  { name: "Andrés Carrillo Ávila", role: "Executive Director" },
  { name: "Juan Andrés Bernal Méndez", role: "Business Director" },
  { name: "Maureen Blandón Zavala", role: "Financial Director" },
  { name: "Luis Urdaneta", role: "Commercial Director" },
  { name: "Brandon Bustos", role: "Technology & Creativity Director" },
];

type Project = { id: string; name: string; clients: { id: string; name: string } };
type Followup = { id: string; project: Project; title: string; agenda: string };

function ParticipantFields({ side, title }: { side: ParticipantSide; title: string }) {
  const id = useId();
  const defaults = side === "ork" ? directors : [];
  const [rows, setRows] = useState(() => defaults.length ? defaults.map((_, index) => index) : [0]);
  const [next, setNext] = useState(() => Math.max(1, defaults.length));
  const Icon = side === "ork" ? UserRound : UsersRound;
  return <fieldset className="min-w-0 rounded-lg border border-border bg-card p-4">
    <legend className="sr-only">{title}</legend>
    <div className="flex items-center gap-2 font-semibold">
      <Icon aria-hidden className="size-4 text-primary" />
      {title}
    </div>
    <div className="mt-3 space-y-3">
      {rows.map((row, index) => (
        <div key={row} className="space-y-2 border-t border-border pt-3">
          <div className="flex items-center justify-between gap-2">
            <p className="text-xs font-medium text-muted-foreground">{index === 0 ? "Referente principal" : "Participante adicional"}</p>
            {rows.length > 1 && <Button type="button" size="icon-xs" variant="ghost"
              aria-label={`Quitar participante ${index + 1} de ${title}`}
              onClick={() => setRows((current) => current.filter((item) => item !== row))}><X aria-hidden /></Button>}
          </div>
          <div className="grid gap-2 min-[500px]:grid-cols-2">
            <label htmlFor={`${id}-${row}-name`} className={label}>Nombre
              <input id={`${id}-${row}-name`} name={side + "_name"} defaultValue={defaults[row]?.name} maxLength={120} className={input} placeholder="Nombre y apellido" />
            </label>
            <label htmlFor={`${id}-${row}-role`} className={label}>Cargo o función
              <input id={`${id}-${row}-role`} name={side + "_role"} defaultValue={defaults[row]?.role} maxLength={100} className={input} placeholder="Opcional" />
            </label>
          </div>
        </div>
      ))}
    </div>
    <Button type="button" variant="ghost" size="sm" className="mt-3" disabled={rows.length >= maxParticipantsPerSide}
      onClick={() => { setRows((current) => [...current, next]); setNext(next + 1); }}>
      <Plus aria-hidden /> Añadir persona
    </Button>
  </fieldset>;
}

export function MeetingSetup({ projects, followup, invalidFollowup, services, servicesUnavailable, continuity, calendarDraft, videoAvailable }: {
  projects: Project[]; followup: Followup | null; invalidFollowup: boolean;
  services: { id: string; client_id: string; name: string }[];
  servicesUnavailable: boolean;
  videoAvailable: boolean;
  calendarDraft?: { title: string; scheduled: string; projectId: string };
  continuity?: { projectId: string; agenda: string };
}) {
  const [message, action, pending] = useActionState(createMeeting, null);
  const [minutes, setMinutes] = useState("30");
  const [projectId, setProjectId] = useState(followup?.project.id ?? continuity?.projectId ?? calendarDraft?.projectId ?? "");
  const [modality, setModality] = useState("online");
  const [internalVideo, setInternalVideo] = useState(false);
  const project = followup?.project ?? projects.find(({ id }) => id === projectId);
  const clientServices = services.filter((service) => service.client_id === project?.clients.id);
  const heading = followup || continuity ? "Preparar próxima reunión" : "Nueva reunión";

  return <details className="group my-6 overflow-hidden rounded-xl border border-border bg-card" open={Boolean(followup || invalidFollowup || continuity || calendarDraft)}>
    <summary className="flex cursor-pointer list-none items-center justify-between gap-4 bg-[#0B0710] px-5 py-5 text-[#F3EFF8] marker:hidden sm:px-7">
      <div className="min-w-0">
        <p className="mb-2 flex items-center gap-2 text-xs font-semibold uppercase tracking-[.22em] text-[#BDA5FF]">
          <span aria-hidden className="h-px w-5 bg-[#E3262F]" /> Horas de implementación
        </p>
        <h2 className="break-words font-display text-3xl uppercase leading-none sm:text-4xl">{heading}.</h2>
      </div>
      <div className="flex shrink-0 items-center gap-4">
        <Image src="/assets/brand/ork-logo-papel.svg" alt="O R-K" width={74} height={23} className="hidden h-5 w-auto sm:block" />
        <ChevronDown aria-hidden className="size-5 text-[#BDA5FF] transition-transform group-open:rotate-180" />
      </div>
    </summary>
    <div className="px-5 py-5 sm:px-7 sm:py-6">
      {followup && <p className="mb-5 text-sm text-muted-foreground">Agenda de seguimiento de <Link className="text-primary underline" href={"/work/meetings/" + followup.id}>{followup.title}</Link>.</p>}
      {continuity && <p className="mb-5 text-sm text-muted-foreground">La agenda parte de los compromisos publicados y su estado actual.</p>}
      {invalidFollowup && <p role="alert" className="mb-5 text-sm text-destructive">El informe de origen o su proyecto activo no están disponibles.</p>}
      {!projects.length ? <p className="text-sm text-muted-foreground">Para crear una reunión necesitas una cuenta con un proyecto activo.</p> : (
        <form action={action} className="space-y-6" onSubmit={(event) => {
          event.preventDefault();
          const submitter = (event.nativeEvent as SubmitEvent).submitter;
          const form = new FormData(event.currentTarget, submitter);
          startTransition(() => action(form));
        }}>
          <fieldset className="grid min-w-0 gap-4 md:grid-cols-2">
            <legend className="mb-3 text-lg font-semibold">Datos de la reunión</legend>
            <label className={label}>Título<input name="title" defaultValue={followup ? ("Seguimiento de " + followup.title).slice(0, 200) : continuity ? "Seguimiento de implementación" : calendarDraft?.title} required maxLength={200} className={input} /></label>
            {followup ? <div className={label}>
              <p>Cuenta y proyecto</p><p className={input}>{followup.project.clients.name} · {followup.project.name}</p>
              <input type="hidden" name="followup" value={followup.id} />
            </div> : <label className={label}>Cuenta y proyecto<select name="project" value={projectId} onChange={(event) => setProjectId(event.target.value)} className={input} required>
              <option value="">Selecciona un proyecto</option>
              {projects.map((item) => <option key={item.id} value={item.id}>{item.clients.name} · {item.name}</option>)}
            </select></label>}
            {project && clientServices.length > 0 && <label className={label}>Servicio de implementación
              <select key={project.clients.id} name="implementation_service" className={input} defaultValue="">
                <option value="">Sin descuento de horas</option>
                {clientServices.map((service) => <option key={service.id} value={service.id}>{service.name}</option>)}
              </select>
            </label>}
            {project && servicesUnavailable && <p className="text-sm text-muted-foreground">Los servicios de implementación no están disponibles.</p>}
            <label className={label}>Tipo de reunión<select name="kind" className={input} defaultValue="seguimiento">
              {Object.entries(meetingKinds).map(([value, title]) => <option key={value} value={value}>{title}</option>)}
            </select></label>
            <label className={label}>Modalidad<select name="modality" className={input} value={modality} onChange={(event) => setModality(event.target.value)}>
              <option value="online">Virtual</option><option value="in_person">Presencial</option>
            </select></label>
            {modality === "online" && videoAvailable && <label className="flex items-center gap-2 text-sm font-medium">
              <input name="internal_video" type="checkbox" checked={internalVideo} onChange={(event) => setInternalVideo(event.target.checked)} />
              Videollamada O R-K · visible para las cuentas activas del cliente
            </label>}
            {(modality !== "online" || !internalVideo) && <label className={label}>{modality === "online" ? "Enlace de la reunión" : "Lugar de la reunión"}<input name="location" maxLength={1000} className={input} /></label>}
            <label className={label}>Fecha y hora de Bogotá<input name="scheduled" type="datetime-local" defaultValue={calendarDraft?.scheduled} className={input} /></label>
            <div className="space-y-2 md:col-span-2">
              <label className={label}>Duración en minutos
                <input name="minutes" type="number" value={minutes} onChange={(event) => setMinutes(event.target.value)} min={1} max={1440} required className={input + " ml-3 mt-0 max-w-24"} />
              </label>
              <div className="flex flex-wrap gap-2">
                {durations.map((duration) => <Button key={duration} type="button" size="sm" aria-pressed={minutes === String(duration)}
                  variant={minutes === String(duration) ? "default" : "outline"} onClick={() => setMinutes(String(duration))}>
                  {duration < 60 ? `${duration} min` : `${duration / 60} h`}
                </Button>)}
              </div>
            </div>
          </fieldset>
          <section className="space-y-3 border-t border-border pt-5">
            <h3 className="text-lg font-semibold">Participantes previstos</h3>
            <div className="grid gap-3 lg:grid-cols-2">
              <ParticipantFields side="ork" title="Equipo O R-K" />
              <ParticipantFields key={project?.clients.id ?? "unselected-client"} side="cliente" title={project ? "Cliente · " + project.clients.name : "Equipo del cliente"} />
            </div>
            <p className="text-xs text-muted-foreground">El primer nombre de cada equipo queda como referente. Registrar personas aquí no les envía invitaciones.</p>
          </section>
          <fieldset className="grid min-w-0 gap-4 md:grid-cols-2">
            <legend className="mb-3 text-lg font-semibold">Contexto y agenda</legend>
            <label className={label}>Objetivo<textarea name="objective" rows={3} maxLength={4000} className={input} /></label>
            <label className={label}>Descripción<textarea name="description" rows={3} maxLength={4000} className={input} /></label>
            <label className={label + " md:col-span-2"}>Agenda<textarea name="agenda" rows={followup || continuity ? 9 : 3} defaultValue={followup?.agenda ?? continuity?.agenda} maxLength={8000} className={input} /></label>
          </fieldset>
          {message && <p role="alert" className="rounded-md border border-destructive/40 px-3 py-2 text-sm text-destructive">{message}</p>}
          <div className="flex flex-wrap gap-2 border-t border-border pt-4">
            <Button type="submit" disabled={pending}><CalendarClock aria-hidden />{pending ? "Guardando…" : "Programar reunión"}</Button>
            <Button type="submit" name="when" value="now" variant="outline" disabled={pending}>Crear reunión para ahora</Button>
          </div>
        </form>
      )}
    </div>
  </details>;
}
