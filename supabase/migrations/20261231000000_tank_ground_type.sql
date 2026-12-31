-- Every receptacle at a store is above ground (AGT) or below ground (BGT). Company exception times key off it:
-- delivering into any AGT gets the longer limit. Every store already on file is below ground, per the operator.
alter table public.delivery_location_tanks
  add column if not exists ground_type text not null default 'bgt';
alter table public.delivery_location_tanks drop constraint if exists delivery_location_tanks_ground_type_chk;
alter table public.delivery_location_tanks add constraint delivery_location_tanks_ground_type_chk
  check (ground_type in ('agt', 'bgt'));
