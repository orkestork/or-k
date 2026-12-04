export const implementationPath = "/work/meetings/implementation";
export const implementationBucket = "work-implementation";
export const maxImplementationFiles = 8;
export const maxImplementationFileBytes = 10 * 1024 * 1024;

export const implementationFileTypes: Record<string, string> = {
  jpg: "image/jpeg", jpeg: "image/jpeg", png: "image/png", webp: "image/webp", gif: "image/gif",
  pdf: "application/pdf", txt: "text/plain", csv: "text/csv", doc: "application/msword",
  docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  xls: "application/vnd.ms-excel", xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  ppt: "application/vnd.ms-powerpoint", pptx: "application/vnd.openxmlformats-officedocument.presentationml.presentation",
};

export type ImplementationAttachment = { path: string; name: string };
export type ImplementationMilestone = { date: string; label: string };
export type ImplementationTask = {
  id: string;
  title: string;
  instructions: string;
  client_id: string;
  client_name: string;
  project_name: string | null;
  service_name: string;
  assignee_id: string | null;
  assignee_name: string | null;
  assigned_minutes: number;
  delivered_minutes: number | null;
  delivery: string | null;
  submitted_at: string | null;
  approved_at: string | null;
  starts_on: string | null;
  due_on: string | null;
  reference_urls: string[];
  milestones: ImplementationMilestone[];
  attachments: ImplementationAttachment[];
};

export function implementationTaskHref(id: string) {
  return `${implementationPath}?assignment=${id}#assignment-${id}`;
}

export function implementationDate(value: string) {
  return new Intl.DateTimeFormat("es-CO", { dateStyle: "medium", timeZone: "UTC" }).format(new Date(value));
}

export function implementationDuration(minutes: number) {
  return minutes % 60 ? `${Math.floor(minutes / 60)} h ${minutes % 60} min` : `${minutes / 60} h`;
}


export type ImplementationTiming = {
  id: string;
  charged_minutes: number | null;
  sessions: { id: string; started_at: string; ended_at: string | null }[];
  requests: { id: string; minutes: number; reason: string; approved: boolean | null }[];
};
