/* Entry title and description (BOARD 第6回 T53): one formula for the static stubs (CI) and the SPA,
   so search results show the same text whichever one the crawler reads.
   Title: 「{学名}（{先頭のカタカナ別名}）の由来 — {記載者 or 作出者} {年} · Aroid Origins」
   Description: the record's prose cut at 120 characters, then 「別名: …」.
   Input is a row-like object { cultivar_name, type, origins, aliases }. Pure; no DOM. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.EntryMeta = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  var NULLISH = { '': 1, 'null': 1, 'undefined': 1, '不明': 1, '未確認': 1, '未詳': 1, 'unknown': 1, 'n/a': 1, 'none': 1, '-': 1, '—': 1 };
  var TYPE_JP = { species: '原種', hybrid: 'Hybrid', clone: 'Clone', seedling: '実生' };
  var KATAKANA = /[ァ-ヺー]/;
  var DESC_LEN = 120;

  function clean(v) {
    if (v == null) return '';
    v = String(v).replace(/<[^>]*>/g, '').replace(/\s+/g, ' ').trim();
    return NULLISH[v.toLowerCase()] ? '' : v;
  }
  function yearOf(v) { var m = String(v == null ? '' : v).match(/\b(1[6-9]\d{2}|20\d{2})\b/); return m ? m[1] : ''; }
  function records(rec) {
    var os = ((rec && rec.origins) || []).filter(function (o) { return o && typeof o === 'object' && !o._type; });
    return os.sort(function (a, b) { return (parseInt(b.trust, 10) || 0) - (parseInt(a.trust, 10) || 0); });
  }
  // The name shown to readers. A species whose record says it is not yet described (species_status undescribed /
  // provisional_name) but whose stored name has no sp. reads as  Genus sp. "epithet"  (BOARD 10-07 T69).
  // The stored name, and so the URL, stay as they are.
  function displayName(rec) {
    var name = String((rec && rec.cultivar_name) || '').replace(' [Seedling]', '');
    var type = (rec && rec.type) || '';
    var q = String((rec && rec.species_qualifier) || '').toLowerCase();
    if (type && type !== 'species') return name;
    if (q) return name;
    var st = clean(((records(rec)[0] || {}).structured || {}).species_status);
    if (st !== 'undescribed' && st !== 'provisional_name') return name;
    var m = name.match(/^([A-Z][a-z]+) ([a-z][a-z-]+)$/);
    return m ? m[1] + ' sp. "' + m[2] + '"' : name;
  }
  function kana(rec) { return ((rec && rec.aliases) || []).filter(function (a) { return KATAKANA.test(a); })[0] || ''; }
  // a Clone with a namer and no breeder: discoverer_or_breeder is that namer (12-22, docs/ai-fill-rules.md 5-2; as archive.js describe)
  function breederOf(rec) {
    var o = records(rec)[0] || {}, s = o.structured || {}, type = (rec && rec.type) || s.origin_type;
    return clean(s.breeder) || (type === 'clone' && clean(s.namer) ? '' : clean(o.discoverer_or_breeder));
  }
  function whoAndYear(rec) {
    var o = records(rec)[0] || {}, s = o.structured || {};
    var type = (rec && rec.type) || s.origin_type || 'species';
    // a person who only named the plant is 「命名」, not its maker (board 11 T145)
    var namer = clean(s.namer);
    var who = type === 'species' ? clean(s.author_name) : (breederOf(rec) || (namer ? '命名 ' + namer : ''));
    var year = yearOf(s.publication_year) || yearOf(o.discovery_year) || yearOf(s.naming_year);
    return [who, year].filter(Boolean).join(' ');
  }

  // In the form Japanese searches take: 「アンスリウム・クリスタリナム（Anthurium crystallinum）の学名と由来」 for a species,
  // 「…の由来・作出者」 for a hybrid or clone (BOARD 10-07b T83). Without a katakana alias, the name alone leads.
  var GENUS_KANA = { Anthurium: 'アンスリウム', Monstera: 'モンステラ', Philodendron: 'フィロデンドロン' };
  function title(rec) {
    var k = kana(rec), tail = whoAndYear(rec), name = displayName(rec);
    var o = records(rec)[0] || {}, s = o.structured || {};
    var type = (rec && rec.type) || s.origin_type || 'species';
    // 「作出者」 only when the record names one (a wild-origin clone, or a named-only plant, is 「の由来」)
    var what = type === 'species' ? 'の学名と由来' : (type === 'seedling' || !breederOf(rec)) ? 'の由来' : 'の由来・作出者';
    var gk = GENUS_KANA[name.split(' ')[0]];
    var head = k ? (gk ? gk + '・' : '') + k + '（' + name + '）' : name;
    return head + what + (tail ? ' — ' + tail : '') + ' · Aroid Origins';
  }
  /* Cut at the last sentence end (。．.!?！？) inside the limit, else at the last 、，, space or closing bracket,
     so a description never stops in the middle of a word (site check 2026-11-25: 「…パ…」). Only when no break
     falls in the second half of the limit is the text cut hard. */
  function cutText(text, max) {
    var head = text.slice(0, max - 1), floor = Math.floor(max / 2), i, ch;
    for (i = head.length - 1; i >= floor; i--) { if ('。．!?！？'.indexOf(head.charAt(i)) !== -1 || (head.charAt(i) === '.' && /\s/.test(text.charAt(i + 1) || ' '))) return head.slice(0, i + 1); }
    for (i = head.length - 1; i >= floor; i--) { ch = head.charAt(i); if ('、，,）)」』'.indexOf(ch) !== -1) return head.slice(0, i + 1) + '…'; if (/\s/.test(ch)) return head.slice(0, i) + '…'; }
    return head + '…';
  }
  function description(rec) {
    var name = displayName(rec);
    var o = records(rec)[0] || {}, s = o.structured || {};
    // an English record with an approved Japanese translation is described in Japanese (11-27)
    var trJa = o.tr && o.tr.ja && o.tr.ja.from === o.body && !o.tr.ja.keep ? clean(o.tr.ja.text) : '';
    var text = trJa || clean(o.body) || clean(s.notes);
    if (text.length > DESC_LEN) text = cutText(text, DESC_LEN);
    if (!text) {
      var type = rec && rec.type && rec.type !== 'species' ? kind(rec) : (TYPE_JP[(rec && rec.type) || s.origin_type] || '');
      text = name + (type ? '（' + type + '）' : '') + 'の由来。誰が、いつ、どこで名付けたかを出典つきで記録しています。';
    }
    var aliases = ((rec && rec.aliases) || []).map(clean).filter(function (a, i, arr) { return a && a !== name && arr.indexOf(a) === i; }).slice(0, 3);
    return text + (aliases.length ? ' 別名: ' + aliases.join('、') : '');
  }

  /* The kind in two parts (owner, 11-25): what the plant comes from — 原種 / Hybrid / 不明 — and whether the
     name covers one plant only (Clone). Stored as the row's type (species / hybrid / clone / seedling) plus a tag
     parentage:species|hybrid|unknown on Hybrid and Clone rows. Without the tag: an individual is 原種, a Hybrid
     row is Hybrid, a Clone row is 不明 (never guessed as Hybrid). */
  var PARENTAGE_JP = { species: '原種', hybrid: 'Hybrid', unknown: '不明' };
  var PARENTAGE_EN = { species: 'Species', hybrid: 'Hybrid', unknown: 'Unknown origin' };
  function parentage(rec) {
    var type = String((rec && rec.type) || 'species');
    if (type === 'species') return 'species';
    if (type === 'seedling') return '';
    var tags = (rec && rec.tags) || [];
    for (var i = 0; i < tags.length; i++) {
      var m = /^parentage:(species|hybrid|unknown)$/.exec(tags[i]);
      if (m) return m[1];
    }
    if (tags.indexOf('individual') !== -1) return 'species';
    return type === 'hybrid' ? 'hybrid' : 'unknown';
  }
  function isClone(rec) { return String((rec && rec.type) || '') === 'clone'; }
  // 「Hybrid・Clone」「原種・Clone」「不明」… ; a species row is just 原種 (the caller adds 未記載・異名)
  function kind(rec, en) {
    var type = String((rec && rec.type) || 'species');
    if (type === 'seedling') return en ? 'Seedling' : '実生';
    var p = parentage(rec), word = (en ? PARENTAGE_EN : PARENTAGE_JP)[p] || '';
    return isClone(rec) ? word + (en ? ' · Clone' : '・Clone') : word;
  }

  // The address of an entry (site check 2026-11-26, item 8): the part after the genus is the stored name in plain
  // lower-case words joined by hyphens, so it carries no quotes, spaces or dots:  'Ace of Spades' -> ace-of-spades,
  // sp. "Peru" -> sp-peru. A plain species name (wendlingeri) is already in that form and keeps its address.
  // A name with letters outside plain Latin (kana, kanji) keeps the old form, the name itself, so no two
  // entries can end up at one address by losing those letters.
  function slug(rest) {
    var s = String(rest == null ? '' : rest).trim();
    // the hybrid sign reads as the letter x (carlablackiae 'HR1' × carlablackiae 'HR2' -> carlablackiae-hr1-x-...)
    s = s.replace(/\s*\u00d7\s*/g, ' x ');
    if (s.normalize) s = s.normalize('NFKD').replace(/[\u0300-\u036f]/g, '');
    if (!s || /[^\x20-\x7e]/.test(s)) return null;
    var out = s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
    return out || null;
  }
  // the URL segment for the part of a name after the genus (already percent-safe)
  function segment(rest) { return slug(rest) || encodeURIComponent(String(rest == null ? '' : rest)); }
  // 'Anthurium papillilaminum' -> 'anthurium/papillilaminum' (no leading or trailing slash)
  function path(fullName) {
    var n = String(fullName || '').replace(' [Seedling]', '').trim();
    var g = n.split(' ')[0];
    return g.toLowerCase() + '/' + segment(n.slice(g.length + 1));
  }
  // the address form a name had before 11-26 (genus/encoded name); old links and search results still use it
  function legacyPath(fullName) {
    var n = String(fullName || '').replace(' [Seedling]', '').trim();
    var g = n.split(' ')[0];
    return g.toLowerCase() + '/' + encodeURIComponent(n.slice(g.length + 1));
  }

  /* 12-19 (daily proposal 2): the English page of an entry (/en/…) has a title and description of its own, in the
     form English searches take: 「Anthurium crystallinum — name and origin, Linden & André 1873 · Aroid Origins」.
     englishText(rec) is the top record's words in English, or '' while it has none (no English page is made then). */
  var JA = /[぀-ヿ㐀-鿿ｦ-ﾟ]/;
  var EN_DESC_LEN = 155;
  function recordTextApi() {
    if (typeof module === 'object' && module.exports) { try { return require('./record-text'); } catch (e) { return null; } }
    return (typeof self !== 'undefined' && self.RecordText) || null;
  }
  function englishText(rec) {
    var o = records(rec)[0], RT = recordTextApi();
    if (!o || !RT) return '';
    var r = RT.recordText(o, 'en');
    var text = r && r.state === 'ok' ? clean(r.text) : '';
    return text && !JA.test(text) ? text : '';
  }
  function whoAndYearEn(rec) {
    var o = records(rec)[0] || {}, s = o.structured || {};
    var type = (rec && rec.type) || s.origin_type || 'species';
    var namer = clean(s.namer);
    var who = type === 'species' ? clean(s.author_name) : (breederOf(rec) || (namer ? 'named by ' + namer : ''));
    if (JA.test(who)) who = '';
    var year = yearOf(s.publication_year) || yearOf(o.discovery_year) || yearOf(s.naming_year);
    return [who, year].filter(Boolean).join(' ');
  }
  function titleEn(rec) {
    var tail = whoAndYearEn(rec), name = displayName(rec);
    var o = records(rec)[0] || {}, s = o.structured || {};
    var type = (rec && rec.type) || s.origin_type || 'species';
    var what = type === 'species' ? 'name and origin' : (type === 'seedling' || !breederOf(rec)) ? 'origin' : 'origin and breeder';
    return name + ' — ' + what + (tail ? ', ' + tail : '') + ' · Aroid Origins';
  }
  function descriptionEn(rec) {
    var name = displayName(rec);
    var text = englishText(rec);
    if (text.length > EN_DESC_LEN) text = cutText(text, EN_DESC_LEN);
    if (!text) {
      var k = kind(rec, true);
      text = 'The origin of ' + name + (k ? ' (' + k + ')' : '') + ': who named it, when and where, recorded with sources.';
    }
    var aliases = ((rec && rec.aliases) || []).map(clean).filter(function (a, i, arr) { return a && a !== name && !JA.test(a) && arr.indexOf(a) === i; }).slice(0, 3);
    return text + (aliases.length ? ' Also known as: ' + aliases.join(', ') : '');
  }

  /* The words that describe a photo of the entry (12-25), for people who hear the page and for image search: the name,
     its Japanese name, and the photographer's own words where they wrote some. Nothing is said about what the picture
     shows beyond that. index 0 is the page's first photo. Used by the static pages, the JSON-LD and the app's gallery. */
  function photoAlt(rec, index, caption, en) {
    var name = displayName(rec), k = kana(rec), gk = GENUS_KANA[name.split(' ')[0]], n = (parseInt(index, 10) || 0) + 1;
    var cap = clean(caption).replace(/^撮影 \d{4}\.\d{2}\.\d{2}(\s*·\s*)?/, '').trim();
    if (en) return name + (n > 1 ? ', photo ' + n : '') + (cap && !JA.test(cap) ? ': ' + cap : '');
    return name + (k ? '（' + (gk ? gk + '・' : '') + k + '）' : '') + 'の写真' + (n > 1 ? ' ' + n : '') + (cap ? '。' + cap : '');
  }

  /* 原種の短い説明 (12-25, owner 「B で」): what 「Anthurium 〇〇」 is, in two or three sentences, at the head of the name
     details. Put together from the record's own fields only — range, author, year, and the growth habit when a source
     says it — so nobody writes it and it says nothing the label under it does not; a field with nothing in it leaves its
     sentence out. Only for a described species: not for sp. / aff. / cf., a synonym, a single plant, a Hybrid or a Clone,
     or a name in dispute. The same words on the static pages and in the app.
     opts: { en, place(region) -> the region's name to show, habit: { words: ['着生'], specimen: bool } or null } */
  function join(list, en) {
    if (list.length < 2) return list.join('');
    if (en) return list.slice(0, -1).join(', ') + ' and ' + list[list.length - 1];
    return list.length === 2 ? list.join('と') : list.join('、');
  }
  // 'Brazil Northeast' (the way WCVP writes a region) reads as 'northeastern Brazil' in a sentence
  function regionEn(r) {
    var m = String(r).match(/^(\w+) (North|South|East|West|Northeast|Northwest|Southeast|Southwest)$/);
    return m ? m[2].toLowerCase() + 'ern ' + m[1] : r;
  }
  var LEAD_PLACES = 4;
  function lead(rec, opts) {
    opts = opts || {};
    var en = !!opts.en, o = records(rec)[0] || {}, s = o.structured || {}, tags = (rec && rec.tags) || [];
    var type = (rec && rec.type) || s.origin_type || 'species', st = clean(s.species_status), ns = clean(s.name_status);
    if (type !== 'species' || clean(rec && rec.species_qualifier) || (st && st !== 'described') || ns === 'disputed') return '';
    if (tags.some(function (t) { return t === 'individual' || t === 'synonym' || /^synonym_of:/.test(t); })) return '';
    var name = displayName(rec), genus = name.split(' ')[0], gk = GENUS_KANA[genus], k = kana(rec);
    // a region whose only record is a cultivated plant (range_notes) is not said to be where the species grows
    var noted = (Array.isArray(s.range_notes) ? s.range_notes : []).filter(function (n) { return n && n.basis === 'cultivated'; }).map(function (n) { return clean(n.region); });
    var regions = clean(s.known_habitats || o.native_region).split(/\s*,\s*/).filter(function (r) { return r && noted.indexOf(r) === -1; });
    var places = regions.map(function (r) { return en ? regionEn(r) : (opts.place ? opts.place(r) : r); });
    if (places.some(function (p) { return !p || (en && JA.test(p)); })) places = [];
    var author = clean(s.author_name), year = yearOf(s.publication_year);
    if (en && JA.test(author)) author = '';
    if (!places.length && !author) return '';
    // '(Sims) G.Don': the name as it is now was published by the one outside the brackets
    var moved = author.match(/^\([^)]*\)\s*(.+)$/), who = moved ? moved[1] : author, out = [];
    var many = places.length > LEAD_PLACES, h = opts.habit && opts.habit.words && opts.habit.words.length ? opts.habit : null;
    if (en) {
      out.push(name + ' is a species of ' + genus + (places.length ? ' from ' + (many ? places.slice(0, 3).join(', ') + ' and ' + (places.length - 3) + ' other countries and regions' : join(places, true)) : '') + '.');
      if (who) out.push((moved ? 'Its current name was published by ' : 'It was described by ') + who + (year ? ' in ' + year : '') + '.');
      if (h) { var w = join(h.words.map(function (x) { return x.toLowerCase(); }), true); out.push(h.specimen ? 'Herbarium labels record it as ' + w + '.' : 'It is ' + w + '.'); }
      return out.join(' ');
    }
    out.push(name + (k ? '（' + (gk ? gk + '・' : '') + k + '）' : ' ') + 'は、' + (places.length ? (many ? places.slice(0, 3).join('、') + 'など ' + places.length + ' の国と地域' : join(places)) + 'に分布する' : '') + (gk || genus + ' ') + 'の原種です。');
    if (who) out.push((moved ? '今の学名は、' : '') + (year ? year + ' 年に ' : '') + who + (moved ? ' が発表しました。' : ' が記載しました。'));
    if (h) out.push((h.specimen ? '標本の記録では、' : '') + '生え方は' + join(h.words) + 'です。');
    return out.join('');
  }

  /* the one line under the name (plants.js 12-19): from the sourced label fields only, never the AI draft; '' when
     nothing is known. The static page draws the same line, so the page does not move when the app takes over (12-25) */
  function oneLine(d, en) {
    var L = function (jp, e) { return en ? e : jp; };
    if (!d || d.type === 'seedling') return '';
    var s = function (v) { return String(v || '').trim(); };
    var yr = function (v) { var m = /^(\d{4})/.exec(s(v)); return m ? m[1] : ''; };
    var t = '';
    if (d.type === 'species' && !d.isIndividual) {
      var au = s(d.author), y = yr(d.pubYear);
      if (au && y) t = L(au + ' が ' + y + ' 年に新種として発表した原種', 'A species described by ' + au + ' in ' + y);
      else if (au) t = L(au + ' が新種として発表した原種', 'A species described by ' + au);
      else if (y) t = L(y + ' 年に新種として発表された原種', 'A species described in ' + y);
    } else if (d.isIndividual) {
      if (s(d.namer)) t = L(s(d.namer) + ' が名付けた個体（Clone）', 'A plant named by ' + s(d.namer) + ' (clone)');
    } else {
      var unsure = (d.tags || []).indexOf('parentage_unconfirmed') !== -1;
      var br = d.breederSaid ? '' : s(d.breeder), ny = yr(d.namingYear || d.year);
      var by = [br ? L('作出: ' + br, 'by ' + br) : '', ny ? L(ny + ' 年', ny) : ''].filter(Boolean).join(L('、', ', '));
      if (!unsure && s(d.parentA) && s(d.parentB)) t = L(s(d.parentA) + ' × ' + s(d.parentB) + ' の交配', 'A cross of ' + s(d.parentA) + ' × ' + s(d.parentB)) + (by ? L('（' + by + '）', ' (' + by + ')') : '');
      else if (d.type === 'clone' && !br && s(d.namer)) t = L(s(d.namer) + ' が名付けた個体（Clone）', 'A plant named by ' + s(d.namer) + ' (clone)');
      else if (br) t = L(br + ' が作出した交配種', 'A hybrid made by ' + br) + (ny ? L('（' + ny + ' 年）', ' (' + ny + ')') : '');
    }
    return t;
  }

  /* the other names under the name: at most three Latin-script ones (katakana stays for search and JSON-LD). One with
     sp./aff./cf. on a Hybrid, Clone or individual contradicts the kind: kept for search, not shown. The app and the
     static page both ask here (12-25) */
  function shownAliases(name, aliases, type) {
    name = String(name || '').toLowerCase();
    return (aliases || []).filter(function (a, i, arr) {
      return /[A-Za-z]/.test(a) && !/[゠-ヿ]/.test(a) && arr.indexOf(a) === i && !(type !== 'species' && /\b(sp|aff|cf)\./.test(a)) && name.indexOf("'" + a.toLowerCase() + "'") === -1;
    }).slice(0, 3);
  }

  // 古い名前（異名） in a 原種's label (12-27), the same words in the app and in the static pages. list = [[name, author, year], …]
  // from data/old-names.json; three are in sight, the rest behind 「残りの N 件」. Every name is from Kew's WCVP, said under 出典
  function oldNamesHtml(name, list, made, en, base) {
    if (!list || !list.length) return '';
    var esc = function (s) { return String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;'); };
    var li = function (x) {
      // var. / f. are not part of the Latin words
      var n = ('Anthurium ' + x[0]).split(/ (var\.|subsp\.|f\.) /);
      var by = [x[1] === 'Anon.' ? (en ? 'author not recorded' : '記載者の記録なし') : x[1], x[2] ? (en ? String(x[2]) : x[2] + ' 年') : ''].filter(Boolean).join(en ? ', ' : '、');
      return '<li>' + n.map(function (w, i) { return i % 2 ? w : '<i lang="la">' + esc(w) + '</i>'; }).join(' ') + (by ? ' <small>' + esc(by) + '</small>' : '') + '</li>';
    };
    var m = /^(\d{4})-(\d\d)-(\d\d)$/.exec(made || ''), rest = list.slice(3);
    var day = !m ? '' : en ? +m[3] + ' ' + ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'][m[2] - 1] + ' ' + m[1] : m[1] + ' 年 ' + +m[2] + ' 月 ' + +m[3] + ' 日';
    var q = String(name).replace(/^Anthurium /, '');
    return '<div class="specimen__cell specimen__cell--wide specimen__cell--olds"><span class="specimen__k">' + (en ? 'Old names (synonyms)' : '古い名前（異名）') + '</span><span class="specimen__v">'
      + '<ul class="olds">' + list.slice(0, 3).map(li).join('') + '</ul>'
      + (rest.length ? '<details class="trait-src"><summary>' + (en ? 'Show the other ' + rest.length : '残りの ' + rest.length + ' 件も見る') + '</summary><ul class="olds">' + rest.map(li).join('') + '</ul></details>' : '')
      + '<details class="trait-src"><summary>' + (en ? 'Sources' : '出典') + '</summary><span class="trait-src__cite">'
      + (en ? 'WCVP, Kew’s World Checklist of Vascular Plants' + (day ? ', release of ' + day : '') + '. Names no longer used for this plant; older books and labels may carry them.'
        : 'Kew の WCVP（世界の植物名の一覧）' + (day ? 'の ' + day + '版' : '') + '。今は使われない、同じ植物の別の名前です。昔の本や古い札には、こちらで書かれていることがあります。') + '</span>'
      + '<a class="olds__link" href="' + esc((base || '/') + 'species-names/?q=' + encodeURIComponent(q)) + '" data-nav="species-names" data-name-q="' + esc(q) + '">' + (en ? 'See it in “Look up a scientific name”' : '「学名をしらべる」で見る') + '</a></details></span></div>';
  }

  return { oldNamesHtml: oldNamesHtml, shownAliases: shownAliases, oneLine: oneLine, title: title, description: description, photoAlt: photoAlt, lead: lead, kana: kana, name: displayName, parentage: parentage, isClone: isClone, kind: kind,
    slug: slug, segment: segment, path: path, legacyPath: legacyPath,
    titleEn: titleEn, descriptionEn: descriptionEn, englishText: englishText };
});
