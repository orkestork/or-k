create table public.work_portal_implementation_updates (
  client_id uuid primary key references public.clients(id) on delete cascade,
  changed_at timestamptz not null default clock_timestamp()
);

alter table public.work_portal_implementation_updates enable row level security;
revoke all on public.work_portal_implementation_updates from public, anon, authenticated;
grant select on public.work_portal_implementation_updates to authenticated;

create policy "clients receive their own implementation updates" on public.work_portal_implementation_updates
  for select to authenticated using (
    public.work_my_role() = 'client' and client_id = public.work_my_client()
    and exists (select 1 from public.clients c where c.id = client_id and c.active)
  );

create function public.work_signal_portal_implementation()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  prior jsonb := case when tg_op <> 'INSERT' then to_jsonb(old) end;
  next_row jsonb := case when tg_op <> 'DELETE' then to_jsonb(new) end;
begin
  if tg_table_name = 'work_implementation_services' then
    insert into public.work_portal_implementation_updates (client_id)
      select id from public.clients where id in ((prior->>'client_id')::uuid, (next_row->>'client_id')::uuid)
      order by id on conflict (client_id) do update set changed_at = clock_timestamp();
  else
    if tg_table_name = 'work_meetings' then
      prior := case when prior->>'ended_at' is not null then prior end;
      next_row := case when next_row->>'ended_at' is not null then next_row end;
    else
      prior := case when prior->>'approved_at' is not null then prior end;
      next_row := case when next_row->>'approved_at' is not null then next_row end;
    end if;

    insert into public.work_portal_implementation_updates (client_id)
      select distinct s.client_id from public.work_implementation_services s
      join public.clients c on c.id = s.client_id
      where s.id in (
        (coalesce(prior->>'implementation_service_id', prior->>'service_id'))::uuid,
        (coalesce(next_row->>'implementation_service_id', next_row->>'service_id'))::uuid
      )
      order by s.client_id on conflict (client_id) do update set changed_at = clock_timestamp();
  end if;
  return null;
end;
$$;

revoke all on function public.work_signal_portal_implementation() from public, anon, authenticated;

create trigger portal_implementation_plan_changed
  after insert or delete or update of monthly_minutes, monthly_minimum_minutes, period_minutes, starts_on, ends_on, client_id
  on public.work_implementation_services for each row execute function public.work_signal_portal_implementation();

create trigger portal_implementation_meeting_changed
  after insert or delete or update of started_at, ended_at, implementation_service_id
  on public.work_meetings for each row execute function public.work_signal_portal_implementation();

create trigger portal_implementation_delivery_changed
  after insert or delete or update of approved_at, charged_minutes, delivered_minutes, service_id
  on public.work_implementation_assignments for each row execute function public.work_signal_portal_implementation();

alter publication supabase_realtime add table public.work_portal_implementation_updates;
