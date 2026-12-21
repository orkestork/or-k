"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import type {
  Absence,
  ClientBilling,
  HrDocument,
  HrProfile,
  AdjustmentTarget,
  Automation,
  Recurrence,
  AssetItem,
  CalendarEvent,
  Project,
  Request,
  RoleSlug,
  WorkUserRecord,
  WorkflowState,
} from "@/types/work/domain";
import {
  saveClientBilling,
  deleteExpense,
  deleteIncome,
  deleteRecurringCost,
  deleteApp,
  deleteAppPlan,
  saveApp,
  saveAppPlan,
  saveAppSubscribers,
  saveBudget,
  saveExpense,
  saveIncome,
  saveRecurringCost,
  type FinIncome,
  addHrDocument,
  decideAbsence,
  deleteHrDocument,
  saveHrProfile,
  savePayrollParams,
  deleteAbsence,
  saveAbsence,
  addTimeEntry,
  clientCreateRequest,
  createProjectFromTemplate,
  deleteAutomation,
  deleteClientDoc,
  deleteClientRecord,
  deleteRecurrence,
  deleteTemplate,
  deleteTimeEntry,
  saveAutomation,
  saveClientDoc,
  saveProjectAsTemplate,
  saveRecurrence,
  searchAll,
  setAutomationActive,
  updateRequestDates,
  updateRequestSchedule,
  addAsset,
  addComment,
  addMarker,
  addRequestFiles,
  addSubtask,
  addVersion,
  advanceRequest,
  clientDecide,
  assignRequest,
  createCalendarEvent,
  createClientRecord,
  createProjectRecord,
  createRequest,
  decideApproval,
  deleteAsset,
  deleteMinute,
  deleteRequest,
  deleteRequestFile,
  deleteSubtask,
  getMe,
  isAdmin,
  markAllNotificationsRead,
  markNotificationRead,
  registerAdjustment,
  saveCopy,
  saveMinute,
  toggleAgreement,
  setApprover,
  setMarkerResolved,
  setVersionShared,
  setRequestState,
  updateClientRecord,
  setClientActive,
  updateRequest,
  updateSubtask,
  updateProfile,
  updateProjectRecord,
  type ClientInput,
  type MinuteInput,
  type NewRequestInput,
  type ProjectInput,
  deletePayConfirmation,
  savePayConfirmation,
  saveCashCount,
  deleteCashCount,
} from "@/lib/work/data";
import { adminConfigured, createAdminClient } from "@/lib/work/supabase/admin";
import type { PayrollParams } from "@/lib/work/payroll";
import { editsFinance, isHr, managesOperation } from "@/lib/work/people";
import type { AppPlan, FinApp, Recurring } from "@/lib/work/finance";
import { createClient } from "@/lib/work/supabase/server";

export type FormState = { error: string | null; ok?: boolean; id?: string };

function revalidateRequest(id: string) {
  revalidatePath(`/work/requests/${id}`);
  revalidatePath("/work/requests");
  revalidatePath("/work/workflow");
  revalidatePath("/work/home");
  revalidatePath("/work/approvals");
  revalidatePath("/work/team");
  revalidatePath("/work/inbox");
}

const text = (fd: FormData, key: string) => String(fd.get(key) ?? "").trim();
const list = (fd: FormData, key: string) => fd.getAll(key).map(String).filter(Boolean);
const message = (e: unknown) => (e instanceof Error ? e.message : "Algo salió mal");

/* ------------------------------------------------------------ requests --- */

export async function advanceRequestAction(id: string) {
  await advanceRequest(id);
  revalidateRequest(id);
}

export async function setRequestStateAction(id: string, state: WorkflowState) {
  await setRequestState(id, state);
  revalidateRequest(id);
}

export async function decideApprovalAction(
  id: string,
  decision: "approved" | "changes_requested",
  note: string,
  reviewedVersionId?: string | null,
  reviewedStage?: WorkflowState,
) {
  if (decision !== "approved" && decision !== "changes_requested") throw new Error("Decisión inválida.");
  if (decision === "changes_requested" && !note.trim()) throw new Error("Escribe qué debe cambiar.");
  await decideApproval(id, decision, note.trim(), reviewedVersionId, reviewedStage);
  revalidateRequest(id);
}

