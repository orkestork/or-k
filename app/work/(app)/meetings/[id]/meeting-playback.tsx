"use client";

import { useState, useTransition } from "react";
import { Button } from "@/components/work/ui/button";
import { meetingAudioPlayback } from "./recording-actions";

export function MeetingPlayback({ id, segments }: { id: string; segments: number }) {
  const [position, setPosition] = useState(1);
  const [loaded, setLoaded] = useState<{ position: number; url: string } | null>(null);
  const [error, setError] = useState(false);
  const [pending, start] = useTransition();

  function load(part = position) {
    setError(false);
    start(async () => {
      try {
        const url = await meetingAudioPlayback(id, part - 1);
        if (!url) throw new Error();
        setLoaded({ position: part, url });
      } catch {
        setError(true);
      }
    });
  }

  return (
    <section className="space-y-3 rounded-lg border border-border p-4">
      <h2 className="font-medium">Reproducir la grabación</h2>
      <div className="flex flex-wrap items-center gap-2">
        <label className="flex items-center gap-2 text-sm">
          Segmento
          <select className="rounded border border-border bg-background p-2" value={position} disabled={pending}
            onChange={(event) => setPosition(Number(event.target.value))}>
            {Array.from({ length: segments }, (_, i) => <option key={i} value={i + 1}>{i + 1} de {segments}</option>)}
          </select>
        </label>
        <Button disabled={pending} variant="outline" onClick={() => load()}>{pending ? "Cargando…" : "Cargar audio"}</Button>
      </div>
      {loaded && <audio key={loaded.url} className="w-full" controls src={loaded.url}
        aria-label={`Audio del segmento ${loaded.position}`}
        onEnded={() => {
          if (loaded.position >= segments) return;
          setPosition(loaded.position + 1);
          load(loaded.position + 1);
        }} />}
      {error && <p role="alert" className="text-sm text-destructive">No se pudo obtener el segmento.</p>}
    </section>
  );
}
