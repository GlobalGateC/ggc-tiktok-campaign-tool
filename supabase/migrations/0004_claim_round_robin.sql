-- Makes the job runner take turns: the job that waited longest since it was last touched goes first,
-- so a clip that is still being made never blocks the topics queued behind it.
-- Run once in the Supabase SQL editor of the `ggc-tiktok` project. Safe to run twice.
create or replace function claim_next_job(stale_after interval default interval '10 minutes')
returns setof jobs
language sql security definer set search_path = public as $$
  update jobs
     set status = 'running', locked_at = now(), updated_at = now()
   where id = (
     select id from jobs
      where status = 'queued' or (status = 'running' and locked_at < now() - stale_after)
      order by updated_at, created_at
      limit 1
      for update skip locked
   )
  returning *;
$$;

-- Same permissions as before: only the server (secret key) may claim jobs.
revoke execute on function claim_next_job(interval) from public, anon, authenticated;
grant execute on function claim_next_job(interval) to service_role;
