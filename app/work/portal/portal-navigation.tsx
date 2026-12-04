"use client";

import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";

const destinations = [
  { label: "Inicio", href: "/work/portal" },
  { label: "Reuniones", href: "/work/portal/reuniones" },
  { label: "Implementación", href: "/work/portal/implementation" },
  { label: "Tareas pendientes", href: "/work/portal/followup?vista=pendientes" },
  { label: "Responsables", href: "/work/portal/followup?vista=responsables" },
  { label: "Próxima reunión", href: "/work/portal/followup?vista=reunion" },
];

export function PortalNavigation() {
  const pathname = usePathname();
  const search = useSearchParams();
  return <nav aria-label="Portal del cliente" className="border-b border-border">
    <div className="mx-auto flex max-w-6xl flex-wrap items-center gap-x-5 px-4">
      {destinations.map(({ label, href }) => {
        const [path, query] = href.split("?");
        const active = path === pathname && (!query || new URLSearchParams(query).get("vista") === (search.get("vista") ?? "pendientes"));
        return <Link key={href} href={href} aria-current={active ? "page" : undefined}
          className={`border-b-2 py-3 text-sm ${active ? "border-primary font-semibold text-primary" : "border-transparent text-muted-foreground hover:text-foreground"}`}
        >{label}</Link>;
      })}
    </div>
  </nav>;
}
