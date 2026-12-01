-- Self-service returns a limited projection of the active employee's own file.
create function public.work_my_hr_profile()
returns jsonb
language sql stable security definer set search_path = ''
as $$
  select jsonb_build_object(
    'documentType', h.document_type,
    'documentNumber', h.document_number,
    'birthDate', h.birth_date,
    'phone', h.phone,
    'personalEmail', h.personal_email,
    'address', h.address,
    'city', h.city,
    'contractType', h.contract_type,
    'startDate', h.start_date,
    'endDate', h.end_date,
    'salary', h.salary,
    'salaryPeriod', h.salary_period,
    'eps', h.eps,
    'pensionFund', h.pension_fund,
    'severanceFund', h.severance_fund,
    'compensationFund', h.compensation_fund,
    'arl', h.arl
  )
  from public.hr_profiles h
  join public.profiles p on p.id = h.user_id
  where h.user_id = auth.uid() and p.active and p.role <> 'client'
$$;

revoke all on function public.work_my_hr_profile() from public, anon;
grant execute on function public.work_my_hr_profile() to authenticated;
