"use server";

import { after } from "next/server";
import { sendWorkPush } from "@/lib/work/web-push";
import { redirect } from "next/navigation";
import { closeVideoRoom, openVideoRoom, videoRoomConfig } from "@/lib/work/video-room";
import { revalidatePath } from "next/cache";
import { adminConfigured, createAdminClient } from "@/lib/work/supabase/admin";
import { maxMeetingAudioSegments, meetingAudioBucket, meetingAudioPath } from "@/lib/work/meeting-audio";
import { meetingSession, meetingsPath } from "@/lib/work/meetings";
import { createRequest } from "@/lib/work/data";
import { meetingReportDetails, readMeetingDocuments } from "@/lib/work/meeting-documents";
import { meetingCommitmentKey } from "@/lib/work/meeting-commitments";
import { meetingKinds, parseMeetingParticipants } from "@/lib/work/meeting-participants";

function field(form: FormData, name: string) {
  const value = form.get(name);
  return typeof value === "string" ? value.trim() : "";
}

export async function createMeeting(_previous: string | null, form: FormData): Promise<string | null> {
  return saveMeeting(form, false);
}

export async function createQuickVideoCall(_previous: string | null, form: FormData): Promise<string | null> {
  const meeting = new FormData();
  meeting.set("project", field(form, "project"));
  meeting.set("title", field(form, "title") || "Videollamada rápida");
  meeting.set("kind", "seguimiento");
  meeting.set("when", "now");
  meeting.set("minutes", "30");
  meeting.set("modality", "online");
  meeting.set("internal_video", "on");
  return saveMeeting(meeting, true);
}

export async function createInternalMeeting(_previous: string | null, form: FormData): Promise<string | null> {
  const session = await meetingSession(true);
  if (!session) redirect(meetingsPath);
  if (!videoRoomConfig()) return "El servidor de videollamadas de O R-K aún no está configurado.";

  const title = field(form, "title");
  const date = field(form, "scheduled");
  const scheduled = date ? new Date(date + ":00-05:00") : null;
  const invitees = form.getAll("invitees").map(String);
  if (!title || title.length > 200 || invitees.length < 1 || invitees.length > 100 ||
    invitees.some((id) => !/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(id))) {
    return "Escribe un título y selecciona a las personas que quieres invitar.";
  }
  if (scheduled && (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(date) ||
    !Number.isFinite(scheduled.getTime()) || scheduled.getTime() <= Date.now())) {
    return "Selecciona una fecha futura para programar la reunión.";
  }

  const { data: id, error } = await session.supabase.rpc("work_create_internal_meeting", {
    meeting_title: title,
    meeting_time: scheduled?.toISOString() ?? null,
    meeting_minutes: 30,
    invitees,
  });
  if (error || !id) return "No se pudo crear la reunión. Comprueba que los invitados sigan activos.";
  revalidatePath(meetingsPath);
  revalidatePath("/work/calendar");
  if (!scheduled) {
    const command = new FormData();
    command.set("command", "start");
    return changeMeeting(id, command);
  }
  sendInternalMeetingPush(id, invitees.filter((invitee) => invitee !== session.userId));
  redirect(meetingsPath + "/" + id);
}

function sendInternalMeetingPush(id: string, invitees: string[]) {
  after(async () => {
    await sendWorkPush([...new Set(invitees)], {
      body: "Te invitaron a una reunión interna en O R-K.",
      href: meetingsPath + "/" + id,
      tag: "meeting:" + id,
      kind: "meeting",
    });
  });
}

