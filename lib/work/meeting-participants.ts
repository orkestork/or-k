export const participantSides = ["ork", "cliente"] as const;
export type ParticipantSide = typeof participantSides[number];
export type MeetingParticipant = { side: ParticipantSide; name: string; role: string; lead: boolean };

export const maxParticipantsPerSide = 12;
export const meetingKinds = {
  seguimiento: "Seguimiento",
  inicio: "Inicio de proyecto",
  revision: "Revisión y aprobación",
  planeacion: "Planeación",
  trabajo: "Sesión de trabajo",
  cierre: "Cierre",
} as const;

export function parseMeetingParticipants(form: FormData): MeetingParticipant[] | null {
  const participants: MeetingParticipant[] = [];
  for (const side of participantSides) {
    const names = form.getAll(side + "_name");
    const roles = form.getAll(side + "_role");
    if (names.length !== roles.length || names.length > maxParticipantsPerSide) return null;
    const seen = new Set<string>();
    for (const [index, rawName] of names.entries()) {
      const rawRole = roles[index];
      if (typeof rawName !== "string" || typeof rawRole !== "string") return null;
      const name = rawName.trim();
      const role = rawRole.trim();
      if (!name && !role) continue;
      const key = name.normalize("NFC").toLocaleLowerCase("es");
      if (!name || name.length > 120 || role.length > 100 || seen.has(key)) return null;
      seen.add(key);
      participants.push({ side, name, role, lead: seen.size === 1 });
    }
  }
  return participants;
}

export function readMeetingParticipants(value: unknown): MeetingParticipant[] {
  if (!Array.isArray(value)) return [];
  return value.filter((item): item is MeetingParticipant => item &&
    (item.side === "ork" || item.side === "cliente") && typeof item.name === "string" &&
    typeof item.role === "string" && typeof item.lead === "boolean");
}
