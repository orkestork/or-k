import { timingSafeEqual } from "node:crypto";
import { runMeetingJob } from "@/lib/work/meeting-job";

export const maxDuration = 120;

export async function GET(request: Request) {
  const secret = process.env.MEETINGS_WORKER_SECRET?.trim();
  const authorization = Buffer.from(request.headers.get("authorization") ?? "");
  if (!secret) return new Response(null, { status: 503 });
  const expected = Buffer.from("Bearer " + secret);
  if (authorization.length !== expected.length || !timingSafeEqual(authorization, expected)) {
    return new Response(null, { status: 401 });
  }
  const processed = await runMeetingJob();
  return Response.json({ processed }, { headers: { "Cache-Control": "no-store" } });
}
