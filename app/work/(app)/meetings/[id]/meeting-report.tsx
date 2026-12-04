import Image from "next/image";
import Link from "next/link";
import { ArrowUpRight } from "lucide-react";
import { Button } from "@/components/work/ui/button";
import { meetingDate, meetingsPath } from "@/lib/work/meetings";
import {
  meetingReportDetails, meetingSides, meetingSideLabels, undefinedMeetingDetail,
  type MeetingCommitment, type MeetingDocuments, type SonarMeetingDocuments,
} from "@/lib/work/meeting-documents";
import { CommitmentTask } from "./commitment-task";
import { meetingCommitmentKey } from "@/lib/work/meeting-commitments";
import { ReportRefresh } from "./report-refresh";

const states = { pendiente: "Pendiente", en_curso: "En curso", completado: "Completado" };
const label = "text-xs font-semibold uppercase tracking-[.18em]";
const heading = "text-xl font-semibold";

function ListedSection({ title, entries }: { title: string; entries: string[] }) {
  if (!entries.length) return null;
  return <section className="space-y-2">
    <h3 className={heading}>{title}</h3>
    <ul className="list-disc space-y-2 pl-5 text-sm leading-relaxed">{entries.map((entry, i) => <li key={i}>{entry}</li>)}</ul>
  </section>;
}

function CommitmentRow({ item, children }: { item: MeetingCommitment; children?: React.ReactNode }) {
  return <li className="space-y-2 py-3">
    <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
      <p className="min-w-0 break-words text-sm font-semibold">{item.acuerdo}</p>
      <span className="text-xs font-semibold text-[#4B1F8C]">{states[item.estado]}</span>
    </div>
    <dl className="flex flex-wrap gap-x-4 gap-y-1 text-xs">
      <div><dt className="inline font-semibold">Responsable </dt><dd className="inline">{item.responsable || undefinedMeetingDetail}</dd></div>
      <div><dt className="inline font-semibold">Fecha </dt><dd className="inline">{item.fecha || undefinedMeetingDetail}</dd></div>
    </dl>
    {item.evidencia && <details className="text-xs">
      <summary className="cursor-pointer text-[#4B1F8C]">Ver cita de la reunión</summary>
      <blockquote className="mt-2 break-words border-l border-[#4B1F8C]/35 pl-3">{item.evidencia}</blockquote>
    </details>}
    {children}
  </li>;
}

