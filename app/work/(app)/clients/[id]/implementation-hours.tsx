import { Card, CardContent, CardHeader, CardTitle } from "@/components/work/ui/card";
import { createClient } from "@/lib/work/supabase/server";
import { ImplementationForm, type ImplementationService } from "./implementation-form";

function duration(minutes: number) {
  return minutes % 60 ? `${Math.floor(minutes / 60)} h ${minutes % 60} min` : `${minutes / 60} h`;
}

export async function ImplementationHours({ clientId, canEdit }: { clientId: string; canEdit: boolean }) {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("work_implementation_plan_balance", { target_client: clientId });
  const services = (data ?? []) as (ImplementationService & { name: string; used_seconds: number; period_used_seconds: number })[];
  const month = new Intl.DateTimeFormat("es-CO", { month: "long", year: "numeric", timeZone: "America/Bogota" }).format(new Date());

  const today = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Bogota" }).format(new Date());
  const formatDate = (date: string) => new Intl.DateTimeFormat("es-CO", { dateStyle: "medium", timeZone: "UTC" }).format(new Date(date));
  return <Card>
    <CardHeader>
      <CardTitle>Horas de implementación</CardTitle>
      <p className="text-sm text-muted-foreground">{month}</p>
    </CardHeader>
    <CardContent className="space-y-4">
      {error ? <p className="text-sm text-muted-foreground">El saldo de implementación no está disponible.</p> : <>
        {!services.length && <p className="text-sm text-muted-foreground">Aún no hay servicios con horas asignadas.</p>}
        {services.map((service) => {
          const used = Math.round(service.used_seconds / 60);
          const remaining = service.monthly_minutes - used;
          const periodUsed = Math.round(service.period_used_seconds / 60);
          const periodRemaining = service.period_minutes === null ? null : service.period_minutes - periodUsed;
          const active = !service.starts_on || !service.ends_on || (service.starts_on <= today && today <= service.ends_on);
          const available = active ? Math.max(0, Math.min(remaining, periodRemaining ?? remaining)) : 0;
          return <div key={service.id} className="space-y-2 border-b border-border pb-4">
            <p className="font-medium">{service.name}</p>
            <p className="text-sm text-muted-foreground">
              {service.monthly_minimum_minutes > 0 && <>{duration(service.monthly_minimum_minutes)} mínimas · </>}
              {duration(service.monthly_minutes)} máximas · {duration(used)} usadas · {duration(available)} disponibles este mes
              {remaining < 0 && <> · {duration(-remaining)} de exceso mensual</>}
            </p>
            {service.starts_on && service.ends_on && periodRemaining !== null && service.period_minutes !== null && (
              <p className="text-sm text-muted-foreground">
                {formatDate(service.starts_on)} a {formatDate(service.ends_on)} · {duration(service.period_minutes)} totales
                {" · "}{duration(periodUsed)} usadas · {duration(Math.abs(periodRemaining))} {periodRemaining < 0 ? "de exceso" : "restantes"}
                {!active && <> · {today < service.starts_on ? "Por iniciar" : "Finalizado"}</>}
              </p>
            )}
            {canEdit && <details>
              <summary className="cursor-pointer text-sm text-primary">Editar plan</summary>
              <div className="mt-2"><ImplementationForm key={JSON.stringify(service)} clientId={clientId} service={service} /></div>
            </details>}
          </div>;
        })}
        {canEdit && <ImplementationForm clientId={clientId} />}
      </>}
    </CardContent>
  </Card>;
}
