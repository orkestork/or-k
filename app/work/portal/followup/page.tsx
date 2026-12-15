import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { getClient, getMe } from "@/lib/work/data";
import { createClient } from "@/lib/work/supabase/server";
import {
  commitmentKey, companyResolver, companySlug, generalCompany,
  type CommitmentCompany, type CommitmentFile, type FollowupItem,
} from "@/lib/work/implementation-followup";
import { getPortalSessions } from "@/lib/work/portal-sessions";
import { ClientTasks } from "./client-tasks";
import { CompanyTabs } from "./company-tabs";

export const metadata: Metadata = { title: "Tus tareas · Portal O R-K" };

export default async function PortalFollowup({ searchParams }: { searchParams: Promise<{ empresa?: string }> }) {
  const me = await getMe();
  if (!me?.active || me.role !== "client" || !me.clientId) redirect("/work/portal");
  const supabase = await createClient();
  const [client, results, files, placed, { sessions }, { empresa }] = await Promise.all([
    getClient(me.clientId),
    supabase.rpc("work_implementation_followup_status", { target_client: me.clientId }),
    supabase.rpc("work_commitment_files", { target_client: me.clientId }),
    supabase.rpc("work_commitment_companies", { target_client: me.clientId }),
    getPortalSessions(me.clientId),
    searchParams,
  ]);
  if (results.error) return <p role="alert" className="text-sm text-destructive">No se pudieron consultar tus tareas.</p>;

  const all = (results.data ?? []) as FollowupItem[];
  const companies = client?.companies ?? [];
  const resolve = companyResolver(companies, (placed.data ?? []) as CommitmentCompany[]);
  const companyOf = Object.fromEntries(all.map((item) => [commitmentKey(item), resolve(item).company]));
  const current = companies.length ? [...companies, generalCompany].find((company) => companySlug(company) === empresa) ?? null : null;
  const items = current ? all.filter((item) => companyOf[commitmentKey(item)] === current) : all;

  const counts: Record<string, number> = {};
  for (const item of all) {
    if (item.side !== "client" || (item.status !== "pending" && item.status !== "in_progress")) continue;
    counts[companyOf[commitmentKey(item)]] = (counts[companyOf[commitmentKey(item)]] ?? 0) + 1;
  }

  return <ClientTasks items={items} files={(files.data ?? []) as CommitmentFile[]}
    clientId={me.clientId} client={client?.name ?? "Cliente"} company={current}
    companyOf={companies.length ? companyOf : undefined}
    companyTabs={companies.length ? <CompanyTabs companies={companies} counts={counts} current={current && companySlug(current)}
      href={(slug) => slug ? `/work/portal/followup?empresa=${slug}` : "/work/portal/followup"} /> : undefined}
    sessions={Object.fromEntries(sessions.map(({ id, held_on, title, kind }) => [id, { held_on, title, kind }]))} />;
}
