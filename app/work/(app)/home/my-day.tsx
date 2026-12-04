import Link from "next/link";
import { getCalendar, getRequests } from "@/lib/work/data";
import { meetingDate } from "@/lib/work/meetings";
import { mustApprove, peopleOn } from "@/lib/work/people";
import { DEADLINE_MET } from "@/lib/work/workflow";
import type { WorkUserRecord } from "@/types/work/domain";
import { Card } from "@/components/work/ui/card";

export async function MyDay({ user, users }: { user: WorkUserRecord; users: WorkUserRecord[] }) {
  const [requests, calendar] = await Promise.all([getRequests(), getCalendar()]);
  const now = Date.now();
  const day = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Bogota" });
  const today = day.format(now);
  const mine = requests.filter((request) => peopleOn(request).includes(user.id) && !DEADLINE_MET.includes(request.state));
  const asLinks = (rows: typeof requests) => rows
    .sort((a, b) => a.deadline.localeCompare(b.deadline))
    .map((request) => ({ title: request.title, href: `/work/requests/${request.id}` }));
  const groups = [
    { title: "Vencidas", rows: asLinks(mine.filter((request) => Date.parse(request.deadline) < now)), href: "/work/requests?scope=open" },
    { title: "Entregas de hoy", rows: asLinks(mine.filter((request) => Date.parse(request.deadline) >= now && day.format(new Date(request.deadline)) === today)), href: "/work/requests?scope=open" },
    { title: "Para aprobar", rows: asLinks(requests.filter((request) => mustApprove(request, user, (id) => users.find((person) => person.id === id)?.away?.substituteId))), href: "/work/approvals" },
    { title: "Próximas reuniones", rows: calendar.filter((event) => event.kind === "meeting" && event.date.length > 10 && Date.parse(event.date) >= now)
      .map((event) => ({ title: `${meetingDate(event.date)} · ${event.title}`, href: event.meetingId ? `/work/meetings/${event.meetingId}` : "/work/calendar" })), href: "/work/calendar" },
  ];
  return (
    <section className="mb-6 space-y-3" aria-labelledby="my-day-title">
      <h2 id="my-day-title" className="text-lg font-semibold">Mi día</h2>
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {groups.map(({ title, rows, href }) => (
          <Card key={title} className="gap-3 p-4">
            <h3 className="text-sm font-semibold"><Link href={href} className="hover:underline">{title} · {rows.length}</Link></h3>
            {rows.length ? <ul className="space-y-2 text-sm">
              {rows.slice(0, 4).map((row, index) => <li key={row.href + index}><Link href={row.href} className="text-primary underline-offset-4 hover:underline">{row.title}</Link></li>)}
            </ul> : <p className="text-sm text-muted-foreground">Sin pendientes.</p>}
          </Card>
        ))}
      </div>
    </section>
  );
}
