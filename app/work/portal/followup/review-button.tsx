"use client";

import { useState, useTransition } from "react";
import { Button } from "@/components/work/ui/button";
import type { FollowupSide } from "@/lib/work/implementation-followup";
import { reviewCommitment } from "./actions";

export function ReviewCommitmentButton({ publicationId, side, hash, completed }: {
  publicationId: string; side: FollowupSide; hash: string; completed: boolean;
}) {
  const [pending, startTransition] = useTransition();
  const [message, setMessage] = useState<string | null>(null);
  return <div className="space-y-1">
    <Button type="button" size="sm" variant="outline" disabled={pending} onClick={() => {
      setMessage(null);
      startTransition(async () => {
        try { setMessage(await reviewCommitment(publicationId, side, hash, !completed)); }
        catch { setMessage("No se pudo confirmar el cambio. Intenta de nuevo."); }
      });
    }}>{pending ? "Guardando…" : completed ? "Reabrir" : "Marcar cumplido"}</Button>
    {message && <p role="alert" className="text-sm text-destructive">{message}</p>}
  </div>;
}
