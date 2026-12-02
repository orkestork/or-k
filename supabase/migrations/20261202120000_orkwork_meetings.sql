create table public.work_meetings (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects(id) on delete cascade,
  title text not null check (char_length(btrim(title)) between 1 and 200),
  objective text not null default '' check (char_length(objective) <= 4000),
  agenda text not null default '' check (char_length(agenda) <= 8000),
  modality text not null check (modality in ('online', 'in_person')),
  location text not null default '' check (char_length(location) <= 1000),
  scheduled_at timestamptz not null check (isfinite(scheduled_at)),
  planned_minutes integer not null check (planned_minutes between 1 and 1440),
  created_by uuid references public.profiles(id) on delete set null default auth.uid(),
  created_at timestamptz not null default now(),
  started_at timestamptz,
  ended_at timestamptz,
  added_minutes integer not null default 0 check (added_minutes >= 0),
  check (ended_at is null or (started_at is not null and ended_at >= started_at))
);

create index work_meetings_project_schedule_idx on public.work_meetings(project_id, scheduled_at);
alter table public.work_meetings enable row level security;
revoke all on public.work_meetings from anon, authenticated;
grant select on public.work_meetings to authenticated;
grant insert (project_id, title, objective, agenda, modality, location, scheduled_at, planned_minutes)
  on public.work_meetings to authenticated;

create policy "staff read meetings" on public.work_meetings for select to authenticated
  using (public.work_is_staff() and public.work_can_see_project(project_id));

create policy "operation creates meetings" on public.work_meetings for insert to authenticated
  with check (public.work_perm('operation') = 'edit' and exists (
    select 1 from public.projects p join public.clients c on c.id = p.client_id
    where p.id = project_id and p.status = 'active' and c.active
  ));

create table public.work_meeting_extensions (
  id uuid primary key default gen_random_uuid(),
  meeting_id uuid not null references public.work_meetings(id) on delete cascade,
  extended_by uuid references public.profiles(id) on delete set null,
  extended_at timestamptz not null default now(),
  minutes integer not null check (minutes between 1 and 1440),
  total_minutes integer not null check (total_minutes > minutes)
);

create index work_meeting_extensions_meeting_idx on public.work_meeting_extensions(meeting_id);
alter table public.work_meeting_extensions enable row level security;
revoke all on public.work_meeting_extensions from anon, authenticated;
grant select on public.work_meeting_extensions to authenticated;
create policy "staff read meeting extensions" on public.work_meeting_extensions for select to authenticated
  using (exists (select 1 from public.work_meetings m where m.id = meeting_id));

create function public.work_change_meeting(meeting uuid, command text, extra_minutes integer default null)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  current_meeting public.work_meetings%rowtype;
begin
  if public.work_perm('operation') <> 'edit' then
    raise exception 'Permiso insuficiente' using errcode = '42501';
  end if;

  select * into current_meeting from public.work_meetings where id = meeting for update;
  if not found or not public.work_can_see_project(current_meeting.project_id) then
    raise exception 'Reunión no disponible' using errcode = '42501';
  end if;

  if command = 'start' and current_meeting.started_at is null then
    update public.work_meetings set started_at = clock_timestamp() where id = meeting;
  elsif command = 'end' and current_meeting.started_at is not null and current_meeting.ended_at is null then
    update public.work_meetings set ended_at = greatest(clock_timestamp(), started_at) where id = meeting;
  elsif command = 'extend' and current_meeting.started_at is not null and current_meeting.ended_at is null
    and extra_minutes between 1 and 1440 then
    update public.work_meetings set added_minutes = added_minutes + extra_minutes where id = meeting;
    insert into public.work_meeting_extensions (meeting_id, extended_by, minutes, total_minutes)
    values (meeting, auth.uid(), extra_minutes, current_meeting.planned_minutes + current_meeting.added_minutes + extra_minutes);
  else
    raise exception 'La acción no está disponible en el estado actual';
  end if;
end;
$$;

revoke all on function public.work_change_meeting(uuid, text, integer) from public, anon;
grant execute on function public.work_change_meeting(uuid, text, integer) to authenticated;
