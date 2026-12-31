-- Terminal issue options a company can set per issue (Trip Settings): turn it off for its drivers, change how long a
-- report stays up, and keep a report to its own company. Null = the built-in behavior for every issue.
alter table public.trip_settings add column if not exists terminal_issue_options jsonb;

-- A report can be limited to the reporter's own company. Out of Allocation always is.
alter table public.terminal_outage_reports add column if not exists company_only boolean not null default false;
drop policy if exists terminal_outage_reports_select on public.terminal_outage_reports;
create policy terminal_outage_reports_select on public.terminal_outage_reports
  for select using (
    (report_type <> 'out_of_allocation' and not company_only)
    or company_id = public.get_active_company_id()
  );
