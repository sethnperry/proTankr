-- The company's own list of reasons for cancelling a load: [{"code","label","hidden"?,"quick"?}] in the order shown.
-- "quick" ones are the big one-tap buttons. Null = the built-in list.
alter table public.trip_settings add column if not exists cancel_reasons_config jsonb;