export async function addCommentAction(id: string, body: string, visibleToClient = false) {
  await addComment(id, body, visibleToClient);
  revalidateRequest(id);
  revalidatePath(`/work/portal/${id}`);
}

export async function addMarkerAction(input: {
  requestId: string;
  versionId: string | null;
  x: number;
  y: number;
  body: string;
}) {
  if (!input.body.trim()) throw new Error("Escribe el comentario de la marca");
  await addMarker(input);
  revalidateRequest(input.requestId);
  revalidatePath(`/work/portal/${input.requestId}`);
}

export async function addRequestFilesAction(
  requestId: string,
  files: { name: string; size: number; storagePath: string }[],
) {
  await addRequestFiles(requestId, files);
  revalidateRequest(requestId);
  revalidatePath(`/work/portal/${requestId}`);
}

export async function deleteRequestFileAction(requestId: string, fileId: string) {
  await deleteRequestFile(fileId);
  revalidateRequest(requestId);
  revalidatePath(`/work/portal/${requestId}`);
}

export async function saveMinuteAction(requestId: string, minuteId: string | null, input: MinuteInput) {
  if (!input.title.trim()) throw new Error("El acta necesita un título");
  if (!input.heldOn) throw new Error("Indica la fecha de la reunión");
  await saveMinute(requestId, minuteId, input);
  revalidateRequest(requestId);
  revalidatePath(`/work/portal/${requestId}`);
}

export async function deleteMinuteAction(requestId: string, minuteId: string) {
  await deleteMinute(minuteId);
  revalidateRequest(requestId);
  revalidatePath(`/work/portal/${requestId}`);
}

export async function toggleAgreementAction(requestId: string, minuteId: string, index: number, done: boolean) {
  await toggleAgreement(minuteId, index, done);
  revalidateRequest(requestId);
}

export async function addSubtaskAction(
  requestId: string,
  input: { title: string; assigneeId: string | null; dueOn: string | null },
) {
  if (!input.title.trim()) throw new Error("Escribe la subtarea");
  await addSubtask(requestId, input);
  revalidateRequest(requestId);
  revalidatePath("/work/team");
}

export async function updateSubtaskAction(
  requestId: string,
  subtaskId: string,
  patch: Partial<{ title: string; assigneeId: string | null; dueOn: string | null; done: boolean }>,
) {
  await updateSubtask(requestId, subtaskId, patch);
  revalidateRequest(requestId);
  revalidatePath("/work/team");
}

export async function deleteSubtaskAction(requestId: string, subtaskId: string) {
  await deleteSubtask(subtaskId);
  revalidateRequest(requestId);
  revalidatePath("/work/team");
}

export async function setVersionSharedAction(requestId: string, versionId: string, shared: boolean) {
  await setVersionShared(requestId, versionId, shared);
  revalidateRequest(requestId);
  revalidatePath(`/work/portal/${requestId}`);
  revalidatePath("/work/portal");
}

export async function setMarkerResolvedAction(requestId: string, markerId: string, resolved: boolean) {
  await setMarkerResolved(markerId, resolved);
  revalidateRequest(requestId);
  revalidatePath(`/work/portal/${requestId}`);
}

export async function clientDecideAction(
  id: string,
  decision: "approved" | "changes_requested",
  note: string,
) {
  await clientDecide(id, decision, note);
  revalidatePath("/work/portal");
  revalidatePath(`/work/portal/${id}`);
  revalidateRequest(id);
}

export async function addVersionAction(
  id: string,
  fileName: string,
  note: string,
  storagePath?: string | null,
) {
  await addVersion(id, fileName, note, storagePath);
  revalidateRequest(id);
}

export async function registerAdjustmentAction(
  id: string,
  target: AdjustmentTarget,
  comment: string,
) {
  await registerAdjustment(id, target, comment);
  revalidateRequest(id);
}

export async function saveCopyAction(id: string, copy: Omit<Request["copy"], "drafts">) {
  await saveCopy(id, copy);
  revalidateRequest(id);
}

export async function setApproverAction(id: string, approverId: string | null) {
  await setApprover(id, approverId);
  revalidateRequest(id);
}

