delete from fiber_records where is_sample = true;
delete from sheaths where is_sample = true;
delete from locations where is_sample = true;

insert into locations (name, site_type, address, latitude, longitude, notes, is_sample) values
  ('Harborview CO-01', 'Central Office', '100 Elliott Ave W, Seattle, WA', 47.61480, -122.34720, 'Primary central office. OSP frames A1/A2 and FDF row 1.', true),
  ('Pier 48 Splice SC-A1', 'Splice Closure', 'Pier 48, Alaskan Way S, Seattle, WA', 47.60220, -122.33780, 'Dome closure on the waterfront backbone. Mid-span access only.', true),
  ('Waterfront FDH-07', 'Cabinet', 'Alaskan Way & Madison St, Seattle, WA', 47.60550, -122.33950, '288-count fiber distribution hub serving downtown waterfront.', true),
  ('Capitol FDH-12', 'Cabinet', 'Broadway & E Pike St, Seattle, WA', 47.61380, -122.32050, '144-count cabinet feeding First Hill and Capitol Hill laterals.', true),
  ('City Hall', 'Building', '600 4th Ave, Seattle, WA', 47.60350, -122.32980, 'Customer demarc in basement MPOE, rack B1.', true),
  ('Harbor Medical Center', 'Building', '325 9th Ave, Seattle, WA', 47.60680, -122.32350, 'Hospital demarc. Diverse entrance from FDH-07.', true),
  ('Cascade University', 'Building', '901 12th Ave, Seattle, WA', 47.60980, -122.31720, 'Campus MDF, rack B1. Fed from Capitol FDH-12.', true),
  ('Eastside POP-02', 'POP', '1200 12th Ave S, Seattle, WA', 47.59620, -122.31780, 'Secondary POP. Backbone handoff from Harborview CO-01.', true);

insert into sheaths (cable_id, name, fiber_count, cable_type, status, overlay_color, from_location_id, to_location_id, route, notes, is_sample)
select 'HV-BB-144', 'CO to Waterfront backbone', 144, 'SMF OS2', 'Active', '#f0b429',
  (select id from locations where name = 'Harborview CO-01'),
  (select id from locations where name = 'Waterfront FDH-07'),
  '[[47.61480,-122.34720],[47.61240,-122.34510],[47.60910,-122.34280],[47.60640,-122.34060],[47.60380,-122.33910],[47.60220,-122.33780],[47.60390,-122.33860],[47.60550,-122.33950]]'::jsonb,
  '144-count loose tube. Passes Pier 48 splice SC-A1.', true;

insert into sheaths (cable_id, name, fiber_count, cable_type, status, overlay_color, from_location_id, to_location_id, route, notes, is_sample)
select 'HV-BB-096', 'CO to Capitol backbone', 96, 'SMF OS2', 'Active', '#3dd6c6',
  (select id from locations where name = 'Harborview CO-01'),
  (select id from locations where name = 'Capitol FDH-12'),
  '[[47.61480,-122.34720],[47.61560,-122.34180],[47.61610,-122.33540],[47.61540,-122.32890],[47.61460,-122.32420],[47.61380,-122.32050]]'::jsonb,
  '96-count armored loose tube along Denny and Pine.', true;

insert into sheaths (cable_id, name, fiber_count, cable_type, status, overlay_color, from_location_id, to_location_id, route, notes, is_sample)
select 'HV-DST-024', 'Waterfront to City Hall lateral', 24, 'SMF OS2', 'Active', '#60a5fa',
  (select id from locations where name = 'Waterfront FDH-07'),
  (select id from locations where name = 'City Hall'),
  '[[47.60550,-122.33950],[47.60510,-122.33680],[47.60440,-122.33390],[47.60390,-122.33160],[47.60350,-122.32980]]'::jsonb,
  '24-count lateral in downtown conduit.', true;

insert into sheaths (cable_id, name, fiber_count, cable_type, status, overlay_color, from_location_id, to_location_id, route, notes, is_sample)
select 'HV-DST-048', 'Waterfront to Medical lateral', 48, 'SMF OS2', 'Active', '#c084fc',
  (select id from locations where name = 'Waterfront FDH-07'),
  (select id from locations where name = 'Harbor Medical Center'),
  '[[47.60550,-122.33950],[47.60580,-122.33520],[47.60620,-122.33080],[47.60650,-122.32690],[47.60680,-122.32350]]'::jsonb,
  '48-count lateral. Hospital diverse path.', true;

