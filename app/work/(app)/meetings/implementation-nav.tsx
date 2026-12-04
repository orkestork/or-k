import Link from "next/link";
import { Button } from "@/components/work/ui/button";
import { meetingsPath } from "@/lib/work/meetings";

export function ImplementationNav({ current }: { current: "meetings" | "work" }) {
  return <nav aria-label="Horas de implementación" className="mb-5 flex flex-wrap gap-2">
    <Button asChild variant={current === "meetings" ? "default" : "outline"}>
      <Link href={meetingsPath} aria-current={current === "meetings" ? "page" : undefined}>Reuniones</Link>
    </Button>
    <Button asChild variant={current === "work" ? "default" : "outline"}>
      <Link href={meetingsPath + "/implementation"} aria-current={current === "work" ? "page" : undefined}>Trabajo de implementación</Link>
    </Button>
  </nav>;
}
