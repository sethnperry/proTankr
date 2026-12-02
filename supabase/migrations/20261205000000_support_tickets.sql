-- Problem reports from the field and the app. One row per report, with what the app knew when it was sent.
-- Reporters see their own; a company admin sees their company's; ProTankr admins see all. Replies stay in the Seth thread.

create table if not exists public.support_tickets (
  ticket_id           uuid primary key default gen_random_uuid(),
  created_at          timestamptz not null default now(),
  reporter_id         uuid not null references auth.users(id) on delete cascade,
  company_id          uuid references public.companies(company_id) on delete set null,
  reporter_role       text,
  type                text not null check (type in ('app', 'field')),
  category            text not null default 'Other',
  severity            text not null check (severity in ('blocking', 'problem', 'idea')),
  status              text not null default 'new' check (status in ('new', 'triaged', 'in_progress', 'resolved', 'wont_fix')),
  body                text not null default '',
  context             jsonb not null default '{}'::jsonb,
  attachments         jsonb not null default '[]'::jsonb,
  error_id            uuid references public.app_errors(error_id) on delete set null,
  assignee_id         uuid references auth.users(id) on delete set null,
  triaged_at          timestamptz,
  resolved_at         timestamptz,
  resolved_by         uuid references auth.users(id) on delete set null,
  resolved_in_version text,
  resolution_note     text,
  updated_at          timestamptz not null default now()
);
create index if not exists support_tickets_open_idx on public.support_tickets (created_at desc) where status in ('new', 'triaged', 'in_progress');
create index if not exists support_tickets_company_idx on public.support_tickets (company_id, created_at desc);
create index if not exists support_tickets_reporter_idx on public.support_tickets (reporter_id, created_at desc);

alter table public.support_tickets enable row level security;
drop policy if exists tickets_insert on public.support_tickets;
create policy tickets_insert on public.support_tickets for insert
  with check (reporter_id = auth.uid() and (company_id is null or public.is_company_member(company_id)));
drop policy if exists tickets_select on public.support_tickets;
create policy tickets_select on public.support_tickets for select
  using (reporter_id = auth.uid() or public.is_super_admin() or (company_id is not null and public.is_company_admin(company_id)));
drop policy if exists tickets_update on public.support_tickets;
create policy tickets_update on public.support_tickets for update
  using (public.is_super_admin() or (company_id is not null and public.is_company_admin(company_id)))
  with check (public.is_super_admin() or (company_id is not null and public.is_company_admin(company_id)));

-- Screenshots and photos: a private bucket. A reporter uploads under their own folder; they and ProTankr admins can read.
insert into storage.buckets (id, name, public) values ('tickets', 'tickets', false) on conflict (id) do nothing;
drop policy if exists tickets_files_insert on storage.objects;
create policy tickets_files_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'tickets' and (storage.foldername(name))[1] = auth.uid()::text);
drop policy if exists tickets_files_read on storage.objects;
create policy tickets_files_read on storage.objects for select to authenticated
  using (bucket_id = 'tickets' and ((storage.foldername(name))[1] = auth.uid()::text or public.is_super_admin()));

-- Escalation and alert settings live with the other platform settings.
insert into public.platform_settings (key, value) values ('issues', '{"escalate_hours": 12}'::jsonb) on conflict (key) do nothing;
