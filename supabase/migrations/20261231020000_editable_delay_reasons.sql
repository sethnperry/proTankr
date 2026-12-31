-- The Delay button's reasons per leg become the company's to edit. Null = the built-in lists. When set it holds
-- the whole list for each leg the company has edited: [{"code","label","hidden"?}], in the order shown.
alter table public.trip_settings add column if not exists delay_button_reasons jsonb;

-- Staff may delete a written delay reason that no trip has used. One a trip points at is refused by the
-- foreign key, and the screen hides it instead.
drop policy if exists delay_reasons_staff_delete on public.delay_reasons;
create policy delay_reasons_staff_delete on public.delay_reasons
  for delete using (public.is_company_staff(company_id));
