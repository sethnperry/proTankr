-- The petition asks for name, shift (day or night), email and a drawn signature.
alter table public.petition_signatures add column if not exists shift text check (shift in ('day','night'));
