import "server-only";
import { createAdminClient, adminConfigured } from "./supabase/admin";
import { meetingAiKey, transcribeMeeting, generateMeetingDocuments } from "./meeting-ai";
import { meetingReportContext } from "./meetings";
import { meetingAudioBucket, meetingAudioPath, maxMeetingAudioBytes } from "./meeting-audio";

export async function runMeetingJob(id?: string) {
  const key = meetingAiKey();
  if (!key || !adminConfigured) return false;
  const admin = createAdminClient();
  const now = new Date().toISOString();
  const eligible = () => admin.from("work_meeting_recordings").select("meeting_id")
    .not("queued_at", "is", null).is("documents", null).lte("next_attempt_at", now)
    .or(`processing_until.is.null,processing_until.lt.${now}`);
  const { data: items, error: queueError } = await (id ? eligible().eq("meeting_id", id) : eligible())
    .order("next_attempt_at").limit(1);
  if (queueError) throw queueError;
  const meetingId = items?.[0]?.meeting_id;
  if (!meetingId) return false;
  const lease = new Date(Date.now() + 150_000).toISOString();
  const { data: job, error: leaseError } = await admin.from("work_meeting_recordings")
    .update({ processing_until: lease }).eq("meeting_id", meetingId).is("documents", null)
    .or(`processing_until.is.null,processing_until.lt.${now}`)
    .select("capture_id,segment_count,transcript,failures").maybeSingle();
  if (leaseError) throw leaseError;
  if (!job) return false;

  const update = async (data: Record<string, unknown>) => {
    const { error } = await admin.from("work_meeting_recordings").update(data)
      .eq("meeting_id", meetingId).eq("processing_until", lease);
    if (error) throw error;
  };
  let failures = job.failures;
  try {
    const { data: parts, error } = await admin.from("work_meeting_transcript_parts")
      .select("position,transcript").eq("meeting_id", meetingId).order("position");
    if (error) throw error;
    const transcripts = new Map<number, string>(parts.map((part) => [part.position, part.transcript]));
    const deadline = Date.now() + 38_000;
    for (let position = 0; position < job.segment_count; position++) {
      if (transcripts.has(position)) continue;
      if (Date.now() >= deadline) break;
      const path = meetingAudioPath(meetingId, job.capture_id, position);
      const { data: audio, error: downloadError } = await admin.storage.from(meetingAudioBucket).download(path);
      if (downloadError || !audio?.size || audio.size > maxMeetingAudioBytes) throw new Error("Segmento no disponible");
      const text = await transcribeMeeting(audio, key);
      const stored = await admin.from("work_meeting_transcript_parts").upsert({
        meeting_id: meetingId, position, transcript: text,
      }, { onConflict: "meeting_id,position", ignoreDuplicates: true });
      if (stored.error) throw stored.error;
      transcripts.set(position, text);
      failures = 0;
      await update({ failures, processing_error: null, transcribed_segments: transcripts.size });
    }
    let finished = false;
    if (transcripts.size === job.segment_count) {
      const transcript = job.transcript || Array.from({ length: job.segment_count }, (_, position) => transcripts.get(position))
        .filter(Boolean).join("\n\n");
      if (!transcript) throw new Error("No se detectó conversación en la grabación");
      await update({ transcript });
      if (Date.now() < deadline) {
        const documents = await generateMeetingDocuments(transcript, key, await meetingReportContext(admin, meetingId));
        await update({ documents, processed_at: new Date().toISOString(), next_attempt_at: null });
        finished = true;
      }
    }
    if (!finished) {
      await update({ next_attempt_at: new Date(Date.now() + 1000).toISOString() });
    }
    return true;
  } catch (error) {
    failures += 1;
    console.error("meeting worker:", error instanceof Error ? error.message : "Error de procesamiento");
    await update({
      failures,
      processing_error: "No se pudo completar el procesamiento.",
      next_attempt_at: failures < 5 ? new Date(Date.now() + failures * 60_000).toISOString() : null,
    });
    return false;
  } finally {
    await update({ processing_until: null });
  }
}
