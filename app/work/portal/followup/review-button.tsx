"use client";

import { useState, useTransition } from "react";
import { ArrowUpRight, Check, Play } from "lucide-react";
import { Button } from "@/components/work/ui/button";
import { Textarea } from "@/components/work/ui/textarea";
import type { FollowupItem, FollowupStatus } from "@/lib/work/implementation-followup";
import { reviewCommitment } from "./actions";

export function ReviewCommitmentButton({ item, administrator }: { item: FollowupItem; administrator: boolean }) {
  const [pending, startTransition] = useTransition();
  const [message, setMessage] = useState<string | null>(null);
  const [returning, setReturning] = useState(false);
  const [confirming, setConfirming] = useState(false);

  function change(to: FollowupStatus, note = "") {
    setMessage(null);
    startTransition(async () => {
      try {
        const error = await reviewCommitment(item.publication_id, item.side, item.item_hash, item.status, to, note);
        setMessage(error);
        if (!error) setReturning(false);
      } catch { setMessage("No se pudo confirmar el cambio. Intenta de nuevo."); }
    });
  }

  if (!administrator && (item.status === "in_review" || item.status === "approved")) return null;
  // The client starts and hands in its own tasks; O R-K only reviews them.
  if (administrator && item.side === "client" && (item.status === "pending" || item.status === "in_progress")) {
    return <p className="text-xs text-muted-foreground">Esperando a que el cliente la entregue. Cuando lo haga, podrás aprobarla o devolverla.</p>;
  }

  return <div className="space-y-2">
    <div className="flex flex-wrap items-center gap-2">
      {item.status === "pending" && <Button type="button" variant="outline" size="sm" disabled={pending} onClick={() => change("in_progress")}>
        <Play aria-hidden /> {administrator ? "Iniciar" : "Marcar en curso"}
      </Button>}
      {(item.status === "pending" || item.status === "in_progress") && <Button type="button" size="sm" disabled={pending}
        onClick={() => administrator ? change("in_review") : setConfirming(true)} className={administrator ? undefined : "order-first"}>
        {administrator ? "Enviar a revisión" : "Entregar"} <ArrowUpRight aria-hidden />
      </Button>}
      {item.status === "in_review" && <>
        <Button type="button" size="sm" disabled={pending} onClick={() => change("approved")}><Check aria-hidden /> Aprobar</Button>
        <Button type="button" size="sm" variant="outline" disabled={pending} onClick={() => setReturning(!returning)} aria-expanded={returning}>Devolver</Button>
      </>}
      {item.status === "approved" && <Button type="button" variant="outline" size="sm" disabled={pending} onClick={() => change("in_progress")}>Reabrir</Button>}
    </div>
    {confirming && <div role="group" aria-label="Confirmar entrega" className="space-y-2 border-l-2 border-primary bg-muted p-3 text-xs">
      <p><strong className="block">¿Ya subiste todo?</strong>
        Al entregar, la tarea pasa a revisión de O R-K y ya no podrás subir más documentos, salvo que te la devuelvan.</p>
      <div className="flex flex-wrap gap-2">
        <Button type="button" size="sm" disabled={pending} onClick={() => { setConfirming(false); change("in_review"); }}>Sí, entregar</Button>
        <Button type="button" size="sm" variant="outline" disabled={pending} onClick={() => setConfirming(false)}>Todavía no</Button>
      </div>
    </div>}
    {returning && <form className="space-y-2" onSubmit={(event) => {
      event.preventDefault();
      change("in_progress", String(new FormData(event.currentTarget).get("feedback") ?? "").trim());
    }}>
      <label className="block text-xs font-medium">Observación <Textarea name="feedback" required maxLength={1000} rows={2} /></label>
      <Button size="sm" type="submit" disabled={pending}>Confirmar devolución</Button>
    </form>}
    {pending && <p role="status" className="text-xs text-muted-foreground">Guardando…</p>}
    {message && <p role="alert" className="text-xs text-destructive">{message}</p>}
  </div>;
}
