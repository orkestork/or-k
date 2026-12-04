"use client";

import { useEffect, useRef, useState, useTransition, type FormEvent } from "react";
import { Button } from "@/components/work/ui/button";
import { Input } from "@/components/work/ui/input";
import { Textarea } from "@/components/work/ui/textarea";
import { implementationDuration, type ImplementationTiming } from "@/lib/work/implementation";
import { changeImplementationTimer, requestImplementationTime, reviewImplementationTime } from "./actions";
import { DeliveryForm } from "./forms";

function clockDuration(milliseconds: number) {
  const seconds = Math.max(0, Math.floor(milliseconds / 1000));
  return [Math.floor(seconds / 3600), Math.floor(seconds / 60) % 60, seconds % 60]
    .map((part) => String(part).padStart(2, "0")).join(":");
}

const timeFormat = new Intl.DateTimeFormat("es-CO", {
  dateStyle: "short", timeStyle: "medium", timeZone: "America/Bogota",
});

export function TaskTimer({ timing, assignedMinutes, mayWork, mayReview, legacyMinutes, submittedAt }: {
  timing: ImplementationTiming;
  assignedMinutes: number;
  mayWork: boolean;
  mayReview: boolean;
  legacyMinutes: number | null;
  submittedAt: string | null;
}) {
  const latest = timing.sessions.at(-1);
  const running = latest && !latest.ended_at ? latest : null;
  const [now, setNow] = useState<number | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const requestId = useRef<string | null>(null);
  const pendingRequest = timing.requests.find((item) => item.approved === null);

  useEffect(() => {
    if (!running) return;
    const tick = () => setNow(Date.now());
    tick();
    const timer = window.setInterval(tick, 1000);
    document.addEventListener("visibilitychange", tick);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", tick);
    };
  }, [running]);

  const elapsed = timing.sessions.reduce((total, item) => {
    const start = Date.parse(item.started_at);
    const end = item.ended_at ? Date.parse(item.ended_at) : now ?? start;
    return total + Math.max(0, end - start);
  }, 0);
  const paused = timing.sessions.reduce((total, item, index) => {
    const previous = timing.sessions[index - 1]?.ended_at;
    return total + (previous ? Math.max(0, Date.parse(item.started_at) - Date.parse(previous)) : 0);
  }, latest?.ended_at && submittedAt ? Math.max(0, Date.parse(submittedAt) - Date.parse(latest.ended_at)) : 0);

  function run(operation: () => Promise<string | null>) {
    setMessage(null);
    startTransition(async () => {
      try {
        setMessage(await operation());
      } catch {
        setMessage("No se pudo confirmar el cambio. Actualiza la tarea e inténtalo de nuevo.");
      }
    });
  }

  function askForTime(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const data = new FormData(form);
    const id = requestId.current ??= crypto.randomUUID();
    run(async () => {
      const error = await requestImplementationTime(timing.id, id, data);
      if (!error) {
        requestId.current = null;
        form.reset();
      }
      return error;
    });
  }

  return <section aria-label="Temporizador y tiempo adicional" className="space-y-3 rounded-md border border-border p-3">
    <div className="flex flex-wrap items-center justify-between gap-3">
      <div>
        <p className="text-sm font-medium">Tiempo real · registro interno</p>
        <p className="font-mono text-xl tabular-nums">
          {latest ? clockDuration(elapsed) : legacyMinutes !== null ? implementationDuration(legacyMinutes) : "00:00:00"}
        </p>
        {paused > 0 && <p className="text-xs text-muted-foreground">{clockDuration(paused)} en pausa</p>}
        {running && elapsed >= assignedMinutes * 60_000 && <p className="text-xs text-tone-warn">Se alcanzó el presupuesto asignado. El tiempo real sigue contando.</p>}
      </div>
      {mayWork && <Button size="sm" variant="outline" disabled={pending} onClick={() =>
        run(() => changeImplementationTimer(timing.id, running ? "pause" : "start", latest?.id ?? null))}>
        {running ? "Pausar temporizador" : latest ? "Reanudar temporizador" : "Iniciar temporizador"}
      </Button>}
    </div>
    {latest && <details className="text-sm">
      <summary className="cursor-pointer text-primary">Ver tramos de trabajo</summary>
      <ul className="mt-2 space-y-1 text-muted-foreground">
        {timing.sessions.map((item) => <li key={item.id}>
          {timeFormat.format(new Date(item.started_at))} → {item.ended_at ? timeFormat.format(new Date(item.ended_at)) : "En curso"}
        </li>)}
      </ul>
    </details>}
    {timing.requests.map((item) => <div key={item.id} className="space-y-2 border-t border-border pt-2 text-sm">
      <p><strong>{implementationDuration(item.minutes)} adicionales</strong> · {item.approved === null ? "Pendientes" : item.approved ? "Aprobadas" : "Rechazadas"}</p>
      <p className="whitespace-pre-wrap break-words text-muted-foreground">{item.reason}</p>
      {item.approved === null && mayReview && <div className="flex flex-wrap gap-2">
        <Button size="sm" disabled={pending} onClick={() => run(() => reviewImplementationTime(timing.id, item.id, true))}>Aprobar ampliación</Button>
        <Button size="sm" variant="outline" disabled={pending} onClick={() => run(() => reviewImplementationTime(timing.id, item.id, false))}>Rechazar ampliación</Button>
      </div>}
    </div>)}
    {mayWork && !pendingRequest && assignedMinutes < 44_640 && <details className="text-sm">
      <summary className="cursor-pointer text-primary">Solicitar más tiempo</summary>
      <form onSubmit={askForTime} className="mt-2 space-y-2">
        <div className="flex flex-wrap gap-2">
          <label className="w-24">Horas<Input name="hours" type="number" min={0} max={744} defaultValue={0} required /></label>
          <label className="w-24">Minutos<Input name="minutes" type="number" min={0} max={59} defaultValue={0} required /></label>
        </div>
        <label className="block">Motivo<Textarea name="reason" maxLength={1000} required /></label>
        <Button size="sm" variant="outline" disabled={pending}>Solicitar ampliación</Button>
      </form>
    </details>}
    {message && <p role="alert" className="text-sm text-destructive">{message}</p>}
    {mayWork && latest && <DeliveryForm id={timing.id} disabled={pending} />}
  </section>;
}
