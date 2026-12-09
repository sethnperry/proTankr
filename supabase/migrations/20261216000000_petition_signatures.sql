-- Driver petition: a name, the company, and a drawn signature (SVG path data, 300 x 100 box). Written only by the
-- petition route (service role); readable by the owner. The exact statement signed is stored with each signature.
create table if not exists public.petition_signatures (
  signature_id uuid primary key default gen_random_uuid(),
  name text not null,
  employer text not null,
  phone text,
  email text,
  signature_path text not null,
  statement_version text not null,
  statement_text text not null,
  signed_at timestamptz not null default now()
);
create index if not exists petition_signatures_signed_idx on public.petition_signatures (signed_at desc);
alter table public.petition_signatures enable row level security;
drop policy if exists petition_signatures_owner on public.petition_signatures;
create policy petition_signatures_owner on public.petition_signatures for select using (public.is_super_admin());