async function saveMeeting(form: FormData, startNow: boolean): Promise<string | null> {
  const session = await meetingSession(true);
  if (!session) redirect(meetingsPath);
  const followup = field(form, "followup");
  const localTime = field(form, "scheduled");
  const immediate = form.get("when") === "now";
  const scheduled = immediate ? new Date() : new Date(localTime + ":00-05:00");
  const title = field(form, "title");
  const description = field(form, "description");
  const kind = field(form, "kind");
  const participants = parseMeetingParticipants(form);
  if (!participants) return "Revisa los participantes. Usa un nombre por persona y evita duplicados dentro del mismo equipo.";
  const objective = field(form, "objective");
  const agenda = field(form, "agenda");
  const location = field(form, "location");
  const minutes = Number(field(form, "minutes"));
  const modality = field(form, "modality");
  const internalVideo = modality === "online" && form.get("internal_video") === "on";
  if (internalVideo && !videoRoomConfig()) return "El servidor de videollamadas de O R-K aún no está configurado.";

  if (!title || title.length > 200 || description.length > 4000 || objective.length > 4000 || agenda.length > 8000 ||
    !Object.hasOwn(meetingKinds, kind) ||
    location.length > 1000 || !Number.isInteger(minutes) || minutes < 1 || minutes > 1440 ||
    !["online", "in_person"].includes(modality) || !Number.isFinite(scheduled.getTime()) ||
    (!immediate && (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(localTime) || scheduled.getTime() <= Date.now()))) {
    return "Revisa los datos y selecciona una fecha futura si vas a programar la reunión.";
  }

  let projectId = field(form, "project");
  if (followup) {
    if (!/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(followup)) return "La reunión o el proyecto no están disponibles.";
    const { data: origin } = await session.supabase.from("work_meeting_recordings")
      .select("work_meetings!inner(project_id,ended_at)").eq("meeting_id", followup)
      .not("documents", "is", null).not("work_meetings.ended_at", "is", null).maybeSingle();
    const source = origin?.work_meetings as unknown as { project_id: string } | undefined;
    if (!source?.project_id) return "La reunión o el proyecto no están disponibles.";
    projectId = source.project_id;
  }

  const service = field(form, "implementation_service");
  if (service && !/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(service)) {
    return "Selecciona un servicio válido.";
  }

  const { data, error } = await session.supabase.from("work_meetings").insert({
    ...(service ? { implementation_service_id: service } : {}),
    project_id: projectId,
    title,
    description,
    meeting_kind: kind,
    participants,
    objective,
    agenda,
    modality,
    ...(internalVideo ? { internal_video: true } : {}),
    location,
    planned_minutes: minutes,
    scheduled_at: scheduled.toISOString(),
  }).select("id").single();

  if (service && error?.code === "23514") return "Selecciona un servicio del cliente del proyecto.";
  if (error) return "No se pudo guardar la reunión. Comprueba que el proyecto siga activo e inténtalo de nuevo.";
  revalidatePath(meetingsPath);
  revalidatePath("/work/calendar");
  if (internalVideo) revalidatePath("/work/portal/reuniones");
  if (startNow) {
    const command = new FormData();
    command.set("command", "start");
    return changeMeeting(data.id, command);
  }
  redirect(meetingsPath + "/" + data.id);
}

export async function changeMeeting(id: string, form: FormData): Promise<never> {
  const session = await meetingSession(true);
  if (!session) redirect(meetingsPath);
  const path = meetingsPath + "/" + id;
  const command = field(form, "command");
  const extra = Number(field(form, "minutes"));
  if (!["start", "end", "extend"].includes(command) ||
    (command === "extend" && (!Number.isInteger(extra) || extra < 1 || extra > 1440))) {
    redirect(path + "?error=1");
  }

  const { data: meeting, error: lookupError } = command === "start" || command === "end"
    ? await session.supabase.from("work_meetings").select("internal_video,started_at,project_id,created_by,invited_staff,invitations_pending")
      .eq("id", id).is("ended_at", null).maybeSingle()
    : { data: null, error: null };
  if (lookupError) redirect(path + "?error=1");
  if (meeting && !meeting.project_id && meeting.created_by !== session.userId) redirect(path + "?error=1");
  if (command === "start" && meeting?.internal_video && !meeting.started_at) {
    try { await openVideoRoom(id); } catch { redirect(path + "?error=video"); }
  }
  const { error } = await session.supabase.rpc("work_change_meeting", {
    meeting: id,
    command,
    extra_minutes: command === "extend" ? extra : null,
  });
  revalidatePath(meetingsPath);
  revalidatePath("/work/calendar");
  revalidatePath(path);
  if (!error && command === "start" && meeting?.internal_video) {
    if (meeting.invitations_pending) sendInternalMeetingPush(id, meeting.invited_staff ?? []);
    revalidatePath("/work/portal/reuniones");
  }
  if (!error && command === "end") {
    const closed = !meeting?.internal_video || await closeVideoRoom(id);
    revalidatePath("/work/clients/[id]", "page");
    revalidatePath("/work/portal/reuniones");
    if (!closed) redirect(path + "?error=video-close");
  }
  redirect(error ? path + "?error=1" : path);
}

