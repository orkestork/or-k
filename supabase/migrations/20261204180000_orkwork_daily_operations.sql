alter table public.request_approvals
  add column version_id uuid references public.request_versions(id) on delete set null;

alter table public.requests
  add column source_meeting_id uuid references public.work_meetings(id) on delete set null,
  add column source_commitment_key text,
  add constraint requests_source_commitment_unique unique (source_meeting_id, source_commitment_key);

alter table public.work_push_subscriptions
  add column notify_assignments boolean not null default true,
  add column notify_meetings boolean not null default true,
  add column notify_deadlines boolean not null default false;

create table public.work_push_deadline_deliveries (
  user_id uuid not null references public.profiles(id) on delete cascade,
  request_id text not null references public.requests(id) on delete cascade,
  deadline timestamptz not null,
  primary key (user_id, request_id, deadline)
);
alter table public.work_push_deadline_deliveries enable row level security;
revoke all on public.work_push_deadline_deliveries from public, anon, authenticated;
grant select, insert, delete on public.work_push_deadline_deliveries to service_role;

create function public.work_record_version_review(
  target_request text,
  expected_stage public.work_state,
  review_decision text,
  review_note text,
  expected_version uuid,
  require_version_match boolean
) returns void
language plpgsql security invoker set search_path = ''
as $$
declare
  current_request public.requests%rowtype;
  current_version uuid;
  target_stage public.work_state;
begin
  select * into current_request from public.requests where id = target_request for update;
  if not found or not public.work_is_staff() or current_request.state is distinct from expected_stage
    or current_request.state not in ('copy_review', 'creative_review', 'account_review', 'client_review') then
    raise exception 'La solicitud ya no está en esa etapa de revisión.';
  end if;

  if current_request.state <> 'client_review' and current_request.approver_id is not null
    and current_request.approver_id is distinct from auth.uid()
    and public.work_substitute_of(current_request.approver_id) is distinct from auth.uid()
    and public.work_perm('team') is distinct from 'edit' then
    raise exception 'No tienes permiso para aprobar esta etapa.';
  end if;

  if review_decision is null or review_decision not in ('approved', 'changes_requested')
    or length(coalesce(review_note, '')) > 2000
    or (review_decision = 'changes_requested' and coalesce(btrim(review_note), '') = '') then
    raise exception 'Indica una decisión y especifica los ajustes cuando corresponda.';
  end if;

  select id into current_version from public.request_versions where request_id = target_request
    order by uploaded_at desc, id desc limit 1;
  if require_version_match and current_version is distinct from expected_version then
    raise exception 'Hay una versión nueva. Abre la solicitud y revisa el archivo actualizado.';
  end if;

  target_stage := case
    when review_decision = 'changes_requested' and expected_stage = 'copy_review' then 'design'
    when review_decision = 'changes_requested' then 'adjustments'
    when expected_stage = 'copy_review' then 'creative_review'
    when expected_stage = 'creative_review' then 'account_review'
    when expected_stage = 'account_review' then 'client_review'
    else 'approved'
  end;

  insert into public.request_approvals (request_id, stage, decision, by_id, note, version_id)
    values (target_request, expected_stage, review_decision, auth.uid(), coalesce(review_note, ''), current_version);
  update public.requests set state = target_stage, updated_at = now() where id = target_request;
end;
$$;
revoke all on function public.work_record_version_review(text, public.work_state, text, text, uuid, boolean) from public, anon;
grant execute on function public.work_record_version_review(text, public.work_state, text, text, uuid, boolean) to authenticated;
