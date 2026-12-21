import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { CalendarClock, Cake, PartyPopper, Plane, Users } from "lucide-react";
import { getAbsences, getHrProfiles, getMe, getPayConfirmations, getPayrollParams, getPendingAbsences, getUsers } from "@/lib/work/data";
import { PayConfirmButtons } from "@/components/work/hr/pay-confirm";
import { PayrollParamsForm } from "@/components/work/hr/payroll-params";
import { PayrollValue, PayrollVisibilityProvider, PayrollVisibilityToggle } from "@/components/work/hr/payroll-visibility";
import { SalarySimulator } from "@/components/work/hr/salary-simulator";
import { ABSENCE_LABEL, canAccessHr, isHr, seesPay, vacationBalance } from "@/lib/work/people";
import { PageHeader } from "@/components/work/shared/page-header";
import { MetricCard } from "@/components/work/shared/metric-card";
import { PersonAvatar } from "@/components/work/shared/people";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/work/ui/card";
import { PendingRequests } from "@/components/work/hr/pending-requests";
import { CONTRACT_LABEL, money } from "@/components/work/hr/labels";
import { monthlyCost, payDetails, payParts, splitBonus } from "@/lib/work/payroll";
import { Wallet } from "lucide-react";

export const metadata: Metadata = { title: "Recursos humanos · O R-K WORK" };

const ymd = (d: Date) => d.toLocaleDateString("en-CA");
const day = (s: string) => new Date(`${s}T12:00:00`).toLocaleDateString("es", { day: "numeric", month: "short" });
const years = (from: string) => {
  const ms = Date.now() - Date.parse(`${from}T12:00:00`);
  if (ms < 0) return `Ingresa ${day(from)}`;
  const y = Math.floor(ms / (365.25 * 86_400_000));
  const m = Math.floor((ms % (365.25 * 86_400_000)) / (30.44 * 86_400_000));
  return y ? `${y} a ${m} m` : `${m} m`;
};

