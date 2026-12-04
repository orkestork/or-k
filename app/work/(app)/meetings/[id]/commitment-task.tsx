"use client";

import { useActionState } from "react";
import { Button } from "@/components/work/ui/button";
import { Input } from "@/components/work/ui/input";
import { nativeSelectClass } from "@/components/work/forms/fields";
import { createCommitmentTask } from "../actions";

export function CommitmentTask({ meetingId, commitmentKey, projects, staff, defaultProject, assignee, due }: {
  meetingId: string; commitmentKey: string;
  projects: { id: string; name: string }[]; staff: { id: string; name: string }[];
  defaultProject?: string; assignee?: string; due?: string;
}) {
  const [error, action, pending] = useActionState(createCommitmentTask.bind(null, meetingId, commitmentKey), null);
  return <details className="rounded border border-[#4B1F8C]/25 p-2 text-sm">
    <summary className="cursor-pointer font-medium text-[#4B1F8C]">Crear tarea</summary>
    <form action={action} className="mt-2 grid gap-2 text-foreground">
      <label className="grid gap-1 text-[#0B0710]">Proyecto
        <select className={nativeSelectClass} name="project" defaultValue={defaultProject ?? ""} required>
          <option value="" disabled>Selecciona proyecto</option>
          {projects.map((project) => <option key={project.id} value={project.id}>{project.name}</option>)}
        </select>
      </label>
      <label className="grid gap-1 text-[#0B0710]">Responsable
        <select className={nativeSelectClass} name="assignee" defaultValue={assignee ?? ""} required>
          <option value="" disabled>Selecciona responsable</option>
          {staff.map((person) => <option key={person.id} value={person.id}>{person.name}</option>)}
        </select>
      </label>
      <label className="grid gap-1 text-[#0B0710]">Vencimiento
        <Input className="bg-white text-[#0B0710]" name="due" type="date" defaultValue={due} required />
      </label>
      {error && <p role="alert" className="text-red-800">{error}</p>}
      <Button size="sm" type="submit" disabled={pending}>Guardar tarea</Button>
    </form>
  </details>;
}
