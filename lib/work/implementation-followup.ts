export type FollowupSide = "client" | "ork" | "joint";

export const followupSides: FollowupSide[] = ["client", "ork", "joint"];

export const followupSideLabels: Record<FollowupSide, string> = {
  client: "Cliente", ork: "O R-K", joint: "Ambas partes",
};

export const followupStatuses = ["pending", "in_progress", "in_review", "approved"] as const;
export type FollowupStatus = typeof followupStatuses[number];
export const followupStatusLabels: Record<FollowupStatus, string> = {
  pending: "Pendiente", in_progress: "En curso", in_review: "Por aprobar", approved: "Aprobado",
};

export type FollowupItem = {
  publication_id: string;
  side: FollowupSide;
  item_hash: string;
  item: string;
  source_title: string;
  published_at: string;
  completed: boolean;
  reviewed_at: string | null;
  status: FollowupStatus;
  feedback: string | null;
};

export function readCommitment(item: string) {
  const parts = item.match(/^([^|:]{1,100})\s*[|:]\s*([\s\S]+)$/);
  return parts ? { owner: parts[1].trim(), text: parts[2].trim() } : { owner: "", text: item };
}

export function followupAgenda(items: FollowupItem[], now = Date.now()) {
  const recentlyCompleted = (item: FollowupItem) => Boolean(item.completed && item.reviewed_at &&
    Date.parse(item.reviewed_at) >= now - 7 * 86_400_000);
  const pending = items.filter((item) => !item.completed && item.status !== "in_review");
  const awaiting = items.filter((item) => item.status === "in_review");
  const checked = items.filter(recentlyCompleted);
  const sections = [
    { title: "1. Revisar compromisos pendientes", entries: pending },
    { title: "2. Revisar los compromisos por aprobar", entries: awaiting },
    { title: "3. Confirmar los compromisos aprobados en los últimos siete días", entries: checked },
  ];
  const blocks = sections.map(({ title, entries }) => {
    const lines = followupSides.flatMap((side) => entries.filter((item) => item.side === side)
      .map((item) => {
        const { owner, text } = readCommitment(item.item);
        return `• ${followupSideLabels[side]}${owner ? ` (${owner})` : ""}: ${text}`;
      }));
    if (!lines.length) return title + "\nSin compromisos para revisar en este bloque.";
    const budget = 2350;
    const shown: string[] = [];
    let used = 0;
    for (const line of lines) {
      if (used + line.length + 1 > budget) break;
      shown.push(line);
      used += line.length + 1;
    }
    if (shown.length < lines.length) shown.push(`Consultar otros ${lines.length - shown.length} compromisos en Seguimiento.`);
    return [title, ...shown].join("\n");
  });
  return [...blocks, "4. Acordar responsables, fechas y próximos pasos."].join("\n\n");
}

export const commitmentFilesBucket = "work-commitment-files";
export const maxCommitmentFiles = 10;

export type CommitmentFile = {
  id: string;
  publication_id: string;
  side: FollowupSide;
  item_hash: string;
  name: string;
  uploaded_at: string;
  mine: boolean;
};

export const commitmentKey = (item: { publication_id: string; side: FollowupSide; item_hash: string }) =>
  `${item.publication_id}:${item.side}:${item.item_hash}`;

/** "3 de diciembre de 2026" for a yyyy-mm-dd day. */
export const sessionDate = (day: string, options: Intl.DateTimeFormatOptions = { day: "numeric", month: "long", year: "numeric" }) =>
  new Date(`${day}T12:00:00`).toLocaleDateString("es-CO", options);

/** The session title without the date it repeats ("Jornada del 3 de diciembre de 2026 · Kickoff" → "Kickoff"). */
export const sessionTitle = (title: string) =>
  title.replace(/^(?:jornada|reuni[oó]n|sesi[oó]n)(?: de referencia)? del? \d{1,2} de [a-záéíóú]+(?: de \d{4})?\s*[·:\-–]\s*/i, "").trim() || title;

export const sessionKindLabel = { meeting: "Reunión", work: "Jornada de trabajo" } as const;
