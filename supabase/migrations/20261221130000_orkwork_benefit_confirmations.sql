-- Whoever pays payroll also confirms the benefits once paid, in the same table:
-- part 1-2 = the month's payments, 3 = prima (period June or December),
-- 4 = cesantías of the year and 5 = their interest (period December of that year).
alter table public.hr_pay_confirmations drop constraint if exists hr_pay_confirmations_part_check;
alter table public.hr_pay_confirmations add constraint hr_pay_confirmations_part_check check (part between 1 and 5);
