create table public.work_implementation_publications (
  id uuid primary key default gen_random_uuid(),
  client_id uuid not null references public.clients(id) on delete cascade,
  meeting_id uuid unique references public.work_meetings(id) on delete cascade,
  assignment_id uuid unique references public.work_implementation_assignments(id) on delete cascade,
  title text not null check (char_length(btrim(title)) between 1 and 160),
  summary text not null check (char_length(btrim(summary)) between 1 and 8000),
  responsibilities jsonb not null default '[]',
  reference_urls text[] not null default '{}',
  published_at timestamptz not null default now(),
  published_by uuid references public.profiles(id) on delete set null,
  check ((meeting_id is null) <> (assignment_id is null))
);

create index work_implementation_publications_client_idx
  on public.work_implementation_publications (client_id, published_at desc);
alter table public.work_implementation_publications enable row level security;
revoke all on public.work_implementation_publications from public, anon, authenticated;
grant select on public.work_implementation_publications to authenticated;

create policy "authorized implementation publication readers" on public.work_implementation_publications
  for select to authenticated using (
    (public.work_is_admin() and public.work_can_see_client(client_id))
    or (
      public.work_my_role() = 'client' and client_id = public.work_my_client()
      and exists (select 1 from public.clients c where c.id = client_id and c.active)
    )
  );

create function public.work_publish_implementation(
  source_kind text, source_id uuid, public_title text, public_summary text, tasks jsonb, refs text[], unpublish boolean
)
returns void language plpgsql security definer set search_path = '' as $$
declare
  account_id uuid;
begin
  if not public.work_is_admin() then
    raise exception 'Solo un administrador puede publicar resultados.' using errcode = '42501';
  end if;

  if source_kind = 'meeting' then
    select p.client_id into account_id from public.work_meetings m join public.projects p on p.id = m.project_id
      where m.id = source_id and m.ended_at is not null and public.work_can_see_project(p.id) for share of m, p;
  elsif source_kind = 'assignment' then
    select s.client_id into account_id from public.work_implementation_assignments a
      join public.work_implementation_services s on s.id = a.service_id
      where a.id = source_id and a.approved_at is not null for share of a, s;
  end if;

  if account_id is null or not public.work_can_see_client(account_id) then
    raise exception 'La reunión debe estar finalizada o la entrega aprobada.' using errcode = '22023';
  end if;

  if unpublish then
    delete from public.work_implementation_publications where client_id = account_id
      and ((source_kind = 'meeting' and meeting_id = source_id) or (source_kind = 'assignment' and assignment_id = source_id));
    return;
  end if;

  if jsonb_typeof(tasks) is distinct from 'array' or refs is null then
    raise exception 'Revisa las responsabilidades y los enlaces.' using errcode = '22023';
  end if;

  if coalesce(char_length(btrim(public_title)), 0) not between 1 and 160
    or coalesce(char_length(btrim(public_summary)), 0) not between 1 and 8000
    or jsonb_array_length(tasks) > 20 or cardinality(refs) > 12
    or exists (select 1 from unnest(refs) u where u is null or u !~* '^https?://[^[:space:]]+$' or char_length(u) > 2000)
    or exists (
      select 1 from jsonb_array_elements(tasks) task
      where jsonb_typeof(task) <> 'string' or char_length(btrim(task #>> '{}')) not between 1 and 500
    ) then
    raise exception 'Revisa el título, el resumen, las responsabilidades y los enlaces.' using errcode = '22023';
  end if;

  if source_kind = 'meeting' then
    insert into public.work_implementation_publications
      (client_id, meeting_id, title, summary, responsibilities, reference_urls, published_by)
    values (account_id, source_id, btrim(public_title), btrim(public_summary), tasks, refs, auth.uid())
    on conflict (meeting_id) do update set title = excluded.title, summary = excluded.summary,
      client_id = excluded.client_id, responsibilities = excluded.responsibilities,
      reference_urls = excluded.reference_urls, published_by = excluded.published_by, published_at = now();
  else
    insert into public.work_implementation_publications
      (client_id, assignment_id, title, summary, responsibilities, reference_urls, published_by)
    values (account_id, source_id, btrim(public_title), btrim(public_summary), tasks, refs, auth.uid())
    on conflict (assignment_id) do update set title = excluded.title, summary = excluded.summary,
      client_id = excluded.client_id, responsibilities = excluded.responsibilities,
      reference_urls = excluded.reference_urls, published_by = excluded.published_by, published_at = now();
  end if;
end;
$$;

revoke all on function public.work_publish_implementation(text, uuid, text, text, jsonb, text[], boolean) from public, anon;
grant execute on function public.work_publish_implementation(text, uuid, text, text, jsonb, text[], boolean) to authenticated;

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
  where s.client_id = target_client and (
    (public.work_is_staff() and public.work_can_see_client(target_client))
    or (public.work_my_role() = 'client' and target_client = public.work_my_client()
        and exists (select 1 from public.clients c where c.id = target_client and c.active))
  )
  order by s.name;
$$;
