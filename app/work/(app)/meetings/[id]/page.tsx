import Link from "next/link";
import { notFound } from "next/navigation";
import { PageHeader } from "@/components/work/shared/page-header";
import { Button } from "@/components/work/ui/button";
import { meetingDate, meetingSession, meetingStatus, meetingsPath } from "@/lib/work/meetings";
import { changeMeeting } from "../actions";
import { MeetingClock } from "./meeting-clock";

export default async function MeetingPage({ params, searchParams }: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ error?: string }>;
}) {
  const [session, { id }, { error }] = await Promise.all([meetingSession(), params, searchParams]);
  if (!session || !/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(id)) notFound();
  const { data: meeting } = await session.supabase.from("work_meetings")
    .select("title,objective,agenda,modality,location,scheduled_at,planned_minutes,added_minutes,started_at,ended_at")
    .eq("id", id).maybeSingle();
  if (!meeting) notFound();

  const action = changeMeeting.bind(null, id);
  return (
    <div className="mx-auto max-w-3xl space-y-4">
      <Link href={meetingsPath} className="text-sm text-primary hover:underline">Volver a Reuniones IA</Link>
      <PageHeader title={meeting.title} description={`${meetingStatus(meeting)} · ${meetingDate(meeting.scheduled_at)} · ${meeting.planned_minutes} min`} />
      {error && <p role="alert" className="text-sm text-destructive">No se pudo actualizar la reunión. Comprueba su estado e intenta de nuevo.</p>}
      {meeting.started_at && (
        <MeetingClock key={meeting.added_minutes} startedAt={meeting.started_at} endedAt={meeting.ended_at} minutes={meeting.planned_minutes + meeting.added_minutes} action={session.canManage ? action : undefined} />
      )}
      <p className="break-words text-sm">{meeting.modality === "online" ? "Virtual" : "Presencial"}{meeting.location && ` · ${meeting.location}`}</p>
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
    </div>
  );
}
