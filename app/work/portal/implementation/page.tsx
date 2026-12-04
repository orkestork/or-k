import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { getMe } from "@/lib/work/data";
import { createClient } from "@/lib/work/supabase/server";
import { implementationDate, implementationDuration } from "@/lib/work/implementation";
import { PageHeader } from "@/components/work/shared/page-header";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/work/ui/card";

export const metadata: Metadata = { title: "Implementación · Portal O R-K" };

type Balance = {
  id: string;
  name: string;
  monthly_minutes: number;
  monthly_minimum_minutes: number;
  period_minutes: number | null;
  starts_on: string | null;
  ends_on: string | null;
  used_seconds: number;
  period_used_seconds: number;
};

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
    supabase.rpc("work_implementation_plan_balance", { target_client: me.clientId }),
    supabase.from("work_implementation_publications")
      .select("id,title,summary,meeting_id,responsibilities,reference_urls,published_at")
      .eq("client_id", me.clientId).order("published_at", { ascending: false }),
  ]);

  const plans = (plan.data ?? []) as Balance[];
  const results = (publications.data ?? []) as Publication[];
  const now = new Date();
  const month = new Intl.DateTimeFormat("es-CO", { month: "long", year: "numeric", timeZone: "America/Bogota" }).format(now);
  const today = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Bogota" }).format(now);

  return <div className="space-y-6">
    <PageHeader title="Implementación" description="Consulta tus horas, los resultados compartidos y las responsabilidades de tu equipo." />
    <section aria-label="Consumo de horas" className="space-y-3">
      <h2 className="text-lg font-semibold">Consumo de horas · {month}</h2>
      {plan.error ? <p role="alert" className="text-sm text-muted-foreground">El saldo de horas no está disponible.</p>
        : !plans.length ? <p className="text-sm text-muted-foreground">Tu cuenta aún no tiene un plan de horas.</p>
        : <div className="grid gap-3 md:grid-cols-2">
          {plans.map((item) => {
            const used = Math.round(item.used_seconds / 60);
            const totalUsed = Math.round(item.period_used_seconds / 60);
            const periodRemaining = item.period_minutes === null ? null : item.period_minutes - totalUsed;
            const active = !item.starts_on || !item.ends_on || (today >= item.starts_on && today <= item.ends_on);
            const monthlyRemaining = item.monthly_minutes - used;
            const available = active ? Math.max(0, Math.min(monthlyRemaining, periodRemaining ?? monthlyRemaining)) : 0;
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
    <section className="space-y-3">
      <h2 className="text-lg font-semibold">Responsabilidades de tu equipo</h2>
      {publications.error ? <p role="alert" className="text-sm text-muted-foreground">Las responsabilidades no están disponibles.</p>
        : results.some((result) => result.responsibilities.length) ? <ul className="space-y-2">
          {results.flatMap((result) => result.responsibilities.map((responsibility, index) =>
            <li key={result.id + "-" + index} className="rounded-md border border-border bg-card p-3 text-sm">
              <p className="whitespace-pre-wrap break-words">{responsibility}</p>
              <a className="text-xs text-primary underline" href={`#resultado-${result.id}`}>{result.title}</a>
            </li>))}
        </ul> : <p className="text-sm text-muted-foreground">Aún no hay responsabilidades compartidas.</p>}
    </section>
    <section className="space-y-3">
      <h2 className="text-lg font-semibold">Resultados compartidos</h2>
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
