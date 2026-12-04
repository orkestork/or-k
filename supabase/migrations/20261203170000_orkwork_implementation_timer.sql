alter table public.work_implementation_assignments
  add column charged_minutes integer check (charged_minutes between 1 and 44640),
  drop constraint work_implementation_assignments_check1,
  add constraint implementation_delivery_state check (
    (submitted_at is null and delivery is null and delivered_minutes is null)
    or (submitted_at is not null and delivery is not null)
  );

create table public.work_implementation_time_sessions (
  id uuid primary key default gen_random_uuid(),
  assignment_id uuid not null references public.work_implementation_assignments(id) on delete cascade,
  worker_id uuid references public.profiles(id) on delete set null,
  started_at timestamptz not null,
  ended_at timestamptz check (ended_at >= started_at)
);

create index work_implementation_time_assignment_idx
  on public.work_implementation_time_sessions (assignment_id, started_at);
create unique index work_implementation_one_running_per_assignment
  on public.work_implementation_time_sessions (assignment_id) where ended_at is null;
create unique index work_implementation_one_running_per_worker
  on public.work_implementation_time_sessions (worker_id) where ended_at is null;

create table public.work_implementation_extra_time (
  id uuid primary key,
  assignment_id uuid not null references public.work_implementation_assignments(id) on delete cascade,
  minutes integer not null check (minutes between 1 and 44640),
  reason text not null check (char_length(btrim(reason)) between 1 and 1000),
  requested_at timestamptz not null default clock_timestamp(),
  reviewed_at timestamptz,
  reviewer_id uuid references public.profiles(id) on delete set null,
  approved boolean,
  check ((reviewed_at is null) = (approved is null))
);

create index work_implementation_extra_assignment_idx
  on public.work_implementation_extra_time (assignment_id, requested_at desc);
create unique index work_implementation_one_pending_extra_time
  on public.work_implementation_extra_time (assignment_id) where reviewed_at is null;

alter table public.work_implementation_time_sessions enable row level security;
alter table public.work_implementation_extra_time enable row level security;
revoke all on public.work_implementation_time_sessions, public.work_implementation_extra_time from anon, authenticated;

create function public.work_implementation_timing(target_assignment uuid default null)
returns table (id uuid, charged_minutes integer, sessions jsonb, requests jsonb)
language sql stable security definer set search_path = '' as $$
  select i.id,
    case when i.approved_at is not null then coalesce(a.charged_minutes, i.delivered_minutes) end,
    coalesce((
      select jsonb_agg(jsonb_build_object('id', t.id, 'started_at', t.started_at, 'ended_at', t.ended_at)
        order by t.started_at, t.id)
      from public.work_implementation_time_sessions t where t.assignment_id = i.id
    ), '[]'::jsonb),
    coalesce((
      select jsonb_agg(jsonb_build_object('id', e.id, 'minutes', e.minutes, 'reason', e.reason, 'approved', e.approved)
        order by e.requested_at desc, e.id)
      from public.work_implementation_extra_time e where e.assignment_id = i.id
    ), '[]'::jsonb)
  from public.work_implementation_inbox() i
  join public.work_implementation_assignments a on a.id = i.id
  where target_assignment is null or i.id = target_assignment;
$$;

