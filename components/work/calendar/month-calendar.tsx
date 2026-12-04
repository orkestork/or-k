"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { ChevronLeft, ChevronRight } from "lucide-react";
import type { CalendarEvent, Client } from "@/types/work/domain";
import { cn } from "@/lib/work/utils";
import { Button } from "@/components/work/ui/button";

const KIND_META = {
  deadline: { label: "Vencimiento", dot: "bg-tone-warn", bar: "border-tone-warn/50 bg-tone-warn/10" },
  delivery: { label: "Entrega", dot: "bg-tone-info", bar: "border-tone-info/50 bg-tone-info/10" },
  publish: { label: "Publicación", dot: "bg-tone-positive", bar: "border-tone-positive/50 bg-tone-positive/10" },
  meeting: { label: "Reunión", dot: "bg-tone-progress", bar: "border-tone-progress/50 bg-tone-progress/10" },
  campaign: { label: "Campaña", dot: "bg-primary", bar: "border-primary/50 bg-primary/10" },
} satisfies Record<CalendarEvent["kind"], { label: string; dot: string; bar: string }>;

const meetingTime = new Intl.DateTimeFormat("es-CO", { timeStyle: "short", timeZone: "America/Bogota" });
const WEEKDAYS = ["Lun", "Mar", "Mié", "Jue", "Vie", "Sáb", "Dom"];
const dateKey = (date: Date) => date.toLocaleDateString("en-CA");
const bogotaKey = (date: Date) => date.toLocaleDateString("en-CA", { timeZone: "America/Bogota" });
const shortDate = (day: string) => new Date(`${day}T12:00:00`).toLocaleDateString("es-CO", { day: "numeric", month: "short" });

type ScheduledEvent = CalendarEvent & { first: string; last: string };

function calendarWeeks(month: Date, events: ScheduledEvent[]) {
  const monday = new Date(month);
  monday.setDate(1 - (month.getDay() + 6) % 7);
  const monthEnd = new Date(month.getFullYear(), month.getMonth() + 1, 0);
  const weeks = [];

  while (monday <= monthEnd) {
    const days = Array.from({ length: 7 }, (_, index) => {
      const day = new Date(monday);
      day.setDate(monday.getDate() + index);
      return { date: day, key: dateKey(day) };
    });
    const first = days[0].key;
    const last = days[6].key;
    const laneEnds: number[] = [];
    const segments = events.filter((event) => event.first <= last && event.last >= first)
      .map((event) => ({
        event,
        from: days.findIndex(({ key }) => key >= event.first),
        to: days.findLastIndex(({ key }) => key <= event.last),
      }))
      .sort((a, b) => a.from - b.from || b.to - a.to)
      .map((segment) => {
        const availableLane = laneEnds.findIndex((end) => end < segment.from);
        const lane = availableLane === -1 ? laneEnds.length : availableLane;
        laneEnds[lane] = segment.to;
        return { ...segment, lane };
      });
    weeks.push({ days, segments, lanes: laneEnds.length });
    monday.setDate(monday.getDate() + 7);
  }
  return weeks;
}

