alter table splitters add column if not exists feed_from_location_id integer references locations(id) on delete set null;
alter table splitters add column if not exists feed_from_custom text not null default '';
alter table splitters add column if not exists calix_shelf text not null default '';
alter table splitters add column if not exists calix_card text not null default '';
alter table splitters add column if not exists calix_port text not null default '';

create index if not exists splitters_feed_from_idx on splitters (feed_from_location_id);
