create table if not exists locations (
  id serial primary key,
  name text not null,
  site_type text not null,
  address text not null default '',
  latitude double precision not null,
  longitude double precision not null,
  notes text not null default '',
  is_sample boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists sheaths (
  id serial primary key,
  cable_id text not null unique,
  name text not null,
  fiber_count integer not null,
  cable_type text not null,
  status text not null default 'Active',
  overlay_color text not null default '#3dd6c6',
  from_location_id integer references locations(id) on delete set null,
  to_location_id integer references locations(id) on delete set null,
  route jsonb not null default '[]'::jsonb,
  notes text not null default '',
  is_sample boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists fiber_records (
  id serial primary key,
  circuit_id text not null default '',
  customer_id text not null default '',
  fiber_type text not null default 'SMF OS2',
  connector_type text not null default 'LC',
  status text not null default 'Spare',
  notes text not null default '',
  origin_location_id integer not null references locations(id) on delete restrict,
  origin_rack text not null,
  origin_panel text not null,
  origin_patch text not null,
  sheath_id integer references sheaths(id) on delete set null,
  sheath_fiber_number integer,
  term_location_id integer references locations(id) on delete set null,
  term_rack text,
  term_panel text,
  term_patch text,
  term_sheath_fiber_number integer,
  is_sample boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists app_meta (
  key text primary key,
  value text not null
);

create index if not exists fiber_records_origin_idx
  on fiber_records (origin_location_id, origin_rack, origin_panel, origin_patch);
create index if not exists fiber_records_term_idx
  on fiber_records (term_location_id, term_rack, term_panel, term_patch);
create index if not exists fiber_records_sheath_idx
  on fiber_records (sheath_id, sheath_fiber_number);
create index if not exists fiber_records_status_idx on fiber_records (status);
create index if not exists fiber_records_circuit_idx on fiber_records (circuit_id);
create index if not exists locations_name_idx on locations (name);
create index if not exists sheaths_cable_idx on sheaths (cable_id);
