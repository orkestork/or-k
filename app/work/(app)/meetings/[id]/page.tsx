import Link from "next/link";
import { notFound } from "next/navigation";
import { PageHeader } from "@/components/work/shared/page-header";
import { Button } from "@/components/work/ui/button";
import { meetingDate, meetingSession, meetingStatus, meetingsPath } from "@/lib/work/meetings";
import { changeMeeting } from "../actions";
import { MeetingClock } from "./meeting-clock";
import { MeetingRecorder } from "./meeting-recorder";
import { MeetingPlayback } from "./meeting-playback";
import { readMeetingDocuments } from "@/lib/work/meeting-documents";
import { meetingKinds, participantSides, readMeetingParticipants } from "@/lib/work/meeting-participants";
import { MeetingReport } from "./meeting-report";

export const maxDuration = 120;

export default async function MeetingPage({ params, searchParams }: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ error?: string }>;
}) {
  const [session, { id }, { error }] = await Promise.all([meetingSession(), params, searchParams]);
  if (!session || !/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(id)) notFound();
  const { data: meeting } = await session.supabase.from("work_meetings")
    .select("title,description,meeting_kind,participants,objective,agenda,modality,location,scheduled_at,planned_minutes,added_minutes,started_at,ended_at,projects(name,clients(name))")
    .eq("id", id).maybeSingle();
  if (!meeting) notFound();

  const action = changeMeeting.bind(null, id);
  const { data: recording, error: recordingError } = meeting.started_at
    ? await session.supabase.from("work_meeting_recordings").select("documents,transcript,consent_by,queued_at,processing_error,segment_count,transcribed_segments").eq("meeting_id", id).maybeSingle()
    : { data: null, error: null };
  const documents = readMeetingDocuments(recording?.documents);
  const project = meeting.projects as unknown as { name: string; clients: { name: string } | null } | null;
  const participants = readMeetingParticipants(meeting.participants);
  const kind = meeting.meeting_kind as keyof typeof meetingKinds | null;
  return (
    <div className="mx-auto max-w-3xl space-y-4">
      <Link href={meetingsPath} className="text-sm text-primary hover:underline">Volver a Sonar Meet</Link>
      <PageHeader title={meeting.title} description={`${meetingStatus(meeting)} · ${meetingDate(meeting.scheduled_at)} · ${meeting.planned_minutes} min`} />
      {error && <p role="alert" className="text-sm text-destructive">No se pudo actualizar la reunión. Comprueba su estado e intenta de nuevo.</p>}
      {meeting.started_at && (
        <MeetingClock key={meeting.added_minutes} startedAt={meeting.started_at} endedAt={meeting.ended_at} minutes={meeting.planned_minutes + meeting.added_minutes} action={session.canManage ? action : undefined} />
      )}
      {session.canManage && meeting.started_at && !recordingError && (
        <MeetingRecorder key={id} id={id} userId={session.userId} active={!meeting.ended_at}
          transcribed={recording?.transcribed_segments ?? 0} segments={recording?.segment_count ?? 0}
          complete={Boolean(documents)} queued={Boolean(recording?.queued_at)} queueError={recording?.processing_error ?? null}
          canCapture={!recording || recording.consent_by === session.userId} />
      )}
      {session.canManage && recordingError && <p role="alert" className="text-sm text-destructive">El servicio de grabación no está disponible.</p>}
      <p className="break-words text-sm">{meeting.modality === "online" ? "Virtual" : "Presencial"}{meeting.location && ` · ${meeting.location}`}</p>
      {kind && meetingKinds[kind] && <p className="text-sm font-medium">{meetingKinds[kind]}</p>}
      {meeting.description && <p className="whitespace-pre-wrap break-words text-sm text-muted-foreground">{meeting.description}</p>}
      <section className="space-y-3 rounded-lg border border-border bg-card p-4">
        <h2 className="font-semibold">Participantes previstos</h2>
        <div className="grid gap-4 sm:grid-cols-2">
          {participantSides.map((side) => {
            const people = participants.filter((person) => person.side === side);
            return <div key={side} className="min-w-0 rounded-md border border-border px-3 py-2">
              <h3 className="break-words text-sm font-medium">{side === "ork" ? "Equipo O R-K" : project?.clients?.name ?? "Equipo del cliente"}</h3>
              {people.length ? <ul className="mt-1 divide-y divide-border">
                {people.map((person) => <li key={person.name} className="break-words py-2 text-sm">
                  <p className="font-medium">{person.name}</p>
                  {(person.role || person.lead) && <p className="text-xs text-muted-foreground">{[person.role, person.lead && "Referente principal"].filter(Boolean).join(" · ")}</p>}
                </li>)}
              </ul> : <p className="mt-2 text-xs text-muted-foreground">Sin participantes registrados.</p>}
            </div>;
          })}
        </div>
      </section>
      {meeting.objective && <section><h2 className="font-medium">Objetivo</h2><p className="whitespace-pre-wrap break-words text-sm text-muted-foreground">{meeting.objective}</p></section>}
      {meeting.agenda && <section><h2 className="font-medium">Agenda</h2><p className="whitespace-pre-wrap break-words text-sm text-muted-foreground">{meeting.agenda}</p></section>}
      {session.canManage && !meeting.started_at && (
        <form action={action}><Button type="submit" name="command" value="start">Iniciar reunión</Button></form>
      )}
      {session.canManage && meeting.started_at && !meeting.ended_at && (
        <div className="space-y-3">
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
      {Boolean(recording?.segment_count) && <MeetingPlayback id={id} segments={recording?.segment_count ?? 0} />}
      {recording?.transcript && <details className="rounded-lg border border-border p-4">
        <summary className="cursor-pointer font-medium">Transcripción</summary>
        <p className="mt-3 whitespace-pre-wrap break-words text-sm">{recording.transcript}</p>
      </details>}
      {documents && <MeetingReport id={id} title={meeting.title} date={meeting.started_at ?? meeting.scheduled_at}
        client={project?.clients?.name ?? ""} project={project?.name ?? ""} documents={documents}
        canManage={session.canManage} hasTranscript={Boolean(recording?.transcript)} />}
    </div>
  );
}
