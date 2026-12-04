"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { adminConfigured, createAdminClient } from "@/lib/work/supabase/admin";
import { maxMeetingAudioSegments, meetingAudioBucket, meetingAudioPath } from "@/lib/work/meeting-audio";
import { meetingSession, meetingsPath } from "@/lib/work/meetings";
import { meetingKinds, parseMeetingParticipants } from "@/lib/work/meeting-participants";

function field(form: FormData, name: string) {
  const value = form.get(name);
  return typeof value === "string" ? value.trim() : "";
}

export async function createMeeting(_previous: string | null, form: FormData): Promise<string | null> {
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
    location,
    planned_minutes: minutes,
    scheduled_at: scheduled.toISOString(),
  }).select("id").single();

  if (service && error?.code === "23514") return "Selecciona un servicio del cliente del proyecto.";
  if (error) return "No se pudo guardar la reunión. Comprueba que el proyecto siga activo e inténtalo de nuevo.";
  revalidatePath(meetingsPath);
  revalidatePath("/work/calendar");
  redirect(meetingsPath + "/" + data.id);
}

export async function changeMeeting(id: string, form: FormData) {
  const session = await meetingSession(true);
  if (!session) redirect(meetingsPath);
  const path = meetingsPath + "/" + id;
  const command = field(form, "command");
  const extra = Number(field(form, "minutes"));
  if (!["start", "end", "extend"].includes(command) ||
    (command === "extend" && (!Number.isInteger(extra) || extra < 1 || extra > 1440))) {
    redirect(path + "?error=1");
  }

  const { error } = await session.supabase.rpc("work_change_meeting", {
    meeting: id,
    command,
    extra_minutes: command === "extend" ? extra : null,
  });
  revalidatePath(meetingsPath);
  revalidatePath("/work/calendar");
  revalidatePath(path);
  if (!error && command === "end") revalidatePath("/work/clients/[id]", "page");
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
    .delete().eq("id", id).select("id").maybeSingle();
  if (error || !data) return { error: "No se pudo eliminar la reunión. Actualiza la lista e inténtalo de nuevo." };

  revalidatePath(meetingsPath);
  revalidatePath("/work/calendar");
  revalidatePath(meetingsPath + "/" + id);
  revalidatePath("/work/clients/[id]", "page");
  if (recording) {
    const paths = Array.from({ length: maxMeetingAudioSegments }, (_, position) =>
      meetingAudioPath(id, recording.capture_id, position));
    const { error: audioError } = await createAdminClient().storage.from(meetingAudioBucket).remove(paths);
    if (audioError) return { warning: "Se eliminó la reunión, pero no se pudo borrar su archivo de audio." };
  }
  return {};
}
