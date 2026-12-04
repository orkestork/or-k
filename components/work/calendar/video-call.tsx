"use client";

import { useState, useTransition } from "react";
import { LiveKitRoom, VideoConference } from "@livekit/components-react";
import "@livekit/components-styles";
import { Video } from "lucide-react";
import { Button } from "@/components/work/ui/button";

export function VideoCall({ meetingId }: { meetingId: string }) {
  const [session, setSession] = useState<{ url: string; token: string } | null>(null);
  const [error, setError] = useState("");
  const [pending, startTransition] = useTransition();
  if (session) return <div className="h-[min(72dvh,46rem)] min-h-80 overflow-hidden rounded-lg">
    <LiveKitRoom data-lk-theme="default" serverUrl={session.url} token={session.token} connect audio={false} video={false}
      onDisconnected={() => setSession(null)}
      onError={() => {
        setError("No se pudo conectar la llamada. Intenta entrar de nuevo.");
        setSession(null);
      }}>
      <VideoConference />
    </LiveKitRoom>
  </div>;

  return <div className="space-y-2">
    <Button disabled={pending} onClick={() => {
      setError("");
      startTransition(async () => {
        try {
          const response = await fetch(`/api/work/meetings/${meetingId}/video`, { method: "POST" });
          const result = await response.json();
          if (!response.ok) setError(result.error);
          else setSession(result);
        } catch {
          setError("No se pudo abrir la llamada. Intenta de nuevo.");
        }
      });
    }}><Video aria-hidden /> {pending ? "Conectando…" : "Entrar a la videollamada"}</Button>
    {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
  </div>;
}
