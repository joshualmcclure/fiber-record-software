create table if not exists panel_port_fibers (
  id serial primary key,
  panel_id integer not null references patch_panels(id) on delete cascade,
  port integer not null,
  sheath_id integer references sheaths(id) on delete set null,
  sheath_fiber_number integer not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (panel_id, port),
  check (port >= 1),
  check (sheath_fiber_number >= 1)
);

create index if not exists panel_port_fibers_panel_idx on panel_port_fibers (panel_id, port);

insert into panel_port_fibers (panel_id, port, sheath_id, sheath_fiber_number)
select p.id, f.origin_patch::integer, f.sheath_id, f.sheath_fiber_number
from fiber_records f
join patch_panels p
  on p.location_id = f.origin_location_id
 and p.rack = f.origin_rack
 and p.panel = f.origin_panel
where f.sheath_fiber_number is not null
  and f.origin_patch ~ '^[0-9]+$'
on conflict (panel_id, port) do nothing;

insert into panel_port_fibers (panel_id, port, sheath_id, sheath_fiber_number)
select p.id, f.term_patch::integer, f.sheath_id, coalesce(f.term_sheath_fiber_number, f.sheath_fiber_number)
from fiber_records f
join patch_panels p
  on p.location_id = f.term_location_id
 and p.rack = f.term_rack
 and p.panel = f.term_panel
where f.term_patch ~ '^[0-9]+$'
  and coalesce(f.term_sheath_fiber_number, f.sheath_fiber_number) is not null
on conflict (panel_id, port) do nothing;
