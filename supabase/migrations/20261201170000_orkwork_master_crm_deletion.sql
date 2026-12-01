revoke delete on public.crm_records from public, anon, authenticated;

create function public.work_confirm_crm_delete(target_id uuid, confirmation text)
returns boolean
language plpgsql security definer set search_path = ''
as $$
declare
  company_name text;
begin
  if not exists (
    select 1 from public.profiles
    where id = auth.uid() and active and role = 'super_admin'
  ) then
    raise exception using errcode = '42501', message = 'Solo la cuenta maestra puede eliminar prospectos.';
  end if;

  select company into company_name from public.crm_records where id = target_id for update;
  if not found then
    return false;
  end if;

  if btrim(confirmation) is distinct from btrim(company_name) then
    raise exception using errcode = 'P0001', message = 'El nombre de confirmación no coincide.';
  end if;

  delete from public.crm_records where id = target_id;
  return true;
end;
$$;

revoke all on function public.work_confirm_crm_delete(uuid, text) from public, anon;
grant execute on function public.work_confirm_crm_delete(uuid, text) to authenticated;