export async function assignRequestAction(id: string, peopleIds: string[]) {
  await assignRequest(id, peopleIds);
  revalidateRequest(id);
  revalidatePath("/work/team");
}

function requestInput(formData: FormData): NewRequestInput {
  return {
    projectId: text(formData, "projectId"),
    campaign: text(formData, "campaign"),
    title: text(formData, "title"),
    objective: text(formData, "objective"),
    audience: text(formData, "audience"),
    mainMessage: text(formData, "mainMessage"),
    cta: text(formData, "cta"),
    deliverables: text(formData, "deliverables"),
    formats: text(formData, "formats"),
    channels: text(formData, "channels"),
    references: text(formData, "references"),
    deadline: text(formData, "deadline"),
    priority: (text(formData, "priority") || "medium") as NewRequestInput["priority"],
    assigneeId: text(formData, "assigneeId") || null,
    collaboratorIds: list(formData, "collaboratorIds"),
    roundsIncluded: Number(formData.get("roundsIncluded") ?? 2),
    observations: text(formData, "observations"),
    startOn: text(formData, "startOn") || undefined,
    dependsOn: list(formData, "dependsOn"),
    approverId: text(formData, "approverId") || null,
  };
}

/**
 * Creates a request plus its initial subtasks and returns the new id, so the
 * form can upload attachments to requests/<id>/ before opening it.
 */
export async function createRequestWithSubtasksAction(
  formData: FormData,
  subtasks: { title: string; assigneeId: string | null; dueOn: string | null }[],
): Promise<{ id: string } | { error: string }> {
  const input = requestInput(formData);
  if (!input.projectId) return { error: "Elige un proyecto." };
  if (!input.title) return { error: "Escribe un título." };
  try {
    const id = await createRequest(input);
    for (const st of subtasks.filter((s) => s.title.trim())) await addSubtask(id, st);
    revalidatePath("/work/requests");
    revalidatePath("/work/home");
    revalidatePath("/work/workflow");
    revalidatePath("/work/calendar");
    return { id };
  } catch (e) {
    return { error: message(e) };
  }
}

export async function updateRequestAction(formData: FormData) {
  await requireAdmin();
  const id = text(formData, "id");
  const input = requestInput(formData);
  if (!id || !input.projectId || !input.title) redirect(`/work/requests/${id}/edit?error=1`);
  await updateRequest(id, { ...input, state: (text(formData, "state") || undefined) as WorkflowState | undefined });
  revalidateRequest(id);
  revalidatePath("/work/calendar");
  revalidatePath(`/work/portal/${id}`);
  redirect(`/work/requests/${id}`);
}

export async function deleteRequestAction(id: string) {
  await requireAdmin();
  await deleteRequest(id);
  revalidateRequest(id);
  revalidatePath("/work/calendar");
  redirect("/work/requests");
}

/* ------------------------------------------------------------- clients --- */

function clientInput(fd: FormData): ClientInput {
  return {
    name: text(fd, "name"),
    logoText: text(fd, "logoText"),
    accentColor: text(fd, "accentColor"),
    industry: text(fd, "industry"),
    contact: {
      name: text(fd, "contactName"),
      role: text(fd, "contactRole"),
      email: text(fd, "contactEmail"),
      phone: text(fd, "contactPhone"),
    },
    accountManagerId: text(fd, "accountManagerId") || null,
    teamIds: list(fd, "teamIds"),
    legal: {
      legalName: text(fd, "legalName"),
      taxId: text(fd, "taxId"),
      taxRegime: text(fd, "taxRegime"),
      address: text(fd, "address"),
      city: text(fd, "city"),
      country: text(fd, "country"),
      website: text(fd, "website"),
      billingEmail: text(fd, "billingEmail"),
    },
    companies: [...new Set(text(fd, "companies").split(/[\n,]+/).map((c) => c.trim().slice(0, 80)).filter(Boolean))].slice(0, 20),
  };
}

export async function setClientActiveAction(id: string, active: boolean) {
  const me = await getMe();
  if (!managesOperation(me)) throw new Error("No tienes permiso para cambiar el estado del cliente");
  await setClientActive(id, active);
  revalidatePath("/work", "layout");
}

