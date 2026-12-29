-- 12-29 (owner 「1〜9を全部進める」, 4): how much one person may add, so a prank cannot fill the site. Ordinary use never meets
-- these: 50 plants a day a person, 2,000 photos in all a person, 5 MB a photo (the site shrinks each to 2048px first).
-- 60 photos a day (20261128170000) stays. The admin, and SQL run by the database itself, are not counted.
create or replace function public.plants_day_limit()
returns trigger
language plpgsql
security definer
set search_path to 'public'
as $$
begin
  if auth.uid() is null or public.is_admin() then return new; end if;
  if (select count(*) from public.plants p where p.user_id = new.user_id and p.created_at > now() - interval '1 day') >= 50 then
    raise exception using errcode = '23514', hint = 'plants_day', message = '株の追加は 1 日 50 株までです。明日またお試しください';
  end if;
  return new;
end $$;
revoke all on function public.plants_day_limit() from public, anon, authenticated;
drop trigger if exists plants_day_limit on public.plants;
create trigger plants_day_limit before insert on public.plants
  for each row execute function public.plants_day_limit();

create or replace function public.photo_upload_allowed(p_bucket text)
returns boolean
language sql
stable
security definer
set search_path to 'public'
as $$
  select public.is_admin()
      or (not public.is_suspended(auth.uid())
          and (select count(*) from storage.objects o
                where o.bucket_id = p_bucket and o.owner_id = auth.uid()::text
                  and o.created_at > now() - interval '1 day') < 60
          and (select count(*) from storage.objects o
                where o.bucket_id in ('gallery-images', 'private-images') and o.owner_id = auth.uid()::text) < 2000)
$$;
revoke all on function public.photo_upload_allowed(text) from public, anon;
grant execute on function public.photo_upload_allowed(text) to authenticated;

update storage.buckets set file_size_limit = 5242880 where id in ('gallery-images', 'private-images');
