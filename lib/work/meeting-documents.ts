export const undefinedMeetingDetail = "Pendiente de definir";

export const meetingSides = ["ork", "cliente", "conjunto", "sin_confirmar"] as const;
export const meetingCommitmentStates = ["pendiente", "en_curso", "completado"] as const;
export const meetingSideLabels = {
  ork: "O R-K",
  cliente: "Cliente",
  conjunto: "Compartidos",
  sin_confirmar: "Por confirmar",
};

type LegacyCommitment = { acuerdo: string; responsable: string; fecha: string };

export type MeetingCommitment = LegacyCommitment & {
  parte: typeof meetingSides[number];
  estado: typeof meetingCommitmentStates[number];
  evidencia: string;
};

export type MeetingDocuments = {
  resumen: string;
  temas: string[];
  decisiones: string[];
  compromisos: LegacyCommitment[];
  pendientes: string[];
  informe: string;
  proximosPasos: string[];
};

export type SonarMeetingDocuments = Omit<MeetingDocuments, "compromisos"> & {
  version: 2;
  compromisos: MeetingCommitment[];
  agendaProxima: string[];
};

const isText = (value: unknown): value is string => typeof value === "string";
const isList = (value: unknown): value is string[] => Array.isArray(value) && value.every(isText);
const isObject = (value: unknown): value is Record<string, unknown> => !!value && typeof value === "object";
const isLegacyCommitment = (row: unknown): row is LegacyCommitment =>
  isObject(row) && isText(row.acuerdo) && isText(row.responsable) && isText(row.fecha);
const isCommitment = (row: unknown): row is MeetingCommitment =>
  isObject(row) &&
  meetingSides.some((side) => side === row.parte) &&
  meetingCommitmentStates.some((state) => state === row.estado) && isText(row.evidencia) && isLegacyCommitment(row);

export function readMeetingDocuments(value: unknown): MeetingDocuments | SonarMeetingDocuments | null {
  if (!isObject(value) || !isText(value.resumen) || !isText(value.informe) ||
      !isList(value.temas) || !isList(value.decisiones) || !isList(value.pendientes) ||
      !isList(value.proximosPasos) || !Array.isArray(value.compromisos)) return null;
  const base = {
    resumen: value.resumen, informe: value.informe, temas: value.temas, decisiones: value.decisiones,
    pendientes: value.pendientes, proximosPasos: value.proximosPasos,
  };
  if (value.version === 2) {
    if (!isList(value.agendaProxima) || !value.compromisos.every(isCommitment)) return null;
    return { ...base, version: 2, compromisos: value.compromisos, agendaProxima: value.agendaProxima };
  }
  if (!value.compromisos.every(isLegacyCommitment)) return null;
  return { ...base, compromisos: value.compromisos };
}

export function meetingReportDetails(documents: MeetingDocuments | SonarMeetingDocuments) {
  if ("version" in documents) return documents;
  return {
    ...documents,
    compromisos: documents.compromisos.map((item): MeetingCommitment => ({
      ...item, parte: "sin_confirmar", estado: "pendiente", evidencia: "",
    })),
    agendaProxima: Array.from(new Set([...documents.pendientes, ...documents.proximosPasos])),
  };
}

export function meetingFollowupAgenda(documents: MeetingDocuments | SonarMeetingDocuments, include = (_item: MeetingCommitment) => true) {
  const { compromisos, agendaProxima } = meetingReportDetails(documents);
  const tasks = compromisos.filter((item) => item.estado !== "completado" && include(item)).map((item) =>
    `• ${item.acuerdo} | ${meetingSideLabels[item.parte]} | Responsable: ${item.responsable || undefinedMeetingDetail} | Fecha: ${item.fecha || undefinedMeetingDetail}`,
  );
  const lines = [
    ...(tasks.length ? ["Compromisos por revisar", ...tasks, ""] : []),
    ...(agendaProxima.length ? ["Temas para la próxima reunión", ...agendaProxima.map((topic) => "• " + topic)] : []),
  ];
  let result = "";
  for (const line of lines) {
    if (result.length + line.length + 1 > 8000) break;
    result += line + "\n";
  }
  return result.trim();
}

const normalized = (value: string) => value.normalize("NFC").trim().replace(/\s+/g, " ").toLocaleLowerCase("es");

export function validateMeetingReport(value: unknown, transcript: string): SonarMeetingDocuments {
  const parsed = readMeetingDocuments(value);
  if (!parsed || !("version" in parsed)) throw new Error("Documentos inválidos");
  const source = normalized(transcript);
  return {
    ...parsed,
    compromisos: parsed.compromisos.map((item) => {
      const evidence = normalized(item.evidencia);
      const verified = evidence.length >= 8 && source.includes(evidence);
      const responsible = normalized(item.responsable);
      const date = normalized(item.fecha);
      return {
        ...item,
        parte: verified ? item.parte : "sin_confirmar",
        estado: verified ? item.estado : "pendiente",
        evidencia: verified ? item.evidencia.trim() : "",
        responsable: verified && responsible && evidence.includes(responsible) ? item.responsable.trim() : undefinedMeetingDetail,
        fecha: verified && date && evidence.includes(date) ? item.fecha.trim() : undefinedMeetingDetail,
      };
    }),
  };
}
