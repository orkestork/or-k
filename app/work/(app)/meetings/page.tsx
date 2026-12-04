import { meetingCommitmentKey } from "@/lib/work/meeting-commitments";
import type { Metadata } from "next";
import Link from "next/link";
import { Video } from "lucide-react";
import { PageHeader } from "@/components/work/shared/page-header";
import { EmptyState } from "@/components/work/shared/empty-state";
import { Button } from "@/components/work/ui/button";
import { Card } from "@/components/work/ui/card";
import { meetingDate, meetingSession, meetingStatus, meetingsPath } from "@/lib/work/meetings";
import { meetingFollowupAgenda, readMeetingDocuments } from "@/lib/work/meeting-documents";
import { followupAgenda, type FollowupItem } from "@/lib/work/implementation-followup";
import { videoRoomConfig } from "@/lib/work/video-room";
import { DeleteMeetingButton } from "./delete-meeting-button";
import { ImplementationNav } from "./implementation-nav";
import { MeetingSetup } from "./meeting-setup";

export const metadata: Metadata = { title: "Horas de implementación · O R-K WORK" };

const control = "min-h-9 w-full rounded-md border border-border bg-background px-3 py-2 text-sm";
const statuses = [
  ["scheduled", "Programadas"],
  ["active", "En curso"],
  ["finished", "Finalizadas"],
] as const;

