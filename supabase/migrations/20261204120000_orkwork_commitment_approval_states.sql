alter table public.work_implementation_commitment_reviews
  add column status text check (status in ('pending', 'in_progress', 'in_review', 'approved')),
  add column feedback text check (char_length(feedback) <= 1000);

create function public.work_implementation_followup_status(target_client uuid)
returns table (
  publication_id uuid, side text, item_hash text, item text, source_title text,
  published_at timestamptz, completed boolean, reviewed_at timestamptz, status text, feedback text
)
language sql stable security definer set search_path = '' as $$
  select f.*, coalesce(r.status, case when f.completed then 'approved' else 'pending' end), r.feedback
  from public.work_implementation_followup(target_client) f
  left join public.work_implementation_commitment_reviews r
    on r.publication_id = f.publication_id and r.side = f.side and r.item_hash = f.item_hash
  order by f.published_at desc, f.side, f.item;
$$;

create function public.work_transition_implementation_commitment(
  target_publication uuid, target_side text, target_hash text, expected_status text, next_status text, note text
)
returns void
language plpgsql security definer set search_path = '' as $$
declare
  publication public.work_implementation_publications%rowtype;
  found_items jsonb;
  current_status text;
  current_feedback text;
  administrator boolean;
begin
  select * into publication from public.work_implementation_publications where id = target_publication for share;
  administrator := public.work_is_admin() and public.work_can_see_client(publication.client_id);
  if not found or not coalesce((
    administrator or (target_side = 'client' and public.work_my_role() = 'client'
      and public.work_my_client() = publication.client_id
      and exists (select 1 from public.clients c where c.id = publication.client_id and c.active))
  ), false) then
    raise exception 'No puedes cambiar este compromiso.' using errcode = '42501';
  end if;

  found_items := case target_side when 'client' then publication.responsibilities
    when 'ork' then publication.team_responsibilities when 'joint' then publication.joint_responsibilities end;
  if not exists (select 1 from jsonb_array_elements_text(found_items) item where md5(item) = target_hash) then
    raise exception 'Este compromiso ya no está disponible.' using errcode = '22023';
  end if;

  perform pg_advisory_xact_lock(hashtextextended(target_publication::text || ':' || target_side || ':' || target_hash, 0));
  select coalesce(r.status, case when r.completed then 'approved' else 'pending' end), r.feedback
    into current_status, current_feedback from public.work_implementation_commitment_reviews r
    where r.publication_id = target_publication and r.side = target_side and r.item_hash = target_hash;
  current_status := coalesce(current_status, 'pending');

  if current_status is distinct from expected_status then
    raise exception 'El estado cambió. Actualiza la página e inténtalo de nuevo.' using errcode = '22023';
  end if;
  if next_status is null or not (
    (current_status = 'pending' and next_status in ('in_progress', 'in_review'))
    or (current_status = 'in_progress' and next_status = 'in_review')
    or (administrator and current_status = 'in_review' and next_status in ('approved', 'in_progress'))
    or (administrator and current_status = 'approved' and next_status = 'in_progress')
  ) then
    raise exception 'Ese cambio de estado no está permitido.' using errcode = '22023';
  end if;
  if current_status = 'in_review' and next_status = 'in_progress' then
    if coalesce(char_length(btrim(note)), 0) not between 1 and 1000 then
      raise exception 'Escribe una observación para devolver la tarea.' using errcode = '22023';
    end if;
    current_feedback := btrim(note);
  elsif next_status = 'approved' or current_status = 'approved' then
    current_feedback := null;
  end if;

  insert into public.work_implementation_commitment_reviews (publication_id, side, item_hash, completed, reviewed_by, status, feedback)
  values (target_publication, target_side, target_hash, next_status = 'approved', auth.uid(), next_status, current_feedback)
  on conflict (publication_id, side, item_hash) do update
    set completed = excluded.completed, reviewed_by = excluded.reviewed_by, status = excluded.status,
      feedback = excluded.feedback, reviewed_at = clock_timestamp();
end;
$$;

revoke execute on function public.work_review_implementation_commitment(uuid,text,text,boolean) from authenticated;
revoke all on function public.work_implementation_followup_status(uuid),
  public.work_transition_implementation_commitment(uuid,text,text,text,text,text) from public, anon;
grant execute on function public.work_implementation_followup_status(uuid),
  public.work_transition_implementation_commitment(uuid,text,text,text,text,text) to authenticated;
