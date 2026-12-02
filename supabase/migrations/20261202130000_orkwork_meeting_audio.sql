create table public.work_meeting_recordings (
  meeting_id uuid primary key references public.work_meetings(id) on delete cascade,
  consent_by uuid references public.profiles(id) on delete set null default auth.uid(),
  consent_at timestamptz not null default now(),
  capture_id uuid not null,
  segment_count integer check (segment_count between 1 and 160),
  queued_at timestamptz,
  next_attempt_at timestamptz,
  failures integer not null default 0,
  transcribed_segments integer not null default 0,
  processing_error text,
  transcript text,
  documents jsonb,
  processing_until timestamptz,
  processed_at timestamptz
);

alter table public.work_meeting_recordings enable row level security;
revoke all on public.work_meeting_recordings from anon, authenticated;
grant select on public.work_meeting_recordings to authenticated;
grant insert (meeting_id, capture_id) on public.work_meeting_recordings to authenticated;
grant all on public.work_meeting_recordings to service_role;

create policy "staff read meeting recordings" on public.work_meeting_recordings for select to authenticated
  using (exists (select 1 from public.work_meetings m where m.id = meeting_id));

create policy "staff confirms recording consent" on public.work_meeting_recordings for insert to authenticated
  with check (public.work_perm('operation') = 'edit' and exists (
    select 1 from public.work_meetings m where m.id = meeting_id and m.started_at is not null and m.ended_at is null
  ));

create table public.work_meeting_transcript_parts (
  meeting_id uuid not null references public.work_meeting_recordings(meeting_id) on delete cascade,
  position integer not null check (position between 0 and 159),
  transcript text not null,
  primary key (meeting_id, position)
);
alter table public.work_meeting_transcript_parts enable row level security;
revoke all on public.work_meeting_transcript_parts from anon, authenticated;
grant all on public.work_meeting_transcript_parts to service_role;

create index work_meeting_recordings_queue_idx
  on public.work_meeting_recordings(next_attempt_at) where queued_at is not null and documents is null;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('work-meeting-audio', 'work-meeting-audio', false, 6000000, array[
  'audio/webm', 'audio/mp4', 'audio/ogg', 'video/webm', 'video/mp4'
]);

create policy "staff reads private meeting audio" on storage.objects for select to authenticated
  using (bucket_id = 'work-meeting-audio' and exists (
    select 1 from public.work_meeting_recordings r where split_part(name, '/', 1) = r.meeting_id::text
      and name = r.meeting_id::text || '/' || r.capture_id::text || '/' || lpad(split_part(name, '/', 3), 3, '0')
      and split_part(name, '/', 3) ~ '^(0[0-9][0-9]|1[0-5][0-9])$'
  ));

create policy "recording owner uploads private meeting audio" on storage.objects for insert to authenticated
  with check (bucket_id = 'work-meeting-audio' and public.work_perm('operation') = 'edit' and exists (
    select 1 from public.work_meeting_recordings r
    where r.consent_by = auth.uid() and r.segment_count is null and split_part(name, '/', 1) = r.meeting_id::text
      and name = r.meeting_id::text || '/' || r.capture_id::text || '/' || lpad(split_part(name, '/', 3), 3, '0')
      and split_part(name, '/', 3) ~ '^(0[0-9][0-9]|1[0-5][0-9])$'
  ));
