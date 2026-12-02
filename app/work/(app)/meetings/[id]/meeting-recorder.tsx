"use client";

import { useCallback, useEffect, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/work/ui/button";
import { Card } from "@/components/work/ui/card";
import { createClient } from "@/lib/work/supabase/client";
import { maxMeetingAudioBytes, maxMeetingAudioSegments, meetingAudioBucket, meetingAudioFormat, meetingAudioPath, meetingAudioSegmentMs } from "@/lib/work/meeting-audio";
import { readMeetingAudio, updateMeetingAudio, type LocalMeetingAudio } from "@/lib/work/meeting-audio-cache";
import { confirmMeetingConsent, queueMeetingRecording } from "./recording-actions";

type Capture = "idle" | "permission" | "recording" | "paused" | "stopping";
const captureTypes = ["audio/webm;codecs=opus", "audio/mp4", "audio/ogg;codecs=opus"];

export function MeetingRecorder({ id, userId, active, canCapture, queued, queueError, complete, transcribed, segments }: {
  id: string;
  userId: string;
  active: boolean;
  canCapture: boolean;
  queued: boolean;
  queueError: string | null;
  complete: boolean;
  transcribed: number;
  segments: number;
}) {
  const router = useRouter();
  const cacheKey = userId + "/" + id;
  const [consent, setConsent] = useState(false);
  const [capture, setCapture] = useState<Capture>("idle");
  const [error, setError] = useState("");
  const [syncError, setSyncError] = useState("");
  const [local, setLocal] = useState<LocalMeetingAudio>();
  const [ready, setReady] = useState(false);
  const [submitting, submit] = useTransition();
  const stream = useRef<MediaStream | null>(null);
  const recorder = useRef<MediaRecorder | null>(null);
  const timer = useRef<number>(0);
  const mode = useRef<"recording" | "paused" | "idle">("idle");
  const position = useRef(0);
  const writes = useRef<Promise<void>>(Promise.resolve());
  const mounted = useRef(false);
  const capturingRequest = useRef(false);
  const recordingAllowed = useRef(false);
  const cacheFailed = useRef(false);
  const releaseLock = useRef<(() => void) | null>(null);

  const closeStream = useCallback(() => {
    stream.current?.getTracks().forEach((track) => track.stop());
    stream.current = null;
    releaseLock.current?.();
    releaseLock.current = null;
  }, []);

  const stop = useCallback(() => {
    mode.current = "idle";
    window.clearTimeout(timer.current);
    if (recorder.current) {
      setCapture("stopping");
      if (recorder.current.state !== "inactive") recorder.current.stop();
    } else {
      closeStream();
      setCapture("idle");
    }
  }, [closeStream]);

  useEffect(() => {
    recordingAllowed.current = active && canCapture;
    if (!recordingAllowed.current) stop();
  }, [active, canCapture, stop]);

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      mode.current = "idle";
      window.clearTimeout(timer.current);
      if (recorder.current && recorder.current.state !== "inactive") recorder.current.stop();
      closeStream();
    };
  }, [closeStream]);

  useEffect(() => {
    let cancelled = false;
    async function sync() {
      try {
        let current = await readMeetingAudio(cacheKey);
        if (cancelled) return;
        if (queued && current) {
          await updateMeetingAudio(cacheKey, () => undefined);
          current = undefined;
        }
        setLocal(current);
        setReady(true);
        if (!current?.pending.length) return;
        const bucket = createClient().storage.from(meetingAudioBucket);
        for (const { position, audio } of current.pending) {
          if (cancelled) return;
          const path = meetingAudioPath(id, current.captureId, position);
          const result = await bucket.upload(path, audio, { contentType: audio.type, upsert: false });
          if (result.error && (await bucket.info(path)).error) throw result.error;
          await updateMeetingAudio(cacheKey, (stored) => stored && ({
            ...stored, pending: stored.pending.filter((part) => part.position !== position),
          }));
        }
        if (!cancelled) setSyncError("");
      } catch {
        if (!cancelled) setSyncError("La sincronización está pendiente. Se reintentará cuando vuelva la conexión.");
      } finally {
        if (!cancelled) timeout = window.setTimeout(sync, 2500);
      }
    }
    let timeout = 0;
    void sync();
    return () => { cancelled = true; window.clearTimeout(timeout); };
  }, [cacheKey, id, queued]);

  useEffect(() => {
    if (!queued || complete) return;
    const timer = window.setInterval(() => router.refresh(), 12_000);
    return () => window.clearInterval(timer);
  }, [queued, complete, router]);

  useEffect(() => {
    if (capture === "idle" && !local?.pending.length) return;
    const warn = (event: BeforeUnloadEvent) => { event.preventDefault(); event.returnValue = ""; };
    const warnLink = (event: MouseEvent) => {
      const link = event.target instanceof Element ? event.target.closest("a[href]") : null;
      if (!(link instanceof HTMLAnchorElement) || link.target === "_blank" || event.metaKey || event.ctrlKey ||
          link.pathname === window.location.pathname) return;
      if (!window.confirm("Al salir se detendrá el micrófono. ¿Salir de la sala?")) {
        event.preventDefault();
        event.stopPropagation();
      }
    };
    window.addEventListener("beforeunload", warn);
    document.addEventListener("click", warnLink, true);
    return () => {
      window.removeEventListener("beforeunload", warn);
      document.removeEventListener("click", warnLink, true);
    };
  }, [capture, local?.pending.length]);

  function recordSegment(captureId: string, mimeType: string) {
    const input = stream.current;
    if (!input || mode.current !== "recording" || position.current >= maxMeetingAudioSegments) {
      if (input && mounted.current) setError("Se alcanzó el límite de segmentos. El audio guardado está disponible para procesar.");
      stop();
      return;
    }

    const current = new MediaRecorder(input, { mimeType, audioBitsPerSecond: 64_000 });
    recorder.current = current;
    const chunks: Blob[] = [];
    let size = 0;
    const segmentStartedAt = performance.now();
    current.ondataavailable = ({ data }) => {
      if (!data.size) return;
      size += data.size;
      if (size <= maxMeetingAudioBytes) {
        chunks.push(data);
        if (mode.current === "recording" && current.state === "recording" &&
            performance.now() - segmentStartedAt >= meetingAudioSegmentMs) current.stop();
      }
      else {
        if (mounted.current) setError("Un segmento superó el tamaño permitido. Se detuvo la captura.");
        stop();
      }
    };
    current.onerror = () => {
      if (mounted.current) setError("El micrófono se interrumpió. Se conservarán los segmentos disponibles.");
      stop();
    };
    current.onstop = () => {
      window.clearTimeout(timer.current);
      recorder.current = null;
      const format = meetingAudioFormat(current.mimeType || mimeType);
      if (!cacheFailed.current && format && chunks.length && size <= maxMeetingAudioBytes) {
        const audio = new Blob(chunks, { type: format.mime });
        const index = position.current++;
        writes.current = writes.current.then(async () => {
          let saved: LocalMeetingAudio | undefined;
          await updateMeetingAudio(cacheKey, (stored) => {
            if (!stored || stored.captureId !== captureId || stored.next !== index) return stored;
            saved = { captureId, next: index + 1, pending: [...stored.pending, { position: index, audio }] };
            return saved;
          });
          if (!saved) throw new Error("No se pudo persistir el segmento");
          if (mounted.current) setLocal(saved);
        }).catch(() => {
          cacheFailed.current = true;
          if (mounted.current) setError("El dispositivo no pudo conservar un segmento. Se detuvo la captura.");
          stop();
        });
      }
      if (mounted.current && mode.current === "recording") {
        try { recordSegment(captureId, mimeType); }
        catch { setError("No se pudo continuar la captura. Se conservarán los segmentos sincronizados."); stop(); }
      } else if (mode.current === "idle") {
        void writes.current.then(() => {
          closeStream();
          if (mounted.current) setCapture("idle");
        });
      }
    };
    current.start(1000);
    timer.current = window.setTimeout(() => {
      if (current.state === "recording") current.stop();
    }, meetingAudioSegmentMs);
  }

  async function start() {
    if (!consent || !recordingAllowed.current || capturingRequest.current || stream.current || !ready) return;
    setError("");
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === "undefined" || !navigator.locks) {
      setError("Abre la sala en un navegador actualizado con acceso al micrófono y almacenamiento local.");
      return;
    }
    const mimeType = captureTypes.find((type) => MediaRecorder.isTypeSupported(type));
    if (!mimeType) { setError("El navegador no ofrece un formato de audio compatible."); return; }
    capturingRequest.current = true;
    setCapture("permission");
    try {
      const locked = await new Promise<boolean>((resolve, reject) => {
        void navigator.locks.request("ork-meeting-audio:" + cacheKey, { ifAvailable: true }, (lock) => {
          if (!lock) { resolve(false); return; }
          return new Promise<void>((release) => { releaseLock.current = release; resolve(true); });
        }).catch(reject);
      });
      if (!locked) throw new Error("Esta reunión ya se está grabando en otra pestaña.");
      const existing = await readMeetingAudio(cacheKey);
      const captureId = existing?.captureId ?? crypto.randomUUID();
      await updateMeetingAudio(cacheKey, (stored) => stored ?? { captureId, next: 0, pending: [] });
      const failure = await confirmMeetingConsent(id, captureId, consent);
      if (failure) throw new Error(failure);
      if (!mounted.current || !recordingAllowed.current) { stop(); return; }
      const input = await navigator.mediaDevices.getUserMedia({ audio: { channelCount: 1 }, video: false });
      if (!mounted.current || !recordingAllowed.current) {
        input.getTracks().forEach((track) => track.stop());
        stop();
        return;
      }
      stream.current = input;
      input.getAudioTracks().forEach((track) => track.addEventListener("ended", () => {
        if (mounted.current) setError("El micrófono se desconectó. Puedes volver a iniciar la captura.");
        stop();
      }));
      position.current = existing?.next ?? 0;
      cacheFailed.current = false;
      mode.current = "recording";
      setCapture("recording");
      recordSegment(captureId, mimeType);
    } catch (cause) {
      closeStream();
      if (!mounted.current) return;
      setCapture("idle");
      setError(cause instanceof DOMException && cause.name === "NotAllowedError"
        ? "El navegador no dio acceso al micrófono. Revisa los permisos del sitio."
        : cause instanceof Error ? cause.message : "No se pudo iniciar la captura.");
    } finally {
      capturingRequest.current = false;
    }
  }

  return (
    <Card className="gap-3 p-4">
      <h2 className="font-medium">Grabación de audio</h2>
      {active && canCapture && capture === "idle" && !capturingRequest.current && (
        <>
          <p className="text-sm text-muted-foreground">Captura el micrófono de este dispositivo. El audio se guarda por segmentos privados mientras grabas.</p>
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" checked={consent} onChange={(event) => setConsent(event.target.checked)} />
            Confirmo que todos los participantes autorizan la grabación y su procesamiento con OpenAI.
          </label>
          <Button className="self-start" disabled={!consent || !ready} onClick={start}>{local?.next ? "Continuar grabación" : "Iniciar grabación"}</Button>
        </>
      )}
      {capture !== "idle" && <p role="status" className={capture === "recording" ? "font-medium text-destructive" : "text-sm"}>
        {capture === "recording" ? "● Grabando" : capture === "paused" ? "Grabación en pausa" : capture === "permission" ? "Conectando con el micrófono…" : "Guardando el último segmento…"}
      </p>}
      {capture === "recording" && <div className="flex flex-wrap gap-2">
        <Button variant="outline" onClick={() => {
          const current = recorder.current;
          if (current?.state !== "recording") return;
          window.clearTimeout(timer.current);
          current.pause();
          stream.current?.getAudioTracks().forEach((track) => { track.enabled = false; });
          mode.current = "paused";
          setCapture("paused");
        }}>Pausar</Button>
        <Button variant="outline" onClick={stop}>Detener grabación</Button>
      </div>}
      {capture === "paused" && <div className="flex flex-wrap gap-2">
        <Button variant="outline" onClick={() => {
          const current = recorder.current;
          if (current?.state !== "paused") return;
          stream.current?.getAudioTracks().forEach((track) => { track.enabled = true; });
          current.resume();
          mode.current = "recording";
          window.clearTimeout(timer.current);
          timer.current = window.setTimeout(() => current.stop(), meetingAudioSegmentMs);
          setCapture("recording");
        }}>Reanudar</Button>
        <Button variant="outline" onClick={stop}>Detener grabación</Button>
      </div>}
      {!queued && local && <p className="text-sm text-muted-foreground">
        {local.next - local.pending.length} segmentos sincronizados · {local.pending.length} pendientes
      </p>}
      {queued && !complete && <p role="status" className="text-sm">{queueError ?? `Procesamiento en cola. ${transcribed} de ${segments} segmentos transcritos. Puedes salir de la sala.`}</p>}
      {!active && !complete && capture === "idle" && (queued ? Boolean(queueError) : Boolean(local?.next && !local.pending.length)) && (
        <Button className="self-start" disabled={submitting} onClick={() => {
          setError("");
          submit(async () => {
            try { setError((await queueMeetingRecording(id, local?.next)) ?? ""); }
            catch { setError("No se pudo iniciar el procesamiento. Puedes reintentarlo."); }
            router.refresh();
          });
        }}>{submitting ? "Encolando…" : queued ? "Reintentar procesamiento" : "Generar transcripción, acta e informe"}</Button>
      )}
      {!active && !queued && !local?.next && capture === "idle" && <p className="text-sm text-muted-foreground">No hay segmentos disponibles en este navegador.</p>}
      {syncError && <p className="text-sm text-muted-foreground">{syncError}</p>}
      {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
    </Card>
  );
}