export async function deleteClientAction(id: string, confirmation: string): Promise<FormState> {
  try {
    await deleteClientRecord(id, confirmation);
  } catch (error) {
    return { error: error instanceof Error ? error.message : "No se pudo eliminar el cliente" };
  }
  revalidatePath("/work", "layout");
  redirect("/work/clients");
}

export async function saveClientAction(_prev: FormState, fd: FormData): Promise<FormState> {
  const id = text(fd, "id");
  const input = clientInput(fd);
  if (!input.name) return { error: "El nombre del cliente es obligatorio." };
  const generate = fd.get("billingGenerate") === "on";
  const contractValue = Number(text(fd, "billingValue").replace(/\D/g, "")) || null;
  const firstDueOn = text(fd, "billingFirstDue") || null;
  if (generate && (!contractValue || !firstDueOn)) {
    return { error: "Ingresa el valor del contrato y la fecha de la primera cuota para actualizar el plan." };
  }
  let target: string;
  try {
    if (id) {
      await updateClientRecord(id, input);
      target = id;
    } else {
      target = await createClientRecord(input);
    }
    if (fd.get("billingEnabled") === "1") {
      const split = text(fd, "billingSplit")
        .split(/[,/\s]+/)
        .map(Number)
        .filter((n) => n > 0);
      await saveClientBilling(
        target,
        {
          model: (text(fd, "billingModel") || "project") as ClientBilling["model"],
          paymentMethod: (text(fd, "billingMethod") || "transfer") as ClientBilling["paymentMethod"],
          termsDays: Number(text(fd, "billingTerms") || 30),
          ivaRate: Number(text(fd, "billingIva") || 19),
          withholding: fd.get("billingWithholding") === "on",
          contractValue,
          installments: Number(text(fd, "billingInstallments") || 1),
          installmentFrequency: (text(fd, "billingFrequency") || "monthly") as ClientBilling["installmentFrequency"],
          installmentSplit: split,
          firstDueOn,
          notes: text(fd, "billingNotes"),
        },
        generate,
      );
    }
  } catch (e) {
    return { error: message(e) };
  }
  revalidatePath("/work/finance", "layout");
  revalidatePath("/work/clients");
  revalidatePath(`/work/clients/${target}`);
  redirect(`/work/clients/${target}`);
}

/* ------------------------------------------------------------ projects --- */

export async function saveProjectAction(_prev: FormState, fd: FormData): Promise<FormState> {
  const id = text(fd, "id");
  const input: ProjectInput = {
    clientId: text(fd, "clientId"),
    name: text(fd, "name"),
    brief: text(fd, "brief"),
    status: (text(fd, "status") || "active") as Project["status"],
    startDate: text(fd, "startDate"),
    targetDate: text(fd, "targetDate"),
    leadId: text(fd, "leadId") || null,
    teamIds: list(fd, "teamIds"),
    budgetHours: text(fd, "budgetHours") ? Number(text(fd, "budgetHours")) : null,
  };
  if (!input.clientId || !input.name) return { error: "Cliente y nombre son obligatorios." };
  let target: string;
  try {
    if (id) {
      await updateProjectRecord(id, input);
      target = id;
    } else {
      target = await createProjectRecord(input);
    }
  } catch (e) {
    return { error: message(e) };
  }
  revalidatePath("/work/projects");
  revalidatePath(`/work/clients/${input.clientId}`);
  redirect(`/work/projects/${target}`);
}

/* -------------------------------------------------------------- assets --- */

export async function addAssetAction(input: {
  clientId: string;
  category: AssetItem["category"];
  name: string;
  storagePath?: string | null;
  url?: string | null;
}) {
  await addAsset(input);
  revalidatePath("/work/assets");
  revalidatePath(`/work/clients/${input.clientId}`);
}

export async function deleteAssetAction(id: string, clientId: string) {
  await deleteAsset(id);
  revalidatePath("/work/assets");
  revalidatePath(`/work/clients/${clientId}`);
}

/* ------------------------------------------------------- calendar/inbox --- */

