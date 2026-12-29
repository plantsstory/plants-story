-- 12-29 (owner 「1〜9を全部進める」, 1): the reading side of the weekly copy of the site's data. The copy is made by a job in the
-- owner's private repository (scripts/backup/) with a key that can do nothing but read what is listed here.
--   admin_new_backup_key()   the admin makes the key and sees it once; only its SHA-256 is kept. A new one ends the old one.
--   backup_read(key)         {tables, undecided, shape}: what is copied, tables nobody has decided about, and each table's shape
--   backup_read(key, table, offset, limit)   the rows, in the order of the table's key
--   backup_done(key, note)   the job says it finished; admin_backup_status() shows it in the admin
-- Never in the copy: mail addresses, IP addresses, key hashes, payment ids and contacts (left out by column name), and the
-- inquiries, reports, logs, subscriptions and account-book tables (not on the list).
create table if not exists public.backup_key (
  one boolean primary key default true check (one),
  sha256 text not null,
  made_at timestamptz not null default now(),
  last_at timestamptz,
  last jsonb
);
alter table public.backup_key enable row level security;
revoke all on public.backup_key from public, anon, authenticated;

create or replace function public.admin_new_backup_key()
returns text
language plpgsql
security definer
set search_path to 'public'
as $$
declare
  k text := replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '');
begin
  if not public.is_admin() then raise exception 'admin only'; end if;
  insert into public.backup_key (one, sha256) values (true, encode(sha256(convert_to(k, 'utf8')), 'hex'))
  on conflict (one) do update set sha256 = excluded.sha256, made_at = now();
  perform public.admin_log('backup_key', 'site', null, null);
  return k;
end $$;
revoke all on function public.admin_new_backup_key() from public, anon;
grant execute on function public.admin_new_backup_key() to authenticated;

create or replace function public.admin_backup_status()
returns jsonb
language plpgsql stable
security definer
set search_path to 'public'
as $$
begin
  if not public.is_admin() then raise exception 'admin only'; end if;
  return (select jsonb_build_object('made_at', b.made_at, 'last_at', b.last_at, 'last', b.last) from public.backup_key b);
end $$;
revoke all on function public.admin_backup_status() from public, anon;
grant execute on function public.admin_backup_status() to authenticated;

create or replace function public.backup_key_ok(p_key text)
returns boolean
language sql stable
security definer
set search_path to 'public'
as $$
  select length(coalesce(p_key, '')) >= 60 and exists (select 1 from public.backup_key b where b.sha256 = encode(sha256(convert_to(p_key, 'utf8')), 'hex'))
$$;
revoke all on function public.backup_key_ok(text) from public, anon, authenticated;

create or replace function public.backup_read(p_key text, p_table text default null, p_offset int default 0, p_limit int default 500)
returns jsonb
language plpgsql stable
security definer
set search_path to 'public'
set statement_timeout to '30s'
as $$
declare
  -- copied
  v_yes text[] := array['cultivars', 'cultivar_images', 'origin_history', 'origin_votes', 'image_votes', 'profiles', 'plants', 'plant_photos', 'plant_links',
    'plant_events', 'favorites', 'follows', 'user_blocks', 'grow_wishes', 'ask_comments', 'articles', 'genera', 'name_meanings', 'nurseries', 'shops',
    'species_traits', 'origin_translations', 'photo_permissions', 'affiliates', 'tool_genres', 'tool_reviews', 'visit_daily'];
  -- decided not to: personal contacts, logs, money, or made again by themselves
  v_no text[] := array['backup_key', 'contact_messages', 'deletion_requests', 'error_logs', 'post_log', 'post_log_holds', 'admin_actions', 'admin_cases',
    'admin_push_subscriptions', 'account_suspensions', 'subscriptions', 'member_interest', 'plant_register_requests', 'origin_append_log',
    'research_origin_requests', 'visit_seen', 'ledger_channels', 'ledger_entries', 'ledger_settings', 'plant_stock', 'ai_suggestions', 'ai_usage_log',
    'post_checks', 'research_requests', 'genus_requests', 'tool_research_queries'];
  v_out_cols text := '(^|_)(ip|email|mail|user_agent|hash|token|secret|contact|evidence)(_|$)|stripe|payjp';
  v_pk text[];
  v_drop text[];
  v jsonb;
