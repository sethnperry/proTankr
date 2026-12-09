-- The petition asks for name, email and signature only; one signature per email.
alter table public.petition_signatures alter column employer drop not null;
create unique index if not exists petition_signatures_email_uniq on public.petition_signatures (lower(email)) where email is not null;
