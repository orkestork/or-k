-- The monthly bonus is confirmed apart from the payment it goes with: part 6.
alter table public.hr_pay_confirmations drop constraint if exists hr_pay_confirmations_part_check;
alter table public.hr_pay_confirmations add constraint hr_pay_confirmations_part_check check (part between 1 and 6);
