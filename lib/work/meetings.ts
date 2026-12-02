import "server-only";
import { notFound, redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/work/auth/session";
import { managesOperation } from "@/lib/work/people";
import { createClient } from "@/lib/work/supabase/server";
import { supabaseConfigured } from "@/lib/work/supabase/env";

export const meetingsPath = "/work/meetings";

export async function meetingSession(write = false) {
  if (!supabaseConfigured) return null;
  const user = await getCurrentUser();
  if (!user) redirect("/work/login");
  if (!user.active || user.role === "client" || (write && !managesOperation(user))) notFound();
  return { supabase: await createClient(), canManage: managesOperation(user), userId: user.id };
}

export function meetingDate(date: string) {
  return new Intl.DateTimeFormat("es-CO", {
    dateStyle: "medium",
    timeStyle: "short",
    timeZone: "America/Bogota",
  }).format(new Date(date));
}

export function meetingStatus(meeting: { started_at: string | null; ended_at: string | null }) {
  if (meeting.ended_at) return "Finalizada";
  if (meeting.started_at) return "En curso";
  return "Programada";
}
