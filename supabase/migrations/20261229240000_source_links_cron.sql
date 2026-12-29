-- 12-29 (owner 「1〜9を全部進める」, 9): start the monthly check of the source links (.github/workflows/source-links.yml) from the
-- database, as the 30-minute deploy is (20261201000000_github_deploy_cron.sql): the 7th of each month, 03:37 JST.
create or replace function public.github_source_links_call()
returns bigint language sql security definer set search_path = public as $$
  select net.http_post(
    url := 'https://api.github.com/repos/plantsstory/plants-story/actions/workflows/source-links.yml/dispatches',
    headers := jsonb_build_object(
      'Authorization', 'Bearer ' || (select decrypted_secret from vault.decrypted_secrets where name = 'github_dispatch_token'),
      'Accept', 'application/vnd.github+json',
      'X-GitHub-Api-Version', '2022-11-28',
      'User-Agent', 'aroidorigins-supabase-cron',
      'Content-Type', 'application/json'),
    body := jsonb_build_object('ref', 'master'),
    timeout_milliseconds := 15000);
$$;
revoke all on function public.github_source_links_call() from public, anon, authenticated;
select cron.unschedule('source-links-monthly') where exists (select 1 from cron.job where jobname = 'source-links-monthly');
select cron.schedule('source-links-monthly', '37 18 6 * *',
  $$select public.github_source_links_call() where exists (select 1 from vault.decrypted_secrets where name = 'github_dispatch_token')$$);
