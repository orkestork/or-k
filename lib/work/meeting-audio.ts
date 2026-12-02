export const meetingAudioBucket = "work-meeting-audio";
export const maxMeetingAudioBytes = 6_000_000;
export const meetingAudioSegmentMs = 90_000;
export const maxMeetingAudioSegments = 160;

export function meetingAudioPath(meetingId: string, captureId: string, position: number) {
  return [meetingId, captureId, String(position).padStart(3, "0")].join("/");
}

export function meetingAudioFormat(type: string) {
  const mime = type.split(";")[0];
  if (mime === "audio/ogg") return { mime, extension: "ogg" };
  if (mime === "audio/mp4" || mime === "video/mp4") return { mime, extension: "mp4" };
  if (mime === "audio/webm" || mime === "video/webm") return { mime, extension: "webm" };
  return null;
}

export type MeetingDocuments = {
  resumen: string;
  temas: string[];
  decisiones: string[];
  compromisos: { acuerdo: string; responsable: string; fecha: string }[];
  pendientes: string[];
  informe: string;
  proximosPasos: string[];
};
