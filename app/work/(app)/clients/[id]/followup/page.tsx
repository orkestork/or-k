import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { getClient } from "@/lib/work/data";
import { meetingSession, meetingsPath } from "@/lib/work/meetings";
import {
  commitmentKey, companyResolver, companySlug, generalCompany,
  type CommitmentCompany, type CommitmentFile, type FollowupItem,
} from "@/lib/work/implementation-followup";
import { CompanyTabs } from "@/app/work/portal/followup/company-tabs";
import { FollowupBoard } from "@/app/work/portal/followup/followup-board";

export const metadata: Metadata = { title: "Seguimiento de implementación · O R-K WORK" };

export default async function ClientFollowup({ params, searchParams }: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ vista?: string; empresa?: string }>;
}) {
  const [session, { id }, { vista, empresa }] = await Promise.all([meetingSession(), params, searchParams]);
  if (!session) notFound();
  const [client, results, files, placed] = await Promise.all([
    getClient(id),
    session.supabase.rpc("work_implementation_followup_status", { target_client: id }),
    session.supabase.rpc("work_commitment_files", { target_client: id }),
    session.supabase.rpc("work_commitment_companies", { target_client: id }),
  ]);
  if (!client) notFound();
  const clientPath = "/work/clients/" + id;
  const path = clientPath + "/followup";

  const all = (results.data ?? []) as FollowupItem[];
  const { companies } = client;
  const resolve = companyResolver(companies, (placed.data ?? []) as CommitmentCompany[]);
  const companyOf = Object.fromEntries(all.map((item) => [commitmentKey(item), resolve(item)]));
  const current = companies.length ? [...companies, generalCompany].find((company) => companySlug(company) === empresa) ?? null : null;
  const items = current ? all.filter((item) => companyOf[commitmentKey(item)].company === current) : all;
  const counts: Record<string, number> = {};
  for (const item of all) {
    if (item.status === "approved") continue;
    const { company } = companyOf[commitmentKey(item)];
    counts[company] = (counts[company] ?? 0) + 1;
  }
  const query = (next: { vista?: string; empresa?: string | null }) => {
    const params = new URLSearchParams();
    if (next.vista) params.set("vista", next.vista);
    if (next.empresa) params.set("empresa", next.empresa);
    return params.size ? `${path}?${params}` : path;
  };
  return <div className="mx-auto max-w-6xl space-y-5">
    <Link href={clientPath} className="inline-flex items-center gap-2 text-sm text-primary hover:underline">
      <ArrowLeft aria-hidden className="size-4" /> {client.name}
    </Link>
    <FollowupBoard view={vista} items={items}
      files={(files.data ?? []) as CommitmentFile[]} client={client.name} company={current}
      viewHref={(key) => query({ vista: key, empresa: current && companySlug(current) })}
      companies={companies.length ? { names: companies, of: companyOf, editable: session.canManage } : undefined}
      companyTabs={companies.length ? <CompanyTabs companies={companies} counts={counts} current={current && companySlug(current)}
        href={(slug) => query({ vista, empresa: slug })} /> : undefined}
      path={path} access={session.canDelete ? "admin" : "read"} error={Boolean(results.error)}
      meetingHref={session.canManage ? `${meetingsPath}?seguimiento=${id}` : undefined} />
  </div>;
}
