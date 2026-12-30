alter table splitters add column if not exists port_labels jsonb not null default '[]'::jsonb;
