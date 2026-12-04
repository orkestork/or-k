import { cookies } from "next/headers";
import { getCurrentUser } from "@/lib/work/auth/session";
import { adminConfigured, createAdminClient } from "@/lib/work/supabase/admin";
import { enablePushKeys, pushDeviceCookie, pushEndpoint, readPushSubscription, sendWorkPush } from "@/lib/work/web-push";

function response(data: object, status = 200) {
  return Response.json(data, { status, headers: { "Cache-Control": "no-store" } });
}

export async function POST(request: Request) {
  if (request.headers.get("origin") !== new URL(request.url).origin) {
    return response({ error: "No se pudo verificar el origen de la solicitud." }, 403);
  }
  const user = await getCurrentUser();
  if (!user?.active || user.role === "client") {
    return response({ error: "Entra con tu cuenta de O R-K para activar los avisos." }, 401);
  }
  if (!adminConfigured) return response({ error: "El envío push aún no está disponible." }, 503);

  try {
    const { action, subscription, endpoint, preferences } = await request.json();
    const db = createAdminClient();

    if (action === "key") {
      const publicKey = await enablePushKeys(db);
      if (!publicKey) throw new Error("VAPID key unavailable");
      return response({ publicKey });
    }

    if (action === "subscribe") {
      const entry = readPushSubscription(subscription);
      if (!entry) return response({ error: "El navegador no generó una suscripción compatible." }, 400);
      const { error } = await db.from("work_push_subscriptions").upsert({
        endpoint: entry.endpoint, user_id: user.id, p256dh: entry.keys.p256dh, auth_secret: entry.keys.auth,
      });
      if (error) throw error;
      (await cookies()).set(pushDeviceCookie, entry.endpoint, {
        httpOnly: true, secure: new URL(request.url).protocol === "https:", sameSite: "lax", path: "/", maxAge: 60 * 60 * 24 * 365,
      });
      return response({ ok: true });
    }

    if (action === "status" || action === "preferences" || action === "disable") {
      const jar = await cookies();
      const registered = jar.get(pushDeviceCookie)?.value;
      if (!pushEndpoint(registered)) {
        return action === "status" ? response({ enabled: false }) : response({ error: "Activa los avisos en este dispositivo." }, 409);
      }
      const device = () => db.from("work_push_subscriptions");
      if (action === "disable") {
        const { error } = await device().delete().eq("endpoint", registered).eq("user_id", user.id);
        if (error) throw error;
        jar.delete(pushDeviceCookie);
        return response({ enabled: false });
      }
      if (action === "preferences") {
        if (!preferences || typeof preferences.assignments !== "boolean" ||
          typeof preferences.meetings !== "boolean" || typeof preferences.deadlines !== "boolean") {
          return response({ error: "Preferencias inválidas." }, 400);
        }
        const { error } = await device().update({
          notify_assignments: preferences.assignments, notify_meetings: preferences.meetings, notify_deadlines: preferences.deadlines,
        }).eq("endpoint", registered).eq("user_id", user.id);
        if (error) throw error;
      }
      const { data, error } = await device().select("notify_assignments,notify_meetings,notify_deadlines")
        .eq("endpoint", registered).eq("user_id", user.id).maybeSingle();
      if (error) throw error;
      return response(data ? { enabled: true, preferences: {
        assignments: data.notify_assignments, meetings: data.notify_meetings, deadlines: data.notify_deadlines,
      } } : { enabled: false });
    }

    if (action === "test" && pushEndpoint(endpoint)) {
      if ((await cookies()).get(pushDeviceCookie)?.value !== endpoint) {
        return response({ error: "Activa los avisos en este dispositivo antes de probarlos." }, 403);
      }
      const sent = await sendWorkPush([user.id], {
        body: "Prueba de O R-K · Tus avisos push están activos.",
        href: "/work/inbox",
        tag: "ork-push-test",
      }, endpoint);
      return sent ? response({ ok: true }) : response({ error: "El servicio push no aceptó el aviso de prueba." }, 502);
    }
    return response({ error: "Solicitud de notificación inválida." }, 400);
  } catch {
    return response({ error: "No pudimos configurar los avisos push. Inténtalo de nuevo." }, 503);
  }
}
