import type { Metadata } from "next";
import Link from "next/link";
import { Video } from "lucide-react";
import { PageHeader } from "@/components/work/shared/page-header";
import { EmptyState } from "@/components/work/shared/empty-state";
import { Button } from "@/components/work/ui/button";
import { Card } from "@/components/work/ui/card";
import { meetingDate, meetingSession, meetingStatus, meetingsPath } from "@/lib/work/meetings";
import { createMeeting } from "./actions";

export const metadata: Metadata = { title: "Reuniones IA · O R-K WORK" };

const control = "min-h-9 w-full rounded-md border border-border bg-background px-3 py-2 text-sm";
const statuses = [
  ["scheduled", "Programadas"],
  ["active", "En curso"],
  ["finished", "Finalizadas"],
] as const;

export default async function MeetingsPage({ searchParams }: {
  searchParams: Promise<{ project?: string; status?: string; error?: string }>;
}) {
  const [session, filters] = await Promise.all([meetingSession(), searchParams]);
  const header = <PageHeader title="Reuniones IA" description="Programa y consulta reuniones por cuenta y proyecto." />;
  if (!session) return <>{header}<EmptyState icon={Video} title="Supabase sin configurar" description="Conecta Supabase para consultar y guardar reuniones." /></>;

  const { supabase, canManage } = session;
  const projectId = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(filters.project ?? "") ? filters.project : undefined;
  const meetingsTable = () => supabase.from("work_meetings");
  let list = meetingsTable().select("id,title,scheduled_at,started_at,ended_at,projects(name,clients(name))");
  if (projectId) list = list.eq("project_id", projectId);
  if (filters.status === "scheduled") list = list.is("started_at", null);
  if (filters.status === "active") list = list.not("started_at", "is", null).is("ended_at", null);
  if (filters.status === "finished") list = list.not("ended_at", "is", null);

  const [projects, meetings, ...counts] = await Promise.all([
    supabase.from("projects").select("id,name,status,clients!inner(name,active)").order("name"),
    list.order("scheduled_at", { ascending: false }).limit(100),
    ...statuses.map(([status]) => {
      let query = meetingsTable().select("id", { count: "exact", head: true });
      if (projectId) query = query.eq("project_id", projectId);
      if (status === "scheduled") return query.is("started_at", null);
      if (status === "active") return query.not("started_at", "is", null).is("ended_at", null);
      return query.not("ended_at", "is", null);
    }),
  ]);

  if (meetings.error || projects.error || counts.some((result) => result.error)) {
    return <>{header}<EmptyState icon={Video} title="No se pudieron consultar las reuniones" description="Comprueba la conexión y que la migración de Reuniones IA esté aplicada." /></>;
  }

  const projectOptions = projects.data as unknown as { id: string; name: string; status: string; clients: { name: string; active: boolean } }[];
  const activeProjects = projectOptions.filter((project) => project.status === "active" && project.clients.active);
  const rows = meetings.data as unknown as {
    id: string; title: string; scheduled_at: string; started_at: string | null; ended_at: string | null;
    projects: { name: string; clients: { name: string } | null } | null;
  }[];

  return (
    <div className="mx-auto max-w-7xl">
      {header}
      <div className="grid gap-3 sm:grid-cols-3">
        {statuses.map(([key, label], index) => (
          <Card key={key} className="gap-1 p-4">
            <p className="text-sm text-muted-foreground">{label}</p>
            <p className="text-2xl font-semibold tabular-nums">{counts[index].count}</p>
          </Card>
        ))}
      </div>
      {canManage && (
        <details className="my-5 rounded-lg border border-border p-4" open={Boolean(filters.error)}>
          <summary className="cursor-pointer font-medium">Nueva reunión</summary>
          {filters.error && <p role="alert" className="mt-3 text-sm text-destructive">{filters.error === "invalid" ? "Revisa los campos y selecciona una fecha futura si vas a programar." : "No se pudo guardar la reunión."}</p>}
          {activeProjects.length ? (
            <form action={createMeeting} className="mt-4 grid gap-3 sm:grid-cols-2">
              <label className="text-sm">Título<input name="title" required maxLength={200} className={control} /></label>
              <label className="text-sm">Cuenta y proyecto<select name="project" className={control} required>
                {activeProjects.map((project) => <option key={project.id} value={project.id}>{project.clients.name} · {project.name}</option>)}
              </select></label>
              <label className="text-sm">Modalidad<select name="modality" className={control}><option value="online">Virtual</option><option value="in_person">Presencial</option></select></label>
              <label className="text-sm">Ubicación o enlace<input name="location" maxLength={1000} className={control} /></label>
              <label className="text-sm">Fecha y hora de Bogotá<input name="scheduled" type="datetime-local" className={control} /></label>
              <label className="text-sm">Duración en minutos<input name="minutes" type="number" list="meeting-durations" defaultValue={30} min={1} max={1440} required className={control} /></label>
              <datalist id="meeting-durations">{[15, 30, 45, 60, 120, 180].map((minutes) => <option key={minutes} value={minutes} />)}</datalist>
              <label className="text-sm">Objetivo<textarea name="objective" maxLength={4000} className={control} /></label>
              <label className="text-sm">Agenda<textarea name="agenda" maxLength={8000} className={control} /></label>
              <div className="flex flex-wrap gap-2 sm:col-span-2">
                <Button type="submit">Programar reunión</Button>
                <Button type="submit" name="when" value="now" variant="outline">Crear reunión para ahora</Button>
              </div>
            </form>
          ) : <p className="mt-3 text-sm text-muted-foreground">Para crear una reunión necesitas una cuenta con un proyecto activo.</p>}
        </details>
      )}
      <form className="my-5 flex flex-wrap items-end gap-3">
        <label className="text-sm">Cuenta y proyecto<select name="project" defaultValue={projectId ?? ""} className={control}>
          <option value="">Todos</option>
          {projectOptions.map((project) => <option key={project.id} value={project.id}>{project.clients.name} · {project.name}</option>)}
        </select></label>
        <label className="text-sm">Estado<select name="status" defaultValue={filters.status ?? ""} className={control}>
          <option value="">Todos</option>
          {statuses.map(([key, label]) => <option key={key} value={key}>{label}</option>)}
        </select></label>
        <Button type="submit" variant="outline">Filtrar</Button>
      </form>
      {rows.length ? (
        <ul className="divide-y divide-border rounded-lg border border-border">
          {rows.map((meeting) => (
            <li key={meeting.id}>
              <Link href={meetingsPath + "/" + meeting.id} className="flex flex-wrap items-center justify-between gap-2 p-4 hover:bg-muted/50">
                <div>
                  <p className="font-medium">{meeting.title}</p>
                  <p className="text-sm text-muted-foreground">{[meeting.projects?.clients?.name, meeting.projects?.name].filter(Boolean).join(" · ")}</p>
                </div>
                <div className="text-sm text-muted-foreground">{meetingDate(meeting.scheduled_at)} · {meetingStatus(meeting)}</div>
              </Link>
            </li>
          ))}
        </ul>
      ) : <EmptyState icon={Video} title="Sin reuniones" description="Las reuniones que coincidan con los filtros aparecerán aquí." />}
      {rows.length === 100 && <p className="mt-3 text-sm text-muted-foreground">Se muestran las 100 reuniones más recientes del filtro.</p>}
    </div>
  );
}
