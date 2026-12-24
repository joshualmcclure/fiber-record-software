alter table patch_panels add column if not exists fiber_destination text not null default '';

update patch_panels set fiber_destination = case
  when rack = 'A1' and panel = 'P1' then 'Feeds the Harborview central office OSP plant toward the waterfront backbone.'
  when rack = 'A1' and panel = 'P2' then 'Second Harborview CO OSP panel for spare and growth fibers.'
  when rack = 'A2' and panel = 'P1' then 'POP transport handoff from Harborview CO-01.'
  when rack = 'C1' and panel = 'P1' and notes = 'City Hall lateral panel' then 'Feeds the City Hall lateral from Waterfront FDH-07.'
  when rack = 'C1' and panel = 'P2' and notes = 'Medical lateral panel' then 'Feeds Harbor Medical Center from Waterfront FDH-07.'
  when rack = 'C1' and panel = 'P3' then 'Backbone handoff at Waterfront FDH-07.'
  when rack = 'C1' and panel = 'P1' and notes = 'University lateral panel' then 'Feeds Cascade University from Capitol FDH-12.'
  when rack = 'C1' and panel = 'P2' and notes = 'Backbone handoff panel' then 'Backbone handoff at Capitol FDH-12.'
  when rack = 'B1' and panel = 'P1' and notes = 'Customer demarc panel' then 'Customer demarc at City Hall.'
  when rack = 'B1' and panel = 'P1' and notes = 'Hospital demarc panel' then 'Hospital demarc at Harbor Medical Center.'
  when rack = 'B1' and panel = 'P1' and notes = 'Campus MDF panel' then 'Campus MDF at Cascade University.'
  when rack = 'R1' and panel = 'P1' then 'POP handoff at Eastside POP-02.'
  when rack = 'SP' and panel = 'T1' then 'Closure tray positions at Pier 48 Splice SC-A1.'
  else fiber_destination
end
where is_sample = true and fiber_destination = '';
