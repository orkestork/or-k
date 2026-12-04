import { PageHeader } from "@/components/work/shared/page-header";
import { Card } from "@/components/work/ui/card";
import { meetingSession } from "@/lib/work/meetings";
import { videoRoomConfig } from "@/lib/work/video-room";
import { ImplementationNav } from "../implementation-nav";
import { InternalMeetingForm } from "./internal-meeting-form";
import { QuickCallForm } from "./quick-call-form";

export default async function QuickVideoPage() {
  const session = await meetingSession();
  const available = Boolean(videoRoomConfig());
  const [projects, staff] = session?.canManage && available ? await Promise.all([
    session.supabase.from("projects").select("id,name,clients!inner(name)")
      .eq("status", "active").eq("clients.active", true).order("name")
      .overrideTypes<{ id: string; name: string; clients: { name: string } }[], { merge: false }>(),
    session.supabase.from("profiles").select("id,name").eq("active", true)
      .neq("role", "client").neq("id", session.userId).order("name"),
  ]) : [null, null];

  return (
    <div className="mx-auto max-w-7xl">
      <PageHeader title="Videollamada rápida" />
      <ImplementationNav current="video" />
      <div className="grid max-w-5xl grid-cols-1 gap-4 lg:grid-cols-2">
        <Card className="min-w-0 gap-4 p-4 sm:p-6">
          <h2 className="font-semibold">Videollamada con cliente</h2>
          {!session?.canManage ? <p>Necesitas permisos de gestión de reuniones para iniciar una videollamada.</p>
            : !available ? <p>El servidor de videollamadas de O R-K aún no está configurado.</p>
            : projects?.error ? <p role="alert">No se pudieron consultar los proyectos. Recarga e inténtalo de nuevo.</p>
            : projects?.data.length ? <QuickCallForm projects={projects.data.map((project) => ({
                id: project.id,
                label: project.clients.name + " · " + project.name,
              }))} />
            : <p>Selecciona una cuenta con un proyecto activo para iniciar una videollamada.</p>}
        </Card>
        {session?.canManage && available && <Card className="min-w-0 gap-4 p-4 sm:p-6">
          <h2 className="font-semibold">Reunión interna O R-K</h2>
          {staff?.error ? <p role="alert">No se pudo cargar el equipo. Recarga e inténtalo de nuevo.</p>
            : staff?.data.length ? <InternalMeetingForm staff={staff.data} />
            : <p>No hay otros miembros activos para invitar.</p>}
        </Card>}
      </div>
    </div>
  );
}
