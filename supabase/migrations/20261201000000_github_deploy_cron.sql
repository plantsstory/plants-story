-- Start the site's GitHub Pages update every 30 minutes, at :07 and :37 (2026-11-30).
-- GitHub's own schedule never fires for this repository, so Supabase starts deploy.yml instead,
-- with only_if_changed=true: a run with nothing new stops after the first check.
-- The GitHub token (fine-grained, this repository only, Actions read/write) is kept in Vault as
-- github_dispatch_token; the owner adds it in the dashboard. When it expires, replace the secret's value
-- (same name); nothing here changes.
create or replace function public.github_deploy_call()
returns bigint language sql security definer set search_path = public as $$
  select net.http_post(
    url := 'https://api.github.com/repos/plantsstory/plants-story/actions/workflows/deploy.yml/dispatches',
    headers := jsonb_build_object(
      'Authorization', 'Bearer ' || (select decrypted_secret from vault.decrypted_secrets where name = 'github_dispatch_token'),
      'Accept', 'application/vnd.github+json',
      'X-GitHub-Api-Version', '2022-11-28',
      'User-Agent', 'aroidorigins-supabase-cron',
      'Content-Type', 'application/json'),
    body := jsonb_build_object('ref', 'master', 'inputs', jsonb_build_object('only_if_changed', 'true')),
    timeout_milliseconds := 15000);
$$;
revoke all on function public.github_deploy_call() from public, anon, authenticated;
select cron.unschedule('github-deploy-30min') where exists (select 1 from cron.job where jobname = 'github-deploy-30min');
select cron.schedule('github-deploy-30min', '7,37 * * * *',
  $$select public.github_deploy_call() where exists (select 1 from vault.decrypted_secrets where name = 'github_dispatch_token')$$);
