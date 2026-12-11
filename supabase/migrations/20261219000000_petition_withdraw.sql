-- Petition working list: a signer can be withdrawn (kept on record, left off the printed sheet and the export) and restored.
-- A withdrawn email is free again, so that person can sign anew.
alter table public.petition_signatures add column if not exists withdrawn_at timestamptz;
alter table public.petition_signatures add column if not exists withdrawn_note text;
drop index if exists public.petition_signatures_email_uniq;
create unique index if not exists petition_signatures_email_uniq on public.petition_signatures (lower(email)) where email is not null and withdrawn_at is null;
