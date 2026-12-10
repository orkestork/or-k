-- OR-K WORK — HR confirms each payroll payment once it is made, so finance only subtracts
-- payroll that was actually paid. One row per person, month and payment
-- (part 1 = the month's only or first payment, part 2 = the second fortnight).

create table if not exists public.hr_pay_confirmations (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  period text not null check (period ~ '^\d{4}-\d{2}$'),
  part int not null default 1 check (part in (1, 2)),
  amount numeric(14, 2) not null check (amount >= 0),
  paid_on date not null default current_date,
  created_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  unique (user_id, period, part)
);

alter table public.hr_pay_confirmations enable row level security;

drop policy if exists "pay confirmations read" on public.hr_pay_confirmations;
create policy "pay confirmations read" on public.hr_pay_confirmations for select to authenticated
  using (public.work_hr_reads() or public.work_sees_pay() or public.work_perm('finance') in ('view', 'edit'));

drop policy if exists "pay confirmations insert" on public.hr_pay_confirmations;
create policy "pay confirmations insert" on public.hr_pay_confirmations for insert to authenticated
  with check (public.work_is_hr() or public.work_perm('finance') = 'edit');

drop policy if exists "pay confirmations delete" on public.hr_pay_confirmations;
create policy "pay confirmations delete" on public.hr_pay_confirmations for delete to authenticated
  using (public.work_is_hr() or public.work_perm('finance') = 'edit');
