import Link from "next/link";
import { Video } from "lucide-react";
import { Button } from "@/components/work/ui/button";
import { meetingsPath } from "@/lib/work/meetings";

export function ImplementationNav({ current }: { current: "meetings" | "work" | "video" }) {
  return <nav aria-label="Horas de implementación" className="mb-5 flex flex-wrap gap-2">
    <Button asChild variant={current === "meetings" ? "default" : "outline"}>
      <Link href={meetingsPath} aria-current={current === "meetings" ? "page" : undefined}>Reuniones</Link>
    </Button>
    <Button asChild variant={current === "work" ? "default" : "outline"}>
      <Link href={meetingsPath + "/implementation"} aria-current={current === "work" ? "page" : undefined}>Trabajo de implementación</Link>
    </Button>
    <Button asChild variant={current === "video" ? "default" : "outline"}>
      <Link href={meetingsPath + "/video"} aria-current={current === "video" ? "page" : undefined}>
        <Video aria-hidden="true" /> Videollamada
      </Link>
    </Button>
  </nav>;
}
