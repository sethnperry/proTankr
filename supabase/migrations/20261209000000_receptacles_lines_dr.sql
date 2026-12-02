-- Phase 2: receptacles (tanks, generators, boats, equipment, trailers), delivery lines (gallons per unit), the Delivery Receipt
-- copy settings, the carrier profile and the Order Packet recipient allowlist. Everything is additive: nullable or defaulted
-- columns, new tables, one CHECK widened (old values stay valid).

-- A site holds any mix of receptacles. Existing rows become kind 'tank' with a gauge and a capacity.
alter table public.delivery_location_tanks add column if not exists kind text not null default 'tank'
  check (kind in ('tank','generator','boat','equipment','trailer','other'));
alter table public.delivery_location_tanks add column if not exists has_gauge boolean not null default true;
alter table public.delivery_location_tanks add column if not exists has_capacity boolean not null default true;
alter table public.delivery_location_tanks add column if not exists label text;
-- A request to fuel this one (from dispatch, the driver, or later the customer portal).
alter table public.delivery_location_tanks add column if not exists needs_fuel boolean not null default false;
alter table public.delivery_location_tanks add column if not exists request_note text;
alter table public.delivery_location_tanks add column if not exists requested_qty_gallons numeric;
alter table public.delivery_location_tanks add column if not exists requested_by uuid;
alter table public.delivery_location_tanks add column if not exists requested_at timestamptz;
alter table public.delivery_location_tanks add column if not exists requested_via text check (requested_via in ('dispatch','driver','customer_portal'));
alter table public.delivery_location_tanks add column if not exists requested_product_id uuid;

-- A receptacle with no gauge records no reading; link history to the receptacle by id as well as by its text number.
alter table public.trip_delivery_tanks drop constraint if exists trip_delivery_tanks_reading_unit_check;
alter table public.trip_delivery_tanks add constraint trip_delivery_tanks_reading_unit_check check (reading_unit = any (array['gallons','inches','none']));
alter table public.trip_delivery_tanks add column if not exists tank_id uuid;

-- The real "gallons per unit" record: one product, one compartment contribution, one receptacle, one order, one delivery.
create table if not exists public.trip_delivery_lines (
  line_id             uuid primary key,
  delivery_id         uuid not null references public.trip_deliveries(delivery_id) on delete cascade,
  trip_id             uuid not null references public.trips(trip_id) on delete cascade,
  order_id            uuid references public.trip_orders(order_id) on delete set null,
  compartment_load_id uuid references public.trip_compartment_loads(compartment_load_id) on delete set null,
  product_id          uuid,
  gallons             numeric,
  tank_id             uuid,
  tank_number         text,
  kind                text,
  label               text,
  unlisted            boolean not null default false,
  status              text not null default 'fueled' check (status in ('fueled','skipped')),
  note                text,
  client_updated_at   timestamptz,
  updated_at          timestamptz not null default now(),
  created_at          timestamptz not null default now()
);
create index if not exists trip_delivery_lines_delivery_idx on public.trip_delivery_lines (delivery_id);
create index if not exists trip_delivery_lines_trip_idx on public.trip_delivery_lines (trip_id);
alter table public.trip_delivery_lines enable row level security;
drop policy if exists trip_delivery_lines_member on public.trip_delivery_lines;
create policy trip_delivery_lines_member on public.trip_delivery_lines for all using (public.trip_member(trip_id)) with check (public.trip_member(trip_id));
drop trigger if exists trip_delivery_lines_sync on public.trip_delivery_lines;
create trigger trip_delivery_lines_sync before insert or update on public.trip_delivery_lines for each row execute function public.trip_sync_write();

-- Delivery Receipt (DR): an optional copy to the customer, default off.
alter table public.trip_deliveries add column if not exists dr_copy_enabled boolean not null default false;
alter table public.trip_deliveries add column if not exists dr_copy_to text;
alter table public.trip_deliveries add column if not exists dr_copy_sent_at timestamptz;

create table if not exists public.delivery_receipt_sends (
  send_id     uuid primary key default gen_random_uuid(),
  delivery_id uuid not null references public.trip_deliveries(delivery_id) on delete cascade,
  trip_id     uuid not null references public.trips(trip_id) on delete cascade,
  order_id    uuid,
  sent_by     uuid,
  sent_to     text not null,
  copy_type   text not null check (copy_type in ('customer','admin','packet')),
  sent_at     timestamptz not null default now()
);
create index if not exists delivery_receipt_sends_trip_idx on public.delivery_receipt_sends (trip_id, sent_at desc);
alter table public.delivery_receipt_sends enable row level security;
drop policy if exists delivery_receipt_sends_read on public.delivery_receipt_sends;
create policy delivery_receipt_sends_read on public.delivery_receipt_sends for select using (public.trip_member(trip_id));
-- Written only by the server routes (service role): no insert/update policy.

-- Which delay reasons a customer may see on their receipt. Null = decide by category (traffic/weather/site/customer: shown).
alter table public.delay_reasons add column if not exists show_on_dr boolean;

-- The carrier, for the top of the DR and PTD, and who the Order Packet may be sent to (addresses or @domains).
create table if not exists public.company_carrier_profile (
  company_id        uuid primary key references public.companies(company_id) on delete cascade,
  legal_name        text,
  address           text,
  phone             text,
  email             text,
  dot_number        text,
  mc_number         text,
  packet_recipients text[] not null default '{}',
  updated_at        timestamptz not null default now()
);
alter table public.company_carrier_profile enable row level security;
drop policy if exists carrier_profile_read on public.company_carrier_profile;
create policy carrier_profile_read on public.company_carrier_profile for select using (public.is_company_member(company_id) or public.is_super_admin());
drop policy if exists carrier_profile_write on public.company_carrier_profile;
create policy carrier_profile_write on public.company_carrier_profile for all using (public.is_company_admin(company_id)) with check (public.is_company_admin(company_id));
