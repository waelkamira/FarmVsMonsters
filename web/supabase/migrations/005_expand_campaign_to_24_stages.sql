-- Expand the verified player campaign progression range to the 24 published worlds.
-- This does not enable client-side progress writes; trusted server-side completion
-- verification remains required before any stage unlock can be persisted.
alter table public.player_progress
  drop constraint if exists player_progress_unlocked_stage_check;

alter table public.player_progress
  add constraint player_progress_unlocked_stage_check
  check (unlocked_stage between 1 and 24);
