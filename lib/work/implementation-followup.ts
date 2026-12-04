export type FollowupSide = "client" | "ork" | "joint";

export const followupSides: FollowupSide[] = ["client", "ork", "joint"];

export const followupSideLabels: Record<FollowupSide, string> = {
  client: "Cliente", ork: "O R-K", joint: "Ambas partes",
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
};

export function readCommitment(item: string) {
  const parts = item.match(/^([^|:]{1,100})\s*[|:]\s*([\s\S]+)$/);
  return parts ? { owner: parts[1].trim(), text: parts[2].trim() } : { owner: "", text: item };
}

export function followupAgenda(items: FollowupItem[], now = Date.now()) {
  const recentlyCompleted = (item: FollowupItem) => Boolean(item.completed && item.reviewed_at &&
    Date.parse(item.reviewed_at) >= now - 7 * 86_400_000);
  const pending = items.filter((item) => !item.completed);
  const checked = items.filter(recentlyCompleted);
  const sections = [
    { title: "1. Revisar compromisos pendientes", entries: pending },
    { title: "2. Confirmar los compromisos completados en los últimos siete días", entries: checked },
  ];
  const blocks = sections.map(({ title, entries }) => {
    const lines = followupSides.flatMap((side) => entries.filter((item) => item.side === side)
      .map((item) => {
        const { owner, text } = readCommitment(item.item);
        return `• ${followupSideLabels[side]}${owner ? ` (${owner})` : ""}: ${text}`;
      }));
    if (!lines.length) return title + "\nSin compromisos para revisar en este bloque.";
    const budget = 3600;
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
  return [...blocks, "3. Acordar responsables, fechas y próximos pasos."].join("\n\n");
}
