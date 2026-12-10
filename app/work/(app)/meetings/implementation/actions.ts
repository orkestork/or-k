"use server";

import { revalidatePath } from "next/cache";
import { meetingSession } from "@/lib/work/meetings";
import { adminConfigured, createAdminClient } from "@/lib/work/supabase/admin";
import { implementationPath, maxImplementationFiles, type ImplementationAttachment } from "@/lib/work/implementation";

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
  revalidatePath(implementationPath);
  revalidatePath("/work/workflow");
  revalidatePath("/work/clients/[id]", "page");
}

export async function assignImplementation(draftId: string, form: FormData, files: ImplementationAttachment[]) {
  const session = await meetingSession();
  if (!session?.canDelete) return { error: "Solo un administrador puede asignar trabajo." };
  const title = field(form, "title");
  const instructions = field(form, "instructions");
  const service = field(form, "service");
  const project = field(form, "project");
  const assignee = field(form, "assignee");
  const budget = minutes(form);
  const starts = field(form, "starts");
  const due = field(form, "due");
  const datePattern = /^\d{4}-\d{2}-\d{2}$/;
  const refs = field(form, "references").split(/\r?\n/).map((line) => line.trim()).filter(Boolean);
  const labels = form.getAll("milestoneLabel").map((label) => String(label).trim());
  const dates = form.getAll("milestoneDate").map(String);
  const schedule = labels.map((label, index) => ({ label, date: dates[index] ?? "" }));

  if (!title || title.length > 160 || instructions.length > 4000 || !budget || !isUuid(draftId) ||
    !isUuid(service) || !isUuid(assignee) || (project && !isUuid(project))) {
    return { error: "Revisa el título, el responsable, el servicio y las horas asignadas." };
  }
  if (!datePattern.test(starts) || !datePattern.test(due) || due < starts ||
    schedule.length > 8 || schedule.some(({ label, date }) => !label || label.length > 160 ||
      !datePattern.test(date) || date < starts || date > due)) {
    return { error: "Revisa el inicio, la fecha de entrega y que los hitos estén dentro del cronograma." };
  }
  if (refs.length > 12 || refs.some((url) => url.length > 2000 || !/^https?:\/\//i.test(url) || !URL.canParse(url)) ||
    !Array.isArray(files) || files.length > maxImplementationFiles) {
    return { error: "Adjunta hasta 8 archivos y usa un enlace http o https por línea (máximo 12)." };
  }

  const { data, error } = await session.supabase.rpc("work_create_implementation_brief", {
    draft_id: draftId, target_project: project || null, target_service: service, target_assignee: assignee,
    task_title: title, task_instructions: instructions, budget_minutes: budget,
    planned_start: starts, planned_due: due, refs, schedule, files,
  });
  if (error) return error.code === "22023"
    ? { error: error.message }
    : { error: "No se pudo confirmar la asignación. Intenta de nuevo." };
  refreshImplementation();
  revalidatePath("/work/inbox");
  return { accepted: (data as ImplementationAttachment[]).map(({ path }) => path) };
}

export async function submitImplementation(id: string, _previous: string | null, form: FormData) {
  const session = await meetingSession();
  if (!session || !isUuid(id)) return "La asignación no está disponible.";
  const delivery = field(form, "delivery");
  if (!delivery || delivery.length > 4000) return "Ingresa una nota o enlace de entrega.";

  const { error } = await session.supabase.rpc("work_submit_timed_implementation", {
    target_assignment: id, delivery_note: delivery,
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

export async function changeImplementationTimer(id: string, command: "start" | "pause", expected: string | null) {
  const session = await meetingSession();
  if (!session || !isUuid(id) || (expected && !isUuid(expected))) return "El temporizador no está disponible.";
  const { error } = await session.supabase.rpc("work_change_implementation_timer", {
    target_assignment: id, command, expected_session: expected,
  });
  if (error) return error.code === "22023" ? error.message : "No se pudo actualizar el temporizador.";
  refreshImplementation();
  return null;
}

export async function requestImplementationTime(id: string, requestId: string, form: FormData) {
  const session = await meetingSession();
  if (!session || !isUuid(id) || !isUuid(requestId)) return "La asignación no está disponible.";
  const extra = minutes(form);
  const reason = field(form, "reason");
  if (!extra || !reason || reason.length > 1000) return "Ingresa el tiempo adicional y explica el motivo.";
  const { error } = await session.supabase.rpc("work_request_implementation_time", {
    target_assignment: id, request_id: requestId, extra_minutes: extra, request_reason: reason,
  });
  if (error) return error.code === "22023" ? error.message : "No se pudo solicitar tiempo adicional.";
  refreshImplementation();
  return null;
}

export async function reviewImplementationTime(id: string, requestId: string, approve: boolean) {
  const session = await meetingSession();
  if (!session?.canDelete || !isUuid(id) || !isUuid(requestId)) return "La solicitud no está disponible para revisión.";
  const { error } = await session.supabase.rpc("work_review_implementation_time", {
    target_assignment: id, request_id: requestId, approve,
  });
  if (error) return error.code === "22023" ? error.message : "No se pudo revisar la ampliación.";
  refreshImplementation();
  return null;
}

export async function deleteImplementation(id: string) {
  const session = await meetingSession();
  if (!session?.canDelete || !isUuid(id)) return "Solo un administrador puede eliminar asignaciones.";
  const { data, error } = await session.supabase.rpc("work_delete_implementation_assignment", { target_assignment: id });
  if (error) return error.code === "22023" ? error.message : "No se pudo eliminar la asignación.";
  // The attached files are no longer linked to anything: remove them from storage.
  const paths = ((data ?? []) as { path?: string }[]).map((file) => file.path).filter((path): path is string => Boolean(path));
  if (paths.length && adminConfigured) await createAdminClient().storage.from("work-implementation").remove(paths);
  refreshImplementation();
  revalidatePath("/work/inbox");
  return null;
}
