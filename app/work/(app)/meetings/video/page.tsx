import { PageHeader } from "@/components/work/shared/page-header";
import { Card } from "@/components/work/ui/card";
import { meetingSession } from "@/lib/work/meetings";
import { videoRoomConfig } from "@/lib/work/video-room";
import { ImplementationNav } from "../implementation-nav";
import { QuickCallForm } from "./quick-call-form";

export default async function QuickVideoPage() {
  const session = await meetingSession();
  const available = Boolean(videoRoomConfig());
  const projects = session?.canManage && available
    ? await session.supabase.from("projects").select("id,name,clients!inner(name)")
        .eq("status", "active").eq("clients.active", true).order("name")
        .overrideTypes<{ id: string; name: string; clients: { name: string } }[], { merge: false }>()
    : null;

  return (
    <div className="mx-auto max-w-7xl">
      <PageHeader title="Videollamada rápida" />
      <ImplementationNav current="video" />
      <Card className="max-w-xl p-5 sm:p-6">
        {!session?.canManage ? <p>Necesitas permisos de gestión de reuniones para iniciar una videollamada.</p>
          : !available ? <p>El servidor de videollamadas de O R-K aún no está configurado.</p>
          : projects?.error ? <p role="alert">No se pudieron consultar los proyectos. Recarga e inténtalo de nuevo.</p>
          : projects?.data.length ? <QuickCallForm projects={projects.data.map((project) => ({
              id: project.id,
              label: project.clients.name + " · " + project.name,
            }))} />
          : <p>Selecciona una cuenta con un proyecto activo para iniciar una videollamada.</p>}
      </Card>
    </div>
  );
}