export async function createEventAction(_prev: FormState, fd: FormData): Promise<FormState> {
  const title = text(fd, "title");
  const date = text(fd, "date");
  if (!title || !date) return { error: "Título y fecha son obligatorios." };
  const time = text(fd, "time");
  const location = text(fd, "location");
  const notes = text(fd, "notes");
  const kind = text(fd, "kind") || "meeting";
  const dateTime = new Date(date + "T" + (time || "12:00") + ":00-05:00");
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !Number.isFinite(dateTime.getTime()) ||
    new Date(date + "T12:00:00Z").toISOString().slice(0, 10) !== date ||
    (time && !/^([01]\d|2[0-3]):[0-5]\d$/.test(time)) ||
    !["meeting", "delivery", "publish", "campaign", "deadline"].includes(kind) ||
    title.length > 160 || location.length > 500 || notes.length > 2000) {
    return { error: "Revisa la fecha, la hora y los datos del evento." };
  }
  try {
    await createCalendarEvent({
      title,
      date: dateTime.toISOString(),
      hasTime: Boolean(time),
      location,
      notes,
      kind: kind as CalendarEvent["kind"],
      clientId: text(fd, "clientId") || null,
    });
  } catch (e) {
    return { error: message(e) };
  }
  revalidatePath("/work/calendar");
  return { error: null, ok: true };
}

export async function markReadAction(id: string) {
  // Deadline alerts are derived live, not stored.
  if (id.startsWith("deadline-")) return;
  await markNotificationRead(id);
  revalidatePath("/work", "layout");
}

export async function markAllReadAction() {
  await markAllNotificationsRead();
  revalidatePath("/work", "layout");
}

/* ------------------------------------------------------- team/settings --- */

export async function updateMyProfileAction(_prev: FormState, fd: FormData): Promise<FormState> {
  const me = await getMe();
  if (!me) return { error: "Sesión no válida" };
  try {
    await updateProfile(me.id, {
      name: text(fd, "name"),
      title: text(fd, "title"),
      color: text(fd, "color") || me.color,
    });
  } catch (e) {
    return { error: message(e) };
  }
  revalidatePath("/work", "layout");
  return { error: null, ok: true };
}

/** Sets (or clears) a profile photo. Members change their own; admins anyone's. */
export async function setAvatarAction(userId: string, avatarUrl: string | null) {
  const me = await getMe();
  if (!me) throw new Error("Sesión no válida");
  if (userId !== me.id && !isAdmin(me)) throw new Error("Solo un administrador puede cambiar la foto de otra persona");
  await updateProfile(userId, { avatarUrl });
  revalidatePath("/work", "layout");
}

export async function changePasswordAction(_prev: FormState, fd: FormData): Promise<FormState> {
  const password = String(fd.get("password") ?? "");
  const confirm = String(fd.get("confirm") ?? "");
  if (password.length < 8) return { error: "Mínimo 8 caracteres." };
  if (password !== confirm) return { error: "Las contraseñas no coinciden." };
  const supabase = await createClient();
  const { error } = await supabase.auth.updateUser({ password });
  if (error) return { error: error.message };
  return { error: null, ok: true };
}

async function requireAdmin() {
  const me = await getMe();
  if (!isAdmin(me)) throw new Error("Solo un administrador puede gestionar el equipo");
  return me!;
}

export async function updateMemberAction(
  id: string,
  patch: { role?: RoleSlug; active?: boolean; clientId?: string | null; title?: string; managerId?: string | null; backupId?: string | null },
) {
  await requireAdmin();
  await updateProfile(id, patch);
  revalidatePath("/work/settings");
  revalidatePath("/work/clients", "layout");
  revalidatePath("/work/team");
  revalidatePath(`/work/team/${id}`);
}

/** Super admin only: per-module access overrides for one person. */
export async function updateMemberPermissionsAction(id: string, permissions: WorkUserRecord["permissions"]) {
  const me = await getMe();
  if (me?.role !== "super_admin") throw new Error("Solo el super admin puede cambiar permisos");
  await updateProfile(id, { permissions });
  revalidatePath("/work", "layout");
}

