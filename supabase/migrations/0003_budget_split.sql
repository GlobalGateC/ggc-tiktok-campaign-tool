-- Saves the budget split a team member adjusted on a campaign (Phase 1, steps 3).
-- Run once in the Supabase SQL editor of the `ggc-tiktok` project. Safe to run twice.
alter table campaigns add column if not exists budget_split jsonb;
