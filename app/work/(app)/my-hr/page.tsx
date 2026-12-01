import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { getAbsenceHistory, getMe, getMyHrProfile, getUsers } from "@/lib/work/data";
import { isHr, vacationBalance } from "@/lib/work/people";
import { supabaseConfigured } from "@/lib/work/supabase/env";
import { CONTRACT_LABEL, money, PERIOD_LABEL } from "@/components/work/hr/labels";
import { PageHeader } from "@/components/work/shared/page-header";
import { AbsenceManager } from "@/components/work/team/absence-manager";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/work/ui/card";

export const metadata: Metadata = { title: "Mi ficha · O R-K WORK" };

const date = (value: string | null) =>
  value ? new Date(`${value}T12:00:00`).toLocaleDateString("es-CO", { dateStyle: "medium" }) : null;

export default async function MyHrPage() {
  const me = await getMe();
  if (!me) redirect("/work/login");
  if (!me.active || me.role === "client") redirect("/work/home");

  const [profile, absences, users] = await Promise.all([
    getMyHrProfile(),
    getAbsenceHistory(me.id),
    getUsers(),
  ]);
  const today = new Date().toLocaleDateString("en-CA", { timeZone: "America/Bogota" });
  const balance = vacationBalance(profile?.startDate ?? null, absences, today);
  const current = absences.filter((absence) => absence.endOn >= today && absence.status !== "rejected");
  const history = absences.filter((absence) => absence.endOn < today || absence.status === "rejected");

  return (
    <div className="mx-auto max-w-5xl">
      <PageHeader title="Mi ficha" description={me.name} />

      <div className="grid gap-4 lg:grid-cols-2">
        <div className="flex flex-col gap-4">
          <Details title="Datos personales" fields={[
            ["Correo de trabajo", me.email],
            ["Cargo", me.title],
            ["Documento", profile?.documentNumber ? `${profile.documentType} ${profile.documentNumber}` : null],
            ["Fecha de nacimiento", date(profile?.birthDate ?? null)],
            ["Correo personal", profile?.personalEmail],
            ["Teléfono", profile?.phone],
            ["Dirección", profile?.address],
            ["Ciudad", profile?.city],
          ]} />
          {profile ? (
            <Details title="Datos laborales" fields={[
              ["Contrato", CONTRACT_LABEL[profile.contractType]],
              ["Fecha de ingreso", date(profile.startDate)],
              ["Fecha de terminación", date(profile.endDate)],
              ["Salario", profile.salary != null ? `${money(profile.salary)} ${PERIOD_LABEL[profile.salaryPeriod]}` : null],
              ["EPS", profile.eps],
              ["Fondo de pensión", profile.pensionFund],
              ["Fondo de cesantías", profile.severanceFund],
              ["Caja de compensación", profile.compensationFund],
              ["ARL", profile.arl],
            ]} />
          ) : (
            <Card className="p-4 text-sm text-muted-foreground">Tus datos laborales aún no están disponibles.</Card>
          )}
        </div>

        <div className="flex flex-col gap-4">
          <Details title="Vacaciones (días hábiles)" fields={[
            ["Disponibles hoy", profile?.startDate ? String(balance.available) : null],
            ["Acumulados", profile?.startDate ? String(balance.accrued) : null],
            ["Tomados", String(balance.taken)],
            ["Programados", String(balance.scheduled)],
            ["Por aprobar", String(balance.pending)],
          ]} />
          <Card>
            <CardHeader>
              <CardTitle>Vacaciones, permisos e incapacidades</CardTitle>
            </CardHeader>
            <CardContent>
              <AbsenceManager
                person={me}
                absences={current}
                users={users}
                canEdit={supabaseConfigured}
                asRequest={!isHr(me)}
              />
              {history.length ? (
                <details className="mt-4 text-sm">
                  <summary className="cursor-pointer text-muted-foreground">Historial · {history.length}</summary>
                  <div className="mt-3">
                    <AbsenceManager person={me} absences={history} users={users} canEdit={false} />
                  </div>
                </details>
              ) : null}
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  );
}

function Details({ title, fields }: { title: string; fields: [string, string | null | undefined][] }) {
  return (
    <Card>
      <CardHeader><CardTitle>{title}</CardTitle></CardHeader>
      <CardContent>
        <dl className="grid grid-cols-2 gap-x-4 gap-y-3 text-sm">
          {fields.map(([label, value]) => (
            <div key={label} className="min-w-0">
              <dt className="text-xs text-muted-foreground">{label}</dt>
              <dd className="break-words">{value || "—"}</dd>
            </div>
          ))}
        </dl>
      </CardContent>
    </Card>
  );
}
