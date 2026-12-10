import Link from "next/link";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/work/ui/card";
import { DeleteImplementationButton } from "./delete-implementation";
import { implementationDate, implementationDuration, implementationPath, implementationTaskHref, type ImplementationTask } from "@/lib/work/implementation";

const columns = [
  { label: "Asignado", matches: (task: ImplementationTask) => !task.submitted_at },
  { label: "Por aprobar", matches: (task: ImplementationTask) => Boolean(task.submitted_at && !task.approved_at) },
  { label: "Aprobado", matches: (task: ImplementationTask) => Boolean(task.approved_at) },
];

export function WorkflowImplementationBoard({ tasks, unavailable, canDelete = false }: { tasks: ImplementationTask[]; unavailable: boolean; canDelete?: boolean }) {
  return <section className="mb-6 space-y-3">
    <div className="flex flex-wrap items-center justify-between gap-2">
      <h2 className="text-lg font-semibold">Trabajo de implementación</h2>
      <Link href={implementationPath} className="text-sm text-primary underline">Abrir asignaciones</Link>
    </div>
    {unavailable ? <p className="text-sm text-muted-foreground">No se pudieron cargar las asignaciones.</p> :
      <div className="grid gap-3 md:grid-cols-3">
        {columns.map(({ label, matches }) => {
          const items = tasks.filter(matches);
          return <Card key={label} className="gap-3">
            <CardHeader><CardTitle className="text-sm">{label} <span className="text-muted-foreground">· {items.length}</span></CardTitle></CardHeader>
            <CardContent className="space-y-2">
              {!items.length && <p className="text-sm text-muted-foreground">Sin tareas</p>}
              {items.map((task) => <div key={task.id} className="relative">
                <Link href={implementationTaskHref(task.id)}
                className={`block rounded-md border border-border p-3 hover:bg-muted/50${canDelete ? " pr-10" : ""}`}>
                <p className="break-words text-sm font-medium">{task.title}</p>
                <p className="break-words text-xs text-muted-foreground">{task.client_name} · {task.assignee_name ?? "Sin responsable"}</p>
                <p className="mt-1 text-xs text-muted-foreground">
                  {implementationDuration(task.assigned_minutes)} asignadas
                  {task.due_on && <> · Entrega {implementationDate(task.due_on)}</>}
                </p>
              </Link>
                {canDelete && <DeleteImplementationButton id={task.id} title={task.title} approved={Boolean(task.approved_at)} />}
              </div>)}
            </CardContent>
          </Card>;
        })}
      </div>}
  </section>;
}
