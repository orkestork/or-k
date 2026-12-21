-- A schedule week O R-K loads ahead of time: its tasks go to the client's task page,
-- but it stays out of the history, which only shows what already took place.
alter table public.work_implementation_publications
  add column planned boolean not null default false;

drop function public.work_portal_sessions(uuid);

create function public.work_portal_sessions(target_client uuid)
returns table (
  id uuid, kind text, title text, summary text, reference_urls text[], published_at timestamptz, held_on date
)
language sql stable security definer set search_path = '' as $$
  select p.id,
    case when p.planned then 'plan' when p.meeting_id is not null then 'meeting' else 'work' end,
    p.title, p.summary, p.reference_urls, p.published_at,
    coalesce((coalesce(m.started_at, m.scheduled_at) at time zone 'America/Bogota')::date,
      a.starts_on, (a.submitted_at at time zone 'America/Bogota')::date,
      (p.published_at at time zone 'America/Bogota')::date)
  from public.work_implementation_publications p
  left join public.work_meetings m on m.id = p.meeting_id
  left join public.work_implementation_assignments a on a.id = p.assignment_id
  where p.client_id = target_client and (
    public.work_is_client_of(target_client)
    or (public.work_is_staff() and public.work_can_see_client(target_client))
  )
  order by 7 desc, p.published_at desc;
$$;

revoke all on function public.work_portal_sessions(uuid) from public, anon;
grant execute on function public.work_portal_sessions(uuid) to authenticated;
