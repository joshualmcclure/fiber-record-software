update splitters
set name = 'Pier 48 tap PON splitter',
    notes = '1x8 PON splitter in the aerial closure.',
    updated_at = now()
where splitter_id = 'SPL-SCA1-01' and is_sample = true;

update splitters
set notes = '1x32 PON splitter feeding waterfront drops.',
    updated_at = now()
where splitter_id = 'SPL-FDH07-01' and is_sample = true;

update splitters
set notes = '1x16 PON splitter for Capitol Hill laterals.',
    updated_at = now()
where splitter_id = 'SPL-FDH12-01' and is_sample = true;
