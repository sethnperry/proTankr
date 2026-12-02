-- Platform owner tools: site traffic and funnel events, the CRM (accounts, contacts, activities, tasks), an audit log,
-- app open pings (active users, version adoption) and a health read. Everything here is for ProTankr admins only.

-- ── Site events (written by /api/track with the service role; read by ProTankr admins) ─────────────────────
create table if not exists public.site_events (
  event_id   bigint generated always as identity primary key,
  at         timestamptz not null default now(),
  session_id text,
  event      text not null,
  path       text,
  referrer   text,
  utm        jsonb not null default '{}'::jsonb,
  props      jsonb not null default '{}'::jsonb
);
create index if not exists site_events_at_idx on public.site_events (at desc);
create index if not exists site_events_event_idx on public.site_events (event, at desc);
alter table public.site_events enable row level security;
drop policy if exists site_events_read on public.site_events;
create policy site_events_read on public.site_events for select using (public.is_super_admin());

-- ── CRM ────────────────────────────────────────────────────────────────────────────────────────────────
create table if not exists public.crm_accounts (
  account_id     uuid primary key default gen_random_uuid(),
  name           text not null,
  stage          text not null default 'requested' check (stage in ('requested','contacted','deck_sent','pilot','fleet_trial','paying','churned')),
  source         text,
  sourced_by     text,
  seats          int not null default 0,
  mrr_cents      int not null default 0,
  notes          text not null default '',
  company_id     uuid references public.companies(company_id) on delete set null,
  next_action_at timestamptz,
  last_touch_at  timestamptz,
  created_at     timestamptz not null default now()
);
create table if not exists public.crm_contacts (
  contact_id uuid primary key default gen_random_uuid(),
  account_id uuid not null references public.crm_accounts(account_id) on delete cascade,
  name       text not null,
  role       text,
  email      text,
  phone      text,
  created_at timestamptz not null default now()
);
create table if not exists public.crm_activities (
  activity_id uuid primary key default gen_random_uuid(),
  account_id  uuid not null references public.crm_accounts(account_id) on delete cascade,
  contact_id  uuid references public.crm_contacts(contact_id) on delete set null,
  type        text not null check (type in ('email','call','demo','deck_sent','deck_opened','note','stage')),
  summary     text not null default '',
  at          timestamptz not null default now()
);
create table if not exists public.crm_tasks (
  task_id    uuid primary key default gen_random_uuid(),
  title      text not null,
  due_at     timestamptz,
  status     text not null default 'open' check (status in ('open','done')),
  account_id uuid references public.crm_accounts(account_id) on delete cascade,
  ticket_id  uuid references public.support_tickets(ticket_id) on delete set null,
  created_at timestamptz not null default now(),
  done_at    timestamptz
);
create index if not exists crm_activities_account_idx on public.crm_activities (account_id, at desc);
create index if not exists crm_tasks_open_idx on public.crm_tasks (due_at) where status = 'open';
do $$ declare t text; begin
  foreach t in array array['crm_accounts','crm_contacts','crm_activities','crm_tasks'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('drop policy if exists %I on public.%I', t || '_super', t);
    execute format('create policy %I on public.%I for all using (public.is_super_admin()) with check (public.is_super_admin())', t || '_super', t);
  end loop;
end $$;

-- ── Audit log ──────────────────────────────────────────────────────────────────────────────────────────
create table if not exists public.audit_log (
  audit_id    bigint generated always as identity primary key,
  at          timestamptz not null default now(),
  actor_id    uuid references auth.users(id) on delete set null,
  action      text not null,
  target_type text,
  target_id   text,
  detail      jsonb not null default '{}'::jsonb
);
create index if not exists audit_log_at_idx on public.audit_log (at desc);
alter table public.audit_log enable row level security;
drop policy if exists audit_read on public.audit_log;
create policy audit_read on public.audit_log for select using (public.is_super_admin());
drop policy if exists audit_insert on public.audit_log;
create policy audit_insert on public.audit_log for insert with check (public.is_super_admin() and actor_id = auth.uid());

-- ── App opens: who is using it and which build ─────────────────────────────────────────────────────────
create table if not exists public.app_pings (
  user_id    uuid primary key references auth.users(id) on delete cascade,
  version    text,
  standalone boolean,
  first_seen timestamptz not null default now(),
  last_seen  timestamptz not null default now()
);
alter table public.app_pings enable row level security;
drop policy if exists app_pings_read on public.app_pings;
create policy app_pings_read on public.app_pings for select using (public.is_super_admin());
create or replace function public.ping_app(p_version text, p_standalone boolean) returns void
language sql security definer set search_path = public as $$
  insert into public.app_pings (user_id, version, standalone) values (auth.uid(), left(p_version, 40), p_standalone)
  on conflict (user_id) do update set version = excluded.version, standalone = excluded.standalone, last_seen = now()
  where auth.uid() is not null
$$;
grant execute on function public.ping_app(text, boolean) to authenticated;

-- ── The funnel, from first visit to paying ─────────────────────────────────────────────────────────────
create or replace function public.platform_funnel(p_days int default 30) returns table (step text, n bigint)
language plpgsql stable security definer set search_path = public as $$
declare since timestamptz := now() - make_interval(days => greatest(1, p_days));
begin
  if not public.is_super_admin() then raise exception 'Not authorized'; end if;
  return query
    select 'visitors', count(distinct session_id) from public.site_events where event = 'page_view' and at >= since
    union all select 'pricing', count(distinct session_id) from public.site_events where event = 'page_view' and path = '/pricing' and at >= since
    union all select 'started', count(distinct session_id) from public.site_events where event = 'signup_started' and at >= since
    union all select 'submitted', count(distinct session_id) from public.site_events where event = 'signup_completed' and at >= since
    union all select 'accounts', count(*) from auth.users where created_at >= since
    union all select 'first_open', count(*) from public.app_pings where first_seen >= since
    union all select 'first_load', count(*) from (select user_id from public.load_log where status = 'loaded' group by user_id having min(completed_at) >= since) x
    union all select 'subscribed', count(*) from public.company_subscriptions where status in ('active','trialing') and coalesce(comped, false) = false and created_at >= since;
end $$;
grant execute on function public.platform_funnel(int) to authenticated;

-- ── Health in one read ─────────────────────────────────────────────────────────────────────────────────
create or replace function public.platform_health() returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare out jsonb;
begin
  if not public.is_super_admin() then raise exception 'Not authorized'; end if;
  select jsonb_build_object(
    'cron', coalesce((select jsonb_agg(jsonb_build_object('job', j.jobname, 'last', d.start_time, 'status', d.status))
                        from cron.job j left join lateral (select start_time, status from cron.job_run_details r where r.jobid = j.jobid order by start_time desc limit 1) d on true), '[]'::jsonb),
    'errors_24h', coalesce((select jsonb_object_agg(kind, n) from (select kind, count(*) n from public.app_errors where created_at > now() - interval '24 hours' group by kind) e), '{}'::jsonb),
    'active_24h', (select count(*) from public.app_pings where last_seen > now() - interval '24 hours'),
    'active_7d', (select count(*) from public.app_pings where last_seen > now() - interval '7 days'),
    'versions', coalesce((select jsonb_agg(jsonb_build_object('version', coalesce(version, 'unknown'), 'n', n) order by n desc) from (select version, count(*) n from public.app_pings where last_seen > now() - interval '7 days' group by version) v), '[]'::jsonb),
    'stale_phones', (select count(*) from public.app_errors where kind = 'sync_stuck' and resolved_at is null)
  ) into out;
  return out;
end $$;
grant execute on function public.platform_health() to authenticated;
