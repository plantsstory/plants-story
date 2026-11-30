-- 2026-11-30 Security fix (MEDIUM): deletion_requests readable by anon
-- The SELECT policy was "Public read" USING(true), exposing all report rows
-- (free-text reason/reason_detail) to anonymous clients. Restrict reads to
-- admins or the requester themselves. Public frontend does not read this table.
begin;

drop policy if exists "Public read deletion_requests" on public.deletion_requests;

create policy "Own or admin read deletion_requests" on public.deletion_requests
  for select using (
    public.is_admin()
    or (auth.uid() is not null and user_id = auth.uid())
  );

commit;
