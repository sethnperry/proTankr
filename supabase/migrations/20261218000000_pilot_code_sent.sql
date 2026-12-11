-- When a pilot driver was last sent a sign-in code, so a repeat request can be rate limited.
alter table public.pilot_members add column if not exists last_code_at timestamptz;
