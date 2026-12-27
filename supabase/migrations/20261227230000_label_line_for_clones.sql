-- 2026-12-27 (Yuta さん): 「この株は？」の 1 行（ラベルに書いてあること）を Clone の株にも残す。
--   例: 'Ace of Spades' を SKG から買った株は「Clone・SKG」。いままでは実生のときだけ残していた。
-- 1. plants_set_name: seed_mark を、実生だけでなく Clone のときも残す（ほかは 20261220120000 と同じ）
-- 2. plant_card: propagation も返す（系統の札で、Clone の「SKG」を実生の印と取りちがえないため）
-- 列・権限・文字の決まり（40 字まで）は変えない。いまある株の値も変えない。何度流しても同じ。
-- 戻し方: 20261220120000_plant_seed_mark.sql の同じ 2 つの関数をもう一度流す。
begin;

CREATE OR REPLACE FUNCTION public.plants_set_name()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO 'public'
AS $function$
declare v_name text; v_private boolean;
begin
  if tg_op = 'INSERT' then
    if new.cultivar_id is null then
      -- 12-20: only a 実生 may have no 図鑑 name
      if new.propagation is distinct from 'seed' then raise exception 'unknown cultivar'; end if;
      v_name := btrim(regexp_replace(translate(normalize(coalesce(new.cultivar_name, ''), NFKC), '‘’“”', '''''""'), '\s+', ' ', 'g'));
      if v_name !~ '^[A-Z][a-z]+ \S' or length(v_name) > 200 or v_name ~ '[<>\[\]{}\\]' or v_name ~ '[[:cntrl:]]'
         or v_name ~* '\[seedling\]' then
        raise exception 'bad plant name';
      end if;
      new.cultivar_name := v_name;
    else
      select replace(c.cultivar_name, ' [Seedling]', ''), coalesce(c.is_private, false) into v_name, v_private
        from public.cultivars c where c.id = new.cultivar_id;
      if v_name is null then raise exception 'unknown cultivar'; end if;
      new.cultivar_name := v_name;
    end if;
  else
    select coalesce(c.is_private, false) into v_private from public.cultivars c where c.id = new.cultivar_id;
  end if;
  if coalesce(v_private, false) then new.visibility := 'private'; end if;
  new.seed_mark := case when new.propagation in ('seed', 'clone') then nullif(btrim(new.seed_mark), '') end;
  return new;
end $function$;

CREATE OR REPLACE FUNCTION public.plant_card(p_id bigint)
 RETURNS jsonb
 LANGUAGE sql
 STABLE
 SET search_path TO 'public'
AS $function$
  select jsonb_build_object(
    'id', pl.id,
    'cultivar_name', coalesce((select replace(c.cultivar_name, ' [Seedling]', '') from public.cultivars c where c.id = pl.cultivar_id), pl.cultivar_name),
    'nickname', pl.nickname, 'seed_mark', pl.seed_mark, 'propagation', pl.propagation, 'visibility', pl.visibility, 'user_id', pl.user_id,
    'display_name', pr.display_name, 'username', pr.username, 'avatar_url', pr.avatar_url,
    'cover_path', (select coalesce(ph.storage_path, i.storage_path)
                     from public.plant_photos ph left join public.cultivar_images i on i.id = ph.image_id
                    where ph.plant_id = pl.id
                    order by (ph.id = pl.cover_photo_id) desc, coalesce(ph.taken_on, i.taken_on) desc nulls last, ph.sort_order desc, ph.id desc
                    limit 1))
  from public.plants pl left join public.profiles pr on pr.id = pl.user_id
  where pl.id = p_id
$function$;

commit;
