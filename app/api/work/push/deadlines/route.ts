import { timingSafeEqual } from "node:crypto";
import { adminConfigured, createAdminClient } from "@/lib/work/supabase/admin";
import { sendWorkPush } from "@/lib/work/web-push";
import { DEADLINE_MET } from "@/lib/work/workflow";

export const maxDuration = 60;
const dayInBogota = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Bogota" });

export async function GET(request: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret || !adminConfigured) return new Response(null, { status: 503 });
  const correct = Buffer.from("Bearer " + secret);
  const auth = Buffer.from(request.headers.get("authorization") ?? "");
  if (auth.length !== correct.length || !timingSafeEqual(auth, correct)) return new Response(null, { status: 401 });

  const db = createAdminClient();
  const now = new Date();
  const tomorrow = dayInBogota.format(now.getTime() + 86_400_000);
  const end = new Date(tomorrow + "T23:59:59.999-05:00").toISOString();
  const subscriptions = await db.from("work_push_subscriptions")
    .select("user_id,profiles!inner(active,role)").eq("notify_deadlines", true).eq("profiles.active", true).neq("profiles.role", "client");
  if (subscriptions.error) return new Response(null, { status: 503 });
  const subscribers = new Set(subscriptions.data.map((row) => row.user_id));
  if (!subscribers.size) return Response.json({ sent: 0 });

  let sent = 0;
  let failed = 0;
  const pageSize = 100;
  for (let offset = 0; ; offset += pageSize) {
    const rows = await db.from("requests").select("id,deadline,assignee_id,collaborator_ids")
      .not("state", "in", `(${DEADLINE_MET.join(",")})`).gte("deadline", now.toISOString()).lte("deadline", end)
      .order("id").range(offset, offset + pageSize - 1);
    if (rows.error) return new Response(null, { status: 503 });

    for (const task of rows.data) {
      const recipients = new Set<string>([task.assignee_id, ...(task.collaborator_ids ?? [])]);
      await Promise.all([...recipients].filter((id) => subscribers.has(id)).map(async (id) => {
        const delivery = { user_id: id, request_id: task.id, deadline: task.deadline };
        const claim = await db.from("work_push_deadline_deliveries")
          .upsert(delivery, { onConflict: "user_id,request_id,deadline", ignoreDuplicates: true }).select("user_id");
        if (claim.error) {
          failed++;
        } else if (claim.data.length) {
          const count = await sendWorkPush([id], {
            kind: "deadline", body: "Tienes una entrega próxima en O R-K.",
            href: "/work/requests/" + task.id, tag: "deadline:" + task.id,
          });
          if (count) sent += count;
          else {
            failed++;
            await db.from("work_push_deadline_deliveries").delete()
              .eq("user_id", id).eq("request_id", task.id).eq("deadline", task.deadline);
          }
        }
      }));
    }
    if (rows.data.length < pageSize) break;
  }
  return Response.json({ sent, failed });
}