export function MonthCalendar({ events, clients }: { events: CalendarEvent[]; clients: Client[] }) {
  const today = bogotaKey(new Date());
  const [cursor, setCursor] = useState(() => new Date(`${today.slice(0, 7)}-01T12:00:00`));
  const [view, setView] = useState<"month" | "agenda" | null>(null);

  const scheduled = useMemo(() => events.map((event): ScheduledEvent => {
    const last = event.date.length === 10 ? event.date : bogotaKey(new Date(event.date));
    return { ...event, first: event.start && event.start < last ? event.start : last, last };
  }).sort((a, b) => a.first.localeCompare(b.first) || a.last.localeCompare(b.last)), [events]);
  const weeks = useMemo(() => calendarWeeks(cursor, scheduled), [cursor, scheduled]);
  const month = dateKey(cursor).slice(0, 7);
  const monthEnd = dateKey(new Date(cursor.getFullYear(), cursor.getMonth() + 1, 0));
  const monthEvents = scheduled.filter((event) => event.first <= monthEnd && event.last >= `${month}-01`);
  const clientsById = useMemo(() => new Map(clients.map((client) => [client.id, client])), [clients]);

  const move = (delta: number) =>
    setCursor((current) => new Date(current.getFullYear(), current.getMonth() + delta, 1));

  return (
    <div>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <Button variant="outline" size="icon-sm" onClick={() => move(-1)} aria-label="Mes anterior">
            <ChevronLeft className="size-4" />
          </Button>
          <Button variant="outline" size="icon-sm" onClick={() => move(1)} aria-label="Mes siguiente">
            <ChevronRight className="size-4" />
          </Button>
          <Button variant="ghost" size="sm" onClick={() => setCursor(new Date(`${today.slice(0, 7)}-01T12:00:00`))}>
            Hoy
          </Button>
          <h2 aria-live="polite" className="text-base font-semibold first-letter:uppercase">
            {cursor.toLocaleDateString("es-CO", { month: "long", year: "numeric" })}
          </h2>
        </div>
        <div className="inline-flex rounded-lg border border-border p-0.5" role="group" aria-label="Vista del calendario">
          <Button size="sm" variant={view === "month" ? "secondary" : "ghost"} aria-pressed={view === "month"} onClick={() => setView("month")} className={cn(view === null && "md:bg-muted")}>Mes</Button>
          <Button size="sm" variant={view === "agenda" ? "secondary" : "ghost"} aria-pressed={view === "agenda"} onClick={() => setView("agenda")} className={cn(view === null && "max-md:bg-muted")}>Agenda</Button>
        </div>
      </div>
      <div className="mb-3 flex flex-wrap gap-x-4 gap-y-1.5 text-xs text-muted-foreground">
        {Object.values(KIND_META).map(({ label, dot }) => (
          <span key={label} className="flex items-center gap-1.5">
            <span className={cn("size-2 rounded-full", dot)} />
            {label}
          </span>
        ))}
      </div>

      <div className={cn("overflow-x-auto rounded-lg border border-border bg-card", view === "agenda" && "hidden", view === null && "hidden md:block")}>
        <div className="min-w-[38rem]">
          <div className="grid grid-cols-7 border-b border-border bg-muted/40 text-xs font-medium text-muted-foreground">
            {WEEKDAYS.map((day) => <div key={day} className="px-2 py-2">{day}</div>)}
          </div>
          {weeks.map(({ days, segments, lanes }) => (
            <div
              key={days[0].key}
              className="grid min-h-20 grid-cols-7 gap-y-1 border-b border-border pb-2 last:border-b-0"
              style={{ gridTemplateRows: `2rem repeat(${Math.max(1, lanes)}, minmax(1.5rem, auto))` }}
            >
              {days.map(({ date, key }, column) => (
                <div
                  key={key}
                  className={cn(
                    "border-r border-border px-2 pt-1.5 last:border-r-0",
                    column === 6 && "border-r-0",
                    (column >= 5 || !key.startsWith(month)) && "bg-muted/30",
                    key === today && "bg-primary/5",
                  )}
                  style={{ gridColumn: column + 1, gridRow: `1 / ${Math.max(1, lanes) + 2}` }}
                >
                  <time dateTime={key} aria-current={key === today ? "date" : undefined} className={cn(
                    "grid size-6 place-items-center rounded-full text-xs tabular-nums",
                    key === today ? "bg-primary font-semibold text-primary-foreground" : "text-muted-foreground",
                    !key.startsWith(month) && "opacity-50",
                  )}>{date.getDate()}</time>
                </div>
              ))}
              {segments.map(({ event, from, to, lane }) => {
                const continuesLeft = event.first < days[from].key;
                const continuesRight = event.last > days[to].key;
                return (
                  <div key={event.id} className="z-10 min-w-0 px-1" style={{ gridColumn: `${from + 1} / ${to + 2}`, gridRow: lane + 2 }}>
                    <EventLabel
                      event={event}
                      client={clientsById.get(event.clientId)}
                      className={cn("h-full px-1.5 py-0.5 text-xs", KIND_META[event.kind].bar, continuesLeft && "rounded-l-none", continuesRight && "rounded-r-none")}
                      prefix={continuesLeft ? "‹" : undefined}
                      suffix={continuesRight ? "›" : undefined}
                    />
                  </div>
                );
              })}
            </div>
          ))}
        </div>
      </div>

      <div className={cn(view === "month" && "hidden", view === null && "md:hidden")}>
        {monthEvents.length ? (
          <ul className="divide-y divide-border overflow-hidden rounded-lg border border-border bg-card">
            {monthEvents.map((event) => (
              <li key={event.id} className="grid grid-cols-1 items-center gap-2 px-3 py-2.5 sm:grid-cols-[10rem_minmax(0,1fr)]">
                <span className="text-xs font-medium text-muted-foreground">
                  {shortDate(event.first)}{event.first !== event.last ? ` – ${shortDate(event.last)}` : ""}
                </span>
                <EventLabel event={event} client={clientsById.get(event.clientId)} className="border-transparent px-2 py-1 text-sm" showClient />
              </li>
            ))}
          </ul>
        ) : (
          <p className="rounded-lg border border-border p-4 text-sm text-muted-foreground">Sin eventos este mes.</p>
        )}
      </div>
    </div>
  );
}

function EventLabel({ event, client, className, prefix, suffix, showClient }: {
  event: ScheduledEvent;
  client?: Client;
  className: string;
  prefix?: string;
  suffix?: string;
  showClient?: boolean;
}) {
  const { dot, label } = KIND_META[event.kind];
  const dateRange = event.first === event.last ? shortDate(event.last) : `${shortDate(event.first)} – ${shortDate(event.last)}`;
  const time = event.meetingId || event.hasTime ? meetingTime.format(new Date(event.date)) : null;
  const title = [event.title, client?.name, label, dateRange, time, event.location].filter(Boolean).join(" · ");
  const classes = cn("flex min-w-0 items-center gap-1.5 rounded-md border text-foreground", className);
  const content = (
    <>
      {prefix ? <span aria-hidden="true">{prefix}</span> : null}
      <span className={cn("size-1.5 shrink-0 rounded-full", dot)} />
      <span className={cn("min-w-0 flex-1", showClient ? "wrap-anywhere" : "truncate")}>
        {time && <span className="mr-1 font-medium tabular-nums">{time}</span>}{event.title}
        {showClient ? <span className="text-muted-foreground"> · {[client?.name, label].filter(Boolean).join(" · ")}</span> : null}
      </span>
      {suffix ? <span aria-hidden="true">{suffix}</span> : null}
    </>
  );
  const href = event.meetingId ? `/work/meetings/${event.meetingId}` : event.requestId ? `/work/requests/${event.requestId}` : null;
  if (showClient && !href && (event.location || event.notes)) {
    return <details className="min-w-0">
      <summary title={title} className={cn(classes, "cursor-pointer list-none")}>{content}</summary>
      <div className="mt-1 space-y-1 border-l border-border px-2 py-1 text-xs text-muted-foreground">
        {event.location && <p className="break-words">{event.location}</p>}
        {event.notes && <p className="whitespace-pre-wrap break-words">{event.notes}</p>}
      </div>
    </details>;
  }
  return href ? (
    <Link href={href} title={title} aria-label={title} className={cn(classes, "hover:underline")}>{content}</Link>
  ) : (
    <div title={title} className={classes}>{content}</div>
  );
}
