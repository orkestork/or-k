import type { Metadata } from "next";
import { getCalendar, getClients, getMe } from "@/lib/work/data";
import { managesOperation } from "@/lib/work/people";
import { PageHeader } from "@/components/work/shared/page-header";
import { MonthCalendar } from "@/components/work/calendar/month-calendar";
import { NewEventButton } from "@/components/work/calendar/new-event";
import { supabaseConfigured } from "@/lib/work/supabase/env";
import { SearchFilter } from "@/components/work/shared/search-filter";
import { clientOptions } from "@/components/work/shared/filter-options";

export const metadata: Metadata = { title: "Calendar · O R-K WORK" };

export default async function CalendarPage({ searchParams }: { searchParams: Promise<{ client?: string }> }) {
  const sp = await searchParams;
  const [all, clients, me] = await Promise.all([getCalendar(), getClients(), getMe()]);
  const events = sp.client ? all.filter((e) => e.clientId === sp.client) : all;

  return (
    <div className="mx-auto max-w-7xl">
      <PageHeader
        title="Calendario"
        description="Deadlines, entregas, publicaciones y reuniones."
        actions={supabaseConfigured ? <NewEventButton clients={clients} canScheduleMeetings={managesOperation(me)} clientId={sp.client} /> : null}
      >
        <SearchFilter
          param="client"
          label="Cliente"
          allLabel="Todos"
          placeholder="Buscar cliente…"
          options={clientOptions(clients)}
        />
      </PageHeader>
      <MonthCalendar events={events} clients={clients} />
    </div>
  );
}
