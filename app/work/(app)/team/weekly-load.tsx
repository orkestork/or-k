import Link from "next/link";
import { getRequests } from "@/lib/work/data";
import { DEADLINE_MET } from "@/lib/work/workflow";
import type { Request, WorkUserRecord } from "@/types/work/domain";
import { AssigneesPicker } from "@/components/work/requests/assignee-select";
import { peopleOn } from "@/lib/work/people";
import { supabaseConfigured } from "@/lib/work/supabase/env";
import { Card } from "@/components/work/ui/card";

const dayInBogota = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Bogota" });
const offsetDay = (date: string, days: number) => {
  const utc = new Date(date + "T12:00:00Z");
  utc.setUTCDate(utc.getUTCDate() + days);
  return utc.toISOString().slice(0, 10);
};

export async function WeeklyLoad({ users, week, canAssign }: { users: WorkUserRecord[]; week?: string; canAssign: boolean }) {
  const today = dayInBogota.format(new Date());
  const input = week && /^\d{4}-\d{2}-\d{2}$/.test(week) ? new Date(week + "T12:00:00Z") : null;
  const base = input && Number.isFinite(+input) ? input.toISOString().slice(0, 10) : today;
  const monday = offsetDay(base, -((new Date(base + "T12:00:00Z").getUTCDay() + 6) % 7));
  const nextMonday = offsetDay(monday, 7);
  const active = (await getRequests()).filter((request) => !DEADLINE_MET.includes(request.state));
  const buckets = new Map<string | null, Request[]>();
  for (const task of active) {
    const date = dayInBogota.format(new Date(task.deadline));
    if (date < monday || date >= nextMonday) continue;
    const group = buckets.get(task.assigneeId) ?? [];
    group.push(task);
    buckets.set(task.assigneeId, group);
  }
  const rows = [...buckets].map(([id, tasks]) => ({
    id, name: id ? users.find((user) => user.id === id)?.name ?? "Responsable no disponible" : "Sin responsable",
    tasks: tasks.sort((a, b) => a.deadline.localeCompare(b.deadline)),
  })).sort((a, b) => Number(Boolean(a.id)) - Number(Boolean(b.id)) || b.tasks.length - a.tasks.length || a.name.localeCompare(b.name));
  return <section aria-labelledby="weekly-title" className="space-y-4">
    <div className="flex flex-wrap items-center justify-between gap-3">
      <h2 id="weekly-title" className="font-semibold">Entregas del {monday} al {offsetDay(monday, 6)}</h2>
      <nav aria-label="Cambiar semana" className="flex flex-wrap gap-3 text-sm text-primary">
        <Link href={`/work/team?view=week&week=${offsetDay(monday, -7)}`}>Anterior</Link>
        <Link href="/work/team?view=week">Esta semana</Link>
        <Link href={`/work/team?view=week&week=${nextMonday}`}>Siguiente</Link>
      </nav>
    </div>
    {!rows.length && <p className="text-sm text-muted-foreground">No hay entregas pendientes en esta semana.</p>}
    <div className="grid gap-3 md:grid-cols-2">
      {rows.map(({ id, name, tasks }) => <Card key={id ?? "unassigned"} className="gap-3 p-4">
        <h3 className="font-medium">{name} · {tasks.length} {tasks.length === 1 ? "entrega" : "entregas"}</h3>
        <ul className="divide-y divide-border">
          {tasks.map((task) => <li key={task.id} className="flex flex-wrap items-baseline justify-between gap-1 py-2 text-sm">
            <Link className="text-primary hover:underline" href={`/work/requests/${task.id}`}>{task.title}</Link>
            <time className="text-xs text-muted-foreground" dateTime={task.deadline}>{dayInBogota.format(new Date(task.deadline))}</time>
            {supabaseConfigured && canAssign && <details className="w-full text-xs">
              <summary className="cursor-pointer text-muted-foreground">Reasignar</summary>
              <AssigneesPicker requestId={task.id} peopleIds={peopleOn(task)} users={users} />
            </details>}
          </li>)}
        </ul>
      </Card>)}
    </div>
  </section>;
}
