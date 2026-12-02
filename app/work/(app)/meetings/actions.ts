"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { meetingSession, meetingsPath } from "@/lib/work/meetings";

function field(form: FormData, name: string) {
  const value = form.get(name);
  return typeof value === "string" ? value.trim() : "";
}

export async function createMeeting(form: FormData) {
  const session = await meetingSession(true);
  if (!session) redirect(meetingsPath);
  const localTime = field(form, "scheduled");
  const immediate = form.get("when") === "now";
  const scheduled = immediate ? new Date() : new Date(localTime + ":00-05:00");
  const title = field(form, "title");
  const objective = field(form, "objective");
  const agenda = field(form, "agenda");
  const location = field(form, "location");
  const minutes = Number(field(form, "minutes"));
  const modality = field(form, "modality");

  if (!title || title.length > 200 || objective.length > 4000 || agenda.length > 8000 ||
    location.length > 1000 || !Number.isInteger(minutes) || minutes < 1 || minutes > 1440 ||
    !["online", "in_person"].includes(modality) || !Number.isFinite(scheduled.getTime()) ||
    (!immediate && (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(localTime) || scheduled.getTime() <= Date.now()))) {
    redirect(meetingsPath + "?error=invalid");
  }

  const { data, error } = await session.supabase.from("work_meetings").insert({
    project_id: field(form, "project"),
    title,
    objective,
    agenda,
    modality,
    location,
    planned_minutes: minutes,
    scheduled_at: scheduled.toISOString(),
  }).select("id").single();

  if (error) redirect(meetingsPath + "?error=create");
  revalidatePath(meetingsPath);
  redirect(meetingsPath + "/" + data.id);
}

export async function changeMeeting(id: string, form: FormData) {
  const session = await meetingSession(true);
  if (!session) redirect(meetingsPath);
  const path = meetingsPath + "/" + id;
  const command = field(form, "command");
  const extra = Number(field(form, "minutes"));
  if (!["start", "end", "extend"].includes(command) ||
    (command === "extend" && (!Number.isInteger(extra) || extra < 1 || extra > 1440))) {
    redirect(path + "?error=1");
  }

  const { error } = await session.supabase.rpc("work_change_meeting", {
    meeting: id,
    command,
    extra_minutes: command === "extend" ? extra : null,
  });
  revalidatePath(meetingsPath);
  revalidatePath(path);
  redirect(error ? path + "?error=1" : path);
}
