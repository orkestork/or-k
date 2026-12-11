import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { getClient } from "@/lib/work/data";
import { meetingSession, meetingsPath } from "@/lib/work/meetings";
import type { CommitmentFile, FollowupItem } from "@/lib/work/implementation-followup";
import { FollowupBoard } from "@/app/work/portal/followup/followup-board";

export const metadata: Metadata = { title: "Seguimiento de implementación · O R-K WORK" };

export default async function ClientFollowup({ params, searchParams }: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ vista?: string }>;
}) {
  const [session, { id }, { vista }] = await Promise.all([meetingSession(), params, searchParams]);
  if (!session) notFound();
  const [client, results, files] = await Promise.all([
    getClient(id),
    session.supabase.rpc("work_implementation_followup_status", { target_client: id }),
    session.supabase.rpc("work_commitment_files", { target_client: id }),
  ]);
  if (!client) notFound();
  const clientPath = "/work/clients/" + id;
  return <div className="mx-auto max-w-6xl space-y-5">
    <Link href={clientPath} className="inline-flex items-center gap-2 text-sm text-primary hover:underline">
      <ArrowLeft aria-hidden className="size-4" /> {client.name}
    </Link>
    <FollowupBoard view={vista} items={(results.data ?? []) as FollowupItem[]}
      files={(files.data ?? []) as CommitmentFile[]} client={client.name}
      path={clientPath + "/followup"} access={session.canDelete ? "admin" : "read"} error={Boolean(results.error)}
      meetingHref={session.canManage ? `${meetingsPath}?seguimiento=${id}` : undefined} />
  </div>;
}
