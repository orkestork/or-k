# OR-K WORK

Internal agency-operations workspace, mounted at **`/work`**. Fully isolated from
the public marketing site — see the isolation notes below before changing
anything shared.

## Isolation contract

The public site (`app/page.tsx` + `app/globals.css`) must render **byte-identical**
to how it did before this module existed. Guardrails:

| Concern | How it's handled |
|---|---|
| Global CSS leaking into `/work` | `app/globals.css` is pulled into `@layer marketing` via `app/styles/marketing.css`; `work.css` declares `@layer marketing, theme, base, components, utilities` so Tailwind always wins on `/work`. Marketing routes load a single stylesheet, so the layer is invisible there. |
| Bare `nav` / `footer` rules in `globals.css` | Neutralised for `[data-orkwork]` in `work.css` (`@layer base`). |
| Marketing `body { cursor:none; background:… }` | Overridden by the `[data-orkwork]` wrapper in `work.css`. |
| Tailwind preflight hitting the marketing site | `work.css` is imported **only** by `app/work/layout.tsx`, so Next scopes it to `/work/*`. |
| Auth middleware touching the public site | `proxy.ts` matcher is `['/work/:path*']` only. |
| Component / util name clashes | Everything lives under `components/work/**`, `lib/work/**`, `hooks/work/**`; shadcn is configured (`components.json`) to install there. |

**Never** import `app/work/work.css` or `components/work/**` from the marketing
tree, and never add generic global rules to `app/globals.css`.

## Stack

- Next.js 16 App Router, React 19
- Supabase (Postgres + Auth + Storage + RLS) — `lib/work/supabase/*`
- Tailwind v4 + shadcn/ui (`new-york`, dark-only) — `components/work/ui/*`

## Setup

1. Create a Supabase project.
2. Copy `.env.example` → `.env.local` and fill in the keys.
3. Run migrations (added in the DB slice).

Until the keys exist the module runs in "preview mode": pages render, auth is
bypassed, the middleware passes through.

## Structure

```
app/work/
  layout.tsx            isolation wrapper (data-orkwork, dark, Geist, work.css)
  work.css              Tailwind + OR-K dark tokens (scoped to /work)
  login/                auth screen
  (app)/                authenticated shell (sidebar + topbar) + feature pages
components/work/         ui/ (shadcn) · shell/ · auth/
lib/work/               supabase/ · auth/ · navigation.tsx · utils.ts
proxy.ts                session refresh + route guard, matched to /work only
```

## Horas de implementación

En el administrador, abre **Cuentas → Horas de implementación**. El panel consulta los
registros de Supabase, con filtros por proyecto y estado. El formulario usa la
hora de Bogotá y solo permite crear reuniones para cuentas y proyectos activos.
Cada proyecto aporta la relación con su cuenta de cliente. Aplica también
`20261202140000_orkwork_sonar_participants.sql` para guardar tipo, descripción
y participantes previstos. Cada equipo admite hasta 12 personas. El primer
nombre registrado queda como referente. Los nombres sirven de contexto al
informe cuando la transcripción menciona a la persona como responsable.

Para habilitar el módulo en desarrollo, aplica
`20261202120000_orkwork_meetings.sql` en la base de desarrollo con el flujo de
migración del repositorio. El panel y temporizador usan las variables existentes de Supabase.

La lectura interna sigue los permisos de proyectos. La creación y los cambios
de estado requieren permiso de edición en Operación. La extensión se guarda
junto con el usuario, el tiempo añadido y el total acumulado. La sala reconstruye
el temporizador a partir de las marcas de inicio y fin y las extensiones de la
base de datos.

Para verificar en desarrollo, crea una reunión programada y otra para ahora.
Inicia una reunión, recarga, extiende el tiempo y finalízala. Comprueba que el
listado y los contadores reflejen cada estado. Repite la consulta con un
colaborador fuera del proyecto y con una cuenta de cliente. Prueba las acciones
con un perfil de Operación de solo lectura para comprobar el rechazo de escritura.

### Grabación y borradores

Aplica `20261202130000_orkwork_meeting_audio.sql` en desarrollo. Configura
`SUPABASE_SERVICE_ROLE_KEY` y `OPENAI_MEETINGS_API_KEY` (o `OPENAI_API_KEY`)
en el servidor. Se pueden ajustar ambos modelos con
`OPENAI_MEETINGS_TRANSCRIPTION_MODEL` y `OPENAI_MEETINGS_REPORT_MODEL`.

