"use server";

import { meetingSession, meetingsPath } from "@/lib/work/meetings";
import { after } from "next/server";
import { revalidatePath } from "next/cache";
import { createAdminClient, adminConfigured } from "@/lib/work/supabase/admin";
import { meetingAudioBucket, meetingAudioPath, maxMeetingAudioSegments } from "@/lib/work/meeting-audio";
import { meetingAiKey } from "@/lib/work/meeting-ai";
import { runMeetingJob } from "@/lib/work/meeting-job";

export async function confirmMeetingConsent(id: string, captureId: string, confirmed: boolean) {
  const session = await meetingSession(true);
  if (!session || confirmed !== true) return "Confirma que todos los participantes autorizaron la grabación.";
  const { error } = await session.supabase.from("work_meeting_recordings").insert({ meeting_id: id, capture_id: captureId });
  if (!error) return null;
  const { data } = await session.supabase.from("work_meeting_recordings")
    .select("consent_by,capture_id,work_meetings!inner(started_at,ended_at)").eq("meeting_id", id)
    .not("work_meetings.started_at", "is", null).is("work_meetings.ended_at", null).is("segment_count", null).maybeSingle();
  return data?.consent_by === session.userId && data.capture_id === captureId ? null : "La grabación se inició en otro navegador o ya está cerrada.";
}

export async function queueMeetingRecording(id: string, segmentCount?: number) {
  const session = await meetingSession(true);
  if (!session) return "Supabase sin configurar.";
  const key = meetingAiKey();
  if (!key || !adminConfigured || !process.env.MEETINGS_WORKER_SECRET) return "Falta configurar el procesamiento en el servidor.";
  const { data: meeting } = await session.supabase.from("work_meetings").select("ended_at").eq("id", id).maybeSingle();
  if (!meeting?.ended_at) return "Finaliza la reunión antes de generar documentos.";

  const { data: record } = await session.supabase.from("work_meeting_recordings")
    .select("capture_id,consent_by,segment_count,queued_at,documents").eq("meeting_id", id).maybeSingle();
  if (!record || record.documents) return "La grabación no está disponible o los documentos ya se generaron.";
  const admin = createAdminClient();
  if (record.segment_count === null) {
    if (record.consent_by !== session.userId || !Number.isInteger(segmentCount) ||
        !segmentCount || segmentCount < 1 || segmentCount > maxMeetingAudioSegments) {
      return "El responsable de la grabación debe sincronizar todos los segmentos.";
    }
    const { data: files, error } = await session.supabase.storage.from(meetingAudioBucket)
      .list(id + "/" + record.capture_id, { limit: maxMeetingAudioSegments + 1, sortBy: { column: "name", order: "asc" } });
    if (error || files?.length !== segmentCount || !files.every((file, i) => file.name === String(i).padStart(3, "0"))) {
      return "Hay segmentos pendientes. Espera la sincronización y vuelve a intentarlo.";
    }
    const now = new Date().toISOString();
    const saved = await admin.from("work_meeting_recordings").update({
      segment_count: segmentCount, queued_at: now, next_attempt_at: now,
    }).eq("meeting_id", id).is("segment_count", null);
    if (saved.error) return "No se pudo encolar la reunión.";
  } else {
    const now = new Date().toISOString();
    const saved = await admin.from("work_meeting_recordings").update({
      next_attempt_at: now, failures: 0, processing_error: null,
    }).eq("meeting_id", id).is("documents", null).or(`processing_until.is.null,processing_until.lt.${now}`);
    if (saved.error) return "No se pudo reintentar el procesamiento.";
  }
  after(() => runMeetingJob(id));
  revalidatePath(meetingsPath + "/" + id);
  return null;
}

export async function meetingAudioPlayback(id: string, position: number) {
  const session = await meetingSession();
  if (!session || !Number.isInteger(position) || position < 0 || position >= maxMeetingAudioSegments) return null;
  const { data } = await session.supabase.from("work_meeting_recordings")
    .select("capture_id,segment_count").eq("meeting_id", id).maybeSingle();
  if (!data?.segment_count || position >= data.segment_count) return null;
  const path = meetingAudioPath(id, data.capture_id, position);
  const { data: signed } = await session.supabase.storage.from(meetingAudioBucket).createSignedUrl(path, 600);
  return signed?.signedUrl ?? null;
}
