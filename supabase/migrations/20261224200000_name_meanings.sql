-- 2026-12-24 原種の「名前の意味」 (owner: 「図鑑生成時にこれも精度よく作れるの？」→「進めて」)
--
-- What this adds
--   1. name_meanings: one row per species, what its name means and (when a source states it) why it was chosen, in both
--      languages, with 1 to 4 quoted sources. status 'draft' (the AI's, for a new species) or 'approved'.
--   2. Everyone reads the approved rows only; the admin reads the drafts too. Only the admin RPCs and the server
--      (service role: the name-meaning function, drafts) write. A draft reaches the site only when the owner approves it.
--   3. The 27 meanings already on the site (data/name-meanings.json, checked on 2026-12-24), as approved rows.
-- No existing table or row is changed.
begin;

create or replace function public.name_meaning_src_ok(p_src jsonb)
returns boolean
language plpgsql
immutable
set search_path to 'public'
as $$
declare
  s jsonb;
begin
  if p_src is null or jsonb_typeof(p_src) <> 'array' or jsonb_array_length(p_src) not between 1 and 4 then
    return false;
  end if;
  for s in select * from jsonb_array_elements(p_src) loop
    if jsonb_typeof(s) <> 'object'
      or length(btrim(coalesce(s ->> 'q', ''))) not between 4 and 300
      or length(btrim(coalesce(s ->> 't', ''))) not between 3 and 300
      or coalesce(s ->> 'u', '') !~* '^https?://[^[:space:]]+$' then
      return false;
    end if;
  end loop;
  return true;
end;
$$;
grant execute on function public.name_meaning_src_ok(jsonb) to anon, authenticated;

create table if not exists public.name_meanings (
  cultivar_id bigint primary key references public.cultivars(id) on delete cascade,
  name text not null,
  ja text not null check (length(ja) between 5 and 500),
  en text not null check (length(en) between 5 and 900),
  src jsonb not null check (public.name_meaning_src_ok(src)),
  level text not null default 'word' check (level in ('author', 'literature', 'word')),
  status text not null default 'draft' check (status in ('draft', 'approved')),
  filled_by text not null default 'ai' check (filled_by in ('admin', 'ai')),
  model text,
  approved_by uuid,
  approved_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.name_meanings enable row level security;
revoke all on public.name_meanings from anon, authenticated;
grant select on public.name_meanings to anon, authenticated;
-- the name-meaning function (service key) looks for a row and leaves its draft
grant select, insert on public.name_meanings to service_role;
drop policy if exists "Everyone reads approved name meanings" on public.name_meanings;
create policy "Everyone reads approved name meanings" on public.name_meanings for select to anon, authenticated using (status = 'approved');
drop policy if exists "Admin reads name meaning drafts" on public.name_meanings;
create policy "Admin reads name meaning drafts" on public.name_meanings for select to authenticated using ((select public.is_admin()));

-- the admin writes or corrects one, and publishes it (p_approve) or keeps it as a draft
create or replace function public.admin_set_name_meaning(p_cultivar_id bigint, p_ja text, p_en text, p_src jsonb, p_approve boolean default false)
returns jsonb
language plpgsql
security definer
set search_path to 'public'
as $$
declare
  c record;
  v_ja text := btrim(regexp_replace(coalesce(p_ja, ''), '\s+', ' ', 'g'));
  v_en text := btrim(regexp_replace(coalesce(p_en, ''), '\s+', ' ', 'g'));
begin
  if not coalesce(public.is_admin(), false) then
    return jsonb_build_object('success', false, 'error', 'admin only');
  end if;
  select id, cultivar_name, type into c from public.cultivars where id = p_cultivar_id;
  if c.id is null then
    return jsonb_build_object('success', false, 'error', 'not found');
  end if;
  if c.type <> 'species' then
    return jsonb_build_object('success', false, 'error', 'species only');
  end if;
  if length(v_ja) not between 5 and 500 or length(v_en) not between 5 and 900 then
    return jsonb_build_object('success', false, 'error', 'text');
  end if;
  if not public.name_meaning_src_ok(p_src) then
    return jsonb_build_object('success', false, 'error', 'source');
  end if;
  insert into public.name_meanings as m (cultivar_id, name, ja, en, src, status, filled_by, approved_by, approved_at)
  values (c.id, c.cultivar_name, v_ja, v_en, p_src, case when p_approve then 'approved' else 'draft' end, 'admin',
          case when p_approve then auth.uid() end, case when p_approve then now() end)
  on conflict (cultivar_id) do update
     set name = excluded.name, ja = excluded.ja, en = excluded.en, src = excluded.src, status = excluded.status,
         -- approved as the AI wrote it: it stays the AI's
         filled_by = case when m.ja = excluded.ja and m.en = excluded.en and m.src = excluded.src then m.filled_by else 'admin' end,
         approved_by = excluded.approved_by, approved_at = excluded.approved_at, updated_at = now();
  return jsonb_build_object('success', true);
end;
$$;
revoke all on function public.admin_set_name_meaning(bigint, text, text, jsonb, boolean) from public, anon;
grant execute on function public.admin_set_name_meaning(bigint, text, text, jsonb, boolean) to authenticated;

create or replace function public.admin_clear_name_meaning(p_cultivar_id bigint)
returns jsonb
language plpgsql
security definer
set search_path to 'public'
as $$
begin
  if not coalesce(public.is_admin(), false) then
    return jsonb_build_object('success', false, 'error', 'admin only');
  end if;
  delete from public.name_meanings where cultivar_id = p_cultivar_id;
  return jsonb_build_object('success', true);
end;
$$;
revoke all on function public.admin_clear_name_meaning(bigint) from public, anon;
grant execute on function public.admin_clear_name_meaning(bigint) to authenticated;

-- ---------- the 27 already on the site ----------
insert into public.name_meanings (cultivar_id, name, ja, en, src, level, status, filled_by, model, approved_at)
select c.id, s.name, s.ja, s.en, s.src, s.level, 'approved', 'ai', 'claude-opus-5-6', now()
  from (values
    ('Anthurium carlablackiae', 'author', 'パナマのチリキ県に住む園芸家 Carla Black への献名です。好きな Heliconia の仲間を探している途中で、この種を見つけた人です。',
     'It is named in honor of Carla Black, a horticulturist living in Chiriquí Province, Panama, who discovered the species while searching for plants of her favorite group, Heliconiaceae.',
     '[{"q":"named in honor of Mrs. Carla Black, a horticulturist living in Chiriquí Province","t":"Ortiz, Croat, Hormell & Cedeño-Fonseca 2020, Phytotaxa 467(1): 10","u":"https://www.missouribotanicalgarden.org/Portals/0/staff/PDFs/croat/NewAnthuriumSpeciesCentralAmerica-Ortizetal2020.pdf"}]'::jsonb),
    ('Anthurium crystallinum', 'author', 'ラテン語で「水晶の、水晶のような」という意味の言葉です。記載した André は、葉脈を囲む白い帯を「銀、というより水晶の帯」と書いています。',
     'The word is Latin for "of crystal, crystalline". André, who described the species, wrote of the white bands around the veins as a band "of silver, or better, of crystal".',
     '[{"q":"la bande d''argent, ou mieux de cristal, qui entoure la nervure antémarginale","t":"André 1873, L''Illustration Horticole 20: 87","u":"https://archive.org/details/mobot31753002364104"},{"q":"made of crystal, crystalline, crystal","t":"Lewis & Short 1879, Harpers'' Latin Dictionary: crystallinus","u":"https://archive.org/details/harperslatindict00lewi"}]'::jsonb),
    ('Anthurium warocqueanum', 'author', 'ベルギーの名高い園芸愛好家 Warocqué への献名です。名付けた T. Moore が、原記載でそう書いています。',
     'It is dedicated to M. Warocqué, an eminent Belgian amateur of horticulture, as T. Moore, who named it, wrote in the original description.',
     '[{"q":"has been dedicated to M. Warocque, an eminent Belgian amateur","t":"Moore 1878, The Florist and Pomologist 1878: 100–101","u":"https://archive.org/details/CAT30996343003"}]'::jsonb),
    ('Anthurium veitchii', 'author', '名付けた Masters は、コロンビアからこの植物を持ち込んだ採集者 Wallis の求めでこの名前にした、と書いています。Wallis が植物を送っていた先は、イギリスの種苗商 Veitch（Messrs. Veitch）です。',
     'Masters, who named it, wrote that the plant was given this name at the request of Wallis, the collector who introduced it from Colombia. Wallis was sending his plants to the English nursery firm of Messrs. Veitch.',
     '[{"q":"was introduced from Colombia by the same collector, at whose request the plant is named as above","t":"Masters 1876, The Gardeners'' Chronicle, n.s. 6: 772–773","u":"https://archive.org/details/gardenerschronic61876lond"},{"q":"Messrs. Veitch imported it from Columbia, through Mr. Wallis","t":"Moore 1878, The Florist and Pomologist 1878: 100–101","u":"https://archive.org/details/CAT30996343003"}]'::jsonb),
    ('Anthurium clarinervium', 'word', 'ラテン語の clarus（明るい、はっきりした）と nervus（葉脈）を合わせた言葉です。名付けた人は理由を書いていません。',
     'The word joins Latin clarus ("clear, bright, distinct") and nervus ("nerve", a vein of a leaf). The author did not state why he chose the name.',
     '[{"q":"clear, bright, shining, brilliant","t":"Lewis & Short 1879, Harpers'' Latin Dictionary: clarus","u":"https://archive.org/details/harperslatindict00lewi"},{"q":"supra lucida atro-viridis, subtus pallida in vivo, nervis albis clarisque","t":"Matuda 1952, Anales Inst. Biol. Univ. Nac. México 22(2): 375","u":"https://anales.ib.unam.mx/index.php/anales/article/download/887/813"}]'::jsonb),
    ('Anthurium magnificum', 'word', 'ラテン語で「立派な、壮麗な」という意味の言葉です。名付けた Linden は理由を書いていません。',
     'The word is Latin for "noble, magnificent, splendid". Linden, who named the plant, did not say why he chose it.',
     '[{"q":"great in deeds or in sentiment, noble, distinguished, eminent, august","t":"Lewis & Short 1879, Harpers'' Latin Dictionary: magnificus","u":"https://archive.org/details/harperslatindict00lewi"},{"q":"L''apparition de cette plante merveilleuse fera sensation dans le monde horticole","t":"Linden 1865, La Belgique Horticole 15: 98","u":"https://archive.org/details/labelgiquehortic15lige"}]'::jsonb),
    ('Anthurium forgetii', 'literature', 'イギリスの園芸商 Sander & Sons の採集者 Louis Forget への献名です。原記載は、この植物をコロンビアで見つけたのは Forget だと書いています。',
     'It honours Louis Forget, a plant collector for the English nursery Sander & Sons. The original description says that Forget discovered the plant in Colombia.',
     '[{"q":"He was also honoured in Araceae with the Colombian Anthurium forgetii","t":"Cedeño-Fonseca et al. 2023, Aroideana 46(3): 74","u":"https://www.missouribotanicalgarden.org/Portals/0/staff/PDFs/croat/Cedeno-Fonseca-et-al-2023-Rhodospatha-forgetii.pdf"},{"q":"it was discovered in the province of Cundinamarca by their collector, Monsieur Forget","t":"Brown 1906, The Gardeners'' Chronicle, ser. 3, 39: 161","u":"https://archive.org/details/lbg.635.05.gc.v.39"}]'::jsonb),
    ('Anthurium papillilaminum', 'word', 'ラテン語の papilla（表面の小さな突起）と lamina（葉身）を合わせた言葉です。名付けた理由は書かれていません。',
     'The word joins Latin papilla ("a small soft bump on a surface") and lamina ("leaf blade"). The author did not state why he chose the name.',
     '[{"q":"soft protuberances on a surface, from the Latin papilla","t":"Charters, California Plant Names: papillosa","u":"http://www.calflora.net/botanicalnames/pagePA-PH.html"},{"q":"the limb, blade, or expanded part of a leaf","t":"Jackson 1900, A Glossary of Botanic Terms: lamina","u":"https://archive.org/details/cu31924001667611"}]'::jsonb),
    ('Anthurium nutibarense', 'word', '語尾の -ense は「〜の、〜産の」を表すラテン語です。もとになった標本はコロンビア・Antioquia 県の Nutibara の近くで採集されました。名付けた人は理由を書いていません。',
     'The ending -ense is Latin for "of or from" a place. The type specimen was collected near Nutibara in Antioquia Department, Colombia. The author did not state why he chose the name.',
     '[{"q":"a Latin adjectival suffix used to indicate belonging to, country of origin, place of growth","t":"Charters, California Plant Names: -ense/-ensis","u":"http://www.calflora.net/botanicalnames/pageE.html"},{"q":"region of Murrí, Nutibara-La Blanquita, 19.4 km from center of Nutibara","t":"Croat 2008, Novon 18: 145","u":"https://archive.org/details/biostor-137137"}]'::jsonb),
    ('Anthurium debile', 'word', 'ラテン語で「弱い」という意味の言葉です。名付けた理由は確かめられていません。',
     'The word is Latin for "weak". The reason for the name could not be confirmed.',
     '[{"q":"debilitated, feeble, frail, weak","t":"Lewis & Short 1879, Harpers'' Latin Dictionary: debilis","u":"https://archive.org/details/harperslatindict00lewi"}]'::jsonb),
    ('Anthurium splendidum', 'author', 'ラテン語で「輝く」という意味の言葉です。記載した Rodigas は、花の色や形ではなく葉の新しさで、仲間の中でもひときわ輝く植物だと書いています。',
     'The word is Latin for "bright, shining, brilliant". Rodigas, who described the species, wrote that it shines with a particular brilliance among its relatives, not for its flowers or its shape but for the novelty of its foliage.',
     '[{"q":"il brille d''un éclat particulier parmi ses magnifiques congénères … par la nouveauté de son feuillage","t":"Rodigas 1884, L''Illustration Horticole 31: 13","u":"https://archive.org/details/lillustrationhor31lema"},{"q":"bright, shining, glittering, brilliant","t":"Lewis & Short 1879, Harpers'' Latin Dictionary: splendidus","u":"https://archive.org/details/harperslatindict00lewi"}]'::jsonb),
    ('Anthurium luxurians', 'word', 'ラテン語で「豊かに茂る」という意味の言葉です。名付けた理由は確かめられていません。',
     'The word is Latin for "luxuriant". The reason for the name could not be confirmed.',
     '[{"q":"to be rank, luxuriant, abound to excess","t":"Lewis & Short 1879, Harpers'' Latin Dictionary: luxurio","u":"https://archive.org/details/harperslatindict00lewi"}]'::jsonb),
    ('Anthurium wendlingeri', 'word', 'この種のもとになった標本を採集したのは Kurt Wendlinger で、当時ベネズエラのカラカスの植物園の園芸主任でした。種小名はその姓と同じ綴りです。名付けた理由を書いた文は確かめられていません。',
     'The type specimen was collected by Kurt Wendlinger, then chief horticulturist at the botanical garden in Caracas, Venezuela, and the epithet matches his surname. A statement of why the name was chosen has not been confirmed.',
     '[{"q":"collected by another German, Kurt Wendlinger, then chief horticulturist","t":"Croat 2022, Aroideana 45(3): 33","u":"https://www.missouribotanicalgarden.org/Portals/0/staff/PDFs/croat/AnthuriumSectPorphyrochitonium.pdf"},{"q":"Type: Costa Rica. Cartago: Turones (Pavones), Turrialba, 700 m, Wendlinger s.n.","t":"Croat 1986, Monogr. Syst. Bot. Missouri Bot. Gard. 14","u":"https://archive.org/details/mobot31753000627247"}]'::jsonb),
    ('Anthurium sagittatum', 'word', 'ラテン語で「矢の形の」という意味の言葉です。もとの名前 Pothos sagittatus を付けた Sims は、英語の名前を「Arrow-leaved Pothos（矢の形の葉の Pothos）」としています。',
     'The word is Latin for "arrow-shaped". Sims, who gave the original name Pothos sagittatus, called the plant the "Arrow-leaved Pothos" in English.',
     '[{"q":"POTHOS SAGITTATA. ARROW-LEAVED POTHOS.","t":"Sims 1813, Curtis''s Botanical Magazine 38: t. 1584","u":"https://archive.org/details/curtissbotanica06simsgoog"},{"q":"from the Latin for \"arrow\"","t":"Charters, California Plant Names: sagittata","u":"http://www.calflora.net/botanicalnames/pageSA-SH.html"}]'::jsonb),
    ('Anthurium regale', 'word', 'ラテン語で「王の、王にふさわしい」という意味の言葉です。名付けた Linden は理由を書いていません。',
     'The word is Latin for "of a king, royal, regal". Linden, who named the plant, did not say why he chose it.',
     '[{"q":"of or belonging to a king, kingly, royal, regal","t":"Lewis & Short 1879, Harpers'' Latin Dictionary: regalis","u":"https://archive.org/details/harperslatindict00lewi"},{"q":"La découverte de cette brillante Aroïdée est due à notre éminent collecteur M. G. Wallis","t":"Linden 1866, La Belgique Horticole 16: 200","u":"https://archive.org/details/labelgiquehorti161866morr"}]'::jsonb),
    ('Anthurium moronense', 'word', '語尾の -ense は「〜の、〜産の」を表すラテン語です。もとになった標本はエクアドルの Morona-Santiago 県で採集されました。名付けた人は理由を書いていません。',
     'The ending -ense is Latin for "of or from" a place. The type specimen was collected in Morona-Santiago Province, Ecuador. The authors did not state why they chose the name.',
     '[{"q":"a Latin adjectival suffix used to indicate belonging to, country of origin, place of growth","t":"Charters, California Plant Names: -ense/-ensis","u":"http://www.calflora.net/botanicalnames/pageE.html"},{"q":"TYPE: Ecuador. Morona-Santiago: Gualaquiza","t":"Carlsen & Croat 2004, Novon 14: 405–406","u":"https://archive.org/details/biostor-63893"}]'::jsonb),
    ('Anthurium besseae', 'author', 'アメリカ・フロリダ州の Marie Selby Botanical Gardens を長く支えた Libby Besse への献名です。中南米への採集旅行をいくつも後援し、タイプ標本のもとになった生きた株を採集した人です。',
     'It is named in honor of Libby Besse, a long-time benefactor, Board member and volunteer staff member of the Marie Selby Botanical Gardens in Sarasota, Florida, who sponsored many expeditions to Latin America and collected the live plant from which the type specimens were prepared.',
     '[{"q":"named in honor of Libby Besse, long-time benefactor, Board member, and volunteer staff member","t":"Croat & Acebey 2005, Novon 15(1): 84–85","u":"https://archive.org/details/mobot31753003431233"}]'::jsonb),
    ('Anthurium pallidiflorum', 'word', 'ラテン語で「淡い色の花の」という意味の言葉です。記載した Engler も、花序を「淡い色の花をつける」と書いています。',
     'The word is Latin for "pale-flowered". Engler, who described the species, also wrote that its spadix is "pale-flowered".',
     '[{"q":"spadix tenuiter cylindricus pallidiflorus","t":"Engler 1898, Bot. Jahrb. Syst. 25: 395","u":"https://archive.org/details/mobot31753002220926"},{"q":"with pale-colored flowers.","t":"Charters, California Plant Names: pallidiflora","u":"http://www.calflora.net/botanicalnames/pagePA-PH.html"}]'::jsonb),
    ('Anthurium metallicum', 'word', 'ラテン語で「金属の、金属のような」という意味の言葉です。記載した Schott は理由を書いていません。',
     'The word is Latin for "of metal, metallic". Schott, who described the species, did not state why it has this name.',
     '[{"q":"of or belonging to metal, metallic","t":"Lewis & Short 1879, Harpers'' Latin Dictionary: metallicus","u":"https://archive.org/details/harperslatindict00lewi"},{"q":"Lamina fol. ex ovato cordiformis","t":"Schott 1860, Prodromus Systematis Aroidearum: 506","u":"https://archive.org/details/mobot31753002757596"}]'::jsonb),
    ('Anthurium vittariifolium', 'word', 'シダの属 Vittaria の名前に、ラテン語で「葉」を意味する folium を合わせた言葉です。名付けた理由は確かめられていません。',
     'The word joins Vittaria, the name of a fern genus, with the Latin folium ("leaf"). The reason for the name could not be confirmed.',
     '[{"q":"a leaf (cf. frons)","t":"Lewis & Short 1879, Harpers'' Latin Dictionary: folium","u":"https://archive.org/details/harperslatindict00lewi"},{"q":"Vittaria J.E.Sm.","t":"GBIF Backbone Taxonomy: Vittaria (Pteridaceae)","u":"https://www.gbif.org/species/2650240"}]'::jsonb),
    ('Anthurium marmoratum', 'author', 'ラテン語で「大理石模様の」という意味の言葉です。記載した Sodiro は、葉の表が色の違う斑で大理石模様になる、と書いています。',
     'The word is Latin for "marbled". Sodiro, who described the species, wrote that the upper side of the leaf blade is marbled with patches of a different colour.',
     '[{"q":"supra maculis discoloribus marmoratis","t":"Sodiro 1903, Anturios Ecuatorianos: 107–108","u":"https://archive.org/details/mobot31753003029144"},{"q":"having veins of colour, as some marbles","t":"Jackson 1900, A Glossary of Botanic Terms: marmoratus","u":"https://archive.org/details/cu31924001667611"}]'::jsonb),
    ('Anthurium angamarcanum', 'word', 'エクアドルの Angamarca 地方の名前と同じ言葉です。記載した Sodiro は、この種をその地方の種の一つに挙げています。',
     'The name is the same word as Angamarca, a region of Ecuador. Sodiro, who described the species, listed it among the species of that region.',
     '[{"q":"Así mismo la región de Angamarca posee los suyos, como el A. Angamarcanum","t":"Sodiro 1903, Anturios Ecuatorianos: Prólogo","u":"https://archive.org/details/mobot31753003029144"},{"q":"Crece en los bosques occidentales de la cordillera de Angamarca","t":"Sodiro 1903, Anturios Ecuatorianos: 109–110","u":"https://archive.org/details/mobot31753003029144"}]'::jsonb),
    ('Anthurium radicans', 'word', 'ラテン語で「根を下ろす」という意味の言葉です。名付けた理由は確かめられていません。',
     'The word is Latin for "rooting, taking root". The reason for the name could not be confirmed.',
     '[{"q":"with rooting stems, from the Latin radicor, “to take root.”","t":"Charters, California Plant Names: radicans","u":"http://www.calflora.net/botanicalnames/pageR.html"}]'::jsonb),
    ('Anthurium faustomirandae', 'author', 'メキシコで暮らし研究したスペインの植物学者 Faustino Miranda（1905–1964）への献名です。この種を最初に採集し、栽培に持ち込んだ人です。',
     'It is named in honor of the Spanish botanist Faustino Miranda (1905–1964), who lived and worked in Mexico. He was the first to collect the species and to bring it into cultivation.',
     '[{"q":"named in honor of the late Spanish botanist Faustino Miranda (1905-1964)","t":"Pérez-Farrera & Croat 2001, Novon 11(1): 88","u":"https://archive.org/details/mobot31753003431191"}]'::jsonb),
    ('Anthurium hookeri', 'word', 'Kunth は、Hooker が Curtis''s Botanical Magazine に Pothos crassinervia の名で載せた植物を別の種と見て、Anthurium hookeri と名付けました。その記事を書いたのは、イギリスの植物学者 William Jackson Hooker です。',
     'Kunth gave the name Anthurium hookeri to the plant that Hooker had published in Curtis''s Botanical Magazine under the name Pothos crassinervia, treating it as a separate species. The author of that article was the British botanist William Jackson Hooker.',
     '[{"q":"Pothos crassinervia Hook. est Anthurium Hookeri nob.","t":"Kunth 1841, Enumeratio Plantarum 3: 74–75","u":"https://archive.org/details/enumeratioplanta03kunt"},{"q":"THE DESCRIPTIONS By WILLIAM JACKSON HOOKER","t":"Hooker 1830, Curtis''s Botanical Magazine 57: t. 2987","u":"https://archive.org/details/mobot31753002721303"}]'::jsonb),
    ('Anthurium dolichostachyum', 'word', 'ギリシャ語の dolichos（長い）と stachys（穂）を合わせた言葉です。名付けた理由は確かめられていません。',
     'The word joins Greek dolichos ("long") and stachys ("an ear of corn or a spike"). The reason for the name has not been confirmed.',
     '[{"q":"from the Greek dolichos, \"long,\"","t":"Charters, California Plant Names: dolichantha","u":"http://www.calflora.net/botanicalnames/pageD.html"},{"q":"stachys, \"an ear of corn or a spike.\"","t":"Charters, California Plant Names: distachyon","u":"http://www.calflora.net/botanicalnames/pageD.html"}]'::jsonb),
    ('Anthurium yetlense', 'word', '語尾の -ense は「〜の、〜産の」を表すラテン語です。もとになった標本はメキシコ・Oaxaca 州の Yetla の近くで採集されました。名付けた人は理由を書いていません。',
     'The ending -ense is Latin for "of or from" a place. The type specimen was collected near Yetla in Oaxaca, Mexico. The author did not state why he chose the name.',
     '[{"q":"a Latin adjectival suffix used to indicate belonging to, country of origin, place of growth","t":"Charters, California Plant Names: -ense/-ensis","u":"http://www.calflora.net/botanicalnames/pageE.html"},{"q":"México: Oaxaca, cercanía de Yetla, Thomas MacDougall núm. 410","t":"Matuda 1961, Anales Inst. Biol. Univ. Nac. México 32: 151–153","u":"https://anales.ib.unam.mx/index.php/anales/article/download/1177/1319"}]'::jsonb)
  ) as s(name, level, ja, en, src)
  join public.cultivars c on c.cultivar_name = s.name and c.type = 'species'
on conflict (cultivar_id) do nothing;

do $$
begin
  if public.name_meaning_src_ok('[]') or public.name_meaning_src_ok('[{"q":"abcd","t":"Croat","u":"ftp://x"}]')
    or public.name_meaning_src_ok('{"q":"abcd"}') or public.name_meaning_src_ok(null)
    or not public.name_meaning_src_ok('[{"q":"abcd","t":"Croat 1986","u":"https://x.org/a"}]') then
    raise exception 'name_meaning_src_ok does not work as meant';
  end if;
end $$;

notify pgrst, 'reload schema';
commit;
