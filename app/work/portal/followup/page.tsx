import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { getClient, getMe } from "@/lib/work/data";
import { createClient } from "@/lib/work/supabase/server";
import type { CommitmentFile, FollowupItem } from "@/lib/work/implementation-followup";
import { getPortalSessions } from "@/lib/work/portal-sessions";
import { ClientTasks } from "./client-tasks";

export const metadata: Metadata = { title: "Tus tareas · Portal O R-K" };

export default async function PortalFollowup() {
  const me = await getMe();
  if (!me?.active || me.role !== "client" || !me.clientId) redirect("/work/portal");
  const supabase = await createClient();
  const [client, results, files, { sessions }] = await Promise.all([
    getClient(me.clientId),
    supabase.rpc("work_implementation_followup_status", { target_client: me.clientId }),
    supabase.rpc("work_commitment_files", { target_client: me.clientId }),
    getPortalSessions(me.clientId),
  ]);
  if (results.error) return <p role="alert" className="text-sm text-destructive">No se pudieron consultar tus tareas.</p>;
  return <ClientTasks items={(results.data ?? []) as FollowupItem[]} files={(files.data ?? []) as CommitmentFile[]}
    clientId={me.clientId} client={client?.name ?? "Cliente"}
    sessions={Object.fromEntries(sessions.map(({ id, held_on, title, kind }) => [id, { held_on, title, kind }]))} />;
}
