-- A driver's saved fueling defaults: the product (diesel or diesel + DEF) and the payment method they use,
-- preselected on the fuel stop screen. Own-row access is already covered by the profiles policies.
alter table public.profiles add column if not exists fuel_default_products text;
alter table public.profiles add column if not exists fuel_default_method_id uuid;
alter table public.profiles drop constraint if exists profiles_fuel_default_products_chk;
alter table public.profiles add constraint profiles_fuel_default_products_chk
  check (fuel_default_products is null or fuel_default_products in ('diesel', 'diesel_def'));

-- The QuikQ launch target, editable on the ProTankr Dash without a deploy.
insert into public.platform_settings (key, value) values ('quikq_launch', '{"android_package": "com.quikq.mobile", "return_window_min": 45}')
  on conflict (key) do nothing;
