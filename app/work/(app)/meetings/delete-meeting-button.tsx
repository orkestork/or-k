"use client";

import { useTransition } from "react";
import { toast } from "sonner";
import { Button } from "@/components/work/ui/button";
import { deleteMeeting } from "./actions";

export function DeleteMeetingButton({ id, title }: { id: string; title: string }) {
  const [pending, startTransition] = useTransition();

  function handleDelete() {
    if (!window.confirm(`¿Eliminar “${title}” y sus registros asociados? Esta acción es permanente.`)) return;

    startTransition(async () => {
      try {
        const result = await deleteMeeting(id);
        if (result.error) toast.error(result.error);
        else if (result.warning) toast.warning(result.warning);
        else toast.success("Reunión eliminada.");
      } catch {
        toast.error("No se pudo confirmar la eliminación. Actualiza la lista para comprobarlo.");
      }
    });
  }

  return (
    <Button type="button" variant="outline" size="sm" className="mx-4 my-2 text-destructive"
      aria-label={`Eliminar reunión ${title}`} disabled={pending} onClick={handleDelete}>
      {pending ? "Eliminando…" : "Eliminar"}
    </Button>
  );
}
