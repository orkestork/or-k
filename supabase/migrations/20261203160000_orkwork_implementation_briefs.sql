alter table public.work_implementation_assignments
  add column starts_on date,
  add column due_on date,
  add column reference_urls text[] not null default '{}',
  add column milestones jsonb not null default '[]',
  add column attachments jsonb not null default '[]',
  add constraint implementation_schedule_valid check (
    (starts_on is null and due_on is null) or
    (starts_on is not null and due_on is not null and isfinite(starts_on) and isfinite(due_on) and due_on >= starts_on)
  );

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('work-implementation', 'work-implementation', false, 10485760, array[
  'image/jpeg','image/png','image/webp','image/gif','application/pdf','text/plain','text/csv',
  'application/msword','application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'application/vnd.ms-excel','application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  'application/vnd.ms-powerpoint','application/vnd.openxmlformats-officedocument.presentationml.presentation'
]);

create function public.work_can_access_implementation_file(object_name text, deleting boolean default false)
returns boolean language sql stable security definer set search_path = '' as $$
  select public.work_is_staff() and (
    (public.work_is_admin() and split_part(object_name, '/', 1) = auth.uid()::text
      and (not deleting or not exists (
        select 1 from public.work_implementation_assignments a where a.attachments @> jsonb_build_array(jsonb_build_object('path', object_name))
      )))
    or (not deleting and exists (
      select 1 from public.work_implementation_assignments a
      join public.work_implementation_services s on s.id = a.service_id
      where a.attachments @> jsonb_build_array(jsonb_build_object('path', object_name))
        and (a.assignee_id = auth.uid() or (public.work_is_admin() and public.work_can_see_client(s.client_id)))
    ))
  );
$$;

revoke all on function public.work_can_access_implementation_file(text, boolean) from public, anon;
grant execute on function public.work_can_access_implementation_file(text, boolean) to authenticated;

create policy "administrators upload implementation briefs" on storage.objects for insert to authenticated
  with check (bucket_id = 'work-implementation' and public.work_is_admin()
    and split_part(name, '/', 1) = auth.uid()::text
    and name ~ '^[0-9a-f-]{36}/[0-9a-f-]{36}/[0-9a-f-]{36}$');
create policy "staff read authorized implementation briefs" on storage.objects for select to authenticated
  using (bucket_id = 'work-implementation' and public.work_can_access_implementation_file(name));
create policy "admin removes unlinked implementation drafts" on storage.objects for delete to authenticated
  using (bucket_id = 'work-implementation' and public.work_can_access_implementation_file(name, true));

create function public.work_create_implementation_brief(
  draft_id uuid, target_project uuid, target_service uuid, target_assignee uuid,
  task_title text, task_instructions text, budget_minutes integer,
  planned_start date, planned_due date, refs text[], schedule jsonb, files jsonb
)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  saved_files jsonb;
begin
  if not public.work_is_admin() then
    raise exception 'Solo un administrador puede asignar trabajo.' using errcode = '42501';
  end if;

  perform pg_advisory_xact_lock(hashtextextended(draft_id::text, 0));
  select a.attachments into saved_files from public.work_implementation_assignments a
    where a.id = draft_id and a.assigned_by = auth.uid();
  if found then return saved_files; end if;

  if planned_start is null or planned_due is null or not isfinite(planned_start)
    or not isfinite(planned_due) or planned_due < planned_start
    or cardinality(refs) > 12 or jsonb_typeof(schedule) is distinct from 'array'
    or jsonb_typeof(files) is distinct from 'array' then
    raise exception 'Revisa las fechas y los materiales.' using errcode = '22023';
  end if;

  if jsonb_array_length(schedule) > 8 or jsonb_array_length(files) > 8
    or exists (select 1 from unnest(refs) ref where ref is null or ref !~* '^https?://[^[:space:]]+$' or char_length(ref) > 2000)
    or exists (
      select 1 from jsonb_array_elements(schedule) milestone
      where coalesce(char_length(btrim(milestone->>'label')), 0) not between 1 and 160
        or coalesce(milestone->>'date', '') not between to_char(planned_start,'YYYY-MM-DD') and to_char(planned_due,'YYYY-MM-DD')
        or coalesce(milestone->>'date', '') !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$'
        or not pg_input_is_valid(milestone->>'date', 'date')
    )
    or exists (
      select 1 from jsonb_array_elements(files) attachment
      where coalesce(char_length(btrim(attachment->>'name')), 0) not between 1 and 255
        or coalesce(attachment->>'path', '') !~ ('^' || auth.uid()::text || '/' || draft_id::text || '/[0-9a-f-]{36}$')
        or not exists (
          select 1 from storage.objects o where o.bucket_id = 'work-implementation' and o.name = attachment->>'path'
        )
    ) then
    raise exception 'Revisa los enlaces, los hitos y los archivos adjuntos.' using errcode = '22023';
  end if;

  insert into public.work_implementation_assignments
    (id, project_id, service_id, assignee_id, title, instructions, assigned_minutes, assigned_by,
      starts_on, due_on, reference_urls, milestones, attachments)
  select draft_id, p.id, s.id, u.id, btrim(task_title), btrim(task_instructions), budget_minutes, auth.uid(),
    planned_start, planned_due, refs, schedule, files
  from public.work_implementation_services s
  join public.clients c on c.id = s.client_id
  join public.profiles u on u.id = target_assignee
  left join public.projects p on p.id = target_project and p.client_id = c.id and p.status = 'active'
  where s.id = target_service and c.active and u.active and u.role <> 'client'
    and public.work_can_see_client(c.id)
    and (target_project is null or (p.id is not null and public.work_can_see_project(p.id)));

  if not found then
    raise exception 'Selecciona un cliente, servicio y responsable disponibles.' using errcode = '22023';
  end if;

  insert into public.notifications (for_user_id, kind, body, href)
  values (target_assignee, 'assignment', 'Tienes trabajo asignado: ' || btrim(task_title),
    '/work/meetings/implementation?assignment=' || draft_id::text || '#assignment-' || draft_id::text);
  return files;
end;
$$;

create function public.work_implementation_task_board(target_assignment uuid default null)
returns table (
  id uuid, title text, instructions text, client_name text, project_name text, service_name text,
  assignee_id uuid, assignee_name text, assigned_minutes integer, delivered_minutes integer,
  delivery text, submitted_at timestamptz, approved_at timestamptz, client_id uuid,
  starts_on date, due_on date, reference_urls text[], milestones jsonb, attachments jsonb
)
language sql stable security definer set search_path = '' as $$
  select i.*, s.client_id, a.starts_on, a.due_on, a.reference_urls, a.milestones, a.attachments
  from public.work_implementation_inbox() i
  join public.work_implementation_assignments a on a.id = i.id
  join public.work_implementation_services s on s.id = a.service_id
  where target_assignment is null or a.id = target_assignment
  order by (i.approved_at is not null), i.submitted_at nulls last, a.assigned_at desc;
$$;

revoke all on function public.work_create_implementation_brief(uuid, uuid, uuid, uuid, text, text, integer, date, date, text[], jsonb, jsonb),
  public.work_implementation_task_board(uuid) from public, anon;
grant execute on function public.work_create_implementation_brief(uuid, uuid, uuid, uuid, text, text, integer, date, date, text[], jsonb, jsonb),
  public.work_implementation_task_board(uuid) to authenticated;
