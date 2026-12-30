alter table sheaths add column if not exists fiber_counts jsonb not null default '[]'::jsonb;
alter table panel_ties add column if not exists fiber_counts jsonb not null default '[]'::jsonb;

update sheaths
set fiber_counts = jsonb_build_array(fiber_count)
where fiber_counts = '[]'::jsonb
   or jsonb_typeof(fiber_counts) <> 'array'
   or jsonb_array_length(fiber_counts) = 0;

update panel_ties
set fiber_counts = jsonb_build_array(fiber_count)
where fiber_counts = '[]'::jsonb
   or jsonb_typeof(fiber_counts) <> 'array'
   or jsonb_array_length(fiber_counts) = 0;
