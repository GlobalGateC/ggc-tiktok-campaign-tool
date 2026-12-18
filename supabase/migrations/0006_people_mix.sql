-- How many scenes of a video show people, chosen on the New campaign form.
-- Existing campaigns become 'balanced', which is how they were made until now.
alter table campaigns
  add column if not exists people_mix text not null default 'balanced'
  check (people_mix in ('none', 'some', 'balanced', 'mostly'));
