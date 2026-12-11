-- Tell O R-K when a client leaves a document on a task or hands a task in for review.
-- Recipients: active administrators and the client's account manager.
create function public.work_notify_client_followup(target_publication uuid, target_hash text, verb text, notice_kind text)
returns void language plpgsql security definer set search_path = '' as $$
declare
  publication public.work_implementation_publications%rowtype;
  client_name text;
  task text;
  message text;
  link text;
begin
  select * into publication from public.work_implementation_publications where id = target_publication;
  if not found then return; end if;
  select c.name into client_name from public.clients c where c.id = publication.client_id;
  select item into task from jsonb_array_elements_text(publication.responsibilities) item where md5(item) = target_hash limit 1;
  task := coalesce(nullif(btrim(regexp_replace(task, '^[^|:]{1,100}\s*[|:]\s*', '')), ''), 'una tarea');
  message := coalesce(client_name, 'El cliente') || ' ' || verb || ': ' || left(task, 140) || case when char_length(task) > 140 then '…' else '' end;
  link := '/work/clients/' || publication.client_id::text || '/followup?vista=pendientes';

  insert into public.notifications (for_user_id, kind, body, href)
  select p.id, notice_kind, message, link
  from public.profiles p
  where p.active and p.role <> 'client'
    and (p.role in ('super_admin', 'agency_director')
      or p.id = (select c.account_manager_id from public.clients c where c.id = publication.client_id))
    -- Several files dropped at once make one notice, not one per file.
    and not exists (
      select 1 from public.notifications n
      where n.for_user_id = p.id and n.body = message and n.at > now() - interval '10 minutes'
    );
end;
$$;

revoke all on function public.work_notify_client_followup(uuid, text, text, text) from public, anon, authenticated;

create function public.work_commitment_file_notice()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if public.work_my_role() = 'client' then
    perform public.work_notify_client_followup(new.publication_id, new.item_hash, 'subió un documento a la tarea', 'status');
  end if;
  return new;
end;
$$;

create trigger work_commitment_file_notice after insert on public.work_implementation_commitment_files
  for each row execute function public.work_commitment_file_notice();

create function public.work_commitment_review_notice()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.side = 'client' and new.status = 'in_review'
    and (tg_op = 'INSERT' or old.status is distinct from 'in_review')
    and public.work_my_role() = 'client' then
    perform public.work_notify_client_followup(new.publication_id, new.item_hash, 'entregó para revisión', 'approval');
  end if;
  return new;
end;
$$;

create trigger work_commitment_review_notice after insert or update on public.work_implementation_commitment_reviews
  for each row execute function public.work_commitment_review_notice();
