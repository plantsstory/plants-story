-- 2026-12-27 フォロワーの一覧 (Yuta さん 12-27「フォロー中、フォロワーに変えて、フォロワーの人も見れるようにして欲しい」).
-- list_followers: the people who follow me, for me only. Nobody else's followers can be read, and the table keeps its
-- rule (a row is read only by its follower): this function answers for auth.uid() and takes no user.
-- Until this day the page said 「相手に知らせは届きません」 / "They are not told" and showed the followed person a bare
-- number, so a follow made before v_from is counted (unnamed) and not named. From v_from the page says that the name
-- is shown. Following again makes a new row, which is named.
-- Returns {people: [{user_id, display_name, username, avatar_url, followed_at, following}], unnamed: n}, newest first;
-- following = I follow them too. {people: [], unnamed: 0} signed out or while closed. Safe to run twice.
-- Rollback: drop function public.list_followers(int);
create or replace function public.list_followers(p_limit int default 200)
returns jsonb
language plpgsql stable
security definer
set search_path to 'public'
set statement_timeout to '10s'
as $$
declare
  v_me uuid := auth.uid();
  v_from constant timestamptz := '2026-12-27 05:42:00+00';
begin
  if v_me is null or not (public.plants_open() or public.is_admin()) then
    return jsonb_build_object('people', '[]'::jsonb, 'unnamed', 0);
  end if;
  return jsonb_build_object(
    'people', coalesce((
      select jsonb_agg(row_to_json(t)::jsonb order by t.followed_at desc)
      from (
        select f.follower_id as user_id, pr.display_name, pr.username, pr.avatar_url, f.created_at as followed_at,
               exists (select 1 from public.follows b where b.follower_id = v_me and b.followee_id = f.follower_id) as following
          from public.follows f left join public.profiles pr on pr.id = f.follower_id
         where f.followee_id = v_me and f.created_at >= v_from
         order by f.created_at desc
         limit greatest(1, least(coalesce(p_limit, 200), 1000))
      ) t), '[]'::jsonb),
    'unnamed', (select count(*) from public.follows f where f.followee_id = v_me and f.created_at < v_from)::int);
end $$;
revoke all on function public.list_followers(int) from public, anon;
grant execute on function public.list_followers(int) to authenticated;
