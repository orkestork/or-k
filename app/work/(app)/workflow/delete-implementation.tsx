"use client";

import { useTransition } from "react";
import { Trash2 } from "lucide-react";
import { toast } from "sonner";
import { deleteImplementation } from "../meetings/implementation/actions";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/work/ui/alert-dialog";
import { Button } from "@/components/work/ui/button";

/** Lets an administrator delete an implementation assignment from the workflow board. */
export function DeleteImplementationButton({ id, title, approved }: { id: string; title: string; approved: boolean }) {
  const [pending, start] = useTransition();
  return (
    <AlertDialog>
      <AlertDialogTrigger asChild>
        <Button
          type="button"
          size="icon"
          variant="ghost"
          className="absolute top-1.5 right-1.5 size-7 text-muted-foreground hover:text-destructive"
          disabled={pending}
          aria-label={`Eliminar ${title}`}
          title="Eliminar asignación"
        >
          <Trash2 className="size-3.5" />
        </Button>
      </AlertDialogTrigger>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>¿Eliminar “{title}”?</AlertDialogTitle>
          <AlertDialogDescription>
            Se borran la asignación, su tiempo registrado y sus archivos adjuntos. No se puede deshacer.
            {approved ? " Como ya estaba aprobada, sus horas dejan de descontarse del plan del cliente." : ""}
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>Cancelar</AlertDialogCancel>
          <AlertDialogAction
            className="bg-destructive text-white hover:bg-destructive/90"
            onClick={() =>
              start(async () => {
                const error = await deleteImplementation(id);
                if (error) toast.error(error);
                else toast.success("Asignación eliminada");
              })
            }
          >
            Eliminar
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