export async function createMemberAction(_prev: FormState, fd: FormData): Promise<FormState> {
  const me = await getMe();
  if (!isAdmin(me) && !isHr(me)) return { error: "Solo administradores o Talento humano pueden crear personas" };
  if (!adminConfigured) {
    return { error: "Falta SUPABASE_SERVICE_ROLE_KEY en .env.local para crear usuarios." };
  }
  const email = text(fd, "email").toLowerCase();
  const password = String(fd.get("password") ?? "");
  const name = text(fd, "name");
  const role = (text(fd, "role") || "designer") as RoleSlug;
  if (!email || !name) return { error: "Nombre y correo son obligatorios." };
  if (password.length < 8) return { error: "La contraseña temporal debe tener mínimo 8 caracteres." };
  if (role === "client" && !text(fd, "clientId")) return { error: "Elige a qué cliente pertenece este usuario." };

  const admin = createAdminClient();
  const { data, error } = await admin.auth.admin.createUser({
    email,
    password,
    email_confirm: true,
    user_metadata: { name, role, title: text(fd, "title") },
    app_metadata: { work_role: role },
  });
  if (error) return { error: error.message };

  // The auth trigger falls back to an inactive client when it can't apply the
  // role, so set the profile explicitly and surface any failure.
  const { error: profileError } = await admin
    .from("profiles")
    .update({
      name,
      title: text(fd, "title"),
      role,
      active: true,
      // Only client users belong to a client account.
      client_id: role === "client" ? text(fd, "clientId") || null : null,
      manager_id: role === "client" ? null : text(fd, "managerId") || null,
      backup_id: role === "client" ? null : text(fd, "backupId") || null,
    })
    .eq("id", data.user.id);
  if (profileError) {
    return {
      error: `Usuario creado, pero no se pudo asignar el rol (${profileError.message}). Corrígelo en su ficha.`,
    };
  }
  revalidatePath("/work/settings");
  revalidatePath("/work/team");
  revalidatePath("/work/clients", "layout");
  return { error: null, ok: true, id: data.user.id };
}

export async function removeMemberAction(id: string) {
  const me = await requireAdmin();
  if (id === me.id) throw new Error("No puedes eliminar tu propia cuenta");
  if (adminConfigured) {
    const { error } = await createAdminClient().auth.admin.deleteUser(id);
    if (error) throw new Error(error.message);
  } else {
    await updateProfile(id, { active: false });
  }
  revalidatePath("/work/settings");
  revalidatePath("/work/team");
  revalidatePath("/work/clients", "layout");
}

/* ======================================================= planning tools === */

export async function updateRequestDatesAction(id: string, startOn: string, deadline: string) {
  await updateRequestDates(id, startOn, deadline);
  revalidateRequest(id);
  revalidatePath("/work/calendar");
  revalidatePath("/work/projects", "layout");
}

export async function updateRequestScheduleAction(
  projectId: string,
  id: string,
  input: { title: string; startOn: string; deadline: string; deliverables: string[]; state: WorkflowState },
) {
  if (!managesOperation(await getMe())) throw new Error("No tienes permiso para editar el cronograma");
  await updateRequestSchedule(id, input);
  revalidateRequest(id);
  revalidatePath("/work/calendar");
  revalidatePath(`/work/projects/${projectId}`);
  revalidatePath("/work/portal", "layout");
}

export async function addTimeEntryAction(input: { requestId: string; minutes: number; workedOn: string; note: string }) {
  await addTimeEntry(input);
  revalidateRequest(input.requestId);
  revalidatePath("/work/projects", "layout");
  revalidatePath("/work/insights");
  revalidatePath("/work/team", "layout");
}

export async function deleteTimeEntryAction(requestId: string, id: string) {
  await deleteTimeEntry(id);
  revalidateRequest(requestId);
  revalidatePath("/work/projects", "layout");
  revalidatePath("/work/insights");
}

export async function saveTemplateAction(projectId: string, name: string, description: string) {
  await saveProjectAsTemplate(projectId, name, description);
  revalidatePath("/work/templates");
}

export async function applyTemplateAction(
  _prev: FormState,
  fd: FormData,
): Promise<FormState> {
  const templateId = text(fd, "templateId");
  const clientId = text(fd, "clientId");
  const startDate = text(fd, "startDate");
  if (!templateId || !clientId || !startDate) return { error: "Elige plantilla, cliente y fecha de inicio." };
  let projectId: string;
  try {
    projectId = await createProjectFromTemplate(templateId, {
      clientId,
      name: text(fd, "name"),
      startDate,
      leadId: text(fd, "leadId") || null,
    });
  } catch (e) {
    return { error: message(e) };
  }
  revalidatePath("/work/projects");
  revalidatePath("/work/requests");
  revalidatePath("/work/workflow");
  revalidatePath("/work/calendar");
  redirect(`/work/projects/${projectId}`);
}

