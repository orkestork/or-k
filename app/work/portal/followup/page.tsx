import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { getClient, getMe } from "@/lib/work/data";
import { createClient } from "@/lib/work/supabase/server";
import type { FollowupItem } from "@/lib/work/implementation-followup";
import { FollowupBoard } from "./followup-board";

export const metadata: Metadata = { title: "Seguimiento · Portal O R-K" };

export default async function PortalFollowup({ searchParams }: { searchParams: Promise<{ vista?: string }> }) {
  const [me, { vista }] = await Promise.all([getMe(), searchParams]);
  if (!me?.active || me.role !== "client" || !me.clientId) redirect("/work/portal");
  const supabase = await createClient();
  const [client, results] = await Promise.all([
    getClient(me.clientId),
    supabase.rpc("work_implementation_followup_status", { target_client: me.clientId }),
  ]);
  return <FollowupBoard view={vista} items={(results.data ?? []) as FollowupItem[]} client={client?.name ?? "Cliente"}
    path="/work/portal/followup" access="client" error={Boolean(results.error)} />;
}
