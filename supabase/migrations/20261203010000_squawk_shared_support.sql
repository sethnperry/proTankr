-- The ProTankr channel is one shared channel everyone can read and write. Only ProTankr admins are notified.

create or replace function public.squawk_member(p_type text, p_key text, p_user uuid default auth.uid()) returns boolean
language plpgsql stable security definer set search_path = public as $$
declare parts text[]; v_co uuid; v_region text; v_area text; v_target uuid;
begin
  if p_user is null then return false; end if;
  parts := string_to_array(p_key, '|');
  if p_type = 'support' then
    -- The shared ProTankr channel (key 'seth') is open to everyone; older private threads stay with their owner and ProTankr admins.
    return p_key = 'seth' or p_user::text = p_key or public._is_super(p_user);
  elsif p_type = 'city_network' then
    return exists (select 1 from public.user_companies where user_id = p_user);
  elsif p_type = 'to_rack' then
    begin v_target := p_key::uuid; exception when others then return false; end;
    return exists (select 1 from public.trips t join public.trip_pickups k on k.trip_id = t.trip_id
      where t.driver_id = p_user and t.status in ('draft','loading','in_transit','delivering')
        and k.terminal_id = v_target and k.left_at is null and coalesce(k.outcome, '') <> 'no_load');
  elsif p_type = 'to_drop' then
    return exists (select 1 from public.trips t join public.trip_deliveries d on d.trip_id = t.trip_id
      where t.driver_id = p_user and t.status in ('draft','loading','in_transit','delivering')
        and d.status = 'planned' and public._site_key(d.location_id) = p_key);
  elsif p_type in ('city_internal','company','region','local_area') then
    begin v_co := parts[1]::uuid; exception when others then return false; end;
    if not exists (select 1 from public.user_companies where user_id = p_user and company_id = v_co) then return false; end if;
    if p_type in ('city_internal','company') then return true; end if;
    select lower(trim(coalesce(region, ''))), lower(trim(coalesce(local_area, ''))) into v_region, v_area from public.profiles where user_id = p_user;
    if p_type = 'region' then return v_region <> '' and v_region = lower(trim(coalesce(parts[2], ''))); end if;
    return v_region <> '' and v_area <> '' and v_region = lower(trim(coalesce(parts[2], ''))) and v_area = lower(trim(coalesce(parts[3], '')));
  elsif p_type = 'truck' then
    return exists (select 1 from public.user_settings where user_id = p_user and current_truck_id::text = p_key);
  elsif p_type = 'trailer' then
    return exists (select 1 from public.user_settings where user_id = p_user and current_trailer_id::text = p_key);
  end if;
  return false;
end $$;


-- Only ProTankr admins are alerted to the shared channel; everyone else just reads it when they open it.
create or replace function public.squawk_unread() returns table(channel_type text, channel_key text, n bigint)
language sql stable security definer set search_path = public as $$
  select m.channel_type, m.channel_key, count(*)
    from public.squawk_messages m
   where public.squawk_visible(m) and m.sender_id <> auth.uid()
     and (m.channel_type <> 'support' or public._is_super(auth.uid()))
     and not exists (select 1 from public.squawk_views v where v.message_id = m.id and v.user_id = auth.uid())
   group by 1, 2
$$;
