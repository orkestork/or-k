import type { ReactNode } from "react";
import { CheckCircle2, CircleDot, Clock3, CornerDownLeft, Send } from "lucide-react";
import {
  commitmentKey, readCommitment, sessionDate, sessionKindLabel, sessionTitle, type CommitmentFile, type FollowupItem,
} from "@/lib/work/implementation-followup";

/** Where a task came from: the session's day and name. */
export type TaskSession = { held_on: string; title: string; kind: "meeting" | "work" | "plan" };
import { ReviewCommitmentButton } from "./review-button";
import { CommitmentFiles } from "./commitment-files";

/** A task the client sent back to O R-K that came back with an observation. */
const returned = (item: FollowupItem) => item.status === "in_progress" && Boolean(item.feedback);

function state(item: FollowupItem) {
  if (item.status === "approved") return { label: "Aprobada", icon: CheckCircle2, className: "bg-[#0B0710] text-[#E9E1D6]" };
  if (item.status === "in_review") return { label: "En revisión", icon: Send, className: "bg-[#4B1F8C] text-[#F3EFF8]" };
  if (returned(item)) return { label: "Devuelta", icon: CornerDownLeft, className: "bg-[#FBE3E4] text-[#9B1C22]" };
  if (item.status === "in_progress") return { label: "En curso", icon: Clock3, className: "bg-[#E9DFFF] text-[#4B1F8C]" };
  return { label: "Por hacer", icon: CircleDot, className: "bg-[#E9E1D6] text-[#0B0710]" };
}

function Badge({ item }: { item: FollowupItem }) {
  const { label, icon: Icon, className } = state(item);
  return <span className={`inline-flex shrink-0 items-center gap-1.5 px-2 py-1 text-xs font-semibold ${className}`}>
    <Icon aria-hidden className="size-3.5" />{label}
  </span>;
}

/** The client portal's single task page: what the client has to do first, everything else after. */
export function ClientTasks({ items, files, clientId, client, sessions, company, companyOf, companyTabs }: {
  items: FollowupItem[];
  /** The company the page is showing, for a group client. */
  company?: string | null;
  /** Each task's company, for a group client. */
  companyOf?: Record<string, string>;
  companyTabs?: ReactNode;
  sessions: Record<string, TaskSession>;
  files: CommitmentFile[];
  clientId?: string;
  client: string;
}) {
  const filesByItem = new Map<string, CommitmentFile[]>();
  for (const file of files) filesByItem.set(commitmentKey(file), [...filesByItem.get(commitmentKey(file)) ?? [], file]);
  const filesOf = (item: FollowupItem) => filesByItem.get(commitmentKey(item)) ?? [];

  const mine = items.filter((item) => item.side === "client");
  const todo = mine.filter((item) => item.status === "pending" || item.status === "in_progress")
    .sort((a, b) => Number(returned(b)) - Number(returned(a)));
  const day = (item: FollowupItem) => sessions[item.publication_id]?.held_on ?? item.published_at.slice(0, 10);
  todo.sort((a, b) => day(b).localeCompare(day(a)) || Number(returned(b)) - Number(returned(a)));
  const todoGroups = [...new Set(todo.map((item) => item.publication_id))]
    .map((id) => ({ id, session: sessions[id], rows: todo.filter((item) => item.publication_id === id) }));
  const reviewing = mine.filter((item) => item.status === "in_review");
  const others = items.filter((item) => item.side !== "client" && item.status !== "approved");
  const approved = items.filter((item) => item.status === "approved");

  return <section className="space-y-8">
    <div className="space-y-3">
      <p className="flex items-center gap-2 text-xs font-semibold uppercase tracking-widest text-muted-foreground">
        <span aria-hidden className="h-px w-5 bg-[#E3262F]" /> {client}{company && <> · {company}</>}
      </p>
      <h1 className="font-display text-4xl uppercase leading-none sm:text-6xl">Tus tareas.</h1>
      <p className="max-w-2xl text-sm text-muted-foreground">
        Cuando termines una tarea, adjunta lo que haga falta y pulsa <strong className="text-foreground">Entregar</strong>.
        O R-K la revisa: la aprueba o te la devuelve con un comentario.
      </p>
    </div>

    <dl className="grid grid-cols-3 gap-px border border-[#0B0710] bg-[#514959] text-[#E9E1D6]">
      {[["Por hacer", todo.length], ["En revisión", reviewing.length], ["Aprobadas", approved.filter((item) => item.side === "client").length]]
        .map(([label, count]) => <div key={label} className="bg-[#0B0710] p-4 sm:p-5">
          <dt className="text-xs font-semibold">{label}</dt>
          <dd className="mt-1 font-display text-4xl tabular-nums">{count}</dd>
        </div>)}
    </dl>

    {companyTabs}

    {!items.length ? <p className="text-sm text-muted-foreground">{company ? `No hay tareas de ${company}.` : "Todavía no hay tareas. Aparecerán aquí después de cada reunión."}</p> : <>
      <section className="space-y-3">
        <h2 className="font-display text-2xl uppercase">Por hacer</h2>
        {todo.length ? <div className="space-y-6">{todoGroups.map(({ id, session, rows }) => <div key={id} className="space-y-3">
          <SessionHeading session={session} fallback={rows[0].source_title} />
          <ul className="grid gap-3 lg:grid-cols-2">
          {rows.map((item) => {
            const { owner, text } = readCommitment(item.item);
            return <li key={commitmentKey(item)} className={`min-w-0 space-y-3 border bg-card p-4 sm:p-5 ${returned(item) ? "border-[#E3262F]/60" : "border-border"}`}>
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0 space-y-1">
                  {companyOf && !company && <CompanyChip name={companyOf[commitmentKey(item)]} />}
                  <p className="text-xs font-semibold text-primary">{owner || client}</p>
                </div>
                <Badge item={item} />
              </div>
              <p className="break-words text-sm font-semibold leading-relaxed first-letter:uppercase sm:text-base">{text}</p>
              {returned(item) && <p className="whitespace-pre-wrap break-words border-l-2 border-[#E3262F] bg-muted p-3 text-xs">
                <strong className="block">Comentario de O R-K</strong>{item.feedback}
              </p>}
              <CommitmentFiles item={item} files={filesOf(item)} clientId={clientId} canUpload canRemoveAny={false} />
              <ReviewCommitmentButton key={item.status} item={item} administrator={false} />
            </li>;
          })}
          </ul>
        </div>)}</div> : <p className="text-sm text-muted-foreground">No tienes tareas por hacer. 🎉</p>}
      </section>

      {reviewing.length > 0 && <TaskList title="En revisión de O R-K" hint="Ya las entregaste. No tienes que hacer nada por ahora."
        items={reviewing} client={client} companyOf={company ? undefined : companyOf} filesOf={filesOf} clientId={clientId} sessions={sessions} />}

      {others.length > 0 && <TaskList title="Lo que está haciendo O R-K" hint="Para que sepas en qué va el equipo. No requieren acción de tu parte."
        items={others} client={client} companyOf={company ? undefined : companyOf} filesOf={filesOf} sessions={sessions} />}

      {approved.length > 0 && <details className="group border-t border-border pt-4">
        <summary className="cursor-pointer list-none font-display text-2xl uppercase marker:hidden">
          Aprobadas <span className="text-muted-foreground">({approved.length})</span>
          <span className="ml-2 text-sm font-normal normal-case text-primary group-open:hidden">Ver</span>
        </summary>
        <div className="mt-3"><TaskList items={approved} client={client} companyOf={company ? undefined : companyOf} filesOf={filesOf} sessions={sessions} /></div>
      </details>}
    </>}
  </section>;
}

