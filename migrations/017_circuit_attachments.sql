create table if not exists circuit_attachments (
  id serial primary key,
  circuit_key text not null,
  category text not null,
  file_name text not null,
  mime_type text not null default 'application/octet-stream',
  file_size integer not null,
  notes text not null default '',
  data bytea not null,
  created_at timestamptz not null default now(),
  check (category in ('otdr', 'paperwork')),
  check (file_size >= 0)
);

create index if not exists circuit_attachments_key_idx on circuit_attachments (circuit_key);
