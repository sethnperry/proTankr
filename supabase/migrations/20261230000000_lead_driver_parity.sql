-- A lead works from the Driver Dashboard with the same terminal tools as admin and dispatch.
-- 1. Supplier admin (account numbers, locked steps, contracts) now includes a lead. The lock trigger reads this function.
-- 2. A lead can read which drivers have access at a terminal (status only, for the Terminal cards list). Read only:
--    card numbers and PINs (user_terminal_cards) stay closed to a lead.

create or replace function public.can_manage_suppliers(p_company_id uuid) returns boolean
language sql stable security definer set search_path to 'public' as $$
  select public.is_company_admin(p_company_id)
      or exists (
        select 1 from public.user_companies uc
        where uc.user_id = auth.uid() and uc.company_id = p_company_id and uc.role in ('dispatch', 'lead')
      );
$$;

drop policy if exists terminal_access_lead_read on public.terminal_access;
create policy terminal_access_lead_read on public.terminal_access for select using (
  exists (
    select 1 from public.user_companies uc
    join public.user_companies uc2 on uc2.company_id = uc.company_id
    where uc.user_id = auth.uid() and uc.role = 'lead' and uc2.user_id = terminal_access.user_id
  )
);
