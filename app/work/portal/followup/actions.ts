"use server";

import { revalidatePath } from "next/cache";
import { getCurrentUser } from "@/lib/work/auth/session";
import { createClient } from "@/lib/work/supabase/server";
import { followupSides, type FollowupSide } from "@/lib/work/implementation-followup";

export async function reviewCommitment(publicationId: string, side: FollowupSide, hash: string, done: boolean) {
  const user = await getCurrentUser();
  if (!user?.active || !followupSides.includes(side) || !/^[a-f0-9]{32}$/i.test(hash) ||
    !/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(publicationId)) {
    return "El compromiso no está disponible.";
  }
  const supabase = await createClient();
  const { error } = await supabase.rpc("work_review_implementation_commitment", {
    target_publication: publicationId, target_side: side, target_hash: hash, resolved: done,
  });
  if (error) return "No se pudo guardar el estado del compromiso.";
  revalidatePath("/work/portal/followup");
  revalidatePath("/work/clients/[id]/followup", "page");
  revalidatePath("/work/meetings");
  return null;
}
