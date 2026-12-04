"use client";

import { startTransition, useActionState } from "react";
import { Button } from "@/components/work/ui/button";
import { Input } from "@/components/work/ui/input";
import { Textarea } from "@/components/work/ui/textarea";
import { saveImplementationPublication } from "./publication-actions";

export type ExistingPublication = {
  title: string;
  summary: string;
  responsibilities: string[];
  team_responsibilities: string[];
  joint_responsibilities: string[];
  reference_urls: string[];
};

export function PublicationForm({ id, kind, defaultTitle, client, suggestedResponsibilities = [], suggestedTeam = [], suggestedJoint = [], existing }: {
  id: string;
  kind: "meeting" | "assignment";
  defaultTitle: string;
  client: string;
  suggestedResponsibilities?: string[];
  suggestedTeam?: string[];
  suggestedJoint?: string[];
  existing?: ExistingPublication;
}) {
  const [state, action, pending] = useActionState(saveImplementationPublication.bind(null, kind, id), null);

  return <details className="rounded-lg border border-border bg-card p-4">
    <summary className="cursor-pointer text-sm font-semibold">
      {existing ? "Editar publicación en el portal" : "Compartir resultado en el portal de " + client}
    </summary>
    <form className="mt-3 grid gap-3" onSubmit={(event) => {
      event.preventDefault();
      const data = new FormData(event.currentTarget, (event.nativeEvent as SubmitEvent).submitter);
      startTransition(() => action(data));
    }}>
      <label className="text-sm">Título visible para el cliente
        <Input name="title" maxLength={160} defaultValue={existing?.title ?? defaultTitle.slice(0, 160)} required />
      </label>
      <label className="text-sm">Resultado o resumen para el cliente
        <Textarea name="summary" maxLength={8000} defaultValue={existing?.summary} required />
      </label>
      <label className="text-sm">Responsabilidades del cliente
        <Textarea name="responsibilities" maxLength={10000} placeholder="Responsable | Acuerdo y fecha. Uno por línea."
          defaultValue={(existing?.responsibilities ?? suggestedResponsibilities).join("\n")} />
      </label>
      <label className="text-sm">Compromisos de O R-K
        <Textarea name="teamResponsibilities" maxLength={10000} placeholder="Responsable | Acuerdo y fecha. Uno por línea."
          defaultValue={(existing?.team_responsibilities ?? suggestedTeam).join("\n")} />
      </label>
      <label className="text-sm">Compromisos de ambas partes
        <Textarea name="jointResponsibilities" maxLength={10000} placeholder="Responsables | Acuerdo y fecha. Uno por línea."
          defaultValue={(existing?.joint_responsibilities ?? suggestedJoint).join("\n")} />
      </label>
      <label className="text-sm">Enlaces a entregables, actas o documentos
        <Textarea name="references" maxLength={24000} placeholder="Un enlace con acceso para el cliente por línea"
          defaultValue={existing?.reference_urls.join("\n")} />
      </label>
      {state && <p role={state.error ? "alert" : "status"} className={state.error ? "text-sm text-destructive" : "text-sm text-muted-foreground"}>{state.message}</p>}
      <div className="flex flex-wrap gap-2">
        <Button size="sm" disabled={pending}>{existing ? "Guardar publicación" : "Publicar para el cliente"}</Button>
        {existing && <Button type="submit" name="unpublish" value="1" formNoValidate size="sm" variant="outline" disabled={pending}>Retirar del portal</Button>}
      </div>
    </form>
  </details>;
}
