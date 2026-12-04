"use client";

import { useActionState } from "react";
import { Video } from "lucide-react";
import { Button } from "@/components/work/ui/button";
import { Input } from "@/components/work/ui/input";
import { createQuickVideoCall } from "../actions";

export function QuickCallForm({ projects }: { projects: { id: string; label: string }[] }) {
  const [error, action, pending] = useActionState(createQuickVideoCall, null);

  return (
    <form action={action} className="grid grid-cols-1 gap-4">
      <label className="grid grid-cols-1 gap-1.5 text-sm font-medium">
        Cuenta y proyecto
        <select name="project" defaultValue="" required className="min-h-9 w-full min-w-0 rounded-md border border-input bg-background px-3 py-2 text-sm">
          <option value="" disabled>Selecciona un proyecto</option>
          {projects.map(({ id, label }) => <option key={id} value={id}>{label}</option>)}
        </select>
      </label>
      <label className="grid grid-cols-1 gap-1.5 text-sm font-medium">
        Título (opcional)
        <Input name="title" maxLength={200} placeholder="Videollamada rápida" />
      </label>
      <p className="text-sm text-muted-foreground">Las cuentas activas del cliente podrán entrar desde su portal.</p>
      {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
      <Button type="submit" disabled={pending} className="justify-self-start">
        <Video aria-hidden="true" /> {pending ? "Abriendo sala…" : "Iniciar videollamada"}
      </Button>
    </form>
  );
}
