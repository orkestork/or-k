"use server";

import { revalidatePath } from "next/cache";
import { meetingSession, meetingsPath } from "@/lib/work/meetings";

function field(form: FormData, key: string) {
  return String(form.get(key) ?? "").trim();
}

function minutes(form: FormData) {
  const hours = Number(field(form, "hours"));
  const remainder = Number(field(form, "minutes"));
  const total = hours * 60 + remainder;
  return Number.isInteger(hours) && hours >= 0 && Number.isInteger(remainder) &&
    remainder >= 0 && remainder <= 59 && total >= 1 && total <= 44640 ? total : null;
}

function isUuid(value: string) {
  return /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(value);
}

function refreshImplementation() {
  revalidatePath(meetingsPath + "/implementation");
  revalidatePath("/work/clients/[id]", "page");
}

export async function assignImplementation(_previous: string | null, form: FormData) {
  const session = await meetingSession();
  if (!session?.canDelete) return "Solo un administrador puede asignar trabajo.";
  const title = field(form, "title");
  const instructions = field(form, "instructions");
  const service = field(form, "service");
  const project = field(form, "project");
  const assignee = field(form, "assignee");
  const budget = minutes(form);

  if (!title || title.length > 160 || instructions.length > 4000 || !budget ||
    !isUuid(service) || !isUuid(assignee) || (project && !isUuid(project))) {
    return "Revisa el título, el responsable, el servicio y las horas asignadas.";
  }
  const { error } = await session.supabase.rpc("work_assign_implementation", {
    target_project: project || null, target_service: service, target_assignee: assignee,
    task_title: title, task_instructions: instructions, budget_minutes: budget,
  });
  if (error) return error.code === "22023" ? error.message : "No se pudo asignar el trabajo.";
  refreshImplementation();
  return null;
}

export async function submitImplementation(id: string, _previous: string | null, form: FormData) {
  const session = await meetingSession();
  if (!session || !isUuid(id)) return "La asignación no está disponible.";
  const actual = minutes(form);
  const delivery = field(form, "delivery");
  if (!actual || !delivery || delivery.length > 4000) return "Ingresa las horas utilizadas y una nota o enlace de entrega.";

  const { error } = await session.supabase.rpc("work_submit_implementation", {
    target_assignment: id, actual_minutes: actual, delivery_note: delivery,
  });
  if (error) return error.code === "22023" ? error.message : "No se pudo enviar la entrega.";
  refreshImplementation();
  return null;
}

export async function reviewImplementation(id: string, submittedAt: string, approve: boolean, _previous: string | null, _form: FormData) {
  const session = await meetingSession();
  if (!session?.canDelete || !isUuid(id)) return "La entrega no está disponible para revisión.";

  const { error } = await session.supabase.rpc("work_review_implementation", {
    target_assignment: id, expected_submission: submittedAt, approve,
  });
  if (error) return error.code === "22023" ? error.message : "No se pudo revisar la entrega.";
  refreshImplementation();
  return null;
}
