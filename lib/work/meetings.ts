import "server-only";
import { notFound, redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/work/auth/session";
import { isAdmin } from "@/lib/work/data";
import { managesOperation } from "@/lib/work/people";
import { createClient } from "@/lib/work/supabase/server";
import { readMeetingParticipants } from "./meeting-participants";
import { supabaseConfigured } from "@/lib/work/supabase/env";

export const meetingsPath = "/work/meetings";

export async function meetingSession(write = false) {
  if (!supabaseConfigured) return null;
  const user = await getCurrentUser();
  if (!user) redirect("/work/login");
  if (!user.active || user.role === "client" || (write && !managesOperation(user))) notFound();
  return { supabase: await createClient(), canManage: managesOperation(user), canDelete: isAdmin(user), userId: user.id };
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

export async function meetingReportContext(supabase: Awaited<ReturnType<typeof createClient>>, id: string) {
  const { data, error } = await supabase.from("work_meetings")
    .select("title,participants,projects(name,clients(name))").eq("id", id).single();
  if (error) throw error;
  const meeting = data as unknown as { title: string; participants: unknown; projects: { name: string; clients: { name: string } | null } | null };
  return { title: meeting.title, project: meeting.projects?.name ?? "", client: meeting.projects?.clients?.name ?? "", participants: readMeetingParticipants(meeting.participants) };
}
