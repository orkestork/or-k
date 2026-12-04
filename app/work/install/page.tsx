import type { Metadata } from "next";
import Link from "next/link";
import { getCurrentUser } from "@/lib/work/auth/session";
import { InstallWorkApp } from "@/components/work/shell/install-work-app";
import { Button } from "@/components/work/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/work/ui/card";

export const metadata: Metadata = { title: "Instalar O R-K WORK" };

export default async function WorkInstallPage() {
  const user = await getCurrentUser();
  return (
    <main className="grid min-h-dvh place-items-center px-4 py-12">
      <Card className="w-full max-w-lg">
        <CardHeader>
          <CardTitle>Instala O R-K WORK</CardTitle>
          <CardDescription>Abre tu agenda, reuniones y proyectos desde la pantalla de inicio con tu cuenta de siempre.</CardDescription>
        </CardHeader>
        <CardContent className="grid gap-4">
          <InstallWorkApp canEnablePush={Boolean(user?.active && user.role !== "client")} />
          <Button asChild variant="ghost" className="justify-self-start"><Link href="/work/home">Abrir O R-K WORK</Link></Button>
        </CardContent>
      </Card>
    </main>
  );
}