insert into sheaths (cable_id, name, fiber_count, cable_type, status, overlay_color, from_location_id, to_location_id, route, notes, is_sample)
select 'HV-DST-048C', 'Capitol to University lateral', 48, 'SMF OS2', 'Active', '#fb7185',
  (select id from locations where name = 'Capitol FDH-12'),
  (select id from locations where name = 'Cascade University'),
  '[[47.61380,-122.32050],[47.61260,-122.31940],[47.61140,-122.31850],[47.61050,-122.31780],[47.60980,-122.31720]]'::jsonb,
  '48-count campus lateral on Broadway.', true;

insert into sheaths (cable_id, name, fiber_count, cable_type, status, overlay_color, from_location_id, to_location_id, route, notes, is_sample)
select 'HV-BB-288', 'CO to Eastside POP backbone', 288, 'SMF OS2', 'Active', '#34d399',
  (select id from locations where name = 'Harborview CO-01'),
  (select id from locations where name = 'Eastside POP-02'),
  '[[47.61480,-122.34720],[47.61120,-122.34360],[47.60740,-122.33880],[47.60310,-122.33340],[47.59940,-122.32710],[47.59710,-122.32200],[47.59620,-122.31780]]'::jsonb,
  '288-count ribbon backbone to the secondary POP.', true;

insert into fiber_records (
  circuit_id, customer_id, fiber_type, connector_type, status, notes,
  origin_location_id, origin_rack, origin_panel, origin_patch,
  sheath_id, sheath_fiber_number,
  term_location_id, term_rack, term_panel, term_patch, term_sheath_fiber_number, is_sample
)
select v.circuit_id, v.customer_id, v.fiber_type, v.connector_type, v.status, v.notes,
  o.id, v.origin_rack, v.origin_panel, v.origin_patch,
  s.id, v.sheath_fiber_number,
  t.id, v.term_rack, v.term_panel, v.term_patch, v.term_sheath_fiber_number, true
