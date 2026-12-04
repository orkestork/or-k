alter table public.work_implementation_publications
  add column team_responsibilities jsonb not null default '[]' check (jsonb_typeof(team_responsibilities) = 'array'),
  add column joint_responsibilities jsonb not null default '[]' check (jsonb_typeof(joint_responsibilities) = 'array');

create table public.work_implementation_commitment_reviews (
  publication_id uuid not null references public.work_implementation_publications(id) on delete cascade,
  side text not null check (side in ('client','ork','joint')),
  item_hash text not null,
  completed boolean not null,
  reviewed_at timestamptz not null default clock_timestamp(),
  reviewed_by uuid references public.profiles(id) on delete set null,
  primary key (publication_id, side, item_hash)
);

alter table public.work_implementation_commitment_reviews enable row level security;
revoke all on public.work_implementation_commitment_reviews from public, anon, authenticated;

create function public.work_implementation_followup(target_client uuid)
returns table (
  publication_id uuid, side text, item_hash text, item text, source_title text,
  published_at timestamptz, completed boolean, reviewed_at timestamptz
)
language sql stable security definer set search_path = '' as $$
  select distinct p.id, x.side, md5(x.item), x.item, p.title, p.published_at,
    coalesce(r.completed, false), r.reviewed_at
  from public.work_implementation_publications p
  cross join lateral (
    select 'client'::text, v from jsonb_array_elements_text(p.responsibilities) v
    union all
    select 'ork', v from jsonb_array_elements_text(p.team_responsibilities) v
    union all
    select 'joint', v from jsonb_array_elements_text(p.joint_responsibilities) v
  ) x(side,item)
  left join public.work_implementation_commitment_reviews r
    on r.publication_id = p.id and r.side = x.side and r.item_hash = md5(x.item)
  where p.client_id = target_client and (
    (public.work_is_staff() and public.work_can_see_client(target_client))
    or (public.work_my_role() = 'client' and public.work_my_client() = target_client
        and exists (select 1 from public.clients c where c.id = target_client and c.active))
  )
  order by p.published_at desc, x.side, x.item;
$$;

create function public.work_review_implementation_commitment(
  target_publication uuid, target_side text, target_hash text, resolved boolean
)
returns void
language plpgsql security definer set search_path = '' as $$
declare
  publication public.work_implementation_publications%rowtype;
  found_items jsonb;
begin
  select * into publication from public.work_implementation_publications where id = target_publication for share;
  if not found or resolved is null or not (
    (public.work_is_admin() and public.work_can_see_client(publication.client_id))
    or (target_side = 'client' and public.work_my_role() = 'client'
      and public.work_my_client() = publication.client_id
      and exists (select 1 from public.clients c where c.id = publication.client_id and c.active))
  ) then
    raise exception 'No puedes cambiar este compromiso.' using errcode = '42501';
  end if;

  found_items := case target_side when 'client' then publication.responsibilities
    when 'ork' then publication.team_responsibilities when 'joint' then publication.joint_responsibilities end;
  if not exists (select 1 from jsonb_array_elements_text(found_items) item where md5(item) = target_hash) then
    raise exception 'El compromiso ya no está en la publicación.' using errcode = '22023';
  end if;

  insert into public.work_implementation_commitment_reviews (publication_id, side, item_hash, completed, reviewed_by)
  values (target_publication, target_side, target_hash, resolved, auth.uid())
  on conflict (publication_id, side, item_hash) do update
    set completed = excluded.completed, reviewed_by = excluded.reviewed_by, reviewed_at = clock_timestamp()
    where public.work_implementation_commitment_reviews.completed is distinct from excluded.completed;
end;
$$;

create function public.work_publish_implementation_followup(
  source_kind text, source_id uuid, public_title text, public_summary text, tasks jsonb, refs text[],
  unpublish boolean, team_tasks jsonb, joint_tasks jsonb
)
returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not unpublish then
    if jsonb_typeof(team_tasks) is distinct from 'array' or jsonb_typeof(joint_tasks) is distinct from 'array' then
      raise exception 'Revisa los compromisos de cada parte.' using errcode = '22023';
    end if;
    if jsonb_array_length(team_tasks) + jsonb_array_length(joint_tasks) > 40 or exists (
      select 1 from jsonb_array_elements(team_tasks || joint_tasks) item
      where jsonb_typeof(item) <> 'string' or char_length(btrim(item #>> '{}')) not between 1 and 500
    ) then
      raise exception 'Revisa los compromisos de cada parte.' using errcode = '22023';
    end if;
  end if;

  perform public.work_publish_implementation(source_kind, source_id, public_title, public_summary, tasks, refs, unpublish);
  if not unpublish then
    update public.work_implementation_publications set team_responsibilities = team_tasks, joint_responsibilities = joint_tasks
      where (source_kind = 'meeting' and meeting_id = source_id) or (source_kind = 'assignment' and assignment_id = source_id);
  end if;
end;
$$;

revoke all on function public.work_implementation_followup(uuid),
  public.work_review_implementation_commitment(uuid,text,text,boolean),
  public.work_publish_implementation_followup(text,uuid,text,text,jsonb,text[],boolean,jsonb,jsonb) from public, anon;
grant execute on function public.work_implementation_followup(uuid),
  public.work_review_implementation_commitment(uuid,text,text,boolean),
  public.work_publish_implementation_followup(text,uuid,text,text,jsonb,text[],boolean,jsonb,jsonb) to authenticated;
