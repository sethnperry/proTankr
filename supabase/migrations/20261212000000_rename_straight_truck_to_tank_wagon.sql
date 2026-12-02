-- "Straight truck" is called a tank wagon. Rename the column and rebuild the trigger that names it.
do $$ begin
  if exists (select 1 from information_schema.columns where table_schema='public' and table_name='trucks' and column_name='is_straight_truck') then
    alter table public.trucks rename column is_straight_truck to is_tank_wagon;
  end if;
end $$;
drop trigger if exists trg_ensure_integral_body on public.trucks;
create or replace function public.ensure_integral_body() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.is_tank_wagon and not exists (select 1 from public.trailers where chassis_truck_id = new.truck_id and is_integral_body) then
    insert into public.trailers (company_id, trailer_name, is_integral_body, chassis_truck_id, active, region, local_area)
    values (new.company_id, new.truck_name, true, new.truck_id, coalesce(new.active, true), new.region, new.local_area);
  elsif new.is_tank_wagon then
    update public.trailers set trailer_name = new.truck_name where chassis_truck_id = new.truck_id and is_integral_body and trailer_name is distinct from new.truck_name;
  end if;
  return new;
end $$;
create trigger trg_ensure_integral_body after insert or update of is_tank_wagon, truck_name on public.trucks for each row execute function public.ensure_integral_body();
