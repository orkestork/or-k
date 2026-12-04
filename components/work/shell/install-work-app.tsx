"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { Button } from "@/components/work/ui/button";

type PushPreferences = { assignments: boolean; meetings: boolean; deadlines: boolean };
type PushStatus = { enabled: boolean; preferences?: PushPreferences };
const preferenceLabels = { assignments: "Tareas asignadas", meetings: "Invitaciones a reuniones", deadlines: "Entregas próximas" } as const;

type InstallPrompt = Event & { prompt(): Promise<unknown> };

async function pushRequest(body: object) {
  const result = await fetch("/api/work/push", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  const data = await result.json();
  if (!result.ok) throw new Error(data.error);
  return data;
}

export function InstallWorkApp({ canEnablePush }: { canEnablePush: boolean }) {
  const [prompt, setPrompt] = useState<InstallPrompt | null>(null);
  const [installed, setInstalled] = useState(false);
  const [testing, setTesting] = useState(false);
  const [message, setMessage] = useState("");
  const [status, setStatus] = useState<PushStatus | null>(null);
  const [saving, setSaving] = useState(false);
  const preferences = status?.preferences;

  useEffect(() => {
    if (canEnablePush) {
      let mounted = true;
      void pushRequest({ action: "status" }).then((result) => {
        if (mounted) setStatus(result);
      }).catch(() => {
        if (mounted) setMessage("No se pudo consultar el estado de los avisos.");
      });
      return () => { mounted = false; };
    }
  }, [canEnablePush]);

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
    if (!("Notification" in window) || !("serviceWorker" in navigator) || !("PushManager" in window)) {
      setMessage("Abre O R-K desde su icono en la pantalla de inicio para activar los avisos.");
      return;
    }
    setTesting(true);
    setMessage("");
    try {
      if (await Notification.requestPermission() !== "granted") {
        setMessage("Permite las notificaciones de O R-K en los ajustes del dispositivo.");
        return;
      }
      const { publicKey } = await pushRequest({ action: "key" });
      await navigator.serviceWorker.register("/ork-work-sw.js", { scope: "/work/" });
      const registration = await navigator.serviceWorker.ready;
      const subscription = await registration.pushManager.getSubscription() ??
        await registration.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: publicKey });
      await pushRequest({ action: "subscribe", subscription: subscription.toJSON() });
      setStatus(await pushRequest({ action: "status" }));
      await pushRequest({ action: "test", endpoint: subscription.endpoint });
      setMessage("Avisos activados. El servicio push aceptó la notificación de prueba.");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "No pudimos enviar el aviso de prueba.");
    } finally {
      setTesting(false);
    }
  }

  async function updatePreferences(preferences?: PushPreferences) {
    setSaving(true);
    setMessage("");
    try {
      setStatus(await pushRequest(preferences ? { action: "preferences", preferences } : { action: "disable" }));
      setMessage(preferences ? "Preferencias guardadas." : "Avisos desactivados en este dispositivo.");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "No se pudieron guardar los avisos.");
    } finally {
      setSaving(false);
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
        {canEnablePush && status && <p className="text-sm font-medium">{status.enabled ? "Avisos activos en este dispositivo" : "Avisos desactivados en este dispositivo"}</p>}
        {status?.enabled && preferences && <fieldset disabled={saving || testing} className="grid gap-2">
          <legend className="mb-2 text-sm font-medium">Avisos que quieres recibir</legend>
          {(Object.keys(preferenceLabels) as (keyof PushPreferences)[]).map((name) => (
            <label key={name} className="flex items-center gap-2 text-sm">
              <input type="checkbox" checked={preferences[name]} onChange={(event) =>
                void updatePreferences({ ...preferences, [name]: event.target.checked })} />
              {preferenceLabels[name]}
            </label>
          ))}
        </fieldset>}
        {canEnablePush ? (
          <Button variant="outline" disabled={testing || saving} className="justify-self-start" onClick={testNotification}>
            {testing ? "Enviando prueba…" : status?.enabled ? "Enviar prueba" : "Activar y probar avisos push"}
          </Button>
        ) : (
          <Button asChild variant="outline" className="justify-self-start">
            <Link href="/work/login?redirect=/work/install">Entrar para activar avisos</Link>
          </Button>
        )}
        {status?.enabled && <Button variant="ghost" size="sm" disabled={saving || testing} className="justify-self-start" onClick={() => void updatePreferences()}>
          Desactivar avisos en este dispositivo
        </Button>}
        {message && <p role="status" className="text-sm">{message}</p>}
      </div>
    </div>
  );
}
