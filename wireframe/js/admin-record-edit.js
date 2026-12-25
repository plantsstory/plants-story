/* Admin: edit an entry the way the public page shows it (2026-11-28).
   Owner: 「adminの種の各編集を直観的な編集ができるように」「実際のページの表記で編集が出来るくらい直感的だと良い」
   The old forms put the fields visitors rarely see first and hid the words and links visitors do see in a folded
   「レガシーフィールド」 (links as raw JSON), so a record written as prose looked empty. Here the entry page draws the
   name, the kind and every record the way the public page does, and a tap on any piece of text turns that piece
   into a box right where it is. Nothing is written until 保存する; one save sends the whole entry, after checking
   that nobody changed it meanwhile.
   Uses admin.html globals: sb, toast, escapeHtml, allCultivars, loadAllCultivars, compressImage, SUPABASE_URL,
   showSection, deleteOrigin, reresearchCultivar; window.EntryMeta, window.RecordText. */
(function () {
  'use strict';
  function esc(s) { return escapeHtml(String(s == null ? '' : s)); }
  function clone(x) { return JSON.parse(JSON.stringify(x == null ? null : x)); }
  function same(a, b) { return JSON.stringify(a == null ? null : a) === JSON.stringify(b == null ? null : b); }
  function clean(v) { return v == null ? '' : String(v).trim(); }

  // the same words as the public page and the AI research (research-origin TIER_CONFIG)
  var TIERS = [
    ['S', 'IPNI / POWO（キュー王立植物園）', 90, 100],
    ['A', '学術論文・分類学の雑誌', 75, 90],
    ['B', '園芸書・学会の資料', 55, 75],
    ['C', 'コミュニティ・コレクターの情報', 35, 55],
    ['D', '不明・未確認', 20, 35]
  ];
  var KINDS = [['species', '原種'], ['hybrid', 'Hybrid'], ['unknown', '不明'], ['seedling', '実生']];
  // the record fields by kind, labelled as the public page labels them (pages.js renderStructuredOrigin)
  var FIELDS = {
    species: [['author_name', '発表者'], ['publication_year', '発表年', 'num'], ['collector', '採集者'], ['collection_year', '採集年', 'num'], ['type_locality', '採集地'], ['known_habitats', '生息地', 'long']],
    clone: [['namer', '名付けた人'], ['naming_year', '名付けた年', 'num'], ['formula', '交配式', 'formula']],
    hybrid: [['breeder', '作出者'], ['naming_year', '名付けた年', 'num'], ['formula', '交配式', 'formula']],
    seedling: [['breeder', '作出者'], ['sowing_date', '播種日'], ['formula', '交配式', 'formula']]
  };
  // a numbered or named plant of a species (tag individual): what the registration form asks, labelled as the
  // public page labels it (archive.js: 株の由来・入手先・採集地) (12-01, Yuta: 管理画面で直せるように)
  FIELDS.individual = [['namer', '名付けた人'], ['naming_year', '名付けた年', 'num'], ['acquisition', '株の由来', 'acq'], ['acquired_from', '入手先'], ['origin_region', '採集地・産地（国・県まで）']];
  var ACQ = [['wild', '野生採集の株'], ['seed', '栽培下の実生'], ['unsure', 'わからない']];
  var COMMON = [['notes', '補足', 'long'], ['citation_links', '引用', 'links']];
  var OLD = [['discoverer_or_breeder', '発見者・作出者（古い欄）'], ['discovery_year', '発見年（古い欄）', 'num'], ['native_region', '自生地域（古い欄）']];

  var st = null; // { id, snap: {row}, d: {b, origins, files}, editing: path, before: value }

  function cur() { return (window.allCultivars || []).find(function (x) { return st && x.id === st.id; }); }
  function parentageOf(c) {
    if (c.type === 'seedling') return 'seedling';
    return window.EntryMeta ? window.EntryMeta.parentage(c) : (c.type === 'hybrid' ? 'hybrid' : c.type === 'species' ? 'species' : 'unknown');
  }
  function basicsOf(c) {
    return { name: c.cultivar_name || '', genus: c.genus || '', par: parentageOf(c), clone: c.type === 'clone', aliases: (c.aliases || []).slice(), locality: c.locality || '', from: c.selected_from_id || null };
  }
  function isInd() { return !!(st && st.snap && (st.snap.tags || []).indexOf('individual') !== -1); }
  function entryById(id) { return id ? (window.allCultivars || []).find(function (x) { return x.id === Number(id); }) : null; }
  // what the link may point to: for a numbered plant the species of its genus; for any other Clone the entries of its genus
  function fromCandidates() {
    var b = st.d.b;
    return (window.allCultivars || []).filter(function (x) {
      if (x.id === st.id || x.genus !== b.genus) return false;
      return isInd() ? x.type === 'species' && (x.tags || []).indexOf('individual') === -1 : true;
    }).map(function (x) { return x.cultivar_name; }).sort();
  }

  // ---------- the site's own sentence for a numbered plant (forms.js submitIndividual) ----------
  // 「'HR1' は、はれ が 2024 年に Anthurium papillilaminum の 1 株につけた番号・名前。」 — when the namer, the year,
  // the number or the species changes here, the sentence follows, as long as the record still starts with it
  function facts() {
    var r = firstRec(), s = (r && r.structured) || {}, b = st.d.b, spE = entryById(b.from);
    var m = String(b.name || '').match(/^(.*?) '([^']+)'/);
    return { code: (m && m[2]) || clean(s.individual_code), sp: spE ? spE.cultivar_name : (m ? m[1] : ''), namer: clean(s.namer), year: s.naming_year || '' };
  }
  function firstRec() { var r = null; st.d.origins.forEach(function (o) { if (!r && o && !o._type) r = o; }); return r; }
  function sentence(f, en) {
    if (!f.code || !f.sp) return '';
    if (en) return f.namer ? "'" + f.code + "' is the number or name " + f.namer + ' gave to one plant of ' + f.sp + (f.year ? ' in ' + f.year : '') + '.'
      : "'" + f.code + "' is the number or name given to one plant of " + f.sp + (f.year ? ' in ' + f.year : '') + '; who gave it is not known.';
    return f.namer ? "'" + f.code + "' は、" + f.namer + ' が' + (f.year ? ' ' + f.year + ' 年に' : '') + ' ' + f.sp + ' の 1 株につけた番号・名前。'
      : "'" + f.code + "' は、" + (f.year ? f.year + ' 年に ' : '') + f.sp + ' の 1 株につけられた番号・名前（つけた人はわかっていない）。';
  }
  function resync(f0) {
    if (!isInd() || !f0) return;
    var r = firstRec(), f1 = facts();
    if (!r) return;
    var j0 = sentence(f0), j1 = sentence(f1), e0 = sentence(f0, true), e1 = sentence(f1, true);
    if (j0 && j1 && j0 !== j1 && String(r.body || '').indexOf(j0) === 0) r.body = j1 + String(r.body).slice(j0.length);
    if (e0 && e1 && e0 !== e1 && clean(r.body_en) === e0) r.body_en = e1;
    if (r.structured && r.structured.individual_code && f1.code) r.structured.individual_code = f1.code;
  }
  function start(c) {
    st = { id: c.id, snap: clone(c), d: { b: basicsOf(c), origins: clone(c.origins || []), files: {} }, editing: null, before: null };
  }
  function isDirty() { return !!(st && changes().length); }
  window.recordEditDirty = isDirty;

  // ---------- reading and writing a piece by its path ----------
  // b.name b.genus b.kind b.aliases b.locality | o.N.body o.N.body_en o.N.tt o.N.src o.N.s.KEY o.N.x.KEY | f.parentA ...
  function originOf(i) { return st.d.origins[i]; }
  function formulaRec() { var r = null; st.d.origins.forEach(function (o) { if (o && o._type === 'formula') r = o; }); return r; }
  function get(path) {
    var p = path.split('.');
    if (p[0] === 'b') return p[1] === 'kind' ? { par: st.d.b.par, clone: st.d.b.clone } : st.d.b[p[1]];
    if (p[0] === 'f') { var fr = formulaRec(); return fr && fr.formula ? fr.formula[p[1]] : ''; }
    var o = originOf(+p[1]); if (!o) return '';
    if (p[2] === 'tt') return { tier: o.source_tier || '', trust: parseInt(o.trust, 10) || 0 };
    if (p[2] === 'src') return (o.sources || []).map(function (s) { return { text: s.text || s.label || '', url: s.url || '' }; });
    if (p[2] === 's') { var s = o.structured || {}; return s[p[3]]; }
    if (p[2] === 'x') return o[p[3]];
    return o[p[2]];
  }
  function set(path, v) {
    var p = path.split('.');
    if (p[0] === 'b') {
      if (p[1] === 'kind') { st.d.b.par = v.par; st.d.b.clone = v.par === 'seedling' ? false : v.par === 'unknown' ? true : v.clone; return; }  // 不明 is always a Clone (owner, 12-02)
      if (p[1] === 'from' && isInd()) {
        var oldE = entryById(st.d.b.from), newE = entryById(v), nm = String(st.d.b.name || '');
        if (oldE && newE && nm.indexOf(oldE.cultivar_name + ' ') === 0) st.d.b.name = newE.cultivar_name + nm.slice(oldE.cultivar_name.length);
      }
      st.d.b[p[1]] = v; return;
    }
    if (p[0] === 'f') {
      var fr = formulaRec();
      if (!fr) { fr = { _type: 'formula', formula: {} }; st.d.origins.push(fr); }
      fr.formula = fr.formula || {};
      if (clean(v)) fr.formula[p[1]] = clean(v); else delete fr.formula[p[1]];
      return;
    }
    var o = originOf(+p[1]); if (!o) return;
    if (p[2] === 'tt') {
      o.source_tier = v.tier || o.source_tier; o.trust = v.trust;
      o.trustClass = v.trust >= 70 ? 'trust--high' : (v.trust >= 40 ? 'trust--mid' : 'trust--low');
      return;
    }
    if (p[2] === 'src') {
      var old = o.sources || [];
      o.sources = v.filter(function (s) { return clean(s.text) || clean(s.url); }).map(function (s, k) {
        var keep = old[k] && typeof old[k] === 'object' ? clone(old[k]) : {};
        delete keep.label; keep.text = clean(s.text) || clean(s.url); keep.url = clean(s.url);
        return keep;
      });
      return;
    }
    if (p[2] === 's') {
      o.structured = o.structured || {};
      var c = cur();
      if (!o.structured.origin_type) o.structured.origin_type = (c && c.type) || 'species';
      if (v === '' || v == null || (Array.isArray(v) && !v.length)) delete o.structured[p[3]]; else o.structured[p[3]] = v;
      return;
    }
    if (p[2] === 'x') { if (v === '' || v == null) o[p[3]] = p[3] === 'discovery_year' ? null : ''; else o[p[3]] = v; return; }
    o[p[2]] = v;
  }

  // ---------- what changed (for the bar and the save) ----------
  function recLabel(i) { var n = 0; st.d.origins.forEach(function (o, k) { if (k <= i && o && !o._type) n++; }); return '記録' + n; }
  function changes() {
    var out = [], b = st.d.b, s0 = basicsOf(st.snap);
    if (b.name !== s0.name) out.push('名前');
    if (b.genus !== s0.genus) out.push('属');
    if (b.par !== s0.par || b.clone !== s0.clone) out.push('区分');
    if (!same(b.aliases, s0.aliases)) out.push('別名');
    if (b.locality !== s0.locality) out.push('産地');
    if ((b.from || null) !== (s0.from || null)) out.push(isInd() ? 'つながる原種' : '選抜元');
    var o0 = st.snap.origins || [];
    st.d.origins.forEach(function (o, i) {
      var a = o0[i];
      if (!o) return;
      if (o._type === 'formula') {
        if (!same(o.formula, a && a.formula) || Object.keys(st.d.files).length) out.push('交配式');
        return;
      }
      if (!a) { out.push(recLabel(i) + '（新しい記録）'); return; }
      if (clean(o.body) !== clean(a.body)) out.push(recLabel(i) + 'の本文');
      if (clean(o.body_en) !== clean(a.body_en)) out.push(recLabel(i) + 'の英語の本文');
      if (o.source_tier !== a.source_tier || (parseInt(o.trust, 10) || 0) !== (parseInt(a.trust, 10) || 0)) out.push(recLabel(i) + 'の出典の種類・信頼度');
      if (!same(o.sources || [], a.sources || [])) out.push(recLabel(i) + 'の情報元');
      if (!same(o.structured || null, a.structured || null)) out.push(recLabel(i) + 'の項目');
      if (OLD.some(function (f) { return clean(o[f[0]]) !== clean(a[f[0]]); })) out.push(recLabel(i) + 'の古い欄');
    });
    if (!st.d.origins.some(function (o) { return o && o._type === 'formula'; }) && Object.keys(st.d.files).length) out.push('親株の写真');
    return out.filter(function (x, k, all) { return all.indexOf(x) === k; });
  }
  function changedPath(path) {
    var p = path.split('.'), now = get(path);
    var saved = st; // compare against the snapshot by reading it the same way
    var tmp = { id: st.id, snap: st.snap, d: { b: basicsOf(st.snap), origins: clone(st.snap.origins || []), files: {} } };
    st = tmp; var then = get(path); st = saved;
    if (p[2] === 'tt' || p[1] === 'kind') return !same(now, then);
    if (Array.isArray(now) || Array.isArray(then)) return !same(now || [], then || []);
    return clean(now) !== clean(then);
  }

  // ---------- drawing ----------
  function paragraphs(text) {
    return String(text || '').split(/\n\s*\n/).map(function (p) { return p.trim(); }).filter(Boolean)
      .map(function (p) { return '<p>' + esc(p).replace(/\n/g, '<br>') + '</p>'; }).join('');
  }
  function kindLabel() {
    var b = st.d.b, k = KINDS.find(function (x) { return x[0] === b.par; });
    return (k ? k[1] : b.par) + (b.clone ? '・Clone' : '');
  }
  function editable(path, inner, opts) {
    opts = opts || {};
    var mark = changedPath(path) ? ' pe-changed' : '';
    return '<' + (opts.tag || 'div') + ' class="pe-edit' + (opts.cls ? ' ' + opts.cls : '') + mark + '" data-pe="' + path + '" tabindex="0" role="button" title="タップして書き換え">' + inner + '</' + (opts.tag || 'div') + '>';
  }
  function empty(text) { return '<span class="pe-empty">' + esc(text) + '</span>'; }

  function displayHtml(path) {
    var p = path.split('.'), v = get(path);
    if (path === 'b.name') return esc(v) || empty('名前');
    if (path === 'b.genus') return esc(v) || empty('属');
    if (path === 'b.kind') return esc(kindLabel());
    if (path === 'b.aliases') return v && v.length ? '<span class="pe-k">別名</span>' + v.map(esc).join(' / ') : empty('＋ 別名を書く');
    if (path === 'b.locality') return clean(v) ? '<span class="pe-k">産地</span>' + esc(v) : empty('＋ 産地を書く');
    if (path === 'b.from') { var fe = entryById(v); return '<span class="pe-k">' + (isInd() ? 'どの原種の個体か' : '選抜元') + '</span>' + (fe ? esc(fe.cultivar_name) : v ? esc('#' + v + '（見つかりません）') : empty(isInd() ? '＋ つながる原種を選ぶ' : '＋ 選抜元を選ぶ')); }
    if (p[0] === 'f') return esc(v) || empty(p[1] === 'parentA' ? '母株の名前' : p[1] === 'parentB' ? '父株の名前' : p[1] === 'creatorName' ? '作出者' : '播種日');
    var o = originOf(+p[1]);
    if (p[2] === 'body') return clean(v) ? paragraphs(v) : empty('＋ 本文を書く（本文があると、下の項目のかわりに本文が出ます）');
    if (p[2] === 'body_en') return clean(v) ? paragraphs(v) : empty('＋ 英語の本文を書く');
    if (p[2] === 'tt') {
      var hasSrc = sourcesShown(o);
      return '<span class="pe-k">出典</span>' + esc(v.tier || '—') + ' <span class="pe-trust">' + v.trust + '%</span>'
        + (hasSrc ? '' : ' <span class="pe-note">（情報元がないので公開ページには出ません）</span>');
    }
    if (p[2] === 'src') {
      var list = v.filter(function (s) { return s.text || s.url; });
      if (!list.length && o.source_url) list = [{ text: o.source_name || o.source_url, url: o.source_url, legacy: true }];
      return '<span class="pe-k">情報元</span>' + (list.length ? list.map(function (s) { var tx = String(s.text || s.url || '').trim(), hm = /^https?:\/\/([^\/?#]+)/i.exec(tx); return '<span class="pe-src">' + esc(hm ? hm[1].replace(/^www\./, '') : tx) + (s.url && s.text !== s.url && !hm ? ' <small>' + esc(shortUrl(s.url)) + '</small>' : '') + '</span>'; }).join('') : empty('＋ リンクを足す'));
    }
    if (p[2] === 's' || p[2] === 'x') {
      var f = fieldDef(p[3]);
      var label = '<span class="pe-k">' + esc(f[1]) + '</span>';
      if (f[2] === 'formula') { var fm = v || {}; return label + (fm.parentA || fm.parentB ? esc(fm.parentA || '?') + ' <b>×</b> ' + esc(fm.parentB || '?') : empty('空')); }
      if (f[2] === 'acq') { var aq = ACQ.find(function (a) { return a[0] === v; }); return label + (aq ? esc(aq[1]) : empty('空')); }
      if (f[2] === 'links') { var ls = (v || []).map(function (l) { return typeof l === 'string' ? l : l.url; }).filter(Boolean); return label + (ls.length ? ls.map(function (u) { return '<span class="pe-src">' + esc(shortUrl(u)) + '</span>'; }).join('') : empty('空')); }
      return label + (clean(v) ? esc(v) : empty('空'));
    }
    return esc(v);
  }
  function shortUrl(u) { return String(u || '').replace(/^https?:\/\/(www\.)?/, '').slice(0, 48); }
  function fieldDef(key) {
    var all = [].concat(FIELDS.species, FIELDS.individual, FIELDS.clone, FIELDS.hybrid, FIELDS.seedling, COMMON, OLD);
    return all.find(function (f) { return f[0] === key; }) || [key, key];
  }
  function sourcesShown(o) {
    var src = (o.sources || []).some(function (s) { return s && /^https?:\/\//i.test(String(s.url || '')); });
    return o.source_type === 'ipni_powo' || src || /^https?:\/\//i.test(String(o.source_url || ''));
  }
  function writerOf(o) {
    if (o.source_type === 'ipni_powo') return 'IPNI / Kew';
    if (o.author && o.author.isAI) return 'AI';
    var a = o.author || {};
    if (a.official && a.role === 'provider') return '運営として投稿（提供者: ' + (a.teller || '') + (a.teller_instagram ? ' @' + a.teller_instagram : '') + '）';
    if (a.official) return '運営（話してくれた人: ' + (a.teller || '') + (a.teller_instagram ? ' @' + a.teller_instagram : '') + '）';
    // as the public page (pages.js recordWriter): no saved name and no user id → the person who made the entry
    var saved = a.name && a.name !== 'User' ? a.name : '';
    var uid = a.user_id || (!saved && st && st.snap && st.snap.user_id) || null;
    var n = uid && window.peopleNames && window.peopleNames[uid];
    return '投稿: ' + (n || (a.name && a.name !== 'User' ? a.name : '投稿者'));
  }
  function isPerson(o) { return window.RecordText ? window.RecordText.isPersonRecord(o) : !(o.author && o.author.isAI); }

  function editorHtml(path) {
    var p = path.split('.'), v = get(path);
    if (path === 'b.name') return '<input class="pe-in pe-in--title" value="' + esc(v) + '" aria-label="名前">';
    if (path === 'b.genus') return '<select class="pe-in">' + (window._adminGeneraData || []).map(function (g) { return '<option' + (g.name === v ? ' selected' : '') + '>' + esc(g.name) + '</option>'; }).join('') + '</select>';
    if (path === 'b.kind') {
      return '<div class="pe-panel"><div class="pe-seg" role="radiogroup" aria-label="区分">' + KINDS.map(function (k) { return '<button type="button" data-kind="' + k[0] + '" class="' + (v.par === k[0] ? 'on' : '') + '">' + k[1] + '</button>'; }).join('') + '</div>'
        + '<label class="pe-check"><input type="checkbox" data-kind-clone' + (v.clone || v.par === 'unknown' ? ' checked' : '') + (v.par === 'seedling' || v.par === 'unknown' ? ' disabled' : '') + '> 1 株だけの名前（Clone）</label>'
        + '<p class="pe-help">原種＝野生の種。Hybrid＝交配でできた株。不明＝野生か交配か確かめられる出典がない（いつも Clone）。実生＝種から育てた株（Clone は付けません）。</p>'
        + '<button type="button" class="btn btn-primary btn-sm" data-pe-done>決める</button></div>';
    }
    if (path === 'b.aliases') return '<div class="pe-panel"><span class="pe-k">別名</span><input class="pe-in" value="' + esc((v || []).join(' / ')) + '" placeholder="例: A. warocqueanum T.Moore / Queen"><p class="pe-help">いくつかあるときは「 / 」で区切ります。</p></div>';
    if (path === 'b.from') {
      var fe2 = entryById(v);
      return '<div class="pe-panel"><span class="pe-k">' + (isInd() ? 'どの原種の個体か' : '選抜元') + '</span><input class="pe-in" list="pe-from-list" value="' + esc(fe2 ? fe2.cultivar_name : '') + '" placeholder="名前を入れると候補が出ます" autocomplete="off">'
        + '<datalist id="pe-from-list">' + fromCandidates().map(function (n) { return '<option value="' + esc(n) + '">'; }).join('') + '</datalist>'
        + '<p class="pe-help">' + (isInd() ? '同じ属の原種から選びます。変えると、名前の頭と本文の「〜がつけた」の文も合わせて変わります（保存前に確かめられます）。' : '同じ属の名前から選びます。') + '空にすると、つながりを外します。</p>'
        + '<button type="button" class="btn btn-primary btn-sm" data-pe-done>決める</button></div>';
    }
    if (path === 'b.locality') return '<div class="pe-panel"><span class="pe-k">産地</span><input class="pe-in" value="' + esc(v) + '" placeholder="例: Colombia, Chocó"></div>';
    if (p[0] === 'f') return '<input class="pe-in" value="' + esc(v) + '"' + (p[1] === 'sowingDate' ? ' placeholder="例: 2025-01"' : '') + '>';
    var o = originOf(+p[1]);
    if (p[2] === 'body' || p[2] === 'body_en') return '<textarea class="pe-in pe-in--body" rows="4" aria-label="本文">' + esc(v) + '</textarea>'
      + (p[2] === 'body' && isPerson(o) ? '<p class="pe-help">英語の表示は、保存後に「翻訳の確認」で反映されます。</p>' : '<p class="pe-help">空行で段落が分かれます。</p>');
    if (p[2] === 'tt') {
      var tier = TIERS.find(function (t) { return t[0] === v.tier; });
      return '<div class="pe-panel"><div class="pe-k">出典の種類</div><div class="pe-tiers">' + TIERS.map(function (t) {
        return '<button type="button" data-tier="' + t[0] + '" class="' + (v.tier === t[0] ? 'on' : '') + '"><b>' + t[0] + '</b>' + esc(t[1]) + '</button>';
      }).join('') + '</div>'
        + '<div class="pe-k" style="margin-top:10px;">信頼度 <output data-trust-out>' + v.trust + '%</output></div>'
        + '<input type="range" min="0" max="100" step="1" value="' + v.trust + '" data-trust aria-label="信頼度">'
        + '<p class="pe-help" data-trust-hint>' + (tier ? 'この種類の目安は ' + tier[2] + '〜' + tier[3] + '%。' : '') + '40% 未満で情報元がない AI の記録は、公開ページで畳まれます。</p>'
        + '<button type="button" class="btn btn-primary btn-sm" data-pe-done>決める</button></div>';
    }
    if (p[2] === 'src') {
      var rows = v.length ? v : [];
      if (!rows.length && o.source_url) rows = [{ text: o.source_name || '', url: o.source_url }];
      return '<div class="pe-panel"><div class="pe-k">情報元のリンク（公開ページに出る名前と URL）</div><div class="pe-rows" data-rows>' + rows.map(srcRow).join('') + '</div>'
        + '<button type="button" class="btn btn-outline btn-sm" data-add-row>＋ リンクを足す</button> '
        + '<button type="button" class="btn btn-primary btn-sm" data-pe-done>決める</button></div>';
    }
    if (p[2] === 's' || p[2] === 'x') {
      var f = fieldDef(p[3]);
      var label = '<span class="pe-k">' + esc(f[1]) + '</span>';
      if (f[2] === 'formula') { var fm = v || {}; return '<div class="pe-panel">' + label + '<div class="pe-formula"><input class="pe-in" data-fa value="' + esc(fm.parentA || '') + '" placeholder="母株"><b>×</b><input class="pe-in" data-fb value="' + esc(fm.parentB || '') + '" placeholder="父株"></div><button type="button" class="btn btn-primary btn-sm" data-pe-done>決める</button></div>'; }
      if (f[2] === 'acq') return '<div class="pe-panel">' + label + '<select class="pe-in"><option value="">空</option>' + ACQ.map(function (a) { return '<option value="' + a[0] + '"' + (v === a[0] ? ' selected' : '') + '>' + esc(a[1]) + '</option>'; }).join('') + '</select></div>';
      if (f[2] === 'links') return '<div class="pe-panel">' + label + '<textarea class="pe-in" rows="3" placeholder="1 行に 1 つの URL">' + esc((v || []).map(function (l) { return typeof l === 'string' ? l : l.url; }).join('\n')) + '</textarea></div>';
      if (f[2] === 'long') return '<div class="pe-panel">' + label + '<textarea class="pe-in" rows="3">' + esc(v) + '</textarea></div>';
      return '<div class="pe-panel">' + label + '<input class="pe-in"' + (f[2] === 'num' ? ' inputmode="numeric" placeholder="例: 1898"' : '') + ' value="' + esc(v == null ? '' : v) + '"></div>';
    }
    return '';
  }
  function srcRow(s) {
    return '<div class="pe-row"><input class="pe-in" data-st value="' + esc(s.text || '') + '" placeholder="表示する名前（例: IPNI）"><input class="pe-in" data-su value="' + esc(s.url || '') + '" placeholder="https://..." inputmode="url"><button type="button" class="pe-x" data-del-row aria-label="このリンクを消す">×</button></div>';
  }

  function readEditor(el, path) {
    var p = path.split('.');
    if (path === 'b.kind') {
      var on = el.querySelector('[data-kind].on');
      return { par: on ? on.getAttribute('data-kind') : st.d.b.par, clone: !!(el.querySelector('[data-kind-clone]') || {}).checked };
    }
    if (path === 'b.from') {
      var typed = clean(el.querySelector('input').value);
      if (!typed) return null;
      var hit = (window.allCultivars || []).find(function (x) { return x.id !== st.id && x.cultivar_name.toLowerCase() === typed.toLowerCase(); });
      if (!hit) { toast('「' + typed + '」は見つかりません。候補から選んでください'); return st.before; }
      if (isInd() && hit.type !== 'species') { toast('原種を選んでください（' + hit.cultivar_name + ' は原種ではありません）'); return st.before; }
      return hit.id;
    }
    if (path === 'b.aliases') return el.querySelector('input').value.split(/\s*\/\s*|\n/).map(clean).filter(Boolean);
    if (p[2] === 'tt') { var t = el.querySelector('[data-tier].on'); return { tier: t ? t.getAttribute('data-tier') : '', trust: parseInt(el.querySelector('[data-trust]').value, 10) || 0 }; }
    if (p[2] === 'src') return Array.prototype.map.call(el.querySelectorAll('.pe-row'), function (r) { return { text: r.querySelector('[data-st]').value, url: r.querySelector('[data-su]').value }; });
    if (p[2] === 's' || p[2] === 'x') {
      var f = fieldDef(p[3]);
      if (f[2] === 'formula') { var a = clean(el.querySelector('[data-fa]').value), b = clean(el.querySelector('[data-fb]').value); return a || b ? Object.assign({}, get(path) || {}, { parentA: a, parentB: b }) : ''; }
      if (f[2] === 'links') return el.querySelector('textarea').value.split('\n').map(clean).filter(Boolean).map(function (u) { return { url: u }; });
      var raw = el.querySelector('input, textarea, select').value;
      if (f[2] === 'num') return parseInt(raw, 10) || null;
      return clean(raw);
    }
    var box = el.querySelector('input, textarea, select');
    if (p[2] === 'body' || p[2] === 'body_en') return box.value.replace(/\s+$/, '');
    return clean(box.value);
  }

  // one record (redesign 12-22, docs/board/screens-2026-12-22/admin-redesign/04): the card as visitors see it,
  // then one blue line saying who wrote it and whether visitors see it, with the button that fits first and the
  // rest under 「その他」. The admin's own words are tapped open like everything else (Yuta 12-22: 「直観的な編集が…できない」:
  // they had been locked with the others'). Another person's words: 「＋ 注記を足す」 adds the admin's own record under it; a tap
  // on them, or 「文を直す」 in 「その他」, asks first (only when the owner has decided), and saves through admin_save_origins.
  function mine(o) {
    var a = o.author || {}, me = window._adminUser && window._adminUser.id;
    if (!me || a.official) return false;
    if (a.user_id) return a.user_id === me;
    // older records carry no id: the saved name, else (as writerOf) the person who made the entry
    if (a.name && a.name !== 'User') return !!(window.peopleNames && window.peopleNames[me] === a.name);
    return !!(st && st.snap && st.snap.user_id === me);
  }
  function trustWord(o) { var t = parseInt(o.trust, 10) || 0; return t >= 70 ? '高' : t >= 40 ? '中' : '低'; }
  function recordHtml(o, i, nth, count, cType) {
    var s = o.structured || {}, type = s.origin_type || cType || 'species';
    var hasBody = !!clean(o.body);
    var date = o.author && o.author.date ? String(o.author.date).slice(0, 10).replace(/-/g, '.') : '';
    var votes = o.votes || {};
    var isDb = o.source_type === 'ipni_powo', isAi = !!(o.author && o.author.isAI);
    var person = !isDb && !isAi && isPerson(o);
    var saved = !!(st.snap.origins && st.snap.origins[i] && st.snap.origins[i].id === o.id);
    var own = person && mine(o);
    var locked = person && !own && saved && !!clean((st.snap.origins[i] || {}).body) && !(st.unlock && st.unlock[i]);
    var hasSrc = sourcesShown(o);
    var emptyRec = !clean(o.body) && !clean(o.body_en) && !o.structured && !(o.sources || []).length;
    var folded = isAi && !isDb && (parseInt(o.trust, 10) || 0) < 40 && !hasSrc;
    var noteFor = o.note_for && st.nthById ? st.nthById[o.note_for] : null;
    var writer = writerOf(o).replace(/^投稿: /, '投稿 ');
    var h = '<article class="pe-record adm-rec' + (emptyRec || folded ? ' adm-rec--dim' : '') + '" data-rec="' + i + '">';
    h += '<header class="pe-head">' + (count > 1 ? '<span class="pe-rank">記録 ' + nth + '</span>' : '')
      + '<span>' + esc(writer) + '</span><span>信頼度 ' + trustWord(o) + '</span>' + (date ? '<span class="pe-date">' + esc(date) + '</span>' : '')
      + (noteFor ? '<span class="adm-pencil">記録 ' + noteFor + ' への注記</span>' : '') + '</header>';
    h += locked ? '<div class="pe-body adm-locked" data-rec-unlock="' + i + '" title="' + esc(writer.replace(/^投稿 /, '')) + ' さんの文。押すと、確かめてから直せます">' + paragraphs(o.body) + '</div>'
      : (person && saved && !hasBody ? '' : editable('o.' + i + '.body', displayHtml('o.' + i + '.body'), { cls: 'pe-body' }));
    var keys = (FIELDS[isInd() && type === 'clone' ? 'individual' : type] || FIELDS.species).concat(COMMON);
    var filled = keys.filter(function (f) { var v = s[f[0]]; return v && (typeof v !== 'object' || (Array.isArray(v) ? v.length : (v.parentA || v.parentB))); }).length;
    var fieldsChanged = keys.some(function (f) { return changedPath('o.' + i + '.s.' + f[0]); });
    var ind = isInd() && type === 'clone';
    var shownTable = ind || !hasBody;
    h += '<details class="pe-more pe-fields' + (shownTable ? '' : ' adm-fold') + '"' + (shownTable || fieldsChanged ? ' open' : '') + '><summary>' + (shownTable
      ? '記載情報' + (filled ? '' : '（まだ空です）')
      : '来た人に出ていない項目（' + filled + ' 件）— 本文があるため') + '</summary><div class="pe-grid">'
      + keys.map(function (f) { return editable('o.' + i + '.s.' + f[0], displayHtml('o.' + i + '.s.' + f[0]), { cls: 'pe-field' + (f[2] === 'long' || f[2] === 'links' || f[2] === 'formula' ? ' pe-field--wide' : '') }); }).join('')
      + '</div></details>';
    h += editable('o.' + i + '.src', displayHtml('o.' + i + '.src'), { cls: 'pe-sources' });
    h += '<p class="adm-votes">正確 ' + (parseInt(votes.agree, 10) || 0) + ' · 疑問 ' + (parseInt(votes.disagree, 10) || 0) + '</p>';
    // the blue line
    var who = isDb ? 'データベース（IPNI / Kew）から作った記録です' : isAi ? 'AI が作った記録です'
      : person ? esc(writer.replace(/^投稿 /, '')) + ' さんが書いた記録です。' + (locked ? 'ふつうは文を書き換えず、注記を足します' : own ? 'あなたの文なので、タップして直せます' : '')
      : '運営の記録です';
    var seen = emptyRec ? '<b>来た人には出ていません</b>: 中身がないため'
      : folded ? '<b>来た人には畳んで見えます</b>: 出典がない AI の記録のため'
      : '';
    var first = locked ? '<button type="button" class="adm-btn adm-btn--solid" data-rec-note="' + i + '">＋ 注記を足す</button>'
      : folded ? '<button type="button" class="adm-btn" data-rec-src="' + i + '">出典を足す</button>' : '';
    var changed = st.snap.origins && st.snap.origins[i] && changedRecord(i);
    var hasOld = OLD.some(function (f) { return clean(o[f[0]]); });
    h += '<div class="adm-note"><span class="adm-note__t">' + (seen ? seen + '。' : '') + who + '</span><span class="adm-note__acts">' + first
      + '<details class="adm-more"><summary>その他</summary><div class="adm-more__in">'
      + '<div class="adm-more__row">' + editable('o.' + i + '.tt', displayHtml('o.' + i + '.tt'), { tag: 'span', cls: 'pe-inline' }) + '</div>'
      + (!person || clean(o.body_en) ? '<details class="pe-more"' + (changedPath('o.' + i + '.body_en') ? ' open' : '') + '><summary>英語の本文（英語で見たときに出ます）</summary>' + editable('o.' + i + '.body_en', displayHtml('o.' + i + '.body_en'), { cls: 'pe-body' }) + '</details>' : '')
      + (hasOld ? '<details class="pe-more"><summary>古い欄（来た人には出ていません）</summary><div class="pe-grid">' + OLD.map(function (f) { return editable('o.' + i + '.x.' + f[0], displayHtml('o.' + i + '.x.' + f[0]), { cls: 'pe-field' }); }).join('') + '</div></details>' : '')
      + '<div class="adm-acts">'
      + (changed ? '<button type="button" class="adm-btn" data-rec-undo="' + i + '">この記録を元に戻す</button>' : '')
      + (locked ? '<button type="button" class="adm-btn" data-rec-unlock="' + i + '">文を直す</button>' : '')
      + '<button type="button" class="adm-btn adm-btn--danger" data-rec-del="' + i + '">この記録を消す</button>'
      + '</div></div></details></span></div>';
    h += '</article>';
    return h;
  }
  function changedRecord(i) { return !same(st.d.origins[i], (st.snap.origins || [])[i]); }

  function formulaHtml(c) {
    var fr = formulaRec(), fm = (fr && fr.formula) || {};
    function photo(role, key) {
      var file = st.d.files[role];
      // a 非公開 seedling's parent photo (pv:) gets a signed address once drawn (fillPrivateImages, 12-13)
      var pv = !file && /^pv:/.test(fm[key] || '');
      var src = file ? file.preview : (fm[key] && !pv ? SUPABASE_URL + '/storage/v1/object/public/gallery-images/' + fm[key] : '');
      return '<label class="pe-photo' + (file ? ' pe-changed' : '') + '" title="タップして写真を選ぶ">' + (pv ? '<img data-pv-path="' + esc(fm[key]) + '" src="" alt="">' : src ? '<img src="' + esc(src) + '" alt="">' : '<span>写真を<br>選ぶ</span>')
        + '<input type="file" accept="image/jpeg,image/png,image/webp" data-parent-photo="' + role + '" hidden></label>';
    }
    return '<div class="pe-formula-box">'
      + '<div class="pe-parent">' + photo('mother', 'motherPhoto') + '<div><div class="pe-k">Mother (母)</div>' + editable('f.parentA', displayHtml('f.parentA'), { tag: 'span', cls: 'pe-inline' }) + '</div></div>'
      + '<span class="pe-x-op">×</span>'
      + '<div class="pe-parent">' + photo('father', 'fatherPhoto') + '<div><div class="pe-k">Father (父)</div>' + editable('f.parentB', displayHtml('f.parentB'), { tag: 'span', cls: 'pe-inline' }) + '</div></div>'
      + '</div><div class="pe-line">' + editable('f.creatorName', '<span class="pe-k">作出者</span>' + displayHtml('f.creatorName'), { tag: 'span', cls: 'pe-inline' })
      + editable('f.sowingDate', '<span class="pe-k">播種日</span>' + displayHtml('f.sowingDate'), { tag: 'span', cls: 'pe-inline' }) + '</div>';
  }

  // the page panel: what the entry page shows in place of the old 由来 table
  window.recordEditHtml = function (c) {
    if (!st || st.id !== c.id || !isDirty()) {
      // the words opened by 「文を直す」 stay open: starting again used to lose that, so they never opened (12-22)
      var opened = st && st.id === c.id ? st.unlock : null;
      start(c);
      if (opened) st.unlock = opened;
    }
    var h = '<div class="pe-page" id="pe-page">';
    h += '<p class="pe-hint">公開ページと同じ並びです。<b>点線の枠の中を押すと、その場で書き換えられます。</b>保存するまで公開ページは変わりません。</p>';
    h += editable('b.name', displayHtml('b.name'), { tag: 'h1', cls: 'pe-title' });
    h += '<div class="pe-line">' + editable('b.genus', displayHtml('b.genus'), { tag: 'span', cls: 'pe-inline pe-badge' })
      + editable('b.kind', displayHtml('b.kind'), { tag: 'span', cls: 'pe-inline pe-badge' }) + '</div>';
    h += '<div class="pe-line">' + editable('b.aliases', displayHtml('b.aliases'), { tag: 'span', cls: 'pe-inline' })
      + editable('b.locality', displayHtml('b.locality'), { tag: 'span', cls: 'pe-inline' }) + '</div>';
    if (isInd() || st.d.b.from || st.snap.selected_from_id) h += '<div class="pe-line">' + editable('b.from', displayHtml('b.from'), { tag: 'span', cls: 'pe-inline' }) + '</div>';
    if (st.d.b.par === 'seedling') h += '<h2 class="pe-h2">交配式</h2>' + formulaHtml(c);
    var recs = [];
    st.d.origins.forEach(function (o, i) { if (o && !o._type) recs.push(i); });
    var order = st.d.origins.map(function (o, i) { return i; }).filter(function (i) { return st.d.origins[i]; })
      .sort(function (a, b) { return ((parseFloat(st.d.origins[b].trust) || 0) - (parseFloat(st.d.origins[a].trust) || 0)) || (a - b); });
    var nth = {};
    st.nthById = {};
    order.forEach(function (i, k) { nth[i] = k + 1; if (st.d.origins[i].id) st.nthById[st.d.origins[i].id] = k + 1; });
    h += '<h2 class="pe-h2">由来 <small>' + recs.length + ' 件・公開ページと同じ順と番号</small></h2>';
    if (!recs.length) h += '<p class="pe-empty">記録はまだありません。</p>';
    order.filter(function (i) { return !st.d.origins[i]._type; }).forEach(function (i) {
      h += recordHtml(st.d.origins[i], i, nth[i], order.length, st.d.b.par === 'seedling' ? 'seedling' : (st.snap.type || 'species'));
    });
    h += '<button type="button" class="btn btn-outline btn-sm" data-rec-add>＋ 記録を足す</button>';
    h += '<div class="pe-bar" id="pe-bar" hidden></div>';
    h += '</div>';
    return h;
  };
  window.recordEditAfterRender = function () { updateBar(); };

  function redrawPiece(el) {
    var path = el.getAttribute('data-pe');
    el.classList.remove('editing');
    el.innerHTML = path.indexOf('f.creatorName') === 0 ? '<span class="pe-k">作出者</span>' + displayHtml(path)
      : path.indexOf('f.sowingDate') === 0 ? '<span class="pe-k">播種日</span>' + displayHtml(path) : displayHtml(path);
    el.classList.toggle('pe-changed', changedPath(path));
  }
  function redrawAll() {
    var root = document.getElementById('pe-page');
    if (!root) return;
    var c = cur() || st.snap;
    var y = window.scrollY;
    root.outerHTML = window.recordEditHtml(c);
    if (window.fillPrivateImages) window.fillPrivateImages(document.getElementById('pe-page'));
    window.scrollTo(0, y);
    updateBar();
  }

  function updateBar() {
    var bar = document.getElementById('pe-bar');
    if (!bar) return;
    var list = changes();
    bar.hidden = !list.length;
    if (!list.length) { bar.innerHTML = ''; return; }
    bar.innerHTML = '<div class="pe-bar__text"><b>保存していない変更 ' + list.length + ' 件</b><span>' + esc(list.join('、')) + '</span></div>'
      + '<div class="pe-bar__btns"><button type="button" class="btn btn-outline" data-pe-cancel>取り消す</button><button type="button" class="btn btn-primary" data-pe-save>保存する</button></div>';
  }

  // ---------- opening and closing a piece ----------
  function open(el) {
    var path = el.getAttribute('data-pe');
    var cur = document.querySelector('.pe-edit.editing');
    // closing the other piece may draw the panel again: find this piece anew
    if (cur && cur !== el) { close(cur, true); el = document.querySelector('[data-pe="' + path + '"]'); if (!el) return; }
    st.editing = path; st.before = clone(get(path)); st.factsBefore = isInd() ? facts() : null;
    el.classList.add('editing');
    el.innerHTML = editorHtml(path);
    var box = el.querySelector('textarea, input:not([type=checkbox]):not([type=range]), select, button');
    if (box) { box.focus(); if (box.setSelectionRange && box.value && box.tagName !== 'SELECT') { try { var n = box.value.length; box.setSelectionRange(n, n); } catch (e) {} } }
    el.querySelectorAll('textarea.pe-in--body').forEach(grow);
  }
  function close(el, keep) {
    var path = el.getAttribute('data-pe');
    if (keep) set(path, readEditor(el, path)); else set(path, st.before);
    st.editing = null;
    // a numbered plant: its namer, year, number or species is also in the record's first sentence
    if (keep && isInd() && /^(b\.name|b\.from|o\.\d+\.s\.(namer|naming_year))$/.test(path)) {
      var bodyWas = JSON.stringify(st.d.origins);
      resync(st.factsBefore);
      if (path === 'b.from' || JSON.stringify(st.d.origins) !== bodyWas) { redrawAll(); return; }
    }
    // a change of kind or a new body moves pieces around: draw the whole panel again
    if (path === 'b.kind' || /\.body$/.test(path) || /\.src$/.test(path) || /\.tt$/.test(path)) { redrawAll(); return; }
    redrawPiece(el);
    var art = el.closest('.pe-record');
    if (art) {
      var i = +art.getAttribute('data-rec');
      var acts = art.querySelector('.pe-rec-acts');
      if (acts && !!acts.querySelector('[data-rec-undo]') !== (st.snap.origins && !!st.snap.origins[i] && changedRecord(i))) { redrawAll(); return; }
    }
    updateBar();
  }
  function grow(t) { t.style.height = 'auto'; t.style.height = Math.max(t.scrollHeight + 2, 90) + 'px'; }

  var root = document.getElementById('entry-root');
  root.addEventListener('click', function (e) {
    if (!st || !document.getElementById('pe-page')) return;
    var t = e.target;
    var piece = t.closest('.pe-edit');
    if (t.closest('[data-pe-done]')) { var ed = t.closest('.pe-edit'); if (ed) close(ed, true); return; }
    if (t.closest('[data-kind]')) { var g = t.closest('.pe-seg'); g.querySelectorAll('button').forEach(function (b) { b.classList.toggle('on', b === t.closest('[data-kind]')); }); var cb = g.parentNode.querySelector('[data-kind-clone]'); var kd = t.closest('[data-kind]').getAttribute('data-kind'), seed = kd === 'seedling'; cb.disabled = seed || kd === 'unknown'; if (seed) cb.checked = false; if (kd === 'unknown') cb.checked = true; return; }
    if (t.closest('[data-tier]')) {
      var tb = t.closest('[data-tier]'), panel = tb.closest('.pe-panel');
      panel.querySelectorAll('[data-tier]').forEach(function (b) { b.classList.toggle('on', b === tb); });
      var tier = TIERS.find(function (x) { return x[0] === tb.getAttribute('data-tier'); });
      var r = panel.querySelector('[data-trust]'), v = parseInt(r.value, 10) || 0;
      // a trust outside the new kind's range moves to its lower end (the AI uses the same ranges)
      if (tier && (v < tier[2] || v > tier[3])) { r.value = tier[2]; panel.querySelector('[data-trust-out]').textContent = tier[2] + '%'; }
      panel.querySelector('[data-trust-hint]').textContent = (tier ? 'この種類の目安は ' + tier[2] + '〜' + tier[3] + '%。' : '') + '40% 未満で情報元がない AI の記録は、公開ページで畳まれます。';
      return;
    }
    if (t.closest('[data-add-row]')) { var rows = t.closest('.pe-panel').querySelector('[data-rows]'); rows.insertAdjacentHTML('beforeend', srcRow({})); rows.lastElementChild.querySelector('input').focus(); return; }
    if (t.closest('[data-del-row]')) { t.closest('.pe-row').remove(); return; }
    if (t.closest('[data-rec-undo]')) { var ui = +t.closest('[data-rec-undo]').getAttribute('data-rec-undo'); st.d.origins[ui] = clone(st.snap.origins[ui]); redrawAll(); return; }
    if (t.closest('[data-rec-del]')) {
      var di = +t.closest('[data-rec-del]').getAttribute('data-rec-del');
      // a record added here and not saved yet just goes; a saved one is deleted at once (with its own confirm)
      if (!st.snap.origins || !st.snap.origins[di]) { st.d.origins.splice(di, 1); redrawAll(); return; }
      if (isDirty()) { toast('先に「保存する」か「取り消す」を押してから削除してください'); return; }
      return deleteOrigin(st.id, di);
    }
    if (t.closest('[data-rec-unlock]')) {
      if (String(window.getSelection ? window.getSelection() : '')) return;   // selecting the words to copy them is not a tap
      var ki = +t.closest('[data-rec-unlock]').getAttribute('data-rec-unlock');
      if (!confirm('書いた人の文です。直すのは、オーナーが決めたときだけにしてください。\n\n直しますか？（保存までは公開ページは変わりません。変更は履歴に残り、元に戻せます）')) return;
      st.unlock = st.unlock || {};
      st.unlock[ki] = true;
      redrawAll();
      var ub = document.querySelector('.pe-record[data-rec="' + ki + '"] [data-pe$=".body"]');
      if (ub) { ub.scrollIntoView({ block: 'center' }); open(ub); }
      return;
    }
    if (t.closest('[data-rec-src]')) {
      var si = t.closest('[data-rec-src]').getAttribute('data-rec-src');
      var sb2 = document.querySelector('.pe-record[data-rec="' + si + '"] [data-pe$=".src"]');
      if (sb2) { sb2.scrollIntoView({ block: 'center' }); open(sb2); }
      return;
    }
    if (t.closest('[data-rec-add]') || t.closest('[data-rec-note]')) {
      var noteOf = t.closest('[data-rec-note]') ? st.d.origins[+t.closest('[data-rec-note]').getAttribute('data-rec-note')] : null;
      var c = cur() || st.snap;
      st.d.origins.push({ body: '', body_en: '', trust: 40, trustClass: 'trust--mid', source_tier: 'C', source_name: '', source_url: '', sources: [], source_type: 'manual',
        author: { isAI: false, name: (window._adminUser && window.peopleNames && window.peopleNames[window._adminUser.id]) || 'User', user_id: window._adminUser ? window._adminUser.id : null, date: new Date().toISOString().slice(0, 10) },
        votes: { agree: 0, disagree: 0 }, structured: { origin_type: c.type || 'species' } });
      // 注記 (12-22): the admin's own record, tied to the person's record it is about
      // it sits right under that record: the same trust (the order is by trust, then by place)
      if (noteOf && noteOf.id) { var nr = st.d.origins[st.d.origins.length - 1]; nr.note_for = noteOf.id; nr.trust = noteOf.trust; nr.trustClass = noteOf.trustClass; nr.source_tier = noteOf.source_tier || nr.source_tier; }
      redrawAll();
      var last = document.querySelector('.pe-record[data-rec="' + (st.d.origins.length - 1) + '"] [data-pe$=".body"]');
      if (last) { last.scrollIntoView({ block: 'center' }); open(last); }
      return;
    }
    if (t.closest('[data-pe-cancel]')) { if (confirm('保存していない変更を取り消しますか？')) { start(cur() || st.snap); redrawAll(); } return; }
    if (t.closest('[data-pe-save]')) { save(t.closest('[data-pe-save]')); return; }
    if (piece && !piece.classList.contains('editing') && !t.closest('a')) { e.preventDefault(); open(piece); }
  });
  root.addEventListener('keydown', function (e) {
    var piece = e.target.closest && e.target.closest('.pe-edit');
    if (!piece || !st) return;
    if (!piece.classList.contains('editing') && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); open(piece); return; }
    if (piece.classList.contains('editing')) {
      if (e.key === 'Escape') { e.preventDefault(); close(piece, false); piece.focus(); }
      else if (e.key === 'Enter' && e.target.tagName === 'INPUT' && !e.target.closest('.pe-rows')) { e.preventDefault(); close(piece, true); }
    }
  });
  root.addEventListener('input', function (e) {
    if (e.target.matches && e.target.matches('textarea.pe-in--body')) grow(e.target);
    if (e.target.matches && e.target.matches('[data-trust]')) e.target.closest('.pe-panel').querySelector('[data-trust-out]').textContent = e.target.value + '%';
  });
  root.addEventListener('change', function (e) {
    var inp = e.target.closest && e.target.closest('[data-parent-photo]');
    if (!inp || !inp.files || !inp.files[0]) return;
    var role = inp.getAttribute('data-parent-photo'), f = inp.files[0];
    if (st.d.files[role] && st.d.files[role].preview) URL.revokeObjectURL(st.d.files[role].preview);
    st.d.files[role] = { file: f, preview: URL.createObjectURL(f) };
    redrawAll();
  });
  // leaving a piece (tap elsewhere, Tab away) keeps what was typed
  root.addEventListener('focusout', function (e) {
    var piece = e.target.closest && e.target.closest('.pe-edit.editing');
    if (!piece) return;
    setTimeout(function () {
      if (!piece.isConnected || !piece.classList.contains('editing')) return;
      if (piece.contains(document.activeElement)) return;
      close(piece, true);
    }, 150);
  });

  // ---------- saving ----------
  async function save(btn) {
    var open1 = document.querySelector('.pe-edit.editing');
    if (open1) close(open1, true);
    var list = changes();
    if (!list.length) return;
    var b = st.d.b;
    if (!clean(b.name)) { toast('名前が空です'); return; }
    btn = document.querySelector('[data-pe-save]') || btn;
    if (btn) { btn.disabled = true; btn.textContent = '保存中…'; }
    function fail(msg) { toast(msg); var x = document.querySelector('[data-pe-save]'); if (x) { x.disabled = false; x.textContent = '保存する'; } }
    // nobody else changed the entry since it was opened (a contributor, an AI research, another tab)
    var fresh = await sb.from('cultivars').select('*').eq('id', st.id).single();
    if (fresh.error || !fresh.data) return fail('読み込めませんでした: ' + ((fresh.error && fresh.error.message) || '記録がありません'));
    var f = fresh.data, s = st.snap;
    var watch = ['cultivar_name', 'genus', 'type', 'tags', 'aliases', 'locality', 'origins', 'selected_from_id'];
    if (watch.some(function (k) { return !same(f[k], s[k]); })) return fail('開いたあとに、この記録がほかで変わりました。「取り消す」で読み込み直してから、もう一度書き換えてください。');

    var up = {};
    var s0 = basicsOf(s);
    // a new name goes through the same rename as the public edit (update_with_edit_key_hash): the photos, the
    // favourites and the votes, which are kept under the name, move with it, the old name stays as another name,
    // and a species' numbered plants are renamed with it. Before, the name alone changed and the photos fell off.
    var newName = b.name !== s0.name ? clean(b.name) : '';
    if (newName && (window.allCultivars || []).some(function (x) { return x.id !== st.id && x.cultivar_name === newName; })) return fail('「' + newName + '」はもう収録されています');
    if ((b.from || null) !== (s0.from || null)) up.selected_from_id = b.from || null;
    if (b.genus !== s0.genus) up.genus = b.genus;
    if (b.par !== s0.par || b.clone !== s0.clone) {
      var type = b.par === 'seedling' ? 'seedling' : b.clone ? 'clone' : (b.par === 'species' ? 'species' : 'hybrid');
      up.type = type;
      // the parentage tag goes on Hybrid and Clone rows only; the other tags stay (same rule as the old form)
      var kept = (s.tags || []).filter(function (t) { return !/^parentage:/.test(t); });
      if (type === 'hybrid' || type === 'clone') kept.push('parentage:' + b.par);
      up.tags = kept.length ? kept : null;
    }
    if (!same(b.aliases, s0.aliases)) up.aliases = b.aliases.length ? b.aliases : null;
    if (b.locality !== s0.locality) up.locality = clean(b.locality) || null;

    var origins = clone(st.d.origins);
    var files = st.d.files;
    if (files.mother || files.father) {
      var fr = null; origins.forEach(function (o) { if (o && o._type === 'formula') fr = o; });
      if (!fr) { fr = { _type: 'formula', formula: {} }; origins.push(fr); }
      fr.formula = fr.formula || {};
      var safe = clean(b.name).replace(/[^a-zA-Z0-9]/g, '_');
      for (var role of ['mother', 'father']) {
        if (!files[role]) continue;
        try {
          var comp = await compressImage(files[role].file);
          // a 非公開 seedling's photo goes to its owner's private folder (12-13)
          var to = window.parentPhotoTargetFor ? window.parentPhotoTargetFor(cur() || st.snap, b.name, role)
            : { bucket: 'gallery-images', path: 'seedling-parents/' + safe + '/' + role + '_' + Date.now() + '.jpg' };
          if (!to.stored) to.stored = to.path;
          var r = await sb.storage.from(to.bucket).upload(to.path, comp, { contentType: 'image/jpeg', upsert: false });
          if (r.error) return fail((role === 'mother' ? '母株' : '父株') + 'の写真を送れませんでした: ' + r.error.message);
          fr.formula[role + 'Photo'] = to.stored;
        } catch (err) { return fail('写真を読めませんでした: ' + err.message); }
      }
    }
    // records whose words or fields changed keep the kind they belong to
    origins.forEach(function (o, i) {
      if (!o || o._type) return;
      if (o.structured && !same(o.structured, s.origins && s.origins[i] && s.origins[i].structured)) o.structured.origin_type = o.structured.origin_type || up.type || s.type || 'species';
    });
    up.updated_at = new Date().toISOString();

    // the records go through admin_save_origins (12-08): a person's words are protected in the database
    // (cultivars_origins_guard, no exemption for a plain update), and the owner wants the admin's own corrections in
    // this screen to pass (「1にする」: e.g. Tezula → SKG in 'Red Crystallinum'). The change is still kept in
    // origin_history and can be undone; AI runs and bulk fixes stay blocked. Before that SQL is in, the old direct
    // update is used, as before.
    var originsSaved = false;
    // records added or voted on since this screen was opened are kept (12-22, admin-main.js mergeOrigins)
    if (!same(origins, s.origins || []) && window.aoLatestOrigins) {
      var nowO = await window.aoLatestOrigins(st.id);
      if (nowO) origins = window.aoMergeOrigins(s.origins || [], origins, nowO);
    }
    if (!same(origins, s.origins || [])) {
      var ro = await sb.rpc('admin_save_origins', { p_cultivar_id: st.id, p_origins: origins });
      var missing = ro.error && (ro.error.code === 'PGRST202' || /admin_save_origins/.test(ro.error.message || ''));
      if (missing) up.origins = origins;
      else if (ro.error) return fail('保存できませんでした: ' + ro.error.message);
      else if (ro.data && ro.data.success === false) return fail('保存できませんでした: ' + (ro.data.error || ''));
      else originsSaved = true;
    }

    var rest = Object.keys(up).filter(function (k) { return k !== 'updated_at'; });
    if (rest.length) {
      var res = await sb.from('cultivars').update(up).eq('id', st.id).select('id');
      if (res.error) return fail((originsSaved ? '由来の記録は保存しましたが、ほかの項目は' : '') + '保存できませんでした: ' + res.error.message);
      if (res.data && !res.data.length) return fail('保存が許可されませんでした（権限）');
    }
    if (newName) {
      var rn = await sb.rpc('update_with_edit_key_hash', { p_cultivar_name: s.cultivar_name, p_new_cultivar_name: newName });
      var rd = rn.data || {};
      if (rn.error || rd.success === false) {
        toast('名前のほかは保存しました。名前は変えられませんでした: ' + ((rn.error && rn.error.message) || rd.error || ''));
        st = null; await loadAllCultivars(); if (window.loadDashboard) window.loadDashboard();
        return;
      }
    }
    Object.keys(files).forEach(function (k) { if (files[k].preview) URL.revokeObjectURL(files[k].preview); });
    toast('保存しました（' + list.join('、') + '）');
    st = null;
    await loadAllCultivars();
    if (window.loadDashboard) window.loadDashboard();
  }

  // ---------- the old buttons open this page ----------
  window.editCultivar = function (id) {
    window.openEntry(id);
    setTimeout(function () { var el = document.querySelector('[data-pe="b.name"]'); if (el) open(el); }, 50);
  };
  window.editOrigin = function (id, i) {
    window.openEntry(id);
    setTimeout(function () {
      var el = document.querySelector('[data-pe="o.' + i + '.body"]');
      if (el) { el.scrollIntoView({ block: 'center' }); open(el); }
    }, 50);
  };

  // leaving the page with unsaved changes asks first
  var show0 = window.showSection;
  window.showSection = function (section, navKey) {
    var onEntry = !document.getElementById('sec-entry').classList.contains('hidden');
    if (onEntry && section !== 'entry' && isDirty() && !confirm('保存していない変更があります。保存せずに移りますか？')) return;
    if (onEntry && section !== 'entry') st = null;
    return show0(section, navKey);
  };
  // admin.html's own handlers call showSection by its global name
  try { showSection = window.showSection; } catch (e) { /* not reassignable */ }
  var openEntry0 = window.openEntry;
  window.openEntry = function (id) {
    if (st && st.id !== Number(id) && isDirty() && !document.getElementById('sec-entry').classList.contains('hidden')
      && !confirm('保存していない変更があります。保存せずにほかの記録を開きますか？')) return;
    if (st && st.id !== Number(id)) st = null;
    return openEntry0(id);
  };
  window.addEventListener('beforeunload', function (e) { if (isDirty()) { e.preventDefault(); e.returnValue = ''; } });
})();
