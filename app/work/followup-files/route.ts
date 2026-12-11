import { NextResponse, type NextRequest } from "next/server";
import { getCurrentUser } from "@/lib/work/auth/session";
import { createClient } from "@/lib/work/supabase/server";
import { commitmentFilesBucket } from "@/lib/work/implementation-followup";

// Hands out a short-lived download link for a document left on a commitment.
// Storage policies decide who may read it: the client itself or staff who see that client.
export async function GET(request: NextRequest) {
  const id = request.nextUrl.searchParams.get("file");
  if (!id || !/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(id)) return new Response(null, { status: 404 });
  const user = await getCurrentUser();
  if (!user?.active) return new Response(null, { status: 404 });

  const supabase = await createClient();
  const { data: row } = await supabase.rpc("work_commitment_file", { target_file: id }).maybeSingle<{ path: string; name: string }>();
  if (!row) return new Response(null, { status: 404 });
  const { data: signed } = await supabase.storage.from(commitmentFilesBucket).createSignedUrl(row.path, 60, { download: row.name });
  if (!signed) return new Response(null, { status: 404 });
  return NextResponse.redirect(signed.signedUrl, { headers: { "Cache-Control": "private, no-store" } });
}
