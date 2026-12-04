import type { Metadata } from "next";
import { VideoCall } from "@/components/work/calendar/video-call";
import { PageHeader } from "@/components/work/shared/page-header";
import { Card } from "@/components/work/ui/card";
import { meetingDate } from "@/lib/work/meetings";
import { createClient } from "@/lib/work/supabase/server";
import { videoRoomConfig } from "@/lib/work/video-room";

import { LobbyRefresh } from "./lobby-refresh";

export const metadata: Metadata = { title: "Reuniones · Portal O R-K" };

export default async function PortalMeetings() {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("work_portal_video_meetings");
  const meetings = (data ?? []) as { id: string; title: string; scheduled_at: string; started_at: string | null }[];
  const ready = Boolean(videoRoomConfig());

  return <section className="space-y-4">
    {ready && meetings.some((meeting) => !meeting.started_at) && <LobbyRefresh />}
    <PageHeader title="Reuniones" description="Consulta las videollamadas de tu cuenta." />
    {error ? <p role="alert">No se pudieron consultar tus reuniones.</p> : !meetings.length ?
      <p className="text-sm text-muted-foreground">Aún no hay videollamadas programadas.</p> :
      meetings.map((meeting) => <Card key={meeting.id} className="gap-3 p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div><h2 className="font-semibold">{meeting.title}</h2><p className="text-sm text-muted-foreground">{meetingDate(meeting.scheduled_at)} · Bogotá</p></div>
          <span className="text-xs font-medium text-primary">{meeting.started_at ? "En curso" : "Programada"}</span>
        </div>
        {meeting.started_at && ready ? <VideoCall meetingId={meeting.id} /> : <p className="text-sm text-muted-foreground">
          {ready ? "Podrás entrar cuando el anfitrión inicie la reunión." : "La videollamada todavía no está disponible."}
        </p>}
      </Card>)}
  </section>;
}
