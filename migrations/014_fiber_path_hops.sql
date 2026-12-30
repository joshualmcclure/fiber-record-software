alter table fiber_records add column if not exists path_hops jsonb not null default '[]'::jsonb;
