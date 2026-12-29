-- DEF's BOL prints specific gravity, not API. Each terminal remembers how its BOL shows it, for every driver:
-- 'sg' (the default when there is no row) or 'api'. Any signed-in user may read and change it, like the terminal catalog.
create table if not exists public.terminal_def_entry_mode (
  terminal_id uuid primary key,
  mode        text not null check (mode in ('sg', 'api')),
  updated_at  timestamptz not null default now(),
  updated_by  uuid
);
alter table public.terminal_def_entry_mode enable row level security;
drop policy if exists terminal_def_entry_mode_read on public.terminal_def_entry_mode;
create policy terminal_def_entry_mode_read on public.terminal_def_entry_mode for select to authenticated using (true);
drop policy if exists terminal_def_entry_mode_insert on public.terminal_def_entry_mode;
create policy terminal_def_entry_mode_insert on public.terminal_def_entry_mode for insert to authenticated with check (true);
drop policy if exists terminal_def_entry_mode_update on public.terminal_def_entry_mode;
create policy terminal_def_entry_mode_update on public.terminal_def_entry_mode for update to authenticated using (true) with check (true);
