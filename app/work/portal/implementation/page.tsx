import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { ArrowRight } from "lucide-react";
import { getMe } from "@/lib/work/data";
import { createClient } from "@/lib/work/supabase/server";
import { implementationDate, implementationDuration } from "@/lib/work/implementation";
import { PageHeader } from "@/components/work/shared/page-header";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/work/ui/card";

import { getPortalImplementationPlans, portalPlanPeriod, portalPlanUsage } from "./plan-data";
import { LiveImplementationBalance } from "./live-balance";

export const metadata: Metadata = { title: "Implementación · Portal O R-K" };

type Publication = {
  id: string;
  title: string;
  summary: string;
  meeting_id: string | null;
  responsibilities: string[];
  reference_urls: string[];
  published_at: string;
};

export default async function PortalImplementation() {
  const me = await getMe();
  if (!me?.active || me.role !== "client" || !me.clientId) redirect("/work/portal");
  const supabase = await createClient();
  const [plan, publications] = await Promise.all([
    getPortalImplementationPlans(me.clientId),
    supabase.from("work_implementation_publications")
      .select("id,title,summary,meeting_id,responsibilities,reference_urls,published_at")
      .eq("client_id", me.clientId).order("published_at", { ascending: false }),
  ]);

  const plans = plan.plans;
  const results = (publications.data ?? []) as Publication[];
  const { month, today } = portalPlanPeriod();

  return <div className="space-y-6">
    <LiveImplementationBalance clientId={me.clientId} />
    <PageHeader title="Implementación" description="Consulta tus horas y los resultados de cada reunión." />
    <section aria-label="Consumo de horas" className="space-y-3">
      <h2 className="text-lg font-semibold">Consumo de horas · {month}</h2>
      {plan.unavailable ? <p role="alert" className="text-sm text-muted-foreground">El saldo de horas no está disponible.</p>
        : !plans.length ? <p className="text-sm text-muted-foreground">Tu cuenta aún no tiene un plan de horas.</p>
        : <div className="grid gap-3 md:grid-cols-2">
          {plans.map((item) => {
            const { used, totalUsed, periodRemaining, active, monthlyRemaining, available } = portalPlanUsage(item, today);
            return <Card key={item.id}>
              <CardHeader><CardTitle>{item.name}</CardTitle></CardHeader>
              <CardContent className="space-y-2 text-sm">
                <p><strong>{implementationDuration(used)} consumidas</strong> · {implementationDuration(available)} disponibles este mes</p>
                <p className="text-muted-foreground">Tope mensual {implementationDuration(item.monthly_minutes)}
                  {item.monthly_minimum_minutes > 0 && <> · Mínimo mensual {implementationDuration(item.monthly_minimum_minutes)}</>}
                  {monthlyRemaining < 0 && <> · {implementationDuration(-monthlyRemaining)} de exceso mensual</>}
                </p>
                {item.starts_on && item.ends_on && item.period_minutes !== null && periodRemaining !== null && <div className="border-t border-border pt-2 text-muted-foreground">
                  <p>{implementationDate(item.starts_on)} a {implementationDate(item.ends_on)}</p>
                  <p>{implementationDuration(totalUsed)} de {implementationDuration(item.period_minutes)} consumidas
                    {periodRemaining < 0 && <> · {implementationDuration(-periodRemaining)} de exceso</>}
                    {!active && <> · {today < item.starts_on ? "Por iniciar" : "Finalizado"}</>}
                  </p>
                </div>}
              </CardContent>
            </Card>;
          })}
        </div>}
    </section>
    <Link href="/work/portal/followup" className="flex items-center justify-between gap-3 border border-border bg-card p-4 text-sm hover:border-primary">
      <span><strong className="block">Tareas de tu equipo</strong>
        <span className="text-muted-foreground">Las tareas que salen de cada reunión, con su estado y documentos, están en Tareas.</span></span>
      <ArrowRight aria-hidden className="size-4 shrink-0 text-primary" />
    </Link>
    <section className="space-y-3">
      <h2 className="text-lg font-semibold">Resultados de las reuniones</h2>
      {publications.error ? <p role="alert" className="text-sm text-muted-foreground">Los resultados no están disponibles.</p>
        : !results.length ? <p className="text-sm text-muted-foreground">Aún no hay resultados compartidos.</p>
        : results.map((item) => <article key={item.id} id={`resultado-${item.id}`} className="scroll-mt-6">
          <Card>
            <CardHeader>
              <CardTitle>{item.title}</CardTitle>
              <p className="text-sm text-muted-foreground">{item.meeting_id ? "Reunión" : "Entrega aprobada"} · {implementationDate(item.published_at)}</p>
            </CardHeader>
            <CardContent className="space-y-3 text-sm">
              <p className="whitespace-pre-wrap break-words">{item.summary}</p>
              {item.reference_urls.length > 0 && <ul className="space-y-1">
                {[...new Set(item.reference_urls)].map((url, index) =>
                  <li key={url}><a href={url} className="text-primary underline" target="_blank" rel="noreferrer">Abrir material {index + 1}</a></li>)}
              </ul>}
            </CardContent>
          </Card>
        </article>)}
    </section>
  </div>;
}
