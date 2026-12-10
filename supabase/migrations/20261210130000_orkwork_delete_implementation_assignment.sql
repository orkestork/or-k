-- OR-K WORK — administrators can delete an implementation assignment (e.g. one created by mistake).
-- Timer sessions, time requests and client publications go with it (on delete cascade).
-- Returns the attachment paths so the app can remove the files from storage.

create function public.work_delete_implementation_assignment(target_assignment uuid)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  removed jsonb;
begin
  if not public.work_is_admin() then
    raise exception 'Solo un administrador puede eliminar asignaciones.' using errcode = '42501';
  end if;

  delete from public.work_implementation_assignments a
  using public.work_implementation_services s
  where a.id = target_assignment and s.id = a.service_id and public.work_can_see_client(s.client_id)
  returning a.attachments into removed;

  if not found then
    raise exception 'La asignación no existe o no tienes acceso.' using errcode = '22023';
  end if;
  return coalesce(removed, '[]'::jsonb);
end;
$$;

revoke all on function public.work_delete_implementation_assignment(uuid) from public, anon;
grant execute on function public.work_delete_implementation_assignment(uuid) to authenticated;
