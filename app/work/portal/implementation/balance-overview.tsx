import Image from "next/image";
import Link from "next/link";
import { ArrowUpRight } from "lucide-react";
import { implementationDate, implementationDuration } from "@/lib/work/implementation";
import { portalPlanPeriod, portalPlanUsage, type PortalPlan } from "./plan-data";

export function ImplementationBalanceOverview({ plans, linked = true }: { plans: PortalPlan[]; linked?: boolean }) {
  const { month, today } = portalPlanPeriod();

  return <section aria-label="Tus horas de implementación" className="space-y-4">
    {plans.map((plan) => {
      const { used, periodRemaining, available, active, monthlyRemaining } = portalPlanUsage(plan, today);
      const barValue = Math.min(used, plan.monthly_minutes);
      return <article key={plan.id} className="overflow-hidden border border-[#0B0710]">
        <div className="bg-[#0B0710] px-5 py-6 text-[#E9E1D6] sm:px-8 sm:py-8">
          <div className="flex flex-wrap items-start justify-between gap-x-8 gap-y-4">
            <div>
              <p className="mb-3 flex items-center gap-2 text-xs font-semibold uppercase tracking-[.17em] text-[#E9E1D6]/80">
                <span aria-hidden className="h-px w-5 bg-[#E3262F]" /> {month}
              </p>
              <h2 className="font-display text-3xl uppercase leading-none sm:text-5xl">{plan.name.replace(/\.$/, "")}.</h2>
            </div>
            <Image src="/assets/brand/ork-logo-papel.svg" alt="O R-K" width={112} height={28} className="mt-1 h-auto w-24 sm:w-28" />
          </div>
        </div>
        <div className="bg-[#E9E1D6] px-5 py-5 text-[#0B0710] sm:px-8 sm:py-6">
          <dl className={`grid gap-x-6 gap-y-4 sm:grid-cols-2 ${periodRemaining === null ? "" : "lg:grid-cols-3"}`}>
            <div>
              <dt className="text-sm font-medium">Consumidas este mes</dt>
              <dd className="mt-1 font-display text-4xl leading-none tabular-nums sm:text-5xl">{implementationDuration(used)}</dd>
            </div>
            <div>
              <dt className="text-sm font-medium">Disponibles este mes</dt>
              <dd className="mt-1 font-display text-4xl leading-none text-[#4B1F8C] tabular-nums sm:text-5xl">{implementationDuration(available)}</dd>
            </div>
            {periodRemaining !== null && <div>
              <dt className="text-sm font-medium">Restantes del plan</dt>
              <dd className="mt-1 font-display text-4xl leading-none tabular-nums sm:text-5xl">{implementationDuration(Math.max(0, periodRemaining))}</dd>
              <p className="mt-1 text-xs text-[#48414D]">De {implementationDuration(plan.period_minutes ?? 0)} totales</p>
            </div>}
          </dl>
          <div role="progressbar" aria-label="Horas consumidas del tope mensual" aria-valuenow={barValue} aria-valuemax={plan.monthly_minutes}
            aria-valuetext={`${implementationDuration(used)} consumidas de ${implementationDuration(plan.monthly_minutes)}`}
            className="mt-5 h-1 overflow-hidden bg-[#0B0710]/15">
            <div className="h-1 bg-[#4B1F8C]" style={{ width: `${barValue / plan.monthly_minutes * 100}%` }} />
          </div>
          <div className="mt-3 flex flex-wrap items-end justify-between gap-3">
            <div className="space-y-1 text-xs text-[#48414D]">
              <p>Tope mensual de {implementationDuration(plan.monthly_minutes)}
                {monthlyRemaining < 0 && <> · {implementationDuration(-monthlyRemaining)} de exceso mensual</>}
                {periodRemaining !== null && periodRemaining < 0 && <> · {implementationDuration(-periodRemaining)} de exceso del plan</>}
                {!active && <> · {plan.starts_on && today < plan.starts_on ? "Por iniciar" : "Finalizado"}</>}
              </p>
              {plan.starts_on && plan.ends_on && <p>Plan del {implementationDate(plan.starts_on)} al {implementationDate(plan.ends_on)}</p>}
            </div>
            {linked && <Link href="/work/portal/implementation" className="inline-flex items-center gap-1.5 border-b border-[#4B1F8C] pb-0.5 text-sm font-semibold text-[#4B1F8C] hover:text-[#0B0710]">
              Ver historial y actas <ArrowUpRight aria-hidden className="size-4" />
            </Link>}
          </div>
        </div>
      </article>;
    })}
  </section>;
}
