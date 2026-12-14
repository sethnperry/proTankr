-- Pilot drivers join the real Gemini Motor Transport company, but only once the owner approves them.
-- null approved_at = waiting for approval (they can try the app on their own account meanwhile).
alter table public.pilot_members add column if not exists approved_at timestamptz;
