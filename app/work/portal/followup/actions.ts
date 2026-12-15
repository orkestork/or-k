"use server";

import { revalidatePath } from "next/cache";
import { getCurrentUser } from "@/lib/work/auth/session";
import { createClient } from "@/lib/work/supabase/server";
import { adminConfigured, createAdminClient } from "@/lib/work/supabase/admin";
import { commitmentFilesBucket, followupSides, followupStatuses, type FollowupSide, type FollowupStatus } from "@/lib/work/implementation-followup";

export async function reviewCommitment(publicationId: string, side: FollowupSide, hash: string, from: FollowupStatus, to: FollowupStatus, note = "") {
  const user = await getCurrentUser();
  if (!user?.active || !followupSides.includes(side) || !followupStatuses.includes(from) || !followupStatuses.includes(to) || note.length > 1000 || !/^[a-f0-9]{32}$/i.test(hash) ||
    !/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(publicationId)) {
    return "El compromiso no está disponible.";
  }
  const supabase = await createClient();
  const { error } = await supabase.rpc("work_transition_implementation_commitment", {
    target_publication: publicationId, target_side: side, target_hash: hash, expected_status: from, next_status: to, note,
  });
  if (error) return error.code === "22023" ? error.message : "No se pudo guardar el estado del compromiso.";
  revalidatePath("/work/portal/followup");
  revalidatePath("/work/clients/[id]/followup", "page");
  revalidatePath("/work/meetings");
  return null;
}

const uuid = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;

function refreshFollowup() {
  revalidatePath("/work/portal/followup");
  revalidatePath("/work/clients/[id]/followup", "page");
}

export async function attachCommitmentFile(publicationId: string, hash: string, path: string, name: string) {
  const user = await getCurrentUser();
  if (!user?.active || !uuid.test(publicationId) || !/^[a-f0-9]{32}$/i.test(hash) || name.length > 255) {
    return "No se pudo registrar el documento.";
  }
  const supabase = await createClient();
  const { error } = await supabase.rpc("work_attach_commitment_file", {
    target_publication: publicationId, target_side: "client", target_hash: hash, file_path: path, file_name: name,
  });
  if (error) {
    await supabase.storage.from(commitmentFilesBucket).remove([path]).catch(() => undefined);
    return error.code === "22023" || error.code === "42501" ? error.message : "No se pudo registrar el documento.";
  }
  refreshFollowup();
  return null;
}

export async function removeCommitmentFile(fileId: string) {
  const user = await getCurrentUser();
  if (!user?.active || !uuid.test(fileId)) return "No se pudo eliminar el documento.";
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("work_remove_commitment_file", { target_file: fileId });
  if (error) return error.code === "42501" ? error.message : "No se pudo eliminar el documento.";
  if (typeof data === "string" && adminConfigured) await createAdminClient().storage.from(commitmentFilesBucket).remove([data]);
  refreshFollowup();
  return null;
}

/** O R-K places a task in one of the client's companies; an empty company returns it to automatic. */
export async function setCommitmentCompany(publicationId: string, side: FollowupSide, hash: string, company: string) {
  const user = await getCurrentUser();
  if (!user?.active || user.role === "client" || !followupSides.includes(side) || !uuid.test(publicationId) ||
    !/^[a-f0-9]{32}$/i.test(hash) || company.length > 80) {
    return "No se pudo cambiar la empresa.";
  }
  const supabase = await createClient();
  const { error } = await supabase.rpc("work_set_commitment_company", {
    target_publication: publicationId, target_side: side, target_hash: hash, target_company: company,
  });
  if (error) return error.code === "22023" || error.code === "42501" ? error.message : "No se pudo cambiar la empresa.";
  refreshFollowup();
  return null;
}
