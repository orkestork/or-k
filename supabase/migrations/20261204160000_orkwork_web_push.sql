create table public.work_push_keys (
  id boolean primary key default true check (id),
  public_key text not null,
  private_key text not null
);

create table public.work_push_subscriptions (
  endpoint text primary key,
  user_id uuid not null references public.profiles(id) on delete cascade,
  p256dh text not null,
  auth_secret text not null
);

create index work_push_subscriptions_user_idx on public.work_push_subscriptions (user_id);

alter table public.work_push_keys enable row level security;
alter table public.work_push_subscriptions enable row level security;
revoke all on public.work_push_keys, public.work_push_subscriptions from public, anon, authenticated;
grant select, insert on public.work_push_keys to service_role;
grant select, insert, update, delete on public.work_push_subscriptions to service_role;
