-- Published API ranges (products.api_min / api_max) were set for summer fuel. Winter gasoline (butane added) reads in
-- the high 60s and winter diesel (#1 / kerosene blended in) runs past 39. One higher ceiling for every month, every
-- company and region, rather than a seasonal rule. api_min (the heavy end the Planner stands on) is not touched.
-- Raises only: a ceiling is never lowered here.
update public.products set api_max = greatest(api_max, 72)
where product_name in (
  'Regular Unleaded E10 87', 'Midgrade Unleaded E10 89', 'Premium Unleaded E10 91', 'Premium Unleaded E10 93',
  'Unleaded E0 87', 'Recreation Fuel E0 90', 'Unleaded E15 ~88', 'Unleaded E30', 'Unleaded E50',
  'CBOB Blendstock', 'RBOB Blendstock'
);

update public.products set api_max = greatest(api_max, 43)
where product_name in ('ULSD Diesel #2', 'Off-road Dyed Diesel', 'Heating Oil (Light)', 'Marine Gas Oil (MGO)', 'Renewable Diesel (HVO)');

update public.products set api_max = greatest(api_max, 42)
where product_name in ('Biodiesel Blend B5', 'Biodiesel Blend B10', 'Biodiesel Blend B20');
