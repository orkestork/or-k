import Link from "next/link";
import { Building2 } from "lucide-react";
import { companySlug, generalCompany } from "@/lib/work/implementation-followup";

/** One tab per company of a group client, with how many of its tasks are still open. */
export function CompanyTabs({ companies, counts, current, href }: {
  companies: string[];
  /** Open tasks per company; "General" is shown only when it has tasks. */
  counts: Record<string, number>;
  current: string | null;
  href: (slug: string | null) => string;
}) {
  const tabs = [...companies, ...(counts[generalCompany] ? [generalCompany] : [])];
  const total = Object.values(counts).reduce((sum, count) => sum + count, 0);
  const tab = (slug: string | null, label: string, count: number) => {
    const active = slug === current;
    return <Link key={slug ?? "todas"} href={href(slug)} aria-current={active ? "page" : undefined}
      className={`inline-flex shrink-0 items-center gap-2 border px-3 py-2 text-sm transition-colors ${active
        ? "border-[#0B0710] bg-[#0B0710] font-semibold text-[#E9E1D6] dark:border-[#E9E1D6] dark:bg-[#E9E1D6] dark:text-[#0B0710]"
        : "border-border bg-card text-muted-foreground hover:border-primary hover:text-foreground"}`}>
      {label}
      <span className={`tabular-nums text-xs ${active ? "opacity-80" : "text-muted-foreground"}`}>{count}</span>
    </Link>;
  };
  return <nav aria-label="Empresas" className="space-y-2">
    <p className="flex items-center gap-2 text-xs font-semibold uppercase tracking-widest text-muted-foreground">
      <Building2 aria-hidden className="size-3.5" /> Empresas
    </p>
    <div className="flex flex-wrap gap-2">
      {tab(null, "Todas", total)}
      {tabs.map((company) => tab(companySlug(company), company, counts[company] ?? 0))}
    </div>
  </nav>;
}
