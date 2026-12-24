create table if not exists panel_ties (
  id serial primary key,
  sheath_id integer not null references sheaths(id) on delete cascade,
  a_panel_id integer not null references patch_panels(id) on delete cascade,
  b_panel_id integer not null references patch_panels(id) on delete cascade,
  a_start_port integer not null default 1,
  b_start_port integer not null default 1,
  sheath_start_fiber integer not null default 1,
  port_count integer not null,
  notes text not null default '',
  is_sample boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (a_panel_id <> b_panel_id),
  check (a_start_port >= 1),
  check (b_start_port >= 1),
  check (sheath_start_fiber >= 1),
  check (port_count >= 1)
);

create index if not exists panel_ties_sheath_idx on panel_ties (sheath_id);
create index if not exists panel_ties_a_panel_idx on panel_ties (a_panel_id);
create index if not exists panel_ties_b_panel_idx on panel_ties (b_panel_id);

insert into patch_panels (location_id, rack, panel, port_count, connector_type, notes, is_sample)
select l.id, v.rack, v.panel, v.port_count, 'LC/UPC', v.notes, true
from (values
  ('Harborview CO-01', 'A3', 'P1', 144, '144-port backbone panel for HV-BB-144'),
  ('Waterfront FDH-07', 'C1', 'P4', 144, '144-port backbone panel for HV-BB-144')
) as v(location_name, rack, panel, port_count, notes)
join locations l on l.name = v.location_name and l.is_sample = true
on conflict (location_id, rack, panel) do update
set port_count = excluded.port_count,
    connector_type = excluded.connector_type,
    notes = excluded.notes,
    is_sample = true,
    updated_at = now();

delete from panel_ties where is_sample = true;

insert into panel_ties (
  sheath_id, a_panel_id, b_panel_id,
  a_start_port, b_start_port, sheath_start_fiber, port_count, notes, is_sample
)
select s.id, a.id, b.id, 1, 1, 1, 144,
  '144-count backbone tied port-for-port between the CO and Waterfront FDH.',
  true
from sheaths s
join patch_panels a on a.rack = 'A3' and a.panel = 'P1'
join locations al on al.id = a.location_id and al.name = 'Harborview CO-01'
join patch_panels b on b.rack = 'C1' and b.panel = 'P4'
join locations bl on bl.id = b.location_id and bl.name = 'Waterfront FDH-07'
where s.cable_id = 'HV-BB-144';