begin
  if not public.backup_key_ok(p_key) then raise exception 'not allowed'; end if;
  if p_table is null then
    return jsonb_build_object(
      'tables', (select coalesce(jsonb_agg(t.tablename order by t.tablename), '[]'::jsonb) from pg_tables t where t.schemaname = 'public' and t.tablename = any(v_yes)),
      'undecided', (select coalesce(jsonb_agg(t.tablename order by t.tablename), '[]'::jsonb) from pg_tables t
                     where t.schemaname = 'public' and not t.tablename = any(v_yes || v_no)),
      'shape', (select jsonb_object_agg(c.relname, jsonb_build_object(
          'columns', (select jsonb_agg(jsonb_build_object('name', a.attname, 'type', format_type(a.atttypid, a.atttypmod), 'not_null', a.attnotnull, 'generated', a.attgenerated <> '',
                                                          'default', pg_get_expr(d.adbin, d.adrelid)) order by a.attnum)
                        from pg_attribute a left join pg_attrdef d on d.adrelid = a.attrelid and d.adnum = a.attnum
                       where a.attrelid = c.oid and a.attnum > 0 and not a.attisdropped and a.attname !~ v_out_cols),
          'key', (select jsonb_agg(a.attname order by array_position(i.indkey::int2[], a.attnum))
                    from pg_index i join pg_attribute a on a.attrelid = i.indrelid and a.attnum = any(i.indkey::int2[]) where i.indrelid = c.oid and i.indisprimary),
          'rules', (select coalesce(jsonb_agg(pg_get_constraintdef(k.oid) order by k.conname), '[]'::jsonb) from pg_constraint k where k.conrelid = c.oid)))
        from pg_class c join pg_namespace n on n.oid = c.relnamespace where n.nspname = 'public' and c.relkind = 'r' and c.relname = any(v_yes)));
  end if;
  if not p_table = any(v_yes) or not exists (select 1 from pg_tables t where t.schemaname = 'public' and t.tablename = p_table) then
    raise exception 'not on the list';
  end if;
  select array_agg(quote_ident(a.attname) order by array_position(i.indkey::int2[], a.attnum)) into v_pk
    from pg_index i join pg_attribute a on a.attrelid = i.indrelid and a.attnum = any(i.indkey::int2[])
   where i.indrelid = ('public.' || quote_ident(p_table))::regclass and i.indisprimary;
  select coalesce(array_agg(a.attname::text), '{}'::text[]) into v_drop from pg_attribute a
   where a.attrelid = ('public.' || quote_ident(p_table))::regclass and a.attnum > 0 and not a.attisdropped and a.attname ~ v_out_cols;
  execute format('select coalesce(jsonb_agg(to_jsonb(t) - $1), ''[]''::jsonb) from (select * from public.%I order by %s limit $2 offset $3) t',
                 p_table, coalesce(array_to_string(v_pk, ', '), '1'))
    into v using v_drop, greatest(1, least(coalesce(p_limit, 500), 1000)), greatest(0, coalesce(p_offset, 0));
  return v;
end $$;
revoke all on function public.backup_read(text, text, int, int) from public;
grant execute on function public.backup_read(text, text, int, int) to anon;

create or replace function public.backup_done(p_key text, p_note jsonb)
returns void
language plpgsql
security definer
set search_path to 'public'
as $$
begin
  if not public.backup_key_ok(p_key) then raise exception 'not allowed'; end if;
  if length(p_note::text) > 4000 then raise exception 'too long'; end if;
  update public.backup_key set last_at = now(), last = p_note;
end $$;
revoke all on function public.backup_done(text, jsonb) from public;
grant execute on function public.backup_done(text, jsonb) to anon;
