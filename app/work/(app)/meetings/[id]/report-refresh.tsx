"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/work/ui/button";
import { updateLegacyMeetingReport } from "./recording-actions";

export function ReportRefresh({ id }: { id: string }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  return <div className="space-y-2">
    <Button variant="outline" disabled={pending} onClick={() => start(async () => {
      setError(null);
      try {
        const message = await updateLegacyMeetingReport(id);
        setError(message);
        if (!message) router.refresh();
      } catch {
        setError("No se pudo actualizar el informe. Puedes reintentarlo.");
      }
    })}>{pending ? "Actualizando informe…" : "Actualizar responsables desde la transcripción"}</Button>
    {error && <p role="alert" className="text-sm">{error}</p>}
  </div>;
}
