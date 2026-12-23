alter table locations add column if not exists splitter_slots integer;

create table if not exists patch_panels (
  id serial primary key,
  location_id integer not null references locations(id) on delete cascade,
  rack text not null,
  panel text not null,
  port_count integer not null default 24,
  notes text not null default '',
  is_sample boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (location_id, rack, panel)
);

create table if not exists splitters (
  id serial primary key,
  splitter_id text not null unique,
  name text not null default '',
  size text not null,
  host_location_id integer not null references locations(id) on delete cascade,
  rack text not null default '',
  panel text not null default '',
  slot text not null default '',
  feeder_sheath_id integer references sheaths(id) on delete set null,
  feeder_fiber_number integer,
  notes text not null default '',
  is_sample boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists patch_panels_location_idx on patch_panels (location_id, rack, panel);
create index if not exists splitters_host_idx on splitters (host_location_id);
create index if not exists splitters_code_idx on splitters (splitter_id);

update locations set splitter_slots = 8 where name = 'Waterfront FDH-07' and is_sample = true;
update locations set splitter_slots = 4 where name = 'Capitol FDH-12' and is_sample = true;
update locations set splitter_slots = 2 where name = 'Yesler Wall Cabinet FDH-19' and is_sample = true;

delete from splitters where is_sample = true;
delete from patch_panels where is_sample = true;

insert into patch_panels (location_id, rack, panel, port_count, notes, is_sample)
select l.id, v.rack, v.panel, v.port_count, v.notes, true
from (values
  ('Harborview CO-01', 'A1', 'P1', 24, 'CO OSP panel'),
  ('Harborview CO-01', 'A1', 'P2', 24, 'CO OSP panel'),
  ('Harborview CO-01', 'A2', 'P1', 48, 'POP transport panel'),
  ('Waterfront FDH-07', 'C1', 'P1', 24, 'City Hall lateral panel'),
  ('Waterfront FDH-07', 'C1', 'P2', 24, 'Medical lateral panel'),
  ('Waterfront FDH-07', 'C1', 'P3', 24, 'Backbone handoff panel'),
  ('Capitol FDH-12', 'C1', 'P1', 24, 'University lateral panel'),
  ('Capitol FDH-12', 'C1', 'P2', 24, 'Backbone handoff panel'),
  ('City Hall', 'B1', 'P1', 12, 'Customer demarc panel'),
  ('Harbor Medical Center', 'B1', 'P1', 12, 'Hospital demarc panel'),
  ('Cascade University', 'B1', 'P1', 24, 'Campus MDF panel'),
  ('Eastside POP-02', 'R1', 'P1', 48, 'POP handoff panel'),
  ('Pier 48 Splice SC-A1', 'SP', 'T1', 24, 'Closure tray positions')
) as v(location_name, rack, panel, port_count, notes)
join locations l on l.name = v.location_name
on conflict (location_id, rack, panel) do update
set port_count = excluded.port_count, notes = excluded.notes, is_sample = true, updated_at = now();

insert into splitters (
  splitter_id, name, size, host_location_id, rack, panel, slot,
  feeder_sheath_id, feeder_fiber_number, notes, is_sample
)
select v.splitter_id, v.name, v.size, l.id, v.rack, v.panel, v.slot, s.id, v.feeder_fiber_number, v.notes, true
from (values
  ('SPL-FDH07-01', 'Waterfront PON splitter', '1x32', 'Waterfront FDH-07', 'C1', 'SPL', '1', 'HV-BB-144', 3, '1x32 splitter feeding waterfront drops.'),
  ('SPL-FDH12-01', 'Capitol PON splitter', '1x16', 'Capitol FDH-12', 'C1', 'SPL', '1', 'HV-BB-096', 2, '1x16 splitter for Capitol Hill laterals.'),
  ('SPL-SCA1-01', 'Pier 48 tap splitter', '1x8', 'Pier 48 Splice SC-A1', 'SP', 'T1', '2', 'HV-BB-144', 24, '1x8 splitter in the aerial closure.')
) as v(splitter_id, name, size, host_name, rack, panel, slot, cable_id, feeder_fiber_number, notes)
join locations l on l.name = v.host_name
join sheaths s on s.cable_id = v.cable_id
on conflict (splitter_id) do update
set name = excluded.name,
    size = excluded.size,
    host_location_id = excluded.host_location_id,
    rack = excluded.rack,
    panel = excluded.panel,
    slot = excluded.slot,
    feeder_sheath_id = excluded.feeder_sheath_id,
    feeder_fiber_number = excluded.feeder_fiber_number,
    notes = excluded.notes,
    is_sample = true,
    updated_at = now();
