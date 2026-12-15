-- Clients hand in whole folders of documents on their tasks: allow large files, compressed folders,
-- videos and electronic invoices (XML), and up to 50 documents per task.
update storage.buckets
  set file_size_limit = 524288000,
    allowed_mime_types = array[
      'image/jpeg','image/png','image/webp','image/gif','image/heic','application/pdf','text/plain','text/csv',
      'application/msword','application/vnd.openxmlformats-officedocument.wordprocessingml.document',
      'application/vnd.ms-excel','application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      'application/vnd.ms-powerpoint','application/vnd.openxmlformats-officedocument.presentationml.presentation',
      'application/zip','application/x-zip-compressed','application/vnd.rar','application/x-rar-compressed',
      'application/x-7z-compressed','application/xml','text/xml','video/mp4','video/quicktime'
    ]
  where id = 'work-commitment-files';

create or replace function public.work_attach_commitment_file(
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
      where publication_id = target_publication and side = target_side and item_hash = target_hash) >= 50 then
    raise exception 'Cada tarea admite hasta 50 documentos.' using errcode = '22023';
  end if;

  insert into public.work_implementation_commitment_files (publication_id, side, item_hash, path, name, uploaded_by)
  values (target_publication, target_side, target_hash, file_path, btrim(file_name), auth.uid());
end;
$$;
