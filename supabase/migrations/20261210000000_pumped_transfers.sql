-- Pumped transfers between trailers: a delivery line into a trailer receptacle on the sending trip, a pickup of type
-- 'transfer' on the receiving trip, both tied by a transfer_id, and the two trips sharing a transfer_group_id so the same
-- order number may be live on both. All additive; old trips are untouched.
alter table public.trips add column if not exists transfer_group_id uuid;
create index if not exists trips_transfer_group_idx on public.trips (transfer_group_id) where transfer_group_id is not null;
alter table public.trip_delivery_lines add column if not exists transfer_id uuid;
alter table public.trip_pickups add column if not exists transfer_id uuid;
alter table public.trip_pickups drop constraint if exists trip_pickups_pickup_type_check;
alter table public.trip_pickups add constraint trip_pickups_pickup_type_check check (pickup_type in ('terminal','railcar','transload','other','transfer'));
