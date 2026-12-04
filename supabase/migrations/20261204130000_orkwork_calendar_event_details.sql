alter table public.calendar_events
  add column has_time boolean not null default false,
  add column location text not null default '' check (char_length(location) <= 500),
  add column notes text not null default '' check (char_length(notes) <= 2000);
