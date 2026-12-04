"use client";

import type { WorkflowState } from "@/types/work/domain";
import { useState, useTransition } from "react";
import { decideApprovalAction } from "@/lib/work/actions";
import { Button } from "@/components/work/ui/button";
import { Textarea } from "@/components/work/ui/textarea";

export function ReviewDecision({ id, versionId, stage }: { id: string; versionId: string | null; stage: WorkflowState }) {
  const [note, setNote] = useState("");
  const [error, setError] = useState("");
  const [pending, start] = useTransition();
  function decide(decision: "approved" | "changes_requested") {
    setError("");
    start(async () => {
      try {
        await decideApprovalAction(id, decision, note, versionId, stage);
      } catch (error) {
        setError(error instanceof Error ? error.message : "No se pudo guardar la decisión.");
      }
    });
  }
  return <div className="space-y-2">
    <label className="grid gap-1.5 text-sm">
      Comentario de revisión
      <Textarea rows={2} maxLength={2000} value={note} onChange={(event) => setNote(event.target.value)} />
    </label>
    {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
    <div className="flex flex-wrap gap-2">
      <Button size="sm" disabled={pending} onClick={() => decide("approved")}>Aprobar</Button>
      <Button size="sm" variant="outline" disabled={pending || !note.trim()} onClick={() => decide("changes_requested")}>Pedir ajustes</Button>
    </div>
  </div>;
}
