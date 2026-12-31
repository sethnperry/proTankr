-- Longer time limits for particular loads and drops, on top of the company-wide Loading time and Delivery time.
-- When several apply to one stop (or a split load), the longest limit wins. Read by every company member
-- (drivers' phones decide when to ask for a reason); only an admin changes them.
create table if not exists public.trip_time_exceptions (
  exception_id  uuid primary key default gen_random_uuid(),
  company_id    uuid not null references public.companies(company_id) on delete cascade,
  applies_to    text not null check (applies_to in ('loading', 'delivery')),
  kind          text not null check (kind in ('product', 'pump_drop', 'ground', 'site')),
  product_id    uuid references public.products(product_id) on delete cascade,
  delivery_type text check (delivery_type in ('drop', 'pump_off')),
  ground_type   text check (ground_type in ('agt', 'bgt')),
  terminal_id   uuid references public.terminals(terminal_id) on delete cascade,
  location_id   uuid references public.delivery_locations(location_id) on delete cascade,
  limit_minutes integer not null check (limit_minutes between 1 and 1440),
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  -- Each kind carries exactly the field it is about.
  constraint trip_time_exceptions_shape check (
    (kind = 'product'   and product_id is not null) or
    (kind = 'pump_drop' and delivery_type is not null and applies_to = 'delivery') or
    (kind = 'ground'    and ground_type is not null and applies_to = 'delivery') or
    (kind = 'site'      and ((applies_to = 'loading' and terminal_id is not null) or (applies_to = 'delivery' and location_id is not null)))
  )
);
create index if not exists trip_time_exceptions_company_idx on public.trip_time_exceptions (company_id, applies_to);
alter table public.trip_time_exceptions enable row level security;
drop policy if exists trip_time_exceptions_read on public.trip_time_exceptions;
create policy trip_time_exceptions_read on public.trip_time_exceptions
  for select using (public.trip_company_member(company_id));
drop policy if exists trip_time_exceptions_admin_write on public.trip_time_exceptions;
create policy trip_time_exceptions_admin_write on public.trip_time_exceptions
  for all using (public.is_company_admin(company_id)) with check (public.is_company_admin(company_id));
