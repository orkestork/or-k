alter table public.work_meetings add column internal_video boolean not null default false;
alter table public.work_meetings add constraint work_meetings_internal_video_online
  check (not internal_video or modality = 'online');
grant insert (internal_video) on public.work_meetings to authenticated;

create function public.work_portal_video_meetings(target_meeting uuid default null)
returns table (id uuid, title text, scheduled_at timestamptz, started_at timestamptz)
language sql stable security definer set search_path = '' as $$
  select m.id, m.title, m.scheduled_at, m.started_at
  from public.work_meetings m
  join public.projects p on p.id = m.project_id
  join public.clients c on c.id = p.client_id
  where public.work_my_role() = 'client' and c.id = public.work_my_client() and c.active
    and m.internal_video and m.ended_at is null
    and (target_meeting is null or m.id = target_meeting)
    and (m.started_at is not null or m.scheduled_at >= now())
  order by m.scheduled_at;
$$;

revoke all on function public.work_portal_video_meetings(uuid) from public, anon;
grant execute on function public.work_portal_video_meetings(uuid) to authenticated;
