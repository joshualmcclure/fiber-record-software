alter table circuit_paths add column if not exists services jsonb not null default '[]'::jsonb;
alter table fiber_records add column if not exists services jsonb not null default '[]'::jsonb;
