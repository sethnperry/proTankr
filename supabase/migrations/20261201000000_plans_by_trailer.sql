-- Saved plans (user_plan_slots) were keyed on the truck+trailer pairing (combo). A truck swap, or the same trailer
-- paired again, started with no plans. They are now keyed on the TRAILER: combo_id holds the trailer's id.
-- Existing rows move to their trailer; where several pairings of one trailer saved the same slot, the newest wins.
-- Sentinel rows ('__universal__', '__driver__') are left alone.
begin;

-- Safety copy of every row before it moves (drop it once plans have been checked).
create table if not exists public.user_plan_slots_bak_20261201 as table public.user_plan_slots;
alter table public.user_plan_slots_bak_20261201 enable row level security;

with src as (
  select s.user_id, s.terminal_id, c.trailer_id::text as new_combo, s.slot, s.payload, s.updated_at, s.combo_id as old_combo,
         row_number() over (partition by s.user_id, s.terminal_id, c.trailer_id, s.slot order by s.updated_at desc) as rn
  from public.user_plan_slots s
  join public.equipment_combos c on c.combo_id::text = s.combo_id
)
insert into public.user_plan_slots (user_id, terminal_id, combo_id, slot, payload, updated_at)
select user_id, terminal_id, new_combo, slot, payload, updated_at from src where rn = 1
on conflict (user_id, terminal_id, combo_id, slot) do update
  set payload = excluded.payload, updated_at = excluded.updated_at
  where public.user_plan_slots.updated_at < excluded.updated_at;

delete from public.user_plan_slots s
using public.equipment_combos c
where c.combo_id::text = s.combo_id;

commit;