from (values
  ('CKT-CH-1001', 'CITY-HALL', 'SMF OS2', 'LC', 'Active', 'City Hall primary WAN',
    'Waterfront FDH-07', 'C1', 'P1', '01', 'HV-DST-024', 1,
    'City Hall', 'B1', 'P1', '01', 1),
  ('CKT-CH-1002', 'CITY-HALL', 'SMF OS2', 'LC', 'Active', 'City Hall backup WAN',
    'Waterfront FDH-07', 'C1', 'P1', '02', 'HV-DST-024', 2,
    'City Hall', 'B1', 'P1', '02', 2),
  ('CKT-CH-1003', 'CITY-HALL', 'SMF OS2', 'LC', 'Reserved', 'Held for council chambers upgrade',
    'Waterfront FDH-07', 'C1', 'P1', '03', 'HV-DST-024', 3,
    'City Hall', 'B1', 'P1', '03', 3),
  ('CKT-MED-2001', 'HARBOR-MED', 'SMF OS2', 'LC', 'Active', 'Imaging VLAN uplink',
    'Waterfront FDH-07', 'C1', 'P2', '01', 'HV-DST-048', 1,
    'Harbor Medical Center', 'B1', 'P1', '01', 1),
  ('CKT-MED-2002', 'HARBOR-MED', 'SMF OS2', 'SC', 'Active', 'EHR diverse path',
    'Waterfront FDH-07', 'C1', 'P2', '02', 'HV-DST-048', 2,
    'Harbor Medical Center', 'B1', 'P1', '02', 2),
  ('CKT-MED-2003', 'HARBOR-MED', 'SMF OS2', 'LC', 'Fault', 'High loss on splice tray 2. Do not patch.',
    'Waterfront FDH-07', 'C1', 'P2', '03', 'HV-DST-048', 3,
    'Harbor Medical Center', 'B1', 'P1', '03', 3),
  ('SPARE-FDH07-04', '', 'SMF OS2', 'LC', 'Spare', 'Spare lateral fiber, unterminated at far end',
    'Waterfront FDH-07', 'C1', 'P2', '04', 'HV-DST-048', 4,
    null, null, null, null, null),
  ('CKT-UNI-3001', 'CASCADE-U', 'SMF OS2', 'LC', 'Active', 'Campus core uplink A',
    'Capitol FDH-12', 'C1', 'P1', '01', 'HV-DST-048C', 1,
    'Cascade University', 'B1', 'P1', '01', 1),
  ('CKT-UNI-3002', 'CASCADE-U', 'SMF OS2', 'LC', 'Active', 'Campus core uplink B',
    'Capitol FDH-12', 'C1', 'P1', '02', 'HV-DST-048C', 2,
    'Cascade University', 'B1', 'P1', '02', 2),
  ('SPARE-FDH12-13', '', 'SMF OS2', 'LC', 'Spare', 'Tube 2 spare. Buffer tube orange, fiber blue.',
    'Capitol FDH-12', 'C1', 'P1', '13', 'HV-DST-048C', 13,
    'Cascade University', 'B1', 'P1', '13', 13),
  ('BB-CO-WF-01', 'BACKBONE', 'SMF OS2', 'LC', 'Active', 'CO handoff to Waterfront FDH',
    'Harborview CO-01', 'A1', 'P1', '01', 'HV-BB-144', 1,
    'Waterfront FDH-07', 'C1', 'P3', '01', 1),
  ('BB-CO-WF-02', 'BACKBONE', 'SMF OS2', 'LC', 'Active', 'CO handoff to Waterfront FDH',
    'Harborview CO-01', 'A1', 'P1', '02', 'HV-BB-144', 2,
    'Waterfront FDH-07', 'C1', 'P3', '02', 2),
  ('BB-CO-CAP-01', 'BACKBONE', 'SMF OS2', 'LC', 'Active', 'CO handoff to Capitol FDH',
    'Harborview CO-01', 'A1', 'P2', '01', 'HV-BB-096', 1,
    'Capitol FDH-12', 'C1', 'P2', '01', 1),
  ('BB-CO-POP-01', 'BACKBONE', 'SMF OS2', 'LC', 'Active', 'POP transport 10G',
    'Harborview CO-01', 'A2', 'P1', '01', 'HV-BB-288', 1,
    'Eastside POP-02', 'R1', 'P1', '01', 1),
  ('BB-CO-POP-02', 'BACKBONE', 'SMF OS2', 'LC', 'Active', 'POP transport 10G protect',
    'Harborview CO-01', 'A2', 'P1', '02', 'HV-BB-288', 12,
    'Eastside POP-02', 'R1', 'P1', '02', 12),
  ('BB-CO-POP-03', 'BACKBONE', 'SMF OS2', 'MPO', 'Reserved', 'Reserved for 100G turn-up',
    'Harborview CO-01', 'A2', 'P1', '03', 'HV-BB-288', 13,
    'Eastside POP-02', 'R1', 'P1', '03', 13),
  ('DARK-SC-A1-24', '', 'SMF OS2', 'ST', 'Spare', 'Dark fiber stored in Pier 48 closure, no far-end patch',
    'Pier 48 Splice SC-A1', 'SP', 'T1', '24', 'HV-BB-144', 24,
    null, null, null, null, null),
  ('CKT-POP-MAINT', 'BACKBONE', 'SMF OS2', 'LC', 'Fault', 'OTDR event at 4.2 km. Circuit tagged out.',
    'Eastside POP-02', 'R1', 'P1', '04', 'HV-BB-288', 25,
    'Harborview CO-01', 'A2', 'P1', '04', 25)
) as v(
  circuit_id, customer_id, fiber_type, connector_type, status, notes,
  origin_name, origin_rack, origin_panel, origin_patch, cable_id, sheath_fiber_number,
  term_name, term_rack, term_panel, term_patch, term_sheath_fiber_number
)
join locations o on o.name = v.origin_name
join sheaths s on s.cable_id = v.cable_id
left join locations t on t.name = v.term_name;

insert into app_meta (key, value) values ('sample_data', 'present')
on conflict (key) do update set value = excluded.value;