export function MeetingReport({ id, title, date, client, project, documents, canManage, hasTranscript, linkedTasks, taskProjects, staff, projectId }: {
  id: string; title: string; date: string; client: string; project: string;
  documents: MeetingDocuments | SonarMeetingDocuments; canManage: boolean; hasTranscript: boolean;
  linkedTasks: { id: string; state: string; source_commitment_key: string }[];
  taskProjects: { id: string; name: string }[];
  staff: { id: string; name: string }[];
  projectId?: string;
}) {
  const report = meetingReportDetails(documents);
  const taskFor = (item: MeetingCommitment) => linkedTasks.find((task) => task.source_commitment_key === meetingCommitmentKey(item));
  const open = report.compromisos.filter((item) => item.estado !== "completado" && !["completed", "published", "archived"].includes(taskFor(item)?.state ?? ""));
  const hasFollowup = open.length > 0 || report.agendaProxima.length > 0;
  return <article aria-label="Informe ejecutivo del módulo Horas de implementación" className="overflow-hidden rounded-lg border border-[#4B1F8C]/25 bg-[#F3EFF8] text-[#0B0710]">
    <header className="space-y-5 border-b border-[#4B1F8C]/20 px-5 py-6 sm:px-8 sm:py-8">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <p className={label + " border-t-2 border-[#E3262F] pt-2"}>Horas de implementación · Borrador interno</p>
        <Image src="/assets/brand/ork-logo-violeta.svg" width={82} height={26} alt="O R-K" className="h-6 w-auto" />
      </div>
      <h2 className="max-w-full break-words font-display text-4xl uppercase leading-[.92] sm:text-6xl">Informe ejecutivo.</h2>
      <div>
        <p className="break-words text-lg font-semibold">{title}</p>
        <p className="break-words text-sm">{[client, project, meetingDate(date)].filter(Boolean).join(" · ")}</p>
      </div>
    </header>
    <div className="space-y-7 px-5 py-6 sm:px-8">
      <section className="space-y-2">
        <h3 className={heading}>Resumen ejecutivo</h3>
        <p className="whitespace-pre-wrap break-words text-sm leading-relaxed">{report.informe}</p>
      </section>
      <section className="space-y-3">
        <h3 className={heading}>Compromisos por responsable</h3>
        <div className="grid gap-3 sm:grid-cols-2">
          {meetingSides.map((side) => {
            const items = report.compromisos.filter((item) => item.parte === side);
            if (!items.length && side !== "ork" && side !== "cliente") return null;
            return <section key={side} className="space-y-1 rounded-md border border-[#4B1F8C]/20 px-4 py-3">
              <h4 className={label + " text-[#4B1F8C]"}>{side === "cliente" && client ? `Cliente · ${client}` : meetingSideLabels[side]}</h4>
              {items.length
                ? <ul className="divide-y divide-[#4B1F8C]/15">{items.map((item, i) => <CommitmentRow key={i} item={item}>
                  {taskFor(item) ? <Link href={`/work/requests/${taskFor(item)!.id}`} className="text-sm text-[#4B1F8C] underline">{["completed", "published"].includes(taskFor(item)!.state) ? "Tarea completada" : "Ver tarea vinculada"}</Link>
                    : item.estado !== "completado" && taskProjects.length > 0 && <CommitmentTask meetingId={id}
                      commitmentKey={meetingCommitmentKey(item)} projects={taskProjects} staff={staff} defaultProject={projectId}
                      assignee={staff.find((person) => person.name.toLowerCase() === item.responsable?.trim().toLowerCase())?.id}
                      due={/^\d{4}-\d{2}-\d{2}$/.test(item.fecha ?? "") ? item.fecha : undefined} />}
                </CommitmentRow>)}</ul>
                : <p className="py-2 text-sm">Sin compromisos identificados.</p>}
            </section>;
          })}
        </div>
        {canManage && hasTranscript && !("version" in documents) && <ReportRefresh id={id} />}
      </section>
      <section className="space-y-3 rounded-md bg-[#0B0710] p-4 text-[#F3EFF8] sm:p-5">
        <h3 className={heading}>Para la próxima reunión</h3>
        {!hasFollowup && <p className="text-sm">No quedaron tareas abiertas ni temas de seguimiento identificados.</p>}
        {open.length > 0 && <ul className="space-y-3 text-sm">
          {open.map((item, i) => <li key={i} className="border-l border-[#BDA5FF] pl-3">
            <p className="break-words font-semibold">{item.acuerdo}</p>
            <p className="break-words text-xs text-[#BDA5FF]">{meetingSideLabels[item.parte]} · {item.responsable || undefinedMeetingDetail} · {item.fecha || undefinedMeetingDetail}</p>
          </li>)}
        </ul>}
        {report.agendaProxima.length > 0 && <ul className="list-disc space-y-1 pl-5 text-sm">
          {report.agendaProxima.map((topic, i) => <li key={i} className="break-words">{topic}</li>)}
        </ul>}
        {canManage && hasFollowup && <Button asChild variant="secondary" size="sm">
          <Link href={meetingsPath + "?followup=" + id}>Preparar próxima reunión <ArrowUpRight aria-hidden /></Link>
        </Button>}
      </section>
      <ListedSection title="Sugerencias de próximos pasos" entries={report.proximosPasos} />
      <details className="border-t border-[#4B1F8C]/20 pt-4">
        <summary className="cursor-pointer font-semibold">Borrador del acta</summary>
        <div className="mt-3 space-y-4">
          <p className="whitespace-pre-wrap break-words text-sm leading-relaxed">{report.resumen}</p>
          <ListedSection title="Temas tratados" entries={report.temas} />
          <ListedSection title="Decisiones" entries={report.decisiones} />
          <ListedSection title="Temas pendientes" entries={report.pendientes} />
        </div>
      </details>
    </div>
  </article>;
}
