-- Documents a client leaves on one of its implementation commitments.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('work-commitment-files', 'work-commitment-files', false, 10485760, array[
  'image/jpeg','image/png','image/webp','image/gif','application/pdf','text/plain','text/csv',
  'application/msword','application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'application/vnd.ms-excel','application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  'application/vnd.ms-powerpoint','application/vnd.openxmlformats-officedocument.presentationml.presentation'
]);

create table public.work_implementation_commitment_files (
  id uuid primary key default gen_random_uuid(),
  publication_id uuid not null references public.work_implementation_publications(id) on delete cascade,
  side text not null check (side in ('client','ork','joint')),
  item_hash text not null,
  path text not null unique,
  name text not null check (char_length(name) between 1 and 255),
  uploaded_by uuid references public.profiles(id) on delete set null,
  uploaded_at timestamptz not null default clock_timestamp()
);
create index work_commitment_files_item on public.work_implementation_commitment_files (publication_id, side, item_hash);

alter table public.work_implementation_commitment_files enable row level security;
revoke all on public.work_implementation_commitment_files from public, anon, authenticated;

-- True when the caller is the active client user of target_client.
create function public.work_is_client_of(target_client uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select coalesce(public.work_my_role() = 'client' and public.work_my_client() = target_client
    and exists (select 1 from public.clients c where c.id = target_client and c.active), false);
$$;

create function public.work_can_read_commitment_file(object_name text)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.work_implementation_commitment_files f
    join public.work_implementation_publications p on p.id = f.publication_id
    where f.path = object_name and (
      public.work_is_client_of(p.client_id)
      or (public.work_is_staff() and public.work_can_see_client(p.client_id))
    )
  );
$$;

create policy "clients upload commitment files" on storage.objects for insert to authenticated
  with check (bucket_id = 'work-commitment-files'
    and public.work_my_role() = 'client'
    and split_part(name, '/', 1) = public.work_my_client()::text
    and name ~ '^[0-9a-f-]{36}/[0-9a-f-]{36}/[0-9a-f-]{36}$');
create policy "read linked commitment files" on storage.objects for select to authenticated
  using (bucket_id = 'work-commitment-files' and public.work_can_read_commitment_file(name));

create function public.work_commitment_files(target_client uuid)
returns table (id uuid, publication_id uuid, side text, item_hash text, name text, uploaded_at timestamptz, mine boolean)
language sql stable security definer set search_path = '' as $$
  select f.id, f.publication_id, f.side, f.item_hash, f.name, f.uploaded_at, f.uploaded_by = auth.uid()
  from public.work_implementation_commitment_files f
  join public.work_implementation_publications p on p.id = f.publication_id
  where p.client_id = target_client and (
    public.work_is_client_of(target_client)
    or (public.work_is_staff() and public.work_can_see_client(target_client))
  )
  order by f.uploaded_at;
$$;

create function public.work_commitment_file(target_file uuid)
returns table (path text, name text)
language sql stable security definer set search_path = '' as $$
  select f.path, f.name from public.work_implementation_commitment_files f
  where f.id = target_file and public.work_can_read_commitment_file(f.path);
$$;

create function public.work_attach_commitment_file(
  target_publication uuid, target_side text, target_hash text, file_path text, file_name text
)
returns void language plpgsql security definer set search_path = '' as $$
declare
  publication public.work_implementation_publications%rowtype;
begin
  select * into publication from public.work_implementation_publications where id = target_publication;
  if not found or target_side is distinct from 'client' or not public.work_is_client_of(publication.client_id) then
    raise exception 'No puedes adjuntar documentos a este compromiso.' using errcode = '42501';
  end if;
  if not exists (select 1 from jsonb_array_elements_text(publication.responsibilities) item where md5(item) = target_hash) then
    raise exception 'Este compromiso ya no está disponible.' using errcode = '22023';
  end if;
  if coalesce(char_length(btrim(file_name)), 0) not between 1 and 255
    or coalesce(file_path, '') !~ ('^' || publication.client_id::text || '/' || target_publication::text || '/[0-9a-f-]{36}$')
    or not exists (select 1 from storage.objects o where o.bucket_id = 'work-commitment-files' and o.name = file_path) then
    raise exception 'No se pudo registrar el documento.' using errcode = '22023';
  end if;

  perform pg_advisory_xact_lock(hashtextextended(target_publication::text || ':files:' || target_hash, 0));
  if (select count(*) from public.work_implementation_commitment_files
      where publication_id = target_publication and side = target_side and item_hash = target_hash) >= 10 then
    raise exception 'Cada tarea admite hasta 10 documentos.' using errcode = '22023';
  end if;

  insert into public.work_implementation_commitment_files (publication_id, side, item_hash, path, name, uploaded_by)
  values (target_publication, target_side, target_hash, file_path, btrim(file_name), auth.uid());
end;
$$;

-- Removes a document the caller uploaded (or any, for an administrator) and returns its storage path.
create function public.work_remove_commitment_file(target_file uuid)
returns text language plpgsql security definer set search_path = '' as $$
declare
  removed text;
begin
  delete from public.work_implementation_commitment_files f
  using public.work_implementation_publications p
  where f.id = target_file and p.id = f.publication_id and (
    (f.uploaded_by = auth.uid() and public.work_is_client_of(p.client_id))
    or (public.work_is_admin() and public.work_can_see_client(p.client_id))
  )
  returning f.path into removed;
  if removed is null then
    raise exception 'No puedes eliminar este documento.' using errcode = '42501';
  end if;
  return removed;
end;
$$;

revoke all on function public.work_is_client_of(uuid), public.work_can_read_commitment_file(text),
  public.work_commitment_files(uuid), public.work_commitment_file(uuid), public.work_attach_commitment_file(uuid,text,text,text,text),
  public.work_remove_commitment_file(uuid) from public, anon;
grant execute on function public.work_is_client_of(uuid), public.work_can_read_commitment_file(text),
  public.work_commitment_files(uuid), public.work_commitment_file(uuid), public.work_attach_commitment_file(uuid,text,text,text,text),
  public.work_remove_commitment_file(uuid) to authenticated;
