alter table patch_panels add column if not exists connector_type text not null default 'LC/UPC';

update patch_panels
set connector_type = 'LC/UPC'
where connector_type is null or btrim(connector_type) = '';
