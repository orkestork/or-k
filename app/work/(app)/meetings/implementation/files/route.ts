import { NextResponse, type NextRequest } from "next/server";
import { meetingSession } from "@/lib/work/meetings";
import { implementationBucket, type ImplementationTask } from "@/lib/work/implementation";

export async function GET(request: NextRequest) {
  const id = request.nextUrl.searchParams.get("assignment");
  const file = request.nextUrl.searchParams.get("file");
  if (!id || !/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(id) || file === null || !/^[0-7]$/.test(file)) return new Response(null, { status: 404 });

  const session = await meetingSession();
  if (!session) return new Response(null, { status: 404 });

  const { data } = await session.supabase.rpc("work_implementation_task_board", { target_assignment: id });
  const attachment = ((data ?? []) as ImplementationTask[]).find((item) => item.id === id)?.attachments[Number(file)];
  if (!attachment) return new Response(null, { status: 404 });

  const { data: signed } = await session.supabase.storage.from(implementationBucket)
    .createSignedUrl(attachment.path, 60, { download: attachment.name });
  if (!signed) return new Response(null, { status: 404 });
  return NextResponse.redirect(signed.signedUrl, { headers: { "Cache-Control": "private, no-store" } });
}
