import Link from "next/link";
import type { Metadata } from "next";
import { PageHeader } from "@/components/work/shared/page-header";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/work/ui/card";
import { meetingDate, meetingSession } from "@/lib/work/meetings";
import { implementationDate, implementationDuration, implementationPath, type ImplementationTask, type ImplementationTiming } from "@/lib/work/implementation";
import { PublicationForm, type ExistingPublication } from "../publication-form";
import { ImplementationNav } from "../implementation-nav";
import { AssignForm, ReviewForm } from "./forms";
import { TaskTimer } from "./task-timer";

export const metadata: Metadata = { title: "Trabajo de implementación · O R-K WORK" };

function Delivery({ note }: { note: string }) {
  if (!/\s/.test(note) && URL.canParse(note)) {
    const url = new URL(note);
    if (url.protocol === "https:" || url.protocol === "http:") {
      return <a className="break-all text-primary underline" href={url.href} target="_blank" rel="noreferrer">{note}</a>;
    }
  }
  return <span className="whitespace-pre-wrap break-words">{note}</span>;
}

export default async function ImplementationPage({ searchParams }: {
  searchParams: Promise<{ assignment?: string }>;
}) {
  const [session, { assignment }] = await Promise.all([meetingSession(), searchParams]);
  const header = <PageHeader title="Horas de implementación" description="Asigna trabajo, revisa entregas y registra las horas aprobadas." />;
  if (!session) return <>{header}<ImplementationNav current="work" /><p>Conecta Supabase para consultar las asignaciones.</p></>;

  const { supabase, canDelete: canAssign, userId } = session;
  const [inbox, timing, services, projects, people, publications] = await Promise.all([
    supabase.rpc("work_implementation_task_board"),
    supabase.rpc("work_implementation_timing"),
    canAssign ? supabase.from("work_implementation_services")
      .select("id,name,client_id,clients!inner(name,active)").eq("clients.active", true).order("name") : null,
    canAssign ? supabase.from("projects").select("id,name,client_id").eq("status", "active").order("name") : null,
    canAssign ? supabase.from("profiles").select("id,name").eq("active", true).neq("role", "client").order("name") : null,
    canAssign ? supabase.from("work_implementation_publications")
      .select("assignment_id,title,summary,responsibilities,team_responsibilities,joint_responsibilities,reference_urls").not("assignment_id", "is", null) : null,
  ]);
  const serviceOptions = (services?.data ?? []).map((service) => ({
    id: service.id, name: service.name, client_id: service.client_id,
    client_name: (service.clients as unknown as { name: string }).name,
  }));
  const assignments = ((inbox.data ?? []) as ImplementationTask[]).filter((item) => !assignment || item.id === assignment);

  const publicationsById = new Map(((publications?.data ?? []) as (ExistingPublication & { assignment_id: string })[])
    .map((item) => [item.assignment_id, item]));
  const timingById = new Map(((timing.data ?? []) as ImplementationTiming[]).map((value) => [value.id, value]));

  return <div className="mx-auto max-w-7xl">
    {header}
    <ImplementationNav current="work" />
    {canAssign && <Card className="mb-5">
      <CardHeader><CardTitle>Asignar trabajo</CardTitle></CardHeader>
      <CardContent>
        {services?.error || projects?.error || people?.error || inbox.error ? <p role="alert" className="text-sm text-destructive">No se pudieron cargar los datos de asignación.</p>
          : serviceOptions.length && people?.data?.length ? <AssignForm services={serviceOptions} projects={projects?.data ?? []} people={people.data} userId={userId} />
            : <p className="text-sm text-muted-foreground">Para asignar trabajo necesitas un servicio con horas y una persona activa del equipo.</p>}
      </CardContent>
    </Card>}
    <div className="mb-3 flex flex-wrap items-center gap-3">
      <h2 className="text-lg font-semibold">{assignment ? "Detalle de la asignación" : canAssign ? "Asignaciones" : "Mis asignaciones"}</h2>
      {assignment && <Link href={implementationPath} className="text-sm text-primary underline">Ver todas</Link>}
    </div>
    {inbox.error ? <p role="alert" className="text-sm text-destructive">No se pudieron consultar las asignaciones.</p>
      : !assignments.length ? <p className="text-sm text-muted-foreground">{assignment ? "La asignación no está disponible." : "Aún no hay trabajo asignado."}</p>
        : <ul className="space-y-3">
          {assignments.map((item) => {
            const timer = timingById.get(item.id);
            const latest = timer?.sessions.at(-1);
            const status = item.approved_at ? "Aprobado" : item.submitted_at ? "Por aprobar"
              : latest ? latest.ended_at ? "En pausa" : "En curso" : "Asignado";
            return <li key={item.id} id={`assignment-${item.id}`} className="scroll-mt-20">
            <Card>
              <CardHeader>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <CardTitle>{item.title}</CardTitle>
                  <span className="rounded-full bg-muted px-3 py-1 text-xs font-medium">
                    {status}
                  </span>
                </div>
                <p className="text-sm text-muted-foreground">
                  {[item.client_name, item.project_name, item.service_name].filter(Boolean).join(" · ")}
                </p>
              </CardHeader>
              <CardContent className="space-y-3">
                <p className="text-sm text-muted-foreground">
                  {item.assignee_name ?? "Sin responsable"} · {implementationDuration(item.assigned_minutes)} asignadas
                  {timer?.charged_minutes != null && <> · {implementationDuration(timer.charged_minutes)} descontadas</>}
                </p>
                {item.instructions && <p className="whitespace-pre-wrap break-words text-sm">{item.instructions}</p>}
                {item.starts_on && item.due_on && <p className="text-sm text-muted-foreground">
                  Inicio {implementationDate(item.starts_on)} · Entrega {implementationDate(item.due_on)}
                </p>}
                {item.milestones.length > 0 && <div className="text-sm">
                  <p className="font-medium">Cronograma</p>
                  <ul className="mt-1 list-disc space-y-1 pl-5">
                    {[...item.milestones].sort((a, b) => a.date.localeCompare(b.date)).map((milestone, index) =>
                      <li key={index}>{implementationDate(milestone.date)} · {milestone.label}</li>)}
                  </ul>
                </div>}
                {item.reference_urls.length > 0 && <div className="text-sm">
                  <p className="font-medium">Referencias</p>
                  <ul className="mt-1 space-y-1">{[...new Set(item.reference_urls)].map((url) =>
                    <li key={url}><Delivery note={url} /></li>)}</ul>
                </div>}
                {item.attachments.length > 0 && <div className="text-sm">
                  <p className="font-medium">Archivos adjuntos</p>
                  <ul className="mt-1 space-y-1">{item.attachments.map((file, index) =>
                    <li key={file.path}><a className="break-all text-primary underline" href={`/work/meetings/implementation/files?assignment=${item.id}&file=${index}`}>{file.name}</a></li>)}</ul>
                </div>}
                {item.delivery && <p className="text-sm">Entrega <Delivery note={item.delivery} /></p>}
                {item.approved_at && <p className="text-sm text-muted-foreground">Aprobado el {meetingDate(item.approved_at)}</p>}
                {timer ? <TaskTimer timing={timer} assignedMinutes={item.assigned_minutes}
                  submittedAt={item.submitted_at} mayWork={!item.submitted_at && item.assignee_id === userId}
                  mayReview={canAssign && !item.approved_at} legacyMinutes={item.delivered_minutes} />
                  : timing.error && <p className="text-sm text-destructive">El temporizador no está disponible.</p>}
                {canAssign && item.approved_at && !publications?.error && <PublicationForm kind="assignment" id={item.id}
                  client={item.client_name} defaultTitle={item.title} existing={publicationsById.get(item.id)} />}
                {canAssign && item.submitted_at && !item.approved_at && <div key={item.submitted_at} className="flex flex-wrap gap-2">
                  <ReviewForm id={item.id} submittedAt={item.submitted_at} approve />
                  <ReviewForm id={item.id} submittedAt={item.submitted_at} approve={false} />
                </div>}
              </CardContent>
            </Card>
          </li>;
          })}
        </ul>}
  </div>;
}
