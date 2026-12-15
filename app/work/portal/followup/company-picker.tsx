"use client";

import { useState, useTransition } from "react";
import { generalCompany, type FollowupItem } from "@/lib/work/implementation-followup";
import { setCommitmentCompany } from "./actions";

/** Lets O R-K move a task to another company of the group, or back to automatic. */
export function CompanyPicker({ item, companies, company, manual }: {
  item: FollowupItem;
  companies: string[];
  company: string;
  manual: boolean;
}) {
  const [pending, startTransition] = useTransition();
  const [message, setMessage] = useState<string | null>(null);
  const value = manual ? company : "";
  return <div className="flex flex-wrap items-center gap-2 text-xs">
    <label className="text-muted-foreground" htmlFor={`empresa-${item.publication_id}-${item.side}-${item.item_hash}`}>Empresa</label>
    <select id={`empresa-${item.publication_id}-${item.side}-${item.item_hash}`} defaultValue={value} disabled={pending}
      className="h-8 border border-border bg-background px-2 text-xs"
      onChange={(event) => {
        const next = event.target.value;
        setMessage(null);
        startTransition(async () => {
          try { setMessage(await setCommitmentCompany(item.publication_id, item.side, item.item_hash, next)); }
          catch { setMessage("No se pudo cambiar la empresa."); }
        });
      }}>
      <option value="">Automática ({manual ? "según el texto" : company === generalCompany ? `${generalCompany}` : company})</option>
      {companies.map((name) => <option key={name} value={name}>{name}</option>)}
    </select>
    {message && <span role="alert" className="text-destructive">{message}</span>}
  </div>;
}
