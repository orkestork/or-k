alter table public.work_meetings
  alter column project_id drop not null,
  add column invited_staff uuid[] not null default '{}',
  add constraint work_meetings_scope_check check (
    (project_id is not null and cardinality(invited_staff) = 0)
    or (project_id is null and implementation_service_id is null and internal_video
        and cardinality(invited_staff) between 1 and 100)
  );

alter policy "staff read meetings" on public.work_meetings
  using (public.work_is_staff() and (
    (project_id is not null and public.work_can_see_project(project_id))
    or (project_id is null and (created_by = auth.uid() or auth.uid() = any(invited_staff)))
  ));

alter policy "administrators delete meetings" on public.work_meetings
  using (public.work_is_admin() and (
    (project_id is not null and public.work_can_see_project(project_id))
    or (project_id is null and created_by = auth.uid())
  ));

create function public.work_create_internal_meeting(
  meeting_title text, meeting_time timestamptz, meeting_minutes integer, invitees uuid[]
) returns uuid language plpgsql security definer set search_path = '' as $$
declare
  host uuid := auth.uid();
  targets uuid[];
  meeting_id uuid;
begin
  if not public.work_is_staff() or public.work_perm('operation') is distinct from 'edit' then
    raise exception 'Permiso insuficiente' using errcode = '42501';
  end if;

  select array_agg(distinct invitee) into targets
  from unnest(invitees) as selected(invitee) where invitee <> host;

  if coalesce(cardinality(targets), 0) not between 1 and 100
    or exists (
      select 1 from unnest(targets) as target(id)
      where not exists (
        select 1 from public.profiles p where p.id = target.id and p.active and p.role <> 'client'
      )
    ) then
    raise exception 'Selecciona miembros activos de O R-K' using errcode = '22023';
  end if;

  insert into public.work_meetings (
    title, project_id, created_by, scheduled_at, planned_minutes, modality, internal_video, invited_staff
  ) values (
    btrim(meeting_title), null, host, coalesce(meeting_time, now()), meeting_minutes, 'online', true, targets
  ) returning id into meeting_id;

  insert into public.notifications (for_user_id, kind, body, href)
    select id, 'assignment', 'Te invitaron a una reunión interna · ' || btrim(meeting_title),
           '/work/meetings/' || meeting_id
    from unnest(targets) as target(id);

  return meeting_id;
end;
$$;
revoke all on function public.work_create_internal_meeting(text, timestamptz, integer, uuid[]) from public, anon;
grant execute on function public.work_create_internal_meeting(text, timestamptz, integer, uuid[]) to authenticated;

create or replace function public.work_change_meeting(meeting uuid, command text, extra_minutes integer default null)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  current_meeting public.work_meetings%rowtype;
begin
  if not public.work_is_staff() or public.work_perm('operation') is distinct from 'edit' then
    raise exception 'Permiso insuficiente' using errcode = '42501';
  end if;

  select * into current_meeting from public.work_meetings where id = meeting for update;
  if not found or (case when current_meeting.project_id is null
    then current_meeting.created_by is distinct from auth.uid()
    else not public.work_can_see_project(current_meeting.project_id)
  end) then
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
