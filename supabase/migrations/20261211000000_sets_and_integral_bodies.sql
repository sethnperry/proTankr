-- Straight trucks (an integral body that is never a separate trailer), dollies, per-unit tares, and generalized combos
-- (a power unit plus an ordered list of towed units: a pup, a double, a triple). Additive. equipment_combos.trailer_id
-- and tare_lbs stay populated for every old reader.
alter table public.trucks add column if not exists is_straight_truck boolean not null default false;
alter table public.trailers add column if not exists is_integral_body boolean not null default false;
alter table public.trailers add column if not exists chassis_truck_id uuid references public.trucks(truck_id) on delete set null;
alter table public.trailers add column if not exists unit_kind text not null default 'trailer';
alter table public.trailers drop constraint if exists trailers_unit_kind_check;
alter table public.trailers add constraint trailers_unit_kind_check check (unit_kind in ('trailer','dolly'));
create index if not exists trailers_chassis_idx on public.trailers (chassis_truck_id) where chassis_truck_id is not null;

-- A straight truck gets its body record automatically, named after the truck.
create or replace function public.ensure_integral_body() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.is_straight_truck and not exists (select 1 from public.trailers where chassis_truck_id = new.truck_id and is_integral_body) then
    insert into public.trailers (company_id, trailer_name, is_integral_body, chassis_truck_id, active, region, local_area)
    values (new.company_id, new.truck_name, true, new.truck_id, coalesce(new.active, true), new.region, new.local_area);
  elsif new.is_straight_truck then
    update public.trailers set trailer_name = new.truck_name where chassis_truck_id = new.truck_id and is_integral_body and trailer_name is distinct from new.truck_name;
  end if;
  return new;
end $$;
drop trigger if exists trg_ensure_integral_body on public.trucks;
create trigger trg_ensure_integral_body after insert or update of is_straight_truck, truck_name on public.trucks for each row execute function public.ensure_integral_body();

-- Each unit's own tare; the most recent row wins.
create table if not exists public.equipment_unit_tares (
  tare_id uuid primary key default gen_random_uuid(),
  company_id uuid references public.companies(company_id) on delete cascade,
  unit_type text not null check (unit_type in ('truck','trailer')),
  unit_id uuid not null,
  tare_lbs numeric not null check (tare_lbs > 0),
  scale_ticket_id uuid,
  weighed_at timestamptz not null default now(),
  weighed_by uuid,
  method text not null default 'scale' check (method in ('scale','derived','manual'))
);
create index if not exists equipment_unit_tares_unit_idx on public.equipment_unit_tares (unit_type, unit_id, weighed_at desc);
alter table public.equipment_unit_tares enable row level security;
drop policy if exists equipment_unit_tares_company on public.equipment_unit_tares;
create policy equipment_unit_tares_company on public.equipment_unit_tares for all
  using (company_id = public.get_active_company_id()) with check (company_id = public.get_active_company_id());

-- A combo's members: position 0 the power unit, then the towed units in order (lead trailer, dolly, tail trailer...).
create table if not exists public.equipment_combo_members (
  combo_id uuid not null references public.equipment_combos(combo_id) on delete cascade,
  position int not null check (position >= 0),
  unit_type text not null check (unit_type in ('truck','trailer')),
  unit_id uuid not null,
  primary key (combo_id, position)
);
alter table public.equipment_combo_members enable row level security;
drop policy if exists equipment_combo_members_company on public.equipment_combo_members;
create policy equipment_combo_members_company on public.equipment_combo_members for all
  using (exists (select 1 from public.equipment_combos c where c.combo_id = equipment_combo_members.combo_id and c.company_id = public.get_active_company_id()))
  with check (exists (select 1 from public.equipment_combos c where c.combo_id = equipment_combo_members.combo_id and c.company_id = public.get_active_company_id()));

-- Keep the stored combo tare equal to the sum of its members' latest tares (only for combos that have members).
create or replace function public.recompute_combo_tare(p_combo uuid) returns void language plpgsql security definer set search_path = public as $$
declare v_sum numeric; v_missing int;
begin
  select coalesce(sum(t.tare_lbs),0), count(*) filter (where t.tare_lbs is null)
    into v_sum, v_missing
    from public.equipment_combo_members m
    left join lateral (select tare_lbs from public.equipment_unit_tares x where x.unit_type = m.unit_type and x.unit_id = m.unit_id order by weighed_at desc limit 1) t on true
   where m.combo_id = p_combo;
  if v_missing = 0 and v_sum > 0 then update public.equipment_combos set tare_lbs = v_sum where combo_id = p_combo; end if;
end $$;
create or replace function public.trg_unit_tare_recompute() returns trigger language plpgsql security definer set search_path = public as $$
declare c record;
begin
  for c in select distinct combo_id from public.equipment_combo_members where unit_type = new.unit_type and unit_id = new.unit_id loop
    perform public.recompute_combo_tare(c.combo_id);
  end loop;
  return new;
end $$;
drop trigger if exists trg_unit_tare_recompute on public.equipment_unit_tares;
create trigger trg_unit_tare_recompute after insert on public.equipment_unit_tares for each row execute function public.trg_unit_tare_recompute();

-- Which unit of a set a compartment load is in (0 for a single unit).
alter table public.trip_compartment_loads add column if not exists unit_position int not null default 0;
