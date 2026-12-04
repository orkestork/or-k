alter table public.work_implementation_services
  add column monthly_minimum_minutes integer not null default 0,
  add column period_minutes integer,
  add column starts_on date,
  add column ends_on date,
  add constraint implementation_monthly_minimum_valid
    check (monthly_minimum_minutes between 0 and monthly_minutes),
  add constraint implementation_period_valid check (
    (period_minutes is null and starts_on is null and ends_on is null)
    or (period_minutes is not null and starts_on is not null and ends_on is not null
        and period_minutes between 1 and 527040 and isfinite(starts_on) and isfinite(ends_on)
        and ends_on >= starts_on and ends_on < starts_on + interval '1 year')
  );

grant insert (monthly_minimum_minutes, period_minutes, starts_on, ends_on),
  update (monthly_minimum_minutes, period_minutes, starts_on, ends_on)
  on public.work_implementation_services to authenticated;

create function public.work_implementation_plan_balance(target_client uuid)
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
    s.period_minutes, s.starts_on, s.ends_on,
    coalesce(sum(extract(epoch from (m.ended_at - m.started_at))) filter (
      where m.ended_at >= (bounds.starts_at at time zone 'America/Bogota')
        and m.ended_at < ((bounds.starts_at + interval '1 month') at time zone 'America/Bogota')
    ), 0)::double precision,
    coalesce(sum(extract(epoch from (m.ended_at - m.started_at))) filter (
      where s.period_minutes is not null
    ), 0)::double precision
  from public.work_implementation_services s
  cross join month_bounds bounds
  left join public.work_meetings m on m.implementation_service_id = s.id
    and m.ended_at >= (coalesce(s.starts_on::timestamp, bounds.starts_at) at time zone 'America/Bogota')
    and m.ended_at < (coalesce((s.ends_on + 1)::timestamp, bounds.starts_at + interval '1 month') at time zone 'America/Bogota')
  where s.client_id = target_client and public.work_is_staff() and public.work_can_see_client(target_client)
  group by s.id
  order by s.name;
$$;

revoke all on function public.work_implementation_plan_balance(uuid) from public, anon;
grant execute on function public.work_implementation_plan_balance(uuid) to authenticated;
