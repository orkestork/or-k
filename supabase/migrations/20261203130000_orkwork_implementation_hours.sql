create table public.work_implementation_services (
  id uuid primary key default gen_random_uuid(),
  client_id uuid not null references public.clients(id) on delete cascade,
  name text not null check (char_length(btrim(name)) between 1 and 120),
  monthly_minutes integer not null check (monthly_minutes between 1 and 44640)
);

create unique index work_implementation_services_client_name_idx
  on public.work_implementation_services (client_id, lower(name));

alter table public.work_implementation_services enable row level security;
revoke all on public.work_implementation_services from anon, authenticated;
grant select, insert (client_id, name, monthly_minutes), update (monthly_minutes)
  on public.work_implementation_services to authenticated;

create policy "staff read implementation services" on public.work_implementation_services for select to authenticated
  using (public.work_is_staff() and public.work_can_see_client(client_id));
create policy "administrators add implementation services" on public.work_implementation_services for insert to authenticated
  with check (public.work_is_admin() and public.work_can_see_client(client_id));
create policy "administrators update implementation hours" on public.work_implementation_services for update to authenticated
  using (public.work_is_admin() and public.work_can_see_client(client_id));

alter table public.work_meetings add column implementation_service_id uuid
  references public.work_implementation_services(id) on delete set null;
grant insert (implementation_service_id) on public.work_meetings to authenticated;

create index work_meetings_implementation_usage_idx
  on public.work_meetings (implementation_service_id, ended_at)
  where implementation_service_id is not null and ended_at is not null;

create function public.work_check_meeting_service()
returns trigger language plpgsql set search_path = '' as $$
begin
  if new.implementation_service_id is not null and not exists (
    select 1 from public.work_implementation_services s
    join public.projects p on p.client_id = s.client_id
    where s.id = new.implementation_service_id and p.id = new.project_id
  ) then
    raise exception 'El servicio debe pertenecer al cliente del proyecto' using errcode = '23514';
  end if;
  return new;
end;
$$;

create trigger work_check_meeting_service
  before insert or update of implementation_service_id, project_id on public.work_meetings
  for each row execute function public.work_check_meeting_service();

create function public.work_implementation_balance(target_client uuid)
returns table (id uuid, name text, monthly_minutes integer, used_seconds double precision)
language sql stable security definer set search_path = '' as $$
  with period as (
    select date_trunc('month', now() at time zone 'America/Bogota') as local_start
  )
  select s.id, s.name, s.monthly_minutes,
    coalesce(sum(extract(epoch from (m.ended_at - m.started_at))), 0)::double precision
  from public.work_implementation_services s
  cross join period
  left join public.work_meetings m on m.implementation_service_id = s.id
    and m.ended_at >= (period.local_start at time zone 'America/Bogota')
    and m.ended_at < ((period.local_start + interval '1 month') at time zone 'America/Bogota')
  where s.client_id = target_client and public.work_is_staff()
    and public.work_can_see_client(target_client)
  group by s.id, s.name, s.monthly_minutes
  order by s.name;
$$;

revoke all on function public.work_implementation_balance(uuid) from public, anon;
grant execute on function public.work_implementation_balance(uuid) to authenticated;
