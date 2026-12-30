-- Arm Down: one lane at a rack is out for a product. Specific to the rack and the product (a driver loading something
-- else, or at another rack, doesn't need to hear it). `lane` is the number the driver typed.
alter table public.terminal_outage_reports add column if not exists lane text;

alter table public.terminal_outage_reports drop constraint if exists terminal_outage_reports_report_type_check;
alter table public.terminal_outage_reports
  add constraint terminal_outage_reports_report_type_check
  check (report_type in ('out_of_product', 'out_of_allocation', 'long_line', 'terminal_issue', 'rack_down', 'arm_down'));

-- Any driver can clear it once the arm is back (same as the other warnings that aren't company-only).
drop policy if exists terminal_outage_reports_delete_product_any on public.terminal_outage_reports;
create policy terminal_outage_reports_delete_product_any on public.terminal_outage_reports
  for delete using (
    auth.uid() is not null
    and report_type in ('out_of_product', 'long_line', 'terminal_issue', 'rack_down', 'arm_down')
  );
