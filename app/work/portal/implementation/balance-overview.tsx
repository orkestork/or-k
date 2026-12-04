import Link from "next/link";
import { ArrowUpRight } from "lucide-react";
import { implementationDate, implementationDuration } from "@/lib/work/implementation";
import { portalPlanPeriod, portalPlanUsage, type PortalPlan } from "./plan-data";

export function ImplementationBalanceOverview({ plans }: { plans: PortalPlan[] }) {
  const { month, today } = portalPlanPeriod();

  return <section aria-labelledby="portal-implementation-hours" className="space-y-3">
    <div className="flex flex-wrap items-center justify-between gap-2">
      <h2 id="portal-implementation-hours" className="text-xl font-semibold tracking-tight">Tus horas de implementación</h2>
      <Link href="/work/portal/implementation" className="inline-flex items-center gap-1.5 text-sm font-medium text-primary hover:underline">
        Ver historial y actas <ArrowUpRight aria-hidden className="size-4" />
      </Link>
    </div>
    {plans.map((plan) => {
      const { used, periodRemaining, available, active, monthlyRemaining } = portalPlanUsage(plan, today);
      const barValue = Math.min(used, plan.monthly_minutes);
      return <article key={plan.id} className="overflow-hidden rounded-2xl border border-[#492681] bg-[radial-gradient(ellipse_at_top_right,#422079_0%,#251243_42%,#150b25_78%)] p-5 text-white shadow-sm sm:p-7">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div>
            <p className="text-sm capitalize text-[#ded0ff]">{month}</p>
            <h3 className="mt-1 text-xl font-semibold">{plan.name}</h3>
          </div>
          {plan.starts_on && plan.ends_on && <p className="text-xs text-[#ded0ff]">{implementationDate(plan.starts_on)} – {implementationDate(plan.ends_on)}</p>}
        </div>
        <dl className={`my-6 grid gap-x-6 gap-y-5 border-y border-white/20 py-5 sm:grid-cols-2 ${periodRemaining === null ? "" : "lg:grid-cols-3"}`}>
          <div>
            <dt className="text-sm text-[#ded0ff]">Consumidas este mes</dt>
            <dd className="mt-1 text-4xl font-semibold tracking-tight tabular-nums sm:text-5xl">{implementationDuration(used)}</dd>
          </div>
          <div>
            <dt className="text-sm text-[#ded0ff]">Disponibles este mes</dt>
            <dd className="mt-1 text-4xl font-semibold tracking-tight text-[#e3d3ff] tabular-nums sm:text-5xl">{implementationDuration(available)}</dd>
          </div>
          {periodRemaining !== null && <div>
            <dt className="text-sm text-[#ded0ff]">Restantes del plan</dt>
            <dd className="mt-1 text-4xl font-semibold tracking-tight tabular-nums sm:text-5xl">{implementationDuration(Math.max(0, periodRemaining))}</dd>
            <p className="mt-1 text-xs text-[#ded0ff]">De {implementationDuration(plan.period_minutes ?? 0)} totales</p>
          </div>}
        </dl>
        <div role="progressbar" aria-label="Horas consumidas del tope mensual" aria-valuenow={barValue} aria-valuemax={plan.monthly_minutes}
          aria-valuetext={`${implementationDuration(used)} consumidas de ${implementationDuration(plan.monthly_minutes)}`}
          className="h-2 overflow-hidden rounded-full bg-white/20">
          <div className="h-full rounded-full bg-[#c3a3ff]" style={{ width: `${barValue / plan.monthly_minutes * 100}%` }} />
        </div>
        <p className="mt-2 text-xs text-[#ded0ff]">
          Tope mensual de {implementationDuration(plan.monthly_minutes)}
          {monthlyRemaining < 0 && <> · {implementationDuration(-monthlyRemaining)} de exceso mensual</>}
          {periodRemaining !== null && periodRemaining < 0 && <> · {implementationDuration(-periodRemaining)} de exceso del plan</>}
          {!active && <> · {plan.starts_on && today < plan.starts_on ? "Por iniciar" : "Finalizado"}</>}
        </p>
      </article>;
    })}
  </section>;
}