export async function deleteTemplateAction(id: string) {
  await deleteTemplate(id);
  revalidatePath("/work/templates");
}

export async function saveClientDocAction(
  id: string | null,
  input: { clientId: string; title: string; body: string; pinned: boolean; visibleToClient: boolean },
) {
  const docId = await saveClientDoc(id, input);
  revalidatePath(`/work/clients/${input.clientId}`, "layout");
  revalidatePath("/work/portal");
  return docId;
}

export async function deleteClientDocAction(clientId: string, id: string) {
  await deleteClientDoc(id);
  revalidatePath(`/work/clients/${clientId}`, "layout");
  redirect(`/work/clients/${clientId}`);
}

export async function clientCreateRequestAction(_prev: FormState, fd: FormData): Promise<FormState> {
  let id: string;
  try {
    id = await clientCreateRequest({
      projectId: text(fd, "projectId"),
      title: text(fd, "title"),
      description: text(fd, "description"),
      wantedOn: text(fd, "wantedOn") || null,
    });
  } catch (e) {
    return { error: message(e) };
  }
  revalidatePath("/work/portal");
  revalidatePath("/work/requests");
  redirect(`/work/portal/${id}`);
}

export async function saveRecurrenceAction(id: string | null, input: Omit<Recurrence, "id">) {
  if (!input.title.trim()) throw new Error("Escribe el nombre de la tarea");
  await saveRecurrence(id, input);
  revalidatePath(`/work/projects/${input.projectId}`);
}

export async function deleteRecurrenceAction(projectId: string, id: string) {
  await deleteRecurrence(id);
  revalidatePath(`/work/projects/${projectId}`);
}

export async function saveAutomationAction(input: Omit<Automation, "id" | "active">) {
  await requireAdmin();
  await saveAutomation(input);
  revalidatePath("/work/settings");
}

export async function setAutomationActiveAction(id: string, active: boolean) {
  await requireAdmin();
  await setAutomationActive(id, active);
  revalidatePath("/work/settings");
}

export async function deleteAutomationAction(id: string) {
  await requireAdmin();
  await deleteAutomation(id);
  revalidatePath("/work/settings");
}

export async function saveAbsenceAction(input: Omit<Absence, "id" | "status" | "decidedBy">) {
  await saveAbsence(input);
  revalidatePath("/work", "layout");
}

export async function decideAbsenceAction(id: string, decision: "approved" | "rejected") {
  await decideAbsence(id, decision);
  revalidatePath("/work", "layout");
}

export async function savePayrollParamsAction(params: PayrollParams) {
  await savePayrollParams(params);
  revalidatePath("/work/hr", "layout");
}

export async function saveHrProfileAction(profile: HrProfile) {
  await saveHrProfile(profile);
  revalidatePath("/work/hr", "layout");
}

export async function addHrDocumentAction(input: {
  userId: string;
  category: HrDocument["category"];
  name: string;
  size: number;
  storagePath: string;
}) {
  await addHrDocument(input);
  revalidatePath(`/work/hr/${input.userId}`);
}

export async function deleteHrDocumentAction(userId: string, id: string) {
  await deleteHrDocument(id);
  revalidatePath(`/work/hr/${userId}`);
}

export async function deleteAbsenceAction(id: string) {
  await deleteAbsence(id);
  revalidatePath("/work", "layout");
}

export async function searchAction(term: string) {
  return searchAll(term);
}

/* ----------------------------------------------------------- finance --- */

async function requireFinance() {
  const me = await getMe();
  if (!editsFinance(me)) throw new Error("Tu acceso a Finanzas es solo de lectura");
}

const refreshFinance = () => revalidatePath("/work/finance", "layout");

export async function saveAppAction(id: string | null, input: Omit<FinApp, "id">) {
  await requireFinance();
  if (!input.name.trim()) throw new Error("Ponle un nombre a la aplicación");
  await saveApp(id, input);
  refreshFinance();
}

export async function deleteAppAction(id: string) {
  await requireFinance();
  await deleteApp(id);
  refreshFinance();
}