export default async function HrPage() {
  const me = await getMe();
  if (!me) redirect("/work/login");
  if (!canAccessHr(me)) redirect("/work/home");

  const period = ymd(new Date()).slice(0, 7);
  const [users, files, pendingReqs, absences, payroll, confirmations] = await Promise.all([
    getUsers(),
    getHrProfiles(),
    getPendingAbsences(),
    getAbsences(),
    getPayrollParams(),
    getPayConfirmations(period),
  ]);
  const staff = users.filter((u) => u.active && u.role !== "client");
  const fileOf = (id: string) => files.find((f) => f.userId === id);
  const today = ymd(new Date());
  const in60 = ymd(new Date(Date.now() + 60 * 86_400_000));
  const month = new Date().getMonth();

  const offToday = staff.filter((u) => u.away);
  const offSoon = absences
    .filter((a) => a.status === "approved" && a.startOn > today && a.startOn <= ymd(new Date(Date.now() + 14 * 86_400_000)))
    .sort((a, b) => a.startOn.localeCompare(b.startOn));
  const expiring = files
    .filter((f) => f.endDate && f.endDate >= today && f.endDate <= in60)
    .sort((a, b) => a.endDate!.localeCompare(b.endDate!));
  const birthdays = files
    .filter((f) => f.birthDate && new Date(`${f.birthDate}T12:00:00`).getMonth() === month)
    .sort((a, b) => a.birthDate!.slice(5).localeCompare(b.birthDate!.slice(5)));
  const anniversaries = files
    .filter((f) => f.startDate && new Date(`${f.startDate}T12:00:00`).getMonth() === month && f.startDate.slice(0, 4) < today.slice(0, 4))
    .sort((a, b) => a.startDate!.slice(5).localeCompare(b.startDate!.slice(5)));
  const userById = (id: string) => users.find((u) => u.id === id);
  const costOf = (id: string) => {
    const f = fileOf(id);
    return f ? monthlyCost(f, payroll)?.company ?? 0 : 0;
  };
  const canSeePay = seesPay(me);
  const payrollTotal = canSeePay ? staff.reduce((a, u) => a + costOf(u.id), 0) : 0;
  const missing = staff.filter((u) => !fileOf(u.id)?.startDate);
  const payRows = canSeePay
    ? staff
        .map((u) => {
          const f = fileOf(u.id);
          if (!f) return null;
          const bal = vacationBalance(f.startDate ?? null, absences.filter((a) => a.userId === u.id));
          const d = payDetails(f, payroll, { today, vacationDays: bal.available });
          if (!d) return null;
          const next = d.payments.filter((x) => x.due).sort((a, b) => a.due!.localeCompare(b.due!))[0] ?? d.payments[0] ?? null;
          return { u, f, d, next, prima: d.benefits.find((b) => b.label.startsWith("Prima")) ?? null };
        })
        .filter(Boolean)
        .map((x) => x!)
        .sort((a, b) => (a.next?.due ?? "9999").localeCompare(b.next?.due ?? "9999"))
    : [];
  const primaTotal = payRows.reduce((a, r) => a + (r.prima?.amount ?? 0), 0);
  const primaLabel = payRows.find((r) => r.prima)?.prima;

  return (
    <PayrollVisibilityProvider className="mx-auto max-w-7xl">
      <PageHeader title="Recursos humanos" description="Fichas del equipo, contratos, vacaciones y permisos." />

      <div className="mb-4 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <MetricCard label="Personas activas" value={staff.length} />
        <MetricCard label="Fuera hoy" value={offToday.length} tone={offToday.length ? "warn" : "default"} />
        <MetricCard label="Solicitudes por aprobar" value={pendingReqs.length} tone={pendingReqs.length ? "warn" : "positive"} />
        <MetricCard label="Contratos que vencen (60 días)" value={expiring.length} tone={expiring.length ? "warn" : "positive"} />
      </div>
      {payrollTotal ? (
        <p className="-mt-2 mb-4 text-sm text-muted-foreground">
          Nómina mensual estimada (empleados + contratistas): <span className="font-medium text-foreground"><PayrollValue value={money(payrollTotal)} /></span>
        </p>
      ) : null}

      <div className="grid gap-4 lg:grid-cols-[1fr_22rem]">
        <div className="flex flex-col gap-4">
          <Card className="gap-0 py-0">
            <CardHeader className="border-b border-border py-3">
              <CardTitle className="text-sm">Solicitudes de vacaciones y permisos · {pendingReqs.length}</CardTitle>
            </CardHeader>
            <CardContent className="px-4 py-1">
              <PendingRequests requests={pendingReqs} users={users} />
            </CardContent>
          </Card>

          <Card className="gap-0 py-0">
            <CardHeader className="border-b border-border py-3">
              <CardTitle className="flex items-center gap-2 text-sm">
                <Users className="size-4 text-muted-foreground" /> Equipo
              </CardTitle>
            </CardHeader>
            <CardContent className="overflow-x-auto p-0">
              <table className="w-full text-sm">
                <thead>
                  <tr className="text-left text-xs text-muted-foreground">
                    <th className="px-4 py-2 font-medium">Persona</th>
                    <th className="px-3 py-2 font-medium">Contrato</th>
                    <th className="px-3 py-2 font-medium">Ingreso</th>
                    <th className="px-3 py-2 font-medium">Antigüedad</th>
                    <th className="px-3 py-2 text-right font-medium">Vacaciones disp.</th>
                    {canSeePay ? (
                      <th className="px-3 py-2 text-right font-medium">
                        <div className="flex items-center justify-end gap-1 whitespace-nowrap">
                          Costo mensual <PayrollVisibilityToggle />
                        </div>
                      </th>
                    ) : null}
                    <th className="px-4 py-2 font-medium">Estado</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {staff.map((u) => {
                    const f = fileOf(u.id);
                    const cost = canSeePay ? costOf(u.id) : 0;
                    const bal = vacationBalance(f?.startDate ?? null, absences.filter((a) => a.userId === u.id));
                    return (
                      <tr key={u.id} className="hover:bg-muted/40">
                        <td className="px-4 py-2.5">
                          <Link href={`/work/hr/${u.id}`} className="flex items-center gap-2 hover:text-primary">
                            <PersonAvatar person={u} size="sm" />
                            <span>
                              <span className="block">{u.name}</span>
                              <span className="block text-xs text-muted-foreground">{u.title}</span>
                            </span>
                          </Link>
                        </td>
                        <td className="px-3 py-2.5 text-muted-foreground">{f ? CONTRACT_LABEL[f.contractType] : "—"}</td>
                        <td className="px-3 py-2.5">{f?.startDate ? day(f.startDate) + " " + f.startDate.slice(0, 4) : "—"}</td>
                        <td className="px-3 py-2.5">{f?.startDate ? years(f.startDate) : "—"}</td>
                        <td className="px-3 py-2.5 text-right font-mono tabular-nums">{f?.startDate ? `${bal.available} d` : "—"}</td>
                        {canSeePay ? (
                          <td className="whitespace-nowrap px-3 py-2.5 text-right font-mono tabular-nums">
                            {cost ? <PayrollValue value={money(cost)} /> : "—"}
                          </td>
                        ) : null}
                        <td className="px-4 py-2.5">
                          {u.away ? (
                            <span className="rounded-full bg-tone-warn/15 px-2 py-0.5 text-xs text-tone-warn">
                              {ABSENCE_LABEL[u.away.kind]}
                            </span>
                          ) : (
                            <span className="text-xs text-muted-foreground">Activo</span>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
              {missing.length ? (
                <p className="border-t border-border px-4 py-2.5 text-xs text-muted-foreground">
                  {missing.length} persona(s) sin fecha de ingreso: completa su ficha para calcular vacaciones y antigüedad.
                </p>
              ) : null}
            </CardContent>
          </Card>
          {payRows.length ? (
            <Card className="gap-0 py-0">
              <CardHeader className="border-b border-border py-3">
                <CardTitle className="flex items-center gap-2 text-sm">
                  <Wallet className="size-4 text-muted-foreground" /> Pagos de nómina
                  {primaLabel ? (
                    <span className="font-normal text-muted-foreground">
                      · {primaLabel.label.toLowerCase()} del equipo <PayrollValue value={money(primaTotal)} /> (a más tardar el {day(primaLabel.due)})
                    </span>
                  ) : null}
                  <span className="ml-auto">
                    <PayrollVisibilityToggle />
                  </span>
                </CardTitle>
              </CardHeader>
              <CardContent className="overflow-x-auto p-0">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="text-left text-xs text-muted-foreground">
                      <th className="px-4 py-2 font-medium">Persona</th>
                      <th className="px-3 py-2 font-medium">Se paga</th>
                      <th className="px-3 py-2 font-medium">Próximo pago</th>
                      <th className="px-3 py-2 text-right font-medium">Neto por pago</th>
                      <th className="px-3 py-2 text-right font-medium">Neto del mes</th>
                      <th className="px-4 py-2 text-right font-medium">{primaLabel?.label ?? "Prima"}</th>
                      <th className="px-4 py-2 text-right font-medium">Pagos de este mes</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border">
                    {payRows.map(({ u, f, d, next, prima }) => (
                      <tr key={u.id} className="hover:bg-muted/40">
                        <td className="px-4 py-2.5">
                          <Link href={`/work/hr/${u.id}`} className="flex items-center gap-2 hover:text-primary">
                            <PersonAvatar person={u} size="sm" />
                            {u.name}
                          </Link>
                        </td>
                        <td className="px-3 py-2.5 text-muted-foreground">
                          {d.perDelivery
                            ? "Por entrega"
                            : `${f.paymentFrequency === "biweekly" ? "Quincenal" : "Mensual"}${
                                f.payWindows.length ? ` · ${f.payWindows.map((w) => `${w.from}–${w.to}`).join(" y ")}` : ""
                              }`}
                        </td>
                        <td className="px-3 py-2.5 whitespace-nowrap">{next?.due ? day(next.due) : <span className="text-muted-foreground">Sin días</span>}</td>
                        <td className="px-3 py-2.5 text-right font-mono tabular-nums whitespace-nowrap">
                          {next ? <PayrollValue value={money(next.net)} /> : "—"}
                        </td>
                        <td className="px-3 py-2.5 text-right font-mono tabular-nums whitespace-nowrap">
                          <PayrollValue value={money(d.monthlyNet)} />
                        </td>
                        <td className="px-4 py-2.5 text-right font-mono tabular-nums whitespace-nowrap">
                          {prima ? <PayrollValue value={money(prima.amount)} /> : <span className="text-xs text-muted-foreground">No aplica</span>}
                        </td>
                        <td className="px-4 py-2.5 text-right">
                          {f.startDate && f.startDate.slice(0, 7) > period ? (
                            <span className="text-xs text-muted-foreground">Ingresa {day(f.startDate)}</span>
                          ) : (
                            <PayConfirmButtons
                              userId={u.id}
                              period={period}
                              payments={splitBonus(
                                payParts(f.paymentFrequency).map((p, i) => ({
                                  ...p,
                                  amount: d.payments[i]?.net ?? Math.round(d.monthlyNet / payParts(f.paymentFrequency).length),
                                })),
                                d.payments.length ? (f.bonus ?? 0) : 0,
                              )}
                              confirmed={confirmations}
                              readOnly={!isHr(me)}
                            />
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                <p className="border-t border-border px-4 py-2.5 text-xs text-muted-foreground">
                  Confirma cada pago cuando se haga: Finanzas solo resta la nómina del mes que ya se confirmó como pagada.
                  Neto = lo que se consigna, después de salud y pensión de la persona. Sin retención en la fuente. Abre cada ficha para
                  ver el detalle, cesantías, intereses y la liquidación.
                </p>
              </CardContent>
            </Card>
          ) : null}
        </div>

        <aside className="flex flex-col gap-4">
          <Card className="gap-2 p-4">
            <p className="text-sm font-medium">Parámetros de nómina {payroll.year}</p>
            <PayrollParamsForm params={payroll} canEdit={isHr(me)} />
          </Card>
          {canSeePay ? (
            <Card className="p-4">
              <SalarySimulator params={payroll} />
            </Card>
          ) : null}
          <SideList icon={Plane} title="Fuera hoy y próximos 14 días" empty="Todo el equipo disponible.">
            {offToday.map((u) => (
              <Row key={u.id} who={u} text={`${ABSENCE_LABEL[u.away!.kind]} hasta ${day(u.away!.until)}`} />
            ))}
            {offSoon.map((a) => {
              const u = userById(a.userId);
              return u ? <Row key={a.id} who={u} text={`${ABSENCE_LABEL[a.kind]} desde ${day(a.startOn)}`} /> : null;
            })}
          </SideList>
          <SideList icon={CalendarClock} title="Contratos por vencer" empty="Ninguno en los próximos 60 días.">
            {expiring.map((f) => {
              const u = userById(f.userId);
              return u ? <Row key={f.userId} who={u} text={`${CONTRACT_LABEL[f.contractType]} · vence ${day(f.endDate!)}`} /> : null;
            })}
          </SideList>
          <SideList icon={Cake} title="Cumpleaños del mes" empty="Ninguno este mes.">
            {birthdays.map((f) => {
              const u = userById(f.userId);
              return u ? <Row key={f.userId} who={u} text={day(f.birthDate!)} /> : null;
            })}
          </SideList>
          <SideList icon={PartyPopper} title="Aniversarios del mes" empty="Ninguno este mes.">
            {anniversaries.map((f) => {
              const u = userById(f.userId);
              return u ? (
                <Row key={f.userId} who={u} text={`${Number(today.slice(0, 4)) - Number(f.startDate!.slice(0, 4))} año(s) · ${day(f.startDate!)}`} />
              ) : null;
            })}
          </SideList>
        </aside>
      </div>
    </PayrollVisibilityProvider>
  );
}

function SideList({ icon: Icon, title, empty, children }: { icon: typeof Users; title: string; empty: string; children: React.ReactNode }) {
  const items = (Array.isArray(children) ? children.flat() : [children]).filter(Boolean);
  return (
    <Card className="gap-2 p-4 text-sm">
      <p className="flex items-center gap-1.5 font-medium">
        <Icon className="size-4 text-muted-foreground" /> {title}
      </p>
      {items.length ? <ul className="flex flex-col gap-2">{items}</ul> : <p className="text-xs text-muted-foreground">{empty}</p>}
    </Card>
  );
}

function Row({ who, text }: { who: { id: string; name: string; color: string; avatarUrl?: string | null }; text: string }) {
  return (
    <li>
      <Link href={`/work/hr/${who.id}`} className="flex items-center gap-2 hover:text-primary">
        <PersonAvatar person={who} size="xs" />
        <span className="min-w-0 flex-1 truncate">{who.name}</span>
        <span className="shrink-0 text-xs text-muted-foreground">{text}</span>
      </Link>
    </li>
  );
}
