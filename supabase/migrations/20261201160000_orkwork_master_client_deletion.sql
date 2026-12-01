-- Preserve the linked-record checks and permit deletion only through the master account.
revoke execute on function public.work_delete_empty_client(uuid) from service_role;

create function public.work_confirm_client_delete(target_id uuid, confirmation text)
returns boolean
language plpgsql security definer set search_path = ''
as $$
declare
  client_name text;
begin
  if not exists (
    select 1 from public.profiles
    where id = auth.uid() and active and role = 'super_admin'
  ) then
    raise exception using errcode = '42501', message = 'Solo la cuenta maestra puede eliminar clientes.';
  end if;

  select name into client_name from public.clients where id = target_id for update;
  if not found then
    return false;
  end if;

  if btrim(confirmation) is distinct from btrim(client_name) then
    raise exception using errcode = 'P0001', message = 'El nombre de confirmación no coincide.';
  end if;

  return public.work_delete_empty_client(target_id);
end;
$$;

revoke all on function public.work_confirm_client_delete(uuid, text) from public, anon;
grant execute on function public.work_confirm_client_delete(uuid, text) to authenticated;
