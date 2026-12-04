import "server-only";
import { generateVAPIDKeys, sendNotification, type PushSubscription } from "web-push";
import { adminConfigured, createAdminClient } from "@/lib/work/supabase/admin";

export const pushDeviceCookie = "ork-push-device";

const pushHosts = new Set([
  "fcm.googleapis.com",
  "updates.push.services.mozilla.com",
  "web.push.apple.com",
]);

export function pushEndpoint(value: unknown): value is string {
  if (typeof value !== "string" || value.length > 1024) return false;
  try {
    const url = new URL(value);
    return url.protocol === "https:" && !url.port && !url.username && !url.password &&
      pushHosts.has(url.hostname) && url.pathname.length > 1;
  } catch {
    return false;
  }
}

function validKey(value: unknown, byteLength: number): value is string {
  return typeof value === "string" && value.length <= 100 && /^[A-Za-z0-9_-]+$/.test(value) &&
    Buffer.from(value, "base64url").length === byteLength;
}

export function readPushSubscription(value: unknown): PushSubscription | null {
  const { endpoint, keys } = (value ?? {}) as Partial<PushSubscription>;
  if (!pushEndpoint(endpoint) || !validKey(keys?.p256dh, 65) || !validKey(keys?.auth, 16)) return null;
  return { endpoint, keys };
}

type Admin = ReturnType<typeof createAdminClient>;
type PushNotice = { body: string; href: string; tag: string; kind?: "assignment" | "meeting" | "deadline" };

const preferenceColumns = {
  assignment: "notify_assignments",
  meeting: "notify_meetings",
  deadline: "notify_deadlines",
} as const;

async function readKeys(db: Admin) {
  const result = await db.from("work_push_keys").select("public_key,private_key").eq("id", true).maybeSingle();
  if (result.error) throw result.error;
  return result.data;
}

export async function enablePushKeys(db: Admin) {
  const existing = await readKeys(db);
  if (existing) return existing.public_key;
  const keys = generateVAPIDKeys();
  const { error } = await db.from("work_push_keys").upsert({
    id: true, public_key: keys.publicKey, private_key: keys.privateKey,
  }, { onConflict: "id", ignoreDuplicates: true });
  if (error) throw error;
  return (await readKeys(db))?.public_key;
}

export async function sendWorkPush(userIds: string[], notice: PushNotice, endpoint?: string) {
  if (!adminConfigured || !userIds.length) return 0;
  try {
    const db = createAdminClient();
    let query = db.from("work_push_subscriptions").select("endpoint,p256dh,auth_secret,user_id").in("user_id", userIds);
    if (notice.kind) query = query.eq(preferenceColumns[notice.kind], true);
    if (endpoint) query = query.eq("endpoint", endpoint);
    const { data, error } = await query;
    if (error) throw error;
    if (!data.length) return 0;
    const keys = await readKeys(db);
    if (!keys) return 0;

    let sent = 0;
    for (let offset = 0; offset < data.length; offset += 10) {
      await Promise.all(data.slice(offset, offset + 10).map(async (row) => {
        if (!pushEndpoint(row.endpoint)) return;
        try {
          await sendNotification({
            endpoint: row.endpoint,
            keys: { auth: row.auth_secret, p256dh: row.p256dh },
          }, JSON.stringify(notice), {
            TTL: 300,
            timeout: 5000,
            vapidDetails: {
              subject: "mailto:contact@or-k.co",
              publicKey: keys.public_key,
              privateKey: keys.private_key,
            },
          });
          sent++;
        } catch (error) {
          const status = typeof error === "object" && error && "statusCode" in error ? error.statusCode : null;
          if (status === 404 || status === 410) {
            await db.from("work_push_subscriptions").delete().eq("endpoint", row.endpoint)
              .eq("user_id", row.user_id).eq("auth_secret", row.auth_secret);
          } else {
            console.error("O R-K push delivery failed", status);
          }
        }
      }));
    }
    return sent;
  } catch {
    console.error("O R-K push could not load subscriptions");
    return 0;
  }
}