export async function deleteMeeting(id: string): Promise<{ error?: string; warning?: string }> {
  const session = await meetingSession();
  if (!session?.canDelete) return { error: "Solo un administrador puede eliminar reuniones." };
  if (!/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(id)) {
    return { error: "La reunión no está disponible." };
  }

  const { data: recording, error: recordingError } = await session.supabase
    .from("work_meeting_recordings").select("capture_id").eq("meeting_id", id).maybeSingle();
  if (recordingError || (recording && !adminConfigured)) {
    return { error: "No se pudo preparar la eliminación de la grabación." };
  }

  const { data, error } = await session.supabase.from("work_meetings")
    .delete().eq("id", id).select("id,internal_video").maybeSingle();
  if (error || !data) return { error: "No se pudo eliminar la reunión. Actualiza la lista e inténtalo de nuevo." };

  revalidatePath(meetingsPath);
  revalidatePath("/work/calendar");
  const closed = !data.internal_video || await closeVideoRoom(id);
  revalidatePath("/work/portal/reuniones");
  revalidatePath(meetingsPath + "/" + id);
  revalidatePath("/work/clients/[id]", "page");
  if (recording) {
    const paths = Array.from({ length: maxMeetingAudioSegments }, (_, position) =>
      meetingAudioPath(id, recording.capture_id, position));
    const { error: audioError } = await createAdminClient().storage.from(meetingAudioBucket).remove(paths);
    if (audioError) return { warning: "Se eliminó la reunión, pero no se pudo borrar su archivo de audio." };
  }
  return closed ? {} : { warning: "Se eliminó la reunión, pero no se pudo confirmar el cierre de la videollamada." };
}


export async function retryVideoRoomClose(id: string) {
  const session = await meetingSession(true);
  if (!session || !/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(id)) redirect(meetingsPath);
  const path = meetingsPath + "/" + id;
  const { data } = await session.supabase.from("work_meetings").select("id").eq("id", id)
    .eq("internal_video", true).not("ended_at", "is", null).maybeSingle();
  if (!data) redirect(path);
  redirect(await closeVideoRoom(id) ? path : path + "?error=video-close");
}

export async function createCommitmentTask(id: string, key: string, _previous: string | null, form: FormData): Promise<string | null> {
  const session = await meetingSession(true);
  if (!session || !/^[0-9a-f-]{36}$/i.test(id) || !/^[0-9a-f]{64}$/.test(key)) {
    return "El acta no está disponible.";
  }

  const projectId = field(form, "project");
  const assignee = field(form, "assignee");
  const due = field(form, "due");
  const date = new Date(due + "T17:00:00-05:00");
  const calendarDate = new Intl.DateTimeFormat("en-CA", {timeZone: "America/Bogota"});
  if (!/^\d{4}-\d{2}-\d{2}$/.test(due) || !Number.isFinite(+date) ||
    calendarDate.format(date) !== due) {
    return "Indica una fecha de entrega válida.";
  }

  const db = session.supabase;
  const [{ data: meeting }, { data: recording }, { data: project }, { data: person }] = await Promise.all([
    db.from("work_meetings").select("project_id,created_by,ended_at").eq("id", id).maybeSingle(),
    db.from("work_meeting_recordings").select("documents").eq("meeting_id", id).maybeSingle(),
    db.from("projects").select("id,clients!inner(active)").eq("id", projectId).eq("status", "active").eq("clients.active", true).maybeSingle(),
    db.from("profiles").select("id").eq("id", assignee).eq("active", true).neq("role", "client").maybeSingle(),
  ]);
  if (!meeting?.ended_at || (meeting.project_id ? projectId !== meeting.project_id : meeting.created_by !== session.userId)) {
    return "La reunión o el proyecto no están disponibles.";
  }
  const documents = readMeetingDocuments(recording?.documents);
  const item = documents && meetingReportDetails(documents).compromisos.find((commitment) =>
    commitment.estado !== "completado" && meetingCommitmentKey(commitment) === key);
  if (!item || !project || !person) return "Comprueba el compromiso, el proyecto y el responsable.";

  const existing = async () => (await db.from("requests").select("id")
    .eq("source_meeting_id", id).eq("source_commitment_key", key).maybeSingle()).data?.id;
  let requestId = await existing();
  if (!requestId) {
    try {
      requestId = await createRequest({
        projectId, title: item.acuerdo.slice(0, 200), objective: item.acuerdo,
        assigneeId: assignee, deadline: due, startOn: [due, calendarDate.format(new Date())].sort()[0], sourceMeeting: { id, commitmentKey: key },
        campaign: "", audience: "", mainMessage: "", cta: "", deliverables: "", formats: "", channels: "",
        references: "", priority: "medium", collaboratorIds: [], roundsIncluded: 2, observations: "",
      });
    } catch {
      requestId = await existing();
      if (!requestId) return "No se pudo crear la tarea. Inténtalo de nuevo.";
    }
  }

  revalidatePath(meetingsPath + "/" + id);
  for (const path of ["/work/home", "/work/requests", "/work/workflow", "/work/calendar", "/work/team"]) revalidatePath(path);
  return null;
}
