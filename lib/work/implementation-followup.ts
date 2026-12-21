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
export const maxCommitmentFiles = 50;
/** Clients hand in whole folders on a task: up to 50 MB a file, the storage plan's limit. */
export const maxCommitmentFileBytes = 50 * 1024 * 1024;

/** What a client may leave on a task: documents, images, compressed folders, videos and XML invoices. */
export const commitmentFileTypes: Record<string, string> = {
  jpg: "image/jpeg", jpeg: "image/jpeg", png: "image/png", webp: "image/webp", gif: "image/gif", heic: "image/heic",
  pdf: "application/pdf", txt: "text/plain", csv: "text/csv", doc: "application/msword",
  docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  xls: "application/vnd.ms-excel", xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  ppt: "application/vnd.ms-powerpoint", pptx: "application/vnd.openxmlformats-officedocument.presentationml.presentation",
  zip: "application/zip", rar: "application/vnd.rar", "7z": "application/x-7z-compressed",
  xml: "application/xml", mp4: "video/mp4", mov: "video/quicktime",
};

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

export const sessionKindLabel = { meeting: "Reunión", work: "Jornada de trabajo", plan: "Cronograma" } as const;

/* ------------------------------------------------- companies of a group --- */

/** A company O R-K placed a task in by hand. */
export type CommitmentCompany = { publication_id: string; side: FollowupSide; item_hash: string; company: string };

/** Tasks that name no company (or several) belong to the group as a whole. */
export const generalCompany = "General";

const fold = (value: string) => value.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
const mentions = (haystack: string, needle: string) =>
  new RegExp(`(^|[^\\p{L}\\p{N}])${needle.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}(?=$|[^\\p{L}\\p{N}])`, "u").test(haystack);

/** The words that name each company: its full name, plus each long word no other company shares. */
function companyAliases(companies: string[]) {
  const words = companies.map((company) => fold(company).split(/\s+/).filter((word) => word.length >= 5));
  return companies.map((company, index) => ({
    company,
    aliases: [fold(company), ...words[index].filter((word) => !words.some((other, at) => at !== index && other.includes(word)))],
  }));
}

/** The company a task belongs to: the one O R-K chose, else the one its owner or text names, else General. */
export function companyResolver(companies: string[], placed: CommitmentCompany[] = []) {
  const chosen = new Map(placed.map((row) => [commitmentKey(row), row.company]));
  const aliases = companyAliases(companies);
  const named = (text: string) => {
    const folded = fold(text);
    // A full name wins over a single word of one ("Crece Campo" over "campo").
    const full = aliases.filter(({ aliases }) => mentions(folded, aliases[0]));
    const found = full.length ? full : aliases.filter(({ aliases }) => aliases.slice(1).some((alias) => mentions(folded, alias)));
    return found.length === 1 ? found[0].company : null;
  };
  return (item: FollowupItem) => {
    const manual = chosen.get(commitmentKey(item));
    if (manual && companies.includes(manual)) return { company: manual, manual: true };
    const { owner, text } = readCommitment(item.item);
    return { company: (owner && named(owner)) || named(text) || generalCompany, manual: false };
  };
}

/** The value of ?empresa= for a company. */
export const companySlug = (company: string) => fold(company).replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
