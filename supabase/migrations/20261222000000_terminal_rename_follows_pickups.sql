-- A pickup keeps a copy of its terminal's name (trip_pickups.name). When a terminal is renamed (a spelling fix), every pickup that
-- still carries the old name now takes the new one, so cards, PTDs and lists all agree.

-- One-time catch-up: pickups whose saved name differs from their terminal's current name (40 + 29 + 1 at the time of writing, all
-- from "Buckey" -> "Buckeye").
update public.trip_pickups tp
set name = t.terminal_name
from public.terminals t
where t.terminal_id = tp.terminal_id
  and tp.name is distinct from t.terminal_name;

create or replace function public.terminal_rename_follows_pickups() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.terminal_name is distinct from old.terminal_name then
    update public.trip_pickups
       set name = new.terminal_name
     where terminal_id = new.terminal_id
       and (name is null or name = old.terminal_name);
  end if;
  return new;
end $$;

drop trigger if exists trg_terminal_rename_follows_pickups on public.terminals;
create trigger trg_terminal_rename_follows_pickups
  after update of terminal_name on public.terminals
  for each row execute function public.terminal_rename_follows_pickups();