export default async function MeetingsPage({ searchParams }: {
  searchParams: Promise<{ project?: string; status?: string; followup?: string; seguimiento?: string; nuevo?: string; titulo?: string; fecha?: string; hora?: string; cliente?: string }>;
}) {
  const [session, filters] = await Promise.all([meetingSession(), searchParams]);
  const header = <PageHeader title="Horas de implementación" description="Programa y consulta reuniones por cuenta y proyecto."
    actions={<Button asChild variant="outline"><Link href="/work/calendar">Ver agenda</Link></Button>} />;
  if (!session) return <>{header}<ImplementationNav current="meetings" /><EmptyState icon={Video} title="Supabase sin configurar" description="Conecta Supabase para consultar y guardar reuniones." /></>;

  const { supabase, canManage, canDelete } = session;
  const projectId = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(filters.project ?? "") ? filters.project : undefined;
  const followupId = canManage && /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(filters.followup ?? "") ? filters.followup : undefined;
  const continuityId = canManage && /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(filters.seguimiento ?? "") ? filters.seguimiento : undefined;
  const followupQuery = followupId ? supabase.from("work_meeting_recordings")
    .select("documents,work_meetings!inner(title,project_id,ended_at)")
    .eq("meeting_id", followupId).not("work_meetings.ended_at", "is", null).maybeSingle() : null;
  const meetingsTable = () => supabase.from("work_meetings");
  let list = meetingsTable().select("id,title,project_id,created_by,scheduled_at,started_at,ended_at,projects(name,clients(name))");
  if (projectId) list = list.eq("project_id", projectId);
  if (filters.status === "scheduled") list = list.is("started_at", null);
  if (filters.status === "active") list = list.not("started_at", "is", null).is("ended_at", null);
  if (filters.status === "finished") list = list.not("ended_at", "is", null);

  const [projects, meetings, source, implementationServices, continuityTasks, ...counts] = await Promise.all([
    supabase.from("projects").select("id,name,status,clients!inner(id,name,active)").order("name"),
    list.order("scheduled_at", { ascending: false }).limit(100),
    followupQuery,
    canManage ? supabase.from("work_implementation_services").select("id,client_id,name").order("name") : null,
    continuityId ? supabase.rpc("work_implementation_followup_status", { target_client: continuityId }) : null,
    ...statuses.map(([status]) => {
      let query = meetingsTable().select("id", { count: "exact", head: true });
      if (projectId) query = query.eq("project_id", projectId);
      if (status === "scheduled") return query.is("started_at", null);
      if (status === "active") return query.not("started_at", "is", null).is("ended_at", null);
      return query.not("ended_at", "is", null);
    }),
  ]);

  if (meetings.error || projects.error || counts.some((result) => result.error)) {
    return <>{header}<ImplementationNav current="meetings" /><EmptyState icon={Video} title="No se pudieron consultar las reuniones" description="Comprueba la conexión y que la migración del módulo Horas de implementación esté aplicada." /></>;
  }

  const projectOptions = projects.data as unknown as { id: string; name: string; status: string; clients: { id: string; name: string; active: boolean } }[];
  const activeProjects = projectOptions.filter((project) => project.status === "active" && project.clients.active);
  const sourceMeeting = source?.data?.work_meetings as unknown as { title: string; project_id: string } | undefined;
  const sourceDocuments = readMeetingDocuments(source?.data?.documents);
  const sourceProject = activeProjects.find((project) => project.id === sourceMeeting?.project_id);
  const completedCommitments = followupId ? await supabase.from("requests").select("source_commitment_key")
    .eq("source_meeting_id", followupId).in("state", ["completed", "published", "archived"]) : null;
  const completedKeys = new Set((completedCommitments?.data ?? []).map((task) => task.source_commitment_key));
  const followup = sourceProject && sourceDocuments && followupId && sourceMeeting ? {
    id: followupId,
    project: sourceProject,
    title: sourceMeeting.title,
    agenda: meetingFollowupAgenda(sourceDocuments, (item) => !completedKeys.has(meetingCommitmentKey(item))),
  } : null;
  const continuityProjects = continuityId ? activeProjects.filter((project) => project.clients.id === continuityId) : [];
  const continuity = !followup && continuityProjects.length && continuityTasks && !continuityTasks.error ? {
    projectId: continuityProjects[0].id,
    agenda: followupAgenda((continuityTasks.data ?? []) as FollowupItem[]),
  } : undefined;
  const calendarDraft = canManage && filters.nuevo === "1" ? {
    title: typeof filters.titulo === "string" ? filters.titulo.slice(0, 160) : "",
    scheduled: /^\d{4}-\d{2}-\d{2}$/.test(filters.fecha ?? "") && /^([01]\d|2[0-3]):[0-5]\d$/.test(filters.hora ?? "")
      ? filters.fecha + "T" + filters.hora : "",
    projectId: activeProjects.find((project) => project.clients.id === filters.cliente)?.id ?? "",
  } : undefined;
  const rows = meetings.data as unknown as {
    id: string; title: string; project_id: string | null; created_by: string | null; scheduled_at: string; started_at: string | null; ended_at: string | null;
    projects: { name: string; clients: { name: string } | null } | null;
  }[];

  return (
    <div className="mx-auto max-w-7xl">
      {header}
      <ImplementationNav current="meetings" />
      <div className="grid gap-3 sm:grid-cols-3">
        {statuses.map(([key, label], index) => (
          <Card key={key} className="gap-1 p-4">
            <p className="text-sm text-muted-foreground">{label}</p>
            <p className="text-2xl font-semibold tabular-nums">{counts[index].count}</p>
          </Card>
        ))}
      </div>
      {continuityId && !continuity && !followup && <p role="alert" className="mt-4 text-sm text-destructive">No se pudo preparar la agenda. Comprueba el acceso y que la cuenta tenga un proyecto activo.</p>}
      {canManage && <MeetingSetup key={followupId ?? continuityId ?? (calendarDraft ? JSON.stringify(calendarDraft) : "new")} projects={continuity ? continuityProjects : activeProjects}
        continuity={continuity} calendarDraft={calendarDraft} videoAvailable={Boolean(videoRoomConfig())}
        services={implementationServices?.data ?? []} servicesUnavailable={Boolean(implementationServices?.error)}
        followup={followup} invalidFollowup={Boolean(followupId && !followup)} />}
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
            <li key={meeting.id} className="flex flex-wrap items-center">
              <Link href={meetingsPath + "/" + meeting.id} className="flex flex-wrap items-center justify-between gap-2 p-4 min-w-0 flex-1 hover:bg-muted/50">
                <div>
                  <p className="font-medium">{meeting.title}</p>
                  <p className="text-sm text-muted-foreground">{meeting.project_id ? [meeting.projects?.clients?.name, meeting.projects?.name].filter(Boolean).join(" · ") : "Reunión interna · O R-K"}</p>
                </div>
                <div className="text-sm text-muted-foreground">{meetingDate(meeting.scheduled_at)} · {meetingStatus(meeting)}</div>
              </Link>
              {canDelete && (meeting.project_id || meeting.created_by === session.userId) && <DeleteMeetingButton id={meeting.id} title={meeting.title} />}
            </li>
          ))}
        </ul>
      ) : <EmptyState icon={Video} title="Sin reuniones" description="Las reuniones que coincidan con los filtros aparecerán aquí." />}
      {rows.length === 100 && <p className="mt-3 text-sm text-muted-foreground">Se muestran las 100 reuniones más recientes del filtro.</p>}
    </div>
  );
}
