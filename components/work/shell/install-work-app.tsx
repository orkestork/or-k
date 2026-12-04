"use client";

import { useEffect, useState } from "react";
import { Button } from "@/components/work/ui/button";

type InstallPrompt = Event & { prompt(): Promise<unknown> };

export function InstallWorkApp() {
  const [prompt, setPrompt] = useState<InstallPrompt | null>(null);
  const [installed, setInstalled] = useState(false);
  const [testing, setTesting] = useState(false);
  const [message, setMessage] = useState("");

  useEffect(() => {
    const display = window.matchMedia("(display-mode: standalone)");
    const syncDisplay = () => setInstalled(display.matches ||
      ("standalone" in navigator && navigator.standalone === true));
    const capture = (event: Event) => {
      event.preventDefault();
      setPrompt(event as InstallPrompt);
    };
    const onInstalled = () => {
      setPrompt(null);
      setInstalled(true);
    };

    syncDisplay();
    if ("serviceWorker" in navigator) {
      void navigator.serviceWorker.register("/ork-work-sw.js", { scope: "/work/" }).catch(console.error);
    }
    window.addEventListener("beforeinstallprompt", capture);
    window.addEventListener("appinstalled", onInstalled);
    display.addEventListener("change", syncDisplay);
    return () => {
      window.removeEventListener("beforeinstallprompt", capture);
      window.removeEventListener("appinstalled", onInstalled);
      display.removeEventListener("change", syncDisplay);
    };
  }, []);

  async function testNotification() {
    if (!("Notification" in window) || !("serviceWorker" in navigator)) {
      setMessage("Abre O R-K desde su icono en la pantalla de inicio para probar los avisos.");
      return;
    }
    setTesting(true);
    try {
      if (await Notification.requestPermission() !== "granted") {
        setMessage("El permiso para mostrar avisos está desactivado. Puedes cambiarlo en los ajustes del dispositivo.");
        return;
      }
      const registration = await navigator.serviceWorker.register("/ork-work-sw.js", { scope: "/work/" });
      const active = registration.active ? registration : await navigator.serviceWorker.ready;
      await active.showNotification("O R-K WORK", {
        body: "Prueba de aviso · Tenemos una reunión en una hora.",
        icon: "/assets/brand/ork-app-192.png",
        tag: "ork-work-local-preview",
      });
      setMessage("Aviso de prueba generado en este dispositivo.");
    } catch {
      setMessage("No se pudo mostrar el aviso. Abre O R-K desde la pantalla de inicio e inténtalo de nuevo.");
    } finally {
      setTesting(false);
    }
  }

  return (
    <div className="grid gap-4">
      {installed ? <p className="text-sm font-medium">O R-K WORK está abierto como app.</p> : <>
        {prompt && <Button className="justify-self-start" onClick={async () => {
          setPrompt(null);
          try { await prompt.prompt(); } catch { setMessage("Prueba instalar O R-K desde el menú del navegador."); }
        }}>Instalar O R-K</Button>}
        <ul className="space-y-2 text-sm text-muted-foreground">
          <li><strong className="text-foreground">iPhone:</strong> en Safari, pulsa Compartir y luego Agregar a inicio.</li>
          <li><strong className="text-foreground">Android:</strong> en Chrome, abre el menú y pulsa Instalar app o Agregar a pantalla de inicio.</li>
        </ul>
      </>}
      <div className="grid gap-2 border-t border-border pt-4">
        <Button variant="outline" disabled={testing} className="justify-self-start" onClick={testNotification}>
          {testing ? "Preparando aviso…" : "Probar aviso en este dispositivo"}
        </Button>
        <p className="text-sm text-muted-foreground">Esta prueba muestra un aviso local. Los recordatorios programados requieren envío desde el servidor.</p>
        {message && <p role="status" className="text-sm">{message}</p>}
      </div>
    </div>
  );
}
