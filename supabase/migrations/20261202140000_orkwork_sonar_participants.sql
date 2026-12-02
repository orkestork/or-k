create function public.work_valid_sonar_participants(roster jsonb)
returns boolean
language sql immutable strict set search_path = ''
as $$
  select case when jsonb_typeof(roster) <> 'array' then false else
    jsonb_array_length(roster) <= 24 and not exists (
      select 1 from jsonb_array_elements(roster) as entries(person)
      where jsonb_typeof(person) <> 'object'
        or coalesce(person->>'side', '') not in ('ork', 'cliente')
        or jsonb_typeof(person->'name') is distinct from 'string'
        or char_length(btrim(person->>'name')) not between 1 and 120
        or jsonb_typeof(person->'role') is distinct from 'string'
        or char_length(person->>'role') > 100
        or jsonb_typeof(person->'lead') is distinct from 'boolean'
        or person - array['side', 'name', 'role', 'lead'] <> '{}'::jsonb
    ) and not exists (
      select 1 from jsonb_array_elements(roster) as entries(person)
      group by person->>'side'
      having count(*) > 12
        or count(*) filter (where person->'lead' = 'true'::jsonb) <> 1
        or count(distinct lower(btrim(person->>'name'))) <> count(*)
    ) end
$$;

alter table public.work_meetings
  add column participants jsonb not null default '[]'::jsonb
    check (public.work_valid_sonar_participants(participants)),
  add column meeting_kind text check (meeting_kind in ('seguimiento', 'inicio', 'revision', 'planeacion', 'trabajo', 'cierre')),
  add column description text not null default '' check (char_length(description) <= 4000);

grant insert (participants, meeting_kind, description) on public.work_meetings to authenticated;
