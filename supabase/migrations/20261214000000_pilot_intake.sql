-- Pilot intake: drivers fill out a form (from the printed sell sheet's QR code); the organizer reviews each one and sets the
-- driver up by hand. Written only by the intake route (service role); readable and updatable by the owner.
create table if not exists public.pilot_intake (
  intake_id uuid primary key default gen_random_uuid(),
  name text not null,
  email text not null,
  phone text not null,
  employer text,
  truck_number text,
  region text,
  local_area text,
  note text,
  consent_accepted boolean not null default false,
  consent_version text,
  consent_text text,
  consent_at timestamptz,
  status text not null default 'new' check (status in ('new','set_up','dismissed')),
  user_id uuid,
  created_at timestamptz not null default now(),
  handled_at timestamptz
);
create index if not exists pilot_intake_status_idx on public.pilot_intake (status, created_at desc);
alter table public.pilot_intake enable row level security;
drop policy if exists pilot_intake_owner on public.pilot_intake;
create policy pilot_intake_owner on public.pilot_intake for select using (public.is_super_admin());
