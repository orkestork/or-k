alter table public.work_meetings
  add column invitations_pending boolean not null default false;

create or replace function public.work_create_internal_meeting(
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
    title, project_id, created_by, scheduled_at, planned_minutes, modality, internal_video, invited_staff, invitations_pending
  ) values (
    btrim(meeting_title), null, host, coalesce(meeting_time, now()), meeting_minutes, 'online', true, targets, meeting_time is null
  ) returning id into meeting_id;

  if meeting_time is not null then
    insert into public.notifications (for_user_id, kind, body, href)
      select id, 'assignment', 'Te invitaron a una reunión interna · ' || btrim(meeting_title),
             '/work/meetings/' || meeting_id
      from unnest(targets) as target(id);
  end if;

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
    update public.work_meetings
      set started_at = clock_timestamp(), invitations_pending = false
      where id = meeting;
    if current_meeting.invitations_pending then
      insert into public.notifications (for_user_id, kind, body, href)
        select invitee, 'assignment', 'Te invitaron a una reunión interna · ' || current_meeting.title,
               '/work/meetings/' || meeting
        from unnest(current_meeting.invited_staff) as target(invitee);
    end if;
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