export async function saveAppPlanAction(id: string | null, input: Omit<AppPlan, "id">) {
  await requireFinance();
  if (!input.name.trim()) throw new Error("Ponle un nombre al plan");
  await saveAppPlan(id, input);
  refreshFinance();
}

export async function deleteAppPlanAction(id: string) {
  await requireFinance();
  await deleteAppPlan(id);
  refreshFinance();
}

export async function saveAppSubscribersAction(ym: string, counts: Record<string, number>) {
  await requireFinance();
  if (!/^\d{4}-\d{2}$/.test(ym)) throw new Error("Mes inválido");
  await saveAppSubscribers(ym, counts);
  refreshFinance();
}

export async function saveRecurringCostAction(id: string | null, input: Omit<Recurring, "id">) {
  await requireFinance();
  if (!input.name.trim()) throw new Error("Ponle un nombre al gasto");
  await saveRecurringCost(id, input);
  refreshFinance();
}

export async function deleteRecurringCostAction(id: string) {
  await requireFinance();
  await deleteRecurringCost(id);
  refreshFinance();
}

/** HR (or whoever edits finance) confirms a payroll payment was made, or undoes it. */
export async function confirmPayAction(input: { userId: string; period: string; part: number; amount: number; paidOn: string }) {
  const me = await getMe();
  if (!isHr(me) && !editsFinance(me)) throw new Error("Solo Recursos humanos puede confirmar pagos de nómina");
  if (!/^\d{4}-\d{2}$/.test(input.period) || !/^\d{4}-\d{2}-\d{2}$/.test(input.paidOn)) throw new Error("Fecha inválida");
  if (!(input.amount >= 0)) throw new Error("Valor inválido");
  if (!Number.isInteger(input.part) || input.part < 1 || input.part > 6) throw new Error("Pago inválido");
  await savePayConfirmation(input);
  revalidatePath("/work/hr", "layout");
  refreshFinance();
}

export async function undoPayAction(id: string) {
  const me = await getMe();
  if (!isHr(me) && !editsFinance(me)) throw new Error("Solo Recursos humanos puede confirmar pagos de nómina");
  await deletePayConfirmation(id);
  revalidatePath("/work/hr", "layout");
  refreshFinance();
}

export async function saveCashCountAction(input: { countedOn: string; amount: number; note: string }) {
  await requireFinance();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(input.countedOn)) throw new Error("Fecha inválida");
  if (input.countedOn > new Date().toLocaleDateString("en-CA")) throw new Error("La fecha no puede ser futura");
  if (!Number.isFinite(input.amount)) throw new Error("Escribe el saldo");
  if (input.note.length > 200) throw new Error("La nota es muy larga");
  await saveCashCount(input);
  refreshFinance();
}

export async function deleteCashCountAction(id: string) {
  await requireFinance();
  await deleteCashCount(id);
  refreshFinance();
}

export async function saveExpenseAction(input: Parameters<typeof saveExpense>[0]) {
  await requireFinance();
  if (!(input.amount > 0)) throw new Error("Escribe el valor del gasto");
  await saveExpense(input);
  refreshFinance();
}

export async function deleteExpenseAction(id: string) {
  await requireFinance();
  await deleteExpense(id);
  refreshFinance();
}

export async function saveIncomeAction(id: string | null, input: Omit<FinIncome, "id">) {
  await requireFinance();
  if (!(input.amount > 0)) throw new Error("Escribe el valor");
  if (input.status === "paid" && input.paidOn && !/^\d{4}-\d{2}-\d{2}$/.test(input.paidOn)) throw new Error("Fecha de pago inválida");
  if (input.status === "paid" && input.paidOn && input.paidOn > new Date().toLocaleDateString("en-CA"))
    throw new Error("La fecha de pago no puede ser futura");
  await saveIncome(id, input);
  refreshFinance();
  if (input.clientId) revalidatePath(`/work/clients/${input.clientId}`);
}

export async function deleteIncomeAction(id: string) {
  await requireFinance();
  await deleteIncome(id);
  refreshFinance();
}

export async function saveBudgetAction(year: number, month: number, amounts: Record<string, number>) {
  await requireFinance();
  await saveBudget(year, month, amounts);
  refreshFinance();
}
