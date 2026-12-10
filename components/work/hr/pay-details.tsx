import type { payDetails } from "@/lib/work/payroll";
import { Card } from "@/components/work/ui/card";
import { money } from "@/components/work/hr/labels";
import { cn } from "@/lib/work/utils";

const day = (s: string) => new Date(`${s}T12:00:00`).toLocaleDateString("es", { day: "numeric", month: "short", year: "numeric" });

/** What to pay a person each period, their benefits and what a settlement would cost today. */
export function PayDetails({ details, hasWindows }: { details: NonNullable<ReturnType<typeof payDetails>>; hasWindows: boolean }) {
  const { payments, benefits, settlement, kind, perDelivery, monthlyNet } = details;
  return (
    <>
      <Card className="gap-2 p-4 text-sm">
        <p className="text-muted-foreground">Cuánto se le paga</p>
        {perDelivery ? (
          <>
            <p className="text-2xl font-semibold tabular-nums">{money(monthlyNet)}</p>
            <p className="text-xs text-muted-foreground">por cuenta de cobro, según las entregas</p>
          </>
        ) : (
          payments.map((pm) => (
            <div key={pm.label} className="flex flex-col gap-1 border-t border-border pt-2 first-of-type:border-0 first-of-type:pt-0">
              <div className="flex items-baseline justify-between gap-2">
                <span className="font-medium">{pm.label}</span>
                <span className="font-mono text-base font-semibold tabular-nums">{money(pm.net)}</span>
              </div>
              <p className="text-xs text-muted-foreground">
                {pm.window ? `Se paga ${pm.window}` : "Sin días de pago en la ficha"}
                {pm.due ? ` · próximo a más tardar el ${day(pm.due)}` : ""}
              </p>
              <ul className="flex flex-col gap-0.5 text-xs">
                {pm.lines.map((l) => (
                  <li key={l.label} className="flex justify-between gap-2">
                    <span className="text-muted-foreground">{l.label}</span>
                    <span className={cn("font-mono tabular-nums", l.amount < 0 && "text-tone-warn")}>
                      {l.amount < 0 ? `−${money(-l.amount)}` : money(l.amount)}
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          ))
        )}
        {!perDelivery && payments.length > 1 ? (
          <p className="flex justify-between border-t border-border pt-2 text-xs">
            <span className="text-muted-foreground">Total del mes</span>
            <span className="font-mono tabular-nums">{money(monthlyNet)}</span>
          </p>
        ) : null}
        {!hasWindows && !perDelivery ? (
          <p className="text-[11px] text-muted-foreground">Pon los días de pago en la sección Pago de la ficha para ver la fecha.</p>
        ) : null}
        <p className="text-[11px] text-muted-foreground">
          {kind === "employee"
            ? "Neto a consignar: devengado menos los aportes de la persona. No incluye retención en la fuente, horas extra ni incapacidades."
            : kind === "apprentice"
              ? "El aprendiz SENA no tiene descuentos ni prestaciones."
              : "Contratista: sin prestaciones. Si aplica, descuenta la retención en la fuente de la cuenta de cobro."}
        </p>
      </Card>

      {benefits.length ? (
        <Card className="gap-2 p-4 text-sm">
          <p className="text-muted-foreground">Prestaciones</p>
          <ul className="flex flex-col gap-2.5">
            {benefits.map((b) => (
              <li key={b.label} className="flex flex-col gap-0.5">
                <div className="flex items-baseline justify-between gap-2">
                  <span className="font-medium">{b.label}</span>
                  <span className="font-mono tabular-nums">{money(b.amount)}</span>
                </div>
                <p className="text-xs text-muted-foreground">
                  A más tardar el {day(b.due)} · lleva {money(b.accrued)} a hoy
                </p>
                <p className="text-[11px] text-muted-foreground">{b.note}</p>
              </li>
            ))}
          </ul>
        </Card>
      ) : null}

      {settlement ? (
        <Card className="gap-2 p-4 text-sm">
          <p className="text-muted-foreground">Liquidación si terminara hoy</p>
          <p className="text-2xl font-semibold tabular-nums">{money(settlement.total)}</p>
          <ul className="flex flex-col gap-0.5 text-xs">
            {settlement.lines.map((l) => (
              <li key={l.label} className="flex justify-between gap-2">
                <span className="text-muted-foreground">{l.label}</span>
                <span className="font-mono tabular-nums">{money(l.amount)}</span>
              </li>
            ))}
          </ul>
          <p className="text-[11px] text-muted-foreground">
            Más los días de salario que se deban a la fecha. No incluye indemnización por despido sin justa causa (depende del
            contrato y la causa). Supone pagadas las primas y cesantías de períodos anteriores.
          </p>
        </Card>
      ) : null}
    </>
  );
}
