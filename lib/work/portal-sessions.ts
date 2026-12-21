import "server-only";
import { createClient } from "@/lib/work/supabase/server";

/** A meeting or work session O R-K published for a client, dated by the day it took place;
 * a "plan" is a schedule week loaded ahead of time, whose tasks show but which is not history. */
export type PortalSession = {
  id: string;
  kind: "meeting" | "work" | "plan";
  title: string;
  summary: string;
  reference_urls: string[];
  published_at: string;
  held_on: string;
};

const bogotaDay = (iso: string) => new Intl.DateTimeFormat("en-CA", { timeZone: "America/Bogota" }).format(new Date(iso));

export async function getPortalSessions(clientId: string) {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("work_portal_sessions", { target_client: clientId });
  if (!error) return { sessions: (data ?? []) as PortalSession[], unavailable: false };

  // Before the dated view exists, fall back to the publication date.
  const fallback = await supabase.from("work_implementation_publications")
    .select("id,title,summary,reference_urls,published_at,meeting_id")
    .eq("client_id", clientId).order("published_at", { ascending: false });
  return {
    sessions: (fallback.data ?? []).map((row) => ({
      id: row.id, kind: row.meeting_id ? "meeting" : "work", title: row.title, summary: row.summary,
      reference_urls: row.reference_urls ?? [], published_at: row.published_at, held_on: bogotaDay(row.published_at),
    })) as PortalSession[],
    unavailable: Boolean(fallback.error),
  };
}
