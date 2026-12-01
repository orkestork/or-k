"use client";

import { useId, useState, useTransition } from "react";
import { Trash2 } from "lucide-react";
import { Button } from "@/components/work/ui/button";
import { Input } from "@/components/work/ui/input";
import { Label } from "@/components/work/ui/label";
import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/work/ui/alert-dialog";

export function ConfirmNamedDeletion({ name, label, fieldLabel, detail, onDelete }: {
  name: string;
  label: string;
  fieldLabel: string;
  detail?: string;
  onDelete: (confirmation: string) => Promise<{ error?: string | null }>;
}) {
  const inputId = useId();
  const [open, setOpen] = useState(false);
  const [confirmation, setConfirmation] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();

  return (
    <AlertDialog open={open} onOpenChange={(next) => {
      if (pending) return;
      setOpen(next);
      setConfirmation("");
      setError(null);
    }}>
      <AlertDialogTrigger asChild>
        <Button type="button" variant="outline" size="sm" className="text-destructive">
          <Trash2 className="size-4" /> {label}
        </Button>
      </AlertDialogTrigger>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>¿Eliminar a {name}?</AlertDialogTitle>
          <AlertDialogDescription>
            Escribe «{name}» para confirmar el borrado permanente. {detail ? ` ${detail}` : null}
          </AlertDialogDescription>
        </AlertDialogHeader>
        <form
          className="grid gap-4"
          onSubmit={(event) => {
            event.preventDefault();
            setError(null);
            start(async () => {
              const result = await onDelete(confirmation.trim());
              if (result.error) {
                setError(result.error);
              } else {
                setOpen(false);
                setConfirmation("");
              }
            });
          }}
        >
          <div className="grid gap-2">
            <Label htmlFor={inputId}>{fieldLabel}</Label>
            <Input
              id={inputId}
              type="text"
              autoComplete="off"
              value={confirmation}
              onChange={(event) => setConfirmation(event.target.value)}
              disabled={pending}
              required
            />
            {error ? <p role="alert" className="text-sm text-destructive">{error}</p> : null}
          </div>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={pending}>Cancelar</AlertDialogCancel>
            <Button type="submit" variant="destructive" disabled={pending || confirmation.trim() !== name.trim()}>
              {pending ? "Eliminando…" : label}
            </Button>
          </AlertDialogFooter>
        </form>
      </AlertDialogContent>
    </AlertDialog>
  );
}
