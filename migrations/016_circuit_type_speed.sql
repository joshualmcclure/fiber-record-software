alter table circuit_paths add column if not exists circuit_type text;
alter table circuit_paths add column if not exists circuit_speed text;

alter table fiber_records add column if not exists circuit_type text;
alter table fiber_records add column if not exists circuit_speed text;
