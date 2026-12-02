"use client";

import { useEffect, useState } from "react";
import { Button } from "@/components/work/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/work/ui/dialog";

function duration(seconds: number) {
  const hours = Math.floor(seconds / 3600);
  const minutes = Math.floor(seconds / 60) % 60;
  return [hours, minutes, seconds % 60].map((part) => String(part).padStart(2, "0")).join(":");
}

export function MeetingClock({ startedAt, endedAt, minutes, action }: {
  startedAt: string;
  endedAt: string | null;
  minutes: number;
  action?: (form: FormData) => Promise<void>;
}) {
  const start = Date.parse(startedAt);
  const [now, setNow] = useState<number | null>(null);
  const [dismissedMinutes, setDismissedMinutes] = useState<number | null>(null);
  const [confirmEnd, setConfirmEnd] = useState(false);
  useEffect(() => {
    if (endedAt) return;
    const update = () => setNow(Date.now());
    update();
    const interval = window.setInterval(update, 500);
    document.addEventListener("visibilitychange", update);
    return () => {
      window.clearInterval(interval);
      document.removeEventListener("visibilitychange", update);
    };
  }, [endedAt]);

  const elapsed = Math.max(0, Math.floor(((endedAt ? Date.parse(endedAt) : now ?? start) - start) / 1000));
  const remaining = Math.max(0, minutes * 60 - elapsed);
  const warning = [60, 300, 900, 1800].find((threshold) => threshold < minutes * 60 && remaining <= threshold);
  const expired = !endedAt && now !== null && remaining === 0;
  return (
    <div className="min-w-0 space-y-1 rounded-lg border border-[#BDA5FF]/30 bg-[#BDA5FF]/8 px-4 py-3 text-[#F3EFF8]">
      <p className="text-xs font-medium uppercase tracking-[.14em] text-[#BDA5FF]">{endedAt ? "Duración real" : "Tiempo restante"}</p>
      <p className="font-mono text-2xl font-semibold leading-none tabular-nums sm:text-3xl">{duration(endedAt ? elapsed : remaining)}</p>
      {!endedAt && <p className="pt-1 text-xs text-[#BDA5FF]">Transcurrido <span className="tabular-nums">{duration(elapsed)}</span></p>}
      {!endedAt && <p role="status" className="max-w-56 text-xs">{remaining === 0 ? "Se cumplió el tiempo programado. Puedes extender o finalizar la reunión." : warning ? `Quedan ${warning / 60} minutos o menos.` : ""}</p>}
      {action && (
        <Dialog open={expired && dismissedMinutes !== minutes} onOpenChange={(open) => {
          if (!open) {
            setConfirmEnd(false);
            setDismissedMinutes(minutes);
          }
        }}>
          <DialogContent>
            <DialogTitle>Se cumplió el tiempo</DialogTitle>
            <DialogDescription>Extiende la reunión o confirma su finalización.</DialogDescription>
            <form action={action} className="flex flex-wrap gap-2">
              <input type="hidden" name="command" value="extend" />
              {[5, 15, 30, 60].map((extra) => (
                <Button key={extra} type="submit" name="minutes" value={extra} variant="outline">+{extra} min</Button>
              ))}
            </form>
            <form action={action} className="flex flex-wrap items-end gap-2">
              <label className="text-sm">Minutos adicionales<input className="ml-2 w-24 rounded border border-border bg-background p-2" name="minutes" type="number" min={1} max={1440} required /></label>
              <Button type="submit" name="command" value="extend">Extender</Button>
            </form>
            {confirmEnd ? (
              <form action={action}>
                <Button type="submit" name="command" value="end" variant="destructive">Confirmar finalización</Button>
              </form>
            ) : <Button type="button" variant="ghost" onClick={() => setConfirmEnd(true)}>Finalizar reunión</Button>}
          </DialogContent>
        </Dialog>
      )}
    </div>
  );
}