function TaskList({ title, hint, items, client, filesOf, clientId, sessions, companyOf }: {
  sessions: Record<string, TaskSession>;
  companyOf?: Record<string, string>;
  title?: string;
  hint?: string;
  items: FollowupItem[];
  client: string;
  filesOf: (item: FollowupItem) => CommitmentFile[];
  clientId?: string;
}) {
  const who = (item: FollowupItem, owner: string) =>
    item.side === "client" ? owner || client : item.side === "ork" ? "O R-K" : `${client} y O R-K`;
  return <section className="space-y-3">
    {title && <div>
      <h2 className="font-display text-2xl uppercase">{title}</h2>
      {hint && <p className="text-sm text-muted-foreground">{hint}</p>}
    </div>}
    <ul className="divide-y divide-border border border-border bg-card">
      {items.map((item) => {
        const { owner, text } = readCommitment(item.item);
        return <li key={commitmentKey(item)} className="space-y-2 p-4">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              {companyOf && <CompanyChip name={companyOf[commitmentKey(item)]} />}
              <p className="text-xs font-semibold text-primary">{who(item, owner)}</p>
              <p className="break-words text-sm first-letter:uppercase">{text}</p>
              {sessions[item.publication_id] && <p className="mt-1 text-xs text-muted-foreground">
                {sessionKindLabel[sessions[item.publication_id].kind]} del {sessionDate(sessions[item.publication_id].held_on, { day: "numeric", month: "short" })}
              </p>}
            </div>
            <Badge item={item} />
          </div>
          <CommitmentFiles item={item} files={filesOf(item)} clientId={clientId} canUpload={false} canRemoveAny={false} />
        </li>;
      })}
    </ul>
  </section>;
}

function SessionHeading({ session, fallback }: { session?: TaskSession; fallback: string }) {
  if (!session) return <p className="text-sm font-semibold">{fallback}</p>;
  return <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1 border-b border-border pb-2">
    <p className="text-sm font-semibold first-letter:uppercase">{sessionDate(session.held_on, { weekday: "long", day: "numeric", month: "long" })}</p>
    <p className="text-sm text-muted-foreground">{sessionKindLabel[session.kind]} · {sessionTitle(session.title)}</p>
  </div>;
}

function CompanyChip({ name }: { name?: string }) {
  if (!name) return null;
  return <span className="inline-block border border-border px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">{name}</span>;
}
