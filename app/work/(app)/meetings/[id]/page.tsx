import Image from "next/image";
import Link from "next/link";
import { ArrowLeft, Building2, ChevronDown, FileText, UsersRound } from "lucide-react";
import { notFound } from "next/navigation";
import { VideoCall } from "@/components/work/calendar/video-call";
import { videoRoomConfig } from "@/lib/work/video-room";
import { Button } from "@/components/work/ui/button";
import { meetingDate, meetingSession, meetingStatus, meetingsPath } from "@/lib/work/meetings";
import { changeMeeting, retryVideoRoomClose } from "../actions";
import { MeetingClock } from "./meeting-clock";
import { MeetingRecorder } from "./meeting-recorder";
import { MeetingPlayback } from "./meeting-playback";
import { readMeetingDocuments, type MeetingCommitment } from "@/lib/work/meeting-documents";
import { meetingKinds, participantSides, readMeetingParticipants } from "@/lib/work/meeting-participants";
import { MeetingReport } from "./meeting-report";
import { PublicationForm } from "../publication-form";
import styles from "./meeting-room.module.css";

export const maxDuration = 120;

function projectsForCommitments(db: NonNullable<Awaited<ReturnType<typeof meetingSession>>>["supabase"], projectId: string | null) {
  const query = db.from("projects").select("id,name,clients!inner(active)")
    .eq("status", "active").eq("clients.active", true).order("name");
  return projectId ? query.eq("id", projectId) : query;
}

