import "server-only";
import { createClient } from "@/lib/work/supabase/server";

export type PortalPlan = {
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

export async function getPortalImplementationPlans(clientId: string) {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("work_implementation_plan_balance", { target_client: clientId });
  return { plans: (data ?? []) as PortalPlan[], unavailable: Boolean(error) };
}

export function portalPlanPeriod(now = new Date()) {
  const timeZone = "America/Bogota";
  return {
    month: new Intl.DateTimeFormat("es-CO", { month: "long", year: "numeric", timeZone }).format(now),
    today: new Intl.DateTimeFormat("en-CA", { timeZone }).format(now),
  };
}

export function portalPlanUsage(item: PortalPlan, today: string) {
  const used = Math.round(item.used_seconds / 60);
  const totalUsed = Math.round(item.period_used_seconds / 60);
  const periodRemaining = item.period_minutes === null ? null : item.period_minutes - totalUsed;
  const active = !item.starts_on || !item.ends_on || (today >= item.starts_on && today <= item.ends_on);
  const monthlyRemaining = item.monthly_minutes - used;
  const available = active ? Math.max(0, Math.min(monthlyRemaining, periodRemaining ?? monthlyRemaining)) : 0;
  return { used, totalUsed, periodRemaining, active, monthlyRemaining, available };
}
