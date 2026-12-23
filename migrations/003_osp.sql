create table if not exists poles (
  id serial primary key,
  pole_number text not null unique,
  latitude double precision not null,
  longitude double precision not null,
  address text not null default '',
  owner text not null default '',
  pole_class text not null default '',
  notes text not null default '',
  is_sample boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table locations add column if not exists asset_id text not null default '';
alter table locations add column if not exists mount_type text not null default '';
alter table locations add column if not exists pole_id integer references poles(id) on delete set null;
alter table locations add column if not exists capacity integer;

alter table sheaths add column if not exists pole_ids jsonb not null default '[]'::jsonb;

create index if not exists poles_number_idx on poles (pole_number);
create index if not exists locations_pole_idx on locations (pole_id);
create index if not exists locations_asset_idx on locations (asset_id);

update locations set site_type = 'Splice Case' where site_type = 'Splice Closure';
update locations set site_type = 'Fiber Cabinet' where site_type = 'Cabinet';

delete from poles where is_sample = true;

insert into poles (pole_number, latitude, longitude, address, owner, pole_class, notes, is_sample) values
  ('P-201', 47.61240, -122.34510, 'Elliott Ave W, Seattle, WA', 'Harborview Power', 'Class 3 / 45 ft', 'Aerial backbone pole leaving the CO yard.', true),
  ('P-202', 47.60910, -122.34280, 'Elliott Ave W & Wall St, Seattle, WA', 'Harborview Power', 'Class 3 / 45 ft', 'Mid-span aerial pole.', true),
  ('P-203', 47.60640, -122.34060, 'Alaskan Way & Wall St, Seattle, WA', 'Harborview Power', 'Class 2 / 50 ft', 'Hosts aerial splice SC-A2.', true),
  ('P-204', 47.60380, -122.33910, 'Alaskan Way S, Seattle, WA', 'Harborview Power', 'Class 3 / 45 ft', 'Waterfront aerial pole.', true),
  ('P-205', 47.60220, -122.33780, 'Pier 48, Alaskan Way S, Seattle, WA', 'Harborview Power', 'Class 2 / 50 ft', 'Hosts aerial splice SC-A1.', true),
  ('P-206', 47.60390, -122.33860, 'Alaskan Way & Madison St, Seattle, WA', 'Harborview Power', 'Class 3 / 45 ft', 'Drop pole toward Waterfront FDH-07.', true),
  ('P-207', 47.60535, -122.33970, 'Alaskan Way & Madison St, Seattle, WA', 'City of Harborview', 'Class 4 / 40 ft', 'Service pole at the waterfront cabinet.', true),
  ('P-301', 47.61560, -122.34180, 'Denny Way, Seattle, WA', 'Harborview Power', 'Class 3 / 45 ft', 'Capitol aerial lead.', true),
  ('P-302', 47.61610, -122.33540, 'Denny Way & Westlake, Seattle, WA', 'Harborview Power', 'Class 3 / 45 ft', 'Capitol aerial lead.', true),
  ('P-303', 47.61540, -122.32890, 'E Pine St, Seattle, WA', 'Harborview Power', 'Class 2 / 50 ft', 'Hosts pole-mounted Capitol FDH-12.', true),
  ('P-304', 47.61460, -122.32420, 'Broadway & E Pine St, Seattle, WA', 'Harborview Power', 'Class 3 / 45 ft', 'Last aerial pole before the cabinet drop.', true);

update locations set
  site_type = 'Splice Case',
  asset_id = 'SC-A1',
  mount_type = 'Aerial/Pole',
  pole_id = (select id from poles where pole_number = 'P-205'),
  capacity = 144,
  notes = 'Aerial dome closure on pole P-205. Mid-span access on the waterfront backbone.'
where name = 'Pier 48 Splice SC-A1' and is_sample = true;

update locations set
  site_type = 'Fiber Cabinet',
  asset_id = 'FDH-07',
  mount_type = 'Pad',
  pole_id = null,
  capacity = 288,
  notes = 'Pad-mounted 288-port fiber distribution hub serving downtown waterfront.'
where name = 'Waterfront FDH-07' and is_sample = true;

update locations set
  site_type = 'Fiber Cabinet',
  asset_id = 'FDH-12',
  mount_type = 'Pole',
  pole_id = (select id from poles where pole_number = 'P-303'),
  capacity = 144,
  latitude = 47.61540,
  longitude = -122.32890,
  notes = 'Pole-mounted 144-port cabinet on P-303 feeding First Hill and Capitol Hill laterals.'
where name = 'Capitol FDH-12' and is_sample = true;

insert into locations (name, site_type, address, latitude, longitude, notes, asset_id, mount_type, pole_id, capacity, is_sample)
select 'Alaskan Way Splice SC-A2', 'Splice Case', 'Alaskan Way & Wall St, Seattle, WA', 47.60640, -122.34060,
  'Aerial splice case on pole P-203.', 'SC-A2', 'Aerial/Pole',
  (select id from poles where pole_number = 'P-203'), 96, true
where not exists (select 1 from locations where name = 'Alaskan Way Splice SC-A2');

insert into locations (name, site_type, address, latitude, longitude, notes, asset_id, mount_type, pole_id, capacity, is_sample)
select 'Madison Vault SC-U1', 'Splice Case', 'Madison St & 3rd Ave, Seattle, WA', 47.60590, -122.33480,
  'Underground vault closure on the City Hall lateral.', 'SC-U1', 'Vault/Underground',
  null, 48, true
where not exists (select 1 from locations where name = 'Madison Vault SC-U1');

insert into locations (name, site_type, address, latitude, longitude, notes, asset_id, mount_type, pole_id, capacity, is_sample)
select 'Pike Pedestal SC-P3', 'Splice Case', 'Broadway & E Pike St, Seattle, WA', 47.61420, -122.32140,
  'Pedestal splice serving the university lateral.', 'SC-P3', 'Pedestal',
  null, 48, true
where not exists (select 1 from locations where name = 'Pike Pedestal SC-P3');

insert into locations (name, site_type, address, latitude, longitude, notes, asset_id, mount_type, pole_id, capacity, is_sample)
select 'Yesler Wall Cabinet FDH-19', 'Fiber Cabinet', 'Yesler Way & 4th Ave, Seattle, WA', 47.60180, -122.33120,
  'Wall-mounted cabinet for south downtown laterals.', 'FDH-19', 'Wall',
  null, 72, true
where not exists (select 1 from locations where name = 'Yesler Wall Cabinet FDH-19');

update sheaths set
  route = '[[47.61480,-122.34720],[47.61240,-122.34510],[47.60910,-122.34280],[47.60640,-122.34060],[47.60380,-122.33910],[47.60220,-122.33780],[47.60390,-122.33860],[47.60535,-122.33970],[47.60550,-122.33950]]'::jsonb,
  pole_ids = (
    select coalesce(jsonb_agg(id order by pole_number), '[]'::jsonb)
    from poles
    where pole_number in ('P-201','P-202','P-203','P-204','P-205','P-206','P-207')
  ),
  notes = '144-count aerial loose tube on poles P-201 through P-207. Passes SC-A2 and SC-A1.'
where cable_id = 'HV-BB-144' and is_sample = true;

update sheaths set
  route = '[[47.61480,-122.34720],[47.61560,-122.34180],[47.61610,-122.33540],[47.61460,-122.32420],[47.61540,-122.32890]]'::jsonb,
  pole_ids = (
    select coalesce(jsonb_agg(id order by pole_number), '[]'::jsonb)
    from poles
    where pole_number in ('P-301','P-302','P-303','P-304')
  ),
  notes = '96-count aerial armored loose tube on poles P-301 through P-304, ending at pole-mounted FDH-12.'
where cable_id = 'HV-BB-096' and is_sample = true;

update sheaths set
  route = '[[47.61540,-122.32890],[47.61420,-122.32140],[47.61260,-122.31940],[47.61140,-122.31850],[47.61050,-122.31780],[47.60980,-122.31720]]'::jsonb,
  notes = '48-count campus lateral from pole-mounted FDH-12 through pedestal SC-P3.'
where cable_id = 'HV-DST-048C' and is_sample = true;