export default async function MeetingPage({ params, searchParams }: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ error?: string }>;
}) {
  const [session, { id }, { error }] = await Promise.all([meetingSession(), params, searchParams]);
  if (!session || !/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(id)) notFound();
  const { data: meeting } = await session.supabase.from("work_meetings")
    .select("title,project_id,created_by,invited_staff,description,meeting_kind,participants,objective,agenda,modality,internal_video,location,scheduled_at,planned_minutes,added_minutes,started_at,ended_at,projects(name,clients(name))")
    .eq("id", id).maybeSingle();
  if (!meeting) notFound();

  const internal = meeting.project_id === null;
  const canManage = session.canManage && (!internal || meeting.created_by === session.userId);
  const { data: invited } = internal && meeting.invited_staff?.length
    ? await session.supabase.from("profiles").select("name").in("id", meeting.invited_staff).order("name")
    : { data: null };
  const action = changeMeeting.bind(null, id);
  const [{ data: recording, error: recordingError }, publication] = await Promise.all([
    meeting.started_at
      ? session.supabase.from("work_meeting_recordings").select("documents,transcript,consent_by,queued_at,processing_error,segment_count,transcribed_segments").eq("meeting_id", id).maybeSingle()
      : { data: null, error: null },
    session.canDelete && meeting.ended_at ? session.supabase.from("work_implementation_publications")
      .select("title,summary,responsibilities,team_responsibilities,joint_responsibilities,reference_urls").eq("meeting_id", id).maybeSingle() : null,
  ]);
  const documents = readMeetingDocuments(recording?.documents);
  const history = session.supabase.from("work_meetings").select("id,title")
    .lt("ended_at", meeting.started_at ?? meeting.scheduled_at).order("ended_at", { ascending: false }).limit(1);
  const { data: previous } = await (meeting.project_id
    ? history.eq("project_id", meeting.project_id)
    : history.is("project_id", null).eq("created_by", meeting.created_by)).maybeSingle();
  const previousTasks = previous ? await session.supabase.from("requests").select("id,title")
    .eq("source_meeting_id", previous.id).not("state", "in", "(completed,published,archived)") : null;
  const [linkedTasks, taskProjects, staff] = await Promise.all([
    documents ? session.supabase.from("requests").select("id,state,source_commitment_key").eq("source_meeting_id", id) : null,
    documents && canManage && meeting.ended_at ? projectsForCommitments(session.supabase, meeting.project_id) : null,
    documents && canManage && meeting.ended_at ? session.supabase.from("profiles").select("id,name").eq("active", true).neq("role", "client").order("name") : null,
  ]);
  const suggested = (side: MeetingCommitment["parte"]) => documents && "version" in documents
    ? documents.compromisos.filter((item) => item.parte === side && item.estado !== "completado")
      .map((item) => `${item.responsable} | ${item.acuerdo} · ${item.fecha}`.replace(/\s+/g, " ").slice(0, 500)).slice(0, 20)
    : [];
  const project = meeting.projects as unknown as { name: string; clients: { name: string } | null } | null;
  const participants = readMeetingParticipants(meeting.participants);
  const kind = meeting.meeting_kind as keyof typeof meetingKinds | null;
  const status = meetingStatus(meeting);
  const context = internal ? "Reunión interna · O R-K" : [project?.clients?.name, project?.name].filter(Boolean).join(" · ");
  const segments = recording?.segment_count ?? 0;
  return (
    <div className={styles.room + " mx-auto w-full max-w-[100rem] space-y-5"}>
      <header className="grid min-w-0 gap-5 rounded-xl bg-[#0B0710] p-5 text-[#F3EFF8] sm:p-7 lg:grid-cols-[minmax(0,1fr)_auto] lg:items-end lg:p-8">
        <div className="min-w-0 space-y-4">
          <Link href={meetingsPath} className="inline-flex items-center gap-2 rounded text-sm font-medium text-[#BDA5FF] hover:underline focus-visible:outline-2 focus-visible:outline-[#BDA5FF]">
            <ArrowLeft className="size-4" aria-hidden /> Volver a Horas de implementación
          </Link>
          <div>
            <div className="mb-3 flex flex-wrap items-center gap-3">
              <p className="border-t-2 border-[#E3262F] pt-1.5 text-xs font-semibold uppercase tracking-[.20em] text-[#BDA5FF]">Horas de implementación</p>
              <span className="rounded-full border border-[#BDA5FF]/45 px-2.5 py-0.5 text-xs font-semibold text-[#F3EFF8]">{status}</span>
            </div>
            <h1 className="break-words font-display text-4xl uppercase leading-[.92] sm:text-5xl xl:text-6xl">{meeting.title}</h1>
          </div>
          {context && <p className="break-words text-sm font-medium">{context}</p>}
          <dl className="flex flex-wrap gap-x-5 gap-y-1 text-sm text-[#BDA5FF]">
            <div><dt className="sr-only">Fecha y hora</dt><dd><time dateTime={meeting.scheduled_at}>{meetingDate(meeting.scheduled_at)}</time></dd></div>
            <div><dt className="sr-only">Duración programada</dt><dd>{meeting.planned_minutes} min previstos</dd></div>
            <div><dt className="sr-only">Modalidad</dt><dd>{meeting.modality === "online" ? "Virtual" : "Presencial"}</dd></div>
            {kind && meetingKinds[kind] && <div><dt className="sr-only">Tipo de reunión</dt><dd>{meetingKinds[kind]}</dd></div>}
          </dl>
        </div>
        <div className="flex min-w-0 flex-wrap items-end justify-between gap-4 lg:flex-col lg:items-end">
          <Image src="/assets/brand/ork-logo-papel.svg" width={83} height={25} alt="O R-K" className="order-2 h-6 w-auto lg:order-none" />
          {meeting.started_at && <MeetingClock key={meeting.added_minutes} startedAt={meeting.started_at}
            endedAt={meeting.ended_at} minutes={meeting.planned_minutes + meeting.added_minutes}
            action={canManage ? action : undefined} />}
        </div>
      </header>

      {error === "video-close" ? <div className="space-y-2">
        <p role="alert" className="text-sm text-destructive">La reunión terminó, pero el servidor de video no confirmó el cierre.</p>
        {canManage && meeting.internal_video && meeting.ended_at && <form action={retryVideoRoomClose.bind(null, id)}>
          <Button variant="outline" size="sm">Reintentar cierre de la sala</Button>
        </form>}
      </div> : error && <p role="alert" className="text-sm text-destructive">{error === "video" ? "No se pudo abrir la videollamada. Revisa el servidor e intenta de nuevo." : "No se pudo actualizar la reunión. Comprueba su estado e intenta de nuevo."}</p>}
      {meeting.internal_video && meeting.started_at && !meeting.ended_at && videoRoomConfig() && <VideoCall key={id} meetingId={id} />}
      {internal && !canManage && !meeting.started_at && <p className="text-sm text-muted-foreground">
        La sala se abre cuando el anfitrión inicia la reunión.
      </p>}
      {!!invited?.length && <p className="text-sm text-muted-foreground">Invitados · {invited.map(({ name }) => name).join(", ")}</p>}
      <div className={styles.columns}>
        <section aria-label="Contenido de la reunión" className="min-w-0 space-y-5">
          {canManage && !meeting.started_at && (
            <form action={action}><Button type="submit" name="command" value="start">Iniciar reunión</Button></form>
          )}
          {canManage && meeting.started_at && !meeting.ended_at && (
            <div className="flex flex-wrap items-start gap-x-5 gap-y-3 rounded-lg border border-border bg-card p-4">
              <form action={action} className="flex flex-wrap items-end gap-2">
                <label className="text-sm">Minutos adicionales<input className="ml-2 w-24 rounded border border-border bg-background p-2" name="minutes" type="number" min={1} max={1440} defaultValue={15} required /></label>
                <Button type="submit" name="command" value="extend" variant="outline">Extender tiempo</Button>
              </form>
              <details>
                <summary className="cursor-pointer text-sm font-medium">Finalizar reunión</summary>
                <form action={action} className="mt-2 flex flex-wrap items-center gap-2">
                  <p className="text-sm text-muted-foreground">Confirma que la reunión terminó.</p>
                  <Button type="submit" name="command" value="end" variant="destructive">Confirmar finalización</Button>
                </form>
              </details>
            </div>
          )}
          {canManage && meeting.started_at && !meeting.internal_video && !documents && !recordingError && (
            <MeetingRecorder key={id} id={id} userId={session.userId} active={!meeting.ended_at}
              transcribed={recording?.transcribed_segments ?? 0} segments={segments}
              complete={false} queued={Boolean(recording?.queued_at)} queueError={recording?.processing_error ?? null}
              canCapture={!recording || recording.consent_by === session.userId} />
          )}
          {canManage && recordingError && <p role="alert" className="text-sm text-destructive">El servicio de grabación no está disponible.</p>}
          {previous && !!previousTasks?.data?.length && <section className="space-y-2 rounded-lg border border-border bg-card p-4">
            <h2 className="font-semibold">Pendientes de la reunión anterior</h2>
            <Link href={`/work/meetings/${previous.id}`} className="text-sm text-primary hover:underline">{previous.title}</Link>
            <ul className="space-y-1 text-sm">
              {previousTasks.data.map((task) => <li key={task.id}><Link href={`/work/requests/${task.id}`} className="hover:underline">{task.title}</Link></li>)}
            </ul>
          </section>}
          {documents && <MeetingReport id={id} title={meeting.title} date={meeting.started_at ?? meeting.scheduled_at}
            client={project?.clients?.name ?? ""} project={project?.name ?? ""} documents={documents}
            canManage={canManage} hasTranscript={Boolean(recording?.transcript)}
            linkedTasks={linkedTasks?.data ?? []} taskProjects={taskProjects?.data ?? []}
            staff={staff?.data ?? []} projectId={meeting.project_id ?? undefined} />}
          {session.canDelete && meeting.ended_at && project?.clients && !publication?.error && (
            <PublicationForm kind="meeting" id={id} defaultTitle={meeting.title} client={project.clients.name}
              suggestedResponsibilities={suggested("cliente")} suggestedTeam={suggested("ork")} suggestedJoint={suggested("conjunto")}
              existing={publication?.data ?? undefined} />
          )}
          {(meeting.location || meeting.description || meeting.objective || meeting.agenda) && (
            <section className="space-y-4 rounded-lg border border-border bg-card p-5">
              <h2 className="text-lg font-semibold">Contexto y agenda</h2>
              {[
                [meeting.modality === "online" ? "Enlace o ubicación" : "Lugar", meeting.location],
                ["Descripción", meeting.description],
                ["Objetivo", meeting.objective],
                ["Agenda", meeting.agenda],
              ].map(([label, value]) => value && <div key={label} className="border-t border-border pt-3">
                <h3 className="text-xs font-semibold uppercase tracking-[.12em] text-muted-foreground">{label}</h3>
                <p className="mt-1 whitespace-pre-wrap break-words text-sm leading-relaxed">{value}</p>
              </div>)}
            </section>
          )}
          {recording?.transcript && (
            <details className="group rounded-lg border border-border bg-card p-5">
              <summary className="flex cursor-pointer list-none items-center gap-2 font-semibold marker:hidden">
                <FileText aria-hidden className="size-4 text-primary" /> Transcripción
                <ChevronDown className="ml-auto size-4 transition-transform group-open:rotate-180" aria-hidden />
              </summary>
              <p className="mt-4 max-w-prose whitespace-pre-wrap break-words border-t border-border pt-4 text-sm leading-relaxed">{recording.transcript}</p>
            </details>
          )}
        </section>

        <aside aria-label="Participantes y grabación" className="min-w-0 space-y-4">
          <section className="overflow-hidden rounded-lg border border-border bg-card">
            <h2 className="border-b border-border px-5 py-4 text-lg font-semibold">Participantes previstos</h2>
            <div className="divide-y divide-border">
              {participantSides.map((side) => {
                const people = participants.filter((person) => person.side === side);
                const Icon = side === "ork" ? UsersRound : Building2;
                return <section key={side} className="min-w-0 px-5 py-4">
                  <h3 className="flex items-center gap-2 break-words text-sm font-semibold">
                    <Icon aria-hidden className="size-4 shrink-0 text-primary" />
                    {side === "ork" ? "Equipo O R-K" : project?.clients?.name ?? "Equipo del cliente"}
                  </h3>
                  {people.length ? <ul className="mt-2 divide-y divide-border">
                    {people.map((person) => <li key={person.name} className="flex min-w-0 items-start gap-3 py-2.5 text-sm">
                      <span aria-hidden className="flex size-8 shrink-0 items-center justify-center rounded-full bg-accent text-xs font-semibold text-accent-foreground">
                        {person.name.split(/\s+/).slice(0, 2).map((part) => part[0]).join("").toLocaleUpperCase("es")}
                      </span>
                      <div className="min-w-0 break-words">
                        <p className="font-medium">{person.name}</p>
                        {(person.role || person.lead) && <p className="text-xs text-muted-foreground">{[person.role, person.lead && "Referente principal"].filter(Boolean).join(" · ")}</p>}
                      </div>
                    </li>)}
                  </ul> : <p className="mt-2 text-xs text-muted-foreground">Sin participantes registrados.</p>}
                </section>;
              })}
            </div>
          </section>
          {segments > 0 && <MeetingPlayback id={id} segments={segments} />}
        </aside>
      </div>
    </div>
  );
}
