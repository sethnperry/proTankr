-- New accounts: a list the owner can read (who they are, whether they ever confirmed or signed in, which company) and a
-- once-only record of which accounts the owner has already been pushed about.

create table if not exists public.new_account_alerts (
  user_id     uuid primary key,
  notified_at timestamptz not null default now()
);
alter table public.new_account_alerts enable row level security;  -- no policies: only the service role touches it

-- Accounts that exist today were not "new": mark them so the first run does not push about all of them.
insert into public.new_account_alerts (user_id) select id from auth.users on conflict do nothing;

create or replace function public._account_rows(p_since timestamptz)
returns table (user_id uuid, created_at timestamptz, email text, confirmed boolean, last_sign_in_at timestamptz,
               name text, companies text, kind text)
language sql stable security definer set search_path = public as $$
  select u.id, u.created_at, u.email::text, (u.email_confirmed_at is not null or u.last_sign_in_at is not null), u.last_sign_in_at,
         p.display_name,
         (select string_agg(c.company_name || ' (' || uc.role || case when c.is_solo then ', solo' else '' end || ')', '; ')
            from public.user_companies uc join public.companies c using (company_id) where uc.user_id = u.id),
         case when exists (select 1 from public.pilot_members pm where pm.user_id = u.id) then 'pilot'
              when u.invited_at is not null then 'invited'
              else 'signed up' end
    from auth.users u left join public.profiles p on p.user_id = u.id
   where u.created_at >= p_since
$$;
revoke all on function public._account_rows(timestamptz) from public, anon, authenticated;

create or replace function public.platform_new_accounts(p_days int default 30)
returns table (user_id uuid, created_at timestamptz, email text, confirmed boolean, last_sign_in_at timestamptz,
               name text, companies text, kind text)
language plpgsql stable security definer set search_path = public as $$
begin
  if not public.is_super_admin() then raise exception 'Not authorized'; end if;
  return query select * from public._account_rows(now() - make_interval(days => greatest(1, p_days))) order by 2 desc;
end $$;
grant execute on function public.platform_new_accounts(int) to authenticated;

-- What the five-minute run has not announced yet (last 14 days only).
create or replace function public.account_alerts_pending()
returns table (user_id uuid, created_at timestamptz, email text, confirmed boolean, last_sign_in_at timestamptz,
               name text, companies text, kind text)
language sql stable security definer set search_path = public as $$
  select a.* from public._account_rows(now() - interval '14 days') a
   where not exists (select 1 from public.new_account_alerts n where n.user_id = a.user_id)
   order by a.created_at
$$;
revoke all on function public.account_alerts_pending() from public, anon, authenticated;
grant execute on function public.account_alerts_pending() to service_role;
