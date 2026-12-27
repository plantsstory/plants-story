-- 2026-12-27 (Yuta さん「ok」): 「この株は？」が「わからない」（または未回答）の株でも、書いた短い言葉（NSE、SKG など）を残す。
--   例: 'Red Crystallinum' NSE。Clone か実生かは書いた人にもわからないことがある。
-- plants_set_name だけを変える（seed_mark を増え方に関係なく残す。ほかは 20261227230000 と同じ）
-- 列・権限・文字の決まり（40 字まで）は変えない。いまある株の値も変えない。何度流しても同じ。
-- 戻し方: 20261227230000_label_line_for_clones.sql をもう一度流す。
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
  new.seed_mark := nullif(btrim(new.seed_mark), '');
  return new;
end $function$;

commit;
