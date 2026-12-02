-- Driver pilot: invite-code signup into a comped "Gemini Pilot" fleet company. Codes can be revoked or rotated without
-- touching drivers already in. Consent text and version are stored per driver. Everything here is read and written by
-- server routes (service role); RLS lets only the owner read it, and a driver read their own pilot row.
alter table public.profiles add column if not exists phone text;

create table if not exists public.pilot_codes (
  code_id uuid primary key default gen_random_uuid(),
  code text not null unique,
  label text,
  company_id uuid references public.companies(company_id) on delete cascade,
  active boolean not null default true,
  created_by uuid,
  created_at timestamptz not null default now(),
  revoked_at timestamptz
);
create table if not exists public.pilot_members (
  user_id uuid primary key references auth.users(id) on delete cascade,
  company_id uuid not null references public.companies(company_id) on delete cascade,
  code_id uuid references public.pilot_codes(code_id) on delete set null,
  cohort text not null default 'gemini-pilot',
  joined_at timestamptz not null default now(),
  truck_number text,
  consent_accepted boolean not null default false,
  consent_version text,
  consent_text text,
  consent_at timestamptz
);
alter table public.pilot_codes enable row level security;
alter table public.pilot_members enable row level security;
drop policy if exists pilot_codes_owner on public.pilot_codes;
create policy pilot_codes_owner on public.pilot_codes for select using (public.is_super_admin());
drop policy if exists pilot_members_owner on public.pilot_members;
create policy pilot_members_owner on public.pilot_members for select using (public.is_super_admin() or user_id = auth.uid());

-- The Gemini Pilot fleet company, owned by the founder, comped with 50 non-admin seats.
do $$
declare v_owner uuid; v_co uuid;
begin
  select user_id into v_owner from public.super_admins order by user_id limit 1;
  select company_id into v_co from public.companies where company_name = 'Gemini Pilot' and not is_solo limit 1;
  if v_co is null then
    insert into public.companies (company_name, is_solo) values ('Gemini Pilot', false) returning company_id into v_co;
  end if;
  if v_owner is not null then
    insert into public.user_companies (user_id, company_id, role) values (v_owner, v_co, 'admin') on conflict (user_id, company_id) do nothing;
  end if;
  insert into public.company_subscriptions (company_id, tier, status, paid_admin_seats, paid_other_seats, comped)
  values (v_co, 'fleet', 'active', 1, 50, true)
  on conflict (company_id) do update set tier='fleet', status='active', paid_other_seats=50, comped=true;
  if not exists (select 1 from public.pilot_codes where company_id = v_co) then
    insert into public.pilot_codes (code, label, company_id, created_by) values (upper(substr(md5(random()::text || clock_timestamp()::text), 1, 8)), 'First code', v_co, v_owner);
  end if;
end $$;
