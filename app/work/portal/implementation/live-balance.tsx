"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/work/supabase/client";

export function LiveImplementationBalance({ clientId }: { clientId: string }) {
  const router = useRouter();
  useEffect(() => {
    const supabase = createClient();
    const refresh = () => {
      if (document.visibilityState === "visible") router.refresh();
    };
    const signal = {
      schema: "public",
      table: "work_portal_implementation_updates",
      filter: `client_id=eq.${clientId}`,
    };
    const channel = supabase.channel(`portal-implementation:${clientId}`)
      .on("postgres_changes", { ...signal, event: "INSERT" }, refresh)
      .on("postgres_changes", { ...signal, event: "UPDATE" }, refresh)
      .subscribe((state) => { if (state === "SUBSCRIBED") refresh(); });
    const interval = window.setInterval(refresh, 30_000);
    window.addEventListener("focus", refresh);
    document.addEventListener("visibilitychange", refresh);
    return () => {
      window.clearInterval(interval);
      window.removeEventListener("focus", refresh);
      document.removeEventListener("visibilitychange", refresh);
      void supabase.removeChannel(channel);
    };
  }, [clientId, router]);
  return null;
}
