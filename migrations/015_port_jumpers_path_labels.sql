create table if not exists circuit_paths (
  id serial primary key,
  label text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table fiber_records add column if not exists path_id integer references circuit_paths(id) on delete set null;

create table if not exists port_jumpers (
  id serial primary key,
  location_id integer not null references locations(id) on delete cascade,
  a_panel_id integer not null references patch_panels(id) on delete cascade,
  a_port integer not null,
  b_panel_id integer not null references patch_panels(id) on delete cascade,
  b_port integer not null,
  connector_type text not null default '',
  length_feet double precision,
  notes text not null default '',
  path_id integer references circuit_paths(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (a_port >= 1),
  check (b_port >= 1),
  check (not (a_panel_id = b_panel_id and a_port = b_port))
);

create table if not exists port_jumper_ends (
  jumper_id integer not null references port_jumpers(id) on delete cascade,
  panel_id integer not null references patch_panels(id) on delete cascade,
  port integer not null,
  primary key (panel_id, port)
);

create index if not exists fiber_records_path_idx on fiber_records (path_id);
create index if not exists port_jumpers_location_idx on port_jumpers (location_id);

do $$
declare
  rec record;
  new_id integer;
begin
  for rec in select id, circuit_id from fiber_records where path_id is null loop
    insert into circuit_paths (label) values (coalesce(rec.circuit_id, '')) returning id into new_id;
    update fiber_records set path_id = new_id where id = rec.id;
  end loop;
end $$;
