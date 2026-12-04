import Link from "next/link";
import { ArrowUpRight } from "lucide-react";
import { followupAgenda, followupSideLabels, followupSides, readCommitment, type FollowupItem } from "@/lib/work/implementation-followup";
import { ReviewCommitmentButton } from "./review-button";

export const followupViews = [
  { key: "pendientes", label: "Tareas pendientes" },
  { key: "responsables", label: "Responsables" },
  { key: "reunion", label: "Próxima reunión" },
] as const;

export function FollowupBoard({ view, items, path, client, access, error, meetingHref }: {
  view?: string;
  items: FollowupItem[];
  path: string;
  client: string;
  access: "admin" | "client" | "read";
  error: boolean;
  meetingHref?: string;
}) {
  const current = followupViews.find((tab) => tab.key === view) ?? followupViews[0];
  const open = items.filter((item) => !item.completed);
  const done = items.filter((item) => item.completed);
  const sideLabel = (side: FollowupItem["side"]) => side === "client" ? client : followupSideLabels[side];

  function list(rows: FollowupItem[]) {
    return <ul className="divide-y divide-border border-y border-border">
      {rows.map((item) => {
        const { owner, text } = readCommitment(item.item);
        const mayReview = access === "admin" || access === "client" && item.side === "client";
        return <li key={`${item.publication_id}-${item.side}-${item.item_hash}`} className="flex flex-wrap items-start justify-between gap-3 py-4">
          <div className="min-w-0 flex-1 basis-56">
            <p className="text-xs font-semibold text-primary">{sideLabel(item.side)}{owner && <> · {owner}</>}</p>
            <p className="mt-1 break-words text-sm font-medium">{text}</p>
            <p className="mt-1 break-words text-xs text-muted-foreground">{item.source_title}{item.completed && " · Cumplido"}</p>
          </div>
          {mayReview && <ReviewCommitmentButton publicationId={item.publication_id} side={item.side} hash={item.item_hash} completed={item.completed} />}
        </li>;
      })}
    </ul>;
  }

  return <section className="space-y-6">
    {access !== "client" && <nav aria-label="Seguimiento" className="flex flex-wrap gap-x-5 gap-y-2 border-b border-border">
      {followupViews.map((tab) => <Link key={tab.key} href={`${path}?vista=${tab.key}`}
        aria-current={tab.key === current.key ? "page" : undefined}
        className={`border-b-2 pb-2 text-sm ${tab.key === current.key ? "border-primary font-semibold text-primary" : "border-transparent text-muted-foreground hover:text-foreground"}`}
      >{tab.label}</Link>)}
    </nav>}
    <div>
      <p className="mb-2 flex items-center gap-2 text-xs font-semibold uppercase tracking-widest text-muted-foreground">
        <span aria-hidden className="h-px w-5 bg-[#E3262F]" /> Seguimiento · {client}
      </p>
      <h1 className="font-display text-4xl uppercase leading-none sm:text-6xl">{current.label}.</h1>
    </div>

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
          {open.length ? list(open) : <p className="text-sm text-muted-foreground">Todos los compromisos están cumplidos.</p>}
          {done.length > 0 && <details>
            <summary className="cursor-pointer text-sm font-semibold text-primary">Ver cumplidos ({done.length})</summary>
            <div className="mt-3">{list(done)}</div>
          </details>}
        </>}
  </section>;
}
