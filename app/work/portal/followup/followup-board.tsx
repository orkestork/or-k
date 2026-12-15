import type { ReactNode } from "react";
import Link from "next/link";
import { ArrowUpRight, CheckCircle2, Circle, Clock3, Send } from "lucide-react";
import { followupAgenda, followupSideLabels, followupSides, followupStatuses, followupStatusLabels, readCommitment, commitmentKey, type CommitmentFile, type FollowupItem } from "@/lib/work/implementation-followup";
import { ReviewCommitmentButton } from "./review-button";
import { CommitmentFiles } from "./commitment-files";
import { CompanyPicker } from "./company-picker";

const stageAppearance = {
  pending: { icon: Circle, className: "bg-[#E9E1D6] text-[#0B0710]" },
  in_progress: { icon: Clock3, className: "bg-[#E9DFFF] text-[#4B1F8C]" },
  in_review: { icon: Send, className: "bg-[#4B1F8C] text-[#F3EFF8]" },
  approved: { icon: CheckCircle2, className: "bg-[#0B0710] text-[#E9E1D6]" },
};

export const followupViews = [
  { key: "pendientes", label: "Tareas pendientes" },
  { key: "responsables", label: "Responsables" },
  { key: "reunion", label: "Próxima reunión" },
] as const;

export function FollowupBoard({ view, items, files = [], clientId, path, client, access, error, meetingHref, company, companies, companyTabs, viewHref }: {
  view?: string;
  /** The company the board is showing, for a group client. */
  company?: string | null;
  companies?: { names: string[]; of: Record<string, { company: string; manual: boolean }>; editable: boolean };
  companyTabs?: ReactNode;
  viewHref?: (key: string) => string;
  items: FollowupItem[];
  files?: CommitmentFile[];
  clientId?: string;
  path: string;
  client: string;
  access: "admin" | "client" | "read";
  error: boolean;
  meetingHref?: string;
}) {
  const current = followupViews.find((tab) => tab.key === view) ?? followupViews[0];
  const groups = Object.fromEntries(followupStatuses.map((status) => [status, items.filter((item) => item.status === status)]));
  const filesByItem = new Map<string, CommitmentFile[]>();
  for (const file of files) filesByItem.set(commitmentKey(file), [...filesByItem.get(commitmentKey(file)) ?? [], file]);
  const sideLabel = (side: FollowupItem["side"]) => side === "client" ? client : followupSideLabels[side];

  function list(rows: FollowupItem[]) {
    return <ul className="grid gap-3">
      {rows.map((item) => {
        const { owner, text } = readCommitment(item.item);
        const mayReview = access === "admin" || access === "client" && item.side === "client";
        const { icon: Icon, className } = stageAppearance[item.status];
        return <li key={`${item.publication_id}-${item.side}-${item.item_hash}`} className="min-w-0 space-y-3 border border-border bg-card p-4 sm:p-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-xs font-semibold text-primary">{sideLabel(item.side)}{owner && <> · {owner}</>}</p>
            <span className={`inline-flex items-center gap-1.5 px-2 py-1 text-xs font-semibold ${className}`}><Icon aria-hidden className="size-3.5" />{followupStatusLabels[item.status]}</span>
          </div>
          <p className="break-words text-sm font-semibold leading-relaxed first-letter:uppercase sm:text-base">{text}</p>
          <p className="break-words text-xs text-muted-foreground">{item.source_title}</p>
          {companies && (companies.editable
            ? <CompanyPicker key={companies.of[commitmentKey(item)]?.company} item={item} companies={companies.names}
              company={companies.of[commitmentKey(item)]?.company ?? ""} manual={companies.of[commitmentKey(item)]?.manual ?? false} />
            : <p className="text-xs text-muted-foreground">Empresa: {companies.of[commitmentKey(item)]?.company}</p>)}
          {item.feedback && <p className="whitespace-pre-wrap break-words border-l-2 border-primary bg-muted p-3 text-xs">
            <strong className="block">Observación de revisión</strong>{item.feedback}
          </p>}
          <CommitmentFiles item={item} files={filesByItem.get(commitmentKey(item)) ?? []} clientId={clientId}
            canUpload={access === "client"} canRemoveAny={access === "admin"} />
          {mayReview && <ReviewCommitmentButton key={item.status} item={item} administrator={access === "admin"} />}
        </li>;
      })}
    </ul>;
  }

  return <section className="space-y-6">
    {access !== "client" && <nav aria-label="Seguimiento" className="flex flex-wrap gap-x-5 gap-y-2 border-b border-border">
      {followupViews.map((tab) => <Link key={tab.key} href={viewHref ? viewHref(tab.key) : `${path}?vista=${tab.key}`}
        aria-current={tab.key === current.key ? "page" : undefined}
        className={`border-b-2 pb-2 text-sm ${tab.key === current.key ? "border-primary font-semibold text-primary" : "border-transparent text-muted-foreground hover:text-foreground"}`}
      >{tab.label}</Link>)}
    </nav>}
    <div>
      <p className="mb-2 flex items-center gap-2 text-xs font-semibold uppercase tracking-widest text-muted-foreground">
        <span aria-hidden className="h-px w-5 bg-[#E3262F]" /> Seguimiento · {client}{company && <> · {company}</>}
      </p>
      <h1 className="font-display text-4xl uppercase leading-none sm:text-6xl">{current.label}.</h1>
    </div>
    {companyTabs}

    {error ? <p role="alert" className="text-sm text-destructive">No se pudieron consultar los compromisos.</p>
      : current.key === "reunion" ? <>
        <div className="border-l-2 border-primary bg-card p-5">
          <p className="text-sm font-semibold text-primary">Agenda para abrir la reunión</p>
          <p className="mt-3 whitespace-pre-wrap break-words text-sm leading-relaxed">{followupAgenda(items)}</p>
        </div>
        {meetingHref && <Link href={meetingHref} className="inline-flex items-center gap-1.5 font-medium text-primary hover:underline">
          Preparar reunión con esta agenda <ArrowUpRight aria-hidden className="size-4" />
        </Link>}
      </> : !items.length ? <p className="text-sm text-muted-foreground">Aún no hay compromisos publicados.</p>
        : current.key === "responsables" ? <div className="grid gap-5 lg:grid-cols-3">
          {followupSides.map((side) => {
            const rows = items.filter((item) => item.side === side);
            return <section key={side} className="min-w-0 space-y-2">
              <h2 className="text-lg font-semibold">{sideLabel(side)}</h2>
              {rows.length ? list(rows) : <p className="text-sm text-muted-foreground">Sin compromisos publicados.</p>}
            </section>;
          })}
        </div> : <>
          <div className="grid grid-cols-2 gap-px border border-[#0B0710] bg-[#514959] text-[#E9E1D6] sm:grid-cols-4">
            {followupStatuses.map((status) => {
              const Icon = stageAppearance[status].icon;
              return <a key={status} href={`#estado-${status}`} className="bg-[#0B0710] p-4 transition-colors hover:bg-[#2A1450] sm:p-5">
                <span className="flex items-center gap-2 text-xs font-semibold"><Icon aria-hidden className="size-4 text-[#BDA5FF]" />{followupStatusLabels[status]}</span>
                <span className="mt-2 block font-display text-4xl tabular-nums">{groups[status].length}</span>
              </a>;
            })}
          </div>
          <div className="grid items-start gap-6 lg:grid-cols-2">
            {followupStatuses.map((status) => <section key={status} id={`estado-${status}`} className="min-w-0 scroll-mt-6 space-y-3 border-t border-border pt-4">
              <h2 className="font-display text-2xl uppercase">{followupStatusLabels[status]}</h2>
              {groups[status].length ? list(groups[status]) : <p className="text-sm text-muted-foreground">Sin tareas en este estado.</p>}
            </section>)}
          </div>
        </>}
  </section>;
}
