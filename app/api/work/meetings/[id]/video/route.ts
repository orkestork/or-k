import { getCurrentUser } from "@/lib/work/auth/session";
import { createClient } from "@/lib/work/supabase/server";
import { videoRoomConfig, videoRoomToken } from "@/lib/work/video-room";

export async function POST(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const reply = (body: object, status = 200) => Response.json(body, { status, headers: { "Cache-Control": "private, no-store" } });
  const [{ id }, user] = await Promise.all([params, getCurrentUser()]);
  if (!user?.active) return reply({ error: "Inicia sesión para entrar a la llamada." }, 401);
  if (!/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(id)) return reply({ error: "Sala no disponible." }, 404);

  const db = await createClient();
  const { data, error } = user.role === "client"
    ? await db.rpc("work_portal_video_meetings", { target_meeting: id }).maybeSingle()
    : await db.from("work_meetings").select("id,started_at").eq("id", id)
      .eq("internal_video", true).is("ended_at", null).maybeSingle();
  if (error || !data) return reply({ error: "Sala no disponible." }, 404);
  if (!(data as { started_at: string | null }).started_at) return reply({ error: "La llamada abre cuando el anfitrión inicia la reunión." }, 409);

  const config = videoRoomConfig();
  if (!config) return reply({ error: "El servidor de videollamadas de O R-K aún no está configurado." }, 503);
  return reply({ url: config.url, token: await videoRoomToken(config, id, user.id, user.name) });
}
