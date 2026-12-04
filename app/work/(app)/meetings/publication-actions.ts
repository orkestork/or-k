"use server";

import { revalidatePath } from "next/cache";
import { meetingSession, meetingsPath } from "@/lib/work/meetings";
import { implementationPath } from "@/lib/work/implementation";

export async function saveImplementationPublication(
  kind: "meeting" | "assignment", id: string, _previous: { message: string; error: boolean } | null, form: FormData,
) {
  const failure = (message: string) => ({ message, error: true });
  const session = await meetingSession();
  if (!session?.canDelete) return failure("Solo un administrador puede publicar resultados.");
  if (!/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(id)) return failure("El resultado no está disponible.");

  const field = (key: string) => String(form.get(key) ?? "").trim();
  const lines = (key: string) => field(key).split(/\r?\n/).map((item) => item.trim()).filter(Boolean);
  const title = field("title");
  const summary = field("summary");
  const tasks = lines("responsibilities");
  const refs = lines("references");
  const teamTasks = lines("teamResponsibilities");
  const jointTasks = lines("jointResponsibilities");
  const unpublish = form.get("unpublish") === "1";
  if (!unpublish && (!title || title.length > 160 || !summary || summary.length > 8000 ||
    tasks.length > 20 || teamTasks.length + jointTasks.length > 40 || [...tasks, ...teamTasks, ...jointTasks].some((item) => item.length > 500) ||
    refs.length > 12 || refs.some((url) => url.length > 2000 || !/^https?:\/\//i.test(url) || !URL.canParse(url)))) {
    return failure("Revisa el título, el resumen, las responsabilidades y los enlaces de material.");
  }

  const { error } = await session.supabase.rpc("work_publish_implementation_followup", {
    source_kind: kind, source_id: id, public_title: title, public_summary: summary, tasks, refs, unpublish,
    team_tasks: teamTasks, joint_tasks: jointTasks,
  });
  if (error) return failure(error.code === "22023" ? error.message : "No se pudo actualizar el portal del cliente.");
  revalidatePath(kind === "meeting" ? meetingsPath + "/" + id : implementationPath);
  revalidatePath("/work/portal/implementation");
  revalidatePath("/work/portal/followup");
  revalidatePath("/work/clients/[id]/followup", "page");
  return { message: unpublish ? "Retirado del portal." : "Publicado en el portal del cliente.", error: false };
}
