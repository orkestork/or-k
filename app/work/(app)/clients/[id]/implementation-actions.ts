"use server";

import { revalidatePath } from "next/cache";
import { getCurrentUser } from "@/lib/work/auth/session";
import { isAdmin } from "@/lib/work/data";
import { createClient } from "@/lib/work/supabase/server";

export async function saveImplementationHours(clientId: string, serviceId: string | null, _previous: string | null, form: FormData) {
  const user = await getCurrentUser();
  if (!user?.active || !isAdmin(user)) return "Solo un administrador puede asignar horas.";

  const name = String(form.get("name") ?? "").trim();
  const monthly_minutes = Math.round(Number(form.get("monthlyMaximum")) * 60);
  const monthly_minimum_minutes = Math.round(Number(form.get("monthlyMinimum")) * 60);
  const rawPeriod = String(form.get("periodHours") ?? "").trim();
  const period_minutes = rawPeriod ? Math.round(Number(rawPeriod) * 60) : null;
  const starts_on = String(form.get("startsOn") ?? "") || null;
  const ends_on = String(form.get("endsOn") ?? "") || null;
  if (!(monthly_minutes >= 1 && monthly_minutes <= 44640 &&
    monthly_minimum_minutes >= 0 && monthly_minimum_minutes <= monthly_minutes) ||
    (!serviceId && (!name || name.length > 120))) {
    return "Revisa el servicio y verifica que el mínimo mensual no supere el máximo.";
  }
  if (period_minutes === null ? starts_on || ends_on :
    !(period_minutes >= 1 && period_minutes <= 527040 && starts_on && ends_on && starts_on <= ends_on)) {
    return "Indica el cupo total y las dos fechas del plan.";
  }

  const supabase = await createClient();
  const table = supabase.from("work_implementation_services");
  const plan = { monthly_minutes, monthly_minimum_minutes, period_minutes, starts_on, ends_on };
  const query = serviceId
    ? table.update(plan).eq("client_id", clientId).eq("id", serviceId)
    : table.insert({ ...plan, client_id: clientId, name });
  const { data, error } = await query.select("id").maybeSingle();
  if (error?.code === "23505") return "Este servicio ya tiene un cupo asignado.";
  if (error?.code === "23514") return "El plan puede durar hasta un año. Revisa sus fechas y cupos.";
  if (error || !data) return "No se pudo guardar el plan.";
  revalidatePath("/work/clients/" + clientId);
  revalidatePath("/work/meetings");
  return "Plan guardado.";
}
