-- Driver edits on a planned move: dispatch's plan stays visible (original_plan, set once on the first change), and every
-- change is logged with who, when, what and why, so in the morning nobody has to ask what happened.
alter table public.empty_moves add column if not exists original_plan jsonb;
alter table public.empty_moves add column if not exists edit_log jsonb not null default '[]'::jsonb;
alter table public.empty_moves add column if not exists last_edited_by uuid;
alter table public.empty_moves add column if not exists last_edited_at timestamptz;
