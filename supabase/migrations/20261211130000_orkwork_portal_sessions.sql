-- Each published meeting or work session of a client, with the day it actually took place,
-- so the client portal can show its history in date order.
create function public.work_portal_sessions(target_client uuid)
returns table (
  id uuid, kind text, title text, summary text, reference_urls text[], published_at timestamptz, held_on date
)
language sql stable security definer set search_path = '' as $$
  select p.id,
    case when p.meeting_id is not null then 'meeting' else 'work' end,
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
