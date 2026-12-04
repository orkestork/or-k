"use server";

import { revalidatePath } from "next/cache";
import { getCurrentUser } from "@/lib/work/auth/session";
import { isAdmin } from "@/lib/work/data";
import { createClient } from "@/lib/work/supabase/server";

export async function saveImplementationHours(clientId: string, serviceId: string | null, _previous: string | null, form: FormData) {
  const user = await getCurrentUser();
  if (!user?.active || !isAdmin(user)) return "Solo un administrador puede asignar horas.";

  const name = String(form.get("name") ?? "").trim();
  const hours = Number(form.get("hours"));
  const minutes = Number(form.get("minutes"));
  const monthly_minutes = hours * 60 + minutes;
  if (!Number.isInteger(hours) || hours < 0 || !Number.isInteger(minutes) || minutes < 0 || minutes > 59 ||
    monthly_minutes < 1 || monthly_minutes > 44640 || (!serviceId && (!name || name.length > 120))) {
    return "Ingresa un servicio y un cupo mensual válido.";
  }

  const supabase = await createClient();
  const table = supabase.from("work_implementation_services");
  const query = serviceId
    ? table.update({ monthly_minutes }).eq("client_id", clientId).eq("id", serviceId)
    : table.insert({ client_id: clientId, name, monthly_minutes });
  const { data, error } = await query.select("id").maybeSingle();
  if (error?.code === "23505") return "Este servicio ya tiene un cupo asignado.";
  if (error || !data) return "No se pudo guardar el cupo mensual.";
  revalidatePath("/work/clients/" + clientId);
  revalidatePath("/work/meetings");
  return "Cupo mensual guardado.";
}