create function public.work_change_implementation_timer(target_assignment uuid, command text, expected_session uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare
  running uuid;
  latest uuid;
begin
  perform 1 from public.work_implementation_assignments a
  where a.id = target_assignment and a.assignee_id = auth.uid() and public.work_is_staff()
    and a.submitted_at is null and a.approved_at is null
  for update;
  if not found then
    raise exception 'Solo el responsable puede medir el tiempo de una tarea abierta.' using errcode = '22023';
  end if;

  select t.id into running from public.work_implementation_time_sessions t
  where t.assignment_id = target_assignment and t.ended_at is null;
  select t.id into latest from public.work_implementation_time_sessions t
  where t.assignment_id = target_assignment order by t.started_at desc, t.id desc limit 1;
  if command = 'start' and running is null and latest is not distinct from expected_session then
    insert into public.work_implementation_time_sessions (assignment_id, worker_id, started_at)
    values (target_assignment, auth.uid(), clock_timestamp());
  elsif command = 'pause' and running = expected_session then
    update public.work_implementation_time_sessions set ended_at = greatest(started_at, clock_timestamp())
    where id = running;
  elsif command not in ('start', 'pause') then
    raise exception 'Acción de temporizador inválida.' using errcode = '22023';
  end if;
exception when unique_violation then
  raise exception 'Ya tienes un temporizador activo en otra tarea. Páusalo antes de iniciar este.' using errcode = '22023';
end;
$$;

create function public.work_submit_timed_implementation(target_assignment uuid, delivery_note text)
returns void language plpgsql security definer set search_path = '' as $$
declare
  task public.work_implementation_assignments%rowtype;
  finished_at timestamptz;
begin
  select * into task from public.work_implementation_assignments a
    where a.id = target_assignment and a.assignee_id = auth.uid() and public.work_is_staff()
      and a.approved_at is null for update;
  if not found then
    raise exception 'La asignación no está abierta para entrega.' using errcode = '22023';
  end if;
  if task.submitted_at is not null then return; end if;

  if coalesce(char_length(btrim(delivery_note)), 0) not between 1 and 4000
    or not exists (select 1 from public.work_implementation_time_sessions where assignment_id = task.id) then
    raise exception 'Inicia el temporizador y agrega una nota o enlace de entrega.' using errcode = '22023';
  end if;

  finished_at := clock_timestamp();
  update public.work_implementation_time_sessions set ended_at = greatest(started_at, finished_at)
    where assignment_id = task.id and ended_at is null;
  update public.work_implementation_assignments set submitted_at = finished_at, delivery = btrim(delivery_note), delivered_minutes = null
    where id = task.id;

  insert into public.notifications (for_user_id, kind, body, href)
  select u.id, 'approval', 'Entrega lista para revisar: ' || task.title,
    '/work/meetings/implementation?assignment=' || task.id::text || '#assignment-' || task.id::text
  from public.profiles u where u.id = task.assigned_by and u.id <> auth.uid() and u.active;
end;
$$;

create or replace function public.work_submit_implementation(target_assignment uuid, actual_minutes integer, delivery_note text)
returns void language plpgsql security definer set search_path = '' as $$
begin
  perform 1 from public.work_implementation_assignments where id = target_assignment and assignee_id = auth.uid() for update;
  if exists (select 1 from public.work_implementation_time_sessions where assignment_id = target_assignment) then
    perform public.work_submit_timed_implementation(target_assignment, delivery_note);
    return;
  end if;

  update public.work_implementation_assignments
    set submitted_at = clock_timestamp(), delivered_minutes = actual_minutes, delivery = btrim(delivery_note)
    where id = target_assignment and assignee_id = auth.uid() and public.work_is_staff()
      and approved_at is null and submitted_at is null
      and actual_minutes between 1 and assigned_minutes and char_length(btrim(delivery_note)) between 1 and 4000;
  if not found then
    raise exception 'La entrega debe estar pendiente y las horas deben caber en el presupuesto asignado.' using errcode = '22023';
  end if;
end;
$$;

create function public.work_request_implementation_time(target_assignment uuid, request_id uuid, extra_minutes integer, request_reason text)
returns void language plpgsql security definer set search_path = '' as $$
declare
  task public.work_implementation_assignments%rowtype;
begin
  select * into task from public.work_implementation_assignments a
    where a.id = target_assignment and a.assignee_id = auth.uid() and public.work_is_staff()
      and a.approved_at is null and a.submitted_at is null for update;
  if not found or extra_minutes is null or extra_minutes not between 1 and (44640 - task.assigned_minutes)
    or coalesce(char_length(btrim(request_reason)), 0) not between 1 and 1000 then
    raise exception 'Revisa el tiempo adicional solicitado y su motivo.' using errcode = '22023';
  end if;

  if exists (select 1 from public.work_implementation_extra_time e where e.id = request_id and e.assignment_id = task.id) then
    return;
  end if;
  if exists (select 1 from public.work_implementation_extra_time e where e.assignment_id = task.id and e.reviewed_at is null) then
    raise exception 'Ya hay una solicitud de tiempo pendiente.' using errcode = '22023';
  end if;

  insert into public.work_implementation_extra_time (id, assignment_id, minutes, reason)
    values (request_id, task.id, extra_minutes, btrim(request_reason));
  insert into public.notifications (for_user_id, kind, body, href)
  select u.id, 'approval', 'Solicitud de tiempo adicional: ' || task.title,
    '/work/meetings/implementation?assignment=' || task.id::text || '#assignment-' || task.id::text
  from public.profiles u where u.id = task.assigned_by and u.id <> auth.uid() and u.active;
end;
$$;

create function public.work_review_implementation_time(target_assignment uuid, request_id uuid, approve boolean)
returns void language plpgsql security definer set search_path = '' as $$
declare
  task public.work_implementation_assignments%rowtype;
  added integer;
begin
  if not public.work_is_admin() or approve is null then
    raise exception 'Solo un administrador puede revisar una ampliación.' using errcode = '42501';
  end if;

  select a.* into task from public.work_implementation_assignments a
    join public.work_implementation_services s on s.id = a.service_id
  where a.id = target_assignment and a.approved_at is null and public.work_can_see_client(s.client_id)
  for update of a;
  if not found then
    raise exception 'La tarea ya está aprobada o no está disponible.' using errcode = '22023';
  end if;

  update public.work_implementation_extra_time e
    set reviewed_at = clock_timestamp(), reviewer_id = auth.uid(), approved = approve
    where e.id = request_id and e.assignment_id = task.id and e.reviewed_at is null returning e.minutes into added;
  if not found then
    raise exception 'La solicitud de tiempo ya fue revisada.' using errcode = '22023';
  end if;
  if approve then
    update public.work_implementation_assignments set assigned_minutes = assigned_minutes + added where id = task.id;
  end if;

  insert into public.notifications (for_user_id, kind, body, href)
  select u.id, 'status', (case when approve then 'Ampliación aprobada: ' else 'Ampliación rechazada: ' end) || task.title,
    '/work/meetings/implementation?assignment=' || task.id::text || '#assignment-' || task.id::text
  from public.profiles u where u.id = task.assignee_id and u.id <> auth.uid() and u.active;
end;
$$;

revoke all on function public.work_implementation_timing(uuid),
  public.work_change_implementation_timer(uuid, text, uuid), public.work_submit_timed_implementation(uuid, text),
  public.work_request_implementation_time(uuid, uuid, integer, text), public.work_review_implementation_time(uuid, uuid, boolean)
  from public, anon;
grant execute on function public.work_implementation_timing(uuid),
  public.work_change_implementation_timer(uuid, text, uuid), public.work_submit_timed_implementation(uuid, text),
  public.work_request_implementation_time(uuid, uuid, integer, text), public.work_review_implementation_time(uuid, uuid, boolean)
  to authenticated;

create or replace function public.work_review_implementation(target_assignment uuid, expected_submission timestamptz, approve boolean)
returns void language plpgsql security definer set search_path = '' as $$
declare
  review_time timestamptz := clock_timestamp();
  review_date date := (review_time at time zone 'America/Bogota')::date;
  assignment public.work_implementation_assignments%rowtype;
  service public.work_implementation_services%rowtype;
begin
  if not public.work_is_admin() then
    raise exception 'Solo un administrador puede revisar entregas.' using errcode = '42501';
  end if;

  select * into assignment from public.work_implementation_assignments where id = target_assignment for update;
  if not found or assignment.approved_at is not null or assignment.submitted_at is null
    or assignment.submitted_at is distinct from expected_submission then
    raise exception 'La entrega ya fue revisada o no está disponible.' using errcode = '22023';
  end if;
  select * into service from public.work_implementation_services where id = assignment.service_id for share;
  if not found or not public.work_can_see_client(service.client_id) then
    raise exception 'El plan no está disponible.' using errcode = '42501';
  end if;

  if approve then
    if exists (select 1 from public.work_implementation_extra_time e where e.assignment_id = assignment.id and e.reviewed_at is null) then
      raise exception 'Resuelve la solicitud de tiempo adicional antes de aprobar la entrega.' using errcode = '22023';
    end if;
    if service.starts_on is not null and review_date not between service.starts_on and service.ends_on then
      raise exception 'El plan debe estar vigente en la fecha de aprobación.' using errcode = '22023';
    end if;
    update public.work_implementation_assignments
      set approved_at = greatest(review_time, submitted_at), approved_by = auth.uid(),
          charged_minutes = assigned_minutes
      where id = target_assignment;
  else
    update public.work_implementation_assignments
      set submitted_at = null, delivered_minutes = null, delivery = null
      where id = target_assignment;
  end if;
end;
$$;

create or replace function public.work_implementation_plan_balance(target_client uuid)
returns table (
  id uuid, name text, monthly_minutes integer, monthly_minimum_minutes integer,
  period_minutes integer, starts_on date, ends_on date, used_seconds double precision,
  period_used_seconds double precision
)
language sql stable security definer set search_path = '' as $$
  with month_bounds as (
    select date_trunc('month', now() at time zone 'America/Bogota') as starts_at
  )
  select s.id, s.name, s.monthly_minutes, s.monthly_minimum_minutes,
    s.period_minutes, s.starts_on, s.ends_on, consumption.used_seconds, consumption.period_used_seconds
  from public.work_implementation_services s
  cross join month_bounds bounds
  cross join lateral (
    select
      coalesce(sum(entries.seconds) filter (
        where entries.recorded_at >= (bounds.starts_at at time zone 'America/Bogota')
          and entries.recorded_at < ((bounds.starts_at + interval '1 month') at time zone 'America/Bogota')
      ), 0)::double precision as used_seconds,
      coalesce(sum(entries.seconds) filter (where s.period_minutes is not null), 0)::double precision as period_used_seconds
    from (
      select m.ended_at as recorded_at, extract(epoch from (m.ended_at - m.started_at)) as seconds
      from public.work_meetings m where m.implementation_service_id = s.id and m.ended_at is not null
      union all
      select a.approved_at, coalesce(a.charged_minutes, a.delivered_minutes) * 60
      from public.work_implementation_assignments a where a.service_id = s.id and a.approved_at is not null
    ) entries
    where entries.recorded_at >= (coalesce(s.starts_on::timestamp, bounds.starts_at) at time zone 'America/Bogota')
      and entries.recorded_at < (coalesce((s.ends_on + 1)::timestamp, bounds.starts_at + interval '1 month') at time zone 'America/Bogota')
  ) consumption
  where s.client_id = target_client and public.work_is_staff() and public.work_can_see_client(target_client)
  order by s.name;
$$;
