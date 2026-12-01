-- Employee files are available only with explicit HR or payroll access.
drop policy "hr read own or hr" on public.hr_profiles;
create policy "hr profiles read" on public.hr_profiles for select to authenticated
  using (public.work_hr_reads() or public.work_sees_pay());

alter policy "hr write hr" on public.hr_profiles
  with check (public.work_is_hr());
drop policy "hr update own or hr" on public.hr_profiles;
create policy "hr profiles update" on public.hr_profiles for update to authenticated
  using (public.work_is_hr()) with check (public.work_is_hr());

alter policy "hr docs read" on public.hr_documents
  using (public.work_hr_reads());
alter policy "hr docs write" on public.hr_documents
  with check (public.work_is_hr());

alter policy "settings staff read" on public.org_settings
  using (public.work_is_staff() and
    (key <> 'payroll' or public.work_hr_reads() or public.work_sees_pay()));

create or replace function public.work_can_see_path(path text)
returns boolean
language sql stable security definer set search_path = public
as $$
  select case (storage.foldername(path))[1]
    when 'requests' then public.work_can_see_request((storage.foldername(path))[2])
    when 'minutes' then public.work_can_see_request((storage.foldername(path))[2])
    when 'clients' then
      case when (storage.foldername(path))[2] = 'pending' then public.work_sees_all()
           else public.work_can_see_client(nullif((storage.foldername(path))[2], '')::uuid) end
    when 'hr' then public.work_is_hr()
    when 'finance' then public.work_sees_finance()
    else public.work_sees_all()
  end
$$;

create policy "work hr files read" on storage.objects for select to authenticated
  using (bucket_id = 'work' and (storage.foldername(name))[1] = 'hr' and public.work_hr_reads());