El responsable confirma el consentimiento en una reunión activa. La base
registra su usuario y fecha. El navegador mantiene abierto el micrófono y
guarda segmentos independientes de unos 90 segundos en IndexedDB. Envía
cada segmento directamente al bucket privado y reintenta la subida tras
una interrupción. Una reunión continua de tres horas usa unos 120
segmentos. El límite es de 160 segmentos de 6 MB como máximo cada uno.
La rotación del codificador puede introducir breves cortes. Si se suspende
el equipo o se cierra el navegador, vuelve a abrir la sala en el mismo
navegador para sincronizar o continuar la captura. El segmento que estaba
en curso puede perderse durante una interrupción abrupta.

Al finalizar y terminar de sincronizar, el responsable selecciona
**Generar transcripción, acta e informe**. La cola queda en PostgreSQL.
El procesador conserva la transcripción de cada segmento y reintenta
los fallos con espera incremental. La sala muestra el avance y permite
reproducir cada segmento con un enlace temporal. Los documentos son
borradores internos.

El informe separa los compromisos de O R-K, el cliente y los compartidos,
y presenta las atribuciones dudosas como pendientes de confirmación.
**Preparar próxima reunión** carga una agenda editable en el mismo proyecto,
con las tareas abiertas y temas que quedaron por revisar. Los informes
anteriores con transcripción pueden actualizarse desde la sala.

#### Activar el procesador

En el servidor configura `MEETINGS_WORKER_SECRET` con un secreto aleatorio
dedicado. Programa una llamada HTTPS GET cada minuto a
`/api/work/meetings/process` con el encabezado
`Authorization: Bearer <MEETINGS_WORKER_SECRET>`. Usa el dominio y Supabase
del mismo entorno. El procesador solo atiende trabajos pendientes y evita
que dos invocaciones reclamen el mismo trabajo a la vez.

Si usas Supabase Cron, habilita las extensiones `pg_cron` y `pg_net` y
guarda en Vault las entradas `meetings_worker_url` (URL completa del
endpoint) y `meetings_worker_secret`. Programa el trabajo después de
publicar el endpoint en el entorno correspondiente.

```sql
select cron.schedule('ork-meetings-process', '* * * * *', $job$
  select net.http_get(
    url := endpoint.decrypted_secret,
    headers := jsonb_build_object('Authorization', 'Bearer ' || btrim(secret.decrypted_secret, E' \r\n\t')),
    timeout_milliseconds := 100000
  )
  from vault.decrypted_secrets endpoint, vault.decrypted_secrets secret
  where endpoint.name = 'meetings_worker_url'
    and secret.name = 'meetings_worker_secret'
    and exists (
      select 1 from public.work_meeting_recordings
      where queued_at is not null and documents is null
        and next_attempt_at <= now()
        and (processing_until is null or processing_until < now())
    );
$job$);
```

Para validar en desarrollo, prueba una reunión de tres horas en HTTPS o
localhost. Rechaza primero el permiso y luego graba y pausa. Corta la red
por varios segmentos, restaúrala y comprueba que todos se sincronizan.
Recarga y retoma la captura. Finaliza, encola y cierra la pestaña.
Comprueba que el procesador genera ambos documentos sin la pestaña
abierta y que un usuario sin acceso al proyecto no puede leer el audio.

## Videollamadas en infraestructura propia

O R-K emite tokens privados para un servidor LiveKit de código abierto alojado
por el equipo. Prepara un servidor Linux con IP pública, un dominio con TLS,
conectividad UDP y TURN. Usa el [generador oficial para servidores Linux](https://docs.livekit.io/transport/self-hosting/vm/) para preparar Docker Compose, TLS y TURN. Conserva los archivos generados que contengan secretos fuera del repositorio.

Desactiva la creación de salas por los participantes en el servidor.

```yaml
room:
  auto_create: false
```

Configura `ORK_VIDEO_URL` con la URL `wss://` del servidor y añade
`ORK_VIDEO_API_KEY` y `ORK_VIDEO_API_SECRET` como variables de servidor en
Vercel. Publica una versión con esas variables. La opción de videollamada
solo aparece en la configuración de una reunión virtual cuando están
disponibles. Al elegirla, las cuentas activas del cliente pueden ver la
reunión en su portal. La misma sala se usa para una llamada individual o grupal. El anfitrión la inicia y finaliza desde O R-K WORK. Cada conexión recibe su propio identificador.

Verifica una llamada entre dos cuentas, usando dos redes distintas cuando
sea posible. Confirma audio, video, pantalla compartida, rechazo de otra
cuenta y desconexión al finalizar. Este flujo no graba el audio o video
multilateral de la llamada.
