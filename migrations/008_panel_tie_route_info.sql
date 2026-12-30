alter table panel_ties alter column sheath_id drop not null;

alter table panel_ties drop constraint if exists panel_ties_sheath_id_fkey;
alter table panel_ties
  add constraint panel_ties_sheath_id_fkey
  foreign key (sheath_id) references sheaths(id) on delete set null;

alter table panel_ties add column if not exists fiber_count integer;
alter table panel_ties add column if not exists direction text not null default '';

update panel_ties t
set fiber_count = s.fiber_count
from sheaths s
where t.sheath_id = s.id
  and (t.fiber_count is null or t.fiber_count < 1);

update panel_ties
set fiber_count = greatest(port_count, 1)
where fiber_count is null or fiber_count < 1;

alter table panel_ties alter column fiber_count set default 24;
alter table panel_ties alter column fiber_count set not null;

update panel_ties
set direction = 'Southwest',
    fiber_count = 144,
    updated_at = now()
where is_sample = true
  and direction = '';
