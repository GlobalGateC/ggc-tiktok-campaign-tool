-- Script and picture review. Run this once in the Supabase SQL editor before the new version goes live.
-- 1. A video can be "script": a script written and waiting for the client to approve it.
-- 2. A job can be "review": its pictures are made and wait for the client to approve them.
alter table videos drop constraint if exists videos_status_check;
alter table videos add constraint videos_status_check
  check (status in ('script', 'working', 'waiting', 'approved', 'rejected', 'failed'));

alter table jobs drop constraint if exists jobs_status_check;
alter table jobs add constraint jobs_status_check
  check (status in ('queued', 'running', 'review', 'done', 'failed'));
