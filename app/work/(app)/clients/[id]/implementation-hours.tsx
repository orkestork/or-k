import { Card, CardContent, CardHeader, CardTitle } from "@/components/work/ui/card";
import { createClient } from "@/lib/work/supabase/server";
import { ImplementationForm } from "./implementation-form";

function duration(minutes: number) {
  return `${Math.floor(minutes / 60)} h ${minutes % 60} min`;
}

export async function ImplementationHours({ clientId, canEdit }: { clientId: string; canEdit: boolean }) {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("work_implementation_balance", { target_client: clientId });
  const services = (data ?? []) as { id: string; name: string; monthly_minutes: number; used_seconds: number }[];
  const month = new Intl.DateTimeFormat("es-CO", { month: "long", year: "numeric", timeZone: "America/Bogota" }).format(new Date());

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
          return <div key={service.id} className="space-y-2 border-b border-border pb-4">
            <p className="font-medium">{service.name}</p>
            <p className="text-sm text-muted-foreground">
              {duration(service.monthly_minutes)} asignadas · {duration(used)} usadas · {duration(Math.abs(remaining))} {remaining < 0 ? "de exceso" : "disponibles"}
            </p>
            {canEdit && <details>
              <summary className="cursor-pointer text-sm text-primary">Editar cupo mensual</summary>
              <div className="mt-2"><ImplementationForm key={service.monthly_minutes} clientId={clientId} service={service} /></div>
            </details>}
          </div>;
        })}
        {canEdit && <ImplementationForm clientId={clientId} />}
      </>}
    </CardContent>
  </Card>;
}
