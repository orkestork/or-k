-- The server validates the confirmation code before deleting with its service role.
revoke delete on public.clients from public, anon, authenticated;

create function public.work_delete_empty_client(target_id uuid)
returns boolean
language plpgsql set search_path = ''
as $$
begin
  perform 1 from public.clients where id = target_id for update;
  if not found then
    return false;
  end if;

  if exists (select 1 from public.projects where client_id = target_id)
    or exists (select 1 from public.requests where client_id = target_id)
    or exists (select 1 from public.client_docs where client_id = target_id)
    or exists (select 1 from public.assets where client_id = target_id)
    or exists (select 1 from public.calendar_events where client_id = target_id)
    or exists (select 1 from public.profiles where client_id = target_id)
    or exists (select 1 from public.fin_income where client_id = target_id)
    or exists (select 1 from public.fin_expenses where client_id = target_id)
  then
    raise exception using errcode = 'P0001',
      message = 'El cliente tiene registros vinculados. Puedes desactivarlo para conservar su historial.';
  end if;

  delete from public.clients where id = target_id;
  return true;
end;
$$;

revoke all on function public.work_delete_empty_client(uuid) from public, anon, authenticated;
grant execute on function public.work_delete_empty_client(uuid) to service_role;
