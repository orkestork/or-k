-- OR-K WORK — the money actually in the bank on a given day, as finance reads it from the bank.
-- Finance shows today's money as the latest of these plus the confirmed income and payments after it.
create table if not exists public.fin_cash_counts (
  id uuid primary key default gen_random_uuid(),
  counted_on date not null,
  amount numeric(14, 2) not null,
  note text not null default '' check (char_length(note) <= 200),
  created_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now()
);

create index if not exists fin_cash_counts_day_idx on public.fin_cash_counts (counted_on desc, created_at desc);

alter table public.fin_cash_counts enable row level security;
revoke all on public.fin_cash_counts from anon;
grant select, insert, delete on public.fin_cash_counts to authenticated;

drop policy if exists "cash counts read" on public.fin_cash_counts;
create policy "cash counts read" on public.fin_cash_counts for select to authenticated
  using (public.work_sees_finance());
drop policy if exists "cash counts insert" on public.fin_cash_counts;
create policy "cash counts insert" on public.fin_cash_counts for insert to authenticated
  with check (public.work_perm('finance') = 'edit');
drop policy if exists "cash counts delete" on public.fin_cash_counts;
create policy "cash counts delete" on public.fin_cash_counts for delete to authenticated
  using (public.work_perm('finance') = 'edit');
