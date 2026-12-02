-- Driver stints: one row per continuous period a driver holds a trip. A trip can pass between drivers (park, resume, handoff,
-- truck change); trips.driver_id stays the CURRENT driver (the open stint's driver) so every existing reader keeps working.
-- Purely additive. Trips that started before this have no stints and render as they always did.

create table if not exists public.trip_driver_stints (
  stint_id        uuid primary key,
  trip_id         uuid not null references public.trips(trip_id) on delete cascade,
  driver_id       uuid not null references auth.users(id) on delete cascade,
  truck_id        uuid,
  trailer_id      uuid,
  started_at      timestamptz not null,
  ended_at        timestamptz,
  start_reason    text check (start_reason in ('begin','handoff','resume','dispatch_assign','truck_change')),
  end_reason      text check (end_reason in ('park','handoff','complete','truck_change','cancel')),
  start_odometer  numeric,
  end_odometer    numeric,
  client_updated_at timestamptz,
  updated_at      timestamptz not null default now(),
  created_at      timestamptz not null default now()
);
-- At most one open stint per trip: one steering wheel.
create unique index if not exists trip_driver_stints_one_open on public.trip_driver_stints (trip_id) where ended_at is null;
create index if not exists trip_driver_stints_trip_idx on public.trip_driver_stints (trip_id, started_at);
create index if not exists trip_driver_stints_driver_idx on public.trip_driver_stints (driver_id, started_at desc);

alter table public.trip_driver_stints enable row level security;
drop policy if exists trip_driver_stints_member on public.trip_driver_stints;
create policy trip_driver_stints_member on public.trip_driver_stints for all using (public.trip_member(trip_id)) with check (public.trip_member(trip_id));

drop trigger if exists trip_driver_stints_sync on public.trip_driver_stints;
create trigger trip_driver_stints_sync before insert or update on public.trip_driver_stints for each row execute function public.trip_sync_write();

-- The stints are kept by the database, not by each app: every writer of trips (the phone, dispatch edits, the shift-end auto
-- park, a handoff) is covered the same way, and an old app bundle needs no change. trips.driver_id is the current driver.
create or replace function public.trip_stint_track() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  v_open public.trip_driver_stints%rowtype;
  v_at timestamptz := least(now(), coalesce(new.client_updated_at, now()));
  v_live boolean := new.status in ('draft', 'loading', 'in_transit', 'delivering');
  v_end text;
begin
  select * into v_open from public.trip_driver_stints where trip_id = new.trip_id and ended_at is null;
  if v_live then
    if v_open.stint_id is null then
      insert into public.trip_driver_stints (stint_id, trip_id, driver_id, truck_id, trailer_id, started_at, start_reason, start_odometer, client_updated_at)
      values (gen_random_uuid(), new.trip_id, new.driver_id, new.truck_id, new.trailer_id,
              case when tg_op = 'INSERT' then coalesce(new.started_at, v_at) else v_at end,
              case when tg_op = 'INSERT' or old.status = 'dispatched' then 'begin' when old.status = 'parked' then 'resume' else 'handoff' end,
              case when tg_op = 'INSERT' or old.status = 'dispatched' then new.begin_miles else null end, v_at)
      on conflict (trip_id) where ended_at is null do nothing;
    elsif v_open.driver_id is distinct from new.driver_id then
      update public.trip_driver_stints set ended_at = v_at, end_reason = 'handoff', updated_at = now() where stint_id = v_open.stint_id;
      insert into public.trip_driver_stints (stint_id, trip_id, driver_id, truck_id, trailer_id, started_at, start_reason, client_updated_at)
      values (gen_random_uuid(), new.trip_id, new.driver_id, new.truck_id, new.trailer_id, v_at, 'handoff', v_at)
      on conflict (trip_id) where ended_at is null do nothing;
    elsif new.truck_id is not null and v_open.truck_id is distinct from new.truck_id then
      update public.trip_driver_stints set ended_at = v_at, end_reason = 'truck_change', updated_at = now() where stint_id = v_open.stint_id;
      insert into public.trip_driver_stints (stint_id, trip_id, driver_id, truck_id, trailer_id, started_at, start_reason, client_updated_at)
      values (gen_random_uuid(), new.trip_id, new.driver_id, new.truck_id, new.trailer_id, v_at, 'truck_change', v_at)
      on conflict (trip_id) where ended_at is null do nothing;
    end if;
  elsif v_open.stint_id is not null then
    v_end := case new.status when 'parked' then 'park' when 'complete' then 'complete' else 'cancel' end;
    update public.trip_driver_stints
       set ended_at = v_at, end_reason = v_end, updated_at = now(),
           end_odometer = case when new.status = 'complete' then new.end_miles else end_odometer end
     where stint_id = v_open.stint_id;
  end if;
  return null;
end $$;

drop trigger if exists trips_stint_track on public.trips;
create trigger trips_stint_track after insert or update of status, driver_id, truck_id on public.trips for each row execute function public.trip_stint_track();
