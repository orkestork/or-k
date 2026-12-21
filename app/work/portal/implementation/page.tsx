import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { ArrowRight, CheckCircle2, CircleDot, Clock3, CornerDownLeft, ExternalLink, Send } from "lucide-react";
import { getMe } from "@/lib/work/data";
import { createClient } from "@/lib/work/supabase/server";
import { getPortalSessions } from "@/lib/work/portal-sessions";
import {
  readCommitment, sessionDate, sessionKindLabel, sessionTitle, type FollowupItem,
} from "@/lib/work/implementation-followup";

import { getPortalImplementationPlans } from "./plan-data";
import { ImplementationBalanceOverview } from "./balance-overview";
import { LiveImplementationBalance } from "./live-balance";

export const metadata: Metadata = { title: "Implementación · Portal O R-K" };

function taskState(item: FollowupItem) {
  if (item.status === "approved") return { label: "Aprobada", icon: CheckCircle2, className: "text-tone-positive" };
  if (item.status === "in_review") return { label: "En revisión", icon: Send, className: "text-primary" };
  if (item.feedback) return { label: "Devuelta", icon: CornerDownLeft, className: "text-destructive" };
  if (item.status === "in_progress") return { label: "En curso", icon: Clock3, className: "text-primary" };
  return { label: "Por hacer", icon: CircleDot, className: "text-muted-foreground" };
}

export default async function PortalImplementation() {
  const me = await getMe();
  if (!me?.active || me.role !== "client" || !me.clientId) redirect("/work/portal");
  const supabase = await createClient();
  const [plan, { sessions: published, unavailable }, followup] = await Promise.all([
    getPortalImplementationPlans(me.clientId),
    getPortalSessions(me.clientId),
    supabase.rpc("work_implementation_followup_status", { target_client: me.clientId }),
  ]);
  // Schedule weeks have not happened yet: their tasks live on the task page, not in the history.
  const sessions = published.filter((session) => session.kind !== "plan");
  const tasks = (followup.data ?? []) as FollowupItem[];
  const sideLabel = { client: "Tu equipo", ork: "O R-K", joint: "Ambos" } as const;

  return <div className="space-y-10">
    <LiveImplementationBalance clientId={me.clientId} />

    <div className="space-y-3">
      <h1 className="font-display text-4xl uppercase leading-none sm:text-6xl">Implementación.</h1>
      <p className="max-w-2xl text-sm text-muted-foreground">Tus horas del mes y, más abajo, lo que pasó en cada reunión, ordenado por fecha.</p>
    </div>

    {plan.unavailable ? <p role="alert" className="text-sm text-muted-foreground">El saldo de horas no está disponible.</p>
      : plan.plans.length ? <ImplementationBalanceOverview plans={plan.plans} linked={false} /> : null}

    <section aria-labelledby="historial" className="space-y-5">
      <h2 id="historial" className="font-display text-2xl uppercase sm:text-3xl">Historial por fecha</h2>
      {unavailable ? <p role="alert" className="text-sm text-muted-foreground">El historial no está disponible.</p>
        : !sessions.length ? <p className="text-sm text-muted-foreground">Aquí aparecerá el resumen de cada reunión en cuanto O R-K lo comparta.</p>
        : <ol className="relative space-y-6 border-l border-border pl-5 sm:pl-8">
          {sessions.map((session) => {
            const rows = tasks.filter((item) => item.publication_id === session.id);
            const open = rows.filter((item) => item.side === "client" && (item.status === "pending" || item.status === "in_progress")).length;
            return <li key={session.id} id={`sesion-${session.id}`} className="relative scroll-mt-6">
              <span aria-hidden className="absolute -left-[25px] top-1.5 size-2.5 rounded-full bg-primary ring-4 ring-background sm:-left-[37px]" />
              <article className="space-y-4 border border-border bg-card p-4 sm:p-6">
                <header className="space-y-1">
                  <p className="text-xs font-semibold uppercase tracking-widest text-primary">
                    {sessionDate(session.held_on, { weekday: "long", day: "numeric", month: "long", year: "numeric" })}
                  </p>
                  <h3 className="text-lg font-semibold leading-snug first-letter:uppercase">{sessionTitle(session.title)}</h3>
                  <p className="text-xs text-muted-foreground">{sessionKindLabel[session.kind]}</p>
                </header>

                <details className="group" open={session === sessions[0]}>
                  <summary className="cursor-pointer list-none text-sm font-semibold text-primary marker:hidden">
                    <span className="group-open:hidden">Ver resumen</span><span className="hidden group-open:inline">Ocultar resumen</span>
                  </summary>
                  <p className="mt-2 whitespace-pre-wrap break-words text-sm leading-relaxed">{session.summary}</p>
                </details>

                {session.reference_urls.length > 0 && <ul className="flex flex-wrap gap-2">
                  {[...new Set(session.reference_urls)].map((url, index) => <li key={url}>
                    <a href={url} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1.5 border border-border px-2.5 py-1 text-xs font-medium hover:border-primary hover:text-primary">
                      <ExternalLink aria-hidden className="size-3.5" /> Material {index + 1}
                    </a>
                  </li>)}
                </ul>}

                {rows.length > 0 && <div className="space-y-2 border-t border-border pt-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <p className="text-sm font-semibold">Tareas que salieron de aquí</p>
                    {open > 0 && <Link href="/work/portal/followup" className="inline-flex items-center gap-1 text-sm font-semibold text-primary hover:underline">
                      {open} por hacer de tu equipo <ArrowRight aria-hidden className="size-4" />
                    </Link>}
                  </div>
                  <ul className="divide-y divide-border">
                    {rows.map((item) => {
                      const { owner, text } = readCommitment(item.item);
                      const { label, icon: Icon, className } = taskState(item);
                      return <li key={`${item.side}-${item.item_hash}`} className="flex items-start gap-3 py-2 text-sm">
                        <Icon aria-label={label} className={`mt-0.5 size-4 shrink-0 ${className}`} />
                        <span className="min-w-0 flex-1 break-words">
                          <span className="font-medium">{owner || sideLabel[item.side]}:</span> {text}
                        </span>
                        <span className={`shrink-0 text-xs font-medium ${className}`}>{label}</span>
                      </li>;
                    })}
                  </ul>
                </div>}
              </article>
            </li>;
          })}
        </ol>}
    </section>
  </div>;
}
