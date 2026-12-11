"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

const destinations = [
  { label: "Inicio", href: "/work/portal" },
  { label: "Tareas", href: "/work/portal/followup" },
  { label: "Implementación", href: "/work/portal/implementation" },
  { label: "Reuniones", href: "/work/portal/reuniones" },
];

export function PortalNavigation() {
  const pathname = usePathname();
  return <nav aria-label="Portal del cliente" className="border-b border-border">
    <div className="mx-auto flex max-w-6xl flex-wrap items-center gap-x-5 px-4">
      {destinations.map(({ label, href }) => {
        const active = href === "/work/portal" ? pathname === href : pathname.startsWith(href);
        return <Link key={href} href={href} aria-current={active ? "page" : undefined}
          className={`border-b-2 py-3 text-sm ${active ? "border-primary font-semibold text-primary" : "border-transparent text-muted-foreground hover:text-foreground"}`}
        >{label}</Link>;
      })}
    </div>
  </nav>;
}
