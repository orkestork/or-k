create table public.work_implementation_assignments (
  id uuid primary key default gen_random_uuid(),
  project_id uuid references public.projects(id) on delete set null,
  service_id uuid not null references public.work_implementation_services(id) on delete cascade,
  assignee_id uuid references public.profiles(id) on delete set null,
  title text not null check (char_length(btrim(title)) between 1 and 160),
  instructions text not null default '' check (char_length(instructions) <= 4000),
  assigned_minutes integer not null check (assigned_minutes between 1 and 44640),
  delivery text check (char_length(btrim(delivery)) between 1 and 4000),
  delivered_minutes integer check (delivered_minutes > 0 and delivered_minutes <= assigned_minutes),
  assigned_at timestamptz not null default now(),
  assigned_by uuid references public.profiles(id) on delete set null,
  submitted_at timestamptz,
  approved_at timestamptz,
  approved_by uuid references public.profiles(id) on delete set null,
  check ((submitted_at is null and delivery is null and delivered_minutes is null)
    or (submitted_at is not null and delivery is not null and delivered_minutes is not null)),
  check (approved_at is null or (submitted_at is not null and approved_at >= submitted_at))
);

alter table public.work_implementation_assignments enable row level security;
revoke all on public.work_implementation_assignments from anon, authenticated;

create index work_implementation_assignments_consumption_idx
  on public.work_implementation_assignments (service_id, approved_at) where approved_at is not null;
create index work_implementation_assignments_assignee_idx
  on public.work_implementation_assignments (assignee_id, assigned_at desc);

create function public.work_assign_implementation(
  target_project uuid, target_service uuid, target_assignee uuid, task_title text, task_instructions text, budget_minutes integer
)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not public.work_is_admin() then
    raise exception 'Solo un administrador puede asignar trabajo.' using errcode = '42501';
  end if;

  insert into public.work_implementation_assignments
    (project_id, service_id, assignee_id, title, instructions, assigned_minutes, assigned_by)
  select p.id, s.id, u.id, btrim(task_title), btrim(task_instructions), budget_minutes, auth.uid()
  from public.work_implementation_services s
  join public.clients c on c.id = s.client_id
  join public.profiles u on u.id = target_assignee
  left join public.projects p on p.id = target_project and p.client_id = c.id and p.status = 'active'
  where s.id = target_service and c.active and u.active and u.role <> 'client'
    and public.work_can_see_client(c.id)
    and (target_project is null or (p.id is not null and public.work_can_see_project(p.id)));

  if not found then
    raise exception 'Selecciona un servicio y responsable disponibles, y verifica el proyecto si lo indicaste.' using errcode = '22023';
  end if;
end;
$$;

create function public.work_implementation_inbox()
returns table (
  id uuid, title text, instructions text, client_name text, project_name text, service_name text,
  assignee_id uuid, assignee_name text, assigned_minutes integer, delivered_minutes integer,
  delivery text, submitted_at timestamptz, approved_at timestamptz
)
language sql stable security definer set search_path = '' as $$
  select a.id, a.title, a.instructions, c.name, p.name, s.name,
    a.assignee_id, u.name, a.assigned_minutes, a.delivered_minutes, a.delivery, a.submitted_at, a.approved_at
  from public.work_implementation_assignments a
  join public.work_implementation_services s on s.id = a.service_id
  join public.clients c on c.id = s.client_id
  left join public.projects p on p.id = a.project_id
  left join public.profiles u on u.id = a.assignee_id
  where public.work_is_staff() and (
    a.assignee_id = auth.uid()
    or (public.work_is_admin() and public.work_can_see_client(s.client_id))
  )
  order by (a.approved_at is not null), (a.submitted_at is null), a.assigned_at desc;
$$;

create function public.work_submit_implementation(target_assignment uuid, actual_minutes integer, delivery_note text)
returns void language plpgsql security definer set search_path = '' as $$
begin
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

create function public.work_review_implementation(target_assignment uuid, expected_submission timestamptz, approve boolean)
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
    if service.starts_on is not null and review_date not between service.starts_on and service.ends_on then
      raise exception 'El plan debe estar vigente en la fecha de aprobación.' using errcode = '22023';
    end if;
    update public.work_implementation_assignments
      set approved_at = greatest(review_time, submitted_at), approved_by = auth.uid()
      where id = target_assignment;
  else
    update public.work_implementation_assignments
      set submitted_at = null, delivered_minutes = null, delivery = null
      where id = target_assignment;
  end if;
end;
$$;

revoke all on function public.work_assign_implementation(uuid, uuid, uuid, text, text, integer),
  public.work_implementation_inbox(), public.work_submit_implementation(uuid, integer, text),
  public.work_review_implementation(uuid, timestamptz, boolean) from public, anon;
grant execute on function public.work_assign_implementation(uuid, uuid, uuid, text, text, integer),
  public.work_implementation_inbox(), public.work_submit_implementation(uuid, integer, text),
  public.work_review_implementation(uuid, timestamptz, boolean) to authenticated;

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
      select a.approved_at, a.delivered_minutes * 60
      from public.work_implementation_assignments a where a.service_id = s.id and a.approved_at is not null
    ) entries
    where entries.recorded_at >= (coalesce(s.starts_on::timestamp, bounds.starts_at) at time zone 'America/Bogota')
      and entries.recorded_at < (coalesce((s.ends_on + 1)::timestamp, bounds.starts_at + interval '1 month') at time zone 'America/Bogota')
  ) consumption
  where s.client_id = target_client and public.work_is_staff() and public.work_can_see_client(target_client)
  order by s.name;
$$;
