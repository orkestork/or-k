-- A client can be a group of companies (GEU: Universal, Incoldex, Unipars, ...).
-- The portal splits its tasks by company: each task is placed by the company its text names,
-- unless O R-K placed it by hand.
alter table public.clients
  add column companies text[] not null default '{}'
    check (cardinality(companies) <= 20);

create table public.work_implementation_commitment_companies (
  publication_id uuid not null references public.work_implementation_publications(id) on delete cascade,
  side text not null check (side in ('client','ork','joint')),
  item_hash text not null,
  company text not null check (char_length(company) between 1 and 80),
  assigned_at timestamptz not null default clock_timestamp(),
  assigned_by uuid references public.profiles(id) on delete set null,
  primary key (publication_id, side, item_hash)
);

alter table public.work_implementation_commitment_companies enable row level security;
revoke all on public.work_implementation_commitment_companies from public, anon, authenticated;

-- The companies O R-K placed by hand for a client's tasks.
create function public.work_commitment_companies(target_client uuid)
returns table (publication_id uuid, side text, item_hash text, company text)
language sql stable security definer set search_path = '' as $$
  select a.publication_id, a.side, a.item_hash, a.company
  from public.work_implementation_commitment_companies a
  join public.work_implementation_publications p on p.id = a.publication_id
  where p.client_id = target_client and (
    public.work_is_client_of(target_client)
    or (public.work_is_staff() and public.work_can_see_client(target_client))
  );
$$;

-- Places a task in one of its client's companies; a null or empty company goes back to automatic.
create function public.work_set_commitment_company(
  target_publication uuid, target_side text, target_hash text, target_company text
)
returns void
language plpgsql security definer set search_path = '' as $$
declare
  publication public.work_implementation_publications%rowtype;
  found_items jsonb;
begin
  select * into publication from public.work_implementation_publications where id = target_publication;
  if not found or not (public.work_is_staff() and public.work_can_see_client(publication.client_id)) then
    raise exception 'No puedes cambiar la empresa de esta tarea.' using errcode = '42501';
  end if;

  found_items := case target_side when 'client' then publication.responsibilities
    when 'ork' then publication.team_responsibilities when 'joint' then publication.joint_responsibilities end;
  if found_items is null or not exists (select 1 from jsonb_array_elements_text(found_items) item where md5(item) = target_hash) then
    raise exception 'Esta tarea ya no está disponible.' using errcode = '22023';
  end if;

  if coalesce(btrim(target_company), '') = '' then
    delete from public.work_implementation_commitment_companies
      where publication_id = target_publication and side = target_side and item_hash = target_hash;
    return;
  end if;

  if not exists (select 1 from public.clients c where c.id = publication.client_id and btrim(target_company) = any(c.companies)) then
    raise exception 'Esa empresa no pertenece al cliente.' using errcode = '22023';
  end if;

  insert into public.work_implementation_commitment_companies (publication_id, side, item_hash, company, assigned_by)
  values (target_publication, target_side, target_hash, btrim(target_company), auth.uid())
  on conflict (publication_id, side, item_hash) do update
    set company = excluded.company, assigned_by = excluded.assigned_by, assigned_at = clock_timestamp();
end;
$$;

revoke all on function public.work_commitment_companies(uuid),
  public.work_set_commitment_company(uuid,text,text,text) from public, anon;
grant execute on function public.work_commitment_companies(uuid),
  public.work_set_commitment_company(uuid,text,text,text) to authenticated;

-- GEU's companies.
update public.clients
  set companies = array['Universal','Incoldex','Unipars','Crece Campo','Smile Motions','GEU Structure']
  where lower(btrim(name)) = 'geu';
