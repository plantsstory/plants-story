/* ============================================================
   ARCHIVE LAYER
   Front-page modules (ledger stats, story of the day, index,
   timeline), the entries ledger, the specimen label and the
   related-entries block on the detail page.
   Reads the in-memory cultivar store built by app-core.js.
   ============================================================ */
// 12-16: a plant page's real address for a link (Ctrl/⌘-click and a long press open it in a new tab; a plain tap
// still moves inside the page through the data-nav handler)
// 12-22 (Yuta 「それも直して」): the verification note (written in Japanese by the admin) in English. The admin's set
// phrases are put in English; a note in other words is left out of the English page rather than shown in Japanese.
// (tests/gallery-zoom.test.js)
function verifyNoteEn(note) {
  var s = String(note || '').trim(), own = /[（(]自己投稿[)）]$/.test(s);
  s = s.replace(/[（(]自己投稿[)）]$/, '').trim();
  var known = [
    [/^IPNI・WCVP（GBIF）の記載者・発表年・出版物・分布と照合$/, 'checked against IPNI and WCVP (GBIF): author, year, publication and distribution'],
    [/^IPNI・WCVP（GBIF）と照合し、照合元に無い記述を削除$/, 'checked against IPNI and WCVP (GBIF); statements not found there were removed'],
    [/^IPNI・GBIF（WCVP）の記載者・発表年・出版物と照合$/, 'checked against IPNI and GBIF (WCVP): author, year and publication'],
    [/^出典（Tier (\d)）を確認$/, 'source (tier $1) checked'],
    [/^IPNI と照合$/, 'checked against IPNI']
  ];
  for (var i = 0; i < known.length; i++) if (known[i][0].test(s)) return s.replace(known[i][0], known[i][1]) + (own ? ' (own post)' : '');
  return /[぀-ヿ㐀-鿿！-～、。]/.test(s) ? '' : s;
} // end verifyNoteEn
function aoEntryHref(name) {
  var b = (typeof _basePath === 'string') ? _basePath : '/';
  return (typeof window.entryPathOf === 'function') ? b + window.entryPathOf(name) + '/' : '#';
}
(function () {
  'use strict';

  var base = (typeof _basePath === 'string') ? _basePath : '/';
  // files (images, data, scripts) are under the site's root; base is the pages' (root + 'en/' on the English pages)
  var root = (typeof _rootPath === 'string') ? _rootPath : base;

  function lang() { return (window.currentLang === 'en') ? 'en' : 'jp'; }
  function T(key) { return (typeof t === 'function') ? t(key) : key; }
  // 12-20 (便1): the new look (html.ao-new, the admin's trial: js/plants.js window.aoNewUi). Everything it changes
  // below is asked here; the public look draws as before
  function aoNew() { return !!(window.aoNewUi && window.aoNewUi()); }
  // gap review 12-20 (7, README §2): in the new look the full posting form and 原種Clone（ネームド個体） are the team's
  // (the admin's). Today only the admin has the new look, so this changes nothing until it opens to everyone
  function aoNotTeam() { var u = window._currentUser; return aoNew() && !(u && u.app_metadata && u.app_metadata.role === 'admin'); }
  // anyone else's way to /contribute (a link, or the address) opens 株を追加 instead. Editing keeps the form; the
  // admin keeps everything.
  // Owner 12-20 「自分の実生」 is the only 実生 way in the new look: 「この品種を親に実生を記録」, 「＋ 実生を追加」 and any other
  // data-contribute-type="seedling" link open 株を追加 on 自分の実生, for the admin too (the admin's old 実生 form is in
  // 株を追加's 運営 fold, which marks its own tap with window._aoOldSeedForm). The name of the page it was tapped on
  // becomes the 母 only when it is one of the person's own plants (plant-register.js seedMother)
  (function () {
    function sheetOn() { return aoNew() && !!(window.aoPlantRegister && window.aoPlantRegister.wanted()); }
    function toSheet() { return aoNotTeam() && sheetOn(); }
    function pageName() {
      var pc = document.getElementById('page-cultivar'), h = pc && pc.classList.contains('active') ? pc.querySelector('h1') : null;
      return h && typeof h1Key === 'function' ? String(h1Key(h) || '').replace(' [Seedling]', '') : '';
    }
    var kept = 0;
    document.addEventListener('click', function (e) {
      var a = e.target && e.target.closest ? e.target.closest('[data-nav="contribute"]') : null;
      if (!a) return;
      if (a.getAttribute('data-edit') === 'true') { kept = Date.now(); return; }
      if (a.getAttribute('data-contribute-type') === 'seedling') {
        if (!sheetOn() || Date.now() - (window._aoOldSeedForm || 0) < 1500) { kept = Date.now(); return; }
        e.preventDefault();
        e.stopImmediatePropagation();
        window._aoPlantIntent = null;
        window.aoPlantRegister.open({ seed: true, mother: a.id === 'detail-add-seedling' ? pageName() : '' });
        return;
      }
      if (!toSheet()) return;
      e.preventDefault();
      e.stopImmediatePropagation();
      window.aoPlantRegister.open();
    }, true);
    document.addEventListener('ao:page', function (e) {
      if (e.detail !== 'contribute' || Date.now() - kept < 1500 || !toSheet()) return;
      // after the router has written its own address (the first load writes /contribute after this event)
      setTimeout(function () {
        var pc = document.getElementById('page-contribute');
        if (!pc || !pc.classList.contains('active') || !toSheet()) return;
        if (typeof window.isContributeEditMode === 'function' && window.isContributeEditMode()) return;
        // the login's way back for a 実生 (?do=seedling) opens 自分の実生
        var seedDo = /[?&]do=seedling(?:&|$)/.test(location.search);
        if (typeof navigateTo === 'function') navigateTo('top', {}, false);
        try { history.replaceState({ page: 'top' }, '', base); } catch (er) { /* file:// */ }
        window.aoPlantRegister.open(seedDo ? { seed: true } : undefined);
      }, 0);
    });
  })();
  function L(ja, e) { return lang() === 'en' ? e : ja; }
  // a word the i18n file owns (data-i18n / data-i18n-placeholder) is taken over by the new look, and handed back
  // when the look goes (a language switch would otherwise put the old word back)
  function aoWord(el, attr, text) {
    if (!el) return;
    var k = el.getAttribute(attr);
    if (k) { el.setAttribute('data-ao-' + attr.slice(5), k); el.removeAttribute(attr); }
    if (attr === 'data-i18n-placeholder') el.placeholder = text; else el.textContent = text;
  }
  function aoWordBack(el, attr) {
    var k = el && el.getAttribute('data-ao-' + attr.slice(5));
    if (!k) return;
    el.setAttribute(attr, k);
    el.removeAttribute('data-ao-' + attr.slice(5));
    if (attr === 'data-i18n-placeholder') el.placeholder = T(k); else el.textContent = T(k);
  }
  var _aoHomeLook = null;   // the Home's new look (set in the 名札の図鑑 block below)
  function esc(s) {
    if (typeof escHtml === 'function') return escHtml(s == null ? '' : String(s));
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function clean(v) {
    if (v == null) return '';
    v = String(v).trim();
    if (!v || v === 'null' || v === 'undefined' || v === '不明' || /^unknown$/i.test(v) || /^n\/?a$/i.test(v)) return '';
    return v;
  }
  function yearOf(v) {
    var m = String(v == null ? '' : v).match(/(1[5-9]\d\d|20\d\d)/);
    return m ? parseInt(m[1], 10) : null;
  }
  function fmtDate(iso) {
    if (!iso) return '';
    var d = new Date(iso);
    if (isNaN(d.getTime())) return '';
    // the day in Japan, as the static pages print it: a reader abroad saw 2026.10.02 where the stub said 2026.10.03
    // (site check 2026-11-25)
    try { return d.toLocaleDateString('sv-SE', { timeZone: 'Asia/Tokyo' }).replace(/-/g, '.'); } catch (e) {}
    return d.getFullYear() + '.' + String(d.getMonth() + 1).padStart(2, '0') + '.' + String(d.getDate()).padStart(2, '0');
  }
  function visibleSlugs() {
    var m = {};
    (window._generaData || []).forEach(function (g) { m[g.slug] = g; });
    return m;
  }

  /* ---------- geography: turn a type locality into a country ---------- */
  var COUNTRIES = [
    'Colombia', 'Panama', 'Panamá', 'Peru', 'Perú', 'Ecuador', 'Mexico', 'México', 'Brazil', 'Brasil', 'Venezuela',
    'Costa Rica', 'Guatemala', 'Bolivia', 'French Guiana', 'Guyana', 'Suriname', 'Honduras', 'Nicaragua', 'Belize',
    'Cuba', 'Jamaica', 'Trinidad', 'Dominican Republic', 'Haiti', 'Puerto Rico', 'El Salvador', 'Paraguay', 'Argentina',
    'Indonesia', 'Madagascar', 'Australia', 'Philippines', 'Malaysia', 'Malaya', 'Nepal', 'China', 'New Guinea',
    'Papua New Guinea', 'Gabon', 'Mauritius', 'Thailand', 'Vietnam', 'Viet Nam', 'India', 'Sri Lanka', 'Myanmar',
    'Burma', 'Laos', 'Cambodia', 'Japan', 'Taiwan', 'Borneo', 'Sumatra', 'Java', 'Sulawesi', 'Cameroon', 'Congo',
    'Uganda', 'Tanzania', 'Kenya', 'Ethiopia', 'Nigeria', 'Ghana', 'West Africa', 'Réunion', 'Reunion', 'Comoros',
    'Seychelles', 'Fiji', 'Solomon Islands', 'Vanuatu', 'New Caledonia', 'Singapore'
  ];
  var CANON = { 'Panamá': 'Panama', 'Perú': 'Peru', 'México': 'Mexico', 'Brasil': 'Brazil', 'Malaya': 'Malaysia', 'Viet Nam': 'Vietnam', 'Burma': 'Myanmar', 'Reunion': 'Réunion', 'Borneo': 'Indonesia', 'Sumatra': 'Indonesia', 'Java': 'Indonesia', 'Sulawesi': 'Indonesia', 'New Guinea': 'Papua New Guinea' };
  var REGION_HINTS = [
    [/\b(Guna Yala|Kuna Yala|Comarca|Darién|Darien|Chiriqu[ií]|Bocas del Toro|Coclé|Cocle|Veraguas|Col[oó]n|Puerto Obald[ií]a)\b/i, 'Panama'],
    [/\b(Choc[oó]|Antioquia|Valle del Cauca|Buenaventura|Calima|Nari[nñ]o|Cauca|Risaralda|Caldas|Santander|Cundinamarca|Putumayo|Frontino|Murr[ií])\b/i, 'Colombia'],
    [/\b(Chiapas|Oaxaca|Veracruz|Tabasco|Yucat[aá]n)\b/i, 'Mexico'],
    [/\b(Morona|Gualaquiza|Zamora|Pastaza|Napo|Esmeraldas|Pichincha|Carchi|Los R[ií]os|Sucumb[ií]os|Orellana)\b/i, 'Ecuador'],
    [/\b(Queensland|New South Wales|Northern Territory)\b/i, 'Australia'],
    [/\b(Amazonas|Loreto|San Mart[ií]n|Hu[aá]nuco|Cusco|Cuzco|Junín|Junin)\b/i, 'Peru'],
    [/\b(Amapá|Amapa|Pará|Para|Amazonas|Bahia|Espírito Santo|Minas Gerais|Rio de Janeiro|São Paulo|Brazil North)\b/, 'Brazil']
  ];
  function countryOf(text) {
    text = clean(text);
    if (!text) return '';
    var i, best = '', bestAt = Infinity;
    for (i = 0; i < COUNTRIES.length; i++) {
      var c = COUNTRIES[i];
      var m = new RegExp('(^|[^A-Za-z])' + c.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '([^A-Za-z]|$)', 'i').exec(text);
      if (m && m.index < bestAt) { bestAt = m.index; best = CANON[c] || c; }
    }
    for (i = 0; i < REGION_HINTS.length; i++) {
      var r = REGION_HINTS[i][0].exec(text);
      if (r && r.index < bestAt) { bestAt = r.index; best = REGION_HINTS[i][1]; }
    }
    return best;
  }

  function countriesOf(text) {
    text = clean(text);
    if (!text) return [];
    var hits = [];
    COUNTRIES.forEach(function (c) {
      var m = new RegExp('(^|[^A-Za-z])' + c.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '([^A-Za-z]|$)', 'i').exec(text);
      if (m) hits.push({ at: m.index, c: CANON[c] || c });
    });
    REGION_HINTS.forEach(function (h) { var m = h[0].exec(text); if (m) hits.push({ at: m.index, c: h[1] }); });
    hits.sort(function (a, b) { return a.at - b.at; });
    var out = [];
    hits.forEach(function (h) { if (out.indexOf(h.c) === -1) out.push(h.c); });
    return out;
  }

  /* ---------- entry description ---------- */
  function topOrigin(entry) {
    var os = ((entry && entry.origins) || []).filter(function (o) { return o && !o._type; });
    os.sort(function (a, b) { return (parseInt(b.trust, 10) || 0) - (parseInt(a.trust, 10) || 0); });
    return os[0] || null;
  }
  function describe(fullName, entry, type) {
    entry = entry || {};
    var displayName = fullName.replace(' [Seedling]', '');
    var genus = displayName.split(' ')[0];
    var epithet = displayName.slice(genus.length + 1);
    var o = topOrigin(entry);
    var s = (o && o.structured) || {};
    type = type || entry._type || (o && o.structured && o.structured.origin_type) || 'species';
    var d = {
      fullName: fullName, displayName: displayName, genus: genus, epithet: epithet, type: type,
      origin: o, trust: o ? (parseInt(o.trust, 10) || 0) : 0,
      id: entry._id || null, createdAt: entry._created_at || '', updatedAt: entry._updatedAt || '',
      formula: entry.formula || null
    };
    d.author = clean(s.author_name);
    d.pubYear = yearOf(s.publication_year) || yearOf(o && o.discovery_year);
    d.collector = clean(s.collector);
    d.colYear = yearOf(s.collection_year);
    d.locality = clean(s.type_locality);
    d.habitat = clean(s.known_habitats) || clean(o && o.native_region);
    d.rangeNotes = rangeNotesOf(s);
    d.country = countryOf(d.locality) || countryOf(d.habitat);
    // no type locality and a range of several countries: the one shown is only the first of them (board 16 T6)
    d.countryMore = !countryOf(d.locality) && countriesOf(d.habitat).length > 1;
    // a Clone with a namer and no breeder: the record's discoverer_or_breeder is that namer, not a breeder (12-22,
    // docs/ai-fill-rules.md 5-2: AI Clone records showed the person who named the plant as 作出者)
    d.breeder = clean(s.breeder) || (type === 'clone' && clean(s.namer) ? '' : clean(o && o.discoverer_or_breeder));
    d.namer = clean(s.namer);
    d.namingYear = yearOf(s.naming_year);
    d.sowing = clean(s.sowing_date);
    d.year = d.pubYear || d.namingYear || yearOf(d.sowing);
    // a contributor's record speaks in their own words: the body first (notes are only what the body does not say)
    var byPerson = o && (o.source_type === 'manual' || (o.author && o.author.isAI === false)) && !o.body_generated;
    d.text = byPerson ? (clean(o.body) || clean(s.notes) || '') : (clean(s.notes) || clean(o && o.body) || '');
    // a % is shown only for a record that cites something (same rule as the record head)
    // records a reader sees (AI drafts left out): two or more → the label says it is drawn from the top one
    d.recordCount = window.RecordGate ? window.RecordGate.visibleCount({ origins: entry.origins || [] }) : 0;
    d.hasSources = !!o && (o.source_type === 'ipni_powo' || (o.sources || []).some(function (x) { return x && clean(x.url); }) || !!clean(o.source_url));
    d.textEn = clean(o && o.body_en) || d.text;
    // a person's words in each language: the body where it is written in that language, an approved translation,
    // or nothing while the translation waits for the owner (11-27); the story then picks another entry
    if (byPerson && clean(o.body) && window.RecordText) {
      var rtJ = window.RecordText.recordText(o, 'jp'), rtE = window.RecordText.recordText(o, 'en');
      d.text = rtJ.state === 'pending' ? '' : rtJ.text;
      d.textEn = rtE.state === 'pending' ? '' : rtE.text;
    }
    var sf = (s.formula && typeof s.formula === 'object') ? s.formula : {};
    var dbp = entry._parents || [];
    d.parentA = clean(dbp[0]) || clean((d.formula && d.formula.parentA) || sf.parentA || s.parentA || s.parent_a);
    d.parentB = clean(dbp[1]) || clean((d.formula && d.formula.parentB) || sf.parentB || s.parentB || s.parent_b);
    d.speciesStatus = clean(s.species_status);
    d.originRegion = clean(s.origin_region);
    d.workingNameOrigin = clean(s.working_name_origin);
    d.tradeNames = Array.isArray(s.trade_names) ? s.trade_names.map(clean).filter(Boolean) : [];
    d.introducedBy = clean(s.introduced_by);
    // an individual: its number as typed, how the plant came to its keeper, and from whom (11-03)
    d.indCode = clean(s.individual_code);
    d.acquisition = clean(s.acquisition);
    d.acquiredFrom = clean(s.acquired_from);
    d.closestSpecies = clean(s.closest_species);
    d.qualifier = entry._qualifier || null;
    d.aliases = entry._aliases || [];
    d.tags = entry._tags || [];
    d.selectedFrom = entry._selectedFrom || null;
    d.formulaStatus = entry._formulaStatus || null;
    d.absent = (s.absent && typeof s.absent === 'object') ? s.absent : {};
    // Record gate (shared module): 'ok' | 'unrecorded' | 'researching' | 'none'
    d.state = (window.RecordGate && typeof window.recForGate === 'function' && type !== 'seedling') ? window.RecordGate.state(window.recForGate(fullName, entry, { type: type })) : 'ok';
    d.missing = (d.state === 'unrecorded' && window.RecordGate) ? window.RecordGate.gate(window.recForGate(fullName, entry, { type: type })).missing : [];
    // an individual (numbered or named plant of a species) is marked by its tag only (BOARD 09-07);
    // a Clone selected from another clone keeps its own page in the index
    d.isIndividual = d.tags.indexOf('individual') !== -1;
    // a synonym (board 16 T1): listed under its own name, counted apart from the species, and pointing to the
    // accepted name by the id in its tag
    d.isSynonym = d.type === 'species' && d.tags.indexOf('synonym') !== -1;
    d.synonymOf = (d.tags.filter(function (t) { return /^synonym_of:\d+$/.test(t); })[0] || '').replace('synonym_of:', '') || null;
    // an individual is numbered or named, never bred: the person who gave the number is its namer (board 15 T1)
    if (d.isIndividual) { d.namer = d.namer || d.breeder; d.breeder = ''; }
    // tag breeder_unconfirmed: the record says 「〜に由来するとされる」, not that the person bred it. The name stays on
    // the label with that reservation, and is left out of the list line, the share text and the people index (T3)
    if (d.tags.indexOf('breeder_unconfirmed') !== -1) { d.breederSaid = d.breeder; d.breeder = ''; }
    d.verifiedAt = entry._verifiedAt || null;
    d.verificationNote = clean(entry._verificationNote);
    d.nameStatus = entry._nameStatus || null;
    d.formLocality = clean(entry._locality);
    d.creator = clean(d.formula && d.formula.creatorName);
    d.href = base + (window.entryPathOf ? window.entryPathOf(genus + ' ' + epithet) : genus.toLowerCase() + '/' + encodeURIComponent(epithet)) + '/';   // the canonical form (no 301)
    // the name readers see (T69: undescribed species stored without sp.); displayName stays the stored key
    d.shownName = window.EntryMeta ? window.EntryMeta.name({ cultivar_name: displayName, type: type, origins: entry.origins || [], species_qualifier: entry._qualifier }) : displayName;
    // the same number from a second person is stored as 「… 'RA1' (name)」: the bracket is a storage key, and the
    // person is shown on a line of their own instead (board 15 T4)
    if (d.isIndividual) d.shownName = d.shownName.replace(/(['’])\s+\([^()]*\)$/, '$1');
    return d;
  }
  // "T. B. Croat" / "O.Ortiz" / "Croat" all index under the surname "Croat";
  // standard abbreviations ("N.E.Br.", "Mast.") and full names ("Tim Anderson") stay as written.
  // a key the people authority marks alias_of folds into that person ("M. A. Pérez-Farrera" -> "Pérez-Farr.")
  function personKey(p) {
    var k = personKeyRaw(p);
    var a = (typeof _authority !== "undefined" && _authority && _authority[k]) || null;
    return a && a.alias_of ? a.alias_of : k;
  }
  function personKeyRaw(p) {
    p = p.replace(/\s+/g, ' ').trim();
    var tokens = p.split(' ');
    if (tokens.length === 1) {
      var m = p.match(/^(?:[A-Z]\.)+([A-Z][a-z]{2,})$/); // "O.Ortiz", "R.N.Cirino"
      return m ? m[1] : p;
    }
    var rest = tokens.filter(function (tk) { return !/^(?:[A-Z]\.)+$/.test(tk) && !/^[A-Z]$/.test(tk); });
    if (rest.length === 1 && /^[A-Z][a-z]{2,}$/.test(rest[0])) return rest[0]; // initials + surname
    return p;
  }
  function splitPeople(v) {
    v = clean(v);
    if (!v) return [];
    v = v.replace(/\([^)]*\)/g, ' ');           // basionym authors "(Sims) G.Don" -> G.Don
    return v.split(/\s*(?:&|,|\bet\b|\bex\b|;|\/|×)\s*/).map(function (p) { return personKey(p.trim()); }).filter(function (p) { return p.length > 1; });
  }
  function peopleOf(d) {
    var out = [];
    [d.author, d.collector, d.breeder, d.namer, d.creator].forEach(function (v) {
      splitPeople(v).forEach(function (p) { if (out.indexOf(p) === -1) out.push(p); });
    });
    return out;
  }
  // [{key, role}] — role order matters for the people index
  function peopleRolesOf(d) {
    var out = [];
    function push(v, role) { splitPeople(v).forEach(function (p) { if (!out.some(function (x) { return x.key === p; })) out.push({ key: p, role: role }); }); }
    // Seedling notes are personal records: their growers are listed apart from breeders of named plants
    var breederRole = d.type === 'seedling' ? 'grower' : 'breeder';
    push(d.author, 'author'); push(d.collector, 'collector'); push(d.breeder, breederRole); push(d.namer, 'namer'); push(d.creator, breederRole); push(d.introducedBy, 'introducer');
    return out;
  }
  function personSlug(name) {
    return String(name).toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-+|-+$/g, '');
  }
  function peopleIndex(all) {
    var map = {};
    all.forEach(function (d) {
      peopleRolesOf(d).forEach(function (pr) {
        var p = map[pr.key] || (map[pr.key] = { key: pr.key, slug: personSlug(pr.key), roles: {}, entries: [] });
        p.roles[pr.role] = (p.roles[pr.role] || 0) + 1;
        if (p.entries.indexOf(d) === -1) p.entries.push(d);
      });
    });
    return Object.keys(map).map(function (k) { return map[k]; })
      .sort(function (a, b) { return b.entries.length - a.entries.length || a.key.localeCompare(b.key); });
  }
  // Wrap each person in an author string with a link to their page ("Croat & O.Ortiz" -> two links)
  function linkPeople(raw) {
    raw = clean(raw);
    if (!raw) return '';
    return raw.split(/(\s*(?:&|,|;|\/|\bex\b|\bet\b)\s*)/).map(function (part, i) {
      if (i % 2 === 1) return esc(part);
      var key = personKey(part.replace(/\([^)]*\)/g, ' ').trim());
      if (key.length < 2) return esc(part);
      return '<a href="' + esc(base + 'people/' + encodeURIComponent(personSlug(key)) + '/') + '" data-nav="people" data-person="' + esc(personSlug(key)) + '">' + esc(part) + '</a>';
    }).join('');
  }
  window.aoLinkPeople = linkPeople;
  // 12-19 opening-day switch (RecordGate.listed, record-gate.js): false for a new name waiting for its kind, which
  // then opens by its address only and is in none of the lists below. True for every name while the switch is off.
  function listedEntry(e) { return !(window.RecordGate && window.RecordGate.listed) || window.RecordGate.listed(e); }
  function collectAll() {
    var vis = visibleSlugs();
    var out = [];
    var store = window.cultivarData || (typeof cultivarData !== 'undefined' ? cultivarData : {});
    Object.keys(store).forEach(function (name) {
      var slug = name.split(' ')[0].toLowerCase();
      if (!vis[slug] || !listedEntry(store[name])) return;
      out.push(describe(name, store[name], store[name]._type));
    });
    return out;
  }
  function waitForData(cb) {
    var tries = 0;
    (function tick() {
      if (window._dataFullyLoaded) { cb(); return; }
      if (++tries > 200) return;
      setTimeout(tick, 150);
    })();
  }
  function thumbUrl(displayName, w) {
    var map = (typeof _thumbMap !== 'undefined') ? _thumbMap : (window._thumbMap || {});
    var p = map[displayName];
    if (!p || !window._SUPABASE_URL) return '';
    return window.galleryImg ? window.galleryImg(p, w || 800) : window._SUPABASE_URL + '/storage/v1/object/public/gallery-images/' + p;
  }
  function link(d, inner, extraClass) {
    return '<a href="' + esc(d.href) + '" data-nav="cultivar" data-key="' + esc(d.fullName) + '"' + (extraClass ? ' class="' + extraClass + '"' : '') + '>' + inner + '</a>';
  }
  function yearSpan(y) { return y ? '<span class="year">' + y + '</span>' : ''; }
  function joinParts(parts) { return parts.filter(Boolean).join(' · '); }

  /* citation line for list rows and ledger ("T.Moore · 1878 · Colombia") */
  function citeHtml(d) {
    if (d.type === 'species') {
      return joinParts([esc(d.author), yearSpan(d.pubYear), esc(d.country ? countryLabel(d.country) : d.locality)]);
    }
    var who = d.breeder || d.namer || d.creator;
    if (!who && !d.year) return '';
    var label = d.isIndividual ? T('cite_numbered') : d.type === 'clone' && !d.breeder && d.namer ? T('cite_namer') : T('cite_breeder');
    return joinParts([who ? (lang() === 'en' ? label + ' ' + esc(who) : label + ' ' + esc(who)) : '', yearSpan(d.year)]);
  }
  /* ---------- one list line for every list (BOARD 10-07 T62) ----------
     line 1: name, and one state at the right end; line 2: [date ·] kind · person · year · country */
  var COUNTRY_JA = { 'Colombia': 'コロンビア', 'Ecuador': 'エクアドル', 'Panama': 'パナマ', 'Peru': 'ペルー', 'Mexico': 'メキシコ',
    'Costa Rica': 'コスタリカ', 'Brazil': 'ブラジル', 'Bolivia': 'ボリビア', 'Venezuela': 'ベネズエラ', 'Guatemala': 'グアテマラ',
    'Honduras': 'ホンジュラス', 'Nicaragua': 'ニカラグア', 'Belize': 'ベリーズ', 'El Salvador': 'エルサルバドル', 'Guyana': 'ガイアナ',
    'French Guiana': 'フランス領ギアナ', 'Suriname': 'スリナム', 'Argentina': 'アルゼンチン', 'Paraguay': 'パラグアイ', 'Cuba': 'キューバ',
    'Jamaica': 'ジャマイカ', 'Trinidad and Tobago': 'トリニダード・トバゴ', 'Dominican Republic': 'ドミニカ共和国', 'Puerto Rico': 'プエルトリコ',
    'Indonesia': 'インドネシア', 'Malaysia': 'マレーシア', 'Thailand': 'タイ', 'Vietnam': 'ベトナム', 'Philippines': 'フィリピン',
    'Papua New Guinea': 'パプアニューギニア', 'Trinidad': 'トリニダード', 'Australia': 'オーストラリア', 'Japan': '日本', 'Taiwan': '台湾', 'China': '中国' };
  // WCVP level-3 region names as they appear in the distribution field (BOARD 10-07 T71)
  var REGION_JA = { 'Angola': 'アンゴラ', 'Assam': 'アッサム', 'Bangladesh': 'バングラデシュ', 'Benin': 'ベナン',
    'Bismarck Archipelago': 'ビスマルク諸島', 'Borneo': 'ボルネオ', 'Brazil North': 'ブラジル北部', 'Brazil Northeast': 'ブラジル北東部',
    'Burundi': 'ブルンジ', 'Cambodia': 'カンボジア', 'Cameroon': 'カメルーン', 'Central African Republic': '中央アフリカ共和国',
    'China South-Central': '中国中南部', 'Comoros': 'コモロ', 'Darién': 'ダリエン', 'Equatorial Guinea': '赤道ギニア', 'Ethiopia': 'エチオピア',
    'Gabon': 'ガボン', 'Ghana': 'ガーナ', 'Guinea': 'ギニア', 'Gulf of Guinea Is.': 'ギニア湾諸島', 'Ivory Coast': 'コートジボワール',
    'Jawa': 'ジャワ', 'Kenya': 'ケニア', 'Laos': 'ラオス', 'Lesser Sunda Is.': '小スンダ列島', 'Liberia': 'リベリア', 'Madagascar': 'マダガスカル',
    'Malawi': 'マラウイ', 'Malaya': 'マレー半島', 'Maluku': 'マルク諸島', 'Mauritius': 'モーリシャス', 'Mexico Southeast': 'メキシコ南東部',
    'Mozambique': 'モザンビーク', 'Myanmar': 'ミャンマー', 'Netherlands Antilles': 'オランダ領アンティル', 'New Caledonia': 'ニューカレドニア',
    'New Guinea': 'ニューギニア', 'New South Wales': 'ニューサウスウェールズ', 'Queensland': 'クイーンズランド', 'Nigeria': 'ナイジェリア', 'Norfolk Is.': 'ノーフォーク島',
    'Réunion': 'レユニオン', 'Rwanda': 'ルワンダ', 'Senegal': 'セネガル', 'Seychelles': 'セーシェル', 'Sierra Leone': 'シエラレオネ',
    'Sudan': 'スーダン', 'Sulawesi': 'スラウェシ', 'Sumatera': 'スマトラ', 'Tanzania': 'タンザニア', 'Trinidad-Tobago': 'トリニダード・トバゴ',
    'Uganda': 'ウガンダ', 'Venezuelan Antilles': 'ベネズエラ領アンティル諸島', 'Windward Is.': 'ウィンドワード諸島', 'Zaire': 'コンゴ民主共和国',
    'Zambia': 'ザンビア', 'Zimbabwe': 'ジンバブエ' };
  function regionJa(r) { return COUNTRY_JA[r] || REGION_JA[r] || ''; }
  function countryLabel(c) { c = clean(c); if (!c) return ''; return lang() === 'en' ? c : (regionJa(c) || c); }
  // "Colombia (Valle del Cauca)" -> コロンビア（Valle del Cauca）; '' when the name is not in the tables
  function regionLabel(r) {
    var m = r.match(/^(.+?)\s*\((.+)\)$/);
    var head = m ? m[1] : r, ja = regionJa(head);
    if (!ja) return '';
    if (lang() === 'en') return r;
    return m ? ja + '（' + m[2] + '）' : ja;
  }
  // a note on one region of a distribution (12-23, owner 「注記を付けて」): structured.range_notes, a list of
  // { region, basis: 'cultivated', count, detail, source, url }. 'cultivated' = the region's only record is a plant in
  // cultivation (carlablackiae: Colombia rests on one cultivated collection, Ortiz et al. 2020). The region stays in the
  // distribution, goes last, and carries the note. Region names are English, as in known_habitats.
  function rangeNotesOf(s) {
    var list = s && Array.isArray(s.range_notes) ? s.range_notes : [];
    return list.filter(function (n) { return n && clean(n.region) && n.basis === 'cultivated'; });
  }
  function rangeNoteFor(notes, region) {
    var c = countryOf(region) || clean(region);
    return (notes || []).filter(function (n) { return n.region === region || (c && countryOf(n.region) === c); })[0] || null;
  }
  function rangeNoteText(n) {
    var k = parseInt(n.count, 10) || 1;
    return T(k === 1 ? 'range_note_cultivated_one' : 'range_note_cultivated').replace('{n}', k);
  }
  window.aoRangeNoteText = rangeNoteText;
  // the distribution cell: a list of known regions shows four, the rest behind a button; free text stays as written
  var DIST_SHOWN = 4;
  function distributionHtml(v, notes) {
    v = clean(v);
    if (!v) return '';
    var parts = v.split(/\s*,\s*/).filter(Boolean);
    var labels = parts.map(regionLabel);
    var sep = lang() === 'en' ? ', ' : '、';
    if (notes && notes.length && labels.every(Boolean)) {
      var plain = [], noted = [];
      parts.forEach(function (p, i) {
        var n = rangeNoteFor(notes, p);
        if (!n) { plain.push(esc(labels[i])); return; }
        var t = esc(lang() === 'en' ? ' (' + rangeNoteText(n) + ')' : '（' + rangeNoteText(n) + '）');
        if (clean(n.url) && /^https:\/\//.test(n.url)) t = '<a class="dist-note" href="' + esc(n.url) + '" target="_blank" rel="noopener"' + (clean(n.source) ? ' title="' + esc(n.source) + '"' : '') + '>' + t + '</a>';
        noted.push(esc(labels[i]) + t);
      });
      return plain.concat(noted).join(esc(sep));
    }
    if (parts.length < 2 || labels.some(function (x) { return !x; })) return esc(countryLabel(v));
    if (labels.length <= DIST_SHOWN + 1) return esc(labels.join(sep));
    var rest = labels.slice(DIST_SHOWN);
    return esc(labels.slice(0, DIST_SHOWN).join(sep))
      + '<span class="dist-rest" hidden>' + esc(sep + rest.join(sep)) + '</span>'
      + ' <a href="#" role="button" class="dist-more" aria-expanded="false">' + esc(T('dist_more').replace('{n}', rest.length)) + '</a>';
  }
  document.addEventListener('click', function (e) {
    var b = e.target.closest && e.target.closest('.dist-more');
    if (!b) return;
    e.preventDefault();
    var rest = b.previousElementSibling;
    if (rest && rest.classList.contains('dist-rest')) rest.hidden = false;
    b.remove();
  });
  window.countryLabel = countryLabel;
  function isUndescribed(d) {
    var q = String(d.qualifier || '').toLowerCase().replace(/\./g, '');
    return q === 'sp' || q === 'aff' || q === 'cf' || (!!d.speciesStatus && d.speciesStatus !== 'described');
  }
  // 原種 / Hybrid / 不明, with ・Clone when the name covers one plant only (owner, 11-25; EntryMeta.kind)
  function kindWord(d) {
    var en = typeof currentLang !== 'undefined' && currentLang === 'en';
    if (d.isIndividual) return window.EntryMeta ? window.EntryMeta.kind({ type: 'clone', tags: ['individual'] }, en) : T('kind_individual');
    if (d.isSynonym) return T('kind_synonym');
    if (d.type === 'species') return String(d.qualifier || '').toLowerCase().replace(/\./g, '') === 'cf' ? T('kind_cf') : isUndescribed(d) ? T('kind_undescribed') : T('kind_species');
    if (d.type === 'seedling') return T('kind_seedling');
    if (window.EntryMeta) return window.EntryMeta.kind({ type: d.type, tags: d.tags }, en);
    return d.type === 'hybrid' ? 'Hybrid' : d.type === 'clone' ? 'Clone' : String(d.type || '');
  }
  function entrySubHtml(d, opts) {
    opts = opts || {};
    var parts = [];
    if (opts.date) parts.push('<span class="num">' + esc(opts.date) + '</span>');
    parts.push(esc(kindWord(d)));
    if (d.nameStatus === 'trade' && d.type !== 'species') parts.push(esc(T('kind_trade_name')));
    var species = d.type === 'species' && !d.isIndividual;
    if (!opts.noPerson) {
      if (species) { if (d.author) parts.push(esc(d.author)); }
      else {
        var who = d.breeder || d.creator;
        if (who) parts.push(esc(T('cite_breeder')) + ' ' + esc(who));
        else if (d.namer) parts.push(esc(T(d.isIndividual ? 'cite_numbered' : 'cite_namer')) + ' ' + esc(d.namer));
      }
    }
    if (species) { if (d.pubYear) parts.push(yearSpan(d.pubYear)); }
    else if (d.namingYear) parts.push('<span class="num">' + d.namingYear + '</span>');
    if (!opts.noCountry && species && d.country) parts.push(esc(countryLabel(d.country)) + (d.countryMore ? esc(T('country_more')) : ''));
    return segsHtml(parts);
  }
  // each part kept whole on a line (no 'パ／ナマ'); a line may break after the 「、」, which belongs to the part before it
  // (12-25: standing between two parts it could begin a line)
  function segsHtml(parts) {
    var en = lang() === 'en', last = parts.length - 1;
    return parts.map(function (x, i) { return '<span class="entry__seg">' + x + (LABEL && i < last ? (en ? ',' : '、') : '') + '</span>'; }).join(LABEL ? (en ? ' ' : '') : ' · ');
  }
  function entryStateHtml(d) {
    if (d.type === 'seedling') return '';
    if (d.state !== 'ok') return '<span class="entry__state entry__state--' + esc(d.state) + '">' + esc(T('state_' + d.state)) + '</span>';
    if (!d.hasSources) return '<span class="entry__state">' + esc(T('record_by_user')) + '</span>';
    // lists show ✓ for a verified record; the % is on the plant page (board 9)
    if (d.verifiedAt) return '<span class="entry__state entry__state--pct"><span class="verified-mark" title="' + esc(T('verified_title')) + '">✓</span></span>';
    return '';
  }
  // pieces for list rows drawn elsewhere (the genus list in app-core.js)
  window.entryUndescribed = function (fullName, entry, type) {
    try { var d = describe(fullName, entry || {}, type); return d.type === 'species' && !d.isIndividual && isUndescribed(d); } catch (e) { return false; }
  };
  // 「27、未記載 5」: the described species, and beside them the names still waiting for a description
  function speciesCountHtml(described, undescribed, bare) {
    return String(described) + (undescribed ? '<span class="n__sub">' + (bare ? '' : (lang() === 'en' ? ', ' : '、')) + esc(T('kind_undescribed')) + ' ' + undescribed + '</span>' : '');
  }
  window.entryKind = function (fullName, entry, type) {
    try { return kindWord(describe(fullName, entry || {}, type)); } catch (e) { return ''; }
  };
  window.entryParts = function (fullName, entry, type, opts) {
    try { var d = describe(fullName, entry, type); return { sub: entrySubHtml(d, opts), state: entryStateHtml(d) }; } catch (e) { return null; }
  };
  // one entry as an <li>: thumbnail (48px, dashed empty frame without a photo), two lines, state
  window.entryLine = function (d, opts) {
    opts = opts || {};
    var thumb = opts.thumb ? '<img src="' + esc(opts.thumb) + '" alt="" width="48" height="48" loading="lazy" decoding="async">' : '';
    return '<li class="entry"><a class="entry__link" href="' + esc(d.href) + '" data-nav="cultivar" data-key="' + esc(d.fullName) + '">'
      + '<span class="entry__thumb' + (thumb ? '' : ' entry__thumb--empty') + '" aria-hidden="true">' + thumb + '</span>'
      + '<span class="entry__main"><span class="entry__name">' + sciNameHtml(d.shownName) + '</span>'
      + '<span class="entry__sub">' + entrySubHtml(d, opts) + entryStateHtml(d) + (opts.isPrivate ? '<span class="entry__pv"><svg viewBox="0 0 16 16" width="11" height="11" aria-hidden="true"><rect x="3" y="7" width="10" height="7" rx="1.5" fill="currentColor"/><path d="M5.5 7V5a2.5 2.5 0 0 1 5 0v2" fill="none" stroke="currentColor" stroke-width="1.6"/></svg>' + esc(T('pv_private')) + '</span>' : '') + '</span></span>'
      + '</a></li>';
  };

  window._describeEntry = function (fullName, entry, type) { return describe(fullName, entry, type); };
  function weekLine() {
    var el = document.getElementById('new-entries-count');
    if (!el || !window._dataFullyLoaded) return;
    var since = new Date(Date.now() - 7 * 864e5).toISOString();
    var store = window.cultivarData || {}, seen = {}, names = 0, verified = 0, vis = visibleSlugs();
    Object.keys(store).forEach(function (k) {
      var e = store[k]; if (!e || seen[e._id || k] || e._isPrivate || !listedEntry(e)) return; seen[e._id || k] = 1;
      if (!vis[k.split(' ')[0].toLowerCase()]) return;   // a genus the site does not show yet (11-30)
      if (e._type !== 'seedling' && (e._created_at || '') > since) names++;
      if (e._verifiedAt && String(e._verifiedAt) > since) verified++;
    });
    var photos = (window._photoTimes || []).filter(function (t) { return t > since; }).length;
    var en = lang() === 'en';
    var parts = [names ? (en ? 'names' : '名前') + ' <span class="num">+' + names + '</span>' : '', photos ? (en ? 'photos' : '写真') + ' <span class="num">+' + photos + '</span>' : '', verified ? (en ? 'verified' : '検証済') + ' <span class="num">+' + verified + '</span>' : ''].filter(Boolean);
    el.innerHTML = parts.length ? (en ? 'This week — ' + parts.join(', ') : 'この 1 週間 — ' + parts.join('、')) : '';
  }
  document.addEventListener('ao:thumbs', function () { setTimeout(weekLine, 60); });
  document.addEventListener('ao:lang', function () { weekLine(); });
  document.addEventListener('ao:page', function (e) { if (e.detail === 'top') setTimeout(weekLine, 300); });
  waitForData(function () { window.aoAfterEntry(function () { setTimeout(weekLine, 300); }); });
  // only the genera the site shows (Anthurium for now): hidden genera stay out of /ig/ and the counts (board 11)
  var shownGenus = function (d) { var gs = window._generaData || []; return !gs.length || gs.some(function (g) { return g.name === d.genus; }); };
  // the site's counts, the same on every screen (board 17 T212): recorded entries of the shown genera, without
  // seedlings. Individuals (原種・Clone) are counted since 11-25, but add no people or places. A synonym is not one
  // more species; its people and places are those of the accepted name anyway. (写真を募集中 and its count were
  // given up on 12-20, Yuta: a name without a photo is simply a name.)
  function siteCounts() {
    var store = window.cultivarData || (typeof cultivarData !== 'undefined' ? cultivarData : {});
    var seen = {}, n = { species: 0, undescribed: 0, synonyms: 0, cultivar: 0, hybrid: 0, unknown: 0, clone: 0, seedling: 0 }, people = {}, places = {};
    Object.keys(store).forEach(function (k) {
      var e = store[k]; if (!e || seen[e._id || k] || !listedEntry(e)) return;
      // 「実生記録を見る」 counts the seedlings of the shown genera that this reader can see (owner, 12-01)
      if (/ \[Seedling\]$/.test(k) || e._type === 'seedling') { seen[e._id || k] = true; if (shownGenus({ genus: k.split(' ')[0] })) n.seedling++; return; }
      seen[e._id || k] = true;
      var d; try { d = describe(k, e, e._type); } catch (er) { return; }
      if (d.state !== 'ok' || d.type === 'seedling' || !shownGenus(d)) return;
      if (!d.isIndividual) { peopleOf(d).forEach(function (p) { people[p] = 1; }); if (d.country) places[d.country] = 1; }
      if (d.isSynonym) { n.synonyms++; return; }
      if (d.type === 'species') { if (isUndescribed(d)) n.undescribed++; else n.species++; }
      else {
        // 「Hybrid を探す」 counts Hybrid with its Clones, 「Clone を探す」 every Clone (they overlap, like the list chips)
        n.cultivar++;
        var par = window.EntryMeta ? window.EntryMeta.parentage({ type: d.type, tags: d.tags }) : (d.type === 'hybrid' ? 'hybrid' : 'unknown');
        if (par === 'hybrid') n.hybrid++; else if (par === 'unknown') n.unknown++;
        if (d.type === 'clone') n.clone++;
      }
    });
    n.people = Object.keys(people).length; n.locality = Object.keys(places).length;
    return n;
  }
  window.aoSiteCounts = siteCounts;
  // /ig/: every recorded entry as a plate, newest first, 「図版 n」 = the entry's id (board 11 T147)
  window.igPlateNo = function (fullName) {
    var store = window.cultivarData || (typeof cultivarData !== 'undefined' ? cultivarData : {});
    var e = store[fullName];
    return e && e._id ? e._id : '';
  };
  window.renderIgPage = function () {
    var body = document.getElementById('ig-body');
    if (!body) return;
    if (!window._photoTimes && !window._igWaited) {
      // the photo list decides the order: without it the photo-less plates come first and then jump (T163)
      clearTimeout(window._igWait);
      window._igWait = setTimeout(function () { window._igWaited = true; window.renderIgPage(); }, 6000);
      return;
    }
    waitForData(function () {
      var store = window.cultivarData || (typeof cultivarData !== 'undefined' ? cultivarData : {});
      var thumbs = window._thumbMap || {};
      var seen = {}, list = [];
      Object.keys(store).forEach(function (k) {
        var e = store[k];
        if (!e || !e._id || seen[e._id] || e._type === 'seedling' || / \[Seedling\]$/.test(k) || !listedEntry(e)) return;
        seen[e._id] = true;
        var d;
        try { d = describe(k, e, e._type); } catch (er) { return; }
        if (d.state !== 'ok' || d.isIndividual || !shownGenus(d)) return;
        list.push({ d: d, no: e._id });
      });
      // the plates with a photo first (newest first), then the ones without one
      list.forEach(function (x) { x.photo = !!thumbs[x.d.displayName]; });
      list.sort(function (a, b) { return (b.photo - a.photo) || (b.no - a.no); });
      var html = '<form class="ig-find" id="ig-find"><label for="ig-find-no">図版の番号</label><input type="number" inputmode="numeric" id="ig-find-no" min="1"><button type="submit" class="btn btn--primary">開く</button></form><ol class="ig-grid">';
      list.forEach(function (x) {
        var p = thumbs[x.d.displayName], src = p && window.galleryImg ? window.galleryImg(p, 360) : '';
        html += '<li id="p' + x.no + '">' + link(x.d, '<span class="ig-grid__img">' + (src ? '<img src="' + esc(src) + '" alt="' + esc(x.d.shownName) + '" loading="lazy" decoding="async">' : '<span class="ig-grid__name"><span>' + sciNameHtml(x.d.shownName) + '</span></span>') + '</span>'
          + '<span class="ig-grid__no num">図版 ' + x.no + '</span>') + '</li>';
      });
      // the day's Instagram text and image, for whoever posts it (moved here from the home, board 15 B12)
      var ig = window._storyIg;
      body.innerHTML = html + '</ol>' + (ig ? '<p class="story__share ig-today"><span class="ig-today__k">今日の一葉（' + sciNameHtml(ig.name) + '）</span><button type="button" class="story__copy" data-story-copy>' + esc(T('story_copy')) + '</button>'
        + '<a class="story__img" href="' + esc(ig.img) + '" download target="_blank" rel="noopener">' + esc(T('story_save_image')) + '</a></p>' : '');
      if (window.releaseStaticEntry) window.releaseStaticEntry();   // the stub's plates give way (T157)
      var form = document.getElementById('ig-find');
      if (form) form.addEventListener('submit', function (ev) {
        ev.preventDefault();
        var no = parseInt(document.getElementById('ig-find-no').value, 10);
        var hit = list.filter(function (x) { return x.no === no; })[0];
        if (!hit) { showToast('図版 ' + (no || '') + ' は見つかりませんでした', true); return; }
        if (typeof navigateTo === 'function') navigateTo('cultivar', { cultivar: hit.d.fullName });
        if (typeof gtag === 'function') gtag('event', 'ig_find', { plate: no });
      });
      // /ig/#p53 opens plate 53 directly
      var m = /^#p(\d+)$/.exec(location.hash || '');
      if (m) { var el = document.getElementById('p' + m[1]); if (el) el.scrollIntoView({ block: 'center' }); }
    });
  };
  /* ---------- 調べる (board 13, direction B) ---------- */
  window.renderExplorePage = function () {
    var page = document.getElementById('page-explore');
    if (!page) return;
    if (window._openTimeline) {
      window._openTimeline = false;
      var tlf = page.querySelector('.explore__tl');
      if (tlf) { tlf.open = true; setTimeout(function () { tlf.scrollIntoView({ block: 'start' }); }, 400); }
    }
    // people are counted the way the people index folds them, so the authority table comes first
    waitForData(function () { loadAuthority(function () {
      var n = siteCounts();
      var set = function (key, v) { var el = page.querySelector('[data-count="' + key + '"]'); if (el) el.textContent = v ? String(v) : ''; };
      set('hybrid', n.hybrid); set('clone', n.clone);
      var spEl = page.querySelector('[data-count="species"]');
      // the new look's tile puts 未記載 on its own line: no 「、」 before it (12-20 便2, as the Home's tiles)
      if (spEl) spEl.innerHTML = speciesCountHtml(n.species, n.undescribed, aoNew()); set('people', n.people); set('places', n.locality);
      // the explore search box behaves like the top one
      var inp = page.querySelector('.search-bar__input');
      var go = function (ev) { if (ev) ev.preventDefault(); if (inp.value.trim() && typeof globalSearch === 'function') globalSearch(inp.value.trim()); };
      var btn = page.querySelector('.search-bar__btn');
      if (inp && !inp._wired) { inp._wired = true; inp.addEventListener('keydown', function (ev) { if (ev.key === 'Enter') go(ev); }); if (btn) btn.addEventListener('click', go); }
    }); });
  };
  // the sign-in decides the look (12-20 便2): an open 調べる draws its numbers again in the look it now has
  document.addEventListener('ao:auth', function () {
    setTimeout(function () { var p = document.getElementById('page-explore'); if (p && p.classList.contains('active')) window.renderExplorePage(); }, 0);
  });
  /* ---------- search beyond names: people, places, children of a named parent (board 14 T179) ---------- */
  var fold = function (s) { return typeof foldName === 'function' ? foldName(s) : String(s || '').toLowerCase(); };
  var _sIdx = null, _sIdxN = -1;
  function searchIndex() {
    var store = window.cultivarData || {};
    var n = Object.keys(store).length + (_authority ? 100000 : 0);
    if (_sIdx && _sIdxN === n) return _sIdx;
    var all = collectAll().filter(function (d) { return d.state === 'ok' && shownGenus(d); });
    var people = peopleIndex(all).map(function (p) {
      var a = authorityOf(p.key) || {};
      return { label: personLabel(p), sub: rolesLine(p), href: base + 'people/' + encodeURIComponent(p.slug) + '/', nav: 'people', attr: 'data-person', slug: p.slug,
        keys: [p.key, a.name, a.ipni].filter(Boolean).map(fold) };
    });
    var places = placeGroups(all).map(function (g) {
      var slug = countrySlug(g.key);
      return { label: countryLabel(g.key), sub: '原種 ' + g.count, href: base + 'locality/' + encodeURIComponent(slug) + '/', nav: 'locality', attr: 'data-place', slug: slug,
        keys: [g.key, regionJa(g.key)].filter(Boolean).map(fold) };
    });
    _sIdx = { all: all, people: people, places: places }; _sIdxN = n;
    return _sIdx;
  }
  var TYPE_SHORT = { species: '原種', clone: 'Clone', hybrid: 'Hybrid', seedling: '実生' };
  window.aoSearchExtras = function (q, cb) {
    waitForData(function () { loadAuthority(function () {
      var fq = fold(q), ix = searchIndex();
      var hit = function (x) { return x.keys.some(function (k) { return k.indexOf(fq) !== -1; }); };
      cb({ people: fq.length >= 2 ? ix.people.filter(hit) : [], places: fq.length >= 2 ? ix.places.filter(hit) : [] });
    }); });
  };
  function extraRow(x, icon) {
    return '<li><a href="' + esc(x.href) + '" data-nav="' + x.nav + '" ' + x.attr + '="' + esc(x.slug) + '"><svg class="ico" aria-hidden="true"><use href="#' + icon + '"/></svg><span>' + esc(x.label) + '</span><span class="num">' + x.sub + '</span></a></li>';
  }
  function extraGroup(title, rows) {
    return rows.length ? '<h2 class="section-heading search-extra__h">' + esc(title) + '</h2><ul class="explore__list search-extra">' + rows.join('') + '</ul>' : '';
  }
  window.aoExtrasHtml = function (r) {
    return extraGroup('人物', r.people.slice(0, 8).map(function (p) { return extraRow(p, 'i-person'); }))
      + extraGroup('産地', r.places.slice(0, 6).map(function (p) { return extraRow(p, 'i-place'); }));
  };

  /* ---------- the names under the search field (js/find.js draws them; board 14 T180, a screen of its own since 12-25) ---------- */
  // this screen is not put into English by ui-en.js, so its few words are chosen here
  function findPlant(d, alias) {
    var kind = lang() === 'en' && d.type === 'species' ? 'Species' : TYPE_SHORT[d.type] || '';
    return { href: d.href, attrs: 'data-nav="cultivar" data-key="' + esc(d.fullName) + '"', html: typeof italicizeSciNames === 'function' ? italicizeSciNames(esc(d.shownName)) : esc(d.shownName), img: thumbUrl(d.displayName, 160),
      icon: d.type === 'species' ? 'i-species' : 'i-cross', sub: alias ? (lang() === 'en' ? kind + ', also ' : kind + '。別名 ') + alias : kind };
  }
  function findExtra(x, icon) {
    return { href: x.href, attrs: 'data-nav="' + x.nav + '" ' + x.attr + '="' + esc(x.slug) + '"', html: esc(x.label), img: '', icon: icon, sub: String(x.sub || '').replace(/<[^>]*>/g, '').replace(/^原種 /, lang() === 'en' ? 'Species ' : '原種 ') };
  }
  function ownKeys(d) {
    return [d.displayName, d.epithet, String(d.displayName || '').replace(/^(?:[A-Z][a-z]+ )?(?:sp|aff|cf)\.\s*/, '')].map(fold).filter(Boolean);
  }
  // how far a written name is from a key: one slip is allowed from four letters, two from eight (as nameNearly in
  // app-core.js does on the search page). While it is still being typed, the beginning of a name counts too, from five
  function slips(fq, k) {
    var allow = fq.length >= 8 ? 2 : 1, n = editDistance(fq, k);
    if (n > allow && fq.length >= 5 && k.length > fq.length) {
      n = 0.5 + Math.min(editDistance(fq, k.slice(0, fq.length - 1)), editDistance(fq, k.slice(0, fq.length)), editDistance(fq, k.slice(0, fq.length + 1)));
      if (n - 0.5 > allow) return 99;
    }
    return n > allow + 0.5 ? 99 : n;
  }
  // nothing matched: the names a letter or two away, nearest first (12-25: 「もしかして」)
  function findNear(fq, ix, store) {
    if (fq.length < 4 || typeof editDistance !== 'function') return [];
    var best = function (keys) { return Math.min.apply(null, keys.map(function (k) { return slips(fq, k); }).concat(99)); };
    var out = ix.all.filter(function (d) { return d.type !== 'seedling'; }).map(function (d) {
      var other = ((store[d.fullName] || {})._aliases || []).filter(function (x) { return fold(x); });
      var no = best(ownKeys(d)), na = best(other.map(fold)), n = Math.min(no, na);
      return { n: n, s: d.shownName, row: function () { return findPlant(d, na < no ? other.filter(function (x) { return slips(fq, fold(x)) === na; })[0] : ''); } };
    }).concat(ix.people.map(function (p) { return { n: best(p.keys), s: p.label, row: function () { return findExtra(p, 'i-person'); } }; }),
      ix.places.map(function (p) { return { n: best(p.keys), s: p.label, row: function () { return findExtra(p, 'i-place'); } }; }));
    return out.filter(function (x) { return x.n < 99; }).sort(function (a, b) { return a.n - b.n || String(a.s).localeCompare(String(b.s)); }).slice(0, 5).map(function (x) { return x.row(); });
  }
  // null while the names are still on their way. One letter offers only the names that begin with it: most names hold it
  // somewhere (12-25, Yuta さん)
  window.aoFind = function (q) {
    var fq = fold(q);
    if (!window._dataFullyLoaded) return null;
    if (!fq) return { plants: [], people: [], places: [], genus: true };
    var one = fq.length < 2;
    var ix = searchIndex(), store = window.cultivarData || {};
    var plants = ix.all.filter(function (d) { return d.type !== 'seedling'; }).map(function (d) {
      // sp. "Peru" and aff. besseae are looked up by the name after the mark too
      var own = ownKeys(d);
      var other = ((store[d.fullName] || {})._aliases || []).filter(function (x) { return fold(x); });
      var rankOf = function (keys) { return keys.indexOf(fq) !== -1 ? 0 : keys.some(function (k) { return k.indexOf(fq) === 0; }) ? 1 : keys.some(function (k) { return k.indexOf(fq) !== -1; }) ? 2 : 9; };
      var ro = rankOf(own), ra = rankOf(other.map(fold));
      // found by another name only: say which one
      return { d: d, rank: Math.min(ro, ra), alias: ro > (one ? 1 : 8) && ra < 9 ? other.filter(function (x) { return one ? fold(x).indexOf(fq) === 0 : fold(x).indexOf(fq) !== -1; })[0] : '' };
    }).filter(function (x) { return x.rank < (one ? 2 : 9); }).sort(function (a, b) { return a.rank - b.rank || a.d.shownName.localeCompare(b.d.shownName); });
    var hit = function (x) { return !one && x.keys.some(function (k) { return k.indexOf(fq) !== -1; }); };
    var none = !plants.length && !ix.people.some(hit) && !ix.places.some(hit);
    return { near: none ? findNear(fq, ix, store) : [],
      plants: plants.slice(0, 8).map(function (x) { return findPlant(x.d, x.alias); }),
      people: ix.people.filter(hit).slice(0, 3).map(function (p) { return findExtra(p, 'i-person'); }),
      places: ix.places.filter(hit).slice(0, 3).map(function (p) { return findExtra(p, 'i-place'); }),
      // still in the middle of the genus name
      genus: fq.length > 2 && ['anthurium', 'アンスリウム', 'アンスリユム', 'アンスリユウム'].some(function (g) { return g.indexOf(fq) === 0; }) };
  };
  window.aoFindReady = function (cb) {
    if (typeof window.loadCultivarThumbnails === 'function' && !window._thumbsReady) window.loadCultivarThumbnails();
    waitForData(function () { cb(); loadAuthority(function () { _sIdxN = -1; cb(); }); });
  };
  var colo = document.getElementById('colophon-fold');
  if (colo && window.matchMedia && window.matchMedia('(min-width: 641px)').matches) colo.open = true;
  (function () {
    var inp = document.querySelector('#search-again .search-bar__input'), btn = document.querySelector('#search-again .search-bar__btn');
    if (!inp) return;
    var go = function (ev) { if (ev) ev.preventDefault(); if (inp.value.trim() && typeof globalSearch === 'function') globalSearch(inp.value.trim()); };
    inp.addEventListener('keydown', function (ev) { if (ev.key === 'Enter') go(ev); });
    if (btn) btn.addEventListener('click', go);
    // the box shows what was searched
    document.addEventListener('ao:page', function (e) {
      if (e.detail !== 'search') return;
      var q = ''; try { q = new URLSearchParams(location.search).get('q') || ''; } catch (er) {}
      if (q && document.activeElement !== inp) inp.value = q;
    });
    window.aoSearchAgainFill = function (q) { if (document.activeElement !== inp) inp.value = q || ''; };
  })();

  /* ---------- 最近見た品種 (board 14 T182): five names on this device only, never sent anywhere ---------- */
  var RECENT_KEY = 'ao-recent';
  function recentList() {
    try { var l = JSON.parse(localStorage.getItem(RECENT_KEY) || '[]'); return Array.isArray(l) ? l.filter(function (x) { return typeof x === 'string'; }) : []; } catch (e) { return []; }
  }
  window.aoRemember = function (fullName) {
    var store = window.cultivarData || (typeof cultivarData !== 'undefined' ? cultivarData : {});
    var e = store[fullName];
    if (!e || e._isPrivate) return;   // private seedlings are never kept
    var l = recentList().filter(function (x) { return x !== fullName; });
    l.unshift(fullName);
    try { localStorage.setItem(RECENT_KEY, JSON.stringify(l.slice(0, 5))); } catch (er) {}
  };
  function recentShown() {
    var store = window.cultivarData || (typeof cultivarData !== 'undefined' ? cultivarData : {});
    return recentList().map(function (k) {
      var e = store[k];
      if (!e || e._isPrivate) return null;
      try { var d = describe(k, e, e._type); return d.state === 'ok' && shownGenus(d) ? d : null; } catch (er) { return null; }
    }).filter(Boolean);
  }
  window.aoRecentFind = function () { return recentShown().map(function (d) { return findPlant(d, ''); }); };
  window.aoForgetRecent = function () { try { localStorage.removeItem(RECENT_KEY); } catch (er) {} drawRecent(); };
  function drawRecent() {
    var box = document.getElementById('recent-views');
    if (!box) return;
    var rows = recentShown();
    box.hidden = !rows.length;
    box.innerHTML = rows.length ? '<div class="recent__head"><h2 class="recent__h">最近見た名前</h2><button type="button" class="recent__clear" data-recent-clear>消す</button></div>'
      + '<ul class="explore__list recent__list">' + rows.map(function (d) {
        return '<li>' + link(d, '<svg class="ico" aria-hidden="true"><use href="#' + (d.type === 'species' ? 'i-species' : 'i-cross') + '"/></svg><span>' + esc(d.shownName) + '</span><span class="num">' + esc(TYPE_SHORT[d.type] || '') + '</span>') + '</li>';
      }).join('') + '</ul>' : '';
  }
  document.addEventListener('click', function (e) {
    if (!e.target.closest || !e.target.closest('[data-recent-clear]')) return;
    window.aoForgetRecent();
  });
  document.addEventListener('ao:page', function (e) { if (e.detail === 'top') waitForData(drawRecent); });
  waitForData(function () { window.aoAfterEntry(drawRecent); });

  /* ---------- the kind chips say what the kind is, in one line (board 14 T183) ---------- */
  var KIND_NOTE = {
    species: '原種＝自然に生えている種。学名が発表されたものと、まだ名前のないもの（sp.）を含みます。原種の 1 株につけた名前は Clone に並びます。',
    cultivar: '品種＝人が選んで名前を付けた株。Hybrid・不明・Clone をまとめて表示しています。',
    hybrid: 'Hybrid＝交配でできた株の名前。1 株だけの名前（Hybrid・Clone）も含みます。',
    unknown: '不明＝野生の種か交配か、確かめられる出典がない名前。推測で Hybrid にはしません。',
    clone: 'Clone＝1 株と、その株分け・茎からの組織培養で増えた株だけが名乗る名前。原種・Hybrid・不明のどれにもあります。'
  };
  function showKindNote(scope, kind) {
    var p = scope && scope.querySelector('.kind-note');
    if (!p) return;
    var text = KIND_NOTE[kind];
    p.hidden = !text;
    p.innerHTML = text ? esc(text) + ' <a href="' + esc(base) + 'glossary/" data-nav="glossary">用語集 →</a>' : '';
  }
  document.addEventListener('click', function (e) {
    var c = e.target.closest && e.target.closest('.filter-chip[data-filter-type]');
    if (c) showKindNote(c.closest('.genus-content') || document, c.getAttribute('data-filter-type'));
  });
  document.addEventListener('change', function (e) {
    var s = e.target.closest && e.target.closest('.filter-select');
    if (s) showKindNote(s.closest('.genus-content') || document, s.value);
  });

  /* ---------- OFUSE (board 14 T185): text links only, switched off until the owner's page exists ---------- */
  var OFUSE_URL = 'https://ofuse.me/ad4a1628';   // the owner's OFUSE page (11-01); '' turns the three links off
  window.aoDonateHtml = function (source) {
    if (!OFUSE_URL) return '';
    return '<a class="donate-link" href="' + esc(OFUSE_URL) + '" target="_blank" rel="noopener" data-donate="' + esc(source) + '">このサイトの運営費（サーバー・出典の調査）に充てる送金を OFUSE で受け付けています →</a>';
  };
  if (OFUSE_URL) document.querySelectorAll('[data-donate-slot]').forEach(function (p) { p.innerHTML = window.aoDonateHtml(p.getAttribute('data-donate-slot')); p.hidden = false; });
  // measured, not guessed (board 15 M6): the donation line seen, the catalogue entered and from where, 「その他」 opened
  if ('IntersectionObserver' in window) {
    var _donSeen = {};
    var _donIo = new IntersectionObserver(function (es) {
      es.forEach(function (en) {
        var s = en.target.getAttribute('data-donate');
        if (!en.isIntersecting || _donSeen[s]) return;
        _donSeen[s] = 1;
        if (typeof gtag === 'function') gtag('event', 'donate_view', { source: s });
      });
    });
    document.querySelectorAll('[data-donate]').forEach(function (a) { _donIo.observe(a); });
  }
  document.addEventListener('click', function (e) {
    if (typeof gtag !== 'function' || !e.target.closest) return;
    var c = e.target.closest('[data-tools-context]');
    if (c) { gtag('event', 'tools_context_click', { genre: c.getAttribute('data-genre') || '', source: c.getAttribute('data-tools-context') }); return; }
    var a = e.target.closest('a[data-nav="tools"]');
    if (a && !a.closest('#page-tools')) gtag('event', 'tools_enter', { source: a.closest('#mobileNav') ? 'menu' : a.closest('footer') ? 'footer' : a.closest('#page-explore') ? 'explore' : 'other' });
  });
  document.addEventListener('toggle', function (e) {
    if (e.target && e.target.classList && e.target.classList.contains('detail-more') && e.target.open && typeof gtag === 'function') gtag('event', 'more_open', {});
  }, true);
  // 「その他」 on a phone is a sheet from the bottom: a tap outside it, on 閉じる or on one of its rows closes it (board 15 B2)
  (function () {
    var dm = document.querySelector('#page-cultivar .detail-more');
    if (!dm) return;
    dm.addEventListener('click', function (e) {
      if (e.target === dm) { dm.open = false; return; }
      if (e.target.closest('.detail-more__items') && e.target.closest('button, a')) setTimeout(function () { dm.open = false; }, 0);
    });
    document.addEventListener('ao:page', function () { dm.open = false; });
    document.addEventListener('keydown', function (e) { if (e.key === 'Escape' && dm.open) dm.open = false; });
    // on a wide screen the list hangs under the strip: a click anywhere else puts it away
    document.addEventListener('click', function (e) { if (dm.open && !dm.contains(e.target)) dm.open = false; });
  })();
  // after the records: the same 写真を追加, for someone who has read to the end (board 15 B16)
  document.addEventListener('click', function (e) {
    if (!e.target.closest || !e.target.closest('#read-end-photo')) return;
    var pb = document.getElementById('detail-add-photo-btn'); if (pb) pb.click();
  });
  /* 道具の目録 — PR: one genus-level line on recorded species and locality pages, only while the catalogue is open (T96) */
  var _toolCtxD = null;
  function toolContextHtml(src) {
    var g = [['humidity', '湿度・送風'], ['heat', '温度'], ['soil', '用土・植込み材']];
    return '<p class="tool-context__line"><span class="tool-context__h">道具の目録 — PR</span>' + g.map(function (x) {
      return '<a href="' + esc(base + 'tools/?g=' + x[0]) + '" data-nav="tools" data-genre="' + x[0] + '" data-tools-context="' + src + '">' + esc(x[1]) + '</a>';
    }).join('') + '</p>';
  }
  function renderToolContext(d) {
    _toolCtxD = d;
    var el = document.getElementById('tool-context');
    if (!el) return;
    var ok = !!window._toolsOpen && d && d.type === 'species' && !d.isIndividual && d.state === 'ok';
    el.classList.toggle('d-none', !ok);
    el.innerHTML = ok ? toolContextHtml('species') : '';
  }
  document.addEventListener('ao:tools-open', function () {
    if (_toolCtxD) renderToolContext(_toolCtxD);
    var lc = document.getElementById('locality-tools');
    if (lc && window._toolsOpen) lc.innerHTML = toolContextHtml('locality');
  });
  document.addEventListener('click', function (e) {
    var a = e.target.closest && e.target.closest('[data-donate]');
    if (a && typeof gtag === 'function') gtag('event', 'donate_click', { source: a.getAttribute('data-donate') });
  });

  /* ---------- ?preview=label (10-31): 「名札の図鑑」, the owner's approved design ---------- */
  var LABEL = document.documentElement.classList.contains('pv-label');
  if (LABEL) {
    // the label laid on the photo of the day: 学名 ／ 記載者、年。産地 — once the story is drawn
    function labelOnStory() {
      var fig = document.querySelector('#story-body .story__figure');
      var title = document.querySelector('#story-body .story__title');
      if (!fig || !title || fig.querySelector('.plate-label')) return;
      var a0 = title.querySelector('a');
      var key = a0 && a0.getAttribute('data-key');
      var store = window.cultivarData || {};
      var e = key && (store[key] || _earlyStory[key]);   // the leaf drawn before the full list keeps its entry apart
      if (!e) return;
      var d; try { d = describe(key, e, e._type); } catch (er) { return; }
      var by = lang() === 'en' ? (d.type === 'species'
        ? [d.author ? 'Described by ' + esc(d.author) : '', d.pubYear ? '<span class="year">' + d.pubYear + '</span>' : '', d.country ? esc(countryLabel(d.country)) : ''].filter(Boolean).join(', ')
        : [esc(kindWord(d)), (d.breeder || d.namer || d.creator) ? 'bred by ' + esc(d.breeder || d.namer || d.creator) : ''].filter(Boolean).join('. '))
        : d.type === 'species'
        ? [d.author ? esc(d.author) + ' が記載' : '', d.pubYear ? '<span class="year">' + d.pubYear + '</span>年' : '', d.country ? esc(countryLabel(d.country)) : ''].filter(Boolean).join('、').replace('年、', '年。')
        : [esc(kindWord(d)), (d.breeder || d.namer || d.creator) ? esc(d.breeder || d.namer || d.creator) + ' 作出' : ''].filter(Boolean).join('。');
      fig.insertAdjacentHTML('beforeend', '<figcaption class="plate-label"><span class="plate-label__name">' + sciNameHtml(d.shownName) + '</span><span class="plate-label__by">' + by + '</span></figcaption>');
    }
    // the timeline under 「名前を探す」: the species stack into one column per decade. A tap on the strip
    // (or on ‹ ›) picks a decade and its names follow as label rows — one dot per name was too fine to tap.
    function timelineStrip() {
      var host = document.getElementById('label-timeline');
      if (!host || host.childElementCount) return;
      var all = collectAll().filter(function (d) { return d.type === 'species' && d.pubYear && d.state === 'ok' && shownGenus(d); })
        .sort(function (x, y) { return x.pubYear - y.pubYear; });
      if (all.length < 3) return;
      var decs = {}, keys = [];
      all.forEach(function (d) { var k = Math.floor(d.pubYear / 10) * 10; if (!decs[k]) { decs[k] = []; keys.push(k); } decs[k].push(d); });
      var minY = keys[0], maxY = Math.max(keys[keys.length - 1] + 10, new Date().getFullYear());
      var W = 343, AX = 92, x = function (y) { return ((y - minY) / (maxY - minY) * W).toFixed(1); };
      var svg = '<svg viewBox="0 0 ' + W + ' 116" role="img" aria-label="記載史の年表。年代ごとの原種の数"><line class="axis" x1="0" y1="' + AX + '" x2="' + W + '" y2="' + AX + '"/>';
      [minY, Math.round((minY + maxY) / 20) * 10, maxY].forEach(function (y, i) { svg += '<line class="tick" x1="' + x(y) + '" y1="' + (AX - 4) + '" x2="' + x(y) + '" y2="' + (AX + 4) + '"/><text x="' + x(y) + '" y="' + (AX + 20) + '" text-anchor="' + (i === 0 ? 'start' : i === 2 ? 'end' : 'middle') + '">' + y + '</text>'; });
      // up to 7 dots; from 8 names on, six dots and the count in a circle on top (the column keeps one height)
      keys.forEach(function (k) {
        var n = decs[k].length, cx = x(k + 5), dots = n > 7 ? 6 : n, i;
        for (i = 0; i < dots; i++) svg += '<circle class="dot" data-dec="' + k + '" cx="' + cx + '" cy="' + (AX - 7 - i * 11) + '" r="4.5"/>';
        if (n > 7) svg += '<circle class="dot dot--n" data-dec="' + k + '" cx="' + cx + '" cy="' + (AX - 7 - 6 * 11 - 5) + '" r="9.5"/><text class="cnt" x="' + cx + '" y="' + (AX - 7 - 6 * 11 - 5 + 3.5) + '" text-anchor="middle"' + (n > 99 ? ' font-size="8"' : '') + '>' + n + '</text>';
      });
      svg += '</svg>';
      var early = all.filter(function (d) { return d.pubYear < 1900; }).length, late = all.filter(function (d) { return d.pubYear >= 2000; }).length;
      host.innerHTML = '<p class="lede">' + minY + '年から。原種が学名として発表された年。年表を押すと、その年代の名前が並びます。</p>' + svg
        + '<div class="tl__step"><button type="button" data-tl="-1" aria-label="前の年代">‹</button><p class="tl__cur"></p><button type="button" data-tl="1" aria-label="次の年代">›</button></div>'
        + '<ol class="entries tl__list"></ol><p class="tl__note">' + (lang() === 'en' ? '<b>' + early + '</b> names from the 19th century, <b>' + late + '</b> since 2000.' : '19世紀に <b>' + early + '</b>、2000年以降に <b>' + late + '</b> の名前。') + '</p>';
      // the fullest decade opens first (the earliest on a tie)
      var sel = keys.reduce(function (best, k) { return decs[k].length > decs[best].length ? k : best; }, keys[0]);
      function draw() {
        host.querySelectorAll('.dot').forEach(function (c) { c.classList.toggle('is-on', +c.getAttribute('data-dec') === sel); });
        host.querySelector('.tl__cur').innerHTML = (lang() === 'en' ? '<b>' + sel + 's</b><span>' + decs[sel].length + ' names</span>' : '<b>' + sel + '年代</b><span>' + decs[sel].length + ' つの名前</span>');
        host.querySelector('.tl__list').innerHTML = decs[sel].map(function (d) { return window.entryLine(d, { thumb: thumbUrl(d.displayName, 160) }); }).join('');
        host.querySelector('[data-tl="-1"]').disabled = keys.indexOf(sel) === 0;
        host.querySelector('[data-tl="1"]').disabled = keys.indexOf(sel) === keys.length - 1;
      }
      draw();
      host._tlDraw = draw;
      host.querySelector('svg').addEventListener('click', function (e) {
        var r = this.getBoundingClientRect(), yr = minY + (e.clientX - r.left) / r.width * (maxY - minY);
        sel = keys.reduce(function (best, k) { return Math.abs(k + 5 - yr) < Math.abs(best + 5 - yr) ? k : best; }, keys[0]);
        draw();
      });
      host.querySelectorAll('[data-tl]').forEach(function (b) { b.addEventListener('click', function () { var i = keys.indexOf(sel) + (+b.getAttribute('data-tl')); if (keys[i] !== undefined) { sel = keys[i]; draw(); } }); });
    }
    // the decade's rows pick up their thumbnails once the photo list is in
    document.addEventListener('ao:thumbs', function () { var h = document.getElementById('label-timeline'); if (h && h._tlDraw) h._tlDraw(); });
    // the home's order: hero → search → photo of the day → 名前を探す → new names → the rest.
    // The timeline left the home for 調べる › 読む (owner, 11-03)
    function arrangeHome() {
      var main = document.querySelector('.masthead__main'), front = document.querySelector('.front'), story = document.getElementById('story-of-day');
      var ways = document.querySelector('.masthead .ways'), newSec = document.getElementById('front-new');
      if (!main || !front || !story || !ways || document.querySelector('.label-ways')) return;
      var container = front.parentNode;
      // the search leaves the masthead body and sits right under the hero
      var hero = document.getElementById('label-hero'), search = main.querySelector('.search-bar');
      if (hero && search) hero.insertAdjacentElement('afterend', search);
      // 名前を探す, then the new names, after the photo of the day
      var ways2 = document.createElement('section'); ways2.className = 'label-ways'; ways2.innerHTML = '<h2 class="sec">名前を探す</h2>';
      ways2.appendChild(ways);
      story.insertAdjacentElement('afterend', ways2);
      if (newSec) ways2.insertAdjacentElement('afterend', newSec);
      // the four ways read as rows with counts
      ways.querySelectorAll('.way').forEach(function (w) { if (!w.querySelector('.n')) w.insertAdjacentHTML('beforeend', '<span class="n" data-wcount></span><span class="chev">›</span>'); });
    }
    // the home takes its final order at once, not when the records are in (it changed under the reader, 11-26)
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', arrangeHome); else arrangeHome();
    // the counts are drawn every time (also after the authority table, which folds people: board 17 T212)
    function homeCounts() {
      // 12-21 (button check): with no seedling record left to see, the list's 実生ノート tab was always empty
      try { document.documentElement.classList.toggle('ao-no-seedlings', !siteCounts().seedling); } catch (e) {}
      var ways = document.querySelector('.label-ways .ways');
      if (!ways) return;
      var n = siteCounts(), sp = n.species + n.undescribed, und = n.undescribed;
      ways.querySelectorAll('.way').forEach(function (w) {
        var k = w.getAttribute('data-kind') || (w.getAttribute('data-nav') === 'people' ? 'people' : 'locality'); var el = w.querySelector('[data-wcount]');
        // 図鑑の実生の記録は 12-21 に自分の実生へ移した（Yuta さん）: 見られる実生の記録がなければ入口ごと出さない
        if (k === 'seedling') w.hidden = !n.seedling;
        if (!el || !n[k]) return;
        // people are counted the way the people index folds them: not before the authority table (37 → 36, 11-26)
        if (k === 'people' && !_authority) return;
        if (k === 'species') el.innerHTML = speciesCountHtml(sp - und, und, aoNew()); else el.textContent = n[k];
      });
    }
    function homeAll() { arrangeHome(); homeCounts(); loadAuthority(function () { arrangeHome(); homeCounts(); timelineStrip(); }); labelOnStory(); if (_aoHomeLook) _aoHomeLook(); }
    waitForData(function () { window.aoAfterEntry(homeAll); });
    document.addEventListener('ao:page', function (e) { if (e.detail === 'top') setTimeout(homeAll, 50); });
    // 「27、未記載 5」 follows a switch of language (12-08)
    document.addEventListener('ao:lang', function () { homeCounts(); });
    document.addEventListener('ao:thumbs', function () { setTimeout(labelOnStory, 50); });
    // the same-era rows draw their thumbnails once the photo list is in
    document.addEventListener('ao:thumbs', function () { var p = document.getElementById('page-cultivar'); if (p && p.classList.contains('active') && window._labelLast) renderLabelExtras(window._labelLast.d, window._labelLast.all); });
    var storyBody = document.getElementById('story-body');
    if (storyBody && window.MutationObserver) new MutationObserver(function () { labelOnStory(); aoHomeLook(); }).observe(storyBody, { childList: true });

    /* 12-20 Home (便1, SPEC §1, design Fable 5.2): the new look only (html.ao-new; css/ao-new.css 「12-20 Home」).
       The intro line comes out from under the photo as a card with the green 「＋ 株を追加」 (it does what it did);
       the search field and the heading take the new words; yesterday's leaf and 共有 share one foot line; the band
       of recent names stands still (cards you move with a finger, no copies). The card about you: mineLine.
       Drawn again whenever the Home, the leaf, the band or the language is drawn, and once the look is known. */
    function aoHomeLook() {
      var top = document.getElementById('page-top');
      if (!top) return;
      var mast = top.querySelector('.masthead'), hi = top.querySelector('.hero-intro'), hb = document.getElementById('hero-intro-post');
      var span = hi && hi.querySelector('span'), inp = top.querySelector('.masthead .search-bar__input');
      var h = document.querySelector('#front-new > .section-title'), sb = document.getElementById('story-body');
      if (aoNew()) {
        top._aoHome = true;
        if (mast && hi && hi.parentNode === mast) mast.insertAdjacentElement('afterend', hi);
        aoWord(span, 'data-i18n', L('みんなで作る図鑑です。手元の株の写真や、知っている由来を足せます。', 'A field guide made together. Add photos of your plants and the origins you know.'));
        if (hb) { hb.className = 'ao-cta'; aoWord(hb, 'data-i18n', L('＋ 株を追加', '+ Add a plant')); }
        aoWord(inp, 'data-i18n-placeholder', L('名前・人・産地でさがす', 'Search names, people, places'));
        aoWord(h, 'data-i18n', L('最近更新された名前', 'Recently updated names'));
        if (sb && !sb.querySelector('.ao-story-foot')) {
          var y = sb.querySelector(':scope > .story__yesterday'), s = sb.querySelector(':scope > .story__share'), first = y || s;
          if (first) {
            var f = document.createElement('div');
            f.className = 'ao-story-foot';
            first.parentNode.insertBefore(f, first);
            if (y) f.appendChild(y);
            if (s) f.appendChild(s);
          }
        }
        if (window.aoBandSetup) window.aoBandSetup();
        document.querySelectorAll('#recently-updated-grid .nstrip:not(.nstrip--wait) .nstrip__card[aria-hidden="true"]').forEach(function (c) { c.parentNode.removeChild(c); });
        homeCounts();
      } else if (top._aoHome) {
        // the look went (signed out on the page): everything back as the public Home has it
        top._aoHome = false;
        if (mast && hi && hi.parentNode !== mast) mast.insertBefore(hi, mast.querySelector('.masthead__main'));
        aoWordBack(span, 'data-i18n');
        if (hb) { hb.className = 'hero-intro__post'; aoWordBack(hb, 'data-i18n'); }
        aoWordBack(inp, 'data-i18n-placeholder');
        aoWordBack(h, 'data-i18n');
        var ft = sb && sb.querySelector('.ao-story-foot');
        if (ft) { while (ft.firstChild) ft.parentNode.insertBefore(ft.firstChild, ft); ft.parentNode.removeChild(ft); }
        var grid = document.getElementById('recently-updated-grid');
        if (grid && _stripArgs && document.body.contains(_stripArgs[0])) { grid._stripHtml = ''; window.renderNewStrip.apply(null, _stripArgs); }
        else if (window.aoBandSetup) window.aoBandSetup();
        homeCounts();
      }
    }
    _aoHomeLook = aoHomeLook;
    aoHomeLook();
    document.addEventListener('ao:lang', function () { aoHomeLook(); });
    // the sign-in decides the look (plants.js syncNewUi listens to the same event, after this file)
    document.addEventListener('ao:auth', function () { setTimeout(aoHomeLook, 0); });
  }

  // An entry (原種を探す / Hybrid を探す / Clone を探す / ?kind=…) lands on the genus list with that kind chosen.
  // The kind is also kept for a few seconds in this tab: on a first visit a new version reloads the page at the
  // first page change, and the kind was lost then (11-25). The list can be drawn again after the first moment
  // (its chips start over at すべて), so it is chosen once more at each of these times; a kind the reader picks
  // afterwards is theirs and is left alone.
  var KIND_KEY = 'ao-kind';
  function storedKind() {
    try { var o = JSON.parse(sessionStorage.getItem(KIND_KEY) || 'null'); return o && Date.now() - o.t < 15000 ? o.k : ''; } catch (er) { return ''; }
  }
  function forgetKind() { try { sessionStorage.removeItem(KIND_KEY); } catch (er) {} }
  document.addEventListener('ao:page', function (e) {
    if (e.detail !== 'genus') return;
    var kind = new URLSearchParams(location.search).get('kind') || window._pendingKind || storedKind();
    window._pendingKind = '';
    if (!kind) return;
    window._kindTouched = false;
    [80, 500, 1200, 2500].forEach(function (ms) {
      setTimeout(function () {
        var pg = document.getElementById('page-genus');
        if (!pg || !pg.classList.contains('active') || window._kindTouched) return;
        var tabs = document.querySelector('#page-genus .genus-content:not([style*="none"]) .genus-tabs');
        var want = kind === 'seedling' ? 'seedlings' : 'species-clones';
        var tab = tabs && tabs.querySelector('.genus-tab[data-tab="' + want + '"]');
        if (tab && !tab.classList.contains('active')) tab.click();
        if (kind === 'seedling') return;
        var chip = document.querySelector('#page-genus .filter-chip[data-filter-type="' + kind + '"], .page.active .filter-chip[data-filter-type="' + kind + '"]');
        if (chip && !chip.classList.contains('active')) chip.click();
      }, ms);
    });
    setTimeout(forgetKind, 3000);
  });
  function readerChose() { window._kindTouched = true; forgetKind(); }
  // 「もっと見る」 under the band lands on the genus list in 更新順 (12-08; 新着順 before): ?sort=updated, or the link's
  // data-sort-pick when the page changes in place. Chosen again at the same moments as the kind above; a sort
  // the reader picks afterwards is theirs.
  document.addEventListener('click', function (e) {
    var a = e.target.closest && e.target.closest('a[data-sort-pick]');
    if (!a) return;
    window._pendingSort = a.getAttribute('data-sort-pick');
    // kept a few seconds in this tab too: right after a release the page reloads at the first page change and the
    // sort was lost (the list opened in name order, 12-08)
    try { sessionStorage.setItem('ao-sort', JSON.stringify({ k: window._pendingSort, t: Date.now() })); } catch (er) {}
  }, true);
  function storedSort() {
    try { var o = JSON.parse(sessionStorage.getItem('ao-sort') || 'null'); return o && Date.now() - o.t < 15000 ? o.k : ''; } catch (er) { return ''; }
  }
  document.addEventListener('ao:page', function (e) {
    if (e.detail !== 'genus') return;
    var sort = new URLSearchParams(location.search).get('sort') || window._pendingSort || storedSort();
    window._pendingSort = '';
    setTimeout(function () { try { sessionStorage.removeItem('ao-sort'); } catch (er) {} }, 3000);
    if (sort !== 'newest' && sort !== 'trust' && sort !== 'updated') return;
    window._sortTouched = false;
    // later tries too: on a slow first visit the list is built again once the genera are in, back in name order
    [80, 500, 1200, 2500, 4000, 6500, 10000].forEach(function (ms) {
      setTimeout(function () {
        var pg = document.getElementById('page-genus');
        if (!pg || !pg.classList.contains('active') || window._sortTouched) return;
        var bar = document.querySelector('#page-genus .genus-content:not([style*="none"]) .sort-bar') || document.querySelector('#page-genus .sort-bar');
        var chip = bar && bar.querySelector('.chip[data-sort="' + sort + '"]');
        if (!chip || chip.classList.contains('active')) return;
        chip.click();
        var sel = bar.querySelector('.sort-select');
        if (sel) sel.value = sort;
      }, ms);
    });
  });
  document.addEventListener('click', function (e) {
    if (e.isTrusted && e.target.closest && e.target.closest('#page-genus .chip[data-sort]')) window._sortTouched = true;
  });
  document.addEventListener('change', function (e) {
    if (e.isTrusted && e.target && e.target.matches && e.target.matches('#page-genus .sort-select')) window._sortTouched = true;
  });
  document.addEventListener('click', function (e) {
    if (e.isTrusted && e.target.closest && e.target.closest('#page-genus .genus-tab')) { readerChose(); return; }
    var c = e.target.closest && e.target.closest('.filter-chip[data-filter-type]');
    if (!c) return;
    if (e.isTrusted) readerChose();
    // phones show the kind as a select: it says the chosen kind too (it stayed on すべて, 11-25)
    var bar = c.closest('.sort-bar'), sel = bar && bar.querySelector('.filter-select');
    var v = c.getAttribute('data-filter-type');
    if (sel && [].some.call(sel.options, function (o) { return o.value === v; })) sel.value = v;
  });
  document.addEventListener('change', function (e) {
    if (e.target && e.target.matches && e.target.matches('.filter-select') && e.isTrusted) readerChose();
  });
  document.addEventListener('click', function (e) {
    var a = e.target.closest && e.target.closest('a[data-kind]');
    if (!a) return;
    window._pendingKind = a.getAttribute('data-kind');
    try { sessionStorage.setItem(KIND_KEY, JSON.stringify({ k: window._pendingKind, t: Date.now() })); } catch (er) {}
  }, true);

  /* ---------- 読みもの (board 12): articles by people who know these plants ---------- */
  var _articles = null, _articlesWaiters = [];
  function loadArticles(cb) {
    if (_articles) { cb(_articles); return; }
    _articlesWaiters.push(cb);
    if (_articlesWaiters.length > 1) return;
    var sbc = window._supabaseClient;
    var done = function (rows) { _articles = rows || []; var w = _articlesWaiters; _articlesWaiters = []; w.forEach(function (f) { f(_articles); }); };
    if (!sbc) { done([]); return; }
    sbc.from('articles').select('id, url, title, author, site, lang, published_on, kind, credential, summary, topics')
      .eq('is_published', true).order('published_on', { ascending: false, nullsFirst: false }).limit(500)
      .then(function (r) { done(r && !r.error ? r.data : []); }, function () { done([]); });
  }
  var extLink = function (a, inner, cls) {
    return '<a' + (cls ? ' class="' + cls + '"' : '') + ' href="' + esc(a.url) + '" target="_blank" rel="noopener noreferrer">' + inner
      + '<span aria-hidden="true"> ↗</span><span class="visually-hidden">（外部サイト）</span></a>';
  };
  var yearOfDate = function (v) { return v ? String(v).slice(0, 4) : ''; };
  var entryByName = function (n) {
    var store = window.cultivarData || (typeof cultivarData !== 'undefined' ? cultivarData : {});
    var e = store[n];
    if (!e) return null;
    try { return describe(n, e, e._type); } catch (er) { return null; }
  };
  // 11-25 owner: both lists are 「近日公開」 for everyone; ?preview=reading / ?preview=nurseries shows what is ready
  function soonBlock(text) { return '<div class="soon"><p class="soon__label">近日公開</p><p>' + esc(text) + '</p></div>'; }
  window.renderReadingPage = function () {
    var body = document.getElementById('reading-body');
    if (!body) return;
    if (!document.documentElement.classList.contains('pv-reading')) { body.innerHTML = soonBlock('ブログや note などに書かれた、アンスリウムに詳しい人の記事を一覧にします。準備ができしだい公開します。'); return; }
    waitForData(function () {
      loadArticles(function (rows) {
        if (!rows.length) { body.innerHTML = '<p class="people__intro">準備中です。</p>'; return; }
        var ja = rows.filter(function (a) { return a.lang === 'ja'; }).length, en = rows.filter(function (a) { return a.lang === 'en'; }).length;
        var html = '<p class="mypost-counts">記事 <span class="num">' + rows.length + '</span> 件 · 日本語 <span class="num">' + ja + '</span> · 英語 <span class="num">' + en + '</span></p>';
        if (en >= 3 && ja >= 1) html += '<div class="genus-tabs reading-tabs" role="tablist"><button type="button" class="genus-tab active" data-reading-lang="">全部</button><button type="button" class="genus-tab" data-reading-lang="ja">日本語</button><button type="button" class="genus-tab" data-reading-lang="en">英語</button></div>';
        html += '<ol class="entries reading-list">';
        rows.forEach(function (a) {
          var sub = [esc(a.author), esc(a.site), a.published_on ? '<span class="year">' + esc(yearOfDate(a.published_on)) + '</span>' : '', a.lang === 'en' ? '英語' : ''].filter(Boolean).join(' · ');
          var plants = (a.topics || []).map(function (n) { var d = entryByName(n); return d && d.state === 'ok' ? link(d, sciNameHtml(d.shownName)) : ''; }).filter(Boolean);
          html += '<li class="entry reading-item" data-lang="' + esc(a.lang) + '"><div class="entry__main">'
            + extLink(a, esc(a.title), 'entry__name reading-item__title')
            + '<span class="entry__sub">' + sub + '</span>'
            + (a.credential ? '<span class="entry__sub reading-item__cred">' + esc(a.credential) + '</span>' : '')
            + '<p class="people__note reading-item__summary">' + (window.italicizeSciNames ? window.italicizeSciNames(esc(a.summary)) : esc(a.summary)) + '</p>'
            + (plants.length ? '<p class="related__exit reading-item__plants">' + plants.join(' · ') + '</p>' : '')
            + '</div></li>';
        });
        body.innerHTML = html + '</ol>';
        body.querySelectorAll('[data-reading-lang]').forEach(function (b) {
          b.addEventListener('click', function () {
            var v = b.getAttribute('data-reading-lang');
            body.querySelectorAll('[data-reading-lang]').forEach(function (x) { x.classList.toggle('active', x === b); });
            body.querySelectorAll('.reading-item').forEach(function (li) { li.style.display = !v || li.getAttribute('data-lang') === v ? '' : 'none'; });
          });
        });
      });
    });
  };
  /* ---------- ナーセリー (owner, 11-25): nurseries' own sales sites ---------- */
  window.renderNurseriesPage = function () {
    var body = document.getElementById('nurseries-body');
    if (!body) return;
    var soon = soonBlock('国内外のナーセリーの販売サイトを一覧にします。準備ができしだい公開します。');
    if (!document.documentElement.classList.contains('pv-nurseries')) { body.innerHTML = soon; return; }
    var sbc = window._supabaseClient;
    if (!sbc) { body.innerHTML = soon; return; }
    sbc.from('nurseries').select('id, name, url, country, instagram, note').order('sort_order').order('name').limit(500).then(function (r) {
      var rows = r && !r.error ? r.data || [] : [];
      if (!rows.length) { body.innerHTML = soon; return; }
      var html = '<p class="mypost-counts">' + (lang() === 'en' ? 'Nurseries: <span class="num">' + rows.length + '</span>' : 'ナーセリー <span class="num">' + rows.length + '</span> 件') + '</p><ol class="entries nursery-list">';
      rows.forEach(function (a) {
        var sub = [esc(a.country), a.instagram ? '<a href="' + esc(a.instagram) + '" target="_blank" rel="noopener noreferrer">Instagram</a>' : ''].filter(Boolean).join(' · ');
        html += '<li class="entry"><div class="entry__main">' + extLink(a, esc(a.name), 'entry__name') + '<span class="entry__sub">' + sub + '</span>'
          + (a.note ? '<p class="people__note">' + esc(a.note) + '</p>' : '') + '</div></li>';
      });
      body.innerHTML = html + '</ol>';
    }, function () { body.innerHTML = soon; });
  };
  // 「この植物についての記事」 on a plant page: topics match the entry's name exactly (never a partial match)
  function renderArticlesFor(d) {
    var sec = document.getElementById('reading-for-section'), box = document.getElementById('reading-for-container');
    if (!sec || !box) return;
    sec.classList.add('d-none'); box.innerHTML = '';
    loadArticles(function (rows) {
      var mine = rows.filter(function (a) { return (a.topics || []).indexOf(d.fullName) !== -1; });
      var h1 = document.querySelector('#page-cultivar h1');
      if (!mine.length || !h1 || h1Key(h1) !== d.fullName) return;
      var li = function (a) { return '<li>' + extLink(a, esc(a.title)) + ' <span class="num">' + [esc(a.site), esc(yearOfDate(a.published_on))].filter(Boolean).join(' · ') + '</span></li>'; };
      var html = '<div class="related__group"><ul>' + mine.slice(0, 3).map(li).join('') + '</ul>';
      if (mine.length > 3) html += '<details class="timeline__fold"><summary>' + (lang() === 'en' ? (mine.length - 3) + ' more' : 'ほか ' + (mine.length - 3) + ' 件') + '</summary><ul>' + mine.slice(3).map(li).join('') + '</ul></details>';
      html += '</div><p class="related__exit"><a href="' + esc(base + 'reading/') + '" data-nav="reading">読みもの一覧へ →</a></p>';
      box.innerHTML = html;
      sec.classList.remove('d-none');
    });
  }
  // /ig/ depends on which entries have a photo: draw it again once the photo list is in
  document.addEventListener('ao:thumbs', function () {
    var g = document.getElementById('page-ig');
    if (g && g.classList.contains('active')) window.renderIgPage();
    var x = document.getElementById('page-explore');
    if (x && x.classList.contains('active')) window.renderExplorePage();
  });
  window.entryCiteLine = function (fullName, entry, type) {
    try { return citeHtml(describe(fullName, entry, type)); } catch (e) { return ''; }
  };

  /* ============================================================
     FRONT PAGE
     ============================================================ */
  function renderMastheadGenera(all) {
    var el = document.getElementById('masthead-genera');
    if (!el) return;
    var counts = {};
    all.forEach(function (d) { if (d.type !== 'seedling' && d.state === 'ok') counts[d.genus.toLowerCase()] = (counts[d.genus.toLowerCase()] || 0) + 1; });
    var html = '';
    (window._generaData || []).forEach(function (g) {
      html += '<a href="' + esc(base + g.slug + '/') + '" data-nav="genus" data-genus="' + esc(g.slug) + '">' + esc(g.name) + ' · ' + (counts[g.slug] || 0) + ' ' + esc(T('entries_unit')) + '</a>';
    });
    // The archive grows by demand: one mono link to ask for another genus
    html += '<a href="#" class="genus-request-link" data-i18n="genus_request_link">' + esc(T('genus_request_link')) + '</a>';
    el.innerHTML = html;
    var allLink = document.getElementById('ledger-all-link');
    if (allLink && window._generaData && window._generaData[0]) {
      allLink.setAttribute('data-genus', window._generaData[0].slug);
      allLink.setAttribute('href', base + window._generaData[0].slug + '/?sort=updated');   // 「もっと見る」 = the list in 更新順 (12-08)
    }
  }

  function renderLedgerStats(all) {
    var entries = all.filter(function (d) { return d.type !== 'seedling' && d.state === 'ok'; });
    var years = entries.map(function (d) { return d.type === 'species' ? d.pubYear : null; }).filter(Boolean);
    var countries = {};
    entries.forEach(function (d) { if (d.country) countries[d.country] = 1; });
    // one line under the search: 収録 40 品種 · 発表年 1829–2020 · 9 か国
    var el = document.getElementById('masthead-stats');
    if (!el) return;
    var n = Object.keys(countries).length;
    el.innerHTML = joinParts([
      esc(T('stats_recorded')) + ' <span class="num">' + entries.length + '</span> ' + esc(T('entries_unit')),
      years.length ? esc(T('ledger_years')) + ' <span class="num">' + Math.min.apply(null, years) + '–' + Math.max.apply(null, years) + '</span>' : '',
      n ? '<span class="num">' + n + '</span> ' + esc(T('countries_unit')) : ''
    ]);
  }

  function excerpt(text, max) {
    text = String(text || '').replace(/\s+/g, ' ').trim();
    if (text.length <= max) return text;
    var cut = text.slice(0, max);
    // Japanese text ends a sentence only at 。！？ — 「A. warocqueanum」「R. L. Dressler」「Gard. Chron.」 are not ends;
    // English text at '. ' after a word of three letters or more that is not capitalised (board 11)
    var m = Math.max(cut.lastIndexOf('。'), cut.lastIndexOf('！'), cut.lastIndexOf('？'));
    if (m < 0 && !/[぀-ヿ一-鿿]/.test(cut)) {
      var re = /[a-z0-9)]{3,}\. /g, hit;
      while ((hit = re.exec(cut))) m = hit.index + hit[0].length - 2;
    }
    if (m > max * 0.5) return cut.slice(0, m + 1);
    return cut + '…';
  }
  var _storyPost = '', _storyD = null;
  document.addEventListener('click', function (e) {
    var s = e.target.closest && e.target.closest('[data-story-share]');
    if (!s || !_storyD || !window.shareTextFor) return;
    var text = window.shareTextFor(_storyD);
    var track = function (ch) { if (typeof gtag === 'function') gtag('event', 'share_click', { cultivar: _storyD.displayName, channel: ch, source: 'story' }); };
    window.aoShareOrCopy({ text: text }, text, function () { track('os'); }, function () { showToast(T('share_band_copied')); track('copy'); });
  });
  document.addEventListener('click', function (e) {
    var c = e.target.closest && e.target.closest('[data-story-copy]');
    if (!c || !_storyPost) return;
    window.aoCopyText(_storyPost, function () { showToast(T('story_copied')); });
    if (typeof gtag === 'function') gtag('event', 'share_click', { channel: 'instagram_copy', source: 'story' });
  });
  // The leaf of the day turns at 0 時 in Japan (it turned at 9 時, on the UTC day, until 11-26)
  function storyDay() { return Math.floor((Date.now() + 9 * 36e5) / 864e5); }
  // The leaf waits for every record (several seconds on a phone): a reader who has been here today sees the copy
  // kept on their phone at once, and it is drawn again when the records are in (11-26)
  var STORY_KEY = 'ao-story';
  window.aoPaintStoryCopy = function () {
    var body = document.getElementById('story-body');
    if (!body || !body.querySelector('.loading-text')) return;
    try {
      var o = JSON.parse(localStorage.getItem(STORY_KEY) || 'null');
      if (!o || o.day !== storyDay() || o.lang !== lang() || !o.html) return;
      body.innerHTML = o.html;
      var dateEl = document.getElementById('story-date');
      if (dateEl && o.date) dateEl.textContent = o.date;
    } catch (er) {}
  };
  // The leaf of each day, decided at deploy (data/story-plan.json, scripts/build-story-plan.js, 12-13): the page
  // shows the plan's leaf, whose photo js/story-early.js has already started, and picks one itself only when the plan
  // has none for today (an old plan, the file missing, or the entry gone)
  var _storyPlan = null, _earlyStory = {};
  function storyPlan() {
    if (!window._storyPlanP) {
      var inline = null;
      try {
        var el = document.getElementById('story-plan-boot');
        if (el) inline = JSON.parse(el.textContent);
      } catch (e) { inline = null; }
      if (inline && inline.days) window._storyPlanP = Promise.resolve(inline);
    }
    if (!window._storyPlanP) {
      window._storyPlanP = typeof fetch === 'function'
        ? fetch('/data/story-plan.json').then(function (r) { return r.ok ? r.json() : null; }).catch(function () { return null; })
        : Promise.resolve(null);
    }
    return window._storyPlanP;
  }
  function planLeaf(day) {
    var days = _storyPlan && _storyPlan.days;
    var t = days && days[day] && days[day][lang()];
    return t && t.name ? t : null;
  }
  // the photo of the day is the largest thing on the top page: loaded first there, and not at all under another page
  function topShown() { var p = document.getElementById('page-top'); return !!(p && p.classList.contains('active')); }
  function storySaid(d) { return (lang() === 'en' ? d.textEn : d.text) || ''; }
  // { d, yd, thumb }: the plan's leaf when it is among the entries, else archive.js's own pick
  function storyPick(all) {
    var day = storyDay();
    var t = planLeaf(day), tY = planLeaf(day - 1);
    var find = function (name) { for (var i = 0; i < all.length; i++) if (all[i].fullName === name && storySaid(all[i]).length >= 60) return all[i]; return null; };
    var pd = t && find(t.name);
    if (pd) {
      var pyd = tY && find(tY.name);
      // the phone's copies of the photo, as js/story-early.js offers them (12-13 (4))
      var set = t.img && t.srcset && /^\/p\/[0-9a-f]{16}-\d+\.webp \d+w(, \/p\/[0-9a-f]{16}-\d+\.webp \d+w)*$/.test(t.srcset)
        && /^\(max-width: 640px\) \d{1,3}vw, 800px$/.test(t.sizes || '') ? { srcset: t.srcset, sizes: t.sizes } : null;
      return { d: pd, yd: pyd && pyd !== pd ? pyd : null, thumb: t.img || thumbUrl(pd.displayName), set: set };
    }
    // Candidates in order of preference; within each tier, entries with a photo come first
    // (the front page is a plate, so a story without an image is the last resort).
    var hasThumb = function (d) { return !!thumbUrl(d.displayName); };
    var tiers = [
      all.filter(function (d) { return d.type === 'species' && d.trust >= 70 && storySaid(d).length >= 60; }),
      all.filter(function (d) { return storySaid(d).length >= 60; })
    ];
    var pool = [];
    for (var ti = 0; ti < tiers.length && !pool.length; ti++) pool = tiers[ti].filter(hasThumb);
    for (ti = 0; ti < tiers.length && !pool.length; ti++) pool = tiers[ti];
    if (!pool.length) return null;
    pool.sort(function (a, b) { return a.displayName.localeCompare(b.displayName); });
    var d = pool[day % pool.length];
    // the leaf changes every day: yesterday's is one tap away (board 17 T221; no streak counts)
    var yd = pool.length > 1 ? pool[(day - 1 + pool.length) % pool.length] : null;
    return { d: d, yd: yd && yd !== d ? yd : null, thumb: thumbUrl(d.displayName) };
  }
  function renderStory(all) {
    var body = document.getElementById('story-body');
    var dateEl = document.getElementById('story-date');
    if (!body) return;
    if (dateEl) dateEl.textContent = fmtDate(new Date().toISOString());
    var pick = storyPick(all);
    if (!pick) { body.innerHTML = ''; body._aoStory = ''; return; }
    var day = storyDay();
    var d = pick.d, yd = pick.yd;
    var thumb = pick.thumb;
    var text = lang() === 'en' ? d.textEn : d.text;
    var html = '';
    if (thumb) html += '<figure class="story__figure">' + link(d, '<img src="' + esc(thumb) + '"' + (pick.set ? ' srcset="' + esc(pick.set.srcset) + '" sizes="' + esc(pick.set.sizes) + '"' : '') + ' alt="' + esc(d.displayName) + '"' + (topShown() ? ' fetchpriority="high"' : ' loading="lazy"') + ' decoding="async">') + '</figure>';
    html += '<h2 class="story__title">' + link(d, sciNameHtml(d.shownName)) + '</h2>';
    var cite = citeHtml(d);
    if (cite) html += '<p class="story__cite mono">' + cite + '</p>';
    var ex = excerpt(text, lang() === 'en' ? 320 : 170);
    // no drop cap: the text opens with a scientific name, and a raised first letter splits it ('A nthurium')
    html += '<p class="story__body">' + (window.italicizeSciNames ? window.italicizeSciNames(esc(ex)) : esc(ex)) + '</p>';
    html += link(d, esc(T('story_more')), 'story__more');
    if (yd && lang() !== 'en') html += '<p class="story__yesterday">昨日の一葉: ' + link(yd, sciNameHtml(yd.shownName)) + '<span class="story__tomorrow">次の一葉は 0 時に替わります</span></p>';
    // for the owner's Instagram post: the text to paste and the 1080×1350 image made in CI (T94)
    if (d.state === 'ok' && window.ogSlug) {
      html += '<p class="story__share"><button type="button" class="story__copy" data-story-share>' + esc(T('detail_share')) + '</button></p>';
      _storyD = d;
      // Instagram does not link a URL in a caption: the profile link goes to /ig/, where the plate number leads on
      // (T147). Three tags only, the owner's rule (12-02): the site, the genus, and genus+epithet from the registered
      // name, never guessed (a name with sp./aff./cf. has no epithet tag, so the Japanese genus name stands in)
      var plate = window.igPlateNo ? window.igPlateNo(d.fullName) : '';
      var g = String(d.genus || 'Anthurium');
      var tags = ['#aroidorigins', '#' + g.toLowerCase()];
      if (!/\b(sp|aff|cf)\./.test(d.fullName) && d.genus && d.epithet) tags.push('#' + (d.genus + d.epithet).toLowerCase().replace(/[^a-z0-9]/g, ''));
      else tags.push(g === 'Anthurium' ? '#アンスリウム' : '#aroid');
      _storyPost = ['今日の一葉。', d.shownName + (citeHtml(d) ? ' — ' + citeHtml(d).replace(/<[^>]+>/g, '') : ''), excerpt(text, 120), plate ? 'プロフィールのリンク → 図版 ' + plate : (window.getShareUrl ? window.getShareUrl(d.fullName) : ''), tags.join(' ')].filter(Boolean).join('\n\n');
      window._storyIg = { name: d.shownName, img: root + 'images/ig/' + window.ogSlug(d.genus, d.fullName) + '.png' };
    }
    // the same leaf drawn again (the full list after the early drawing, the photo list arriving) leaves the page alone:
    // a new <img> would load and paint once more
    if (body._aoStory === html) return;
    body._aoStory = html;
    // the leaf js/story-early.js drew before the scripts (12-13 (3)): its photo stays, already loaded and shown
    var earlyImg = body.querySelector('.story__figure[data-early] img');
    body.innerHTML = html;
    var newImg = earlyImg && earlyImg.getAttribute('src') === thumb && body.querySelector('.story__figure img');
    if (newImg) {
      earlyImg.setAttribute('alt', newImg.getAttribute('alt') || '');
      newImg.parentNode.replaceChild(earlyImg, newImg);
    }
    if (window.linkGlossaryTerms) window.linkGlossaryTerms(body.querySelector('.story__body'), 3);
    try { localStorage.setItem(STORY_KEY, JSON.stringify({ day: day, lang: lang(), html: body.innerHTML, date: dateEl ? dateEl.textContent : '' })); } catch (er) {}
  }

  function groupBy(list, keyFn) {
    var map = {};
    list.forEach(function (d) {
      var keys = keyFn(d);
      if (!Array.isArray(keys)) keys = [keys];
      keys.forEach(function (k) { if (!k) return; (map[k] = map[k] || []).push(d); });
    });
    return Object.keys(map).map(function (k) { return { key: k, items: map[k] }; })
      .sort(function (a, b) { return b.items.length - a.items.length || a.key.localeCompare(b.key); });
  }
  function indexGroupHtml(title, groups, limit, titleHref, navPage, labelOf) {
    if (!groups.length) return '';
    var head = titleHref ? '<a href="' + esc(titleHref) + '" data-nav="' + esc(navPage || 'people') + '">' + esc(title) + ' →</a>' : esc(title);
    var html = '<div class="index__group"><h3>' + head + '</h3><ul class="index__list">';
    groups.slice(0, limit || 999).forEach(function (g) {
      html += '<li class="index__item"><button type="button" class="index__toggle" aria-expanded="false"><span class="index__name">' + esc(labelOf ? labelOf(g.key) : g.key) + '</span><span class="index__count">' + g.items.length + '</span></button><ul class="index__sub">';
      g.items.slice().sort(function (a, b) { return (a.year || 9999) - (b.year || 9999) || a.displayName.localeCompare(b.displayName); }).forEach(function (d) {
        html += '<li>' + link(d, sciNameHtml(d.shownName)) + (d.year ? '<span class="mono">' + d.year + '</span>' : '') + '</li>';
      });
      html += '</ul></li>';
    });
    return html + '</ul></div>';
  }
  function renderIndex(all) {
    var el = document.getElementById('archive-index-body');
    if (!el) return;
    var counted = all.filter(function (d) { return d.type !== 'seedling' && d.state === 'ok'; }); // same rule as 収録
    var byCountry = groupBy(counted.filter(function (d) { return d.type === 'species'; }), function (d) { return d.country; });
    var byPerson = groupBy(counted, peopleOf);
    var fullName = function (key) { var a = authorityOf(key); return a && a.name ? a.name : key; };
    // the kind group is gone (the genus list filters by kind); five people, then the people index
    el.innerHTML = indexGroupHtml(T('index_localities'), byCountry, 999, base + 'locality/', 'locality', countryLabel) + indexGroupHtml(T('index_people'), byPerson, 5, base + 'people/', 'people', fullName);
    // people are shown by full name: draw again once the authority table is in
    if (!_authority) loadAuthority(function () { renderIndex(all); });
  }

  function renderTimeline(all) {
    var el = document.getElementById('archive-timeline-body');
    if (!el) return;
    // folded on phones; open on wide screens and when someone came for it (#archive-timeline)
    var fold = document.getElementById('timeline-fold');
    if (fold && !fold._init) { fold._init = true; if (window.innerWidth >= 900 || /timeline/.test(location.hash)) fold.open = true; }
    var items = all.filter(function (d) { return d.type === 'species' && d.pubYear; })
      .sort(function (a, b) { return a.pubYear - b.pubYear || a.displayName.localeCompare(b.displayName); });
    if (!items.length) { el.innerHTML = '<p class="empty-state">' + esc(T('timeline_empty')) + '</p>'; return; }
    var minY = Math.floor(items[0].pubYear / 10) * 10;
    var maxY = Math.ceil((items[items.length - 1].pubYear + 1) / 10) * 10;
    var span = Math.max(10, maxY - minY);
    var labelEvery = span > 120 ? 20 : 10;
    var html = '<div class="timeline__axis" aria-hidden="true"><div class="timeline__track"></div>';
    for (var y = minY; y <= maxY; y += 10) {
      var pct = (y - minY) / span * 100;
      var major = (y - minY) % labelEvery === 0;
      html += '<div class="timeline__tick' + (major ? '' : ' timeline__tick--minor') + '" style="left:' + pct.toFixed(2) + '%">' + (major ? '<span>' + y + '</span>' : '') + '</div>';
    }
    items.forEach(function (d, i) {
      var pct = (d.pubYear - minY) / span * 100;
      html += '<a class="timeline__dot timeline__dot--' + (i % 3) + '" style="left:' + pct.toFixed(2) + '%" href="' + esc(d.href) + '" data-nav="cultivar" data-key="' + esc(d.fullName) + '" data-year="' + d.pubYear + '" aria-label="' + esc(d.displayName + ', ' + d.pubYear) + '" tabindex="-1">'
        + '<span class="timeline__tip"><i>' + esc(d.epithet) + '</i> ' + d.pubYear + '</span></a>';
    });
    html += '</div>';
    // decade ledger
    var decades = {};
    items.forEach(function (d) { var k = Math.floor(d.pubYear / 10) * 10; (decades[k] = decades[k] || []).push(d); });
    html += '<ol class="timeline__list">';
    Object.keys(decades).sort(function (a, b) { return a - b; }).forEach(function (k) {
      html += '<li class="timeline__decade"><span class="mono">' + k + 's</span><div>';
      decades[k].forEach(function (d) {
        html += link(d, '<i>' + esc(d.epithet) + '</i><span class="num">' + d.pubYear + '</span>');
      });
      html += '</div></li>';
    });
    html += '</ol>';
    el.innerHTML = html;
  }

  var _front = null;
  // Thumbnails load separately from the records; when they arrive, pick the story again
  window.renderStoryOfDay = function () { if (_front) renderStory(_front); };
  function renderFront() {
    if (!document.getElementById('story-body')) return;
    var all = collectAll();
    _front = all;
    var pub = all; // individuals (原種・Clone) are names in the lists since 11-25
    renderMastheadGenera(pub);
    renderLedgerStats(pub);
    renderStory(all);
    renderIndex(pub);
    renderTimeline(pub);
  }

  /* ============================================================
     ENTRIES LEDGER (replaces "recently updated" cards)
     ============================================================ */
  var _ledgerArgs = null, _ledgers = {};
  window.refreshEntriesLedger = function () {
    Object.keys(_ledgers).forEach(function (id) { var a = _ledgers[id]; if (document.body.contains(a[0])) window.renderEntriesLedger.apply(null, a); else delete _ledgers[id]; });
  };
  window.renderEntriesLedger = function (grid, items, thumbMap, opts) {
    _ledgerArgs = [grid, items, thumbMap, opts];
    _ledgers[grid.id || 'grid'] = _ledgerArgs;
    // drawn from bare rows first; drawn again once the full entries (tags, verification) are in
    if (!window._dataFullyLoaded) waitForData(function () { var a = _ledgers[grid.id || 'grid']; if (a && a[0] === grid) window.renderEntriesLedger.apply(null, a); });
    thumbMap = thumbMap || {};
    opts = opts || {};
    var baseUrl = window._SUPABASE_URL || '';
    // The front page ledger is a record of the archive growing: show the date
    var withDate = !!opts.showDate;
    if (withDate) {
      var weekAgo = Date.now() - 7 * 864e5;
      var week = items.filter(function (it) { return new Date(it.created_at || it.updated_at || 0).getTime() >= weekAgo; }).length;
      var countEl = document.getElementById('new-entries-count');
      if (countEl && !countEl.innerHTML) countEl.textContent = '';   // 「この 1 週間」 fills it (board 17 T221)
    }
    // 12-20 便3: a person's and a place's names are photo cards in the new look (a 3:4 frame, so the 240 copies)
    var cards = !!(opts.cards && aoNew());
    var html = '<ol class="entries' + (cards ? ' ao-entrycards' : '') + '">', lastDay = '', fetched = items;
    if (withDate && grid.id === 'recently-updated-grid') {
      var newest = items.reduce(function (m, it) { return Math.max(m, new Date(it.created_at || it.updated_at || 0).getTime()); }, 0);
      var quiet = Date.now() - newest > 14 * 864e5;
      var newH = document.querySelector('#front-new > .section-title');
      if (newH) newH.textContent = T(quiet ? 'new_entries_title_quiet' : 'new_entries_title');
      if (quiet) withDate = false;
    }
    if (opts.max) items = items.slice(0, opts.max);
    items.forEach(function (item) {
      var origins = (item.origins || []);
      var formula = null;
      origins = origins.filter(function (o) { if (o && o._type === 'formula') { formula = o.formula; return false; } return true; });
      // the full entry (tags, verification, parents) when the archive is loaded, else the bare row
      var cached = (typeof cultivarData !== 'undefined' && cultivarData[item.cultivar_name]) || null;
      var d = describe(item.cultivar_name, cached || { origins: origins, formula: formula, _type: item.type, _id: item.id }, item.type);
      var stamp = withDate ? (item.created_at || item.updated_at || '') : '';
      // the map passed in may predate the thumbnails query; fall back to the live one
      if (!thumbMap[d.displayName] && window._thumbMap && window._thumbMap[d.displayName]) thumbMap[d.displayName] = window._thumbMap[d.displayName];
      var thumb = thumbMap[d.displayName] && baseUrl ? (window.galleryImg ? window.galleryImg(thumbMap[d.displayName], cards ? 240 : 120) : baseUrl + '/storage/v1/object/public/gallery-images/' + thumbMap[d.displayName]) : '';
      // new entries: one date heading per day (「2026.10.03 — 8 品種」) instead of the date on every line (T91)
      var day = stamp ? fmtDate(stamp) : '';
      if (withDate && day && day !== lastDay) {
        lastDay = day;
        var n = fetched.filter(function (it) { var st = it.created_at || it.updated_at || ''; return st && fmtDate(st) === day; }).length;
        html += '<li class="entries__day"><span class="num">' + esc(day) + '</span> — ' + esc(T('entries_day_count').replace('{n}', n)) + '</li>';
      }
      html += window.entryLine(d, { thumb: thumb, date: '', noPerson: opts.noPerson, noCountry: opts.noCountry });
    });
    html += '</ol>';
    grid.innerHTML = html;
  };

  /* ============================================================
     NEW PLANTS STRIP (12-02): the newest plants as photo cards that flow slowly from left to right, fade at the
     edges and come round again. A tap opens the plant; a finger resting on the strip (or the mouse, or the
     keyboard's focus) holds it still. With 「動きを減らす」 on, the cards stand still in a row that scrolls by hand.
     ============================================================ */
  var _stripArgs = null;
  /* While the page loads (12-02): the heading is the one the last visit settled on, and the band's place holds
     blank cards in the band's own shape, so nothing turns from the old list into the band once the names come.
     The heading stays unseen (its room kept) until it is known. */
  function newTitle(key) {
    var h = document.querySelector('#front-new > .section-title');
    if (!h) return;
    if (aoNew() && key === 'recent_moves_title') { aoWord(h, 'data-i18n', L('最近更新された名前', 'Recently updated names')); var s0 = document.getElementById('front-new'); if (s0) s0.classList.add('is-titled'); return; }
    if (h.hasAttribute('data-ao-i18n')) h.removeAttribute('data-ao-i18n');
    h.setAttribute('data-i18n', key);
    // the word list may not be in yet at the first look
    var words = { recent_moves_title: ['最近更新された品種', 'Recently updated'] }[key];
    var text = T(key);
    h.textContent = text !== key ? text : words[typeof currentLang !== 'undefined' && currentLang === 'en' ? 1 : 0];
    var sec = document.getElementById('front-new');
    if (sec) sec.classList.add('is-titled');
  }
  window.newStripWaitHtml = function () {
    var card = '<span class="nstrip__card"><span class="nstrip__img"></span>'
      + '<span class="nstrip__name"><i class="nstrip__bar"></i></span><span class="nstrip__kind"><i class="nstrip__bar nstrip__bar--s"></i></span></span>';
    return '<div class="nstrip nstrip--wait" aria-hidden="true"><div class="nstrip__track">' + new Array(9).join(card) + '</div></div>';
  };
  (function () {
    // one heading now (12-08), so it is known from the start
    newTitle('recent_moves_title');
    try { localStorage.removeItem('ao-new-title'); } catch (e) {}
    var grid = document.getElementById('recently-updated-grid');
    if (grid && !grid.querySelector('.nstrip')) grid.innerHTML = window.newStripWaitHtml();
    // never left without a heading if the names do not come
    setTimeout(function () { var sec = document.getElementById('front-new'); if (sec) sec.classList.add('is-titled'); }, 5000);
  })();
  /* 「最近更新された品種」 (owner, 12-08): the plants something happened to lately, newest first — a new name, a photo
     added, an origin added. One card per plant, dated by its latest move:
     - a new name: the entry's created_at
     - a photo: the photo's created_at; a photo put up within two hours of the name counts as the name itself
     - an origin: the record's date (a day, Japan time); the time is the entry's changed_at when that falls on the
       same day, else noon of that day. An origin dated the day the name came is part of the name.
     Private entries, entries of hidden genera and deleted ones never show (they are not in the archive). */
  // the rule lives in js/band.js (shared with the deploy's band, scripts/build-band.js)
  window.aoRecentMoves = function (posts, photos, max) {
    var store = window.cultivarData || (typeof cultivarData !== 'undefined' ? cultivarData : {});
    return window.AoBand.recentMoves(store, posts, photos, visibleSlugs(), !!window._dataFullyLoaded, Date.now(), max, window.RecordGate && window.RecordGate.listed);
  };
  /* 更新順 in the list (12-08): every plant's latest move by the band's own rule. Names alone are left out: the list
     falls back to when the name came. The photos' dates are the newest 1000 photos (an older photo is older than
     anything that would come near the top). */
  window.aoMoveTimes = function () {
    var photos = window._aoPhotoTimes || window._aoBandPhotos || [];
    var out = {};
    window.aoRecentMoves([], photos, Infinity).forEach(function (mv) { out[mv.key] = mv.t; });
    return out;
  };
  var _photoTimesLoading = null;
  window.aoLoadPhotoTimes = function () {
    if (_photoTimesLoading) return _photoTimesLoading;
    var sb = window._supabaseClient;
    if (!sb) return Promise.resolve();
    _photoTimesLoading = sb.from('cultivar_images').select('cultivar_name, storage_path, created_at')
      .order('created_at', { ascending: false }).limit(1000)
      .then(function (r) {
        if (r && !r.error && r.data) { window._aoPhotoTimes = r.data; window._aoPhotoTimesIn = true; }
        else _photoTimesLoading = null;   // tried again next time
      }, function () { _photoTimesLoading = null; });
    return _photoTimesLoading;
  };
  var _stripFirst = 0;
  // 12-13 (5): the band the deploy drew may already be on screen (js/story-early.js, grid._earlyHtml). It stays
  // until this page's own band is final (the whole archive and every plant's first photo are in), so it never
  // flips to a half-known band and back; the same band is kept as it is, a changed one is drawn. Never longer than
  // EARLY_HOLD: after that the page's band is drawn with what there is, as before.
  var EARLY_HOLD = 12000;
  window.renderNewStrip = function (grid, items, thumbMap, photos) {
    _stripArgs = [grid, items, thumbMap, photos];
    var early = grid._earlyHtml && grid.querySelector('.nstrip[data-early]') ? grid._earlyHtml : '';
    if (!window._dataFullyLoaded) {
      waitForData(function () { if (_stripArgs && _stripArgs[0] === grid) window.renderNewStrip.apply(null, _stripArgs); });
      // the origins are known once the archive is in: keep the blank cards a moment rather than shuffle the cards
      // once it comes; draw with what there is if it is slow
      if (!_stripFirst) _stripFirst = Date.now();
      if (Date.now() - _stripFirst < 3000) {
        setTimeout(function () { if (!window._dataFullyLoaded && _stripArgs && _stripArgs[0] === grid) window.renderNewStrip.apply(null, _stripArgs); }, 3000);
        if (!early && !grid.querySelector('.nstrip:not(.nstrip--wait)')) return;
      }
    }
    thumbMap = thumbMap || {};
    var baseUrl = window._SUPABASE_URL || '';
    newTitle('recent_moves_title');
    var moves = window.aoRecentMoves(items, photos, 12);
    // what happened, in a word on the card (the band's own words if the word list is not in yet); data-i18n swaps
    // it when the language is switched
    var en = typeof currentLang !== 'undefined' && currentLang === 'en';
    var moveWords = { post: ['新規', 'New'], photo: ['写真追加', 'Photo'], origin: ['由来追加', 'Origin'] };
    function moveWord(kind) { var k = 'strip_move_' + kind, t = T(k); return t !== k ? t : moveWords[kind][en ? 1 : 0]; }
    function thumbOf(name, mv) {
      var k = String(name || '').replace(' [Seedling]', '');
      return thumbMap[k] || (window._thumbMap && window._thumbMap[k]) || (mv && mv.photo) || '';
    }
    // a photo that arrives later moves its card up on the next redraw
    moves = window.AoBand.photoFirst(moves, thumbOf);
    var cards = moves.map(function (mv) {
      var item = mv.row || { cultivar_name: mv.key };
      var cached = (typeof cultivarData !== 'undefined' && cultivarData[item.cultivar_name]) || null;
      var origins = (item.origins || []).filter(function (o) { return !(o && o._type === 'formula'); });
      var d = describe(item.cultivar_name, cached || { origins: origins, _type: item.type, _id: item.id }, item.type);
      if (!thumbMap[d.displayName] && window._thumbMap && window._thumbMap[d.displayName]) thumbMap[d.displayName] = window._thumbMap[d.displayName];
      var path = thumbMap[d.displayName] || thumbOf(item.cultivar_name, mv);
      var src = path && baseUrl ? (window.galleryImg ? window.galleryImg(path, 240) : baseUrl + '/storage/v1/object/public/gallery-images/' + path) : '';
      return { href: d.href, key: d.fullName, src: src, nameHtml: sciNameHtml(window.AoBand.shortGenus(d.shownName)), move: mv.kind, moveWord: moveWord(mv.kind), kindWord: kindWord(d) };
    });
    var html = window.AoBand.html(cards);
    if (early) {
      if (html === early) {
        // the deploy's band is this band: keep it moving where it is
        grid._earlyHtml = '';
        grid._stripHtml = html;
        grid.querySelector('.nstrip').removeAttribute('data-early');
        if (window.aoBandSetup) window.aoBandSetup();
        if (_aoHomeLook && aoNew()) _aoHomeLook();
        return;
      }
      if (!grid._earlyAt) grid._earlyAt = Date.now();
      var isFinal = window._dataFullyLoaded && window._thumbsReady;
      if (!isFinal && Date.now() - grid._earlyAt < EARLY_HOLD) {
        setTimeout(function () { if (_stripArgs && _stripArgs[0] === grid) window.renderNewStrip.apply(null, _stripArgs); }, EARLY_HOLD);
        return;
      }
      grid._earlyHtml = '';
    }
    if (!html) { grid.innerHTML = ''; grid._stripHtml = ''; return; }
    // redrawn only when something changed, so the band does not jump back to the start
    if (grid._stripHtml === html && grid.querySelector('.nstrip')) return;
    grid._stripHtml = html;
    grid.innerHTML = html;
    if (window.aoBandSetup) window.aoBandSetup();
    if (_aoHomeLook && aoNew()) _aoHomeLook();
  };
  // a photo that arrives later fills its card
  document.addEventListener('ao:thumbs', function () { if (_stripArgs && document.body.contains(_stripArgs[0])) window.renderNewStrip.apply(null, _stripArgs); });
  // the cards' words (未記載, 不明・Clone…) follow a switch of language (owner, 12-08)
  document.addEventListener('ao:lang', function () { if (_stripArgs && document.body.contains(_stripArgs[0])) window.renderNewStrip.apply(null, _stripArgs); });
  /* the band is moved by script, so a finger can drag it either way: left and right move it back and forth, a
     flick lets it glide a little, and once let go it flows on (owner, 12-02). A drag is not a tap: the card under
     the finger opens only on a tap. A finger resting on it, the mouse over it or the keyboard's focus in it holds it
     still. With 「動きを減らす」 on, the CSS row that scrolls by hand stays as it is. */
  var _band = null;
  var _reduce = window.matchMedia ? window.matchMedia('(prefers-reduced-motion: reduce)') : null;
  var _canHover = window.matchMedia ? window.matchMedia('(hover: hover)').matches : false;
  function bandWrap(x) {
    var w = _band.w;
    if (!(w > 0)) return 0;
    x = x % w;
    if (x > 0) x -= w;
    return x;
  }
  function bandPut() { _band.track.style.transform = 'translate3d(' + _band.x.toFixed(2) + 'px,0,0)'; }
  function bandMeasure() {
    _band.w = _band.track.scrollWidth / 2;
    var secs = parseFloat(getComputedStyle(_band.el).getPropertyValue('--nstrip-time')) || 50;
    _band.speed = _band.w / secs;
  }
  function bandSetup() {
    var el = document.querySelector('.nstrip');
    // the new look's band does not move: the cards are moved by a finger (SPEC §1.1, 12-20)
    if (el && aoNew()) { el.classList.remove('is-js'); var tr = el.querySelector('.nstrip__track'); if (tr) tr.style.transform = ''; _band = null; return; }
    if (!el || (_reduce && _reduce.matches)) { if (el) el.classList.remove('is-js'); _band = null; return; }
    var track = el.querySelector('.nstrip__track');
    if (_band && _band.track === track) return;
    var keep = _band ? _band.x : null;
    // a band already moving by CSS (the deploy's band, put up before the scripts: 12-13 (5)) goes on from where it is
    if (keep === null) {
      try {
        var m = getComputedStyle(track).transform;
        var tx = m && m !== 'none' ? parseFloat(m.replace(/^matrix(3d)?\(/, '').split(',')[m.indexOf('matrix3d') === 0 ? 12 : 4]) : NaN;
        if (tx < 0) keep = tx;
      } catch (e) {}
    }
    el.classList.add('is-js');
    _band = { el: el, track: track, x: 0, w: 0, speed: 0, drag: null, glide: 0, quiet: 0 };
    bandMeasure();
    _band.x = keep !== null ? bandWrap(keep) : -_band.w;
    bandPut();
  }
  window.aoBandSetup = bandSetup;
  var _last = 0;
  function bandTick(now) {
    requestAnimationFrame(bandTick);
    var dt = _last ? Math.min((now - _last) / 1000, 0.1) : 0;
    _last = now;
    if (!_band || !dt || document.hidden || !_band.el.isConnected || !_band.el.offsetParent) return;
    // a band set up while the top page was hidden (coming back to it from a plant page) was measured as 0 wide
    // and stood still (owner, 12-07): measure it again once it can be seen
    if (!(_band.w > 0)) {
      bandMeasure();
      if (!(_band.w > 0)) return;
      _band.x = -_band.w;
      bandPut();
    }
    if (_band.drag) return;
    if (Math.abs(_band.glide) > 8) {
      _band.x = bandWrap(_band.x + _band.glide * dt);
      _band.glide *= Math.exp(-dt * 3.5);
      bandPut();
      return;
    }
    _band.glide = 0;
    if (_band.el.matches(':focus-within') || (_canHover && _band.el.matches(':hover'))) return;
    _band.x = bandWrap(_band.x + _band.speed * dt);
    bandPut();
  }
  requestAnimationFrame(bandTick);
  document.addEventListener('pointerdown', function (e) {
    if (!_band || !e.isPrimary || (e.pointerType === 'mouse' && e.button !== 0)) return;
    if (!e.target.closest || !_band.el.contains(e.target)) return;
    _band.glide = 0;
    _band.drag = { id: e.pointerId, x0: e.clientX, y0: e.clientY, from: _band.x, moved: false, lx: e.clientX, lt: e.timeStamp, v: 0 };
  }, { passive: true });
  document.addEventListener('pointermove', function (e) {
    var d = _band && _band.drag;
    if (!d || e.pointerId !== d.id) return;
    var dx = e.clientX - d.x0, dy = e.clientY - d.y0;
    if (!d.moved) {
      if (Math.abs(dy) > 10 && Math.abs(dy) > Math.abs(dx)) { _band.drag = null; return; }   // the page is being scrolled
      if (Math.abs(dx) < 8) return;
      d.moved = true;
      _band.el.classList.add('is-dragging');
      try { _band.el.setPointerCapture(e.pointerId); } catch (err) {}
    }
    var dt = (e.timeStamp - d.lt) / 1000;
    if (dt > 0) d.v = 0.7 * ((e.clientX - d.lx) / dt) + 0.3 * d.v;
    d.lx = e.clientX; d.lt = e.timeStamp;
    _band.x = bandWrap(d.from + dx);
    bandPut();
  }, { passive: true });
  function bandRelease(e) {
    var d = _band && _band.drag;
    if (!d || e.pointerId !== d.id) return;
    _band.drag = null;
    if (!d.moved) return;
    _band.el.classList.remove('is-dragging');
    // a flick glides on; a finger that stopped before lifting does not
    _band.glide = e.timeStamp - d.lt > 80 ? 0 : Math.max(-2400, Math.min(2400, d.v));
    _band.quiet = Date.now();
  }
  document.addEventListener('pointerup', bandRelease, { passive: true });
  document.addEventListener('pointercancel', bandRelease, { passive: true });
  // the click that ends a drag opens nothing (caught before the page's own link handling)
  window.addEventListener('click', function (e) {
    if (!_band || !_band.quiet || Date.now() - _band.quiet > 400) return;
    if (!e.target.closest || !e.target.closest('.nstrip')) return;
    _band.quiet = 0;
    e.preventDefault();
    e.stopImmediatePropagation();
  }, true);
  document.addEventListener('dragstart', function (e) { if (e.target.closest && e.target.closest('.nstrip')) e.preventDefault(); });
  window.addEventListener('resize', function () { if (_band) { bandMeasure(); _band.x = bandWrap(_band.x); bandPut(); } });
  if (_reduce && _reduce.addEventListener) _reduce.addEventListener('change', function () {
    var el = document.querySelector('.nstrip');
    if (el) { el.classList.remove('is-js'); el.querySelector('.nstrip__track').style.transform = ''; }
    _band = null;
    bandSetup();
  });

  /* ============================================================
     DETAIL PAGE: specimen label + related entries
     ============================================================ */
  var _detailArgs = null;
  function cell(k, v) { return v ? '<div class="specimen__cell"><span class="specimen__k">' + esc(T(k)) + '</span><span class="specimen__v">' + v + '</span></div>' : ''; }
  // a parent is written as recorded and never linked: the same name on two plants does not make them the same
  // individual, so a cross is not tied to any entry by name (owner, 11-02)
  function parentHtml(all, name) { return sciNameHtml(name); }
  // why a required field is empty: sine loc. / not applicable are facts; anything else is 記録なし (not yet checked)
  function absentHtml(d, field) {
    var v = d.absent[field];
    var key = v === 'sine_loc' ? 'absent_sine_loc' : v === 'not_applicable' ? 'absent_na' : 'absent_none';
    return '<span class="absent' + (key === 'absent_none' ? ' absent--none' : '') + '">' + esc(T(key)) + '</span>';
  }
  // a seedling's age: 「播種から 34日」, then months, then years and months (12-01)
  function seedlingAge(sowing, at) {
    var m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(sowing || ''));
    if (!m) return '';
    var from = Date.UTC(+m[1], +m[2] - 1, +m[3]);
    var to = at ? new Date(at) : new Date();
    var toDay = Date.UTC(to.getFullYear(), to.getMonth(), to.getDate());
    var days = Math.floor((toDay - from) / 864e5);
    if (!(days >= 0)) return '';
    if (days < 60) return T('seedling_days').replace('{n}', days);
    var months = (to.getFullYear() - +m[1]) * 12 + (to.getMonth() - (+m[2] - 1)) - (to.getDate() < +m[3] ? 1 : 0);
    if (months < 24) return T('seedling_months').replace('{n}', months);
    return T('seedling_years').replace('{y}', Math.floor(months / 12)).replace('{m}', months % 12);
  }
  window.aoSeedlingAge = seedlingAge;
  window.aoSeedlingDay = function (sowing, at) {
    var m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(sowing || '')), a = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(at || ''));
    if (!m || !a) return null;
    var n = Math.floor((Date.UTC(+a[1], +a[2] - 1, +a[3]) - Date.UTC(+m[1], +m[2] - 1, +m[3])) / 864e5);
    return n >= 0 ? n : null;
  };
  function sinceSowingHtml(sowing) {
    var age = seedlingAge(sowing);
    return age ? '<span class="specimen__since">' + esc(T('seedling_since_sowing').replace('{n}', age)) + '</span>' : '';
  }
  // 名前のもとになった標本 (12-25, Yuta さん「1を進めて」): where the type specimen is kept and its own page. data/type-specimens.json,
  // by the entry's id, written by hand after the record was checked against IPNI or the paper; the photo stays on the keeper's
  // page. k: holotype / type (the catalogue says only "type") / plant (taken from the type plant) / figure (a plate, no specimen).
  var _typesp = null, _typespWait = null;
  function loadTypeSpecimens() {
    if (_typesp) return Promise.resolve(_typesp);
    if (_typespWait) return _typespWait;
    var av = ((document.querySelector('script[src*="archive.js"]') || {}).src || '').split('v=')[1] || '1';
    _typespWait = fetch(root + 'data/type-specimens.json?v=' + av).then(function (r) { if (!r.ok) throw new Error(r.status); return r.json(); })
      .then(function (j) { _typesp = j; return j; }, function () { _typespWait = null; return null; });
    return _typespWait;
  }
  if (/\/anthurium\/[^/]/.test(location.pathname)) loadTypeSpecimens();
  function typeSpecimenCell(m) {
    return '<div class="specimen__cell specimen__cell--wide specimen__cell--typesp"><span class="specimen__k">' + esc(T('spec_type_specimen')) + '</span>'
      + '<span class="specimen__v">' + esc(window.currentLang === 'en' ? m.en : m.ja)
      + '<span class="typesp__kind">' + esc(T('typesp_' + m.k)) + '</span>'
      + '<a class="typesp__link" href="' + esc(m.u) + '" target="_blank" rel="noopener">' + esc(T(m.l ? 'typesp_open_' + m.l : m.k === 'figure' ? 'typesp_open_figure' : m.p ? 'typesp_open_photo' : 'typesp_open')) + '</a>'
      + '<details class="trait-src"><summary>' + esc(T('spec_meaning_source')) + '</summary>'
      + (m.src || []).map(function (s) {
        return '<q lang="la-x-en" class="trait-src__q">' + esc(s.q) + '</q><span class="trait-src__cite"><a href="' + esc(s.u) + '" target="_blank" rel="noopener">' + esc(s.t) + '</a></span>';
      }).join('') + '</details></span></div>';
  }
  function fillTypeSpecimen(el, d) {
    var put = function (all) {
      var m = all && all[d.id], box = el.querySelector('.specimen');
      if (!m || m.n !== d.displayName || !box || box.querySelector('.specimen__cell--typesp') || !window._aoSpecD || window._aoSpecD.id !== d.id) return;
      // after the places, before 生え方・葉柄の断面 (which may already be there) and 検証
      var next = box.querySelector('.specimen__cell--trait') || box.querySelector('.specimen__cell--verify');
      if (next) next.insertAdjacentHTML('beforebegin', typeSpecimenCell(m)); else box.insertAdjacentHTML('beforeend', typeSpecimenCell(m));
    };
    if (_typesp) put(_typesp); else loadTypeSpecimens().then(put);
  }
  // 名前の意味 (12-24, Yuta さん): the first line of a 原種's label. data/name-meanings.json, by the entry's id: only what a
  // source that was read says, with its own words behind 「出典」. A species not in the file shows no line at all.
  var _means = null, _meansWait = null;
  function loadMeanings() {
    if (_means) return Promise.resolve(_means);
    if (_meansWait) return _meansWait;
    var av = ((document.querySelector('script[src*="archive.js"]') || {}).src || '').split('v=')[1] || '1';
    _meansWait = fetch(root + 'data/name-meanings.json?v=' + av).then(function (r) { if (!r.ok) throw new Error(r.status); return r.json(); })
      .then(function (j) { _means = j; return j; }, function () { _meansWait = null; return null; });
    return _meansWait;
  }
  // asked for while the entry itself is still loading, so the line is there when the label is drawn
  if (/\/anthurium\/[^/]/.test(location.pathname)) loadMeanings();
  function meaningCell(m) {
    return '<div class="specimen__cell specimen__cell--wide specimen__cell--mean"><span class="specimen__k">' + esc(T('spec_meaning')) + '</span>'
      + '<span class="specimen__v">' + esc(window.currentLang === 'en' ? m.en : m.ja)
      + '<details class="trait-src"><summary>' + esc(T('spec_meaning_source')) + '</summary>'
      + (m.src || []).map(function (s) {
        return '<q lang="la-x-en" class="trait-src__q">' + esc(s.q) + '</q><span class="trait-src__cite"><a href="' + esc(s.u) + '" target="_blank" rel="noopener">' + esc(s.t) + '</a></span>';
      }).join('') + '</details></span></div>';
  }
  function fillMeaning(el, d) {
    var put = function (all) {
      var m = all && all[d.id], box = el.querySelector('.specimen');
      // the file names the species too: an id that has come to mean another name shows nothing
      if (!m || m.n !== d.displayName || !box || box.querySelector('.specimen__cell--mean') || !window._aoSpecD || window._aoSpecD.id !== d.id) return;
      box.insertAdjacentHTML('afterbegin', meaningCell(m));
    };
    if (_means) put(_means); else loadMeanings().then(put);
  }
  // 生え方・葉柄の断面 (12-22): only what a description says, with its source (traits.js, table species_traits),
  // or for the habit, when no description says it, what the herbarium labels say (標本の記録, 12-23).
  // A species with nothing found shows nothing: no 「記録なし」 for these two.
  // On a species' own page they are in the HTML (12-25, #ao-traits, scripts/generate-static-pages.js), so the label and the
  // introduction are whole from the first draw; the table is still asked, and a changed value takes its place.
  var _traits = {};
  window.aoTraitsBusy = function () { var x = window._aoSpecD && _traits[window._aoSpecD.id]; return !!(x && x.wait && !x.rows); };
  var TRAIT_COLS = 'cultivar_id, field, vals, quote, source, url, source_kind, label_counts';
  function traitsKey(rows) {
    return JSON.stringify((rows || []).map(function (r) { return [r.field, r.vals, r.quote, r.source, r.url, r.source_kind, r.label_counts]; }).sort(function (a, b) { return a[0] < b[0] ? -1 : 1; }));
  }
  function traitCell(row) {
    var lang = window.currentLang === 'en' ? 'en' : 'jp';
    var spm = row.source_kind === 'specimen';   // a herbarium label, not a description (12-23)
    var kind = spm ? T('trait_specimen') + ': ' : row.source_kind === 'protologue' ? T('trait_protologue') + ': ' : row.source_kind === 'redescription' ? T('trait_redescription') + ': ' : '';
    var src = row.url && /^https?:\/\//i.test(row.url)
      ? '<a href="' + esc(row.url) + '" target="_blank" rel="noopener">' + esc(row.source) + '</a>' : esc(row.source);
    return '<div class="specimen__cell specimen__cell--trait"><span class="specimen__k">' + esc(T(row.field === 'habit' ? 'spec_habit' : 'spec_petiole')) + '</span>'
      + '<span class="specimen__v">' + esc(window.AoTraits.valueText(row, lang))
      + '<details class="trait-src"><summary>' + esc(T(spm ? 'trait_label_quote' : 'trait_quote')) + '</summary>'
      + '<q lang="la-x-en" class="trait-src__q">' + esc(row.quote) + '</q>'
      + '<span class="trait-src__cite">' + kind + src + '</span>'
      + (spm ? '<span class="trait-src__cite">' + esc(T('trait_label_counts').replace('{n}', window.AoTraits.countsTotal(row.label_counts)).replace('{list}', '')).trim() + ' <span class="trait-src__n">' + esc(window.AoTraits.countsText(row.label_counts, lang)) + '</span></span>' : '')
      + '</details></span></div>';
  }
  // 原種の短い説明 (12-25): EntryMeta.lead, the same words as the static page; the growth habit joins it when it is in
  function leadHtml(d, rows) {
    var e = (window.cultivarData || (typeof cultivarData !== 'undefined' ? cultivarData : {}))[d.fullName], en = lang() === 'en';
    if (!e || !window.EntryMeta || !window.EntryMeta.lead) return '';
    var r = window.AoTraits && (rows || []).filter(function (x) { return x.field === 'habit' && window.AoTraits.showable(x); })[0];
    var text = window.EntryMeta.lead({ cultivar_name: d.fullName, type: e._type || d.type, origins: e.origins || [], aliases: e._aliases || [], tags: e._tags || [], species_qualifier: e._qualifier || null },
      { en: en, place: regionLabel, habit: r ? { words: r.vals.map(function (v) { return window.AoTraits.label(v, en ? 'en' : 'jp'); }), specimen: r.source_kind === 'specimen' } : null });
    // the plant's own name in italics, not the word after it (「a species of Anthurium from」)
    return text ? '<p class="entry-lead">' + esc(text).split(esc(d.shownName)).join(sciNameHtml(d.shownName)) + '</p>' : '';
  }
  function placeTraits(el, id, rows) {
    if (!rows || !rows.length || !el.isConnected) return;
    var ld = el.querySelector('.entry-lead');
    if (ld && window._aoSpecD && window._aoSpecD.id === id) ld.outerHTML = leadHtml(window._aoSpecD, rows) || ld.outerHTML;
    var box = el.querySelector('.specimen');
    if (!box || box.querySelector('.specimen__cell--trait')) return;
    // the page may have moved on to another name meanwhile
    if (!window._aoSpecD || window._aoSpecD.id !== id) return;
    var html = ['habit', 'petiole'].map(function (f) {
      var r = rows.filter(function (x) { return x.field === f && window.AoTraits.showable(x); })[0];
      return r ? traitCell(r) : '';
    }).join('');
    if (!html) return;
    var ver = box.querySelector('.specimen__cell--verify');
    if (ver) ver.insertAdjacentHTML('beforebegin', html); else box.insertAdjacentHTML('beforeend', html);
  }
  function fillTraits(el, id) {
    if (!window.AoTraits) return;
    if (_traits[id] && _traits[id].rows) {
      placeTraits(el, id, _traits[id].rows);
      if (!_traits[id].page) return;
    }
    if (_traits[id] && _traits[id].wait) { _traits[id].wait.then(function () { placeTraits(el, id, (_traits[id] || {}).rows); }); return; }
    var sbc = window._supabaseClient, had = _traits[id] && _traits[id].rows;
    if (!sbc) return;
    var p = sbc.from('species_traits').select(TRAIT_COLS).eq('cultivar_id', id)
      .then(function (r) {
        // a missing table (before the SQL runs) or an error: nothing is shown, and the next visit tries again
        if (r && !r.error && Array.isArray(r.data)) _traits[id] = { rows: r.data };
        else if (!had) delete _traits[id];
      }, function () { if (!had) delete _traits[id]; });
    _traits[id] = { wait: p, rows: had };
    p.then(function () {
      var rows = (_traits[id] || {}).rows;
      if (had && traitsKey(had) !== traitsKey(rows)) el.querySelectorAll('.specimen__cell--trait').forEach(function (n) { n.remove(); });
      placeTraits(el, id, rows);
    });
  }
  function renderSpecimen(d, all) {
    var el = document.getElementById('specimen-label');
    if (!el) return;
    var cells = '';
    // sp. / aff. / cf. names take the undescribed form too (BOARD 10-07)
    var undescribed = d.type === 'species' && !d.isIndividual && isUndescribed(d);
    if (undescribed) {
      var stKey = { undescribed: 'status_undescribed', provisional_name: 'status_provisional', unresolved: 'status_unresolved' }[d.speciesStatus] || 'status_unresolved';
      cells += cell('spec_status', esc(T(stKey)));
      cells += cell('spec_region', distributionHtml(d.originRegion || d.habitat, d.rangeNotes));
      cells += cell('spec_closest', esc(d.closestSpecies));
      cells += cell('spec_introduced_by', esc(d.introducedBy));
      cells += cell('spec_trade_names', esc(d.tradeNames.join(' / ')));
      cells += cell('spec_working_name', esc(d.workingNameOrigin));
    } else if (d.type === 'species') {
      cells += cell('spec_author', linkPeople(d.author) || absentHtml(d, 'author_name'));
      cells += cell('spec_pub_year', yearSpan(d.pubYear) || absentHtml(d, 'publication_year'));
      cells += cell('spec_collector', linkPeople(d.collector));
      cells += cell('spec_col_year', yearSpan(d.colYear));
      // type locality and distribution with the same value take one cell
      if (d.locality && d.habitat && d.locality === d.habitat) cells += cell('spec_locality_habitat', distributionHtml(d.locality, d.rangeNotes));
      else {
        cells += cell('spec_locality', d.locality ? esc(countryLabel(d.locality)) : absentHtml(d, 'type_locality'));
        if (!d.locality && d.formLocality) cells += cell('spec_form_locality', esc(d.formLocality));
        cells += cell('spec_habitat', distributionHtml(d.habitat, d.rangeNotes) || absentHtml(d, 'known_habitats'));
      }
    } else {
      if (d.isIndividual) cells += cell('individual_namer', linkPeople(d.namer));
      else if (d.type === 'clone' && !d.breeder && d.namer) cells += cell('spec_namer', linkPeople(d.namer));
      else if (d.breederSaid) cells += cell('spec_breeder', esc(d.breederSaid) + ' <span class="absent">' + esc(T('parentage_unconfirmed')) + '</span>');
      else cells += cell('spec_breeder', linkPeople(d.breeder || d.namer || d.creator) || (d.type === 'seedling' || d.isIndividual ? '' : absentHtml(d, 'breeder')));
      cells += cell(d.type === 'seedling' ? 'spec_sowing' : d.isIndividual ? 'individual_year' : 'spec_year', d.type === 'seedling' ? (d.sowing ? esc(/^\d{4}-\d{2}-\d{2}/.test(d.sowing) ? fmtDate(d.sowing) : d.sowing) + sinceSowingHtml(d.sowing) : '') : ((d.namingYear || d.year) ? '<span class="num">' + (d.namingYear || d.year) + '</span>' : ''));
      var unconfirmed = d.tags.indexOf('parentage_unconfirmed') !== -1;
      if (d.parentA || d.parentB) cells += cell('spec_parents', parentHtml(all, d.parentA || T('lineage_unknown')) + ' × ' + parentHtml(all, d.parentB || T('lineage_unknown')) + (unconfirmed ? ' <span class="absent">' + esc(T('parentage_unconfirmed')) + '</span>' : ''));
      else if (d.type === 'hybrid') cells += cell('spec_parents', d.formulaStatus === 'unknown' ? esc(T('lineage_unknown')) : absentHtml(d, 'formula'));
    }
    if (d.selectedFrom) {
      // an individual names its species; a Clone selected from another plant names that plant
      var parentSp = all.filter(function (x) { return x.id && x.id === d.selectedFrom; })[0];
      if (parentSp) cells = cell(d.isIndividual ? 'spec_selected_from' : 'spec_selected_from_clone', link(parentSp, sciNameHtml(parentSp.shownName))
        + (d.tags.indexOf('selection_unconfirmed') !== -1 ? ' <span class="absent">' + esc(T('parentage_unconfirmed')) + '</span>' : '')) + cells;
    }
    // an individual: who brought it in and where it came from
    if (d.isIndividual) cells += cell('spec_introduced_by', linkPeople(d.introducedBy)) + cell('individual_acquisition', d.acquisition ? esc(T('acq_' + d.acquisition)) : '') + cell('spec_acquired_from', esc(d.acquiredFrom)) + cell(d.acquisition === 'wild' ? 'spec_collected_at' : 'spec_region', distributionHtml(d.originRegion || d.formLocality || d.locality || d.habitat));
    var labelAliases = window.EntryMeta.shownAliases(d.displayName, d.aliases, d.type);
    // under the name, not in the label (BOARD 10-07 T73)
    var aliasEl = document.getElementById('detail-aliases');
    if (aliasEl) {
      aliasEl.textContent = labelAliases.length ? T('spec_aliases') + ': ' + labelAliases.join(' / ') : '';
      aliasEl.classList.toggle('d-none', !labelAliases.length);
    }
    // the last line of every label: 検証 (BOARD §3.4)
    if (d.type !== 'seedling') {
      var ver;
      // the date once: the note loses any date of its own
      var vnote = d.verificationNote && d.verificationNote.indexOf('[要再確認]') !== 0 ? d.verificationNote.replace(/[（(]\s*\d{4}-\d{2}-\d{2}\s*点検\s*[)）]/g, '').trim() : '';
      if (vnote && window.currentLang === 'en') vnote = verifyNoteEn(vnote);
      if (d.verifiedAt) ver = '<span class="verified-mark">✓</span> ' + esc(T('verified_label')) + ' <span class="num">' + esc(fmtDate(d.verifiedAt)) + '</span>' + (vnote ? ' · ' + esc(vnote) : '');
      else {
        var vv = (d.origin && d.origin.votes) || {}, ag = parseInt(vv.agree, 10) || 0, dg = parseInt(vv.disagree, 10) || 0;
        ver = (ag >= 3 && ag > dg) ? esc(T('verified_community').replace('{a}', ag).replace('{d}', dg)) : esc(T('verified_none'));
      }
      cells += '<div class="specimen__cell specimen__cell--wide specimen__cell--verify"><span class="specimen__k">' + esc(T('spec_verification')) + '</span><span class="specimen__v">' + ver + '</span></div>';
    }
    // a dispute is said once, in the note under the label
    var note = d.nameStatus === 'disputed' ? T('name_status_disputed') : d.formulaStatus === 'disputed' ? T('formula_disputed') : d.nameStatus === 'trade' ? T('name_status_trade') : d.nameStatus === 'informal' ? T('name_status_informal') : '';
    // 由来はひとつ、説は複数 (12-22, docs/ai-fill-rules.md 5-6): with two or more records the label says it is drawn
    // from one of them, so its cells do not read as the settled answer
    var fromLine = d.type !== 'seedling' && cells && d.recordCount >= 2 ? '<p class="specimen__from">' + esc(T('spec_from_top')) + '</p>' : '';
    var leadRows = d.id && _traits[d.id] && _traits[d.id].rows;
    el.innerHTML = leadHtml(d, leadRows) + (cells ? '<div class="specimen">' + cells + '</div>' : '') + fromLine + (note ? '<p class="specimen__note">' + esc(note) + '</p>' : '');
    aoNoteToChip();
    // 個人の株ページ (12-19, admin-only new look): plants.js writes a one-line 由来 under the name from these label fields
    window._aoSpecD = d;
    try { if (d.type === 'species' && !undescribed && d.id) { fillMeaning(el, d); fillTypeSpecimen(el, d); fillTraits(el, d.id); } } catch (e) { /* the label stands without them */ }
    try { document.dispatchEvent(new CustomEvent('ao:specimen')); } catch (e) { /* ignore */ }
  }
  // a species' own page: the tables its first draw needs are asked for now, not after it (12-25)
  if (document.querySelector('.static-entry--plant')) setTimeout(function () { loadAuthority(function () {}); loadNames(function () {}); loadSpMaps(); }, 0);
  // the rows written into the page (above), and
  (function () {
    var el = document.getElementById('ao-traits');
    try { if (el) _traits[+el.getAttribute('data-id')] = { rows: JSON.parse(el.textContent), page: true }; } catch (e) { /* asked for as before */ }
  })();
  // the other species' too, once, when the page is at rest: opening one from a list draws it whole
  waitForData(function () {
    setTimeout(function () {
      var sbc = window._supabaseClient; if (!sbc) return;
      sbc.from('species_traits').select(TRAIT_COLS).limit(1000).then(function (r) {
        if (!r || r.error || !Array.isArray(r.data)) return;
        var by = {};
        r.data.forEach(function (x) { (by[x.cultivar_id] = by[x.cultivar_id] || []).push(x); });
        Object.keys(by).forEach(function (id) { if (!_traits[id]) _traits[id] = { rows: by[id] }; });
      }, function () { /* asked for one by one, as before */ });
    }, 2500);
  });
  /* ---------- name-confusion pages (BOARD 10-07b T99): /names/<slug>/ from data/names.json ---------- */
  var _names = null;
  function loadNames(cb) {
    if (_names) { cb(_names); return; }
    var av = ((document.querySelector('script[src*="archive.js"]') || {}).src || '').split('v=')[1] || '1';
    window.aoShare('names', function () { return fetch(root + 'data/names.json?v=' + av).then(function (r) { return r.ok ? r.json() : { pages: [] }; }); })
      .then(function (j) { _names = j || { pages: [] }; cb(_names); }, function () { _names = { pages: [] }; cb(_names); });
  }
  function nameItemHtml(it, store) {
    var e = it.entry && store[it.entry] ? describe(it.entry, store[it.entry], store[it.entry]._type) : null;
    var title = e ? link(e, sciNameHtml(e.shownName)) : sciNameHtml(it.name || it.entry || '');
    var src = (it.sources || []).map(function (s) { return '<a href="' + esc(s.url) + '" target="_blank" rel="noopener">' + esc(s.label) + '</a>'; }).join(' · ');
    return '<li class="names__item"><p class="names__name">' + title + '<span class="names__kind">' + esc(it.kind || (e ? kindWord(e) : '')) + '</span></p>'
      + '<p class="names__text">' + window.italicizeSciNames(esc(it.text || '')) + '</p>' + (src ? '<p class="names__src">' + esc(T('source_label')) + ' ' + src + '</p>' : '') + '</li>';
  }
  // a names title: scientific names and a bare epithet (crystallinum) in italics, cultivar names in quotes stay roman
  function namesTitleHtml(t) {
    return window.italicizeSciNames(esc(t)).replace(/(^|[\s・（(])([a-z][a-z-]{3,})(?=[\s・）)]|$)/g, '$1<i>$2</i>');
  }
  window.renderNamesPage = function (slug) {
    var body = document.getElementById('names-body'), title = document.getElementById('names-title'), crumb = document.getElementById('names-crumb');
    if (!body) return;
    loadNames(function (j) {
      waitForData(function () {
        var store = window.cultivarData || (typeof cultivarData !== 'undefined' ? cultivarData : {});
        var pages = j.pages || [];
        var pg = slug ? pages.filter(function (x) { return x.slug === slug; })[0] : null;
        if (!pg) {
          if (title) title.textContent = '名前の違い';
          if (crumb) crumb.textContent = '名前の違い';
          body.innerHTML = '<p class="people__intro">名前が似ていても別の植物、という例をまとめています。</p><ul class="names__index">'
            + pages.map(function (x) { return '<li><a href="' + esc(base + 'names/' + x.slug + '/') + '" data-nav="names" data-name-slug="' + esc(x.slug) + '">' + namesTitleHtml(x.title) + '</a></li>'; }).join('') + '</ul>';
          if (typeof updateMeta === 'function') setTimeout(function () { updateMeta({ title: '名前の違い — 似た名前の別の植物 | Aroid Origins', description: pages.map(function (x) { return x.title; }).join('、'), path: 'names/' }); }, 0);
          return;
        }
        if (title) title.innerHTML = namesTitleHtml(pg.title);
        if (crumb) crumb.innerHTML = namesTitleHtml(pg.title);
        body.innerHTML = '<p class="names__lead">' + window.italicizeSciNames(esc(pg.lead)) + '</p><ol class="names__list">' + pg.items.map(function (it) { return nameItemHtml(it, store); }).join('') + '</ol>'
          + '<p class="names__summary">' + window.italicizeSciNames(esc(pg.summary)) + '</p><p class="related__exit"><a href="' + esc(base + 'names/') + '" data-nav="names">名前の違いの一覧 →</a></p>';
        if (typeof updateMeta === 'function') setTimeout(function () { updateMeta({ title: pg.title + ' | Aroid Origins', description: (pg.lead + ' ' + pg.summary).slice(0, 120), path: 'names/' + pg.slug + '/' }); }, 0);
      });
    });
  };
  // on an entry a names page covers: one line pointing to it
  // the meaning of the species epithet (board 16 C2): only what a botanical publication or IPNI states in so many
  // words, with that source; no translation worked out from a dictionary. Checked 2026-11-16.
  var EPITHETS = {
    carlablackiae: { jp: 'パナマ・チリキ州の園芸家 Carla Black さんにちなむ。', en: 'Named after Carla Black, a horticulturist in Chiriquí, Panama.', src: 'Ortiz et al. 2020, Phytotaxa 467(1): 10', url: 'https://www.ipni.org/n/77212524-1' },
    debile: { jp: '栽培すると近縁の A. luxurians より弱く育つことから（debilis は「弱い」）。', en: 'From its weaker growth in cultivation than its relative A. luxurians (debilis, "weak").', src: 'Croat & Cirino 2005, Aroideana 28', url: 'https://www.aroid.org/gallery/croat/0280007.pdf' },
    dressleri: { jp: 'この種を再発見して栽培に導いた Robert Dressler 博士（スミソニアン熱帯研究所）にちなむ。', en: 'Named after Dr. Robert Dressler (Smithsonian Tropical Research Institute), who rediscovered it and brought it into cultivation.', src: 'Croat 1978, Aroideana 1: 54', url: 'https://www.aroid.org/gallery/croat/0010202.pdf' },
    faustomirandae: { jp: 'メキシコで活動したスペイン出身の植物学者 Faustino Miranda（1905–1964）にちなむ。この種を最初に採集し、栽培に導いた人。', en: 'Named after Faustino Miranda (1905–1964), the Spanish botanist who worked in Mexico, first collected this species and brought it into cultivation.', src: 'Pérez-Farrera & Croat 2001, Novon 11: 88', url: 'https://archive.org/download/biostor-64456/biostor-64456.pdf' },
    forgetii: { jp: 'Sander 商会の採集人 Forget にちなむ。', en: 'Named after Forget, a collector for Sander.', src: 'IPNI', url: 'https://www.ipni.org/n/15285-2' },
    kunayalense: { jp: 'パナマのクナ・ヤラ（旧サン・ブラス）地方に結びつく種であることから。', en: 'From its association with Kuna Yala (formerly San Blas), Panama.', src: 'Croat & Vannini 2010, Aroideana 33: 162', url: 'https://www.aroid.org/gallery/croat/0330004.pdf' },
    luxurians: { jp: '科の中でも特に美しい観賞植物であることから（luxurians は「豪華な」）。', en: 'From its being one of the most beautiful ornamentals in the family (luxurians, "luxuriant").', src: 'Croat & Cirino 2005, Aroideana 28', url: 'https://www.aroid.org/gallery/croat/0280007.pdf' },
    veitchii: { jp: 'この植物を導入した Veitch 商会にちなむ。採集人 Wallis の依頼で名づけられた。', en: 'Named after Messrs. Veitch, who introduced it, at the request of the collector Wallis.', src: 'Gard. Chron. n.s. 6 (1876)', url: 'https://archive.org/details/gardenerschronic61876lond' },
    warocqueanum: { jp: 'ベルギーの著名な愛好家 M. Warocqué に献名。', en: 'Dedicated to M. Warocqué, an eminent Belgian amateur.', src: 'T. Moore, Florist & Pomologist 1878: 101', url: 'https://archive.org/details/floristandpomol03hogggoog' },
    besseae: { jp: 'セルビー植物園の長年の後援者で、タイプ標本の元株を採集した Libby Besse さんにちなむ。', en: 'Named after Libby Besse, a long-time supporter of Selby Botanical Gardens, who collected the plant the type came from.', src: 'Croat & Acebey 2005, Novon 15: 84', url: 'https://www.missouribotanicalgarden.org/Portals/0/staff/PDFs/croat/NewSpeciesBolivia_Croat-Acebey_Novon-15-01-80.pdf' }
  };
  function renderRecordHeadNotes(d, all) {
    var el = document.getElementById('record-head-notes');
    if (!el) return;
    var en = typeof currentLang !== 'undefined' && currentLang === 'en';
    var html = '';
    var store = window.cultivarData || (typeof cultivarData !== 'undefined' ? cultivarData : {});
    var byId = function (id) { var k = Object.keys(store).filter(function (n) { return store[n] && String(store[n]._id) === String(id); })[0]; return k || null; };
    var link = function (key) { var e = store[key] || {}; var dd; try { dd = describe(key, e, e._type); } catch (er) { return esc(key); } return '<a href="' + esc(dd.href) + '" data-nav="cultivar" data-key="' + esc(key) + '">' + sciNameHtml(dd.shownName || key) + '</a>'; };
    if (d.isSynonym && d.synonymOf) {
      var acc = byId(d.synonymOf);
      if (acc) html += '<p class="record-head-note record-head-note--synonym">' + esc(T('synonym_of_note')) + ' ' + link(acc) + '</p>';
    }
    if (d.type === 'species' && !d.isIndividual && d.id != null) {
      var syn = Object.keys(store).filter(function (n) { var t = (store[n] && store[n]._tags) || []; return t.indexOf('synonym_of:' + d.id) !== -1; });
      if (syn.length) html += '<p class="record-head-note record-head-note--synonym">' + esc(T('synonyms_note')) + ' ' + syn.map(link).join('・') + '</p>';
    }
    var ep = d.type === 'species' && !d.isIndividual && !d.qualifier && EPITHETS[String(d.epithet || '').toLowerCase()];
    if (ep) html += '<p class="record-head-note record-head-note--epithet"><span class="record-head-note__label">' + esc(T('epithet_meaning')) + '</span> ' + esc(en ? ep.en : ep.jp) + ' <span class="record-head-note__src">（' + esc(T('source_word')) + ': <a href="' + esc(ep.url) + '" target="_blank" rel="noopener">' + esc(ep.src) + '</a>）</span></p>';
    el.innerHTML = html;
  }
  function renderNameNote(d) {
    var el = document.getElementById('names-note');
    if (!el) return;
    el.innerHTML = '';
    loadNames(function (j) {
      var hit = (j.pages || []).filter(function (pg) { return pg.items.some(function (it) { return it.entry === d.fullName; }); })[0];
      if (!hit) return;
      // the other names only (this entry is not listed against itself), then the page that tells them apart (board 11)
      var bare = function (n) { return String(n || '').replace(/^Anthurium\s+/, '').trim(); };
      var self = bare(d.shownName || d.displayName || d.fullName);
      var others = (hit.items || []).map(function (it) { return it.entry || it.name; }).filter(function (n) { return n && n !== d.fullName && bare(n) !== self; })
        .map(function (n) { return sciNameHtml(String(n).replace(/^Anthurium\s+(?=')/, '')); }).join('・');
      if (!others) return;
      el.innerHTML = '<p class="names-note">' + esc(T('names_note')) + ' ' + others + (aoNew() ? ' ' : ' — ') + '<a href="' + esc(base + 'names/' + hit.slug + '/') + '" data-nav="names" data-name-slug="' + esc(hit.slug) + '">' + esc(T('names_note_link')) + ' →</a></p>';
    });
  }

  /* ---------- specimen labels to print (BOARD 10-07b T89) ---------- */
  var _labelEntry = null;
  function loadQr(cb) {
    if (window.qrcode) { cb(); return; }
    var sc = document.createElement('script');
    sc.src = root + 'js/vendor/qrcode.js';
    sc.onload = function () { cb(); };
    sc.onerror = function () { showToast(T('label_qr_error'), true); };
    document.head.appendChild(sc);
  }
  function labelHtml(d) {
    var url = window.getShareUrl ? window.getShareUrl(d.fullName) : 'https://aroidorigins.com/';
    var q = window.qrcode(0, 'M'); q.addData(url); q.make();
    var qr = q.createSvgTag({ cellSize: 2, margin: 0, scalable: true });
    var species = d.type === 'species' && !d.isIndividual;
    var who = species ? d.author : (d.breeder || d.namer || d.creator);
    var year = species ? d.pubYear : (d.namingYear || d.year);
    var place = species ? countryLabel(d.country || d.locality) : (d.parentA || d.parentB ? (d.parentA || '?') + ' × ' + (d.parentB || '?') : '');
    var ver = d.verifiedAt ? '✓ ' + T('verified_label') + ' ' + fmtDate(d.verifiedAt) : '';
    return '<div class="lb"><div class="lb__t"><p class="lb__k">' + esc(kindWord(d)) + '</p><p class="lb__n">' + sciNameHtml(d.shownName) + '</p>'
      + (who ? '<p class="lb__l">' + esc(who) + (year ? ' · ' + year : '') + '</p>' : (year ? '<p class="lb__l">' + year + '</p>' : ''))
      + (place ? '<p class="lb__l">' + sciNameHtml(place) + '</p>' : '')
      + (ver ? '<p class="lb__v">' + esc(ver) + '</p>' : '') + '<p class="lb__s">Aroid Origins</p></div><div class="lb__q">' + qr + '</div></div>';
  }
  function printLabels(d) {
    var w = window.open('', '_blank');
    if (!w) { showToast(T('label_popup'), true); return; }
    var one = labelHtml(d);
    var page = '<!doctype html><html lang="ja"><head><meta charset="utf-8"><title>' + esc(d.shownName) + ' — label</title>'
      + '<style>@page{size:A4;margin:10mm}body{margin:0;font-family:"BIZ UDPGothic","Noto Sans JP",sans-serif;color:#1E2622}'
      + '.bar{padding:12px;font-size:14px;display:flex;gap:12px;align-items:center}.bar select,.bar button{font-size:16px;min-height:44px;padding:0 12px}'
      + '.sheet{display:grid;grid-template-columns:91mm 91mm;grid-auto-rows:55mm;gap:4mm;justify-content:center}'
      + '.lb{box-sizing:border-box;border:0.3mm solid #1E2622;padding:4mm;display:flex;gap:3mm;overflow:hidden}.lb__t{flex:1;min-width:0}'
      + '.lb__k{margin:0;font-size:8pt;color:#5B655F}.lb__n{margin:1mm 0 2mm;font-family:-apple-system,BlinkMacSystemFont,system-ui,"Segoe UI",Roboto,"Helvetica Neue",Arial,"Hiragino Sans","Noto Sans JP",sans-serif;font-weight:600;font-size:13pt;line-height:1.15}'
      + '.lb__l{margin:0 0 1mm;font-size:8.5pt}.lb__v{margin:1mm 0 0;font-size:7.5pt;color:#2F5D4A}.lb__s{margin:2mm 0 0;font-size:7pt;letter-spacing:.12em;color:#5B655F}'
      + '.lb__q{width:20mm;flex:0 0 20mm;align-self:flex-end}.lb__q svg{width:20mm;height:20mm;display:block}'
      + '@media print{.bar{display:none}}</style></head><body>'
      + '<div class="bar"><label>' + esc(T('label_count')) + ' <select id="n"><option>1</option><option>2</option><option>4</option><option selected>8</option></select></label>'
      + '<button onclick="window.print()">' + esc(T('label_do_print')) + '</button></div><div class="sheet" id="s"></div>'
      + '<script>var one=' + JSON.stringify(one).replace(/</g, '\\u003c') + ';function draw(){var n=+document.getElementById("n").value,h="";for(var i=0;i<n;i++)h+=one;document.getElementById("s").innerHTML=h;}document.getElementById("n").onchange=draw;draw();<\/script>'
      + '</body></html>';
    w.document.write(page); w.document.close();
    if (typeof gtag === 'function') gtag('event', 'label_print', { cultivar: d.displayName, member: !!window._isSubscribed });
  }
  document.addEventListener('click', function (e) {
    var b = e.target.closest && e.target.closest('#detail-print-label');
    if (!b) return;
    e.preventDefault();
    if (!_labelEntry) return;
    if (!window._currentUser) {
      // 12-21: the login sheet first, as every other button (it went straight to Google)
      if (window.requireLogin) { window.requireLogin({ a: 'label_print', path: location.pathname }); return; }
      showToast(T('label_login'), false); if (window.startGoogleLogin) window.startGoogleLogin(location.pathname, 'label_print'); return;
    }
    var d = _labelEntry;
    loadQr(function () { printLabels(d); });
  });

  // 「名前・番号・URL をコピー」: a few lines for a hand-over or a listing (board 16 C7)
  window.individualCopyText = function (d) {
    var url = window.getShareUrl ? window.getShareUrl(d.fullName) : 'https://aroidorigins.com' + d.href;
    var sp = (d.selectedFrom && typeof cultivarData !== 'undefined') ? Object.keys(cultivarData).filter(function (k) { return cultivarData[k] && cultivarData[k]._id === d.selectedFrom; })[0] : '';
    var code = d.indCode || (String(d.shownName || '').match(/'[^']*'(?:[A-Za-z]+')?/) || [''])[0];
    return [d.shownName, sp ? '種: ' + sp : '', code ? '番号・名前: ' + code : '', d.namer ? 'つけた人: ' + d.namer : '', url].filter(Boolean).join('\n');
  };
  document.addEventListener('click', function (e) {
    var b = e.target.closest && e.target.closest('#detail-copy-individual');
    if (!b || !_labelEntry) return;
    e.preventDefault();
    var text = window.individualCopyText(_labelEntry);
    window.aoCopyText(text, function () { showToast('コピーしました'); });
    if (typeof gtag === 'function') gtag('event', 'individual_copy', {});
  });

  /* share text: {name} — {describer or breeder} {year}、{type locality or parentage}｜Aroid Origins {URL} */
  window.shareTextFor = function (d) {
    var who = d.type === 'species' ? d.author : (d.breeder || d.namer || d.creator);
    var where = d.type === 'species' ? (d.locality || d.habitat) : ((d.parentA || d.parentB) ? (clean(d.parentA) || T('lineage_unknown')) + ' × ' + (clean(d.parentB) || T('lineage_unknown')) : '');
    var head = [who, d.year].filter(Boolean).join(' ');
    var mid = [head, where].filter(Boolean).join('、');
    // canonical page URL: the static stubs carry the OGP tags, so no proxy is needed in the text
    var url = window.getShareUrl ? window.getShareUrl(d.fullName) : 'https://aroidorigins.com/' + d.genus.toLowerCase() + '/' + encodeURIComponent(d.epithet).replace(/'/g, '%27') + '/';
    return d.shownName + (mid ? ' — ' + mid : '') + '｜Aroid Origins ' + url;
  };
  /* one-time band after a registration: 収録しました · この台紙を共有 */
  function renderShareBand(d, entry) {
    var el = document.getElementById('share-band');
    if (!el) return;
    var flag = null;
    try { flag = sessionStorage.getItem('just_recorded'); } catch (e) {}
    if (!flag || flag !== d.fullName) { el.classList.add('d-none'); el.innerHTML = ''; return; }
    try { sessionStorage.removeItem('just_recorded'); } catch (e) {}
    drawShareBand(el, d, 'record');
  }
  // 12-05: count taps on the Instagram links (plant page end, the bands after posting)
  document.addEventListener('click', function (ev) {
    var a = ev.target && ev.target.closest && ev.target.closest('[data-ig-follow]');
    if (a && typeof gtag === 'function') gtag('event', 'ig_follow_click', { source: a.getAttribute('data-ig-follow') });
  });
  // after a photo is sent: the same band, shorter (board 15 B15)
  document.addEventListener('ao:photo-sent', function (e) {
    var el = document.getElementById('share-band'), d = _labelEntry || (window._labelLast && window._labelLast.d);
    var pg = document.getElementById('page-cultivar');
    if (!el || !d || !pg || !pg.classList.contains('active') || (e.detail && String(e.detail).replace(' [Seedling]', '') !== d.displayName)) return;
    drawShareBand(el, d, 'photo');
  });
  function drawShareBand(el, d, kind) {
    var text = window.shareTextFor(d);
    // 12-05: the Instagram account under both bands (after a record, after a photo)
    var IG_FOLLOW_BAND = '<p class="ig-follow ig-follow--band"><a class="ig-follow__link" href="https://www.instagram.com/aroidorigins/" target="_blank" rel="noopener" data-ig-follow="band-' + kind + '"><svg viewBox=\"0 0 24 24\" width=\"18\" height=\"18\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"2\" stroke-linecap=\"round\" stroke-linejoin=\"round\" aria-hidden=\"true\"><rect x=\"2\" y=\"2\" width=\"20\" height=\"20\" rx=\"5\"/><circle cx=\"12\" cy=\"12\" r=\"5\"/><circle cx=\"17.5\" cy=\"6.5\" r=\"1.5\" fill=\"currentColor\" stroke=\"none\"/></svg><span>Instagramでフォロー</span></a><span class="ig-follow__note">植物の由来を1株ずつ紹介しています</span></p>';
    if (kind === 'photo') {
      var nPh = document.querySelectorAll('#page-cultivar #gallery-carousel .gallery__item[data-user-upload]').length;
      var me = window._currentUser;
      var nextLine = nPh <= 1
        ? '<p class="share-band__next">この名前の 1 枚目になりました。' + (me ? ' <a href="' + esc(base + 'profile/' + me.id) + '" data-nav="profile" data-userid="' + esc(me.id) + '">あなたのページ</a>に並びます。' : '') + '</p>'
        : '<p class="share-band__next">この名前の写真は ' + nPh + ' 枚目です。</p>';
      el.innerHTML = '<p class="share-band__title">' + esc(T('share_band_photo_title')) + '</p>' + nextLine
        + '<p class="share-band__actions">'
        + '<button type="button" class="share-band__btn share-band__btn--main" id="share-band-share">共有</button>'
        + '<a class="share-band__btn" href="' + esc(base + 'mypost') + '" data-nav="mypost">自分の株を見る</a>'
        + '<button type="button" class="share-band__close" id="share-band-close" aria-label="閉じる">×</button></p>'
        + IG_FOLLOW_BAND;
      el.classList.remove('d-none');
      var trackP = function (ch) { if (typeof gtag === 'function') gtag('event', 'share_click', { cultivar: d.displayName, channel: ch, source: 'photo' }); };
      document.getElementById('share-band-share').addEventListener('click', function () {
        window.aoShareOrCopy({ text: text }, text, function () { trackP('os'); }, function () { showToast(T('share_band_copied')); trackP('copy'); });
      });
      document.getElementById('share-band-close').addEventListener('click', function () { el.classList.add('d-none'); });
      return;
    }
    // four actions after recording (board 9 D6): share · add a photo · add a record · see my records
    var noPhoto = !document.querySelector('#page-cultivar .gallery__item[data-user-upload], #page-cultivar .plate img');
    el.innerHTML = '<p class="share-band__title">' + esc(T('share_band_title')) + '</p>'
      + '<p class="share-band__text">' + esc(text) + '</p>'
      + '<p class="share-band__actions">'
      + '<button type="button" class="share-band__btn' + (noPhoto ? '' : ' share-band__btn--main') + '" id="share-band-share">共有</button>'
      + '<button type="button" class="share-band__btn' + (noPhoto ? ' share-band__btn--main' : '') + '" id="share-band-photo">写真を追加</button>'
      + (d.type === 'seedling' ? '' : '<button type="button" class="share-band__btn" id="share-band-record">記録を追加</button>')
      + '<a class="share-band__btn" href="' + esc(base + 'mypost') + '" data-nav="mypost">自分の株を見る</a>'
      + '<button type="button" class="share-band__close" id="share-band-close" aria-label="閉じる">×</button></p>'
      + '<p class="share-band__note">共有したときのカード画像は、30 分ほどで用意されます。</p>'
      + IG_FOLLOW_BAND;
    // after the third seedling or later: the allowance left and the members' notice, one line (board 9 D9)
    if (d.type === 'seedling' && window._currentUser && typeof cultivarData !== 'undefined') {
      var mine = Object.keys(cultivarData).filter(function (k) { var e = cultivarData[k]; return e && e._type === 'seedling' && e._userId === window._currentUser.id && / \[Seedling\]$/.test(k); }).length;
      if (mine >= 3 && !window._MEMBER_PAUSED) { el.innerHTML += '<p class="share-band__note">実生の無料枠 あと <span class="num">' + Math.max(0, 20 - mine) + '</span> 件 <span id="band-notify"></span></p>'; if (window.drawNotifyLink) window.drawNotifyLink(document.getElementById('band-notify'), 'seedling_done'); }
    }
    el.classList.remove('d-none');
    var track = function (ch) { if (typeof gtag === 'function') gtag('event', 'share_click', { cultivar: d.displayName, channel: ch, source: 'submit' }); };
    var url = window.getShareUrl ? window.getShareUrl() : location.href;
    document.getElementById('share-band-share').addEventListener('click', function () {
      window.aoShareOrCopy({ text: text, url: url }, text + ' ' + url, function () { track('os'); }, function () { showToast(T('share_band_copied')); track('copy'); });
    });
    document.getElementById('share-band-photo').addEventListener('click', function () { var pb = document.getElementById('detail-add-photo-btn'); if (pb) pb.click(); });
    var rb = document.getElementById('share-band-record');
    if (rb) rb.addEventListener('click', function () { var r = document.getElementById('detail-add-record-btn'); if (r) r.click(); });
    document.getElementById('share-band-close').addEventListener('click', function () { el.classList.add('d-none'); });
  }
  /* 取扱店 — PR: paid listings, per genus (never tied to one plant), at most three, rotated daily */
  var _shopsByGenus = {};
  function renderShops(d) {
    var el = document.getElementById('shops-section');
    if (!el) return;
    var draw = function (list) {
      if (!list || !list.length) { el.classList.add('d-none'); el.innerHTML = ''; return; }
      var day = Math.floor(Date.now() / 864e5), n = list.length, shown = [];
      for (var i = 0; i < Math.min(3, n); i++) shown.push(list[(day + i) % n]);
      el.innerHTML = '<h2 class="section-title"><span>' + esc(T('shops_title')) + '</span></h2><p class="shops__note mono">' + esc(T('shops_note')) + '</p><ul class="shops__list">'
        + shown.map(function (s) { return '<li><a href="' + esc(s.url) + '" target="_blank" rel="sponsored noopener" data-shop-id="' + s.id + '"><span class="shops__name">' + esc(s.name) + '</span>' + (s.blurb ? '<span class="shops__blurb">' + esc(s.blurb) + '</span>' : '') + '</a></li>'; }).join('') + '</ul>';
      el.classList.remove('d-none');
    };
    if (_shopsByGenus[d.genus]) { draw(_shopsByGenus[d.genus]); return; }
    var sb = window._supabaseClient;
    if (!sb) return;
    window.aoShare('shops:' + d.genus, function () { return sb.rpc('list_public_shops', { p_genus: d.genus }).then(function (r) { return r; }); }).then(function (r) { _shopsByGenus[d.genus] = (r && r.data) || []; draw(_shopsByGenus[d.genus]); }, function () {});
  }
  document.addEventListener('click', function (e) {
    var a = e.target.closest && e.target.closest('[data-shop-id]');
    if (a && typeof gtag === 'function') gtag('event', 'shop_click', { shop: a.getAttribute('data-shop-id'), page: 'cultivar' });
  });

  /* colophon line at the foot of the sheet: 登録 · 更新 · 投稿 */
  function renderColophonLine(d, entry) {
    var el = document.getElementById('detail-colophon');
    if (!el) return;
    var parts = [];
    if (d.createdAt) parts.push(esc(T('colophon_recorded')) + ' ' + esc(fmtDate(d.createdAt)));
    if (entry._updatedAt && fmtDate(entry._updatedAt) !== fmtDate(d.createdAt || '')) parts.push(esc(T('colophon_updated')) + ' ' + esc(fmtDate(entry._updatedAt)));
    // an entry the team posted for its provider (12-05): the provider stands where the poster's name stands
    var official = isOfficialPost(entry);
    if (official && entry._officialPoster && typeof officialCreditHtml === 'function') parts.push(officialCreditHtml(T('colophon_poster'), entry._officialPoster.name || '', entry._officialPoster.instagram || '', 'record'));
    else if (!official && entry._posterName && entry._userId) parts.push(esc(T('colophon_poster')) + ' <a href="' + esc(base + 'profile/' + entry._userId) + '" data-nav="profile" data-userid="' + esc(entry._userId) + '">' + esc(entry._posterName) + '</a>');
    el.innerHTML = parts.join('<span class="detail-colophon__sep">·</span>');
    el._aoEntry = entry;
    if (official && !entry._officialPoster && entry._id && !entry._officialAsked && window._supabaseClient) {
      entry._officialAsked = true;
      window._supabaseClient.rpc('get_official_poster', { p_cultivar_id: entry._id }).then(function (r) {
        // no permission row (or the SQL not run yet): 運営 alone, never the admin's own name
        entry._officialPoster = (r && !r.error && r.data) || { official: true };
        if (el._aoEntry === entry) renderColophonLine(d, entry);
      }, function () { entry._officialPoster = { official: true }; if (el._aoEntry === entry) renderColophonLine(d, entry); });
    }
  }
  function isOfficialPost(entry) {
    if ((entry._tags || []).indexOf('official_post') !== -1) return true;
    return (entry.origins || []).some(function (o) { return o && o.author && o.author.official && o.author.role === 'provider'; });
  }
  window.aoIsOfficialPost = isOfficialPost;
  /* record gate on the detail page: a sheet naming what is missing, and noindex until it is recorded */
  function renderGateNote(d) {
    var el = document.getElementById('record-gate');
    if (!el) return;
    var st = d.type === 'seedling' ? 'ok' : d.state;
    if (st === 'ok') { el.innerHTML = ''; el.classList.add('d-none'); }
    else {
      var missing = (d.missing || []).map(function (k) { return T('gate_missing_' + k); }).join(' · ');
      el.innerHTML = '<div class="sheet sheet--gate"><p class="sheet__title">' + esc(T(st === 'unrecorded' ? 'gate_title_unrecorded' : st === 'researching' ? 'gate_title_researching' : 'gate_title_none')) + '</p>'
        + (missing ? '<p class="sheet__note mono">' + esc(T('gate_missing_label')) + ' ' + esc(missing) + '</p>' : '<p class="sheet__note mono">' + esc(T('gate_note')) + '</p>')
        + '<a href="#add-origin-section" class="sheet__cta" id="gate-cta">' + esc(T('gate_cta')) + '</a></div>';
      el.classList.remove('d-none');
      var cta = document.getElementById('gate-cta');
      if (cta) cta.addEventListener('click', function (e) { e.preventDefault(); var b = document.getElementById('detail-add-record-btn'); if (b) b.click(); });
    }
    // Unrecorded pages stay out of the index until they carry a real record
    var robots = document.querySelector('meta[name="robots"]');
    if (robots) robots.setAttribute('content', (st === 'ok' && d.type !== 'seedling') ? 'index, follow, max-image-preview:large' : 'noindex, follow');
  }
  /* individuals of a species: numbered or named single plants ('HR1', 'Dark Star').
     Tied to the species by its id only: a number is someone's number, never matched by name (owner, 11-03) */
  function individualsOf(d, all) {
    if (!d.id) return [];
    return all.filter(function (x) { return x.isIndividual && x.fullName !== d.fullName && x.selectedFrom === d.id; });
  }
  // who numbered or named it; the same 'RA1' from two people is two plants
  function individualKeeper(x) { return x.namer || x.breeder || x.introducedBy || ''; }
  function individualCode(x, d) {
    if (x.indCode) return x.indCode;
    var c = x.epithet.indexOf(d.epithet) === 0 ? x.epithet.slice(d.epithet.length).trim() : x.epithet;
    return c.replace(/\s+\([^)]*\)$/, '').replace(/^['‘’"“”]+|['‘’"“”]+$/g, '');
  }
  function individualLine(x, d) {
    var t = thumbUrl(x.displayName, 160);
    var img = t ? '<img src="' + esc(t) + '" alt="" width="48" height="48" loading="lazy" decoding="async">' : '';
    var place = x.originRegion ? (countryLabel(countryOf(x.originRegion) || '') || x.originRegion) : '';
    var sub = segsHtml([x.namingYear ? '<span class="num">' + x.namingYear + '</span>' : '', x.acquisition && x.acquisition !== 'unsure' ? esc(T('acq_' + x.acquisition)) : '', esc(place)]
      .filter(Boolean));
    return '<li class="entry"><a class="entry__link" href="' + esc(x.href) + '" data-nav="cultivar" data-key="' + esc(x.fullName) + '">'
      + '<span class="entry__thumb' + (img ? '' : ' entry__thumb--empty') + '" aria-hidden="true">' + img + '</span>'
      + '<span class="entry__main"><span class="entry__name individuals__code">&#39;' + esc(individualCode(x, d)) + '&#39;</span>'
      + (sub ? '<span class="entry__sub">' + sub + '</span>' : '') + '</span></a></li>';
  }
  function renderIndividuals(d, all) {
    var section = document.getElementById('individuals-section');
    var el = document.getElementById('individuals-container');
    var count = document.getElementById('individuals-count');
    if (!section || !el) return;
    var addLink = document.getElementById('detail-add-individual');
    var isSpeciesPage = d.type === 'species' && !d.isIndividual;
    if (addLink) {
      addLink.classList.toggle('d-none', !isSpeciesPage || aoNotTeam());
      if (isSpeciesPage) { addLink.setAttribute('data-species-id', d.id || ''); addLink.setAttribute('data-species-name', d.displayName); addLink.setAttribute('data-genus', d.genus); addLink.setAttribute('href', base + 'contribute'); }
    }
    var titleEl = section.querySelector('[data-i18n="individuals_title"]');
    if (titleEl) titleEl.textContent = T(d.isIndividual ? 'individuals_siblings_title' : 'individuals_title');
    if (d.isIndividual && d.selectedFrom) {
      var sp = all.filter(function (x) { return String(x.id) === String(d.selectedFrom); })[0];
      if (!sp) { section.classList.add('d-none'); return; }
      var sibs = individualsOf(sp, all).filter(function (x) { return x.fullName !== d.fullName; });
      if (count) count.textContent = sibs.length ? String(sibs.length) : '';
      el.innerHTML = (sibs.length ? '<ul class="entries">' + sibs.map(function (x) { return individualLine(x, sp); }).join('') + '</ul>' : '<p class="individuals__note">' + esc(T('individuals_siblings_none')) + '</p>')
        + '<p class="individuals__back"><a href="' + esc(sp.href) + '" data-nav="cultivar" data-key="' + esc(sp.fullName) + '">← ' + sciNameHtml(sp.shownName) + ' のページへ</a></p>';
      section.classList.remove('d-none');
      return;
    }
    if (!isSpeciesPage) { section.classList.add('d-none'); return; }
    var list = individualsOf(d, all);
    // every individual on the species page itself, grouped by the person who numbered it (owner, 11-03)
    var groups = {}, order = [];
    list.forEach(function (x) {
      var k = individualKeeper(x), key = k.toLowerCase();
      if (!groups[key]) { groups[key] = { who: k, items: [] }; order.push(key); }
      groups[key].items.push(x);
    });
    order.sort(function (a, b) { return groups[b].items.length - groups[a].items.length || (groups[a].who ? 0 : 1) - (groups[b].who ? 0 : 1) || groups[a].who.localeCompare(groups[b].who); });
    var html = '<p class="individuals__note">' + esc(T(list.length ? 'individuals_note' : 'individuals_empty')) + '</p>';
    order.forEach(function (key) {
      var g = groups[key];
      g.items.sort(function (a, b) { return individualCode(a, d).localeCompare(individualCode(b, d), undefined, { numeric: true, sensitivity: 'base' }); });
      html += '<div class="individuals__group"><h3 class="individuals__who">' + (g.who ? linkPeople(g.who) : esc(T('individuals_who_unknown')))
        + '<span class="num">' + g.items.length + '</span></h3><ul class="entries">'
        + g.items.map(function (x) { return individualLine(x, d); }).join('') + '</ul></div>';
    });
    if (!aoNotTeam()) html += '<a href="' + esc(base + 'contribute') + '" class="individuals__add" data-nav="contribute" data-contribute-type="individual" data-species-id="' + esc(d.id || '') + '" data-species-name="' + esc(d.displayName) + '" data-genus="' + esc(d.genus) + '">' + esc(T('individuals_add')) + '</a>';
    if (count) count.textContent = list.length ? String(list.length) : '';
    el.innerHTML = html;
    section.classList.remove('d-none');
  }
  function relatedGroupHtml(titleKey, list, headHtml) {
    if (!list.length) return '';
    var cards = aoNew();
    var html = '<div class="related__group"><h3>' + (headHtml || esc(T(titleKey))) + '</h3><ul' + (cards ? ' class="ao-namecards"' : '') + '>';
    list.slice(0, 6).forEach(function (d) {
      var meta = d.type === 'species' && !d.isIndividual ? (d.pubYear || '') : joinParts([kindWord(d), d.namingYear || d.year]);
      if (cards) {
        // the band's photo size (240: there is no 300 copy) and the band's 「A.」 for the genus (SPEC §2.3 E-a)
        var src = thumbUrl(d.displayName, 240);
        var short = window.AoBand && window.AoBand.shortGenus ? window.AoBand.shortGenus(d.shownName) : d.shownName;
        html += '<li>' + link(d, '<span class="ao-namecard__img">' + (src ? '<img src="' + esc(src) + '" alt="" loading="lazy" decoding="async" width="120" height="160">' : '') + '</span>'
          + '<span class="ao-namecard__name">' + sciNameHtml(short) + '</span><span class="ao-namecard__sub">' + esc(meta) + '</span>', 'ao-namecard') + '</li>';
        return;
      }
      html += '<li>' + link(d, '<span>' + sciNameHtml(d.shownName) + '</span>') + (meta ? '<span class="num">' + esc(meta) + '</span>' : '') + '</li>';
    });
    return html + '</ul></div>';
  }
  // a person's note in the page's language: the English one on an English page, none when it has not been written
  // (people-authority.json note_en, 12-22)
  function personNote(au) {
    if (!au) return '';
    return window.currentLang === 'en' ? (au.note_en || '') : (au.note || '');
  }
  // 「名札の図鑑」: the people who described it; the names of the same decade
  function renderLabelExtras(d, all) {
    var host = document.getElementById('label-extras');
    var spec = document.getElementById('specimen-label');
    // after the label and its buttons, before 由来の記録 (the photo now sits above the label, 12-04)
    if (!host) { host = document.createElement('div'); host.id = 'label-extras'; var anchor = document.getElementById('share-band') || document.getElementById('detail-actions') || spec; if (anchor) anchor.insertAdjacentElement('afterend', host); else return; }
    var html = '';
    if (d.type === 'species' && !d.isIndividual && d.author) {
      var people = splitPeople(d.author);
      if (people.length) {
        html += '<h2 class="section-title">記載者</h2>';
        people.forEach(function (key) {
          var au = authorityOf(key) || {};
          var cnt = all.filter(function (x) { return x.state === 'ok' && peopleOf(x).indexOf(key) !== -1; }).length;
          // 12-22 (Yuta 「それも直して」): the years, the note and the count in English on the English page
          var en = window.currentLang === 'en', pn = personNote(au);
          var many = cnt > 1 ? (en ? 'Linked to ' + cnt + ' names on this site' : 'このサイトで ' + cnt + (cnt < 10 ? ' つの名前に関わる' : ' の名前に関わる')) : '';
          html += '<a class="person" href="' + esc(base + 'people/' + encodeURIComponent(personSlug(key)) + '/') + '" data-nav="people" data-person="' + esc(personSlug(key)) + '"><div><b>' + esc(au.name || key) + (au.years ? (en ? ' (' + esc(au.years) + ')' : '（' + esc(au.years) + '）') : '') + '</b><span data-ui-keep>' + esc(pn) + (pn && many ? (en ? '. ' : '。') : '') + esc(many) + '</span></div><span class="chev">›</span></a>';
        });
      }
    }
    host.innerHTML = html;
  }
  /* 標本が採れた場所 (12-22, Yuta さん): the map, the elevation and the climate of the places where checked herbarium
     specimens were collected: a 原種's page and the 産地 pages. The table (data/species-maps.json) and the pictures
     (images/maps/) are made by scripts/species-maps/ from GBIF, CHELSA (moved to official weather stations), Terrain Tiles and Natural Earth: no person and
     no AI fills them (docs/ai-fill-rules.md). Places are rounded to about 11 km; no coordinates are in the files. */
  var _spMaps = null, _spMapsWait = null;
  function loadSpMaps() {
    if (_spMaps) return Promise.resolve(_spMaps);
    if (_spMapsWait) return _spMapsWait;
    var av = ((document.querySelector('script[src*="archive.js"]') || {}).src || '').split('v=')[1] || '1';
    _spMapsWait = fetch(root + 'data/species-maps.json?v=' + av).then(function (r) { if (!r.ok) throw new Error(r.status); return r.json(); })
      .then(function (j) { _spMaps = j; return j; }, function () { _spMapsWait = null; return null; });
    return _spMapsWait;
  }
  function mapNum(n) { return Number(n).toLocaleString('en-US'); }
  function mapRange(a, unit) { return (a[0] === a[1] ? mapNum(a[0]) : mapNum(a[0]) + L('〜', '–') + mapNum(a[1])) + unit; }
  function mapRain(o) { return (o.r[0] === o.r[1] ? mapNum(o.r[0]) : mapNum(o.r[0]) + L('〜', '–') + mapNum(o.r[1])) + ' mm'; }
  function mapFigure(name, o, alt) {
    return '<img class="ao-spmap__img" src="' + esc(root + 'images/maps/' + name + '.webp?v=' + _spMaps.made) + '" width="' + o.size[0] + '" height="' + o.size[1] + '" loading="lazy" decoding="async" alt="' + esc(alt) + '">';
  }
  function mapFacts(o) {
    var f = [[L('標本', 'Specimens'), L(mapNum(o.n) + ' 回', mapNum(o.n) + (o.n === 1 ? ' collection' : ' collections')) + (o.y ? L('（', ' (') + (o.y[0] === o.y[1] ? o.y[0] : o.y[0] + L('〜', '–') + o.y[1]) + L(' 年）', ')') : '')]];
    if (o.e) f.push([L('標高', 'Elevation'), mapRange(o.e, ' m')]);
    if (o.t) f.push([L('年平均気温', 'Mean temperature'), mapRange(o.t, '℃')], [L('最も寒い月の最低', 'Coldest month, low'), o.lo + '℃'], [L('最も暑い月の最高', 'Warmest month, high'), o.hi + '℃']);
    if (o.r) f.push([L('年間の雨', 'Rain in a year'), mapRain(o)]);
    return '<dl class="ao-spmap__facts">' + f.map(function (x) { return '<div><dt>' + esc(x[0]) + '</dt><dd>' + esc(x[1]) + '</dd></div>'; }).join('') + '</dl>';
  }
  /* 12-23 (Yuta さん「1ヶ月単位である程度の平均値」): the 12 months, averaged over the places. Rain and temperature are two
     plots on one row of months, never two scales in one plot. A month is a button: its numbers go to the line below. */
  function monthName(i) { return L((i + 1) + '月', ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'][i]); }
  function monthSay(m, i) { return monthName(i) + L('：雨 ', ': rain ') + mapNum(m.r[i]) + ' mm' + L('・気温 ', ', mean ') + Math.round(m.t10[i] / 10) + '℃' + L('（最低 ', ' (low ') + m.lo[i] + L('・最高 ', ', high ') + m.hi[i] + L('）', ')'); }
  function mapMonths(m) {
    if (!m) return '';
    var top = Math.max.apply(null, m.r), step = [50, 100, 200, 250, 500].filter(function (s) { return top / s <= 4; })[0] || 1000, rMax = Math.ceil(top / step) * step || step;
    var tMin = Math.floor((Math.min.apply(null, m.lo) - 1) / 5) * 5, tMax = Math.ceil((Math.max.apply(null, m.hi) + 1) / 5) * 5;
    var ticks = function (a, b, s) { var h = ''; for (var x = a; x <= b; x += s) h += '<i style="bottom:' + ((x - a) / (b - a) * 100).toFixed(1) + '%"><span>' + mapNum(x) + '</span></i>'; return h; };
    var pct = function (x) { return ((x - tMin) / (tMax - tMin) * 100).toFixed(1); };
    var wet = m.r.indexOf(top), dry = m.r.indexOf(Math.min.apply(null, m.r));
    var col = function (r, i) {
      return '<button type="button" class="ao-months__m" data-month="' + i + '" data-say="' + esc(monthSay(m, i)) + '" aria-label="' + esc(monthSay(m, i)) + '"><span class="ao-months__rain"><i style="height:' + (r / rMax * 100).toFixed(1) + '%"></i></span><span class="ao-months__n">' + (i + 1) + '</span>'
        + '<span class="ao-months__temp"><i style="bottom:' + pct(m.lo[i]) + '%;height:' + (pct(m.hi[i]) - pct(m.lo[i])).toFixed(1) + '%"></i><b style="bottom:' + pct(m.t10[i] / 10) + '%"></b></span></button>';
    };
    return '<div class="ao-months"><h3>' + esc(L('月ごとの平均', 'Month by month')) + '</h3>'
      + '<p class="ao-months__sum">' + esc(L('雨が最も多いのは ' + monthName(wet) + '（' + mapNum(top) + ' mm）、最も少ないのは ' + monthName(dry) + '（' + mapNum(m.r[dry]) + ' mm）', 'Wettest: ' + monthName(wet) + ' (' + mapNum(top) + ' mm). Driest: ' + monthName(dry) + ' (' + mapNum(m.r[dry]) + ' mm).')) + '</p>'
      + (m.mx ? '<p class="ao-months__mx">' + esc(L('雨の多い月は場所によって違います。平均すると差が小さく見えます。', 'The wet months differ from place to place, so the average looks more even than any one place.')) + '</p>' : '')
      + '<p class="ao-months__cap">' + esc(L('雨（mm）', 'Rain (mm)')) + '</p><div class="ao-months__plot"><div class="ao-months__axis ao-months__axis--r" aria-hidden="true">' + ticks(0, rMax, step) + '</div><p class="ao-months__cap ao-months__cap--t">' + esc(L('気温（℃）帯は最低〜最高、横線は平均', 'Temperature (℃): bar low to high, line mean')) + '</p><div class="ao-months__axis ao-months__axis--t" aria-hidden="true">' + ticks(tMin, tMax, tMax - tMin > 20 ? 10 : 5) + '</div><div class="ao-months__cols">' + m.r.map(col).join('') + '</div></div>'
      + '<p class="ao-months__say" aria-live="polite">' + esc(L('月を押すと、その月の数字が出ます', 'Press a month for its numbers')) + '</p>'
      + '<details class="ao-months__table"><summary>' + esc(L('12 か月の数字を見る', 'All 12 months in numbers')) + '</summary><table><thead><tr><th scope="col">' + esc(L('月', 'Month')) + '</th><th scope="col">' + esc(L('雨 mm', 'Rain mm')) + '</th><th scope="col">' + esc(L('平均 ℃', 'Mean ℃')) + '</th><th scope="col">' + esc(L('最低 ℃', 'Low ℃')) + '</th><th scope="col">' + esc(L('最高 ℃', 'High ℃')) + '</th></tr></thead><tbody>'
      + m.r.map(function (r, i) { return '<tr><th scope="row">' + esc(monthName(i)) + '</th><td>' + mapNum(r) + '</td><td>' + Math.round(m.t10[i] / 10) + '</td><td>' + m.lo[i] + '</td><td>' + m.hi[i] + '</td></tr>'; }).join('') + '</tbody></table></details></div>';
  }
  document.addEventListener('click', function (e) {
    var b = e.target.closest && e.target.closest('.ao-months__m');
    if (!b) return;
    var box = b.closest('.ao-months'), was = box.querySelector('.ao-months__m[aria-pressed="true"]');
    if (was) was.removeAttribute('aria-pressed');
    b.setAttribute('aria-pressed', 'true');
    box.querySelector('.ao-months__say').textContent = b.getAttribute('data-say');
  });
  function mapNotes(o, sp) {
    var n = [L('位置を確かめられない標本、栽培株の標本、写真だけの観察は載せていません。印のない所にも生えていることがあります。', 'Specimens whose place could not be checked, specimens of grown plants and photo-only sightings are left out. It may also grow where there is no mark.')];
    if (o.wide) n.push(L('標高の幅が広すぎて確かめられないため、標高と気候は載せていません。', 'The elevations are too far apart to be relied on, so elevation and climate are not shown.'));
    if (sp && !o.t && !o.wide) n.push(L('標本に標高が書かれていないため、標高と気候は載せていません。', 'The specimens give no elevation, so elevation and climate are not shown.'));
    if (o.u) n.push(L('標高と気候は、標高まで確かめられた標本 ' + o.u + ' 回の値です。', 'Elevation and climate come from the ' + (o.u === 1 ? 'one collection' : o.u + ' collections') + ' whose elevation could be checked.'));
    if (o.t) n.push(L('気候は、地形に合わせて計算した平均（1981〜2010 年）を、公式の観測所の平年値（1991〜2020 年）に合わせて直した値です。林の中や葉のまわりの実際の温度とは違います。' + (o.mid ? '標高・気温・雨は、両端の 1 割ずつを除いた範囲です。' : '') + (o.m ? '月ごとの値は、標本が採れた場所 ' + o.m.k + ' か所（約 11km ごとに 1 か所）の平均で、最低と最高は 1 日の最低気温・最高気温の平均です。' : ''), 'The climate is a 1981–2010 average worked out from the terrain and moved to the official normals (1991–2020) of weather stations. It is not the temperature inside the forest.' + (o.mid ? ' Elevation, temperature and rain leave out the lowest and highest tenth.' : '') + (o.m ? ' The monthly values are the average of ' + o.m.k + ' places (one per 11 km or so); low and high are the average daily low and high.' : '')));
    n.push(L('記録: ', 'Records: ') + 'GBIF.org' + L('（' + _spMaps.made + ' 取得）', ' (read ' + _spMaps.made + ')') + (o.t ? L('・気候: ', ' · Climate: ') + 'CHELSA v2.1, WMO Climate Normals 1991–2020 (NOAA NCEI), WMO World Weather Information Service' : '') + L('・地形: ', ' · Terrain: ') + 'Terrain Tiles (SRTM ' + L('ほか', 'and others') + ')' + L('・海岸と国境: ', ' · Coasts and borders: ') + 'Natural Earth');
    return '<div class="ao-spmap__note">' + n.map(function (x) { return '<p>' + esc(x) + '</p>'; }).join('')
      + (o.inst && o.inst.length ? '<details><summary>' + esc(L('標本を持つ機関', 'Where the specimens are kept')) + '</summary><p>' + esc(o.inst.join(', ')) + '</p></details>' : '') + '</div>';
  }
  var MAP_KEY = function () { return '<p class="ao-spmap__key"><i aria-hidden="true"></i>' + esc(L('標本が採られた所（位置は約 11km 単位）', 'Where specimens were collected (to about 11 km)')) + '</p>'; };
  /* 12-23 (Yuta さん「1点でも場所があれば表示して欲しい。その上で公式な記録では1点の結果でした。的なのがあればいい」): a map from one
     collection up, and when there are only one or two the page says so before anything else */
  function mapFew(o) {
    if (o.n > 2) return '';
    return '<p class="ao-spmap__lead">' + esc(L('公式の標本の記録で、場所を確かめられたのはこの ' + o.n + ' 回だけです。' + (o.n === 1 ? '生えている範囲の広さは、この地図からはわかりません。' : '生えている範囲は、これより広いことがあります。'),
      o.n === 1 ? 'In the official specimen records, this is the only collection whose place could be checked. The map does not show how widely it grows.' : 'In the official specimen records, only these ' + o.n + ' collections have a place that could be checked. It may grow more widely than this.')) + '</p>';
  }
  /* 12-23 (Yuta さん「原種のページに現地の気候へのリンクも付けて」): the countries whose /climate/ page has a climate for this species
     (cl, made by 7-json.js), most places first. The page opens with the species chosen */
  function mapClimate(d, o) {
    var sp = (/^Anthurium ([a-z-]+)$/.exec(d.displayName) || [])[1], a = (o.cl || []).map(function (s) { return CLIMATE.filter(function (c) { return c[0] === s; })[0]; }).filter(Boolean);
    if (!sp || !a.length) return '';
    return '<div class="ao-spmap__clim"><h3>' + esc(L('現地の気候で見る', 'See it in Climate in the wild')) + '</h3><p>' + esc(L('この原種が採れた場所の雨・気温・湿度・風を、東京とならべて月ごとに見られます。', 'Rain, temperature, humidity and wind, month by month, where this species was collected, beside Tokyo.')) + '</p><ul>'
      + a.map(function (c) { return '<li><a href="' + esc(base + 'climate/' + c[0] + '/?sp=' + sp) + '" data-nav="climate" data-country="' + c[0] + '" data-climate-sp="' + sp + '">' + esc(L(c[1], c[2])) + '</a></li>'; }).join('') + '</ul></div>';
  }
  /* 12-23 (Yuta さん「besseaeも文章の場所をもとに地図に出して」): no specimen has a position, only the words of the paper
     (o.d, from scripts/species-maps/described.json): a broken ring round that place, the words, and no climate */
  function mapDescribed(o) {
    var p = o.d, n = [L('輪の中のどこで採れたかはわかりません。輪の外にも生えていることがあります。', 'Where inside the ring it was collected is not known. It may also grow outside the ring.'),
      L('場所をこれより絞れないため、気温と雨は載せていません。', 'The place cannot be narrowed down further, so temperature and rain are not shown.'),
      L('場所の文章: ', 'Words on the place: ') + p.src + L('・地形: ', ' · Terrain: ') + 'Terrain Tiles (SRTM ' + L('ほか', 'and others') + ')' + L('・海岸と国境: ', ' · Coasts and borders: ') + 'Natural Earth'];
    return '<p class="ao-spmap__key ao-spmap__key--ring"><i aria-hidden="true"></i>' + esc(L('論文の文章に書かれた場所のまわり（半径 約 ' + p.km + 'km）', 'Around the place named in the paper (radius about ' + p.km + ' km)')) + '</p>'
      + '<p class="ao-spmap__lead">' + esc(L('野生の株の位置（緯度と経度）がわかる標本はありません。論文には「' + p.ja + '」とだけ書かれているので、' + p.townJa + 'のまわりを輪で示しました。', 'No specimen gives the latitude and longitude of a wild plant. The paper says only: ' + p.en + '. The ring is drawn round ' + p.town + '.')) + '</p>'
      + '<dl class="ao-spmap__facts"><div><dt>' + esc(L('論文に書かれた標高', 'Elevation in the paper')) + '</dt><dd>' + p.e + ' m</dd></div></dl>'
      + '<div class="ao-spmap__note">' + n.map(function (x) { return '<p>' + esc(x) + '</p>'; }).join('') + '</div>';
  }
  function renderSpeciesMap(d) {
    var old = document.getElementById('species-map');
    if (old && old.getAttribute('data-id') !== String(d.id || '')) old.remove();
    if (!aoNew() || d.type !== 'species' || d.isIndividual || !d.id) return;
    var draw = function () {
      var o = _spMaps && _spMaps.sp[d.id], host = document.getElementById('label-extras'), h1 = document.querySelector('#page-cultivar h1');
      if (!o || !host || !_detailArgs || !h1 || h1Key(h1).trim() !== _detailArgs[0] || _detailArgs[0] !== d.displayName) return;   // the page moved on
      var sec = document.getElementById('species-map');
      if (!sec) { sec = document.createElement('section'); sec.id = 'species-map'; sec.className = 'ao-spmap'; host.insertAdjacentElement('beforebegin', sec); }
      sec.setAttribute('data-id', d.id);
      var html = '<h2 class="section-title">' + esc(L('標本が採れた場所', 'Where specimens were collected')) + '</h2><div class="ao-spmap__card">'
        + mapFigure(String(d.id), o, o.d ? L(d.shownName + ' が採られたと論文に書かれた場所のまわりの地図', 'Map of the area named in the paper as the place where ' + d.shownName + ' was collected') : L(d.shownName + ' の標本が採られた場所の地図', 'Map of the places where specimens of ' + d.shownName + ' were collected')) + '<div class="ao-spmap__body">' + (o.d ? mapDescribed(o) : MAP_KEY() + mapFew(o) + mapFacts(o) + mapMonths(o.m) + mapClimate(d, o) + mapNotes(o, true)) + '</div></div>';
      if (sec._aoHtml !== html) { sec._aoHtml = html; sec.innerHTML = html; }
    };
    if (_spMaps) draw(); else loadSpMaps().then(draw);
  }
  /* ふるさと (12-24, Yuta さん; design Fable): the small card on a plant's page (plants.js), made only from the 図鑑's
     label fields and data/species-maps.json. Nobody writes it, no AI, no new reading of the database.
     aoPlantHome(name, id, cb): cb(html), '' when there is nothing to say; returns false while the 図鑑 is not in yet. */
  var MONTH_EN = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
  function homeRow(dt, dd) { return dd ? '<div><dt>' + esc(dt) + '</dt><dd>' + dd + '</dd></div>' : ''; }
  function homeCard(title, now, rows, note, clim) {
    if (!rows) return '';
    return '<section class="pl-home' + (now ? '' : ' pl-home--plain') + '" id="pl-home" aria-labelledby="pl-home-h"><h2 class="section-title" id="pl-home-h">' + esc(title) + ' <small class="pl-facts__who">' + esc(L('図鑑の記録から', 'From the archive')) + '</small></h2>'
      + (now ? '<p class="pl-home__now">' + now + '</p>' : '') + '<dl class="pl-home__facts">' + rows + '</dl>'
      + (note ? '<p class="pl-home__note">' + esc(note) + '</p>' : '') + (clim || '') + '</section>';
  }
  // whose words the 名前の記録 card shows and whether anyone checked them (12-24, Yuta さん「正確かは分からない場合は？」)
  function homeSay(d) {
    if (d.verifiedAt) return L('運営が確かめた記録です。', 'Checked by Aroid Origins.');
    var o = d.origin || {}, ai = !!(o.author && o.author.isAI) || /^ai_/.test(String(o.source_type || ''));
    var who = ai ? (d.parentsByPerson && d.parentA && d.parentB ? L('AI が調べた記録と、投稿した人の記録です。', 'Found by AI, with parents entered by a contributor. ') : L('AI が調べた記録です。', 'Found by AI. ')) : L('投稿した人の記録です。', 'Written by a contributor. ');
    return who + L('正しいかどうかは、まだ確かめられていません。', 'Nobody has checked yet whether it is right.') + (d.recordCount >= 2 ? L('ほかの説もあります。', ' There are other accounts too.') : '');
  }
  function homeToEntry(d) {
    return '<div class="pl-home__clim"><a href="' + esc(d.href) + '" data-pl-go="entry">' + esc(d.hasSources ? L('図鑑で出典を見る', 'See the sources in the archive') : L('図鑑で記録を見る', 'See the record in the archive')) + '</a>'
      + '<button type="button" class="pl-home__add" data-pl-go="add-record">' + esc(L('この名前の説を足す', 'Add another account')) + '</button></div>';
  }
  // a Hybrid or Clone: what the record says of the name, never the climate of a parent
  function homeBred(d) {
    var br = d.breeder || (d.namer || d.breederSaid ? '' : d.creator), rows = homeRow(T('spec_breeder'), esc(br));
    if (d.namer && d.namer !== br) rows += homeRow(T('spec_namer'), esc(d.namer));
    if (d.namingYear) rows += homeRow(T('spec_year'), esc(d.namingYear));
    if (d.parentA && d.parentB && d.tags.indexOf('parentage_unconfirmed') === -1 && !/不明|unknown/i.test(d.parentA + d.parentB)) rows += homeRow(T('spec_parents'), sciNameHtml(d.parentA) + ' × ' + sciNameHtml(d.parentB));
    return rows ? homeCard(L('名前の記録', 'On record'), '', rows, homeSay(d), homeToEntry(d)) : '';
  }
  function homeUndescribed(d) {
    var c = countryOf(d.originRegion || d.habitat);
    if (!c) return '';
    var st = d.speciesStatus === 'provisional_name' ? L('暫定名', 'Provisional name') : d.speciesStatus === 'unresolved' ? L('未解決', 'Unresolved') : L('未記載種', 'Undescribed species');
    return homeCard(L('ふるさと', 'In the wild'), '', homeRow(T('spec_status'), esc(st)) + homeRow(L('報告の産地', 'Reported origin'), esc(countryLabel(c))),
      L('正式に記載されていない名前のため、標本の記録と気候は載せていません。', 'This name has not been formally published, so no specimen records or climate are shown.'), '');
  }
  function homeSpecies(d, o, i) {
    var now = '', note = '', clim = '', rows = '';
    if (o && o.t && o.m) {
      var m = o.m, k = o.u || o.n, few = k <= 2;
      var nums = L('雨が <b>' + mapNum(m.r[i]) + ' mm</b>、気温は平均 <b>' + Math.round(m.t10[i] / 10) + '℃</b>（最低 ' + m.lo[i] + '℃、最高 ' + m.hi[i] + '℃）です。',
        'brings <b>' + mapNum(m.r[i]) + ' mm</b> of rain and a mean of <b>' + Math.round(m.t10[i] / 10) + '℃</b> (low ' + m.lo[i] + '℃, high ' + m.hi[i] + '℃).');
      now = few
        ? L('公式の標本の記録で、' + (o.u ? '標高まで' : '場所を') + '確かめられたのは ' + k + ' 回だけです。その場所の ' + (i + 1) + '月は、', 'In the official specimen records, only ' + (k === 1 ? 'one collection has ' : 'two collections have ') + (o.u ? 'an elevation' : 'a place') + ' that could be checked. There, ' + MONTH_EN[i] + ' ') + nums
        : L('野生の標本が採れた場所の ' + (i + 1) + '月は、', 'Where wild specimens were collected, ' + MONTH_EN[i] + ' ') + nums;
      note = L('この株が採れた場所の値ではありません。' + (m.k === 1 ? '標本が採れた 1 か所の平年の値で、' : '標本が採れた ' + m.k + ' か所の平年の平均で、') + '林の中の実際の温度とは違います。' + (m.mx ? '雨の多い月は場所によって違います。' : '') + (few ? '生えている範囲の広さは、この記録からはわかりません。' : ''),
        'These are not the conditions this plant came from. ' + (m.k === 1 ? 'They are the long-term values of the one place a specimen was collected' : 'They are the long-term average of ' + m.k + ' places where specimens were collected') + ', and not the temperature inside the forest.' + (m.mx ? ' The wet months differ from place to place.' : '') + (few ? ' These records do not show how widely it grows.' : ''));
      var sp = (/^Anthurium ([a-z-]+)$/.exec(d.displayName) || [])[1], cl = (o.cl || []).map(function (s) { return CLIMATE.filter(function (c) { return c[0] === s; })[0]; }).filter(Boolean);
      if (sp && cl.length) clim = '<div class="pl-home__clim"><span>' + esc(L('現地の気候で見る', 'See it in Climate in the wild')) + '</span><ul>' + cl.map(function (c) {
        return '<li><a href="' + esc(base + 'climate/' + c[0] + '/?sp=' + sp) + '" data-nav="climate" data-country="' + c[0] + '" data-climate-sp="' + sp + '">' + esc(L(c[1], c[2])) + '</a></li>'; }).join('') + '</ul></div>';
    } else if (o) note = o.wide ? L('標本の標高の幅が広すぎて確かめられないため、標高と気候は載せていません。', 'The elevations of the specimens are too far apart to be relied on, so elevation and climate are not shown.')
      : o.d ? L('野生の株の位置がわかる標本がないため、気候は載せていません。', 'No specimen gives the position of a wild plant, so no climate is shown.')
      : L('標本に標高が書かれていないため、標高と気候は載せていません。', 'The specimens give no elevation, so elevation and climate are not shown.');
    if (o && o.e) rows += homeRow(L('標高', 'Elevation'), esc(mapRange(o.e, ' m')));
    if (o && o.d) rows += homeRow(L('論文に書かれた標高', 'Elevation in the paper'), esc(o.d.e + ' m'));
    if (o && o.n) rows += homeRow(L('標本', 'Specimens'), esc(L(mapNum(o.n) + ' 回', mapNum(o.n) + (o.n === 1 ? ' collection' : ' collections')) + (o.y ? L('（', ' (') + (o.y[0] === o.y[1] ? o.y[0] : o.y[0] + L('〜', '–') + o.y[1]) + L(' 年）', ')') : '')));
    if (d.author) rows += homeRow(T('spec_author'), esc(d.author + (d.pubYear ? L('（' + d.pubYear + ' 年）', ' (' + d.pubYear + ')') : '')));
    rows += homeRow(T('spec_habitat'), distributionHtml(d.habitat, d.rangeNotes));
    return homeCard(L('ふるさと', 'In the wild'), now, rows, note, clim);
  }
  window.aoPlantHome = function (name, id, cb) {
    var e = (window.cultivarData || {})[name];
    if (!e) return false;
    // an AI draft (no source, low trust) is folded away in the 図鑑 and is left out here
    var kept = Object.assign({}, e, { origins: (e.origins || []).filter(function (o) { return !(o && !o._type && window.RecordGate && window.RecordGate.isDraft(o)); }) });
    var d = String(e._id) === String(id) ? describe(name, kept, e._type) : null;
    if (d) d.parentsByPerson = !!((e._parents || []).filter(Boolean).length || (e.formula && e.formula.parentA));
    if (!d || d.state !== 'ok' || d.type === 'seedling' || d.isIndividual || d.isSynonym) { cb(''); return true; }
    if (d.type !== 'species') { cb(homeBred(d)); return true; }
    if (isUndescribed(d)) { cb(homeUndescribed(d)); return true; }
    // the table did not load: the author and the distribution still stand
    loadSpMaps().then(function (j) { cb(homeSpecies(d, j && j.sp[d.id], new Date().getMonth())); });
    return true;
  };
  // a country's page: its map, then each region: how often, which species, how high, how warm, how wet
  function countryMapHtml(country, all) {
    var o = _spMaps && _spMaps.c[country];
    if (!o) return '';
    var byId = {}; all.forEach(function (x) { if (x.id) byId[x.id] = x; });
    var row = function (r) {
      var line = [r.e ? L('標高 ', 'Elevation ') + mapRange(r.e, ' m') : '', r.t ? L('年平均 ', 'mean ') + mapRange(r.t, '℃') : '', r.t ? L('最低 ', 'low ') + r.lo + '℃' + L('・最高 ', ', high ') + r.hi + '℃' : '', r.r ? L('雨 ', 'rain ') + mapRain(r) + L('／年', ' a year') : ''].filter(Boolean);
      var names = r.s.map(function (id) { return byId[id]; }).filter(Boolean).map(function (x) { return link(x, sciNameHtml(x.shownName).replace('Anthurium', 'A.')); });
      if (r.wide) line.push(L('標高の幅が広いため、標高と気候は省略', 'elevations too far apart to show'));
      return '<li><p class="ao-spregion__h"><b>' + esc(L(r.j, r.a)) + '</b><span>' + esc(L('標本 ' + r.n + ' 回', r.n + (r.n === 1 ? ' specimen' : ' specimens'))) + '</span></p>'
        + (line.length ? '<p class="ao-spregion__env">' + line.map(function (x) { return '<span>' + esc(x) + '</span>'; }).join('') + '</p>' : '') + (names.length ? '<p class="ao-spregion__sp">' + names.join('') + '</p>' : '')
        + (r.m ? '<details class="ao-spregion__months"><summary>' + esc(L('月ごとの雨と気温', 'Rain and temperature by month')) + '</summary>' + mapMonths(r.m) + '</details>' : '') + '</li>';
    };
    var many = o.rows.length > 7, first = many ? o.rows.slice(0, 5) : o.rows, rest = many ? o.rows.slice(5) : [];
    return '<section class="ao-spmap" id="locality-map"><h2 class="section-title">' + esc(L('標本が採れた場所と環境', 'Where specimens were collected, and the climate there')) + '</h2><div class="ao-spmap__card">'
      + mapFigure(o.slug, o, L(countryLabel(country) + 'で標本が採られた場所の地図', 'Map of the places where specimens were collected in ' + country)) + '<div class="ao-spmap__body">' + MAP_KEY() + mapFacts(o) + mapNotes(o) + '</div></div>'
      + (o.rows.length > 1 ? '<h3 class="ao-spregion__title">' + esc(L('地域ごとの環境', 'Region by region')) + '</h3><ol class="ao-spregion">' + first.map(row).join('') + '</ol>' : '')
      + (rest.length ? '<details class="ao-spregion__more"><summary>' + esc(L('ほかの ' + rest.length + ' 地域を見る', 'Show ' + rest.length + ' more regions')) + '</summary><ol class="ao-spregion">' + rest.map(row).join('') + '</ol></details>' : '') + '</section>';
  }
  function indexMapHtml() {
    var o = _spMaps && _spMaps.all;
    if (!o) return '';
    return '<section class="ao-spmap" id="locality-map"><h2 class="section-title">' + esc(L('標本が採れた場所', 'Where specimens were collected')) + '</h2><div class="ao-spmap__card">'
      + mapFigure('all', o, L('この図鑑の原種の標本が採られた場所の地図', 'Map of the places where specimens of the species on this site were collected')) + '<div class="ao-spmap__body">' + MAP_KEY()
      + '<p class="ao-spmap__lead">' + esc(L('この図鑑の原種 ' + o.s + ' 種、標本 ' + mapNum(o.n) + ' 回分です。標本の多い ' + Object.keys(_spMaps.c).length + ' か国（コロンビア、エクアドル、ペルーなど）のページでは、地域ごとの標高・気温・雨が見られます。', o.s + ' species on this site, ' + mapNum(o.n) + ' collections. The pages of the ' + Object.keys(_spMaps.c).length + ' countries with the most specimens (Colombia, Ecuador, Peru and others) show the elevation, temperature and rain of each region.')) + '</p>' + mapNotes({}) + '</div></div></section>';
  }
  function renderRelated(d, all) {
    var section = document.getElementById('related-section');
    var el = document.getElementById('related-container');
    if (!section || !el) return;
    var others = all.filter(function (x) { return x.fullName !== d.fullName; });
    var myPeople = peopleOf(d);

    var sameCountry = d.country ? others.filter(function (x) { return x.type === 'species' && x.country === d.country; }) : [];
    var samePerson = myPeople.length ? others.filter(function (x) { return peopleOf(x).some(function (p) { return myPeople.indexOf(p) !== -1; }); }) : [];
    // previous / next within the same genus and the same broad group
    // quotes and sp./aff./cf. do not decide the order (aff. besseae sits next to besseae)
    var sortKey = function (x) { return x.displayName.replace(/['"‘’“”]/g, '').replace(/\b(?:sp|aff|cf)\.\s*/g, ''); };
    var KIND_RANK = { species: 0, hybrid: 1, clone: 2, seedling: 3 };
    // the same names the genus list counts as 収録 (individuals are in the list under Clone since 11-25): the
    // position read 「40 / 42」 under a list of 44 (owner's check 12-04)
    var rank = function (x) { return x.isIndividual ? KIND_RANK.clone : (KIND_RANK[x.type] || 0); };
    var group = others.concat([d]).filter(function (x) { return x.genus === d.genus && (x.type === 'seedling') === (d.type === 'seedling') && (x.type === 'seedling' || x.state === 'ok' || x.fullName === d.fullName); })
      .sort(function (a, b) { return (rank(a) - rank(b)) || sortKey(a).localeCompare(sortKey(b), undefined, { sensitivity: 'base' }); });
    var idx = -1;
    group.forEach(function (x, i) { if (x.fullName === d.fullName) idx = i; });
    var prev = idx > 0 ? group[idx - 1] : null;
    var next = idx >= 0 && idx < group.length - 1 ? group[idx + 1] : null;

    var groups = relatedGroupHtml('related_same_locality', sameCountry, d.country ? '<a href="' + esc(base + 'locality/' + encodeURIComponent(countrySlug(d.country)) + '/') + '" data-nav="locality" data-place="' + esc(countrySlug(d.country)) + '">' + esc(T('related_same_locality_n').replace('{country}', countryLabel(d.country)).replace('{n}', sameCountry.length)) + ' →</a>' : '')
      + relatedGroupHtml('related_same_person', samePerson);
    // the names described in the same decade (moved here from under the photos, board 16 G7)
    if (d.type === 'species' && !d.isIndividual && d.pubYear) {
      var dec = Math.floor(d.pubYear / 10) * 10;
      var era = others.filter(function (x) { return x.type === 'species' && !x.isIndividual && x.state === 'ok' && x.pubYear && Math.floor(x.pubYear / 10) * 10 === dec; }).sort(function (x, y) { return x.pubYear - y.pubYear; });
      groups += relatedGroupHtml('related_same_era', era, esc(T('related_same_era').replace('{dec}', dec)));
    }
    // a Clone or Hybrid ends with the people in its record: their pages are the next thing to read (board 16 C5;
    // never the parents — a parent's name is not a link, T192)
    if (d.type !== 'species' && d.type !== 'seedling' && !d.isIndividual && myPeople.length) {
      groups += '<div class="related__group"><h3>' + esc(T('related_people')) + '</h3><ul>' + myPeople.map(function (key) {
        var au = authorityOf(key) || {};
        var cnt = all.filter(function (x) { return x.state === 'ok' && peopleOf(x).indexOf(key) !== -1; }).length;
        return '<li><a href="' + esc(base + 'people/' + encodeURIComponent(personSlug(key)) + '/') + '" data-nav="people" data-person="' + esc(personSlug(key)) + '"><span>' + esc(au.name || key) + '</span></a><span class="num">' + cnt + '</span></li>';
      }).join('') + '</ul></div>';
    }
    // no empty frame under the heading when there is nothing to list (board 11)
    var html = groups ? '<div class="related__grid">' + groups + '</div>' : '';
    var relH = section.querySelector('.section-title');
    if (relH) relH.style.display = groups ? '' : 'none';
    if (prev || next) {
      html += '<nav class="related__nav" aria-label="' + esc(T('related_title')) + '">';
      if (prev) html += link(prev, '<span class="mono">← ' + esc(T('related_prev')) + '</span><span class="related__nav-name">' + sciNameHtml(prev.shownName) + '</span>');
      if (next) html += link(next, '<span class="mono">' + esc(T('related_next')) + ' →</span><span class="related__nav-name">' + sciNameHtml(next.shownName) + '</span>', 'related__nav--next');
      html += '</nav>';
    }
    // exit: back to the genus list (same locality is the heading above)
    html += '<p class="related__exit"><a href="' + esc(base + d.genus.toLowerCase() + '/') + '" data-nav="genus" data-genus="' + esc(d.genus.toLowerCase()) + '">' + esc(T('related_exit_ledger').replace('{genus}', d.genus)) + '</a>'
      + (idx >= 0 ? '<span class="related__pos num">' + (idx + 1) + ' / ' + group.length + '</span>' : '') + '</p>';
    // the exit line alone is reason enough to show the section
    el.innerHTML = html;
    el._aoNew = aoNew();
    _relLast = { d: d, all: all };
    section.classList.remove('d-none');
  }
  // 12-20 (便1): the name's page was drawn before the look was known (js/plants.js comes after the page) — its
  // related names and the names note are drawn again in the new look; the cards pick up photos that come later
  var _relLast = null;
  // 12-20 (便1, SPEC §2.3): in the new look a one-word name status (流通名・非公式名) under the label becomes a chip
  // beside the kind (the same word, the same condition); a sentence (異説あり・係争中) stays under the label
  function aoNoteToChip() {
    var std = document.getElementById('detail-standard');
    if (!std) return;
    var old = std.querySelector('.ao-namestatus');
    if (old) old.parentNode.removeChild(old);
    if (!aoNew()) return;
    var p = document.querySelector('#specimen-label .specimen__note');
    var w = p ? p.textContent : '';
    if (!w || (w !== T('name_status_trade') && w !== T('name_status_informal'))) return;
    p.parentNode.removeChild(p);
    std.insertAdjacentHTML('beforeend', '<span class="ao-chip ao-namestatus">' + esc(w) + '</span>');
  }
  function aoEntryAgain(photos) {
    var p = document.getElementById('page-cultivar'), el = document.getElementById('related-container');
    if (!_relLast || !p || !el || !p.classList.contains('active')) return;
    var h1 = p.querySelector('h1');
    if (!h1 || typeof h1Key !== 'function' || h1Key(h1).trim() !== _relLast.d.displayName) return;
    if (el._aoNew !== aoNew()) { renderRelated(_relLast.d, _relLast.all); renderNameNote(_relLast.d); aoNoteToChip(); }
    else if (photos && el._aoNew) renderRelated(_relLast.d, _relLast.all);
  }
  document.addEventListener('ao:auth', function () { setTimeout(function () { aoEntryAgain(false); }, 0); });
  document.addEventListener('ao:thumbs', function () { aoEntryAgain(true); });
  /* ============================================================
     PEOPLE: /people/ index and /people/<slug>/ pages
     ============================================================ */
  var ROLE_KEYS = { author: 'role_author', collector: 'role_collector', breeder: 'role_breeder', namer: 'role_namer', introducer: 'role_introducer', grower: 'role_grower' };
  /* people authority (wireframe/data/people-authority.json): IPNI abbreviation → full name, years, note */
  var _authority = null;
  function loadAuthority(cb) {
    if (_authority) { cb(_authority); return; }
    // same version as the scripts (the ?v= of archive.js), so an updated table is never hidden by a cache
    var av = ((document.querySelector('script[src*="archive.js"]') || {}).src || '').split('v=')[1] || '1';
    window.aoShare('authority', function () { return fetch(root + 'data/people-authority.json?v=' + av).then(function (r) { return r.ok ? r.json() : {}; }); })
      .then(function (j) { _authority = j || {}; cb(_authority); })
      .catch(function () { _authority = {}; cb(_authority); });
  }
  function authorityOf(key) { return (_authority && _authority[key]) || null; }
  function personLabel(p) { var a = authorityOf(p.key); return a && a.name ? a.name : p.key; }
  function rolesLine(p) {
    return Object.keys(ROLE_KEYS).filter(function (r) { return p.roles[r]; })
      .map(function (r) { return esc(T(ROLE_KEYS[r])) + ' ' + p.roles[r]; }).join(' · ');
  }
  function toLedgerItems(entries) {
    var store = window.cultivarData || (typeof cultivarData !== 'undefined' ? cultivarData : {});
    return entries.map(function (d) {
      var e = store[d.fullName] || {};
      var origins = (e.origins || []).slice();
      if (e.formula) origins.push({ _type: 'formula', formula: e.formula });
      return { id: d.id, cultivar_name: d.fullName, type: d.type, origins: origins };
    });
  }
  var _peopleSlug = null;
  /* 12-20 便3 (SPEC §4.2・§4.3, design Fable 5.2): the people and places pages in the new look (html.ao-new; css/ao-new.css
     「12-20 メニュー・人物・産地・年表」). Same people, places, names, order and counts. The index of people gets a row of
     chips that jump to each role; a person's page puts the name (the page's own h1, moved) at the head of one card; the
     names on a person's or a place's page are photo cards (opts.cards in renderEntriesLedger). */
  var _aoPP = { people: null, locality: null };
  // the h1 goes back above the body before the body is drawn again (it may sit in the person's card)
  function aoTitleBack(titleId, bodyId) {
    var h = document.getElementById(titleId), b = document.getElementById(bodyId);
    if (h && b && h.parentNode !== b.parentNode) b.parentNode.insertBefore(h, b);
  }
  document.addEventListener('click', function (e) {
    var a = e.target.closest && e.target.closest('[data-ao-jump]');
    if (!a) return;
    var t = document.getElementById(a.getAttribute('data-ao-jump'));
    if (!t) return;
    e.preventDefault();
    var still = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;
    t.scrollIntoView({ block: 'start', behavior: still ? 'auto' : 'smooth' });
  });
  // the look came or went while one of these pages was open: drawn again in the look now on
  document.addEventListener('ao:auth', function () {
    setTimeout(function () {
      var nl = aoNew(), pp = document.getElementById('page-people'), pl = document.getElementById('page-locality');
      if (!window._dataFullyLoaded) return;
      if (pp && pp.classList.contains('active') && _aoPP.people !== null && _aoPP.people !== nl) renderPeoplePageInner();
      if (pl && pl.classList.contains('active') && _aoPP.locality !== null && _aoPP.locality !== nl) renderLocalityPageInner();
    }, 0);
  });
  function renderPeoplePageInner() {
    if (!_authority) { loadAuthority(function () { renderPeoplePageInner(); }); return; }
    var body = document.getElementById('people-body');
    var title = document.getElementById('people-title');
    var crumbName = document.getElementById('people-crumb-name');
    var crumbSep = document.getElementById('people-crumb-sep');
    if (!body) return;
    aoTitleBack('people-title', 'people-body');
    var nl = _aoPP.people = aoNew();
    var all = collectAll();
    var people = peopleIndex(all);
    var slug = _peopleSlug ? decodeURIComponent(_peopleSlug) : '';
    if (!slug) {
      if (title) title.textContent = T('people_title');
      if (crumbName) crumbName.textContent = '';
      if (crumbSep) crumbSep.classList.add('d-none');
      var groups = {};
      people.forEach(function (p) {
        var main = Object.keys(ROLE_KEYS).sort(function (a, b) { return (p.roles[b] || 0) - (p.roles[a] || 0); })[0];
        (groups[main] = groups[main] || []).push(p);
      });
      var ROLES = ['author', 'collector', 'breeder', 'namer', 'grower'];
      var html = '<p class="people__intro">' + esc(T('people_intro')) + '</p>';
      // the new look: one row of chips under the intro, each jumps to its role (記載者 23 / 採集者 9 …)
      if (nl) html += '<nav class="ao-jump" aria-label="' + esc(L('役ごとに移動', 'Jump to a role')) + '">' + ROLES.filter(function (r) { return groups[r]; }).map(function (r) {
        return '<a class="ao-chip" href="#people-role-' + r + '" data-ao-jump="people-role-' + r + '">' + esc(T(ROLE_KEYS[r])) + ' <span class="num">' + groups[r].length + '</span></a>';
      }).join('') + '</nav>';
      html += '<div class="people__grid">';
      ROLES.forEach(function (r) {
        if (!groups[r]) return;
        html += '<div class="people__group"><h2 class="mono"' + (nl ? ' id="people-role-' + r + '"' : '') + '>' + esc(T(ROLE_KEYS[r])) + '</h2><ul class="people__list">';
        groups[r].forEach(function (p) {
          var a = authorityOf(p.key);
          html += '<li><a href="' + esc(base + 'people/' + encodeURIComponent(p.slug) + '/') + '" data-nav="people" data-person="' + esc(p.slug) + '">' + esc(personLabel(p)) + (a && a.name && a.name !== p.key ? ' <span class="people__abbr mono">' + esc(p.key) + '</span>' : '') + '</a><span class="num">' + p.entries.length + '</span></li>';
        });
        html += '</ul></div>';
      });
      body.innerHTML = html + '</div>';
      return;
    }
    var p = people.filter(function (x) { return x.slug === slug; })[0];
    if (!p) {
      if (title) title.textContent = slug;
      body.innerHTML = '<p class="empty-state">' + esc(T('people_none')) + '</p>';
      return;
    }
    var auth = authorityOf(p.key);
    if (title) title.textContent = personLabel(p);
    if (crumbName) crumbName.textContent = personLabel(p);
    if (crumbSep) crumbSep.classList.remove('d-none');
    var years = p.entries.map(function (d) { return d.year; }).filter(Boolean);
    var countries = [];
    p.entries.forEach(function (d) { if (d.country && countries.indexOf(d.country) === -1) countries.push(d.country); });
    var facts = '<dl class="ledger people__facts">';
    facts += '<div><dt>' + esc(T('people_entries')) + '</dt><dd>' + p.entries.length + '</dd></div>';
    if (years.length) facts += '<div><dt>' + esc(T('people_years')) + '</dt><dd>' + Math.min.apply(null, years) + (years.length > 1 ? '–' + Math.max.apply(null, years) : '') + '</dd></div>';
    if (countries.length) facts += '<div><dt>' + esc(T('people_localities')) + '</dt><dd class="people__facts-small">' + esc(countries.map(function (c) { return window.countryLabel ? window.countryLabel(c) : c; }).join(lang() === 'en' ? ', ' : '、')) + '</dd></div>';
    facts += '</dl>';
    var authLine = auth ? [auth.name && auth.name !== p.key ? p.key : '', auth.years, auth.ipni && auth.ipni !== p.key ? 'IPNI: ' + auth.ipni : ''].filter(Boolean).join(' · ') : '';
    var top = '<p class="people__roles mono">' + rolesLine(p) + (authLine ? ' · ' + esc(authLine) : '') + '</p>' + (personNote(auth) ? '<p class="people__note">' + esc(personNote(auth)) + '</p>' : '') + facts;
    // the new look: the same lines in one card, the round mark and the page's h1 at its head
    if (nl) top = '<div class="ao-person"><div class="ao-person__head"><span class="ao-person__mark" aria-hidden="true"></span><div class="ao-person__name"></div></div>' + top + '</div>';
    var html = top + '<h2 class="section-title"><span>' + esc(T('people_entries')) + '</span></h2><div id="people-ledger"></div>';
    body.innerHTML = html;
    if (nl && title) { var slot = body.querySelector('.ao-person__name'); if (slot) { slot.appendChild(title); var rl = body.querySelector('.ao-person > .people__roles'); if (rl) slot.appendChild(rl); } }
    var sorted = p.entries.slice().sort(function (a, b) { return (a.year || 9999) - (b.year || 9999) || a.displayName.localeCompare(b.displayName); });
    var thumbs = {};
    sorted.forEach(function (d) { var u = (typeof _thumbMap !== 'undefined') ? _thumbMap[d.displayName] : null; if (u) thumbs[d.displayName] = u; });
    if (typeof window.loadCultivarThumbnails === 'function') window.loadCultivarThumbnails();
    window.renderEntriesLedger(document.getElementById('people-ledger'), toLedgerItems(sorted), thumbs, { noPerson: true, cards: true });
    if (typeof updateMeta === 'function') {
      setTimeout(function () {
        updateMeta({ title: personLabel(p) + ' — ' + T('people_entries') + ' ' + p.entries.length + ' | Aroid Origins', description: p.key + ': ' + rolesLine(p).replace(/<[^>]+>/g, '') + (years.length ? ' (' + Math.min.apply(null, years) + '–' + Math.max.apply(null, years) + ')' : ''), path: 'people/' + encodeURIComponent(p.slug) });
      }, 0);
    }
  }
  /* ---------- 現地の気候 (12-23, Yuta さん): /climate/ and /climate/<country>/. js/climate.js draws them and is loaded, with
     css/climate.css, only when one of them opens; here are the countries that have a page and what that file needs of this one */
  var CLIMATE = [['ecuador', 'エクアドル', 'Ecuador'], ['colombia', 'コロンビア', 'Colombia'], ['peru', 'ペルー', 'Peru'], ['bolivia', 'ボリビア', 'Bolivia'], ['brazil', 'ブラジル', 'Brazil'], ['venezuela', 'ベネズエラ', 'Venezuela'], ['guyana', 'ガイアナ', 'Guyana'], ['suriname', 'スリナム', 'Suriname'], ['french-guiana', 'フランス領ギアナ', 'French Guiana'], ['paraguay', 'パラグアイ', 'Paraguay'], ['panama', 'パナマ', 'Panama'], ['costa-rica', 'コスタリカ', 'Costa Rica'], ['nicaragua', 'ニカラグア', 'Nicaragua'], ['honduras', 'ホンジュラス', 'Honduras'], ['el-salvador', 'エルサルバドル', 'El Salvador'], ['guatemala', 'グアテマラ', 'Guatemala'], ['belize', 'ベリーズ', 'Belize'], ['mexico', 'メキシコ', 'Mexico'], ['caribbean-islands', 'カリブ海の島々', 'Caribbean islands']];
  var _climateWait = null, _climateSlug = null;
  window._aoClimate = {
    countries: CLIMATE, base: function () { return base; },
    // the species of the 図鑑 among these names: name → its link
    guide: function (names) {
      var has = {}, o = {}; names.forEach(function (n) { has[n] = 1; });
      collectAll().forEach(function (d) {
        if (d.type !== 'species' || d.isIndividual || d.state !== 'ok' || d.speciesStatus === 'unresolved' || d.genus !== 'Anthurium') return;
        var m = /^(?:Anthurium )?([a-z-]+)$/.exec(d.displayName); if (m && has[m[1]] && !o[m[1]]) o[m[1]] = link(d, '<i>' + esc(m[1]) + '</i>');
      });
      return o;
    },
    place: function (country) { var g = placeGroups(collectAll()).filter(function (x) { return x.key === country; })[0]; return g ? '<a href="' + esc(base + 'locality/' + encodeURIComponent(countrySlug(country)) + '/') + '" data-nav="locality" data-place="' + esc(countrySlug(country)) + '">' + esc(L(countryLabel(country) + 'の原種の一覧', 'Species of ' + country)) + '</a>' : ''; },
    // the records, or without them after a few seconds (no connection to the database): the maps do not wait for ever
    ready: function (cb) { var n = 0; (function tick() { if (window._dataFullyLoaded || ++n > 40) cb(); else setTimeout(tick, 150); })(); }
  };
  function climateLink(country) {
    var c = CLIMATE.filter(function (x) { return x[2] === country; })[0];
    return c ? '<p class="ao-toclimate"><a href="' + esc(base + 'climate/' + c[0] + '/') + '" data-nav="climate" data-country="' + c[0] + '">' + esc(L(c[1] + 'の気候を月ごとに見る', 'Climate of ' + c[2] + ', month by month')) + '</a></p>' : '';
  }
  window.renderClimatePage = function (slug, sp, back) {
    _climateSlug = slug || '';
    if (!_climateWait) {
      var me = document.querySelector('script[src*="archive.js"]').src, at = function (p) { return new URL(p + (me.indexOf('?') !== -1 ? me.slice(me.indexOf('?')) : ''), me).href; };
      var add = function (tag, set) { return new Promise(function (ok, no) { var e = document.createElement(tag); Object.keys(set).forEach(function (k) { e[k] = set[k]; }); e.onload = ok; e.onerror = no; document.head.appendChild(e); }); };
      _climateWait = Promise.all([add('link', { rel: 'stylesheet', href: at('../css/climate.css') }), add('script', { src: at('climate.js') })]);
    }
    _climateWait.then(function () { window._aoRenderClimate(_climateSlug, sp, back); }, function () {
      _climateWait = null; var b = document.getElementById('climate-body');
      if (b) b.innerHTML = '<p class="empty-state">' + esc(L('ページを読み込めませんでした。通信を確かめて、もう一度開いてください。', 'The page could not be loaded. Check the connection and open it again.')) + '</p>';
    });
    var c = CLIMATE.filter(function (x) { return x[0] === _climateSlug; })[0];
    if (c && typeof updateMeta === 'function') setTimeout(function () {
      updateMeta({ title: c[1] + 'の気候 — アンスリウムの産地の雨・気温・湿度を月ごとに | Aroid Origins', description: c[1] + 'でアンスリウムの標本が採れた場所の、1月から12月までの雨・気温・湿度・風。場所を押すと、その土地の1年と採れた原種が分かります。',
        titleEn: 'Climate of ' + c[2] + ' — rain, temperature and humidity by month where Anthurium grows | Aroid Origins', descriptionEn: 'Rain, temperature, humidity and wind, month by month, at the places in ' + c[2] + ' where Anthurium specimens were collected.', path: 'climate/' + c[0] + '/' });
    }, 0);
  };
  document.addEventListener('ao:lang', function () { var p = document.getElementById('page-climate'); if (p && p.classList.contains('active') && window._aoRenderClimate) window._aoRenderClimate(_climateSlug); });

  /* ---------- locality pages: /locality/ and /locality/<country>/ ---------- */
  function countrySlug(c) { return String(c).toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-+|-+$/g, ''); }
  var _placeSlug = null;
  // places: recorded species only; a country page lists species whose type locality is there and species whose range
  // includes it. Places known only from the trade (unresolved names, 「流通」 regions) are not places (BOARD 10-07b T80).
  function placeGroups(all) {
    var map = {};
    var get = function (c) { return map[c] || (map[c] = { key: c, typeItems: [], rangeItems: [] }); };
    all.forEach(function (d) {
      if (d.type !== 'species' || d.isIndividual || d.state !== 'ok') return;
      if (d.speciesStatus === 'unresolved' || /流通/.test(d.originRegion)) return;
      var typeC = countryOf(d.locality);
      if (typeC) get(typeC).typeItems.push(d);
      countriesOf(d.habitat || d.originRegion).forEach(function (c) { if (c !== typeC) get(c).rangeItems.push(d); });
    });
    return Object.keys(map).map(function (k) { var g = map[k]; g.count = g.typeItems.length + g.rangeItems.length; return g; })
      .sort(function (a, b) { return b.count - a.count || a.key.localeCompare(b.key); });
  }
  // 12-17: POWO counts by country (genus Anthurium, accepted species, location = the country; introduced records included),
  // as in the Instagram post 「原種が多い国」. Counted 2026-12-15〜17; the total and the top three re-read 2026-12-17.
  var POWO_TOTAL = 1460;
  var POWO_BY_COUNTRY = [['Colombia', 'コロンビア', 458], ['Ecuador', 'エクアドル', 435], ['Panama', 'パナマ', 297], ['Peru', 'ペルー', 164],
    ['Brazil', 'ブラジル', 159], ['Costa Rica', 'コスタリカ', 117], ['Venezuela', 'ベネズエラ', 92], ['Mexico', 'メキシコ', 62],
    ['Bolivia', 'ボリビア', 45], ['Guatemala', 'グアテマラ', 34], ['Nicaragua', 'ニカラグア', 32], ['Honduras', 'ホンジュラス', 25],
    ['Guyana', 'ガイアナ', 22], ['French Guiana', 'フランス領ギアナ', 16], ['Suriname', 'スリナム', 14], ['Belize', 'ベリーズ', 13],
    ['Trinidad and Tobago', 'トリニダード・トバゴ', 10], ['Cuba', 'キューバ', 6], ['El Salvador', 'エルサルバドル', 5], ['Jamaica', 'ジャマイカ', 5],
    ['Puerto Rico', 'プエルトリコ', 3], ['Paraguay', 'パラグアイ', 3], ['Dominican Republic', 'ドミニカ共和国', 2], ['Haiti', 'ハイチ', 1],
    ['Argentina', 'アルゼンチン', 1], ['Chile', 'チリ', 0], ['Uruguay', 'ウルグアイ', 0]];
  function powoCountriesHtml(groups) {
    var en = lang() === 'en';
    var has = {};
    groups.forEach(function (g) { has[g.key] = true; });
    var h = '<section class="locality-powo" aria-labelledby="locality-powo-title">'
      + '<h2 class="section-title" id="locality-powo-title"><span>' + esc(T('locality_powo_title')) + '</span></h2>'
      + '<p>' + T('locality_powo_lead') + '</p>'
      + '<ol class="locality-powo__list">';
    POWO_BY_COUNTRY.forEach(function (c) {
      var rank = 1 + POWO_BY_COUNTRY.filter(function (x) { return x[2] > c[2]; }).length;
      var name = esc(en ? c[0] : c[1]);
      if (has[c[0]]) name = '<a href="' + esc(base + 'locality/' + encodeURIComponent(countrySlug(c[0])) + '/') + '" data-nav="locality" data-place="' + esc(countrySlug(c[0])) + '">' + name + '</a>';
      h += '<li><span class="locality-powo__rank">' + rank + '</span><span class="locality-powo__name">' + name + '</span><span class="locality-powo__n">' + esc(T('locality_powo_n').replace('{n}', c[2])) + '</span></li>';
    });
    h += '</ol>'
      + '<p class="locality-powo__total">' + esc(T('locality_powo_total').replace('{n}', POWO_TOTAL.toLocaleString('en-US'))) + '</p>'
      + '<h3>' + esc(T('locality_powo_read_title')) + '</h3>'
      + '<p>' + T('locality_powo_read1') + '</p>'
      + '<p>' + T('locality_powo_read2') + '</p>'
      + '<p>' + T('locality_powo_read3') + '</p>'
      + '<p class="locality-powo__src">' + T('locality_powo_source') + '</p>'
      + '</section>';
    return h;
  }
  // the map goes in once its table is read; not when another place was opened, or the page drawn again, meanwhile
  function placeMap(slug, put) {
    if (!aoNew()) return;
    var go = function () { if ((_placeSlug ? decodeURIComponent(_placeSlug) : '') === slug && !document.getElementById('locality-map')) put(); };
    if (_spMaps) go(); else loadSpMaps().then(function (j) { if (j) go(); });
  }
  // under 「分布にこの国を含む」: the names whose record in this country is noted (range_notes), e.g. one cultivated plant
  function rangeNotesLine(g) {
    var lines = g.rangeItems.map(function (d) {
      var n = rangeNoteFor(d.rangeNotes, g.key);
      if (!n) return '';
      var t = esc(rangeNoteText(n));
      if (clean(n.url) && /^https:\/\//.test(n.url)) t = '<a href="' + esc(n.url) + '" target="_blank" rel="noopener">' + t + '</a>';
      return '<li>' + window.italicizeSciNames(esc(d.displayName)) + esc(lang() === 'en' ? ': ' : '：') + esc(T('locality_range_note_lead')) + t + '</li>';
    }).filter(Boolean);
    return lines.length ? '<ul class="locality-range-notes">' + lines.join('') + '</ul>' : '';
  }
  function renderLocalityPageInner() {
    var body = document.getElementById('locality-body');
    var title = document.getElementById('locality-title');
    var crumbName = document.getElementById('locality-crumb-name');
    var crumbSep = document.getElementById('locality-crumb-sep');
    if (!body) return;
    var nl = _aoPP.locality = aoNew();
    var all = collectAll();
    var groups = placeGroups(all);
    var slug = _placeSlug ? decodeURIComponent(_placeSlug) : '';
    if (!slug) {
      if (title) title.textContent = T('locality_title');
      if (crumbName) crumbName.textContent = '';
      if (crumbSep) crumbSep.classList.add('d-none');
      var html = '<p class="people__intro">' + esc(T('locality_intro')) + '</p><div class="people__grid"><div class="people__group"><ul class="people__list">';
      groups.forEach(function (g) {
        var meta = T('locality_count').replace('{n}', g.count).replace('{a}', g.typeItems.length).replace('{b}', g.rangeItems.length);
        // the new look: the country, under it 「タイプ産地 6 · 分布 13」 small, and the count as a chip on the right
        if (nl) html += '<li><a href="' + esc(base + 'locality/' + encodeURIComponent(countrySlug(g.key)) + '/') + '" data-nav="locality" data-place="' + esc(countrySlug(g.key)) + '">' + esc(countryLabel(g.key)) + '<span class="ao-place__sub">' + esc(T('locality_count_short').replace('{a}', g.typeItems.length).replace('{b}', g.rangeItems.length)) + '</span></a><span class="num" title="' + esc(meta) + '">' + g.count + '<span class="visually-hidden">' + esc(L(' 種', ' species')) + '</span></span></li>';
        else html += '<li><a href="' + esc(base + 'locality/' + encodeURIComponent(countrySlug(g.key)) + '/') + '" data-nav="locality" data-place="' + esc(countrySlug(g.key)) + '">' + esc(countryLabel(g.key)) + '</a><span class="num">' + esc(meta) + '</span></li>';
      });
      body.innerHTML = html + '</ul></div></div>' + powoCountriesHtml(groups);
      placeMap(slug, function () { var at = body.querySelector('.people__intro'), h = indexMapHtml(); if (at && h) at.insertAdjacentHTML('afterend', h + '<p class="ao-toclimate"><a href="' + esc(base + 'climate/') + '" data-nav="climate">' + esc(L('現地の気候を国ごとに見る', 'Climate in the wild, by country')) + '</a></p>'); });
      return;
    }
    var g = groups.filter(function (x) { return countrySlug(x.key) === slug; })[0];
    if (!g) { if (title) title.textContent = slug; body.innerHTML = '<p class="empty-state">' + esc(T('locality_none')) + '</p>'; return; }
    var name = countryLabel(g.key);
    if (title) title.textContent = T('locality_page_title').replace('{country}', name);
    if (crumbName) crumbName.textContent = name;
    if (crumbSep) crumbSep.classList.remove('d-none');
    var items = g.typeItems.concat(g.rangeItems);
    var years = items.map(function (d) { return d.pubYear; }).filter(Boolean);
    var authors = {};
    items.forEach(function (d) { splitPeople(d.author).forEach(function (p) { authors[p] = (authors[p] || 0) + 1; }); });
    var topAuthors = Object.keys(authors).sort(function (a, b) { return authors[b] - authors[a]; }).slice(0, 4);
    var facts = '<dl class="people__facts">';
    facts += '<div><dt>' + esc(T('locality_species')) + '</dt><dd>' + esc(T('locality_count').replace('{n}', g.count).replace('{a}', g.typeItems.length).replace('{b}', g.rangeItems.length)) + '</dd></div>';
    if (years.length) facts += '<div><dt>' + esc(T('ledger_years')) + '</dt><dd class="num">' + Math.min.apply(null, years) + (years.length > 1 ? '–' + Math.max.apply(null, years) : '') + '</dd></div>';
    if (topAuthors.length) facts += '<div><dt>' + esc(T('role_author')) + '</dt><dd>' + topAuthors.map(function (p) { return linkPeople(p); }).join(', ') + '</dd></div>';
    facts += '</dl>';
    var byYear = function (list) { return list.slice().sort(function (a, b) { return (a.pubYear || 9999) - (b.pubYear || 9999) || a.displayName.localeCompare(b.displayName); }); };
    body.innerHTML = facts
      + (g.typeItems.length ? '<h2 class="section-title"><span>' + esc(T('locality_group_type')) + '</span></h2><div id="locality-ledger"></div>' : '')
      + (g.rangeItems.length ? '<h2 class="section-title"><span>' + esc(T('locality_group_range')) + '</span></h2><div id="locality-ledger-range"></div>' + rangeNotesLine(g) : '')
      + '<section class="tool-context" id="locality-tools" aria-label="道具">' + (window._toolsOpen ? toolContextHtml('locality') : '') + '</section>';
    placeMap(slug, function () { var at = body.querySelector('.people__facts'), h = countryMapHtml(g.key, all); if (at && h) at.insertAdjacentHTML('afterend', h + climateLink(g.key)); });
    if (typeof window.loadCultivarThumbnails === 'function') window.loadCultivarThumbnails();
    if (g.typeItems.length) window.renderEntriesLedger(document.getElementById('locality-ledger'), toLedgerItems(byYear(g.typeItems)), {}, { noCountry: true, cards: true });
    if (g.rangeItems.length) window.renderEntriesLedger(document.getElementById('locality-ledger-range'), toLedgerItems(byYear(g.rangeItems)), {}, { cards: true });
    if (typeof updateMeta === 'function') {
      setTimeout(function () {
        updateMeta({ title: T('locality_page_title').replace('{country}', name) + ' ' + g.count + '種（' + T('locality_count_short').replace('{a}', g.typeItems.length).replace('{b}', g.rangeItems.length) + '） | Aroid Origins',
          description: T('locality_meta_desc').replace('{country}', name) + byYear(items).slice(0, 6).map(function (d) { return d.shownName; }).join('、'), path: 'locality/' + encodeURIComponent(countrySlug(g.key)) + '/' });
      }, 0);
    }
  }
  window.renderLocalityPage = function (slug) {
    _placeSlug = slug || '';
    var body = document.getElementById('locality-body');
    if (body && !window._dataFullyLoaded) body.innerHTML = '<div class="loading-text p-xl">…</div>';
    waitForData(function () { if (document.getElementById('page-locality').classList.contains('active')) renderLocalityPageInner(); });
  };

  window.renderPeoplePage = function (slug) {
    _peopleSlug = slug || '';
    var body = document.getElementById('people-body');
    aoTitleBack('people-title', 'people-body');
    if (body && !window._dataFullyLoaded) body.innerHTML = '<div class="loading-text p-xl">…</div>';
    waitForData(function () { if (document.getElementById('page-people').classList.contains('active')) renderPeoplePageInner(); });
  };

  // whole-name match after setting aside quotes, case, hyphens/underscores/extra spaces and width; also the aliases
  function looseKey(s) {
    s = String(s || '');
    if (s.normalize) s = s.normalize('NFKC');
    return s.toLowerCase().replace(/['"‘’“”]/g, '').replace(/[-_\s]+/g, ' ').trim();
  }
  function resolveLooseName(displayName, store) {
    var want = looseKey(displayName);
    var genus = displayName.split(' ')[0];
    var wantRest = looseKey(displayName.slice(genus.length + 1));
    if (!want) return null;
    var hits = [];
    Object.keys(store).forEach(function (k) {
      if (k.indexOf(' [Seedling]') !== -1 || store[k]._isPrivate) return;
      if (looseKey(k.split(' ')[0]) !== looseKey(genus)) return;
      var names = [k].concat((store[k]._aliases || []).map(function (a) { return a; }));
      var ok = names.some(function (n) { return looseKey(n) === want || looseKey(n) === wantRest; });
      if (ok && hits.indexOf(k) === -1) hits.push(k);
    });
    return hits.length === 1 ? hits[0] : null;
  }
  function renderDetail() {
    if (!_detailArgs) return;
    var displayName = _detailArgs[0];
    var h1 = document.querySelector('#page-cultivar h1');
    if (!h1 || h1Key(h1).trim() !== displayName) return; // page moved on
    var all = collectAll();
    var store = window.cultivarData || (typeof cultivarData !== 'undefined' ? cultivarData : {});
    var key = _detailArgs[4] || displayName;
    var entry = store[key] || store[displayName] || store[displayName + ' [Seedling]'] || _detailArgs[1];
    if (!entry && window._dataFullyLoaded) {
      // a link that lost its quotes, changed case, used hyphens or a katakana alias: if exactly one entry matches
      // once those are set aside, show it under its own URL; never a partial match (BOARD 10-07b T76)
      var hit = resolveLooseName(displayName, store);
      if (hit && typeof window.updateCultivarDetail === 'function') {
        var hd = describe(hit, store[hit], store[hit]._type);
        try { history.replaceState(history.state, '', hd.href); } catch (e) { /* ignore */ }
        window.updateCultivarDetail(hit);
        return;
      }
    }
    if (!entry) { if (window._dataFullyLoaded) renderUnrecorded(displayName); return; }
    // people links fold aliases ("Jay Vannini" -> Vannini) once the authority table is in: draw again then
    if (!_authority) loadAuthority(function () { renderDetail(); });
    setUnrecorded(false);
    var d = describe(key in store ? key : (store[displayName] ? displayName : (store[displayName + ' [Seedling]'] ? displayName + ' [Seedling]' : key)), entry, entry._type || _detailArgs[2]);
    window._seedlingSowing = d.type === 'seedling' ? d.sowing : '';
    renderSpecimen(d, all);
    if (LABEL) { window._labelLast = { d: d, all: all }; renderLabelExtras(d, all); renderSpeciesMap(d); }
    if (window.settleStaticEntry) setTimeout(window.settleStaticEntry, 0);
    _labelEntry = d.type === 'seedling' ? null : d;
    // 「この品種を親に実生を記録」: the seedling form opens with this name as the mother
    var sdl = document.getElementById('detail-add-seedling');
    if (sdl) {
      sdl.setAttribute('data-prefill-parent', d.isIndividual ? d.displayName.replace(/\s+\([^)]*\)$/, '') : d.displayName);
      sdl.classList.toggle('d-none', d.type === 'seedling');
      var sdlKey = d.isIndividual ? 'detail_add_seedling_plant' : (d.type === 'species' ? 'detail_add_seedling_species' : 'detail_add_seedling');
      sdl.setAttribute('data-i18n', sdlKey); sdl.textContent = T(sdlKey);
    }
    var plb = document.getElementById('detail-print-label');
    if (plb) plb.classList.toggle('d-none', d.type === 'seedling');
    var cpi = document.getElementById('detail-copy-individual');
    if (cpi) cpi.classList.toggle('d-none', !d.isIndividual);
    renderRelated(d, all);
    renderNameNote(d);
    renderRecordHeadNotes(d, all);
    renderArticlesFor(d);
    renderIndividuals(d, all);
    // 個人の株ページ (12-19, plants.js): 「みんなの株」, admin only during the trial
    if (window.aoPlants) { try { window.aoPlants.drawEntrySection(d.fullName); } catch (e) { console.warn(e); } }
    renderGateNote(d);
    renderShareBand(d, entry);
    renderColophonLine(d, entry);
    renderShops(d);
    renderToolContext(d);
    var pi = window._postIntent;
    if (pi && Date.now() - pi.at < 5 * 60000) {
      window._postIntent = null;
      window._aoHoldReload = Date.now() + 3000; // no version reload until the sheet below has opened (sw-register.js)
      setTimeout(function () {
        // the file picker only opens from a tap: iPhone Safari ignored this click 700ms after the name was chosen,
        // so nothing opened (11-28). The notice carries the button, as after a login (resumeLoginIntent)
        if (pi.act === 'photo') {
          var pb = document.getElementById('detail-add-photo-btn');
          if (pb && pb.style.display !== 'none') showToast('このページに写真を載せます', false, { sticky: true, action: { label: '写真を選ぶ', fn: function () { pb.click(); } } });
        }
        else if (d.type === 'species' && !d.isIndividual) { var ib = document.getElementById('detail-add-individual'); if (ib) ib.click(); }
        else showToast(T('post_intent_species_only'), true);
      }, 700);
    }
    if (window.refreshPrivateButton) window.refreshPrivateButton(entry);
    var pnote = document.getElementById("detail-private-note");
    if (pnote) pnote.classList.toggle("d-none", !entry._isPrivate || !!(window._currentUser && entry._userId === window._currentUser.id));
  }
  function setUnrecorded(on) {
    var page = document.getElementById('page-cultivar');
    if (page) page.classList.toggle('is-unrecorded', !!on);
    var sheet = document.getElementById('detail-unrecorded');
    if (sheet && !on) { sheet.classList.add('d-none'); sheet.innerHTML = ''; }
  }
  /* a name that is not in the archive: one plain sheet, never a made-up species page */
  function renderUnrecorded(displayName) {
    var sheet = document.getElementById('detail-unrecorded');
    if (!sheet) return;
    setUnrecorded(true);
    if (window.releaseStaticEntry) window.releaseStaticEntry();
    var std = document.getElementById('detail-standard');
    if (std) std.textContent = '';
    var uh = document.querySelector('#page-cultivar h1');
    if (uh) uh.textContent = displayName; // roman: not a recorded name
    sheet.innerHTML = '<div class="sheet sheet--search"><p class="sheet__title">' + esc(T('unrecorded_title')) + '</p>'
      + '<p class="sheet__note">' + esc(T('unrecorded_note')) + '</p>'
      + '<p class="sheet__actions mono"><a class="sheet__cta" href="' + esc(base + 'search?q=' + encodeURIComponent(displayName)) + '">' + esc(T('unrecorded_search')) + '</a>'
      + '<a class="sheet__cta" href="' + esc(base + 'anthurium') + '" data-nav="genus" data-genus="Anthurium">' + esc(T('unrecorded_ledger')) + '</a></p></div>';
    sheet.classList.remove('d-none');
    var robots = document.querySelector('meta[name="robots"]');
    if (robots) robots.setAttribute('content', 'noindex, follow');
    document.title = displayName + ' — ' + T('unrecorded_title') + ' - Aroid Origins';
  }
  window.onCultivarDetailRendered = function (displayName, cData, type, genusName, cultivarName) {
    _detailArgs = [displayName, cData, type, genusName, cultivarName];
    setUnrecorded(false);
    var spec = document.getElementById('specimen-label');
    var section = document.getElementById('related-section');
    if (spec) spec.innerHTML = '';
    if (section) section.classList.add('d-none');
    waitForData(renderDetail);
  };

  /* ============================================================
     HOW A NAME IS WRITTEN (owner's check of name forms, 11-27)
     One reader for the label box and the name fields, so both read a name the same way. The text comes with the
     genus already taken off. Author names (Linden & André, (Schott) Engl.) are dropped: they say who described the
     name, not which plant it is. 「nov.」 / 「ined.」 mean the name is not published yet: the name is kept and the
     scientific-name list is not asked. A forma (f. alba) is read as its species. 「spp.」 is several species at once.
     ============================================================ */
  var AUTHOR_KNOWN = /^(schott|croat|engl|sodiro|linden|andr[eé]|krause|matuda|standl|kunth|lindl|poepp|bunting|madison|mayo|carlsen|sheffer|baker|hook|regel|mast|hemsl|rusby|jacq|vell|sakur|haager|boyce|nicolson|ridl|hett|lingan|grayum|mora|hoff|cuatrec|steyerm|marchal|kurz|liebm)/i;
  var AUTHOR_WORD = "[A-ZÀ-Þ][A-Za-zÀ-ÿ.'’-]*";
  var AUTHOR_ONE = AUTHOR_WORD + '(?:\\s+' + AUTHOR_WORD + ')?';
  var AUTHOR_LIST = AUTHOR_ONE + '(?:\\s*(?:&|,|\\bex\\b|\\bet\\b)\\s*' + AUTHOR_ONE + ')*';
  var AUTHOR_RE = new RegExp('^(?:\\(' + AUTHOR_LIST + '\\)\\s*)?' + AUTHOR_LIST + '$');
  // true when the words read as who described the name, not as a plant's own name
  function isAuthors(v) {
    v = String(v || '').trim();
    if (!v || !AUTHOR_RE.test(v)) return false;
    return /&|\bex\b|\bet\b|^\(|[A-Za-z]\.(?:\s|$|[A-Z])/.test(v) || AUTHOR_KNOWN.test(v.replace(/^\(/, ''));
  }
  function readName(raw) {
    var s = String(raw || '').replace(/\s+/g, ' ').trim(), m, out = {};
    if (s.length < 2) return null;
    if (/^spp\.?(?:\s|$)/i.test(s) || /\sspp\.?$/i.test(s)) return { spp: true };
    if (/\s[x×]\s/i.test(s)) return { cross: true };
    // 「sp. nov.」 / 「X nov.」 / 「X sp. ined.」: not published yet
    if ((m = /(?:^|\s+)(?:(sp)\.?\s*)?(nov|ined)\.?\s*$/i.exec(s))) {
      out.unpub = (m[2] || '').toLowerCase() + '.';
      s = s.slice(0, m.index).trim();
      if (!s) { if (m[1]) { out.q = 'sp'; out.extra = ''; return out; } return null; }
    }
    if ((m = /^(sp|aff|cf)\.?(?:\s+(.*))?$/i.exec(s))) {
      var q = m[1].toLowerCase(), rest = (m[2] || '').trim();
      out.q = q;
      if (q === 'sp') {
        var nv = /^(nov|ined)\.?(?:\s+|$)/i.exec(rest);
        if (nv) { out.unpub = nv[1].toLowerCase() + '.'; rest = rest.slice(nv[0].length); }
        out.extra = rest.replace(/^["']+|["']+$/g, '');
        return out;
      }
      var w = /^([a-z][a-z-]*)\s*(.*)$/i.exec(rest) || ['', '', ''];
      out.epithet = w[1].toLowerCase();
      var tail = w[2].trim();
      if (isAuthors(tail)) { out.authors = tail; tail = ''; }
      out.extra = tail.replace(/^["']+|["']+$/g, '');
      return out;
    }
    // subspecies, variety, forma: authors may stand after the species and after the lower name
    if ((m = /^([a-z][a-z-]+)\s+(?:(.+?)\s+)?(var|ssp|subsp|f|forma)\.?\s+([a-z][a-z-]+)(?:\s+(.+))?$/.exec(s)) && (!m[2] || isAuthors(m[2])) && (!m[5] || isAuthors(m[5]))) {
      out.epithet = m[1];
      var a = [m[2], m[5]].filter(Boolean).join(' / ');
      if (a) out.authors = a;
      var rk = m[3].toLowerCase();
      if (rk === 'f' || rk === 'forma') { out.q = ''; out.forma = m[4]; return out; }
      out.q = rk === 'var' ? 'var' : 'ssp';
      out.infra = m[4];
      return out;
    }
    if ((m = /^([a-z][a-z-]+)\s+(.+)$/.exec(s))) {
      var r2 = m[2].trim();
      var qd = /^"([^"]+)"?$/.exec(r2);
      if (qd) { out.q = ''; out.epithet = m[1]; out.extra = qd[1]; return out; }
      if (isAuthors(r2)) { out.q = ''; out.epithet = m[1]; out.authors = r2; return out; }
      if (/^['A-Z0-9#]/.test(r2)) { out.clone = true; out.epithet = m[1]; out.cultivar = r2.replace(/^['"]+|['"]+$/g, ''); return out; }
    }
    if (/^[a-z][a-z-]+$/.test(s)) { out.q = ''; out.epithet = s; return out; }
    if (out.unpub) return null;
    return { other: true, cultivar: s.replace(/^['"]+|['"]+$/g, '') };
  }
  window.aoReadName = readName;
  window.aoIsAuthors = isAuthors;

  /* ============================================================
     CONTRIBUTION FORM: split name builder (BOARD §3 notation rules)
     Composes the registered name from epithet / qualifier / cultivar
     name / locality or label, and writes it into #cultivar-name-input
     so the existing duplicate check, AI autofill and submit code keep working.
     ============================================================ */
  (function nameBuilder() {
    var $ = function (id) { return document.getElementById(id); };
    var result = $('cultivar-name-input');
    if (!result || !$('name-builder')) return;
    var epithet = $('nb-epithet'), extra = $('nb-extra'), cultivarName = $('nb-cultivar'), seedLabel = $('nb-seedlabel');
    var epithetLabel = $('nb-epithet-label'), extraLabel = $('nb-extra-label'), cultivarLabel = $('nb-cultivar-label');
    // the lower name (subspecies / variety) has its own field (11-27)
    var infra = $('nb-infra'), partsBox = $('nb-parts'), infraLabel = $('nb-infra-label');
    // 見本から選ぶ (owner, 11-27): the example nearest the label is picked, and the fields are laid out as that name
    var nbBox = $('name-builder'), pickBox = $('nb-pick'), chosenBox = $('nb-chosen'), chosenName = $('nb-chosen-name');
    var curTile = null, pickOpen = false, locAdded = false;
    var seeded = false; // true right after edit-mode prefill: keep the stored name until the user edits
    // 名前なし (11-29, Yuta): an sp. bought with no locality or label gets a site-wide number, "sp. #12". The number is
    // taken from the database (claim_sp_number) when the box is ticked by a signed-in person, kept for this visit,
    // and used once; an edit keeps the number the name already has
    var namelessBox = $('nb-nameless'), namelessRow = $('sp-nameless-row'), numTok = $('nb-tok-num'), keepNum = '', claiming = false;
    function claimedNum() { try { return sessionStorage.getItem('ao_sp_num') || ''; } catch (e) { return window._aoSpNum || ''; } }
    function setClaimed(v) { try { if (v) sessionStorage.setItem('ao_sp_num', v); else sessionStorage.removeItem('ao_sp_num'); } catch (e) {} window._aoSpNum = v || ''; }
    function nameless() { return !!(namelessBox && namelessBox.checked && currentType() === 'species' && qualifier() === 'sp'); }
    function spNum() { return keepNum || claimedNum(); }
    function claimNum() {
      if (keepNum || claimedNum() || claiming || !window._currentUser || !window._supabaseClient) return;
      claiming = true;
      window._supabaseClient.rpc('claim_sp_number').then(function (r) {
        claiming = false;
        var n = r && r.data && r.data.success && r.data.number;
        if (n) { setClaimed('#' + n); compose(); syncTpl(); }
        else if (r && r.data && r.data.error && typeof showToast === 'function') showToast(r.data.error, true);
      }, function () { claiming = false; });
    }
    window.spNamelessClaim = claimNum;
    window.spNamelessState = function () { return { on: nameless(), num: spNum(), editing: !!keepNum }; };
    window.spNamelessUsed = function (fullName) { var n = claimedNum(); if (n && String(fullName || '').slice(-n.length - 1) === ' ' + n) setClaimed(''); };
    // a blank that takes the focus by itself stays on screen (owner, 11-27: on a phone the page sometimes jumped
    // past the field when the keyboard came up). The picker folds away above the field, the top bar steps aside
    // and the keyboard takes half the screen, each at its own moment, so the field is put back in the visible
    // part of the screen until they have all happened
    function nbFocus(el) {
      if (!el) return;
      try { el.focus({ preventScroll: true }); } catch (x) { el.focus(); }
      var vv = window.visualViewport, t0 = Date.now(), raf = 0;
      function place() {
        raf = 0;
        if (document.activeElement !== el) return done();
        var box = (el.closest && el.closest('.nb-slot')) || el, r = box.getBoundingClientRect();
        if (!r.height) return;
        var top = vv ? vv.offsetTop : 0, h = vv ? vv.height : window.innerHeight;
        if (r.top < top + 8 || r.bottom > top + h - 8) window.scrollBy(0, r.top - (top + Math.max(8, h * 0.25)));
      }
      function soon() { if (!raf) raf = requestAnimationFrame(place); if (Date.now() - t0 > 1200) done(); }
      function done() { if (vv) { vv.removeEventListener('resize', soon); vv.removeEventListener('scroll', soon); } clearInterval(iv); }
      if (vv) { vv.addEventListener('resize', soon); vv.addEventListener('scroll', soon); }
      var iv = setInterval(soon, 150);
      soon();
    }

    function currentType() {
      var r = document.querySelector('#page-contribute input[name="cultivar-type"]:checked');
      return r ? r.value : 'species';
    }
    function qualifier() {
      var a = document.querySelector('#species-subcategory .chip.active');
      var q = a ? a.getAttribute('data-subcategory') : 'species';
      return q === 'species' ? '' : q;
    }
    function quoteD(v) { v = clean(v).replace(/^["“”]+|["“”]+$/g, ''); return v ? '"' + v + '"' : ''; }
    // full-width letters and curly quotes are put right without asking (board 17 T218); capitals are only suggested
    function plain(v) { v = clean(v); try { v = v.normalize('NFKC'); } catch (e) {} return v.replace(/[‘’]/g, "'").replace(/[“”]/g, '"'); }
    function quoteS(v) { v = plain(v).replace(/^['‘’]+|['‘’]+$/g, ''); return v ? "'" + v + "'" : ''; }
    function stripGenus(v) {
      var g = ($('contribute-genus-select') || {}).value || '';
      v = clean(v);
      if (g && v.toLowerCase().indexOf(g.toLowerCase() + ' ') === 0) v = v.slice(g.length + 1);
      return v;
    }
    // 「A × B」 written in the Hybrid / 不明 name field (owner, 11-27: with or without quotes, and x / X with a space
    // on each side). The name stays the cross; each parent takes quotes only when it is a cultivar's name, not a species'
    function crossParent(v) {
      v = stripGenus(plain(v)).replace(/^[A-Z]\.\s+(?=[a-z])/, '');
      if (!v) return '';
      if (/['"]/.test(v)) return v;
      if (/^[a-z][a-z-]*$/.test(v) || /^(sp|aff|cf)\.(\s|$)/.test(v) || /^[a-z][a-z-]*\s+(aff|cf)\.\s/.test(v) || /^[a-z][a-z-]*\s+(var|ssp|subsp|f)\.\s+[a-z][a-z-]*$/.test(v)) return v;
      return quoteS(v);
    }
    function crossParts(v) {
      var parts = plain(v).split(/\s*[×✕✖]\s*|\s+[xX]\s+/);
      if (parts.length !== 2) return null;
      var a = crossParent(parts[0]), b = crossParent(parts[1]);
      return a && b ? [a, b] : null;
    }
    window.aoCrossParts = crossParts;
    function compose() {
      var type = currentType();
      var name = '', parts = null;
      if (type === 'species') {
        var q = qualifier(), ep = plain(epithet.value).toLowerCase().replace(/\s+/g, ''), ex = plain(extra.value);
        var inf = infra ? plain(infra.value).toLowerCase().replace(/\s+/g, '') : '';
        if (q === 'sp' && nameless()) { name = spNum() ? 'sp. ' + spNum() : 'sp.'; parts = [['sp.', 'sure_sp'], [spNum(), 'num']]; }
        else if (q === 'sp') { name = joinParts2(['sp.', quoteD(ex)]); parts = [['sp.', 'sure_sp'], [quoteD(ex), 'loc_sp']]; }
        else if (q === 'aff' || q === 'cf') { name = ep ? joinParts2([q + '. ' + ep, quoteD(ex)]) : ''; parts = [[q + '.', 'sure_' + q], [ep, q === 'aff' ? 'ep_near' : 'ep'], [quoteD(ex), 'loc']]; }
        else if (q === 'ssp' || q === 'var') { name = ep ? joinParts2([ep, inf ? q + '. ' + inf : '', quoteD(ex)]) : ''; parts = [[ep, 'ep'], [inf ? q + '.' : '', 'rank_' + q], [inf, 'infra_' + q], [quoteD(ex), 'loc']]; }
        else { name = joinParts2([ep, quoteD(ex)]); parts = [[ep, 'ep'], [quoteD(ex), 'loc']]; }
      } else if (type === 'clone') {
        var par2 = (document.querySelector('#page-contribute input[name="cultivar-parentage"]:checked') || {}).value || 'species';
        var cn = quoteS(cultivarName.value), ep2 = par2 === 'species' ? clean(epithet.value).toLowerCase().replace(/\s+/g, '') : '';   // the epithet field is hidden for a Hybrid / 不明 Clone
        name = cn ? joinParts2([ep2, cn]) : '';
        parts = [[ep2, 'ep'], [cn, par2 === 'species' ? 'clone_sp' : 'clone']];
      } else if (type === 'hybrid') {
        var cx = crossParts(cultivarName.value);   // a cross written as the name stays the cross (11-27)
        name = cx ? cx[0] + ' × ' + cx[1] : quoteS(cultivarName.value);
        parts = cx ? [[cx[0], 'mother'], ['×', 'cross'], [cx[1], 'father']] : [[name, 'cv']];
      } else if (type === 'seedling') {
        var box = $('seedling-formula-inputs');
        var inputs = box ? box.querySelectorAll('input') : [];
        var unknown = $('seedling-formula-unknown');
        var a = inputs[0] ? stripGenus(inputs[0].value) : '', b = inputs[1] ? stripGenus(inputs[1].value) : '';
        var lab = quoteS(seedLabel.value); // numbers/labels take single quotes (owner decision 2026-09-07)
        if (unknown && unknown.checked) name = lab;
        // owner 12-20: a self is written 'Angels dream' self (no ×)
        else if (a && b) name = joinParts2([/^['"]?self['"]?$/i.test(b.trim()) ? a + ' self' : a + ' × ' + b, lab]);
        else name = '';
      }
      result.value = name;
      drawParts(name ? parts : null);
      syncTpl();
      result.dispatchEvent(new Event('input', { bubbles: true }));
    }
    // the registered name drawn part by part, each with a word under it saying what it is (11-27): 「cf.」 reads as
    // 「たぶんこの種」, the quotes as 「産地・呼び名」, so the person sees why the name is written the way it is
    var PART_WORDS = {
      genus: ['属', 'genus'], ep: ['種小名', 'species'], ep_near: ['近い種', 'nearest species'],
      sure_cf: ['たぶんこの種', 'probably this species'], sure_aff: ['近い別の種', 'near, but another species'], sure_sp: ['種が未確定', 'species not known'],
      rank_var: ['変種', 'variety'], rank_ssp: ['亜種', 'subspecies'], infra_var: ['変種名', 'variety name'], infra_ssp: ['亜種名', 'subspecies name'],
      loc: ['産地・呼び名', 'locality / label'], loc_sp: ['産地・呼び名', 'locality / label'], num: ['番号（自動）', 'number (automatic)'],
      cv: ['品種名', 'cultivar name'], clone: ['1 株の名前', 'name of one plant'], clone_sp: ['原種Clone（ネームド個体）の名前・番号', 'plant name / number'],
      mother: ['母', 'seed parent'], father: ['父', 'pollen parent'], cross: ['', '']
    };
    function drawParts(parts) {
      if (!partsBox) return;
      var type = currentType();
      // a species is written in the laid-out form itself, so the box under it only holds the name
      if (!parts || type === 'seedling' || type === 'species') { partsBox.innerHTML = ''; return; }
      var en = lang() === 'en', g = (($('contribute-genus-select') || {}).value || '').trim();
      var list = (g ? [[g, 'genus']] : []).concat(parts).filter(function (p) { return p[0]; });
      partsBox.innerHTML = list.map(function (p) {
        var w = PART_WORDS[p[1]] || ['', ''], word = en ? w[1] : w[0];
        var it = p[1] === 'genus' || p[1] === 'ep' || p[1] === 'ep_near' || /^infra_/.test(p[1]);
        return '<span class="nb-part nb-part--' + p[1].split('_')[0] + '"><span class="nb-part__t' + (it ? ' nb-part__t--it' : '') + '">' + esc(p[0]) + '</span>' + (word ? '<span class="nb-part__w">' + esc(word) + '</span>' : '') + '</span>';
      }).join('');
    }
    function joinParts2(parts) { return parts.filter(Boolean).join(' '); }

    function refreshVisibility() {
      var type = currentType(), q = qualifier();
      var pg0 = $('page-contribute'), par = (document.querySelector('#page-contribute input[name="cultivar-parentage"]:checked') || {}).value || 'species';
      if (pg0) pg0.setAttribute('data-parentage', par);
      document.querySelectorAll('#name-builder [data-for]').forEach(function (el) {
        var ok = el.getAttribute('data-for').split(' ').indexOf(type) !== -1;
        if (el.id === 'nb-epithet-row' && type === 'species' && q === 'sp') ok = false;
        // the lower name is asked only for a variety or subspecies, and the locality only once it is part of the form
        if (el.id === 'nb-infra-row' && type === 'species' && q !== 'var' && q !== 'ssp') ok = false;
        if (el.id === 'nb-extra-row' && type === 'species' && !locOpen(tileNow())) ok = false;
        if (el.id === 'nb-extra-row' && nameless()) ok = false;
        // a Hybrid or 不明 Clone has no species epithet (owner, 11-27): only 原種 + Clone asks it
        if (el.id === 'nb-epithet-row' && type === 'clone' && par !== 'species') ok = false;
        el.hidden = !ok;
      });
      // 原種 + Clone (a numbered plant of a species): the epithet is asked first and may be left blank; the clone's
      // name or number comes second (owner, 11-27). Hybrid / 不明 + Clone keep the clone's name first (CSS).
      var spClone = type === 'clone' && par === 'species';
      var near = type === 'species' && q === 'aff';
      if (epithetLabel) epithetLabel.textContent = spClone ? T('nb_epithet_species_clone') : type === 'clone' ? T('nb_epithet_optional') : near ? T('nb_epithet_near') : T('nb_epithet');
      if (epithet) epithet.placeholder = spClone ? '例: papillilaminum' : q === 'cf' ? '例: luxurians' : q === 'aff' ? '例: besseae' : '例: crystallinum';
      // the second field is always the locality now; the lower name has its own field (11-27)
      if (extraLabel) extraLabel.textContent = q === 'sp' ? T('nb_extra_sp') : T('nb_extra_locality');
      if (extra) extra.placeholder = '例: Peru';
      if (infraLabel) infraLabel.textContent = q === 'ssp' ? (lang() === 'en' ? 'Subspecies name' : '亜種名') : (lang() === 'en' ? 'Variety name' : '変種名');
      syncTpl();
      if (cultivarLabel) cultivarLabel.textContent = type === 'hybrid' ? T('nb_hybrid_name') : spClone ? T('nb_clone_name_species') : T('nb_clone_name');
      // the example matches the kind: 'Dark Mama' is a Hybrid, 'Fort Sherman' a numbered papillilaminum,
      // 'Ace of Spades' an 不明・Clone, 'King of Spades' a Hybrid・Clone
      if (cultivarName) cultivarName.placeholder = (type === 'hybrid' ? '例: Dark Mama' : spClone ? '例: Fort Sherman' : par === 'unknown' ? '例: Ace of Spades' : '例: King of Spades') + '（引用符は不要）';
      // the kind decides which field comes first (CSS), and what the chosen chip means is said under the chips
      var pg = $('page-contribute'); if (pg) { pg.setAttribute('data-ctype', type); pg.setAttribute('data-cpar', par || ''); }
      var help = $('subcat-help');
      // what the chosen answer means, and how it is written (the plain words are the choice; the Latin follows)
      if (help) help.textContent = (lang() === 'en' ? {
        cf: 'You think it is this species but have not confirmed it. The name takes "cf." in front.',
        aff: 'It looks like a known species but is thought to be another one. The name takes "aff." in front.',
        sp: 'The species is not known. It is written "sp." and told apart by a locality or label. With neither, tick "No name".'
      } : {
        cf: 'その種だと思うが、まだ確かめていない株。名前の前に「cf.」がつきます。',
        aff: '似ている種はあるが、別の種と考えられる株。名前の前に「aff.」がつきます。',
        sp: '種が決まっていない株。「sp.」と書き、産地か呼び名で区別します。どちらも分からなければ「名前なし」に。'
      })[q] || '';
      if (help && q === 'sp' && nameless()) help.textContent = lang() === 'en'
        ? 'A plant with no name gets a number when it is posted (#12, #13…), so each one has its own page, however many sp. there are.'
        : '名前なしの株には、投稿すると番号が自動でつきます（#12、#13…）。同じ sp. の株が何株あっても、別々のページになります。';
      if (namelessRow) namelessRow.hidden = !(type === 'species' && q === 'sp' && !(nbBox && nbBox.classList.contains('nb-picking')));
      if (namelessBox) namelessBox.disabled = !!result.disabled;
      var dis = !!result.disabled;
      [epithet, extra, cultivarName, seedLabel, infra].forEach(function (i) { if (i) i.disabled = dis; });
      document.querySelectorAll('#species-subcategory .chip, #species-subcategory button, #nb-tpl-more button').forEach(function (c) { c.disabled = dis; });
    }
    function onUserInput() { seeded = false; compose(); }
    // the form on screen follows the hidden chip, which drafts, edits and typed 「sp.」 / 「var.」 also set
    function chipTo(q) {
      var c = document.querySelector('#species-subcategory .chip[data-subcategory="' + (q || 'species') + '"]');
      if (c && !c.classList.contains('active')) c.click();
    }
    var TILE_Q = { species: 'species', loc: 'species', cf: 'cf', aff: 'aff', sp: 'sp', 'var': 'var' };
    var TILE_WORD = {
      species: ['学名がわかる種', 'Species with a name'], loc: ['学名と産地', 'Species and locality'],
      cf: ['たぶんこの種', 'Probably this species'], aff: ['似ているが別の種', 'Like a species, but another'],
      sp: ['学名がまだない', 'No species name yet'], 'var': ['変種・亜種', 'Variety / subspecies']
    };
    function fits(t, q) { return !!t && (TILE_Q[t] === q || (t === 'var' && q === 'ssp')); }
    // which example the form is laid out as: the one picked, or, when the chip was set another way (a draft, an edit,
    // 「sp.」 typed), the one that matches it. Nothing picked and nothing written yet: the examples are shown
    function tileNow() {
      var q = qualifier() || 'species';
      if (fits(curTile, q)) return curTile;
      var t = q === 'var' || q === 'ssp' ? 'var' : q !== 'species' ? q
        : (curTile || clean(epithet.value) || clean(extra.value)) ? 'species' : null;
      if (t) curTile = t;
      return t;
    }
    function locOpen(t) {
      if (clean(extra.value)) locAdded = true;   // a locality once written keeps its blank while it is changed
      return t === 'loc' || t === 'sp' || locAdded;
    }
    function syncTpl() {
      if (!nbBox) return;
      var type = currentType(), t = type === 'species' ? tileNow() : null, q = qualifier();
      var picking = type === 'species' && (pickOpen || !t), on = type === 'species' && !picking, en = lang() === 'en';
      nbBox.classList.toggle('nb-picking', picking);
      nbBox.classList.toggle('nb-tpl-on', on);
      if (pickBox) pickBox.hidden = !picking;
      if (chosenBox) chosenBox.hidden = !on;
      document.querySelectorAll('#nb-tiles .nb-tile').forEach(function (b) { var is = b.getAttribute('data-tile') === t; b.classList.toggle('is-on', is); b.setAttribute('aria-pressed', is ? 'true' : 'false'); });
      if (!on) return;
      if (chosenName) chosenName.textContent = (TILE_WORD[t] || ['', ''])[en ? 1 : 0];
      var g = (($('contribute-genus-select') || {}).value || '').trim();
      var tg = $('nb-tok-genus'); if (tg) { tg.hidden = !g; $('nb-tok-genus-t').textContent = g; }
      var QW = { cf: ['たぶんこの種', 'probably'], aff: ['近い別の種', 'near, another'], sp: ['学名がまだない', 'no name yet'] };
      var tq = $('nb-tok-q'); if (tq) { tq.hidden = !QW[q]; if (QW[q]) { $('nb-tok-q-t').textContent = q + '.'; $('nb-tok-q-w').textContent = QW[q][en ? 1 : 0]; } }
      var rk = q === 'var' || q === 'ssp';
      var tr = $('nb-tok-rank'); if (tr) { tr.hidden = !rk; if (rk) { $('nb-tok-rank-t').textContent = q + '.'; $('nb-tok-rank-w').textContent = q === 'var' ? (en ? 'variety' : '変種') : (en ? 'subspecies' : '亜種'); } }
      var nl = nameless(), lo = locOpen(t) && !nl;
      ['nb-tok-qo', 'nb-tok-qc'].forEach(function (id) { var el = $(id); if (el) el.hidden = !lo; });
      var al = $('nb-add-loc'); if (al) al.hidden = lo || nl;
      if (numTok) { numTok.hidden = !nl; var nt = $('nb-tok-num-t'); if (nt) nt.textContent = spNum() || '#—'; }
      var sw = $('nb-rank-swap'); if (sw) { sw.hidden = !rk; if (rk) sw.textContent = q === 'var' ? (en ? 'A subspecies? Write ssp.' : '亜種なら ssp. にする') : (en ? 'A variety? Write var.' : '変種なら var. にする'); }
    }
    document.addEventListener('click', function (e) {
      if (!e.target.closest) return;
      var tl = e.target.closest('#nb-tiles .nb-tile');
      if (tl) {
        var t = tl.getAttribute('data-tile'), q0 = qualifier();
        curTile = t; pickOpen = false; locAdded = t === 'loc';
        chipTo(t === 'var' ? (q0 === 'ssp' ? 'ssp' : 'var') : TILE_Q[t]);
        var tiles = $('nb-tiles'); if (tiles && typeof clearFieldError === 'function') clearFieldError(tiles);
        refreshVisibility(); onUserInput();
        // the typing starts in the first blank still empty
        var first = t === 'sp' ? extra : t === 'var' && clean(epithet.value) ? infra : t === 'loc' && clean(epithet.value) ? extra : epithet;
        nbFocus(first);
      } else if (e.target.closest('#nb-repick')) {
        pickOpen = true; refreshVisibility();
        var on1 = document.querySelector('#nb-tiles .nb-tile.is-on') || document.querySelector('#nb-tiles .nb-tile'); if (on1) on1.focus();
      } else if (e.target.closest('#nb-none-open')) {
        var nn = $('nb-none'), bt = e.target.closest('#nb-none-open');
        if (nn) { nn.hidden = !nn.hidden; bt.setAttribute('aria-expanded', nn.hidden ? 'false' : 'true'); }
      } else if (e.target.closest('#nb-add-loc')) {
        locAdded = true; refreshVisibility(); nbFocus(extra);
      } else if (e.target.closest('#nb-rank-swap')) {
        chipTo(qualifier() === 'ssp' ? 'var' : 'ssp'); refreshVisibility(); onUserInput();
      }
    });
    // 「aff. besseae」 or 「sp.」 typed into the epithet: the qualifier moves to its chip (board 17 T213)
    if (epithet) epithet.addEventListener('input', function () {
      if (currentType() !== 'species') return;
      // only once the word is closed by a dot or a space: 「sp」 alone is also how spectabile, splendidum, variabile
      // and affine begin, and those were being turned into a qualifier at the second letter (11-27)
      var m = /^\s*(sp|aff|cf|ssp|subsp|var)(?:\.\s*|\s+)/i.exec(epithet.value);
      if (!m) return;
      var chip = document.querySelector('#species-subcategory .chip[data-subcategory="' + (m[1].toLowerCase() === 'subsp' ? 'ssp' : m[1].toLowerCase()) + '"]');
      if (!chip) return;
      epithet.value = epithet.value.slice(m[0].length);
      chip.click();
      // sp. has no epithet: what comes next is the locality, so the typing goes on there
      // (at once, not after a pause, so a fast typist's next letters are not left behind in the epithet)
      if (chip.getAttribute('data-subcategory') === 'sp' && extra) { extra.value = epithet.value.trim() || extra.value; epithet.value = ''; refreshVisibility(); nbFocus(extra); onUserInput(); spUnpub(true); }
    });
    // 「crystallinum var.」 typed into the epithet: the rank moves to its chip, and the typing goes on in the next field (11-27)
    if (epithet) epithet.addEventListener('input', function () {
      if (currentType() !== 'species' || qualifier() === 'sp') return;
      var m = /^\s*([a-z][a-z-]+)\s+(var|ssp|subsp)\.\s*(.*)$/i.exec(epithet.value);
      if (!m) return;
      var chip = document.querySelector('#species-subcategory .chip[data-subcategory="' + (m[2].toLowerCase() === 'var' ? 'var' : 'ssp') + '"]');
      if (!chip) return;
      epithet.value = m[1].toLowerCase();
      if (!chip.classList.contains('active')) chip.click();
      refreshVisibility();   // the lower-name field is shown now, so it can take the focus
      // the focus moves at once, so the next letter typed lands in the lower-name field
      if (infra) { infra.value = m[3].trim() || infra.value; nbFocus(infra); }
      onUserInput();
    });
    // the space typed after 「var.」 or 「sp.」 lands in the next field: it is not part of the name
    if (extra) extra.addEventListener('input', function () { if (/^\s/.test(extra.value)) extra.value = extra.value.replace(/^\s+/, ''); });
    // 「sp. nov.」 typed straight into the epithet: after sp. moves to its chip, 「nov.」 would become the locality.
    // It means the species is not named yet, which sp. already says, so it is taken off with a line (11-27)
    var exTidy = null;
    function exNote(html) {
      if (!exTidy && extra) { exTidy = document.createElement('p'); exTidy.id = 'nb-extra-tidy'; exTidy.className = 'nb-tidy'; ($('nb-extra-row') || extra.parentNode).appendChild(exTidy); }
      if (exTidy) { exTidy.innerHTML = html || ''; exTidy.hidden = !html; }
    }
    function spUnpub(closedOnly) {
      if (!extra || qualifier() !== 'sp') return;
      var m = (closedOnly ? /^(nov|ined)\.\s*/i : /^(nov|ined)\.?(?:\s+|$)/i).exec(extra.value);
      if (!m) return;
      extra.value = extra.value.slice(m[0].length);
      var w = m[1].toLowerCase() + '.';
      exNote(lang() === 'en' ? '<i>sp. ' + w + '</i> means the species has no name yet, which sp. already says, so ' + w + ' is not used as the locality.'
        : '「sp. ' + w + '」は名前がまだない種という意味で、sp. と同じなので、' + w + ' は産地に入れません。');
      onUserInput();
    }
    if (extra) {
      extra.addEventListener('input', function () { if (exTidy && !exTidy.hidden && qualifier() !== 'sp') exNote(''); spUnpub(true); });
      extra.addEventListener('change', function () { spUnpub(false); });
    }
    // 「aff. besseae」 / 「sp. "Peru"」 / 「X var. Y」 written in the Hybrid / 不明 name field: that is a species' way of
    // writing, so a line under the field offers to record it as a species with the right rank, in one tap (11-27).
    // It is offered, not done by itself, because the person chose Hybrid / 不明 on purpose.
    var cvTidy = null, cvRead = null;
    function cvNote(html) {
      if (!cvTidy && cultivarName) { cvTidy = document.createElement('div'); cvTidy.id = 'nb-cultivar-tidy'; cvTidy.className = 'nb-tidy'; cultivarName.parentNode.appendChild(cvTidy); }
      // the same line is not drawn again: leaving the field (on the press of its button) runs the check once more,
      // and a redrawn button would lose that press (11-27)
      if (cvTidy && cvTidy._html !== (html || '')) { cvTidy._html = html || ''; cvTidy.innerHTML = html || ''; cvTidy.hidden = !html; }
    }
    function cvCheck() {
      cvRead = null;
      var type = currentType(), par = (document.querySelector('#page-contribute input[name="cultivar-parentage"]:checked') || {}).value || 'species';
      if (!(type === 'hybrid' || (type === 'clone' && par !== 'species')) || !window.aoReadName) { cvNote(''); return; }
      var cx = type === 'hybrid' ? crossParts(cultivarName.value) : null;
      if (cx) {
        var hb0 = document.querySelectorAll('#hybrid-formula-inputs input');
        var same = hb0.length >= 2 && hb0[0].value.trim() === cx[0] && hb0[1].value.trim() === cx[1];
        var en0 = lang() === 'en';
        cvNote(same ? (en0 ? 'The parents are in the parents fields too (seed parent ' + esc(cx[0]) + ', pollen parent ' + esc(cx[1]) + ').' : '交配親の欄にも入っています（母 ' + esc(cx[0]) + '、父 ' + esc(cx[1]) + '）。')
          : (en0 ? 'This looks like a cross. The name stays ' + esc(cx[0] + ' × ' + cx[1]) + '. <button type="button" class="namecheck__btn" data-cv-cross>Put them in the parents fields too</button>'
            : '交配式のようです。登録名はこのまま「' + esc(cx[0] + ' × ' + cx[1]) + '」になります。 <button type="button" class="namecheck__btn" data-cv-cross>交配親の欄にも入れる（母 ' + esc(cx[0]) + '、父 ' + esc(cx[1]) + '）</button>'));
        return;
      }
      var r = window.aoReadName(stripGenus(plain(cultivarName.value).replace(/^['‘’]+|['‘’]+$/g, '')));
      if (!r || !r.q || ['sp', 'aff', 'cf', 'var', 'ssp'].indexOf(r.q) === -1) { cvNote(''); return; }
      cvRead = r;
      var en = lang() === 'en', show = r.q === 'sp' ? 'sp.' + (r.extra ? ' "' + r.extra + '"' : '') : (r.q === 'aff' || r.q === 'cf') ? r.q + '. ' + r.epithet + (r.extra ? ' "' + r.extra + '"' : '') : r.epithet + ' ' + r.q + '. ' + r.infra;
      cvNote(en ? 'This is how a species is written (' + esc(r.q) + '.). <button type="button" class="namecheck__btn" data-cv-species>Record as species: ' + esc(show) + '</button>'
        : '原種（' + esc(r.q) + '.）の書き方です。 <button type="button" class="namecheck__btn" data-cv-species>原種「' + esc(show) + '」として登録する</button>');
    }
    if (cultivarName) { cultivarName.addEventListener('input', function () { clearTimeout(cultivarName._t); cultivarName._t = setTimeout(cvCheck, 500); }); cultivarName.addEventListener('change', cvCheck); }
    document.addEventListener('change', function (e) { if (e.target && /^(cultivar-type|cultivar-parentage|kind-clone-yn)$/.test(e.target.name || '')) setTimeout(cvCheck, 50); });
    // the cross's two names go into the parents fields (and the 写真と名前だけ ones); 親が不明 / 複合交配 come off
    document.addEventListener('click', function (e) {
      if (!e.target.closest || !e.target.closest('[data-cv-cross]')) return;
      var cx = crossParts(cultivarName.value); if (!cx) return;
      var hb = document.querySelectorAll('#hybrid-formula-inputs input');
      ['hybrid-formula-unknown', 'hybrid-formula-complex'].forEach(function (id) { var c = $(id); if (c && c.checked) { c.checked = false; c.dispatchEvent(new Event('change', { bubbles: true })); } });
      if (hb.length >= 2) { [0, 1].forEach(function (i) { hb[i].disabled = false; hb[i].value = cx[i]; hb[i].dispatchEvent(new Event('input', { bubbles: true })); }); }
      var qa = $('qp-a'), qb = $('qp-b'); if (qa && qb) { qa.value = cx[0]; qb.value = cx[1]; }
      cvCheck();
      if (typeof window.saveContributeDraft === 'function') window.saveContributeDraft();
    });
    document.addEventListener('click', function (e) {
      if (!e.target.closest || !e.target.closest('[data-cv-species]') || !cvRead) return;
      var r = cvRead, pg1 = $('page-contribute');
      function pick(sel) { var el = pg1 && pg1.querySelector(sel); if (el && !el.checked) { el.checked = true; el.dispatchEvent(new Event('change', { bubbles: true })); } }
      pick('input[name="cultivar-parentage"][value="species"]');
      pick('input[name="kind-clone-yn"][value="no"]');
      setTimeout(function () {
        var chip = document.querySelector('#species-subcategory .chip[data-subcategory="' + r.q + '"]');
        if (chip && !chip.classList.contains('active')) chip.click();
        setTimeout(function () {
          cultivarName.value = '';
          epithet.value = r.epithet || '';
          if (r.q === 'var' || r.q === 'ssp') { if (infra) infra.value = r.infra || ''; extra.value = ''; }
          else extra.value = r.extra || '';
          cvNote('');
          (r.epithet ? epithet : extra).dispatchEvent(new Event('input', { bubbles: true }));
        }, 30);
      }, 30);
    });
    // when the person leaves the epithet: author names, 「nov.」 and 「f. alba」 typed after it are read and set aside,
    // and a line says what was done with them, so nothing goes missing without a word (11-27)
    var tidy = null, tidying = false, asClone = null;
    document.addEventListener('click', function (e) {
      if (!e.target.closest || !e.target.closest('[data-nb-as-clone]') || !asClone) return;
      var r = asClone, pg1 = $('page-contribute'); asClone = null;
      function pick(sel) { var el = pg1 && pg1.querySelector(sel); if (el && !el.checked) { el.checked = true; el.dispatchEvent(new Event('change', { bubbles: true })); } }
      pick('input[name="cultivar-parentage"][value="species"]');
      pick('input[name="kind-clone-yn"][value="yes"]');
      setTimeout(function () {
        epithet.value = r.epithet; cultivarName.value = r.cultivar; tidyNote('');
        epithet.dispatchEvent(new Event('input', { bubbles: true }));
        cultivarName.dispatchEvent(new Event('input', { bubbles: true }));
      }, 60);
    });
    function tidyNote(html) {
      if (!tidy && epithet) { tidy = document.createElement('p'); tidy.id = 'nb-epithet-tidy'; tidy.className = 'nb-tidy'; var row0 = $('nb-epithet-row'); if (row0) row0.appendChild(tidy); }
      if (!tidy) return;
      tidy.innerHTML = html || ''; tidy.hidden = !html;
    }
    window.aoTidyNote = tidyNote;
    if (epithet) epithet.addEventListener('input', function () { if (/^\s/.test(epithet.value)) epithet.value = epithet.value.replace(/^\s+/, ''); if (!tidying && tidy && !tidy.hidden) tidyNote(''); if (epithet.getAttribute('data-unpub') && epithet.getAttribute('data-unpub') !== epithet.value.trim().toLowerCase()) epithet.removeAttribute('data-unpub'); });
    if (epithet) epithet.addEventListener('change', function () {
      var v = plain(epithet.value).trim();
      // 「sp」 alone (no dot) is not an epithet: it is the sp. chip
      if (/^sp$/i.test(v) && currentType() === 'species' && !qualifier()) {
        var spc = document.querySelector('#species-subcategory .chip[data-subcategory="sp"]');
        if (spc) { epithet.value = ''; spc.click(); setTimeout(function () { nbFocus(extra); onUserInput(); }, 0); }
        return;
      }
      if (v.indexOf(' ') === -1 || !window.aoReadName) return;
      var type = currentType(), par = (document.querySelector('#page-contribute input[name="cultivar-parentage"]:checked') || {}).value || 'species';
      if (type !== 'species' && !(type === 'clone' && par === 'species')) return;
      var r = window.aoReadName(v);
      var en = lang() === 'en', said = [];
      // 「papillilaminum 'Fort Sherman'」: a species and the name of one plant of it (11-27). For 原種 + Clone the name
      // goes to its own field; for a plain species it is offered, since the person chose 「いいえ」 for Clone
      if (r && r.clone && r.epithet && r.cultivar && cultivarName) {
        if (type === 'clone') {
          epithet.value = r.epithet;
          if (!cultivarName.value.trim()) cultivarName.value = r.cultivar;
          tidyNote(en ? "'" + esc(r.cultivar) + "' is the name of one plant, so it was moved to the name field below." : '「' + esc(r.cultivar) + '」は 1 株につけた名前なので、下の名前の欄に移しました。');
          tidying = true; epithet.dispatchEvent(new Event('input', { bubbles: true })); tidying = false;
          cultivarName.dispatchEvent(new Event('input', { bubbles: true }));
          return;
        }
        asClone = r;
        epithet.value = r.epithet;
        tidying = true; epithet.dispatchEvent(new Event('input', { bubbles: true })); tidying = false;
        tidyNote((en ? "'" + esc(r.cultivar) + "' is the name of one plant (a species clone, named), so it was taken out of the species epithet. "
          : '「' + esc(r.cultivar) + '」は 1 株につけた名前（番号・産地名など）なので、種小名から外しました。')
          + '<button type="button" class="nf-link" data-nb-as-clone>' + (en ? 'Record it as a species clone (named)' : '原種Clone（ネームド個体）として登録する') + '</button>');
        return;
      }
      if (!r || !r.epithet || r.clone || r.other || (r.q && r.q !== 'var' && r.q !== 'ssp' && type === 'species')) return;
      if (type === 'clone' && (r.q || r.extra)) return;
      epithet.value = r.epithet;
      // 「crystallinum "Peru"」: the locality goes to its field, which was losing it (11-27)
      if (r.extra && !r.q && type === 'species' && extra) { if (!extra.value.trim()) extra.value = r.extra; said.push(en ? '"' + esc(r.extra) + '" is the locality, so it was moved to its field.' : '「' + esc(r.extra) + '」は産地なので、産地の欄に移しました。'); }
      if (r.unpub) { epithet.setAttribute('data-unpub', r.epithet); said.push(en ? '<i>' + esc(r.unpub) + '</i> means the name is not published yet. It is recorded as <i>' + esc(r.epithet) + '</i>.' : '「' + esc(r.unpub) + '」は発表前の名前という意味です。<i>' + esc(r.epithet) + '</i> として記録します。'); }
      if (r.forma) said.push(en ? 'A forma (f. ' + esc(r.forma) + ') is recorded as its species, so it is not part of the name.' : '品種（f. ' + esc(r.forma) + '）は種として記録するので、登録名には入りません。');
      if (r.authors) said.push(en ? esc(r.authors) + ' is who described the name (the author), so it is not part of the name.' : esc(r.authors) + ' は名前をつけた人（著者名）なので、登録名には入れません。');
      if ((r.q === 'var' || r.q === 'ssp') && type === 'species') {
        var chip = document.querySelector('#species-subcategory .chip[data-subcategory="' + r.q + '"]');
        if (chip && !chip.classList.contains('active')) chip.click();
        if (infra) infra.value = r.infra;
      }
      tidyNote(said.join(' '));
      tidying = true;
      epithet.dispatchEvent(new Event('input', { bubbles: true }));
      tidying = false;
    });
    [epithet, extra, cultivarName, seedLabel, infra].forEach(function (i) { if (i) i.addEventListener('input', onUserInput); });
    if (namelessBox) namelessBox.addEventListener('change', function () {
      if (namelessBox.checked) { if (typeof clearFieldError === 'function') clearFieldError(extra); claimNum(); }
      refreshVisibility(); onUserInput();
    });
    // the number is taken once the person has signed in (a login started from the form comes back here)
    document.addEventListener('ao:page', function (e) { if (e.detail === 'contribute' && nameless()) setTimeout(claimNum, 300); });
    if (infra) infra.addEventListener('input', function () { if (/^\s/.test(infra.value)) infra.value = infra.value.replace(/^\s+/, ''); });
    document.addEventListener('click', function (e) {
      if (!(e.target.closest && e.target.closest('#species-subcategory .chip'))) return;
      // the line about sp. nov. belongs to sp. only
      if (qualifier() !== 'sp' && exTidy && !exTidy.hidden) exNote('');
      setTimeout(function () { refreshVisibility(); onUserInput(); }, 0);
    });
    document.addEventListener('click', function (e) {
      if (!e.target.closest || !e.target.closest('#subcat-more')) return;
      var sc = $('species-subcategory'); if (!sc) return;
      var open = !sc.classList.contains('is-open');
      // folding goes back to 記載種, so no hidden qualifier is left chosen
      if (!open && qualifier()) { var sp = sc.querySelector('.chip[data-subcategory="species"]'); if (sp) sp.click(); }
      sc.classList.toggle('is-open', open);
      e.target.closest('#subcat-more').setAttribute('aria-expanded', open ? 'true' : 'false');
    });
    // leaving 原種 resets the chip to 記載種 without a click: a variety typed before is kept aside the same way
    // (not right after an edit's prefill, whose chip and fields are set together)
    document.querySelectorAll('#page-contribute input[name="cultivar-type"]').forEach(function (r) {
      r.addEventListener('change', function () { setTimeout(function () { refreshVisibility(); if (!seeded) compose(); }, 0); });
    });
    // 原種 ⇄ Hybrid / 不明 with Clone ticked keeps the type 'clone': the labels and the order follow the parentage too
    document.querySelectorAll('#page-contribute input[name="cultivar-parentage"]').forEach(function (r) {
      r.addEventListener('change', function () { setTimeout(function () { refreshVisibility(); if (!seeded) compose(); }, 0); });
    });
    var genusSel = $('contribute-genus-select');
    if (genusSel) genusSel.addEventListener('change', function () { if (!seeded) compose(); });
    var seedBox = $('seedling-formula-inputs');
    if (seedBox) seedBox.querySelectorAll('input').forEach(function (i) { i.addEventListener('input', onUserInput); });
    var seedUnknown = $('seedling-formula-unknown');
    if (seedUnknown) seedUnknown.addEventListener('change', onUserInput);

    // Edit mode: fill the parts from the stored short name (without recomposing)
    window.nameBuilderParse = function (shortName, type) {
      seeded = true; curTile = null; pickOpen = false; locAdded = false;
      keepNum = ''; if (namelessBox) namelessBox.checked = false;
      var s = clean(shortName);
      [epithet, extra, cultivarName, seedLabel, infra].forEach(function (i) { if (i) i.value = ''; });
      var m;
      if (type === 'species') {
        if ((m = s.match(/^sp\.\s+(#[0-9]{1,9})$/))) { keepNum = m[1]; if (namelessBox) namelessBox.checked = true; }
        else if ((m = s.match(/^sp\.\s*"?([^"]*)"?$/))) { extra.value = m[1].trim(); }
        else if ((m = s.match(/^(aff|cf)\.\s*(\S+)\s*(?:"([^"]*)")?$/))) { epithet.value = m[2]; extra.value = m[3] || ''; }
        else if ((m = s.match(/^(\S+)\s+(ssp|var)\.\s+(\S+)\s*(?:"([^"]*)")?$/))) { epithet.value = m[1]; if (infra) infra.value = m[3]; extra.value = m[4] || ''; }
        else if ((m = s.match(/^(\S+)\s*(?:"([^"]*)")?$/))) { epithet.value = m[1]; extra.value = m[2] || ''; }
      } else if (type === 'clone') {
        if ((m = s.match(/^(?:(\S+)\s+)?'(.+)'$/))) { epithet.value = m[1] || ''; cultivarName.value = m[2]; }
        else cultivarName.value = s.replace(/^'+|'+$/g, '');
      } else if (type === 'hybrid') {
        cultivarName.value = /[×✕]/.test(s) ? s : s.replace(/^'+|'+$/g, '');
      } else if (type === 'seedling') {
        if ((m = s.match(/"([^"]*)"\s*$/))) seedLabel.value = m[1];
      }
      setTimeout(refreshVisibility, 0);
    };
    window.nameBuilderReset = function () {
      seeded = false; curTile = null; pickOpen = false; locAdded = false;
      keepNum = ''; if (namelessBox) namelessBox.checked = false;
      [epithet, extra, cultivarName, seedLabel, infra].forEach(function (i) { if (i) i.value = ''; });
      if (epithet) epithet.removeAttribute('data-unpub');
      tidyNote(''); exNote(''); cvNote('');
      setTimeout(refreshVisibility, 0);
    };
    window.nameBuilderPrimaryField = function (type) {
      // nothing picked yet: the line goes under the examples
      if (type === 'species' && nbBox && nbBox.classList.contains('nb-picking')) return $('nb-tiles') || epithet;
      if (type === 'species') return qualifier() === 'sp' ? (nameless() ? namelessBox : extra) : epithet;
      if (type === 'seedling') { var box = $('seedling-formula-inputs'); return box ? box.querySelector('input') : result; }
      return cultivarName;
    };
    // a language switch redraws the labels, the line under the answers and the words under the name's parts
    var _alNb = window.applyLanguage;
    if (typeof _alNb === 'function') window.applyLanguage = function () { var r = _alNb.apply(this, arguments); refreshVisibility(); if (!seeded && result.value) compose(); return r; };
    refreshVisibility();
  })();

  /* ============================================================
     CONTRIBUTION FORM: scientific-name check (owner's list 2026-11-27, item 2)
     When a species epithet is typed, the name is looked up in the archive first, then in GBIF's name
     list (the world list that includes Kew's plant names; free, no key). A name it does not know gets a
     note under the field and on the review step. The note never stops the post: newly described species
     can be missing from the list for a while. If the list cannot be reached, nothing is said.
     ============================================================ */
  (function nameCheck() {
    var $ = function (id) { return document.getElementById(id); };
    var epithet = $('nb-epithet'), row = $('nb-epithet-row');
    if (!epithet || !row) return;
    var cache = {}, timer = null, seq = 0;
    var state = { name: '', result: '' };   // result: '', 'known', 'missing', 'near'
    var box = document.createElement('div');
    box.id = 'nb-namecheck';
    box.className = 'namecheck';
    box.setAttribute('role', 'status');
    box.hidden = true;
    row.appendChild(box);

    function binomial() {
      var type = (document.querySelector('#page-contribute input[name="cultivar-type"]:checked') || {}).value || 'species';
      var par = (document.querySelector('#page-contribute input[name="cultivar-parentage"]:checked') || {}).value || 'species';
      var chip = document.querySelector('#species-subcategory .chip.active');
      var q = chip ? chip.getAttribute('data-subcategory') : 'species';
      if (type !== 'species' && !(type === 'clone' && par === 'species')) return '';
      if (type === 'species' && q === 'sp') return '';
      var g = (($('contribute-genus-select') || {}).value || '').trim();
      // only the first word is the epithet: author names or anything else after it are not part of the name (11-27)
      var ep = String(epithet.value || '').normalize('NFKC').trim().toLowerCase().split(/\s+/)[0];
      if (!g || !/^[a-z][a-z-]{2,}$/.test(ep)) return '';
      return g + ' ' + ep;
    }
    // a subspecies or variety: the lower name is checked too, once the species itself is known (11-27)
    function trinomial(bin) {
      var chip = document.querySelector('#species-subcategory .chip.active');
      var q = chip ? chip.getAttribute('data-subcategory') : '';
      var type = (document.querySelector('#page-contribute input[name="cultivar-type"]:checked') || {}).value || 'species';
      if (!bin || type !== 'species' || (q !== 'var' && q !== 'ssp')) return '';
      var inf = String((($('nb-infra') || {}).value) || '').normalize('NFKC').trim().toLowerCase().split(/\s+/)[0];
      if (!/^[a-z][a-z-]{2,}$/.test(inf)) return '';
      return bin + (q === 'var' ? ' var. ' : ' subsp. ') + inf;
    }
    function unpublished(bin) {
      var u = epithet.getAttribute('data-unpub');
      return !!(bin && u && bin.split(' ')[1] === u);
    }
    function inArchive(name) {
      var data = (typeof cultivarData !== 'undefined' && cultivarData) ? cultivarData : (window.cultivarData || {});
      var k = name.toLowerCase();
      return Object.keys(data).some(function (n) {
        var e = data[n] || {}, keys = [n].concat(e._aliases || []);
        return keys.some(function (x) { x = String(x).toLowerCase(); return x === k || x.indexOf(k + ' ') === 0; });
      });
    }
    function lookup(name) {
      if (cache[name]) return cache[name];
      var ctl = window.AbortController ? new AbortController() : null;
      var to = setTimeout(function () { if (ctl) ctl.abort(); }, 6000);
      cache[name] = fetch('https://api.gbif.org/v1/species/match?kingdom=Plantae&name=' + encodeURIComponent(name), ctl ? { signal: ctl.signal } : {})
        .then(function (r) { return r.ok ? r.json() : null; })
        .then(function (d) {
          clearTimeout(to);
          if (!d) return '';
          var g = name.split(' ')[0];
          var sp = d.rank === 'SPECIES' || d.rank === 'SUBSPECIES' || d.rank === 'VARIETY' || d.rank === 'FORM';
          var parts = name.split(' ');
          if (parts.length === 4) {
            // 「Anthurium ernesti var. foo」: GBIF gives the species back (HIGHERRANK) when it does not know the lower name
            var infra = d.rank === 'SUBSPECIES' || d.rank === 'VARIETY' || d.rank === 'FORM';
            var cn3 = String(d.canonicalName || '').split(' ');
            if (d.matchType === 'EXACT' && infra) return { result: 'known' };
            if (d.matchType === 'FUZZY' && infra && cn3.length === 3 && (cn3[0] + ' ' + cn3[1]).toLowerCase() === (parts[0] + ' ' + parts[1]).toLowerCase()) {
              if (cn3[2].toLowerCase() === parts[3].toLowerCase()) return { result: 'known' };
              return { result: 'near', suggest: cn3[2].toLowerCase(), infra: true };
            }
            if (d.matchType === 'HIGHERRANK' && d.rank === 'SPECIES') return { result: 'missing', infra: true };
            return '';
          }
          if (d.matchType === 'EXACT' && sp) return { result: 'known' };
          if (d.matchType === 'FUZZY' && sp && d.genus === g && d.canonicalName) {
            var cn = d.canonicalName.split(' ').slice(0, 2).join(' ');
            if (cn.toLowerCase() === name.toLowerCase()) return { result: 'known' };
            return { result: 'near', suggest: cn.split(' ')[1] };
          }
          return { result: 'missing' };
        })
        .catch(function () { clearTimeout(to); delete cache[name]; return ''; });
      return cache[name];
    }
    // the note's words, in the page's language
    function words(name, r) {
      var en = lang() === 'en', g = name.split(' ')[0];
      if (r.result === 'unpub') return {
        q: en ? '<i>' + esc(name) + '</i> is taken as a name not published yet (nov. / ined.). It is not checked against the list of scientific names (GBIF).'
          : '<i>' + esc(name) + '</i> は、発表前の名前（nov. / ined.）として受け付けます。学名の一覧（GBIF）では確かめません。', s: '', note: '', review: '', fix: ''
      };
      var sugName = r.result !== 'near' ? '' : r.infra ? name.split(' ').slice(0, 3).join(' ') + ' ' + r.suggest : g + ' ' + r.suggest;
      return {
        q: en ? '<i>' + esc(name) + '</i> was not found in the GBIF list of scientific names.' : '<i>' + esc(name) + '</i> は、学名の一覧（GBIF）で見つかりませんでした。',
        s: r.result !== 'near' ? '' : (en ? 'Did you mean <i>' + esc(sugName) + '</i>?' : 'もしかして <i>' + esc(sugName) + '</i> ですか？')
          + ' <button type="button" class="namecheck__btn" ' + (r.infra ? 'data-extra-fix' : 'data-epithet-fix') + '="' + esc(r.suggest) + '">' + (en ? 'Use this' : 'こちらにする') + '</button>',
        note: r.infra
          ? (en ? 'Please check the spelling of the subspecies or variety. Many of them are missing from the list, so you can still post as it is.'
            : '亜種名・変種名の綴りを確かめてください。一覧に載っていない亜種・変種も多いので、このまま投稿もできます。')
          : (en ? 'Please check the spelling. Newly described species can be missing from the list for a while. You can still post as it is.'
            : '綴りを確かめてください。新しく発表された種は、一覧にまだ載っていないことがあります。このまま投稿もできます。'),
        review: r.infra ? (en ? 'If the name is right, you can record it as it is.' : '名前が合っていれば、このまま記録して大丈夫です。')
          : (en ? 'If it is a newly described species, you can record it as it is.' : '新しく発表された種なら、このまま記録して大丈夫です。'),
        fix: en ? 'Fix the name' : '名前を直す'
      };
    }
    function show(name, r) {
      state = { name: name, result: r ? r.result : '', suggest: r && r.suggest, infra: r && r.infra };
      box.classList.toggle('namecheck--info', !!(r && r.result === 'unpub'));
      if (!r || r.result === 'known') { box.hidden = true; box.innerHTML = ''; return; }
      var w = words(name, r);
      box.innerHTML = '<p class="namecheck__q">' + w.q + '</p>' + (w.s.indexOf('<i>') !== -1 ? '<p class="namecheck__s">' + w.s + '</p>' : '') + (w.note ? '<p class="namecheck__note">' + w.note + '</p>' : '');
      box.hidden = false;
    }
    function check() {
      var name = binomial(), my = ++seq;
      if (!name) { show('', null); return; }
      if (unpublished(name)) { show(name, { result: 'unpub' }); return; }
      var tri = trinomial(name);
      var first = inArchive(name) ? Promise.resolve({ result: 'known' }) : lookup(name);
      first.then(function (r) {
        if (my !== seq) return;
        // the lower name is asked only when the species is known: a wrong species is said first
        if (!tri || !r || r.result !== 'known') { show(name, r); return; }
        if (inArchive(tri)) { show(tri, { result: 'known' }); return; }
        lookup(tri).then(function (r3) { if (my === seq) show(tri, r3 || null); });
      });
    }
    function later() { clearTimeout(timer); timer = setTimeout(check, 700); }
    epithet.addEventListener('input', function () { box.hidden = true; later(); });
    epithet.addEventListener('blur', function () { clearTimeout(timer); check(); });
    var ex0 = $('nb-infra');
    if (ex0) { ex0.addEventListener('input', function () { if (state.infra || trinomial(binomial())) { box.hidden = true; later(); } }); ex0.addEventListener('blur', function () { if (trinomial(binomial())) { clearTimeout(timer); check(); } }); }
    var gs = $('contribute-genus-select'); if (gs) gs.addEventListener('change', later);
    document.addEventListener('change', function (e) { if (e.target && /^(cultivar-type|cultivar-parentage)$/.test(e.target.name || '')) later(); });
    document.addEventListener('click', function (e) {
      if (e.target.closest && e.target.closest('#species-subcategory .chip')) later();
      var bx = e.target.closest && e.target.closest('[data-extra-fix]');
      if (bx) {
        var exf = $('nb-infra');
        if (exf) { exf.value = bx.getAttribute('data-extra-fix'); exf.dispatchEvent(new Event('input', { bubbles: true })); }
        clearTimeout(timer); check();
        if (window.aoContributeReview) setTimeout(window.aoContributeReview, 50);
        return;
      }
      var b = e.target.closest && e.target.closest('[data-epithet-fix]');
      if (!b) return;
      epithet.value = b.getAttribute('data-epithet-fix');
      epithet.dispatchEvent(new Event('input', { bubbles: true }));
      clearTimeout(timer); check();
      if (window.aoContributeReview) setTimeout(window.aoContributeReview, 50);
    });
    // the review step asks this; the answer is only for the name now in the field
    window.aoNameCheck = function () {
      var b = binomial(), n = state.name && (state.name === b || state.name === trinomial(b)) ? state.name : '';
      if (!n || (state.result !== 'missing' && state.result !== 'near')) return null;
      var w = words(n, state);
      return '<div class="cstep-near namecheck-review"><p class="cstep-near__q">' + w.q + '</p>' + (state.result === 'near' ? '<p>' + w.s + '</p>' : '')
        + '<p class="cstep-note">' + w.review + ' <a href="#" class="cstep-fix" data-goto="1">' + w.fix + '</a></p></div>';
    };
    // a language switch while the note is up: say it again in the new language
    var _al = window.applyLanguage;
    if (typeof _al === 'function') window.applyLanguage = function () { var r = _al.apply(this, arguments); if (!box.hidden) show(state.name, state); return r; };
  })();

  /* ============================================================
     GLOSSARY: link the first mention of each term inside origin text
     ============================================================ */
  var GLOSSARY_TERMS = [
    ['管理番号', 'g-code'], ['記録不足', 'g-unrecorded'], ['AI 下書き', 'g-draft'], ['系統', 'g-line'],
    ['ソマクローナル変異', 'g-tc'], ['組織培養', 'g-tc'], ['タイプ標本', 'g-type-locality'], ['タイプ産地', 'g-type-locality'],
    ['産地フォーム', 'g-ecotype'], ['エコタイプ', 'g-ecotype'], ['原記載', 'g-kisai'], ['記載者', 'g-kisaisha'], ['採集者', 'g-saishusha'],
    ['シノニム', 'g-synonym'], ['異名', 'g-synonym'], ['旧綴り', 'g-synonym'], ['交配式', 'g-formula'], ['選抜個体', 'g-original'],
    ['オリジナル個体', 'g-original'], ['流通名', 'g-trade-name'], ['斑入り', 'g-variegata'], ['ハイブリッド', 'g-hybrid'], ['交配種', 'g-hybrid'],
    ['クローン', 'g-clone'], ['実生', 'g-seedling'], ['学名', 'g-gakumei'], ['信頼度', 'g-trust'],
    ['ssp.', 'g-ssp-var'], ['var.', 'g-ssp-var'], ['aff.', 'g-aff'], ['cf.', 'g-cf'], ['sp.', 'g-sp'],
    ['IPNI', 'g-databases'], ['POWO', 'g-databases'], ['GBIF', 'g-databases'], ['F1', 'g-f1'], ['F2', 'g-f1'], ['sib', 'g-f1'], ['self', 'g-self'], ['TC', 'g-tc']
  ];
  function termRegex(term) {
    var e = term.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    return /^[A-Za-z0-9.]+$/.test(term) ? new RegExp('(^|[^A-Za-z0-9])(' + e + ')(?![A-Za-z0-9])') : new RegExp('()(' + e + ')');
  }
  window.linkGlossaryTerms = function (root, max) {
    if (!root) return;
    max = max || 6;
    var done = {};
    var count = 0;
    var walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, {
      acceptNode: function (n) {
        if (!n.nodeValue || !n.nodeValue.trim()) return NodeFilter.FILTER_REJECT;
        var p = n.parentNode;
        while (p && p !== root) { if (p.tagName === 'A' || p.tagName === 'BUTTON' || p.tagName === 'INPUT' || p.tagName === 'TEXTAREA') return NodeFilter.FILTER_REJECT; p = p.parentNode; }
        return NodeFilter.FILTER_ACCEPT;
      }
    });
    var nodes = [];
    while (walker.nextNode()) nodes.push(walker.currentNode);
    nodes.forEach(function (node) {
      if (count >= max) return;
      var text = node.nodeValue, i, frag = null, rest = text;
      for (i = 0; i < GLOSSARY_TERMS.length && count < max; i++) {
        var term = GLOSSARY_TERMS[i][0], id = GLOSSARY_TERMS[i][1];
        if (done[id]) continue;
        var m = rest.match(termRegex(term));
        if (!m) continue;
        var idx = m.index + m[1].length;
        frag = frag || document.createDocumentFragment();
        frag.appendChild(document.createTextNode(rest.slice(0, idx)));
        var a = document.createElement('a');
        a.className = 'term'; a.href = base + 'glossary/' + id + '/'; a.setAttribute('data-nav', 'glossary'); a.setAttribute('data-anchor', id);
        a.title = T('glossary_title'); a.textContent = m[2];
        frag.appendChild(a);
        rest = rest.slice(idx + m[2].length);
        done[id] = true; count++;
        i = -1; // restart scan on the remaining text
      }
      if (frag) { frag.appendChild(document.createTextNode(rest)); node.parentNode.replaceChild(frag, node); }
    });
  };
  document.addEventListener('click', function (e) {
    var a = e.target.closest ? e.target.closest('a.term[data-anchor]') : null;
    if (!a) return;
    var id = a.getAttribute('data-anchor');
    setTimeout(function () { var el = document.getElementById(id); if (el) { el.scrollIntoView({ block: 'start', behavior: 'smooth' }); el.classList.add('glossary__hit'); } }, 350);
  });

  /* ============================================================
     GENUS REQUESTS: "add this genus" — no login needed, demand decides
     ============================================================ */
  function genusRequestsInit() {
    var dlg = document.getElementById('genus-request-dialog');
    if (!dlg) return;
    var genusIn = document.getElementById('genus-request-genus'), noteIn = document.getElementById('genus-request-note');
    var submit = document.getElementById('genus-request-submit'), cancel = document.getElementById('genus-request-cancel');
    document.addEventListener('click', function (e) {
      var a = e.target.closest && e.target.closest('.genus-request-link');
      if (!a) return;
      e.preventDefault();
      genusIn.value = ''; noteIn.value = '';
      dlg.showModal();
      setTimeout(function () { genusIn.focus(); }, 50);
    });
    cancel.addEventListener('click', function () { dlg.close(); });
    function send() {
      var sb = window._supabaseClient;
      var g = genusIn.value.trim();
      if (!sb) return;
      if (!/^[A-Za-z]{3,40}$/.test(g)) { showToast(T('genus_request_invalid'), true); genusIn.focus(); return; }
      submit.disabled = true;
      sb.rpc('request_genus', { p_genus: g, p_note: noteIn.value.trim() || null }).then(function (res) {
        submit.disabled = false;
        var r = res.data;
        if (res.error || !r || !r.success) {
          var code = (r && r.error) || 'error';
          var msg = code === 'already_visible' ? T('genus_request_exists') : code === 'duplicate' ? T('genus_request_duplicate') : code === 'invalid_genus' ? T('genus_request_invalid') : (res.error ? res.error.message : T('genus_request_invalid'));
          showToast(msg, true); return;
        }
        dlg.close();
        showToast(T('genus_request_sent').replace('{genus}', r.genus).replace('{n}', r.count));
        if (typeof gtag === 'function') gtag('event', 'genus_request', { genus: r.genus });
      });
    }
    submit.addEventListener('click', send);
    genusIn.addEventListener('keydown', function (e) { if (e.key === 'Enter') { e.preventDefault(); send(); } });
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', genusRequestsInit); else genusRequestsInit();

  /* ============================================================
     PRIVATE SEEDLINGS: owner-only records
     ============================================================ */
  (function privateToggle() {
    // a seedling's 公開 / 非公開 (owner, 12-01): one tap on the plant's page and in 自分の株, the state always in sight.
    // The server lets only the owner (or an admin) change it (set_cultivar_private); photos follow the record.
    var btn = document.getElementById('detail-private-btn');
    if (btn) btn.classList.add('d-none');   // the old button in その他 gives way to the bar under the name
    function storeOf() { return window.cultivarData || (typeof cultivarData !== 'undefined' ? cultivarData : {}); }
    // one place to change it: the server first, then every copy on the page
    window.aoSetSeedlingPrivate = function (id, next) {
      var sb = window._supabaseClient;
      id = parseInt(id, 10);
      if (!sb || !id) return Promise.reject(new Error('no client'));
      return sb.rpc('set_cultivar_private', { p_cultivar_id: id, p_private: !!next }).then(function (res) {
        if (res.error || !res.data || !res.data.success) throw new Error((res.error && res.error.message) || (res.data && res.data.error) || 'error');
        var store = storeOf();
        Object.keys(store).forEach(function (k) { if (store[k] && String(store[k]._id) === String(id)) store[k]._isPrivate = !!next; });
        document.dispatchEvent(new CustomEvent('ao:seedling-privacy', { detail: { id: String(id), private: !!next } }));
        if (typeof gtag === 'function') gtag('event', 'seedling_privacy', { to: next ? 'private' : 'public' });
        // the mother and father photos follow (12-13): into the owner's private folder, or back to the public one
        if (window.aoSyncParentPhotos) {
          sb.from('cultivars').select('id, cultivar_name, type, user_id, is_private, origins').eq('id', id).limit(1).then(function (r) {
            if (r && r.data && r.data[0]) window.aoSyncParentPhotos(r.data[0]);
          }, function () {});
        }
        return !!next;
      });
    };
    // the switch: two halves, the present one filled; a tap on the other half changes it
    window.aoPrivacySwitch = function (id, isPrivate, opts) {
      opts = opts || {};
      return '<span class="pv-switch' + (opts.small ? ' pv-switch--sm' : '') + '" role="group" aria-label="' + esc(T('pv_group')) + '" data-pv-id="' + esc(id) + '" data-pv-state="' + (isPrivate ? 'private' : 'public') + '">'
        + '<button type="button" data-pv-to="public" aria-pressed="' + !isPrivate + '"><span class="pv-switch__dot" aria-hidden="true"></span>' + esc(T('pv_public')) + '</button>'
        + '<button type="button" data-pv-to="private" aria-pressed="' + !!isPrivate + '"><svg class="pv-switch__lock" viewBox="0 0 16 16" width="12" height="12" aria-hidden="true"><rect x="3" y="7" width="10" height="7" rx="1.5" fill="currentColor"/><path d="M5.5 7V5a2.5 2.5 0 0 1 5 0v2" fill="none" stroke="currentColor" stroke-width="1.6"/></svg>' + esc(T('pv_private')) + '</button></span>';
    };
    function paint(sw, isPrivate) {
      sw.setAttribute('data-pv-state', isPrivate ? 'private' : 'public');
      sw.querySelectorAll('[data-pv-to]').forEach(function (b) { b.setAttribute('aria-pressed', String((b.getAttribute('data-pv-to') === 'private') === isPrivate)); });
    }
    document.addEventListener('click', function (e) {
      var b = e.target.closest && e.target.closest('.pv-switch [data-pv-to]');
      if (!b) return;
      e.preventDefault(); e.stopPropagation();
      var sw = b.closest('.pv-switch'), id = sw.getAttribute('data-pv-id');
      var next = b.getAttribute('data-pv-to') === 'private';
      if ((sw.getAttribute('data-pv-state') === 'private') === next || sw.classList.contains('is-busy')) return;
      sw.classList.add('is-busy');
      paint(sw, next);   // at once; put back if the server says no
      window.aoSetSeedlingPrivate(id, next).then(function () {
        sw.classList.remove('is-busy');
        showToast(T(next ? 'pv_now_private' : 'pv_now_public'));
      }, function (err) {
        sw.classList.remove('is-busy');
        paint(sw, !next);
        showToast(T('pv_failed') + (err && err.message ? '（' + err.message + '）' : ''), true);
      });
    }, true);
    // every switch and bar for the plant follows the change
    document.addEventListener('ao:seedling-privacy', function (e) {
      var id = e.detail.id, on = e.detail.private;
      document.querySelectorAll('.pv-switch[data-pv-id="' + id + '"]').forEach(function (sw) { paint(sw, on); });
      document.querySelectorAll('[data-pv-for="' + id + '"]').forEach(function (el) { el.setAttribute('data-pv-state', on ? 'private' : 'public'); });
    });
    // the bar under the plant's name, for its owner only: where it stands now, in words, and the switch
    // the seedling form: the same switch, kept on the form's checkbox until the record is sent (owner, 12-01)
    function paintForm() {
      var bar = document.getElementById('seedling-pv'), cb = document.getElementById('seedling-private');
      if (!bar || !cb) return;
      var on = !!cb.checked;
      bar.setAttribute('data-pv-state', on ? 'private' : 'public');
      bar.querySelectorAll('[data-pv-set]').forEach(function (b) { b.setAttribute('aria-pressed', String((b.getAttribute('data-pv-set') === 'private') === on)); });
      var sw = bar.querySelector('.pv-switch'); if (sw) sw.setAttribute('aria-label', T('pv_group'));
    }
    window.aoPaintSeedlingFormPrivacy = paintForm;
    document.addEventListener('click', function (e) {
      var b = e.target.closest && e.target.closest('#seedling-pv [data-pv-set]');
      if (!b) return;
      e.preventDefault();
      var cb = document.getElementById('seedling-private'); if (!cb) return;
      var next = b.getAttribute('data-pv-set') === 'private';
      if (cb.checked === next) return;
      cb.checked = next;
      cb.dispatchEvent(new Event('change', { bubbles: true }));
      cb.dispatchEvent(new Event('input', { bubbles: true }));
    });
    ['change', 'input'].forEach(function (ev) { document.addEventListener(ev, function (e) { if (e.target && e.target.id === 'seedling-private') paintForm(); }); });
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', paintForm); else paintForm();
    window.refreshPrivateButton = function (entry) {
      var bar = document.getElementById('seedling-bar');
      if (!bar) return;
      var id = (entry && entry._id) || parseInt(document.getElementById('page-cultivar').getAttribute('data-cultivar-id'), 10);
      var owner = entry && window._currentUser && entry._userId === window._currentUser.id;
      if (!owner || entry._type !== 'seedling' || !id) { bar.classList.add('d-none'); bar.innerHTML = ''; return; }
      var on = !!entry._isPrivate;
      bar.classList.remove('d-none');
      bar.setAttribute('data-pv-for', String(id));
      bar.setAttribute('data-pv-state', on ? 'private' : 'public');
      bar.innerHTML = '<div class="seedling-bar__now">'
        + '<p class="seedling-bar__state seedling-bar__state--public"><span class="pv-switch__dot" aria-hidden="true"></span>' + esc(T('pv_state_public')) + '</p>'
        + '<p class="seedling-bar__state seedling-bar__state--private"><svg class="pv-switch__lock" viewBox="0 0 16 16" width="13" height="13" aria-hidden="true"><rect x="3" y="7" width="10" height="7" rx="1.5" fill="currentColor"/><path d="M5.5 7V5a2.5 2.5 0 0 1 5 0v2" fill="none" stroke="currentColor" stroke-width="1.6"/></svg>' + esc(T('pv_state_private')) + '</p>'
        + '</div>' + window.aoPrivacySwitch(id, on)
        + '<p class="seedling-bar__note seedling-bar__note--public">' + esc(T('pv_note_public')) + '</p>'
        + '<p class="seedling-bar__note seedling-bar__note--private">' + esc(T('pv_note_private')) + '</p>';
    };
  })();

  /* ---------- interactions ---------- */
  document.addEventListener('click', function (e) {
    var tg = e.target.closest ? e.target.closest('.index__toggle') : null;
    if (!tg) return;
    var li = tg.parentNode;
    var open = !li.classList.contains('open');
    li.classList.toggle('open', open);
    tg.setAttribute('aria-expanded', open ? 'true' : 'false');
  });
  function hotDot(e, on) {
    var a = e.target.closest ? e.target.closest('.timeline__list a[data-key]') : null;
    if (!a) return;
    var key = a.getAttribute('data-key');
    var dots = document.querySelectorAll('.timeline__dot');
    for (var i = 0; i < dots.length; i++) {
      if (dots[i].getAttribute('data-key') === key) dots[i].classList.toggle('is-hot', on);
    }
  }
  document.addEventListener('mouseover', function (e) { hotDot(e, true); });
  document.addEventListener('mouseout', function (e) { hotDot(e, false); });
  document.addEventListener('focusin', function (e) { hotDot(e, true); });
  document.addEventListener('focusout', function (e) { hotDot(e, false); });

  /* re-render dynamic modules after a language switch */
  if (typeof window.applyLanguage === 'function') {
    var _applyLanguage = window.applyLanguage;
    window.applyLanguage = function (l) {
      var r = _applyLanguage.apply(this, arguments);
      try {
        if (window._dataFullyLoaded) { renderFront(); renderDetail(); }
        window.refreshEntriesLedger();
      } catch (err) { /* ignore */ }
      return r;
    };
  }

  /* boot */
  // The leaf drawn from data/cultivars.json and the plan, before every record and photo has come from Supabase
  // (12-13: the top page waited about 6 s on a phone for its largest picture). The full drawing follows as before.
  function earlyStory() {
    if (window._dataFullyLoaded || !topShown() || !document.getElementById('story-body') || !window.aoArchiveFile || !window.aoArchiveEntryOf) return;
    var day = storyDay(), t = planLeaf(day);
    if (!t) return;
    var tY = planLeaf(day - 1);
    var words = (typeof _translationsReady !== 'undefined' && _translationsReady && _translationsReady.then) ? _translationsReady : Promise.resolve();
    Promise.all([window.aoArchiveFile(), words]).then(function (res) {
      var file = res[0];
      if (window._dataFullyLoaded || !file || !Array.isArray(file.rows)) return;   // the full drawing has it
      var vis = visibleSlugs(), anyVis = Object.keys(vis).length, all = [];   // the plan holds shown genera only
      file.rows.forEach(function (row) {
        if (!row || (row.cultivar_name !== t.name && !(tY && row.cultivar_name === tY.name))) return;
        if (anyVis && !vis[String(row.cultivar_name).split(' ')[0].toLowerCase()]) return;
        var em = window.aoArchiveEntryOf(row);
        em.entry._type = em.meta.type;
        em.entry._created_at = em.meta.created_at;
        em.entry._id = em.meta.id;
        _earlyStory[row.cultivar_name] = em.entry;
        all.push(describe(row.cultivar_name, em.entry, em.meta.type));
      });
      // only the plan's leaf is drawn early: without it, a pick from these one or two entries would be the wrong one
      if (all.some(function (d) { return d.fullName === t.name && storySaid(d).length >= 60; })) renderStory(all);
    }).catch(function () {});
  }
  function boot() {
    window.aoPaintStoryCopy();
    if (document.getElementById('story-body')) storyPlan().then(function (plan) {
      _storyPlan = plan;
      if (_front) renderStory(_front); else earlyStory();
    });
    waitForData(function () {
      // thumbnails arrive shortly after the full fetch; give them a moment
      var tries = 0;
      (function tick() {
        var ready = (typeof _thumbMapLoaded !== 'undefined') ? _thumbMapLoaded : true;
        if (ready || ++tries > 20) { renderFront(); return; }
        setTimeout(tick, 150);
      })();
    });
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot); else boot();
})();

/* Glossary table of contents (BOARD 10-07b I6): the sections as a ruled two-column list at the top, built from the
   page's own h2s, with a way back from each section. */
(function () {
  function build() {
    var page = document.getElementById('page-glossary');
    if (!page || page.querySelector('.glossary-toc')) return;
    var heads = page.querySelectorAll('.legal-page > h2, .glossary-body > h2'); // h2s sit inside .glossary-body since the English overlay (12-04)
    if (heads.length < 3) return;
    var items = '';
    heads.forEach(function (h, i) {
      if (!h.id) h.id = 'gs-' + (i + 1);
      items += '<li><a href="#' + h.id + '" data-toc="' + h.id + '">' + h.textContent.replace(/[<>&]/g, '') + '</a></li>';
      var back = document.createElement('p');
      back.className = 'glossary-toc__back';
      back.innerHTML = '<a href="#glossary-toc" data-toc="glossary-toc">目次へ ↑</a>';
      if (i > 0) h.parentNode.insertBefore(back, h);
    });
    var nav = document.createElement('nav');
    nav.className = 'glossary-toc';
    nav.id = 'glossary-toc';
    nav.setAttribute('aria-label', '目次');
    nav.innerHTML = '<ul>' + items + '</ul>';
    heads[0].parentNode.insertBefore(nav, heads[0]);
  }
  document.addEventListener('click', function (e) {
    var a = e.target.closest && e.target.closest('[data-toc]');
    if (!a) return;
    e.preventDefault();
    var el = document.getElementById(a.getAttribute('data-toc'));
    if (el) el.scrollIntoView({ block: 'start', behavior: 'smooth' });
  });
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', build); else build();
})();


/* ============================================================
   App-like screens (BOARD 10-08 §4-1〜4-6) — only with html.app-ui (?preview=app)
   ============================================================ */
(function () {
  var root = document.documentElement;
  // the 名札の図鑑 flag (the first block's LABEL is not in scope here; my plants failed without it, 11-03)
  var LABEL = root.classList.contains('pv-label');
  function on() { return root.classList.contains('app-ui'); }
  function $(id) { return document.getElementById(id); }
  function T(key) { return (typeof t === 'function') ? t(key) : key; }
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function L(ja, e) { return window.currentLang === 'en' ? e : ja; }
  function currentPage() { var a = document.querySelector('.page.active'); return a ? a.id.replace(/^page-/, '') : ''; }
  function entryName() { var h = document.querySelector('#page-cultivar h1'); return h && typeof h1Key === 'function' ? h1Key(h) : ''; }

  // ---- bottom bar ----
  // owner 12-23: with the menu open, every other item of the bar closes it and does its own work. The item of the page
  // you are on only scrolled the page behind the menu, and ＋投稿 left the menu open under its sheet. This listener is
  // the first of the bar's, so the ones below find the menu closed (_menuWasOpen: it was open at this tap)
  var _menuWasOpen = false;
  document.addEventListener('click', function (e) {
    var a = e.target.closest && e.target.closest('.appbar .appbar__item, #header-post'), m = $('mobileNav');
    _menuWasOpen = false;
    if (!a || a.id === 'appbar-more' || !m || !m.classList.contains('open')) return;
    _menuWasOpen = true;
    m.classList.remove('open');
    var h = $('hamburger'); if (h) h.setAttribute('aria-expanded', 'false');
  }, true);
  function markBar(pageId) {
    if (!on()) return;
    document.querySelectorAll('.appbar [data-appbar]').forEach(function (a) {
      var k = a.getAttribute('data-appbar');
      if (k === pageId || (k === 'genus' && pageId === 'cultivar')) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current');
    });
    document.body.classList.toggle('appbar-hidden', pageId === 'contribute' && !!$('page-contribute') && $('page-contribute').classList.contains('contribute--stepped'));
  }
  document.addEventListener('ao:page', function (e) { markBar(e.detail); if (e.detail === 'contribute') setTimeout(stepperInit, 0); });
  var post = $('appbar-post');
  if (post) post.addEventListener('click', function () {
    if (typeof gtag === 'function') gtag('event', 'appbar_click', { item: 'post' });
    openPostSheet();
  });
  // the home's short intro ends in the same way in (owner, 12-04)
  var ipost = $('hero-intro-post');
  if (ipost) ipost.addEventListener('click', function () {
    if (typeof gtag === 'function') gtag('event', 'appbar_click', { item: 'post_intro' });
    openPostSheet();
  });
  // wide screens have no bottom bar: the header's ＋投稿 opens the same sheet (owner, 11-24)
  var hpost = $('header-post');
  if (hpost) hpost.addEventListener('click', function () {
    if (typeof gtag === 'function') gtag('event', 'appbar_click', { item: 'post_header' });
    openPostSheet();
  });
  document.addEventListener('click', function (e) {
    var a = e.target.closest && e.target.closest('.appbar [data-appbar]');
    if (a && typeof gtag === 'function') gtag('event', 'appbar_click', { item: a.getAttribute('data-appbar') });
  }, true);
  var mine = document.querySelector('.appbar [data-appbar="mypost"]');
  if (mine) mine.addEventListener('click', function (e) {
    if (window._currentUser || !window._supabaseClient || !window.requireLogin) return;
    // 12-21 (button check): in the new look /mypost shows a sample of the owner's plants to a reader not logged in
    if (window.aoNewUi && window.aoNewUi()) return;
    e.preventDefault(); e.stopPropagation();
    window.requireLogin({ a: 'mypost', path: (typeof _basePath !== 'undefined' ? _basePath : '/') + 'mypost' });
  }, true);
  // the row the reader taps is remembered, so Back can bring it on screen (T121)
  document.addEventListener('click', function (e) {
    var n = e.target.closest && e.target.closest('[data-nav]');
    if (!n) return;
    var inner = n.querySelector('[data-key]');
    window._lastNavKey = n.getAttribute('data-key') || (inner && inner.getAttribute('data-key')) || null;
  }, true);
  // tapping the tab you are on: back to the top; on 一覧, the search field (T121)
  document.addEventListener('click', function (e) {
    var a = e.target.closest && e.target.closest('.appbar [data-appbar][aria-current]');
    if (!a || !on()) return;
    var k = a.getAttribute('data-appbar');
    if (k !== currentPage()) return;
    e.preventDefault(); e.stopPropagation();
    var still = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;
    window.scrollTo({ top: 0, behavior: still || _menuWasOpen ? 'auto' : 'smooth' });   // from the menu: the page's top at once
    if (k === 'genus') { var si = document.querySelector('.page.active input[type=search], .page.active .genus-search input'); if (si) setTimeout(function () { si.focus(); }, 300); }
  }, true);
  var more = $('appbar-more');
  if (more) more.addEventListener('click', function () { var h = $('hamburger'); if (h) h.click(); });
  // the menu is closed from several places; one watcher keeps the tab, the page and the bar in step with it
  var nav = $('mobileNav'), navClose = $('mobile-nav-close');
  if (navClose) navClose.addEventListener('click', function () { var h = $('hamburger'); if (nav && nav.classList.contains('open') && h) h.click(); else if (nav) nav.classList.remove('open'); });
  if (nav && window.MutationObserver) new MutationObserver(function () {
    var isOpen = nav.classList.contains('open');
    document.body.classList.toggle('menu-open', isOpen);
    if (more) more.setAttribute('aria-expanded', isOpen ? 'true' : 'false');
  }).observe(nav, { attributes: true, attributeFilter: ['class'] });
  // the bar steps aside while the keyboard is up
  function kb() {
    var vv = window.visualViewport, a = document.activeElement;
    var typing = a && (a.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName)) && !/^(checkbox|radio|button|submit|file|range)$/.test(a.type || '');
    document.body.classList.toggle('kb-open', !!typing && (!vv || (vv.scale < 1.05 && (window.innerHeight - vv.height) > 150)));
  }
  // owner 12-05: in the home-screen app the bars are pinned to the app's own full height, measured here.
  // 100lvh ran taller than the screen on an iPhone (it counts the status bar), so the bar sank and looked cut short.
  // The keyboard can leave innerHeight short after it closes, so the tallest height seen for each orientation is kept.
  var appH = {};
  function appHeight() {
    if (!window.matchMedia || !window.matchMedia('(display-mode: standalone)').matches) return;
    if (document.body.classList.contains('kb-open')) return;
    var key = window.innerWidth > window.innerHeight ? 'l' : 'p', h = window.innerHeight;
    if (!(h > 0)) return;
    if (!appH[key] || h > appH[key]) appH[key] = h;
    var root = document.documentElement;
    root.style.setProperty('--app-h', appH[key] + 'px');
    root.classList.add('app-h');
  }
  appHeight();
  window.addEventListener('resize', appHeight);
  window.addEventListener('orientationchange', function () { setTimeout(appHeight, 300); });
  if (window.visualViewport) window.visualViewport.addEventListener('resize', kb);
  document.addEventListener('focusin', kb);
  document.addEventListener('focusout', function () { setTimeout(kb, 120); });
  // owner 12-05: the bar stays on screen while scrolling (it used to slide away on the way down, like Safari's toolbar)
  // owner 12-20: on his iPhone the bar still vanished on the way down and came back on the way up, leaving a cream band.
  // The first notes came from the home-screen app (html.app-h) and only while the page bounced at the top. Now, on a
  // phone, the first time the reader scrolls down past one screen, and every time the bar is hidden, off the screen or
  // covered there (what sits at its middle is not the bar), what the page looked like goes to error_logs (3 at most).
  (function () {
    var notes = 0, t = 0, lastY = window.scrollY, sampled = false;
    function look() {
      t = 0;
      if (notes >= 3 || !window.aoNoteIssue) return;
      var bar = document.querySelector('.appbar'), html = document.documentElement, b = document.body;
      if (!bar || !html.classList.contains('app-ui') || window.innerWidth > 640) return;
      if (b.classList.contains('appbar-hidden') || b.classList.contains('menu-open') || document.querySelector('dialog[open]') || document.querySelector('details.detail-more[open], .ao-sheet.is-open, .preg-sheet.is-open')) return;
      var y = window.scrollY, down = y > lastY; lastY = y;
      var maxY = document.documentElement.scrollHeight - window.innerHeight;
      if (y < 0 || y > maxY + 2) return;   // the page bouncing at either end
      var cs = getComputedStyle(bar), r = bar.getBoundingClientRect(), vv = window.visualViewport;
      var seenH = vv ? vv.height + vv.offsetTop : window.innerHeight;
      var hidden = cs.display === 'none' || cs.visibility === 'hidden' || +cs.opacity < 0.1;
      var off = r.height < 20 || r.top > seenH - 10 || r.bottom < 10;
      var mid = r.height ? document.elementFromPoint(window.innerWidth / 2, Math.min(r.top + 20, seenH - 5)) : null;
      var covered = !!mid && !bar.contains(mid);
      var kind = hidden ? 'hidden' : off ? 'off' : covered ? 'covered' : '';
      if (!kind) { if (sampled || !down || y < window.innerHeight) return; sampled = true; kind = 'sample'; }
      notes++;
      var a = document.activeElement, st = window.matchMedia && window.matchMedia('(display-mode: standalone)').matches;
      window.aoNoteIssue('appbar ' + kind + ': ' + JSON.stringify({ y: Math.round(y), down: down, disp: cs.display, tr: cs.translate, top: Math.round(r.top), bottom: Math.round(r.bottom), h: Math.round(r.height),
        inner: window.innerHeight, client: html.clientHeight, screen: screen.height, vvH: vv && Math.round(vv.height), vvTop: vv && Math.round(vv.offsetTop), appH: html.style.getPropertyValue('--app-h'), standalone: st,
        mid: mid && (mid.tagName + (mid.id ? '#' + mid.id : '') + (mid.className && typeof mid.className === 'string' ? '.' + mid.className.split(' ').slice(0, 2).join('.') : '')),
        body: b.className, html: html.className, active: a && a.tagName, page: (document.querySelector('.page.active') || {}).id }));
    }
    window.addEventListener('scroll', function () { if (!t) t = setTimeout(look, 300); }, { passive: true });
  })();

  // ---- 「＋投稿」 sheet on a plant page ----
  // three choices on every page (board 9 D3); on a plant page photo and seedling belong to that plant
  var _sheetOnEntry = false;
  var _hasMine = false;   // the new look: someone with a plant page sees 「記録した株に写真を足す」
  // 12-19 (Yuta 「では入口を一緒にして欲しい」, 12-01 「one entry point」): in the new look ＋投稿 is one way in, the
  // 株を追加 sheet itself (plant-register.js): 名前のある株 / 自分の実生 at its top, your plants and the 図鑑's names, a
  // new name, and for the team a folded 運営 line with the full forms. On a plant page it starts on that name.
  // Owner 12-20: no 「何を追加しますか」 chooser before it (the sheet's own 名前のある株 / 自分の実生 is the choice).
  // Logged out (the new look for everyone, later): the login sheet, and 株を追加 after the sign-in (plant-register.js
  // open → requireLogin 'plant-add'). The sheet below stays for 運営として投稿 and while the plant pages are off
  function oneEntrance() {
    if (!(window.aoNewUi && window.aoNewUi()) || !window.aoPlantRegister || !window.aoPlantRegister.wanted()) return false;
    if (window.aoOfficial && window.aoOfficial.on && window.aoOfficial.on()) return false;
    if (window._currentUser && !(window.aoPlantsOn && window.aoPlantsOn())) return false;
    openPlantForm();
    return true;
  }
  // 株を追加 (plant-register.js), on this page's name when it is a 図鑑 page one can add photos to.
  // o.choose (the 図鑑's own 株を追加, owner 12-21): the form opens with that name already chosen, never the photo picker
  function openPlantForm(o) {
    var onEntry = currentPage() === 'cultivar' && !!entryName(), ph = $('detail-add-photo-btn');
    // another person's seedling has no photo button: nothing of this page to start on
    var q = onEntry && ph && ph.style.display !== 'none' ? entryName().replace(' [Seedling]', '') : '';
    window._aoPlantIntent = null;
    if (window.aoPlantRegister && window.aoPlantRegister.wanted()) { window.aoPlantRegister.open({ q: q, name: o && o.choose && q ? q : '' }); return; }
    window._aoRegPrefill = { q: q, at: Date.now() };
    if (window.aoOpenPhotoPick) window.aoOpenPhotoPick();
  }
  // the 実生 form's 自分の株 switch opens the same form (plants.js seedLayout, 12-20)
  window.aoOpenPlantForm = openPlantForm;
  function openPostSheet() {
    var dlg = $('post-sheet');
    if (!dlg || typeof dlg.showModal !== 'function') return;
    if (oneEntrance()) return;
    var lz = window.aoPlantsLazy;
    if (document.documentElement.classList.contains('ao-new') && lz && !lz.ready() && !openPostSheet._waiting) {
      openPostSheet._waiting = true;
      lz.load().then(function () { openPostSheet._waiting = false; openPostSheet(); }, function () { openPostSheet._waiting = false; openPostSheet._failed = true; openPostSheet(); });
      return;
    }
    _sheetOnEntry = currentPage() === 'cultivar' && !!entryName();
    var std = document.querySelector('#page-cultivar .detail-standard');
    var h1 = document.querySelector('#page-cultivar h1');
    // the kind only (the new look puts a 「図鑑」 label inside the same line)
    var stdText = std ? Array.prototype.map.call(std.childNodes, function (n) { return n.nodeType === 1 && n.classList.contains('pl-zukan') ? '' : n.textContent; }).join('').trim() : '';
    $('post-sheet-kind').textContent = _sheetOnEntry ? stdText : '';
    // the new look (admin trial) adds plants: 何を追加しますか; everyone else's sheet keeps its title for now
    $('post-sheet-name').innerHTML = _sheetOnEntry && h1 ? h1.innerHTML : (window.aoNewUi && window.aoNewUi() ? '何を追加しますか' : '何を記録しますか');
    // 写真を追加 is the first row everywhere (owner, 12-01); off a plant page it opens the name chooser (photo-pick.js)
    $('post-sheet-photo-t').textContent = '写真を追加';
    $('post-sheet-photo-d').textContent = _sheetOnEntry ? 'このページの名前に、自分で撮った写真を' : '図鑑にある株に、自分で撮った写真を';
    // off a plant page the individual row leads to choosing a species; on one, the row below does it
    $('post-sheet-seedling-d').textContent = _sheetOnEntry ? '親の欄にこの名前を入れて、交配式と播種日' : '自分で種を播いた株の交配式と播種日';
    var ind = $('detail-add-individual'), sdl = $('detail-add-seedling'), rec = $('detail-add-record-btn'), ph = $('detail-add-photo-btn');
    $('post-sheet-entry-more').classList.toggle('d-none', !_sheetOnEntry);
    $('post-sheet-ind').classList.toggle('d-none', !_sheetOnEntry || !ind || ind.classList.contains('d-none'));
    dlg.querySelector('[data-post-act="record"]').parentNode.classList.toggle('d-none', !_sheetOnEntry || !rec || rec.style.display === 'none');
    // on a plant page without a photo button (another person's seedling) there is nothing to add a photo to
    dlg.querySelector('[data-post-act="photo"]').parentNode.classList.toggle('d-none', _sheetOnEntry && (!ph || ph.style.display === 'none'));
    dlg.querySelector('[data-post-act="seedling"]').parentNode.classList.toggle('d-none', _sheetOnEntry && (!sdl || sdl.classList.contains('d-none')));
    // the new look's rows (.ps-new; html.ao-new, admin only for now): every copy of a row, not only the first
    function rowsOf(a) { return Array.prototype.map.call(dlg.querySelectorAll('.ps-new [data-post-act="' + a + '"]'), function (b) { return b.closest('li') || b; }); }
    function hide(a, yes) { rowsOf(a).forEach(function (n) { n.classList.toggle('d-none', !!yes); }); }
    var noPhoto = _sheetOnEntry && (!ph || ph.style.display === 'none');
    hide('record', !_sheetOnEntry || !rec || rec.style.display === 'none');
    hide('photo', noPhoto);
    hide('plant', noPhoto || !(window.aoPlantsOn && window.aoPlantsOn()) || !!(window.aoOfficial && window.aoOfficial.on && window.aoOfficial.on()));
    hide('seedling', _sheetOnEntry && (!sdl || sdl.classList.contains('d-none')));
    hide('individual', !_sheetOnEntry || !ind || ind.classList.contains('d-none'));
    // the new look (12-19, Yuta: users record their own plants; the 図鑑 grows from the names): 由来の説 is for a
    // Hybrid/Clone name (a 原種's comes from the taxonomic sources); 記録した株に写真を足す once there is a plant;
    // the full new-name form and the named-individual form are the team's tools, a small line at the bottom
    if (window.aoNewUi && window.aoNewUi()) {
      var cd = (typeof cultivarData !== 'undefined' && cultivarData) || window.cultivarData || {};
      var ce = _sheetOnEntry ? cd[entryName()] : null;
      if (ce && ce._type === 'species') hide('record', true);
      var u0 = window._currentUser, adm = !!(u0 && u0.app_metadata && u0.app_metadata.role === 'admin');
      var pa = $('ps-admin'); if (pa) pa.classList.toggle('d-none', !adm);
      hide('myphoto', !_hasMine);
      if (!_hasMine && u0 && window._supabaseClient) {
        Promise.resolve(window._supabaseClient.rpc('list_plants', { p_cultivar_id: null, p_user_id: u0.id, p_limit: 1 })).then(function (r) {
          if (r && !r.error && Array.isArray(r.data) && r.data.length) { _hasMine = true; if (dlg.open) hide('myphoto', false); }
        }, function () {});
      }
    }
    var pd = $('ps-plant-d'); if (pd) pd.textContent = _sheetOnEntry ? 'このページの名前で、写真からあなたの株のページを作ります' : '名前と写真を選ぶだけで、あなたの株のページができます';
    dlg.showModal();
    var psName = $('post-sheet-name'); psName.setAttribute('tabindex', '-1'); psName.focus();
  }
  // off a plant page, a photo or an individual starts by choosing the name: a band under the top bar says so and
  // stays until a name is chosen or 「やめる」 (board 17 T214; it was a notice gone in two seconds)
  window.aoStartPick = function (act) {
    window._postIntent = { act: act, at: Date.now() };
    if (typeof navigateTo === 'function') navigateTo('explore', {});
    // phones: under the top bar; wide screens have no top bar (it is display:none), so under the header (11-24)
    var tb = $('topbar'), hd = document.querySelector('.header');
    var shown = function (el) { return !!el && getComputedStyle(el).display !== 'none'; };
    var bar = shown(tb) ? tb : (shown(hd) ? hd : (tb || document.body));
    var band = $('intent-band');
    if (!band) { band = document.createElement('div'); band.id = 'intent-band'; band.className = 'intent-band'; }
    if (band.parentNode !== bar) bar.appendChild(band);
    band.innerHTML = '<span>' + (act === 'photo' ? '写真を追加する名前を選んでください' : '原種Clone（ネームド個体）の原種を選んでください') + '</span><button type="button" id="intent-band-stop">やめる</button>';
    band.hidden = false;
    setTimeout(function () { var si = document.querySelector('#page-explore .search-bar__input'); if (si) si.focus(); }, 350);
  };
  // 「自分の株を記録する」: the photo flow with the plant page as the goal (photos → 名前 → 株のページ)
  window.aoStartPlantRecord = function () {
    // the new look (owner 12-21): the form first, signed in or not (signed out: the login, then the form)
    var off = window.aoOfficial && window.aoOfficial.on && window.aoOfficial.on();
    if (!off && window.aoNewUi && window.aoNewUi() && window.aoPlantRegister && window.aoPlantRegister.wanted()) { openPlantForm({ choose: true }); return; }
    window._aoPlantIntent = { at: Date.now() };
    var onEntry = currentPage() === 'cultivar' && !!entryName(), b = $('detail-add-photo-btn');
    if (onEntry && b && b.style.display !== 'none') { b.click(); return; }   // same tap → file chooser (iPhone)
    if (window.aoOpenPhotoPick) { window.aoOpenPhotoPick(); return; }
    window.aoStartPick('photo');
  };
  function endPick() { var band = $('intent-band'); if (band) band.hidden = true; }
  document.addEventListener('click', function (e) { if (e.target && e.target.id === 'intent-band-stop') { window._postIntent = null; window._aoPlantIntent = null; endPick(); } });
  // 「自分の株を記録する」 lasts while its photo flow runs: leaving for another kind of page drops it
  document.addEventListener('ao:page', function (e) { if (e.detail !== 'cultivar' && e.detail !== 'explore') window._aoPlantIntent = null; });
  document.addEventListener('ao:page', function (e) { if (e.detail === 'cultivar' || e.detail === 'top' || e.detail === 'mypost' || e.detail === 'contribute' || !window._postIntent) endPick(); });
  var ps = $('post-sheet');
  if (ps) ps.addEventListener('click', function (e) {
    if (e.target === ps) { ps.close(); return; }
    var b = e.target.closest('[data-post-act]');
    if (!b) return;
    var act = b.getAttribute('data-post-act');
    ps.close();
    // 閉じる only closes (it fell through to the new-name form, or the login sheet when logged out: 12-01)
    if (act === 'close') return;
    // 「自分の株を記録する」 (new look): the photo flow, ending on the plant page
    if (act === 'plant') { if (window.aoStartPlantRecord) window.aoStartPlantRecord(); return; }
    // 「記録した株に写真を足す」 (new look): the 自分の株を記録 sheet, which lists your plants first
    if (act === 'myphoto') { window._aoPlantIntent = null; if (window.aoOpenPhotoPick) window.aoOpenPhotoPick(); return; }
    // 「図鑑に写真だけ載せる」 (new look): the same photo flow with 「株のページには入れない」 chosen
    window._aoPlantIntent = (act === 'photo' && b.closest('.ps-new')) ? { mode: 'archive', at: Date.now() } : null;
    // each row hands over to the button that already does it (same login check, same form)
    if (typeof gtag === 'function') gtag('event', 'post_sheet_choice', { choice: act, on_entry: _sheetOnEntry ? 1 : 0 });
    var map = { photo: 'detail-add-photo-btn', record: 'detail-add-record-btn', individual: 'detail-add-individual', seedling: 'detail-add-seedling' };
    if (_sheetOnEntry && map[act]) { var el = $(map[act]); if (el) el.click(); return; }
    var base = (typeof _basePath !== 'undefined' ? _basePath : '/');
    if (act === 'photo' && window.aoOpenPhotoPick) {
      // off a plant page: the name is chosen in a sheet of its own, your own plants first (owner, 12-01 案A)
      window.aoOpenPhotoPick();
      return;
    }
    if (act === 'photo' || act === 'individual-any') {
      // off a plant page: the name is chosen first (any name, not only the ones without a photo); its page then
      // opens the photo sheet or the individual form by itself (board 15 B7)
      window.aoStartPick(act === 'photo' ? 'photo' : 'individual');
      return;
    }
    // seedling / new name: the contribute form (the header link carries the login check and the kind)
    var l = document.createElement('a');
    l.href = base + 'contribute'; l.setAttribute('data-nav', 'contribute');
    if (act === 'seedling') l.setAttribute('data-contribute-type', 'seedling');
    l.style.display = 'none'; document.body.appendChild(l); l.click(); l.remove();
  });

  // ---- posting in three steps (owner, 11-21; it was five): 名前と写真 → 由来（と交配親）→ 確認.
  //      The plant's own photos sit with its name (owner, 11-27: under the parents they read as the parents' photos).
  //      A seedling is chosen before the form opens, so it starts at the second step: 記録 → 確認 ----
  var STEPS = ['名前と写真', '由来', '確認'];
  var LAST = 3;
  function isSeedling() { return ((document.querySelector('#page-contribute input[name="cultivar-type"]:checked') || {}).value) === 'seedling'; }
  var step = 1, built = false;
  function page() { return $('page-contribute'); }
  function stepped() { var p = page(); return p && p.classList.contains('contribute--stepped'); }
  function editingOrIndividual() {
    var p = page();
    return !p || p.classList.contains('contribute--individual') || (typeof window.isContributeEditMode === 'function' && window.isContributeEditMode());
  }
  function build() {
    if (built) return;
    var p = page();
    var typeRadio = p.querySelector('input[name="cultivar-type"]');
    var typeGroup = typeRadio && typeRadio.closest('.form-group');
    var infoCard = typeGroup && typeGroup.closest('.card');
    var genusGroup = $('contribute-genus-select') && $('contribute-genus-select').closest('.form-group');
    var nameGroup = $('name-builder');
    var imgCard = $('contribute-upload-area') && $('contribute-upload-area').closest('.card');
    var originCard = $('origin-card');
    var submit = $('contribute-submit-btn');
    if (!typeGroup || !infoCard || !genusGroup || !nameGroup || !imgCard || !originCard || !submit) return;
    // the kind first, then the name: move the kind's group to the top of its card (ids unchanged)
    infoCard.insertBefore(typeGroup, infoCard.firstChild);
    typeGroup.setAttribute('data-cstep', '1');
    genusGroup.setAttribute('data-cstep', '1'); nameGroup.setAttribute('data-cstep', '1');
    infoCard.setAttribute('data-cstep', '1');
    Array.prototype.forEach.call(infoCard.children, function (c) { if (!c.hasAttribute('data-cstep')) c.setAttribute('data-cstep', '1'); });
    // the plant's photos come right after its name, on the first step; the second step is the origin and the parents
    originCard.setAttribute('data-cstep', '2');
    infoCard.insertAdjacentElement('afterend', imgCard);
    imgCard.setAttribute('data-cstep', '1');
    var imgHead = imgCard.querySelector('h2');
    if (imgHead) { imgHead.removeAttribute('data-i18n'); imgHead.textContent = '株の写真'; }
    // a seedling's own photos sit under its parents' photos: they say whose they are (card headings are hidden here; 12-01)
    var forSeed = document.createElement('p');
    forSeed.className = 'cstep-photo-for'; forSeed.id = 'cstep-photo-for'; forSeed.hidden = true;
    forSeed.textContent = 'この実生の写真（自分で育てている株）';
    imgCard.insertBefore(forSeed, imgCard.firstChild);
    // the last step: a label of what will be recorded, then the existing submit button
    var review = document.createElement('div');
    review.className = 'cstep-review'; review.id = 'cstep-review'; review.setAttribute('data-cstep', '3');
    submit.parentNode.insertBefore(review, submit);
    submit.setAttribute('data-cstep', '3');
    // heading line and bottom bar
    var head = document.createElement('div');
    head.className = 'cstep-head'; head.id = 'cstep-head';
    head.innerHTML = '<p class="cstep-head__label"><span class="num" id="cstep-count"></span> · <span id="cstep-name"></span></p><ol class="cstep-head__ticks">' + STEPS.map(function () { return '<li></li>'; }).join('') + '</ol>';
    infoCard.parentNode.insertBefore(head, infoCard);
    var bar = document.createElement('div');
    bar.className = 'cstep-bar'; bar.id = 'cstep-bar';
    bar.innerHTML = '<button type="button" class="btn btn--secondary" id="cstep-back">戻る</button><button type="button" class="btn btn--primary" id="cstep-next">次へ</button>';
    p.appendChild(bar);
    $('cstep-back').addEventListener('click', function () {
      if (step > 1 || history.length > 1) history.back();
      else if (typeof navigateTo === 'function') navigateTo('top');
    });
    $('cstep-next').addEventListener('click', function () {
      // 原種 + はい has two steps of its own: 名前と写真 → 由来, and records from the second (named.js)
      if (page().classList.contains('contribute--named') && window.aoNamedNext) { window.aoNamedNext(step); return; }
      if (step === LAST) { var sbtn = $('contribute-submit-btn'); if (sbtn) sbtn.click(); return; }
      if (!check(step)) return;
      // what is on screen is kept as a draft each time the person moves on (owner, 11-27)
      if (typeof window.saveContributeDraft === 'function') window.saveContributeDraft();
      // 写真と名前だけ for a wild species: nothing is asked on the second step, so it goes straight to the check
      var skip = step === 1 && window.aoQuickPost && window.aoQuickPost() && ctype() === 'species';
      go(skip ? LAST : step + 1, true);
    });
    // the kind and the name share the first step: choosing a kind only changes the name's fields below it.
    // A seedling has no first step (its name comes from the cross on the second)
    p.querySelectorAll('input[name="cultivar-type"]').forEach(function (r) {
      r.addEventListener('change', function () {
        if (!stepped()) return;
        // the person stays where they tapped (questions 1 and 2 are halfway down the page): only a seedling moves on to its step
        setTimeout(function () { if (isSeedling() ? step === 1 : false) go(2, false); else go(step, false, true); }, 60);
      });
    });
    // answering 1 or 2 brings the next question up, smoothly (owner, 12-01): only after a person's own tap (a form
    // reset or a link that picks the answers moves nothing), and only when the next question is not already in view
    function bringUp(next) {
      if (!next || !next.offsetParent || !stepped()) return;
      var r = next.getBoundingClientRect(), top = 64, bar = $('cstep-bar');
      var bottom = bar && bar.getClientRects().length ? bar.getBoundingClientRect().top : window.innerHeight; // the bar is fixed: offsetParent is always null
      // in view: its heading and its first answers (or the whole of it, when it is short) show between the bars
      if (r.top >= top - 8 && r.top + Math.min(r.height, 220) <= bottom) return;
      var calm = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      window.scrollTo({ top: Math.max(0, r.top + window.pageYOffset - top), behavior: calm ? 'auto' : 'smooth' });
    }
    // a person's own tap or key: a radio picked by the page's code (a reset, a link that picks the answers) fires no pointer
    var lastHand = 0;
    ['pointerdown', 'keydown'].forEach(function (t) { p.addEventListener(t, function (e) { if (e.isTrusted) lastHand = Date.now(); }, true); });
    function byHand() { return Date.now() - lastHand < 1500; }
    // click, not change: 原種 and いいえ are picked from the start, and tapping one of them moves on all the same
    p.addEventListener('click', function (e) {
      var nm = e.target && e.target.type === 'radio' && e.target.name;
      if (!byHand() || (nm !== 'cultivar-parentage' && nm !== 'kind-clone-yn')) return;
      // 1 → 2; 2 → 3 (原種・はい) or the name (every other answer)
      setTimeout(function () { bringUp(nm === 'cultivar-parentage' ? $('kind-clone-q') : p.classList.contains('contribute--named') ? $('contribute-named') : $('name-builder')); }, 180);
    });
    // the name's way of writing (a tile): the boxes it opens come up the same way
    p.addEventListener('click', function (e) {
      var tile = byHand() && e.target.closest && e.target.closest('#name-builder .nb-tile');
      if (tile) setTimeout(function () { bringUp($('nb-box')); }, 180);
    });
    p.addEventListener('click', function (e) {
      var o = e.target.closest && e.target.closest('[data-type-other]');
      if (!o) return;
      if (o.getAttribute('data-type-other') === 'individual') {
        // 1 原種 and 2 はい, here in the form (what was typed in the name comes along)
        if (window.aoNamedHere) window.aoNamedHere();
        return;
      }
      var sr = p.querySelector('input[name="cultivar-type"][value="seedling"]'); if (sr) sr.click();
    });
    // step 1 says the login comes at the end and nothing typed is lost (board 17 T216)
    var login = document.createElement('p');
    login.className = 'cstep-login'; login.id = 'cstep-login';
    login.textContent = '記録するときに Google のログインが要ります（入力した内容は残ります）。';
    typeGroup.insertBefore(login, typeGroup.firstChild);
    var up = p.querySelector('#contribute-upload-area .upload-area__text');
    // the photos go up through the photo sheet once the name is recorded: its frame, date and own-photo check (12-01)
    if (up) up.textContent = '写真を選ぶ・撮る · 3 枚まで（記録のあと、位置と日付を合わせて載せます）';
    review.addEventListener('click', function (e) { var a = e.target.closest('[data-goto]'); if (a) { e.preventDefault(); go(+a.getAttribute('data-goto'), true); } });
    built = true;
  }
  // a problem is said under its field, one line, and the field gets the focus (no stack of notices, board 17 T213)
  function fieldError(input, msg) {
    if (typeof clearAllFieldErrors === 'function') clearAllFieldErrors(page());
    if (input && typeof showFieldError === 'function') showFieldError(input, msg); else showToast(msg, true);
    if (input) { input.focus(); if (input.scrollIntoView) input.scrollIntoView({ block: 'center' }); }
    return false;
  }
  function ctype() { return (document.querySelector('#page-contribute input[name="cultivar-type"]:checked') || {}).value || 'species'; }
  // the line under a field goes as soon as the person types in it again
  document.addEventListener('input', function (e) {
    var t = e.target;
    if (t && t.classList && t.classList.contains('form-input--invalid') && t.closest('#page-contribute') && typeof clearFieldError === 'function') clearFieldError(t);
  });
  function check(n) {
    if (typeof clearAllFieldErrors === 'function') clearAllFieldErrors(page());
    if (n === 1 || (n === 2 && isSeedling())) {
      var sel = $('contribute-genus-select');
      if (sel && !sel.value) return fieldError(sel, '属を選んでください');
      var type = ctype();
      var q = (document.querySelector('#species-subcategory .chip.active') || {}).getAttribute ? document.querySelector('#species-subcategory .chip.active').getAttribute('data-subcategory') : 'species';
      var ep = $('nb-epithet'), ex = $('nb-extra'), cn = $('nb-cultivar');
      var nlSt = window.spNamelessState ? window.spNamelessState() : { on: false };
      if (type === 'species' && q === 'sp' && ex && !ex.value.trim() && !nlSt.on) return fieldError(ex, 'sp. の名前には、産地か呼び名が要ります（例: Peru）。分からなければ「名前なし」に');
      if (ep && !ep.hidden && !ep.closest('[hidden]') && ep.value.trim() && !/^[a-z]+(-[a-z]+)*$/.test(ep.value.trim().normalize ? ep.value.trim().normalize('NFKC') : ep.value.trim()))
        return fieldError(ep, '種小名は英字の小文字とハイフンだけで書きます（例: crystallinum）');
      // 原種 + Clone hangs off its species page (owner, 12-01), so the epithet is needed
      var spc1 = type === 'clone' && window.aoKindChoice && window.aoKindChoice().parentage === 'species';
      if (spc1 && ep && !ep.value.trim()) return fieldError(ep, '種小名を入れてください。種がわからない株は、1 の質問で「不明」を選んでください');
      var nm = $('cultivar-name-input');
      if (nm && !nm.value.trim()) {
        // 交配式が不明 is already ticked: what is missing is the name or number, which becomes the name (株を追加 layout, 12-20)
        var sfu = $('seedling-formula-unknown');
        if (type === 'seedling' && page().classList.contains('contribute--seedf') && sfu && sfu.checked && $('nb-seedlabel')) return fieldError($('nb-seedlabel'), '「交配式が不明」のときは、個体名・番号を入れてください（名前になります）');
        var f = window.nameBuilderPrimaryField ? window.nameBuilderPrimaryField(type) : null;
        if (f && f.id === 'nb-tiles') return fieldError(f, '名札に近い書き方を選んで、名前を入れてください');
        return fieldError(f || document.querySelector('#name-builder input:not([readonly])'), type === 'clone' || type === 'hybrid' ? 'この欄に名前を入れてください（引用符は要りません）' : type === 'seedling' ? '母と父を入れるか、「交配式が不明」を選んでください' : 'この欄に種小名を入れてください');
      }
      var dup = $('duplicate-alert');
      if (dup && dup.getAttribute('data-kind') === 'exact' && dup.offsetParent) return fieldError(nm, 'この名前はもう収録されています。写真や記録はその名前のページから足せます');
    }
    // years out of range (98, 2098) are stopped here, on the step that holds them (12-07)
    if (n === 2 && !isSeedling() && window.aoYearProblem) {
      var yt = ctype(), yp = (yt === 'species' || yt === 'clone' || yt === 'hybrid') ? window.aoYearProblem(window.aoYearFields['sf-' + yt]) : null;
      if (yp) return fieldError(yp.el, yp.msg);
    }
    // 写真と名前だけ: the parents are asked only if known, so an empty pair goes on (11-27)
    if (n === 2 && ctype() === 'hybrid' && !(window.aoQuickPost && window.aoQuickPost())) {
      var hb = document.querySelectorAll('#hybrid-formula-inputs input');
      var known = hb.length >= 2 && hb[0].value.trim() && hb[1].value.trim();
      var fu = $('hybrid-formula-unknown'), fc = $('hybrid-formula-complex');
      if (!known && !(fu && fu.checked) && !(fc && fc.checked)) return fieldError(hb[0], '親を 2 つ入れるか、「親が不明」「複合交配」のどちらかを選んでください');
    }
    return true;
  }
  // 書き方の例: a tap puts the example's opening into the body (only into an empty box)
  document.addEventListener('click', function (e) {
    var b = e.target.closest && e.target.closest('[data-words-ex]');
    if (!b) return;
    var box = $('sf-notes');
    if (!box) return;
    var ex = b.getAttribute('data-words-ex'), start = ex.indexOf('例: ');
    var text = start === -1 ? '' : ex.slice(start + 3);
    if (!box.value.trim()) box.value = text;
    box.focus();
    var at = box.value.indexOf('〇〇'); if (at !== -1 && box.setSelectionRange) box.setSelectionRange(at, at + 2);
    if (typeof gtag === 'function') gtag('event', 'words_example', { kind: b.textContent });
  });
  // the parents' fields step aside when the person says the parents are unknown or many
  document.addEventListener('change', function (e) {
    if (!e.target || (e.target.id !== 'hybrid-formula-unknown' && e.target.id !== 'hybrid-formula-complex')) return;
    var other = $(e.target.id === 'hybrid-formula-unknown' ? 'hybrid-formula-complex' : 'hybrid-formula-unknown');
    if (e.target.checked && other) other.checked = false;
    var off = ($('hybrid-formula-unknown') || {}).checked || ($('hybrid-formula-complex') || {}).checked;
    document.querySelectorAll('#hybrid-formula-inputs input').forEach(function (i) { i.disabled = !!off; });
  });
  // capitals: a word of a Clone / Hybrid name that starts in lower case is offered once in title case (not forced:
  // 'Angels dream' stays as its breeder wrote it)
  function titleSuggestion() {
    var t = ctype();
    if (t !== 'clone' && t !== 'hybrid') return '';
    var cn = $('nb-cultivar'); if (!cn) return '';
    var v = cn.value.trim(); if (!v) return '';
    if (t === 'hybrid' && window.aoCrossParts && window.aoCrossParts(v)) return '';   // a cross: species names stay lower case
    var SMALL = ['of', 'de', 'la', 'del', 'van', 'von', 'x', 'and', 'the', 'y', 'e'];
    var out = v.split(/(\s+)/).map(function (w, i) {
      if (/^\s+$/.test(w) || !/^[a-z]/.test(w) || (i > 0 && SMALL.indexOf(w) !== -1)) return w;
      return w.charAt(0).toUpperCase() + w.slice(1);
    }).join('');
    return out !== v ? out : '';
  }
  function val(id) { var el = $(id); return el ? String(el.value || '').trim() : ''; }
  function review() {
    var type = (document.querySelector('#page-contribute input[name="cultivar-type"]:checked') || {}).value || 'species';
    var genus = ($('contribute-genus-select') || {}).value || 'Anthurium';
    var full = window.buildContributeFullName ? window.buildContributeFullName(genus, type, val('cultivar-name-input')) : val('cultivar-name-input');
    var sciHtml = function (t) { return typeof italicizeSciNames === 'function' ? italicizeSciNames(esc(t)) : esc(t); };
    var subChip = document.querySelector('#species-subcategory .chip.active');
    var sub = subChip ? subChip.getAttribute('data-subcategory') || '' : '';
    var kinds = { species: '原種', hybrid: 'Hybrid', clone: 'Clone', seedling: '実生' };
    var kindLine = (type !== 'seedling' && window.aoKindChoice ? window.aoKindChoice().label : kinds[type]) + (type === 'species' && sub && sub !== 'species' ? '（未記載 ' + esc(sub) + '.）' : '');
    var words = val('sf-notes');
    var pair = function (sel) { var ins = document.querySelectorAll(sel + ' input'); return ins.length >= 2 ? [ins[0].value.trim(), ins[1].value.trim()] : ['', '']; };
    var pp = type === 'clone' ? pair('#formula-inputs') : type === 'hybrid' ? pair('#hybrid-formula-inputs') : type === 'seedling' ? pair('#seedling-formula-inputs') : ['', ''];
    var known = function (n) { if (!n) return ''; var hit = window.findContributeDuplicate ? window.findContributeDuplicate(/^[A-Z][a-z]+ /.test(n) ? n : genus + ' ' + n, genus).exact : null; return sciHtml(n) + ' <span class="cstep-tag">' + (hit ? '登録済み' : '未登録') + '</span>'; };
    var cross = pp[0] || pp[1] ? known(pp[0] || '不明') + ' × ' + known(pp[1] || '不明') : '';
    var FIELD = { author_name: '記載者', publication_year: '発表年', collector: '採集者', collection_year: '採集年', type_locality: 'タイプ産地', known_habitats: '分布' };
    // what the record gate will say about this draft
    var hfu = $('hybrid-formula-unknown'), hfc = $('hybrid-formula-complex');
    var draftFs = type === 'hybrid' && !(pp[0] && pp[1]) ? (hfc && hfc.checked ? 'complex' : hfu && hfu.checked ? 'unknown' : null) : null;
    var draft = { _type: type, _formulaStatus: draftFs, origins: [{ trust: 30, source_type: 'manual', body: words, structured: { origin_type: type, author_name: val('sf-author-name'), publication_year: val('sf-publication-year'), type_locality: val('sf-type-locality'), known_habitats: val('sf-known-habitats'), namer: val('sf-clone-namer'), breeder: val('sf-hybrid-breeder') || val('creator-name-input'), sowing_date: type === 'seedling' ? val('sf-sowing-date') : '', formula: (pp[0] && pp[1]) ? { parentA: pp[0], parentB: pp[1] } : null } }] };
    // a seedling is never folded under 「記録が足りない名前」 (the lists and the page take every seedling as 'ok': the
    // entry list here, app-core.js and pages.js), so the gate is not asked for one: asked, it read a seedling with a
    // cross as short (12-20, §6 of the seedling form's redesign)
    var gate = '';
    try { gate = type === 'seedling' ? 'ok' : typeof window.recordStateOf === 'function' ? window.recordStateOf(full, draft, { type: type }) : ''; } catch (e) { gate = ''; }
    var priv = $('seedling-private') && $('seedling-private').checked && type === 'seedling';
    var short = type === 'species' ? '記載者と発表年、または出典' : '作出者か交配式、または出典';
    var scope = priv ? 'あなただけが見られます（自分だけの実生）'
      : gate && gate !== 'ok' ? '載ります。ただ、このままだと一覧の終わりの「記録が足りない名前」にまとめられます。' + short + 'を足すと、ふつうに並びます'
      : '一覧・検索に出て、共有もできます';
    // 原種 + Clone is recorded as a numbered individual of its species (owner, 12-01): which species page, and
    // whether that page is already here or is made now with the name only
    var spc = type === 'clone' && window.aoKindChoice && window.aoKindChoice().parentage === 'species';
    var spEp = spc ? val('nb-epithet').toLowerCase().replace(/\s+/g, '') : '';
    var spName = spEp ? genus + ' ' + spEp : '';
    var spHit = spName && window.findContributeDuplicate ? window.findContributeDuplicate(spName, genus).exact : null;
    if (spc && !priv) scope = spName ? '原種「' + (spHit || spName) + '」のページに、原種Clone（ネームド個体）として並びます' : scope;
    var hf = $('hybrid-formula-unknown'), hc = $('hybrid-formula-complex');
    var crossText = cross || (type === 'hybrid' && hc && hc.checked ? '複合交配（2 つに書けない）' : type === 'hybrid' && hf && hf.checked ? '親が不明' : '');
    var rows = [
      ['登録名', sciHtml(full.replace(' [Seedling]', '')), 1],
      ['区分', spc ? '原種Clone（ネームド個体）' : esc(kindLine), 1],
      ['本文', words ? '<span class="cstep-words">' + esc(words) + '</span><span class="cstep-note">あなたの文のまま載ります。編集部と AI は書き換えません</span>' : '<span class="absent">（本文なし。項目から 1 行を作ります）</span>', 2]
    ];
    if (spc) rows.splice(2, 0, ['原種のページ', spName ? sciHtml(spHit || spName) + ' <span class="cstep-tag">' + (spHit ? '登録済み' : '未登録') + '</span>'
      + (spHit ? '' : '<span class="cstep-note">名前だけの原種のページを一緒に作ります。この株の由来や写真は、原種のページには入りません</span>') : '<span class="absent">（種小名がありません）</span>', 1]);
    // only the rows that belong to this kind (board 17 T216)
    if (type !== 'species') rows.push(['交配式', crossText ? (cross ? crossText : esc(crossText)) : '<span class="absent">（なし）</span>', 2]);
    rows.push(['公開の範囲', esc(scope), 1]);
    var photos = document.querySelectorAll('#contribute-preview img').length;
    var html = '<div class="specimen">' + rows.map(function (r) {
      return '<div class="specimen__cell"><span class="specimen__k">' + esc(r[0]) + '</span><span class="specimen__v"><span>' + r[1] + '</span> <a href="#" class="cstep-fix" data-goto="' + r[2] + '">直す</a></span></div>';
    }).join('') + '</div>';
    html += '<p class="cstep-review__scope">写真 ' + (photos ? photos + ' 枚' : 'なし（あとから足せます）') + '</p>';
    if (window.aoQuickPost && window.aoQuickPost()) html += '<p class="cstep-quick">写真と名前だけの投稿です。確認待ちとして載り、一覧では「記録が足りない名前」にまとめられます。区分や由来がそろうと、ふつうに並びます。</p>';
    // a name one or two letters from one already here: asked once more, here, before it is recorded (11-27)
    var near = [];
    try { near = window.findContributeDuplicate ? window.findContributeDuplicate(full, genus).near : []; } catch (e) { near = []; }
    if (near.length) {
      html += '<div class="cstep-near"><p class="cstep-near__q">似た名前がもうあります。打ち間違いではありませんか？</p><ul>' + near.map(function (n) {
        var nm = n.replace(' [Seedling]', '');
        return '<li>' + sciHtml(nm) + ' <a href="' + esc(aoEntryHref(n)) + '" data-nav="cultivar" data-key="' + esc(n) + '">この名前のページを見る</a></li>';
      }).join('') + '</ul><p class="cstep-note">同じ植物なら、そのページから写真や記録を足せます。別の植物なら、このまま記録して大丈夫です。<a href="#" class="cstep-fix" data-goto="1">名前を直す</a></p></div>';
    }
    // the scientific-name check's note, said once more before recording (item 2, 11-27)
    var nc = window.aoNameCheck ? window.aoNameCheck() : null;
    if (nc) html += nc;
    var sug = titleSuggestion();
    if (sug) html += '<p class="cstep-suggest">表記の確認: <b>\'' + esc(sug) + '\'</b> ではありませんか？ <button type="button" class="cstep-suggest__btn" data-title-fix="' + esc(sug) + '">こちらにする</button> <span class="cstep-note">作出者の書いたとおりなら、このままで大丈夫です</span></p>';
    $('cstep-review').innerHTML = html;
  }
  document.addEventListener('click', function (e) {
    var b = e.target.closest && e.target.closest('[data-title-fix]');
    if (!b) return;
    var cn = $('nb-cultivar'); if (!cn) return;
    cn.value = b.getAttribute('data-title-fix');
    cn.dispatchEvent(new Event('input', { bubbles: true }));
    setTimeout(review, 50);
  });
  window.aoContributeReview = function () { if ($('cstep-review') && step === LAST) review(); };
  // keep: redraw the step where the person is (a choice on screen changed which step this is), without the jump to the top
  function go(n, push, keep) {
    var seed = isSeedling(), first = seed ? 2 : 1;
    // the new look lays a seedling's form out as 株を追加 (plants.js seedLayout, 12-20); any other kind, the old look
    // and a form that is no longer a seedling's get every field back where it was
    var sf = !!(seed && window.aoNewUi && window.aoNewUi() && window.aoPlants && window.aoPlants.seedLayout);
    if (window.aoPlants && window.aoPlants.seedLayout) window.aoPlants.seedLayout(sf);
    sf = sf && page().classList.contains('contribute--seedf');
    n = Math.max(first, Math.min(LAST, n));
    step = n;
    var p = page();
    p.querySelectorAll('[data-cstep]').forEach(function (el) {
      var at = el.getAttribute('data-cstep').split(' ');
      // a seedling's name (label, registered name) sits with its cross on the one recording step
      var show = at.indexOf(String(n)) !== -1 || (seed && n === 2 && at.indexOf('1') !== -1);
      el.classList.toggle('cstep-off', !show);
    });
    var named = p.classList.contains('contribute--named');
    if (named && n > 2) { n = 2; step = 2; }
    $('cstep-count').textContent = named ? n + ' / 2' : (n - first + 1) + ' / ' + (LAST - first + 1);
    $('cstep-name').textContent = named ? STEPS[n - 1] : seed && n === 2 ? '記録' : n === 2 && ctype() !== 'species' ? '由来と交配親' : STEPS[n - 1];
    // a seedling's name comes from its cross, so its photos come after the cross; any other kind has them under the name
    var ic = $('contribute-upload-area') && $('contribute-upload-area').closest('.card'), oc = $('origin-card');
    // (laid out as 株を追加, the photos stay in ② 写真)
    if (ic && oc && !sf) { if (seed && oc.nextElementSibling !== ic) oc.insertAdjacentElement('afterend', ic); else if (!seed && ic.nextElementSibling !== oc) oc.insertAdjacentElement('beforebegin', ic); }
    var pf = $('cstep-photo-for'); if (pf) pf.hidden = !seed;
    Array.prototype.forEach.call($('cstep-head').querySelectorAll('li'), function (li, i) { li.classList.toggle('is-done', i < n); li.hidden = (seed && i === 0) || (named && i === 2); });
    $('cstep-back').textContent = n === first ? 'やめる' : '戻る';
    // the last step: the bar's main button records (the form's own submit button is hidden while stepped)
    $('cstep-next').textContent = sf ? (n === LAST ? 'この内容で追加' : '確認へ') : named ? (n === 2 ? '登録する' : '次へ') : n === LAST ? 'この内容で記録する' : '次へ';
    var ttl = $('contribute-page-title'); if (ttl) ttl.textContent = sf ? '株を追加' : seed ? '実生を記録' : '新しい種・品種を登録';
    if (n === LAST) review();
    p.setAttribute('data-cstep-now', String(n === first ? 1 : n));
    if (sf && window.aoPlants.seedWhy) window.aoPlants.seedWhy();
    var ln = $('cstep-login'); if (ln) ln.hidden = !!window._currentUser;
    if (keep) return;
    // a name-check notice from the previous step is not left on screen (R8)
    document.querySelectorAll('#toast-container .toast-error').forEach(function (t) { t.remove(); });
    if (push) history.pushState({ page: 'contribute', cstep: n }, '', location.href);
    if (typeof gtag === 'function') gtag('event', 'contribute_step', { step: n });
    window.scrollTo(0, 0);
  }
  function stepperInit() {
    var p = page();
    if (!p) return;
    var want = on() && !editingOrIndividual();
    if (!want) {
      // editing, 原種Clone: the one-page form, with every field where it was (plants.js seedLayout)
      if (window.aoPlants && window.aoPlants.seedLayout) window.aoPlants.seedLayout(false);
      p.classList.remove('contribute--stepped');
      p.querySelectorAll('.cstep-off').forEach(function (el) { el.classList.remove('cstep-off'); });
      document.body.classList.remove('appbar-hidden');
      document.body.classList.remove('cstep-on');
      return;
    }
    build();
    if (!built) return;
    p.classList.add('contribute--stepped');
    document.body.classList.add('appbar-hidden');
    document.body.classList.add('cstep-on');
    // the one genus that is open is chosen for the person
    var sel = $('contribute-genus-select');
    if (sel) {
      var opts = Array.prototype.filter.call(sel.options, function (o) { return !o.disabled && o.value; });
      if (opts.length === 1) {
        if (!sel.value) { sel.value = opts[0].value; sel.dispatchEvent(new Event('change', { bubbles: true })); }
        var grp = sel.closest('.form-group');
        if (grp && !grp.querySelector('.cstep-genus')) { var line = document.createElement('p'); line.className = 'cstep-genus'; line.innerHTML = '属 <i>' + esc(opts[0].textContent.trim()) + '</i>'; grp.appendChild(line); }
        if (grp) grp.classList.add('cstep-one-genus');
      }
    }
    // this runs inside navigateTo, before the form's own history entry is made: marking the entry now marked the page
    // the person came from as step 1, so Back stayed on the form with the old address (11-28). Mark it once it exists.
    var st = history.state && history.state.page === 'contribute' && history.state.cstep;
    go(st || 1, false);
    if (!st) setTimeout(function () {
      if (currentPage() === 'contribute' && !(history.state && history.state.cstep)) history.replaceState(Object.assign({}, history.state || {}, { page: 'contribute', cstep: 1 }), '', location.href);
    }, 0);
  }
  // editing an entry or adding an individual uses the one-page form
  ['enterEditMode', 'exitEditMode', 'setIndividualMode'].forEach(function (fn) {
    var orig = window[fn];
    if (typeof orig !== 'function') return;
    window[fn] = function () { var r = orig.apply(this, arguments); if (currentPage() === 'contribute') stepperInit(); return r; };
  });
  window.addEventListener('popstate', function (e) {
    if (e.state && e.state.page === 'contribute' && e.state.cstep && stepped()) setTimeout(function () { go(e.state.cstep, false); }, 0);
  });
  // named.js moves 原種 + はい between its two steps with the same step line, bar and Back
  window.aoCstep = { go: function (n, push) { if (stepped()) go(n, push); }, now: function () { return stepped() ? step : 1; },
    // relabel the step line and the bar where the person is, without moving the page
    refresh: function () { if (stepped()) go(step, false, true); } };
  document.addEventListener('ao:page', function (e) { if (e.detail !== 'contribute') document.body.classList.remove('cstep-on'); });
  // a failed check on submit points at a field in some step: show that step
  var sb = $('contribute-submit-btn');
  if (sb) sb.addEventListener('click', function () {
    if (!stepped()) return;
    setTimeout(function () {
      var bad = document.querySelector('#page-contribute .form-input--invalid');
      var holder = bad && bad.closest('[data-cstep]');
      if (holder) go(+holder.getAttribute('data-cstep').split(' ').pop(), true);
    }, 50);
  });

  // ---- 自分の株 (§4-6, board 14 T181): the person's entries as list lines, each with 写真を追加 · 記録を追加 ----
  var _loadMyPostsPlain = null;
  function loadMine() {
    var grid = $('mypost-grid'), emptyMsg = $('mypost-empty'), loginMsg = $('mypost-login-msg');
    if (!grid) return;
    grid.className = 'mypost-list';
    if (!window._currentUser) {
      grid.innerHTML = '<p class="mypost-login"><button type="button" class="btn btn--primary" id="mypost-login-btn">Google でログイン</button></p>';
      if (loginMsg) { loginMsg.style.display = ''; loginMsg.classList.remove('d-none'); }
      if (emptyMsg) emptyMsg.style.display = 'none';
      var lb = $('mypost-login-btn');
      if (lb) lb.addEventListener('click', function () { if (window.requireLogin) window.requireLogin({ a: 'mypost', path: (typeof _basePath !== 'undefined' ? _basePath : '/') + 'mypost' }); });
      if (!(aoNewMine() && window.aoPlants && window.aoPlants.drawMineSample && window.aoPlants.drawMineSample(grid, MINE_EXAMPLE_USER, function () { drawMineExample(grid); }))) drawMineExample(grid);
      return;
    }
    if (loginMsg) loginMsg.style.display = 'none';
    if (window.aoPlants && window.aoPlants.drawMineSection) window.aoPlants.drawMineSection();
    var sbc = window._supabaseClient;
    if (!sbc) return;
    grid.innerHTML = '<p class="text-muted">読み込み中…</p>';
    var meId = window._currentUser.id;
    Promise.all([
      sbc.from('cultivars').select('id, genus, cultivar_name, type, created_at, origins, tags, is_private')
        .eq('user_id', meId).order('created_at', { ascending: false }).limit(200),
      // the names the person put photos on, also when someone else recorded the name (T199 B14)
      sbc.from('cultivar_images').select('cultivar_name, created_at, as_official').eq('user_id', meId).order('created_at', { ascending: false }).limit(300)
    ]).then(function (both) {
        var res = both[0], mine = both[1];
        if (res.error) { grid.innerHTML = '<p class="error-text">読み込めませんでした。もう一度開いてください</p>'; return; }
        var rows = (res.data || []).filter(function (r) { return (r.tags || []).indexOf('official_post') === -1; });
        var have = {};
        rows.forEach(function (r) { have[String(r.cultivar_name || '').replace(' [Seedling]', '')] = 1; });
        ((mine && mine.data) || []).forEach(function (i) {
          var n = i.cultivar_name, c = (typeof cultivarData !== 'undefined') && cultivarData[n];
          // a photo the team put up for its photographer is not the admin's own plant (12-05)
          if (!n || have[n] || !c || i.as_official === true) return;
          have[n] = 1;
          rows.push({ id: c._id, genus: n.split(' ')[0], cultivar_name: n, type: c._type || 'species', created_at: i.created_at, origins: c.origins || [], tags: c._tags || [], is_private: false, _photoOnly: true });
        });
        if (!rows.length) {
          // nothing yet: just the way to start (the allowance shows once it matters, board 14 T181)
          grid.innerHTML = '';
          if (emptyMsg) { emptyMsg.style.display = ''; emptyMsg.classList.remove('d-none'); }
          return;
        }
        if (emptyMsg) emptyMsg.style.display = 'none';
        // photos are filed under the shown name (a seedling without ' [Seedling]')
        var shown = function (n) { return String(n || '').replace(' [Seedling]', ''); };
        var names = rows.map(function (r) { return shown(r.cultivar_name); });
        // newest photo first: it is the thumbnail and its date is the line's date
        return sbc.from('cultivar_images').select('cultivar_name, storage_path, created_at, taken_on').in('cultivar_name', names).order('created_at', { ascending: false }).then(function (ir) {
          var count = {}, first = {}, lastAt = {};
          (ir.data || []).forEach(function (i) {
            count[i.cultivar_name] = (count[i.cultivar_name] || 0) + 1;
            if (!first[i.cultivar_name]) { first[i.cultivar_name] = i.storage_path; lastAt[i.cultivar_name] = i.taken_on ? { label: L('撮影', 'taken'), day: i.taken_on } : { label: L('写真', 'photo'), day: i.created_at }; }
          });
          rows.forEach(function (r) { count[r.cultivar_name] = count[shown(r.cultivar_name)]; first[r.cultivar_name] = first[shown(r.cultivar_name)]; lastAt[r.cultivar_name] = lastAt[shown(r.cultivar_name)]; });
          var priv = rows.filter(function (r) { return r.is_private; }).length;
          var seeds = rows.filter(function (r) { return r.type === 'seedling'; }).length;
          var day = function (t) { return t ? String(t).slice(0, 10).replace(/-/g, '.') : ''; };
          var foldQ = typeof foldName === 'function' ? foldName : function (t) { return String(t || '').toLowerCase(); };
          var baseUrl = window._SUPABASE_URL || '';
          var items = [];
          rows.forEach(function (r) {
            var cached = (typeof cultivarData !== 'undefined' && cultivarData[r.cultivar_name]) || null;
            var origins = (r.origins || []).filter(function (o) { return !(o && o._type === 'formula'); });
            var d = window._describeEntry(r.cultivar_name, cached || { origins: origins, _type: r.type, _id: r.id, tags: r.tags }, r.type);
            var thumb = first[r.cultivar_name] && baseUrl ? (window.galleryImg ? window.galleryImg(first[r.cultivar_name], 120) : baseUrl + '/storage/v1/object/public/gallery-images/' + first[r.cultivar_name]) : '';
            var line = window.entryLine(d, { thumb: thumb, noPerson: true });
            var n = count[r.cultivar_name] || 0;
            var seedling = r.type === 'seedling' && !r._photoOnly;
            var acts = (r._photoOnly ? '<span class="mypost-acts__note">' + L('写真を載せた名前', 'A name you put photos on') + '</span> ' : '')
              + '<button type="button" data-my="pick" data-key="' + esc(r.cultivar_name) + '">' + (seedling ? esc(T('seedling_add_growth')) : L('写真を追加', 'Add photo')) + '</button>'
                + (r.type === 'seedling' ? '' : (LABEL ? ' ' : ' · ') + '<button type="button" data-my="record" data-key="' + esc(r.cultivar_name) + '">' + L('記録を追加', 'Add a record') + '</button>')
                // 個人の株ページ (12-19, admin-only new look): a name already posted becomes a plant page in one tap
                + (window.aoNewUi && window.aoNewUi() && r.id ? (LABEL ? ' ' : ' · ') + '<button type="button" data-pl-mk="' + esc(r.id) + '" data-key="' + esc(r.cultivar_name) + '">' + L('株のページへ', 'Plant page') + '</button>' : '');
            // the last photo's day (撮影 when the photo carries it), else the day the plant was added
            var last = lastAt[r.cultivar_name];
            var sep = LABEL && window.currentLang !== 'en' ? '、' : LABEL ? ', ' : ' · ';
            var meta = n ? L('写真', n === 1 ? 'Photo' : 'Photos') + ' <span class="num">' + n + '</span>' + sep + last.label + ' <span class="num">' + esc(day(last.day)) + '</span>' : L('写真なし', 'No photo') + sep + L('登録', 'added') + ' <span class="num">' + esc(day(r.created_at)) + '</span>';
            // a seedling: 公開 / 非公開 on its own line, one tap (owner, 12-01)
            var pv = seedling && r.id && window.aoPrivacySwitch ? '<span class="mypost-pv">' + window.aoPrivacySwitch(r.id, !!r.is_private, { small: true }) + '</span>' : '';
            line = line.replace(/<\/li>$/, '<p class="mypost-acts"><span class="mypost-acts__meta">' + meta + '</span>' + acts + pv + '</p></li>');
            if (seedling && r.id) line = line.replace('<li class="entry"', '<li class="entry entry--pv" data-pv-for="' + esc(r.id) + '" data-pv-state="' + (r.is_private ? 'private' : 'public') + '"');
            items.push({ r: r, n: n, name: d.shownName || shown(r.cultivar_name), fold: foldQ(shown(r.cultivar_name)), at: n ? String(last.day) : '', html: line });
          });
          var state = { f: 'all', sort: 'new', q: '' };
          var many = items.length >= 8;
          var noPhoto = items.filter(function (x) { return !x.n; }).length;
          // the new look (admin trial): these are names, the plants themselves are the cards above (利用者役 12-19)
          var aoN = !!(window.aoNewUi && window.aoNewUi());
          var head = '<p class="mypost-counts">' + (aoN ? L('載せた名前', 'Names you posted') : L('株', 'Plants')) + ' <span class="num">' + items.length + '</span><span class="mypost-counts__priv"' + (priv ? '' : ' hidden') + '> · ' + L('自分だけ', 'Only me') + ' <span class="num">' + priv + '</span></span></p>'
            + '<div id="mypost-updates"></div>'
            + (noPhoto ? '<p class="mypost-next"><button type="button" data-my-filter="nophoto"><span class="mypost-next__t">' + L('写真のない' + (aoN ? '名前' : '株') + 'が', (aoN ? 'Names' : 'Plants') + ' without a photo: ') + '<span class="num">' + noPhoto + '</span>' + L('件あります', '') + ' <span class="mypost-next__go">' + L('→ 写真を足す', '→ Add photos') + '</span></span></button></p>' : '');
          if (many) {
            var chip = function (k, label) { return '<button type="button" class="chip" aria-pressed="' + (k === 'all') + '" data-my-filter="' + k + '">' + label + '</button>'; };
            head += '<div class="mypost-tools"><div class="chips">' + chip('all', L('すべて', 'All')) + (noPhoto ? chip('nophoto', L('写真なし', 'No photo')) : '') + (seeds ? chip('seedling', L('実生', 'Seedling')) : '') + (priv ? chip('private', L('自分だけ', 'Only me')) : '') + '</div>'
              + '<div class="mypost-tools__row"><input type="search" class="form-input" id="mypost-q" placeholder="' + (aoN ? L('載せた名前を絞り込む', 'Filter posted names') : L('名前で絞り込む', 'Filter by name')) + '" aria-label="' + (aoN ? L('載せた名前を絞り込む', 'Filter posted names') : L('名前で絞り込む', 'Filter by name')) + '" autocomplete="off" autocapitalize="off" autocorrect="off" spellcheck="false">'
              + '<select class="form-input" id="mypost-sort" aria-label="' + L('並べ替え', 'Sort') + '"><option value="new">' + L('新しい順', 'Newest') + '</option><option value="name">' + L('名前順', 'By name') + '</option><option value="old-photo">' + L('写真が古い順', 'Oldest photo first') + '</option></select></div></div>';
          }
          // the seedling allowance and the members' notice: only once the count gets near the free 20 (board 10: when it matters)
          var foot = (seeds >= 15 && !window._MEMBER_PAUSED ? '<p class="mypost-quota">' + L('実生', 'Seedlings') + ' <span class="num">' + seeds + ' / 20</span>' + L('（無料）', ' (free)') + ' <span id="mypost-notify"></span></p>' : '')
            + '<p class="mypost-foot"><button type="button" class="mypost-notify-btn" data-my-export>' + L('記録を書き出す（CSV）', 'Export records (CSV)') + '</button></p>';
          grid.innerHTML = head + '<p class="mypost-filtered" hidden><span></span> <button type="button" class="mypost-notify-btn" data-my-filter="all">' + L('すべて表示', 'Show all') + '</button></p><ol class="entries" id="mypost-entries"></ol>' + foot;
          // a switch changed: the list keeps the new state when it is drawn again, and the count follows
          if (window._mypostPv) document.removeEventListener('ao:seedling-privacy', window._mypostPv);
          document.addEventListener('ao:seedling-privacy', window._mypostPv = function (ev) {
            var hit = items.filter(function (x) { return String(x.r.id) === ev.detail.id && x.r.type === 'seedling'; })[0];
            if (!hit) return;
            hit.r.is_private = ev.detail.private;
            var st = ev.detail.private ? 'private' : 'public', other = ev.detail.private ? 'public' : 'private';
            hit.html = hit.html.replace('data-pv-state="' + other + '"', 'data-pv-state="' + st + '"').replace('data-pv-state="' + other + '"', 'data-pv-state="' + st + '"')
              .replace(/(data-pv-to="public" aria-pressed=")(true|false)/, '$1' + !ev.detail.private).replace(/(data-pv-to="private" aria-pressed=")(true|false)/, '$1' + ev.detail.private);
            var np = items.filter(function (x) { return x.r.is_private; }).length;
            var pc = grid.querySelector('.mypost-counts__priv');
            if (pc) { pc.hidden = !np; pc.querySelector('.num').textContent = np; }
          });
          function draw() {
            var list = items.filter(function (x) {
              if (state.f === 'nophoto' && x.n) return false;
              if (state.f === 'seedling' && x.r.type !== 'seedling') return false;
              if (state.f === 'private' && !x.r.is_private) return false;
              return !state.q || x.fold.indexOf(state.q) !== -1;
            });
            if (state.sort === 'name') list.sort(function (a, b) { return a.name.localeCompare(b.name); });
            // 写真が古い順: plants without a photo first, then the longest since a photo
            if (state.sort === 'old-photo') list.sort(function (a, b) { return (a.at || '0').localeCompare(b.at || '0'); });
            $('mypost-entries').innerHTML = list.map(function (x) { return x.html; }).join('') || '<li class="mypost-none">' + L('当てはまる株はありません', 'Nothing matches') + '</li>';
            var note = grid.querySelector('.mypost-filtered');
            var label = { nophoto: L('写真のない株', 'Without a photo'), seedling: L('実生', 'Seedlings'), private: L('自分だけ', 'Only me') }[state.f];
            note.hidden = !(label && !many);
            if (label) note.querySelector('span').textContent = L(label + ' ' + list.length + ' 件を表示中', label + ': showing ' + list.length);
            grid.querySelectorAll('.mypost-tools [data-my-filter]').forEach(function (b) { b.setAttribute('aria-pressed', String(b.getAttribute('data-my-filter') === state.f)); });
          }
          grid.onclick = function (e) {
            var b = e.target.closest('[data-my-filter]');
            if (!b) return;
            state.f = b.getAttribute('data-my-filter');
            draw();
            if (state.f === 'nophoto') { var top = $('mypost-entries'); if (top) top.scrollIntoView({ behavior: 'smooth', block: 'start' }); }
          };
          var qi = $('mypost-q'), so = $('mypost-sort');
          if (qi) qi.addEventListener('input', function () { state.q = foldQ(qi.value.trim()); draw(); });
          if (so) so.addEventListener('change', function () { state.sort = so.value; draw(); });
          draw();
          drawInstallLine(grid);
          drawNotifyLink($('mypost-notify'), 'mypost');
          if (window.drawMyUpdates) window.drawMyUpdates($('mypost-updates'));
        });
      });
  }
  // home-screen hint (board 17 T222): from the second visit, never in the installed app, gone once closed
  (function () { try { if (!sessionStorage.getItem('ao-visit-counted')) { sessionStorage.setItem('ao-visit-counted', '1'); localStorage.setItem('ao-visits', String((+localStorage.getItem('ao-visits') || 0) + 1)); } } catch (e) {} })();
  function drawInstallLine(grid) {
    var standalone = (window.matchMedia && window.matchMedia('(display-mode: standalone)').matches) || window.navigator.standalone;
    var visits = 0, shut = false;
    try { visits = +localStorage.getItem('ao-visits') || 0; shut = !!localStorage.getItem('ao-a2hs-shut'); } catch (e) { return; }
    if (standalone || shut || visits < 2 || !grid || document.getElementById('a2hs-line')) return;
    var ios = /iPhone|iPad|iPod/.test(navigator.userAgent || '');
    var can = window.aoCanInstall && window.aoCanInstall();
    if (!ios && !can) return;
    grid.insertAdjacentHTML('beforeend', '<p class="a2hs-line" id="a2hs-line">' + (ios ? 'Safari の共有ボタン（□↑）から「ホーム画面に追加」を選ぶと、アプリのように開けます。' : 'ホーム画面に追加すると、アプリのように開けます。 <button type="button" class="mypost-notify-btn" data-a2hs-go>追加する</button>')
      + ' <button type="button" class="mypost-notify-btn" data-a2hs-shut>閉じる</button></p>');
  }
  document.addEventListener('click', function (e) {
    var go = e.target.closest && e.target.closest('[data-a2hs-go]'), shut = e.target.closest && e.target.closest('[data-a2hs-shut]');
    if (!go && !shut) return;
    if (go && window.aoInstall) window.aoInstall();
    try { localStorage.setItem('ao-a2hs-shut', String(Date.now())); } catch (er) {}
    var l = document.getElementById('a2hs-line'); if (l) l.remove();
  });
  // logged out: what the page becomes, with three of the operator's public plants that have photos (board 16 G10)
  var MINE_EXAMPLE_USER = '629508da-9fdd-4d3a-9ec6-22fd3bdb7346';
  function aoNewMine() { return !!(window.aoNewUi && window.aoNewUi()); }
  function drawMineExample(grid) {
    var sbc = window._supabaseClient;
    if (!sbc || !window.entryLine || !window._describeEntry) return;
    sbc.from('cultivars').select('id, cultivar_name, type, origins, tags').eq('user_id', MINE_EXAMPLE_USER).eq('is_private', false).limit(100).then(function (res) {
      // an entry the team posted for someone else (official_post, 12-05) is not this person's plant
      var rows = ((res && res.data) || []).filter(function (r) { return (r.tags || []).indexOf('official_post') === -1; });
      if (!rows.length) return;
      var shown = function (n) { return String(n || '').replace(' [Seedling]', ''); };
      return sbc.from('cultivar_images').select('cultivar_name, storage_path, created_at').in('cultivar_name', rows.map(function (r) { return shown(r.cultivar_name); })).order('created_at', { ascending: false }).then(function (ir) {
        var count = {}, first = {};
        ((ir && ir.data) || []).forEach(function (i) {
          if (/^pv:/.test(i.storage_path || '')) return;
          count[i.cultivar_name] = (count[i.cultivar_name] || 0) + 1;
          if (!first[i.cultivar_name]) first[i.cultivar_name] = i;
        });
        var pick = rows.filter(function (r) { return count[shown(r.cultivar_name)]; })
          .sort(function (a, b) { return String(first[shown(b.cultivar_name)].created_at).localeCompare(String(first[shown(a.cultivar_name)].created_at)); }).slice(0, 3);
        if (!pick.length || window._currentUser || !grid.isConnected) return;
        var day = function (t) { return t ? String(t).slice(0, 10).replace(/-/g, '.') : ''; };
        var html = pick.map(function (r) {
          var n = shown(r.cultivar_name), cached = (typeof cultivarData !== 'undefined' && cultivarData[r.cultivar_name]) || null;
          var d = window._describeEntry(r.cultivar_name, cached || { origins: r.origins || [], _type: r.type, _id: r.id, tags: r.tags }, r.type);
          var thumb = window.galleryImg ? window.galleryImg(first[n].storage_path, 120) : '';
          var line = window.entryLine(d, { thumb: thumb, noPerson: true });
          return line.replace(/<\/li>$/, '<p class="mypost-acts"><span class="mypost-acts__meta">写真 <span class="num">' + count[n] + '</span>、写真 <span class="num">' + esc(day(first[n].created_at)) + '</span></span></p></li>');
        }).join('');
        var old = document.getElementById('mypost-example'); if (old) old.remove();
        grid.insertAdjacentHTML('beforeend', '<section class="mypost-example" id="mypost-example"><h2 class="mypost-example__head">たとえば、こう並びます</h2><p class="mypost-example__note">運営者の株から 3 件。ログインすると、あなたの株がこの形で並び、写真や記録をここから足せます。</p><ol class="entries">' + html + '</ol></section>');
      });
    });
  }
  // 「書き出す（CSV）」: the person's own entries and photos, private ones included; free, also after membership ends (T132)
  document.addEventListener('click', function (e) {
    var b = e.target.closest && e.target.closest('[data-my-export]');
    if (!b || !window._supabaseClient || !window._currentUser) return;
    b.disabled = true;
    window._supabaseClient.rpc('my_export').then(function (r) {
      b.disabled = false;
      var d = r && r.data;
      if (!d || d.success === false) { showToast('書き出せませんでした。もう一度お試しください', true); return; }
      var q = function (v) { v = v == null ? '' : String(v); return /[",\r\n]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v; };
      var day = function (t) { return t ? String(t).slice(0, 10).replace(/-/g, '.') : ''; };
      var kind = { species: '原種', clone: 'Clone', hybrid: 'Hybrid', seedling: '実生', unknown: '不明' };
      var base = (window._SUPABASE_URL || '') + '/storage/v1/object/public/gallery-images/';
      var lines = [['種類', '名前', '区分', '公開', '作出者・記載者', '母', '父', '播種日', '本文', '撮影日', '写真のひとこと', '撮影者', 'リンク', '写真', '登録日'].join(',')];
      (d.entries || []).forEach(function (x) {
        lines.push(['記録', String(x.name || '').replace(' [Seedling]', ''), kind[x.type] || x.type || '', x.private ? '自分だけ' : '公開', x.breeder, x.parent_a, x.parent_b, day(x.sowing_date), x.body, '', '', '', '', '', day(x.created_at)].map(q).join(','));
      });
      (d.photos || []).forEach(function (x) {
        var pv = /^pv:/.test(x.path || '');
        lines.push(['写真', x.name, '', pv ? '自分だけ' : '公開', '', '', '', '', '', day(x.taken_on), x.caption, x.credit, x.link, pv ? '（自分だけの写真はサイトの中だけで見られます）' : base + String(x.path || '').split('/').map(encodeURIComponent).join('/'), day(x.created_at)].map(q).join(','));
      });
      var blob = new Blob(['\ufeff' + lines.join('\r\n')], { type: 'text/csv;charset=utf-8' });
      var a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = 'aroid-origins-' + new Date().toISOString().slice(0, 10) + '.csv';
      document.body.appendChild(a); a.click(); a.remove();
      setTimeout(function () { URL.revokeObjectURL(a.href); }, 4000);
      showToast('記録 ' + (d.entries || []).length + ' 件・写真 ' + (d.photos || []).length + ' 枚を書き出しました');
      var dl = window.aoDonateHtml && window.aoDonateHtml('csv');
      var shut = 0; try { shut = +localStorage.getItem('ao-donate-shut') || 0; } catch (er) {}
      if (dl && Date.now() - shut > 30 * 864e5 && b.parentNode && !document.getElementById('donate-after-csv')) {
        b.parentNode.insertAdjacentHTML('afterend', '<p class="donate-after" id="donate-after-csv">' + dl + ' <button type="button" class="mypost-notify-btn" data-donate-shut>閉じる</button></p>');
      }
      if (typeof gtag === 'function') gtag('event', 'my_export', { entries: (d.entries || []).length, photos: (d.photos || []).length });
    }, function () { b.disabled = false; showToast('書き出せませんでした。もう一度お試しください', true); });
  });
  document.addEventListener('click', function (e) {
    if (!e.target.closest || !e.target.closest('[data-donate-shut]')) return;
    try { localStorage.setItem('ao-donate-shut', String(Date.now())); } catch (er) {}
    var p = document.getElementById('donate-after-csv'); if (p) p.remove();
  });
  // 「会員の受付開始を知らせる」 / 「登録済み · 取り消す」 (the list lives in member_interest; join/leave in app-core)
  function drawNotifyLink(el, source) {
    if (window._MEMBER_PAUSED) { if (el) el.innerHTML = ''; return; }   // no sign-up to be told about
    if (!el || !window._currentUser || !window._supabaseClient) return;
    window._supabaseClient.from('member_interest').select('user_id').eq('user_id', window._currentUser.id).maybeSingle().then(function (r) {
      var joined = !!(r && r.data);
      // what it is, in so many words: one e-mail when sign-up opens; and a way back out on the same line (board 11 T154)
      el.innerHTML = joined
        ? '· 受付開始のメール: 登録済み · <button type="button" class="mypost-notify-btn" data-notify-leave>取り消す</button>'
        : '· <button type="button" class="mypost-notify-btn" data-notify-join>会員の受付開始をメールで受け取る（1 回だけ）</button>';
      var join = el.querySelector('[data-notify-join]'), leave = el.querySelector('[data-notify-leave]');
      if (join) join.addEventListener('click', function () { if (window.joinMemberNotify) window.joinMemberNotify(source); setTimeout(function () { drawNotifyLink(el, source); }, 1200); });
      if (leave) leave.addEventListener('click', function () {
        window._supabaseClient.from('member_interest').delete().eq('user_id', window._currentUser.id).then(function (d) {
          if (d.error) { showToast('取り消せませんでした。時間をおいてお試しください', true); return; }
          showToast('お知らせの登録を取り消しました');
          if (typeof gtag === 'function') gtag('event', 'member_notify_cancel', { source: source });
          drawNotifyLink(el, source);
        });
      });
    }, function () {});
  }
  window.drawNotifyLink = drawNotifyLink;
  function drawPricingNotify() {
    var el = $('pricing-notify');
    if (!el) return;
    var plain = '<button class="btn btn--primary" type="button" data-action="open-paywall">受付開始のお知らせを受け取る</button>';
    if (!window._currentUser || !window._supabaseClient) { el.innerHTML = plain; return; }
    window._supabaseClient.from('member_interest').select('user_id').eq('user_id', window._currentUser.id).maybeSingle().then(function (r) {
      var joined = !!(r && r.data);
      el.innerHTML = joined
        ? '<p class="pricing-notify__on">受付開始のメール: 登録済み <button type="button" class="mypost-notify-btn" data-pn-leave>取り消す</button></p>'
        : '<button class="btn btn--primary" type="button" data-pn-join>受付開始のお知らせを受け取る</button>';
      var join = el.querySelector('[data-pn-join]'), leave = el.querySelector('[data-pn-leave]');
      if (join) join.addEventListener('click', function () { join.disabled = true; if (window.joinMemberNotify) window.joinMemberNotify('pricing'); setTimeout(drawPricingNotify, 1400); });
      if (leave) leave.addEventListener('click', function () {
        window._supabaseClient.from('member_interest').delete().eq('user_id', window._currentUser.id).then(function (d) {
          if (d.error) { showToast('取り消せませんでした。時間をおいてお試しください', true); return; }
          showToast('お知らせの登録を取り消しました');
          if (typeof gtag === 'function') gtag('event', 'member_notify_cancel', { source: 'pricing' });
          drawPricingNotify();
        });
      });
    }, function () { el.innerHTML = plain; });
  }
  document.addEventListener('ao:page', function (e) { if (e.detail === 'pricing') drawPricingNotify(); });
  function hookMyPosts() {
    if (_loadMyPostsPlain || typeof window.loadMyPosts !== 'function') return;
    _loadMyPostsPlain = window.loadMyPosts;
    window.loadMyPosts = function () { return on() ? loadMine() : _loadMyPostsPlain.apply(this, arguments); };
  }
  hookMyPosts();
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', hookMyPosts);
  var _pickFor = '';
  document.addEventListener('click', function (e) {
    var b = e.target.closest && e.target.closest('[data-my]');
    if (!b) return;
    var key = b.getAttribute('data-key'), act = b.getAttribute('data-my');
    if (act === 'pick' || act === 'shoot') {
      _pickFor = key;
      var inp = $(act === 'pick' ? 'sheet-pick-input' : 'sheet-shoot-input');
      if (inp) inp.click();
    } else if (act === 'record') {
      if (typeof navigateTo === 'function') navigateTo('cultivar', { cultivar: key });
      var tries = 0;
      (function wait() {
        if (entryName() === key) { var rb = $('detail-add-record-btn'); if (rb) rb.click(); return; }
        if (++tries < 40) setTimeout(wait, 200);
      })();
    }
  });
  ['sheet-pick-input', 'sheet-shoot-input'].forEach(function (id) {
    var inp = $(id);
    if (inp) inp.addEventListener('change', function () {
      var files = Array.prototype.slice.call(this.files || []);
      this.value = '';
      if (files.length && _pickFor && window.openPhotoSheet) window.openPhotoSheet(_pickFor, files);
    });
  });
  document.addEventListener('ao:photo-sent', function () { if (on() && currentPage() === 'mypost') loadMine(); });
  // measuring the new screens (board 9 T115): which interface, and opened from the home screen or not
  if (typeof gtag === 'function') {
    var dm = window.matchMedia && window.matchMedia('(display-mode: standalone)').matches ? 'standalone' : 'browser';
    gtag('set', 'user_properties', { app_ui: on() ? '1' : '0', display_mode: dm });
    try { if (!sessionStorage.getItem('ao-dm-sent')) { gtag('event', 'display_mode', { mode: dm, app_ui: on() ? 1 : 0 }); sessionStorage.setItem('ao-dm-sent', '1'); } } catch (e) {}
  }
  // ?do=photo|record|seedling|new|mypost&k=<entry>: the action asked for elsewhere (an in-app browser's copied link,
  // a home-screen shortcut) continues here — after the login if needed (board 9 T118/T122)
  (function () {
    var q = new URLSearchParams(location.search), act = q.get('do'), k = q.get('k') || '';
    if (!act) return;
    q.delete('do'); q.delete('k');
    history.replaceState(history.state, '', location.pathname + (q.toString() ? '?' + q.toString() : '') + location.hash);
    var base = (typeof _basePath !== 'undefined' ? _basePath : '/');
    var intent = act === 'photo' ? { a: 'photo', k: k } : act === 'record' ? { a: 'record', k: k } : act === 'mypost' ? { a: 'mypost', path: base + 'mypost' }
      : { a: 'contribute', type: act === 'seedling' ? 'seedling' : '', parent: act === 'seedling' ? k : '', path: base + 'contribute' };
    var t0 = Date.now();
    (function go() {
      if (!window._dataFullyLoaded && Date.now() - t0 < 8000) { setTimeout(go, 300); return; }
      setTimeout(function () {
        if (!window._currentUser) { if (window.requireLogin) window.requireLogin(intent); return; }
        if ((act === 'photo' || act === 'record') && k && typeof navigateTo === 'function') navigateTo('cultivar', { cultivar: k });
        if (window.resumeLoginIntentPublic) window.resumeLoginIntentPublic(intent);
      }, 900);
    })();
  })();
  // opened from the home screen: no browser Back button, so the header has one after the first move
  var standaloneMode = window.matchMedia && window.matchMedia('(display-mode: standalone)').matches;
  var moves = 0;
  document.addEventListener('ao:page', function () {
    moves++;
    var b = $('header-back');
    if (b) b.classList.toggle('d-none', !(standaloneMode && moves > 1));
  });
  var hb = $('header-back');
  if (hb) hb.addEventListener('click', function () { history.back(); });
  // 「前回から」 on the top page: what the archive gained since this browser's last visit (T124)
  var fmtDay = function (t) { var d = new Date(t); return (d.getMonth() + 1) + '.' + d.getDate(); };
  function sinceLine() {
    var page = document.getElementById('page-top');
    if (!page || !page.classList.contains('active')) return;
    var last = null;
    try { last = localStorage.getItem('ao-last-visit'); } catch (e) {}
    var stamp = function () { try { localStorage.setItem('ao-last-visit', new Date().toISOString()); } catch (e) {} };
    if (!last) { stamp(); return; }
    if (Date.now() - new Date(last).getTime() < 30 * 60 * 1000) return;   // the same visit
    var t0 = Date.now();
    (function draw() {
      if ((!window._dataFullyLoaded || !window._photoTimes) && Date.now() - t0 < 8000) { setTimeout(draw, 400); return; }
      var items = (typeof _genusItems !== 'undefined') ? [].concat.apply([], Object.keys(_genusItems).map(function (k) { return _genusItems[k] || []; })) : [];
      var entries = items.filter(function (it) { return it.meta && it.meta.type !== 'seedling' && it.meta.created_at && it.meta.created_at > last; }).length;
      var photos = (window._photoTimes || []).filter(function (t) { return t > last; }).length;
      stamp();
      if (!entries && !photos) return;
      var el = document.getElementById('since-line');
      if (!el) { el = document.createElement('p'); el.id = 'since-line'; el.className = 'since-line'; var c = page.querySelector('.container'); if (c) c.insertBefore(el, c.firstChild); }
      el.innerHTML = '前回（<span class="num">' + fmtDay(last) + '</span>）から — ' + [entries ? '収録 <span class="num">+' + entries + '</span>' : '', photos ? '写真 <span class="num">+' + photos + '</span>' : ''].filter(Boolean).join(' · ');
      if (typeof gtag === 'function') gtag('event', 'since_line', { entries: entries, photos: photos });
    })();
  }
  document.addEventListener('ao:page', function (e) { if (e.detail === 'top') setTimeout(sinceLine, 0); });
  // the updates are read without marking them seen (自分の株 marks them), so the home and the bar can point to them
  function peekUpdates(cb) {
    if (!window._currentUser || !window._supabaseClient) return;
    var since = null;
    try { since = localStorage.getItem('ao-last-mypost:' + window._currentUser.id); } catch (e) {}
    window._supabaseClient.rpc('my_updates', { p_since: since || new Date(Date.now() - 14 * 864e5).toISOString() }).then(function (r) {
      var d = r && r.data; if (!d || d.success === false) { cb([]); return; }
      var shown = function (n) { return esc(String(n || '').replace(' [Seedling]', '')); };
      var lines = [];
      (d.photos || []).forEach(function (x) { lines.push('<i>' + shown(x.name) + '</i> に写真が足されました'); });
      (d.records || []).forEach(function (x) { lines.push('<i>' + shown(x.name) + '</i> に記録が足されました'); });
      (d.verified || []).forEach(function (x) { lines.push('<i>' + shown(x.name) + '</i> が検証済になりました'); });
      cb(lines);
    }, function () { cb([]); });
  }
  // its own name: a second "markBar" here replaced the bottom bar's one in this whole block (tabs never marked, and the bar stayed hidden after leaving the post form, 11-27)
  function markMineDot(n) {
    var a = document.querySelector('.appbar [data-appbar="mypost"]');
    if (a) a.classList.toggle('has-dot', n > 0);
  }
  function mineL(ja, e) { return window.currentLang === 'en' ? e : ja; }
  function mineLine() {
    var page = document.getElementById('page-top');
    var old = document.getElementById('mine-line');
    if (!window._currentUser || !window._supabaseClient || !page) { if (old) old.remove(); if (page) page.classList.remove('ao-home--in'); markMineDot(0); return; }
    var sbc = window._supabaseClient, me = window._currentUser.id;
    var newLook = !!(window.aoNewUi && window.aoNewUi());
    Promise.all([
      sbc.from('cultivars').select('id', { count: 'exact', head: true }).eq('user_id', me),
      sbc.from('cultivar_images').select('created_at, taken_on').eq('user_id', me).order('created_at', { ascending: false }).limit(1),
      newLook ? sbc.from('plants').select('id', { count: 'exact', head: true }).eq('user_id', me).then(function (x) { return x; }, function () { return null; }) : Promise.resolve(null)
    ]).then(function (r) {
      var n = (r[0] && r[0].count) || 0, last = r[1] && r[1].data && r[1].data[0];
      // the new look: 「記録した株」 counts plant pages; before the plant table exists, the names say what they are
      var lab = '自分の株';
      // 12-20 Home (便1, SPEC §1.4): 「自分の株 N」 in the new look as well
      if (newLook) { if (r[2] && !r[2].error) { n = r[2].count || 0; lab = mineL('自分の株', 'My plants'); } else lab = '載せた名前'; }
      peekUpdates(function (lines) {
        markMineDot(lines.length);
        var el = document.getElementById('mine-line');
        if (!el) { el = document.createElement('div'); el.id = 'mine-line'; el.className = 'mine-line'; var c = page.querySelector('.container'); if (!c) return; var sl = document.getElementById('since-line'); if (sl && sl.parentNode === c) sl.insertAdjacentElement('afterend', el); else c.insertBefore(el, c.firstChild); }
        var day = function (t) { return t ? String(t).slice(0, 10).replace(/-/g, '.') : ''; };
        // 12-20 Home (便1, SPEC §1.3 H-a): in the new look the line is a card under the search field, and its button
        // is the green 「＋ 株を追加」, the same way in as ＋投稿 (the sheet 何を追加しますか)
        var nl = !!(window.aoNewUi && window.aoNewUi());
        el.innerHTML = '<p class="mine-line__row"><a href="' + esc((typeof _basePath !== 'undefined' ? _basePath : '/') + 'mypost') + '" data-nav="mypost">' + lab + ' <span class="num">' + n + '</span></a>'
          + (last ? '<span class="mine-line__seg">最後の写真 <span class="num">' + esc(day(last.taken_on || last.created_at)) + '</span></span>' : '')
          + (nl ? '</p><button type="button" class="ao-cta" data-mine-post>' + esc(mineL('＋ 株を追加', '+ Add a plant')) + '</button>' : '<button type="button" class="mine-line__btn" data-mine-photo>写真を追加</button></p>')
          + (lines.length ? '<ul class="mine-line__news">' + lines.slice(0, 3).map(function (l) { return '<li>' + l + '</li>'; }).join('') + '</ul>' : '');
        var mast = page.querySelector('.masthead');
        if (nl) {
          el.classList.add('ao-home-me');
          if (mast && el.previousElementSibling !== mast) mast.insertAdjacentElement('afterend', el);
          page.classList.add('ao-home--in');
        } else if (el.classList.contains('ao-home-me')) {
          // the look went: back where the public Home has the line
          el.classList.remove('ao-home-me');
          page.classList.remove('ao-home--in');
          var c0 = page.querySelector('.container'), sl0 = document.getElementById('since-line');
          if (sl0 && sl0.parentNode === c0) sl0.insertAdjacentElement('afterend', el); else if (c0) c0.insertBefore(el, c0.firstChild);
        }
      });
    });
  }
  document.addEventListener('click', function (e) { if (e.target.closest && e.target.closest('[data-mine-photo]')) { if (window.aoOpenPhotoPick) window.aoOpenPhotoPick(); else if (window.aoStartPick) window.aoStartPick('photo'); } });
  document.addEventListener('click', function (e) {
    if (!e.target.closest || !e.target.closest('[data-mine-post]')) return;
    if (typeof gtag === 'function') gtag('event', 'appbar_click', { item: 'post_mine' });
    openPostSheet();
  });
  document.addEventListener('ao:page', function (e) { if (e.detail === 'top') setTimeout(mineLine, 200); if (e.detail === 'mypost') markMineDot(0); });
  document.addEventListener('ao:auth', function () { setTimeout(mineLine, 200); });
  setTimeout(function () { if (window._currentUser) { mineLine(); } }, 2500);
  // 記録: what happened to my entries since I last looked (my_updates), at most five lines (T124)
  window.drawMyUpdates = function (holder) {
    if (!holder || !window._currentUser || !window._supabaseClient) return;
    var key = 'ao-last-mypost:' + window._currentUser.id, since = null;
    try { since = localStorage.getItem(key); } catch (e) {}
    var from = since || new Date(Date.now() - 14 * 864e5).toISOString();
    window._supabaseClient.rpc('my_updates', { p_since: from }).then(function (r) {
      try { localStorage.setItem(key, new Date().toISOString()); } catch (e) {}
      var d = r && r.data;
      if (!d || d.success === false) return;
      var shown = function (n) { return esc(String(n || '').replace(' [Seedling]', '')); };
      var lines = [];
      (d.photos || []).forEach(function (x) { lines.push('<i>' + shown(x.name) + '</i> に写真が足されました'); });
      (d.records || []).forEach(function (x) { lines.push('<i>' + shown(x.name) + '</i> に記録が足されました'); });
      (d.verified || []).forEach(function (x) { lines.push('<i>' + shown(x.name) + '</i> が検証済になりました'); });
      (d.as_parent || []).forEach(function (x) { lines.push('<i>' + shown(x.parent) + '</i> が <i>' + shown(x.name) + '</i> の親として登録されました'); });
      if (!lines.length) return;
      holder.innerHTML = '<p class="mypost-updates__head">' + (since ? '前回（<span class="num">' + fmtDay(since) + '</span>）から' : 'この 2 週間') + '</p><ul class="mypost-updates">'
        + lines.slice(0, 5).map(function (l) { return '<li>' + l + '</li>'; }).join('') + '</ul>';
    });
  };
  // back after 30+ minutes away: read the archive again (a reload served from the cache), unless the person is in
  // the middle of something — a form, an open sheet (T127)
  var hiddenAt = 0;
  document.addEventListener('visibilitychange', function () {
    if (document.visibilityState === 'hidden') { hiddenAt = Date.now(); return; }
    if (!hiddenAt || Date.now() - hiddenAt < 30 * 60 * 1000) return;
    var busy = currentPage() === 'contribute' || document.querySelector('dialog[open]') || (document.activeElement && /INPUT|TEXTAREA|SELECT/.test(document.activeElement.tagName));
    if (!busy && navigator.onLine !== false) location.reload();
  });
  window.addEventListener('offline', function () { showToast('電波がありません。電波が戻ると、そのまま続けられます', true); });
  // a touch on a list row starts loading that plant's photo (T128)
  document.addEventListener('pointerdown', function (e) {
    var row = e.target.closest && e.target.closest('[data-nav="cultivar"]');
    if (!row || !window._thumbMap || !window.galleryImg) return;
    var k = row.getAttribute('data-key') || ((row.querySelector('[data-key]') || {}).getAttribute ? row.querySelector('[data-key]').getAttribute('data-key') : '');
    var shown = String(k || '').replace(' [Seedling]', '');
    var p = window._thumbMap[shown];
    if (p) { var im = new Image(); im.src = window.galleryImg(p, 1200); }
  }, { passive: true, capture: true });
  // the first page was shown before this script ran
  function firstMark() { markBar(currentPage()); if (currentPage() === 'contribute') stepperInit(); }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', firstMark); else setTimeout(firstMark, 0);
})();

/* ---------- the phone's top bar (owner, 11-10): 戻る and the site's name on every page but the home ----------
   戻る is left out on the tabs' own pages (調べる・自分の株) and on the posting steps (which have やめる／戻る).
   It goes back through the pages opened in this visit; arrived at from outside, it goes up to the page's parent. */
(function () {
  var bar = document.getElementById('topbar'), btn = document.getElementById('page-back');
  if (!bar || !btn) return;
  var NO_BACK = { top: 1, explore: 1, mypost: 1, contribute: 1 };
  var trail = [], cur = '';
  // the same page is written with and without its closing slash, encoded and not
  function here() { var pth = location.pathname; try { pth = decodeURIComponent(pth); } catch (e) {} return (pth.replace(/\/+$/, '') || '/') + location.search; }
  // while the app starts, the address settles in more than one step (a direct landing, a login coming back):
  // until the reader has touched something, whatever is shown is the first page of the visit, not a step away from it
  var touched = false;
  ['pointerdown', 'keydown'].forEach(function (ev) { document.addEventListener(ev, function () { touched = true; }, true); });
  function show(pageId) {
    cur = pageId;
    bar.classList.toggle('is-on', pageId !== 'top');
    bar.classList.toggle('is-off', pageId === 'top');
    btn.hidden = !!NO_BACK[pageId];
  }
  btn.addEventListener('click', function () {
    if (typeof gtag === 'function') gtag('event', 'back_click', { page: cur, depth: trail.length });
    if (trail.length > 1) { history.back(); return; }
    // nothing behind it in this visit: up to the parent
    var a = document.createElement('a'), sub = function (seg) { return new RegExp('/' + seg + '/.+').test(location.pathname); };
    a.href = '#'; a.style.display = 'none';
    // a plant page opened from a link (LINE, Instagram): up to its name in the 図鑑, joined by ID (.pl-species)
    if (cur === 'plant') { var sp = document.querySelector('#page-plant .pl-species'); if (sp) { sp.click(); return; } }
    if (cur === 'cultivar') {
      var ex = document.querySelector('#page-cultivar .related__exit a[data-genus]');
      a.setAttribute('data-nav', 'genus'); a.setAttribute('data-genus', ex ? ex.getAttribute('data-genus') : 'anthurium');
    } else if ((cur === 'people' && sub('people')) || (cur === 'locality' && sub('locality')) || (cur === 'tools' && sub('tools')) || (cur === 'climate' && sub('climate'))) a.setAttribute('data-nav', cur);
    else a.setAttribute('data-nav', { genus: 1, people: 1, locality: 1, search: 1, glossary: 1, names: 1, ig: 1, tools: 1, reading: 1, nurseries: 1, climate: 1 }[cur] ? 'explore' : 'top');
    document.body.appendChild(a); a.click(); a.remove();
  });
  document.addEventListener('ao:page', function (e) {
    show(e.detail);
    // the address is written after the page is shown: read it a moment later
    setTimeout(function () {
      var url = here();
      if (!touched) { trail = [url]; return; }
      if (trail.length && trail[trail.length - 1] === url) return;                      // the same page drawn again
      if (trail.length > 1 && trail[trail.length - 2] === url) { trail.pop(); return; }  // went back
      trail.push(url);
      if (trail.length > 50) trail.shift();
    }, 0);
  });
  var first = document.querySelector('.page.active');
  // a shared link still has the home page marked active in its HTML: marking it here hid the bar the first paint
  // drew, and the router showed it again a moment later, so the page jumped up and back down (CLS, 11-26).
  // While the start flag is up the router names the page itself.
  var deep = document.documentElement.hasAttribute('data-boot');
  if (first) { if (!deep) show(first.id.replace(/^page-/, '')); trail.push(here()); }
})();

/* ---------- the list (owner's choice 11-10, 案B): names with a photo come first, as two columns of pictures;
   the names without one follow as plain lines under 「写真のない名前 n」. The order is drawn by CSS (order), so the
   sorting, the kind chips and the search keep working on the same rows. ---------- */
(function () {
  // 12-20 便2 (the new look only): nothing matches the search and the kind — one button takes them off
  function unfilterButton(container) {
    var empty = container.querySelector(':scope > .empty-state');
    if (!empty || empty.querySelector('[data-ao-unfilter]') || !(window.aoNewUi && window.aoNewUi())) return;
    // nothing is searched or picked: there is no filter to take off (12-24, the empty 実生ノート)
    var sc = container.closest('[data-genus-view]') || container.closest('.genus-content');
    var q = sc && sc.querySelector('.sort-bar .search-bar__input'), on = sc && sc.querySelector('.filter-chip[data-filter-type].active');
    if (container.classList.contains('seedling-list') ? !(q && q.value.trim()) : !(q && q.value.trim()) && !(on && on.getAttribute('data-filter-type') !== 'all')) return;
    var b = document.createElement('button');
    b.type = 'button'; b.className = 'ao-btn2'; b.setAttribute('data-ao-unfilter', '');
    b.textContent = window.currentLang === 'en' ? 'Clear the filters' : '絞り込みを外す';
    b.addEventListener('click', function () {
      var scope = container.closest('[data-genus-view]') || container.closest('.genus-content');
      if (!scope) return;
      var inp = scope.querySelector('.sort-bar .search-bar__input');
      if (inp && inp.value) { inp.value = ''; inp.dispatchEvent(new Event('input', { bubbles: true })); }
      var all = scope.querySelector('.filter-chip[data-filter-type="all"]');
      if (all && !all.classList.contains('active')) all.click();
    });
    empty.appendChild(b);
  }
  function split(container) {
    if (container && container.closest && container.closest('#page-genus')) unfilterButton(container);
    if (!container || !document.documentElement.classList.contains('pv-label') || !container.closest('#page-genus')) return;
    var old = container.querySelector('.list-split');
    if (old) old.remove();
    // 新着順 is the order the names came in, photo or not, as on the home's band (owner, 12-02)
    var scope = container.closest('[data-genus-view]') || container.closest('.genus-content');
    var sortChip = scope && scope.querySelector('.chip[data-sort].active');
    // 更新順 too (12-08): the order of the latest moves, photo or not
    var newest = !!sortChip && (sortChip.getAttribute('data-sort') === 'newest' || sortChip.getAttribute('data-sort') === 'updated');
    container.classList.toggle('is-newest', newest);
    if (newest) return;
    // the names folded under 「記録が足りない名前」 have their own place at the end and are not counted here
    var rows = container.querySelectorAll('.cultivar-row:not(.genus-short .cultivar-row)').length;
    var none = container.querySelectorAll('.cultivar-row:not(.genus-short .cultivar-row) .entry__thumb--empty').length;
    if (!none || none === rows) return;   // all with a photo, or none: nothing to divide
    var p = document.createElement('p');
    p.className = 'list-split';
    p.innerHTML = (window.currentLang === 'en' ? 'Names without a photo' : '写真のない名前') + '<span class="num">' + none + '</span>';
    container.appendChild(p);
  }
  window.aoListSplit = split;
  // the search results are drawn once; a search opened directly is drawn before the photo list arrives (board 16 G9)
  document.addEventListener('ao:thumbs', function () {
    var map = window._thumbMap || {};
    document.querySelectorAll('#search-cultivar-list .cultivar-row').forEach(function (row) {
      var th = row.querySelector('.entry__thumb--empty'), nm = row.querySelector('[data-key]');
      var path = th && nm && map[String(nm.getAttribute('data-key')).replace(' [Seedling]', '')];
      if (!path || !window.galleryImg) return;
      th.classList.remove('entry__thumb--empty');
      th.innerHTML = '<img src="' + window.galleryImg(path, 160).replace(/"/g, '&quot;') + '" class="thumb-img lazy-loaded" alt="" width="60" height="60" decoding="async">';   // shown at once: no lazy observer adds the class here
    });
  });
})();

/* ---------- photos on a plant page (owner's choice 11-13, 案B): one photo large in a 3:4 frame, the others as a row
   of small ones under it; a tap on a small one puts it in the frame, a tap on the frame opens the photo whole ---------- */
(function () {
  if (!document.documentElement.classList.contains('pv-label')) return;
  var gal = document.querySelector('#gallery-carousel .gallery');
  if (!gal || !window.MutationObserver) return;
  function T(key) { return (typeof t === 'function') ? t(key) : key; }
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  // which photo a sideways scroll of the row shows: the nearest whole one, within 0..n-1 (tests/gallery-swipe.test.js)
  function slideAt(left, w, n) {
    if (!(w > 0) || !(n > 0)) return 0;
    return Math.max(0, Math.min(n - 1, Math.round(left / w)));
  } // end slideAt
  var strip = document.createElement('div'); strip.className = 'gallery-thumbs'; strip.hidden = true;
  var count = document.createElement('p'); count.className = 'gallery-count'; count.hidden = true;
  gal.insertAdjacentElement('afterend', strip); strip.insertAdjacentElement('afterend', count);
  var shown = '';
  function keyOf(it) { var im = it.querySelector('img'); return it.getAttribute('data-image-id') || it.getAttribute('data-storage-path') || (im ? im.getAttribute('src') : ''); }
  function layout(noAlign) {
    var items = [].slice.call(gal.querySelectorAll('.gallery__item[data-user-upload]'));
    gal.classList.toggle('gallery--b', items.length > 0);
    if (!items.length) { strip.hidden = true; strip.innerHTML = ''; count.hidden = true; return; }
    var cur = items.filter(function (it) { return keyOf(it) === shown; })[0] || items[0];
    shown = keyOf(cur);
    items.forEach(function (it) { it.classList.toggle('is-shown', it === cur); });
    var many = items.length > 1;
    gal.classList.toggle('gallery--snap', many);
    placeNav(cur, items.indexOf(cur), items.length);
    if (many && !noAlign) alignTo(items.indexOf(cur), false);
    strip.hidden = !many; count.hidden = !many;
    strip.classList.toggle('is-many', items.length > 5);
    var en = window.currentLang === 'en';
    // 12-22 (改善提案 3): the gallery named for a screen reader in the page's language
    var carEl = document.getElementById('gallery-carousel');
    if (carEl) carEl.setAttribute('aria-label', en ? 'Image gallery' : '画像ギャラリー');
    var left = strip.scrollLeft;   // drawing the row again would send it back to the start
    // a seedling's photos are its growth: each small one carries its day and the plant's age then (12-01)
    var page = document.getElementById('page-cultivar'), seed = !!(page && page.classList.contains('is-seedling'));
    var sowing = seed ? window._seedlingSowing : '';
    strip.classList.toggle('gallery-thumbs--growth', seed);
    strip.innerHTML = many ? items.map(function (it, i) {
      var im = it.querySelector('img');
      var day = it.getAttribute('data-day') || '', n = seed && window.aoSeedlingDay ? window.aoSeedlingDay(sowing, day) : null;
      var cap = seed && day ? '<span class="gallery-thumbs__cap"><span class="num">' + esc(day.slice(2).replace(/-/g, '.')) + '</span>' + (n !== null ? '<span class="gallery-thumbs__age">' + esc(T('seedling_day_n').replace('{n}', n)) + '</span>' : '') + '</span>' : '';
      // 12-22 (改善提案 1): a small copy (240) loaded when it comes into view, not the 1200 photo of the large frame
      var tp = it.getAttribute('data-storage-path'), small = tp && window.galleryImg ? window.galleryImg(tp, 240) : '';
      var src = small || (im ? (im.getAttribute('src') || '') : '');
      return '<button type="button" data-k="' + esc(keyOf(it)) + '" aria-pressed="' + (it === cur) + '" aria-label="' + (en ? 'Photo ' : '写真 ') + (i + 1) + (day ? ' ' + esc(day) : '') + '"><img src="' + esc(src) + '" alt="" loading="lazy" decoding="async" width="96" height="96">' + cap + '</button>';
    }).join('') : '';
    strip.scrollLeft = left;
    var on = strip.querySelector('[aria-pressed="true"]');
    if (on) {
      var x = on.getBoundingClientRect().left - strip.getBoundingClientRect().left + strip.scrollLeft;
      if (x < strip.scrollLeft || x + on.offsetWidth > strip.scrollLeft + strip.clientWidth) strip.scrollLeft = x - (strip.clientWidth - on.offsetWidth) / 2;
    }
    count.textContent = many ? (seed ? T('seedling_growth_count').replace('{n}', items.length) : (en ? items.length + ' photos' : '写真 ' + items.length + ' 枚'))
      + (items.length > 5 ? (en ? ' (the small photos scroll sideways)' : '（小さな写真は横にずらせます）') : '') : '';
  }
  // at once, before the next paint: a 30 ms wait let every photo show at full height for a frame and push the page down (CLS, 11-26)
  new MutationObserver(function () { layout(); }).observe(gal, { childList: true });
  // the language switched: the count, the small photos' names and ‹ › in the new language
  document.addEventListener('ao:lang', function () { layout(true); if (zoom && zoom.open) zTexts(); });
  strip.addEventListener('click', function (e) {
    var b = e.target.closest('button[data-k]'); if (!b) return;
    shown = b.getAttribute('data-k'); layout(true);
    alignTo(photos().indexOf(gal.querySelector('.gallery__item.is-shown')), true);
    if (typeof gtag === 'function') gtag('event', 'photo_thumb', {});
  });
  // ---- 12-22 (Yuta 「左右のスライドで写真を入れ替えられるように」, then on his iPhone 「スワイプの感度が低い…最善の方法に」):
  //      with 2 or more photos the photos lie side by side in one row that the browser itself scrolls and stops at each
  //      photo (CSS scroll-snap: the phone's own swipe, momentum and feel), ‹ › always on the photo (phones too), ← → on
  //      the keyboard, a small one tapped goes there, 「2 / 7」 in the corner. The row says which photo is shown as it
  //      scrolls. Up and down still scroll the page; a plain tap still opens the photo whole. No wrap at the ends.
  var car = document.getElementById('gallery-carousel');
  var nav = document.createElement('div'); nav.className = 'gallery-nav';
  nav.innerHTML = '<button type="button" class="gallery-nav__btn gallery-nav__btn--prev" data-go="-1">‹</button>'
    + '<button type="button" class="gallery-nav__btn gallery-nav__btn--next" data-go="1">›</button>'
    + '<span class="gallery-nav__count num" aria-live="polite"></span>';
  function photos() { return [].slice.call(gal.querySelectorAll('.gallery__item[data-user-upload]')); }
  // ‹ › and the count lie over the photo frame (not over the name line under it); they stay put while the row scrolls
  function placeNav(cur, i, n) {
    var frame = cur && cur.querySelector('.gallery__img');
    if (n < 2 || !frame || !car) { if (nav.parentNode) nav.parentNode.removeChild(nav); return; }
    if (nav.parentNode !== car) car.appendChild(nav);
    nav.style.top = (gal.offsetTop || 0) + 'px';
    nav.style.height = (frame.offsetHeight || 0) + 'px';
    var en = window.currentLang === 'en';
    var prev = nav.querySelector('[data-go="-1"]'), next = nav.querySelector('[data-go="1"]');
    prev.setAttribute('aria-label', en ? 'Previous photo' : '前の写真'); next.setAttribute('aria-label', en ? 'Next photo' : '次の写真');
    prev.hidden = i <= 0; next.hidden = i >= n - 1;
    nav.querySelector('.gallery-nav__count').textContent = (i + 1) + ' / ' + n;
  }
  var still = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  var aligning = 0;
  function alignTo(i, smooth) {
    var w = gal.clientWidth;
    if (i < 0 || !w || !gal.classList.contains('gallery--snap')) return;
    var left = i * w;
    if (Math.abs(gal.scrollLeft - left) < 2) return;
    aligning = Date.now();
    if (smooth && !still && gal.scrollTo) gal.scrollTo({ left: left, behavior: 'smooth' });
    else gal.scrollLeft = left;
  }
  function go(dir, how) {
    var items = photos(), cur = gal.querySelector('.gallery__item.is-shown') || items[0];
    var j = items.indexOf(cur) + dir;
    if (!cur || j < 0 || j >= items.length) return false;
    shown = keyOf(items[j]); layout(true); alignTo(j, true);
    if (typeof gtag === 'function') gtag('event', 'photo_swipe', { how: how });
    return true;
  }
  // the row scrolled (a finger, or ‹ › on their way): the photo now in the frame is the one shown
  var scrollT = null;
  gal.addEventListener('scroll', function () {
    if (!gal.classList.contains('gallery--snap')) return;
    clearTimeout(scrollT);
    scrollT = setTimeout(function () {
      var items = photos(), i = slideAt(gal.scrollLeft, gal.clientWidth, items.length);
      if (!items[i] || keyOf(items[i]) === shown) return;
      var byHand = Date.now() - aligning > 700;
      shown = keyOf(items[i]); layout(true);
      if (byHand && typeof gtag === 'function') gtag('event', 'photo_swipe', { how: 'swipe' });
    }, 60);
  }, { passive: true });
  // Which way a finger goes over the photo is decided here (12-25, Yuta さん on his iPhone: scrolling the page with a
  // slightly slanted finger moved the photo sideways). The page takes everything but a clearly sideways move
  // (touch-action: pan-y in archive.css); then the row follows the finger and stops at a photo when it is let go.
  function swipeWay(dx, dy) {
    var x = Math.abs(dx), y = Math.abs(dy);
    if (x < 6 && y < 6) return '';
    if (x > y * 1.5) return 'side';        // within about 34 degrees of level
    if (y >= x) return 'page';
    if (x + y < 28) return '';             // between the two: wait a little, unless the page has begun to move
    return x > y * 1.2 ? 'side' : 'page';
  }
  var dr = null, glideAt = 0, dragged = 0;
  function rowFree(free) { gal.style.scrollSnapType = free ? 'none' : ''; }
  function glide(to) {
    var from = gal.scrollLeft, id = ++glideAt, t0 = 0;
    var end = function () { gal.scrollLeft = to; rowFree(false); };
    if (still || Math.abs(to - from) < 1) { end(); return; }
    requestAnimationFrame(function step(t) {
      if (id !== glideAt) return;
      t0 = t0 || t;
      var k = Math.min(1, (t - t0) / 260);
      gal.scrollLeft = from + (to - from) * (1 - Math.pow(1 - k, 3));
      if (k < 1) requestAnimationFrame(step); else end();
    });
  }
  // Chrome gives neither way a finger at about 40 to 45 degrees; the page is then moved from here, and runs on a little
  var coast = 0;
  function pageMoved() { return Math.abs(window.pageYOffset - dr.top) > 1; }
  function pageByHand(e, t) {
    if (!dr.hand && pageMoved()) { dr = null; return; }   // the browser has it
    if (!dr.hand) {
      if (Math.abs(t.clientX - dr.lx) + Math.abs(t.clientY - dr.ly) < 28) return;
      dr.hand = true; dr.v = 0; dr.ly = t.clientY; dr.lt = e.timeStamp;
    }
    if (e.cancelable) e.preventDefault();
    var dt = e.timeStamp - dr.lt, dy = dr.ly - t.clientY;
    if (dt > 0) dr.v = 0.7 * dy / dt + 0.3 * dr.v;
    dr.ly = t.clientY; dr.lt = e.timeStamp;
    window.scrollBy(0, dy);
  }
  function runOn(v) {
    var id = ++coast, last = 0;
    if (still || Math.abs(v) < 0.1) return;
    requestAnimationFrame(function step(t) {
      if (id !== coast) return;
      var dt = last ? Math.min(40, t - last) : 16; last = t;
      window.scrollBy(0, v * dt); v *= Math.exp(-dt / 325);
      if (Math.abs(v) > 0.03) requestAnimationFrame(step);
    });
  }
  ['touchstart', 'wheel', 'keydown'].forEach(function (n) { window.addEventListener(n, function () { coast++; }, { passive: true, capture: true }); });
  function letRowGo(e) {
    var x = dr; dr = null;
    if (x && x.hand) { dragged = Date.now(); if (e.type === 'touchend' && e.timeStamp - x.lt < 80) runOn(x.v); return; }
    if (!x || x.way !== 'side') return;
    var w = gal.clientWidth, n = photos().length, dx = x.lx - x.x;
    var speed = e.type === 'touchend' && e.timeStamp - x.lt < 80 ? x.v : 0;
    var step = Math.abs(speed) > 0.3 ? (speed < 0 ? 1 : -1) : Math.abs(dx) > w * 0.25 ? (dx < 0 ? 1 : -1) : 0;
    if (step && step * dx > 0) step = 0;   // flicked back again
    dragged = Date.now();
    glide(Math.max(0, Math.min(n - 1, x.i + step)) * w);
  }
  gal.addEventListener('touchstart', function (e) {
    if (dr && dr.way === 'side') { letRowGo(e); return; }   // a second finger
    dr = null;
    if (e.touches.length !== 1 || !gal.classList.contains('gallery--snap') || !gal.clientWidth) return;
    var t = e.touches[0];
    dr = { x: t.clientX, y: t.clientY, lx: t.clientX, ly: t.clientY, lt: e.timeStamp, v: 0, way: '', top: window.pageYOffset, i: Math.round(gal.scrollLeft / gal.clientWidth) };
  }, { passive: true });
  gal.addEventListener('touchmove', function (e) {
    if (!dr) return;
    var t = e.touches[0];
    if (dr.way === 'page') { pageByHand(e, t); return; }
    if (!dr.way) {
      var way = swipeWay(t.clientX - dr.x, t.clientY - dr.y);
      if (pageMoved()) { dr = null; return; }
      if (!way) return;
      if (way === 'page') { dr.way = way; dr.lx = t.clientX; dr.ly = t.clientY; return; }
      dr.way = way; dr.from = gal.scrollLeft + (t.clientX - dr.x);   // starts where it is, without a jump
      glideAt++; rowFree(true);
    }
    if (e.cancelable) e.preventDefault();
    var dt = e.timeStamp - dr.lt;
    if (dt > 0) dr.v = 0.7 * (t.clientX - dr.lx) / dt + 0.3 * dr.v;
    dr.lx = t.clientX; dr.lt = e.timeStamp;
    gal.scrollLeft = dr.from - (t.clientX - dr.x);
  }, { passive: false });
  gal.addEventListener('touchend', letRowGo);
  gal.addEventListener('touchcancel', letRowGo);
  // the finger that moved the row does not also open the photo
  gal.addEventListener('click', function (e) { if (Date.now() - dragged < 350) { e.preventDefault(); e.stopPropagation(); } }, true);
  // a new width (a phone turned, a window resized): stay on the same photo, and the buttons on the new frame
  window.addEventListener('resize', function () {
    var items = photos(), cur = gal.querySelector('.gallery__item.is-shown');
    if (items.length > 1 && cur) { alignTo(items.indexOf(cur), false); placeNav(cur, items.indexOf(cur), items.length); }
  });
  // the photo's height is known once it has loaded
  gal.addEventListener('load', function () {
    var items = photos(), cur = gal.querySelector('.gallery__item.is-shown');
    if (items.length > 1 && cur) placeNav(cur, items.indexOf(cur), items.length);
  }, true);
  nav.addEventListener('click', function (e) {
    var b = e.target.closest('[data-go]'); if (!b) return;
    e.preventDefault(); e.stopPropagation();
    go(+b.getAttribute('data-go'), 'button');
    var again = nav.querySelector('[data-go="' + b.getAttribute('data-go') + '"]');
    if (again && again.hidden && car) { try { car.focus({ preventScroll: true }); } catch (er) {} }
  });
  if (car) car.addEventListener('keydown', function (e) {
    if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
    if (e.target.closest && e.target.closest('input, textarea, select')) return;
    if (photos().length < 2) return;
    e.preventDefault();
    go(e.key === 'ArrowLeft' ? -1 : 1, 'key');
  });
  // ---- 12-22 (改善提案 2, Yuta 「全部進めて」): the photo whole, on black, and the others beside it. A sideways swipe
  //      goes to the next photo without closing (the same scroll-snap row as the page), two fingers zoom in, a
  //      double tap zooms in and out, one finger moves a zoomed photo. A tap no longer closes it (it closed by
  //      accident when a swipe was meant): the 閉じる button, Esc and Back close it. On closing, the page's row is
  //      on the photo last seen. ‹ › only with a mouse, as on the page; ← → keys too.
  var ZM = window.aoZoomMath();   // app-core.js (shared with the plant page and the parent photo, 12-22)
  var zoom = null, zTrack = null, zSlides = [], zAt = 0, zItems = [], zPushed = false, zSkipPop = false;
  var zs = { s: 1, tx: 0, ty: 0 };   // the zoom of the photo in view
  function zEn() { return window.currentLang === 'en'; }
  function zSlide() { return zSlides[zAt]; }
  function zDraw(anim) {
    var sl = zSlide(), im = sl && sl.querySelector('img'); if (!im) return;
    im.style.transition = anim && !still ? 'transform .2s ease' : '';
    im.style.transform = zs.s > 1 ? 'translate(' + zs.tx + 'px,' + zs.ty + 'px) scale(' + zs.s + ')' : '';
    zoom.classList.toggle('is-zoomed', zs.s > 1);
  }
  function zReset(anim) { zs = { s: 1, tx: 0, ty: 0 }; zDraw(anim); }
  function zPlant(it) {
    var im = it.querySelector('img'), h1 = document.querySelector('#page-cultivar h1');
    return ((im && im.getAttribute('alt')) || it.getAttribute('data-for') || (h1 ? h1.textContent : '') || '').replace(' [Seedling]', '').trim();
  }
  // the large copy of a photo, set only on the photo in view and its two neighbours (not all of them at once)
  function zLoad(i) {
    var sl = zSlides[i], it = zItems[i]; if (!sl || !it) return;
    var im = sl.querySelector('img'); if (im.getAttribute('src')) return;
    var path = it.getAttribute('data-storage-path'), small = it.querySelector('img');
    var big = path && window.galleryImg ? window.galleryImg(path, 1600) : '';
    var near = small ? (small.currentSrc || small.getAttribute('src')) : '';
    im.src = near || big;
    // the picture already on the page is shown at once; the large one takes its place when it has come (12-25: the
    // screen stayed black for over a second)
    if (!near || !big || near === big) return;
    var full = new Image(); full.decoding = 'async';
    full.onload = function () { if (sl.isConnected) im.src = big; };
    full.src = big;
  }
  function zSmall() { var it = zItems[zAt], im = it && it.querySelector('.gallery__img img'); return im && im.complete ? im : null; }
  // the page's row goes to the photo last seen, so that the photo can go back into its place there
  function zSync() {
    var it = zItems[zAt];
    if (it && keyOf(it) !== shown) { shown = keyOf(it); layout(true); alignTo(photos().indexOf(it), false); }
  }
  var zMove = null;
  function zClose() { zSync(); if (zMove) zMove.close(); else zoom.close(); }
  function zTexts() {
    var en = zEn(), n = zItems.length;
    zoom.setAttribute('aria-label', en ? 'Photo, full size' : '写真（拡大）');
    var cl = zoom.querySelector('.photo-zoom__close'); cl.textContent = en ? 'Close' : '閉じる'; cl.setAttribute('aria-label', cl.textContent);
    zoom.querySelector('[data-zgo="-1"]').setAttribute('aria-label', en ? 'Previous photo' : '前の写真');
    zoom.querySelector('[data-zgo="1"]').setAttribute('aria-label', en ? 'Next photo' : '次の写真');
    zSlides.forEach(function (sl, i) {
      var p = zPlant(zItems[i]), im = sl.querySelector('img');
      im.setAttribute('alt', (p ? (en ? 'Photo of ' + p + ', full size' : p + ' の写真（拡大）') : (en ? 'Photo, full size' : '写真（拡大）')) + (n > 1 ? ' ' + (i + 1) + ' / ' + n : ''));
    });
  }
  function zMark(i) {
    var n = zItems.length;
    if (i !== zAt) { zReset(false); zAt = i; }
    [i, i + 1, i - 1].forEach(function (j) { if (j >= 0 && j < n) zLoad(j); });
    var c = zoom.querySelector('.photo-zoom__count'); c.hidden = n < 2; c.textContent = (i + 1) + ' / ' + n;
    zoom.querySelector('[data-zgo="-1"]').hidden = n < 2 || i <= 0;
    zoom.querySelector('[data-zgo="1"]').hidden = n < 2 || i >= n - 1;
  }
  function zAlign(i, smooth) {
    var w = zTrack.clientWidth; if (!w) return;
    if (smooth && !still && zTrack.scrollTo) zTrack.scrollTo({ left: i * w, behavior: 'smooth' }); else zTrack.scrollLeft = i * w;
  }
  function zGo(dir) {
    var j = zAt + dir; if (j < 0 || j >= zItems.length) return;
    zReset(false); zAlign(j, true); zMark(j);
    if (typeof gtag === 'function') gtag('event', 'photo_zoom_next', {});
  }
  function zBuild() {
    zoom = document.createElement('dialog'); zoom.className = 'photo-zoom photo-zoom--gal';
    zoom.innerHTML = '<div class="photo-zoom__track"></div>'
      + '<button type="button" class="photo-zoom__nav photo-zoom__nav--prev" data-zgo="-1">‹</button>'
      + '<button type="button" class="photo-zoom__nav photo-zoom__nav--next" data-zgo="1">›</button>'
      + '<span class="photo-zoom__count num" aria-live="polite"></span>'
      + '<button type="button" class="photo-zoom__close"></button>';
    document.body.appendChild(zoom);
    zTrack = zoom.querySelector('.photo-zoom__track');
    if (window.aoPhotoMove) zMove = window.aoPhotoMove(zoom, function () { var sl = zSlide(); return sl && sl.querySelector('img'); }, function () { zSync(); return zSmall(); }, function () { return zs.s <= 1; });
    zoom.addEventListener('click', function (e) {
      if (e.target.closest('.photo-zoom__close')) { zClose(); return; }
      var b = e.target.closest('[data-zgo]'); if (b) zGo(+b.getAttribute('data-zgo'));
    });
    zoom.addEventListener('keydown', function (e) {
      if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') { e.preventDefault(); zGo(e.key === 'ArrowLeft' ? -1 : 1); }
    });
    // closed by the button, Esc or Back: the page's row shows the photo last seen, and the history step goes
    zoom.addEventListener('close', function () {
      zReset(false);
      zSync();
      if (zPushed) { zPushed = false; if (history.state && history.state.aoZoom) { zSkipPop = true; history.back(); } }
    });
    var scT = null;
    zTrack.addEventListener('scroll', function () {
      clearTimeout(scT);
      scT = setTimeout(function () {
        if (zoom.classList.contains('is-zoomed')) return;
        var i = slideAt(zTrack.scrollLeft, zTrack.clientWidth, zItems.length);
        if (i !== zAt) { zMark(i); if (typeof gtag === 'function') gtag('event', 'photo_zoom_next', { how: 'swipe' }); }
      }, 60);
    }, { passive: true });
    // fingers: two pinch, one moves a zoomed photo, a quick second tap zooms in or out
    var g = null, lastTap = null, touchAt = 0;
    function pt(t, r) { return { x: t.clientX - r.left, y: t.clientY - r.top }; }
    function rect() { var sl = zSlide(); return sl ? sl.getBoundingClientRect() : null; }
    zTrack.addEventListener('touchstart', function (e) {
      touchAt = Date.now();
      var r = rect(); if (!r) return;
      if (e.touches.length === 2) {
        var a = pt(e.touches[0], r), b = pt(e.touches[1], r);
        g = { k: 'pinch', s0: zs.s, tx0: zs.tx, ty0: zs.ty, mid0: { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }, d0: Math.hypot(a.x - b.x, a.y - b.y) };
        zDraw(false); zoom.classList.add('is-zoomed');   // the row stops scrolling while the fingers pinch
      } else if (e.touches.length === 1) {
        var p = pt(e.touches[0], r);
        g = { k: 'one', p0: p, tx0: zs.tx, ty0: zs.ty, at: Date.now(), moved: false };
      }
    }, { passive: true });
    zTrack.addEventListener('touchmove', function (e) {
      if (!g) return;
      var r = rect(); if (!r) return;
      if (g.k === 'pinch' && e.touches.length === 2) {
        e.preventDefault();
        var a = pt(e.touches[0], r), b = pt(e.touches[1], r);
        zs = ZM.pinch(g.s0, g.tx0, g.ty0, g.mid0, g.d0, { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }, Math.hypot(a.x - b.x, a.y - b.y), r.width, r.height);
        zDraw(false); zoom.classList.add('is-zoomed');
      } else if (g.k === 'one' && e.touches.length === 1) {
        var p = pt(e.touches[0], r);
        if (Math.abs(p.x - g.p0.x) + Math.abs(p.y - g.p0.y) > 10) g.moved = true;
        if (zs.s > 1) { e.preventDefault(); zs = ZM.clampPan(zs.s, g.tx0 + p.x - g.p0.x, g.ty0 + p.y - g.p0.y, r.width, r.height); zDraw(false); }
      }
    }, { passive: false });
    zTrack.addEventListener('touchend', function (e) {
      if (!g) return;
      if (g.k === 'pinch') {
        if (e.touches.length) return;   // one finger still down: wait for it
        if (zs.s < 1.05) { zReset(true); zAlign(zAt, false); }
        g = null; return;
      }
      if (g.k === 'one' && !g.moved && Date.now() - g.at < 300) {
        var now = Date.now(), p = g.p0;
        if (lastTap && now - lastTap.at < 320 && Math.abs(p.x - lastTap.p.x) + Math.abs(p.y - lastTap.p.y) < 40) {
          var r = rect();
          if (r) { zs = ZM.toggle(zs.s, zs.tx, zs.ty, p.x, p.y, r.width, r.height); zDraw(true); if (zs.s === 1) zAlign(zAt, false); }
          if (e.cancelable) e.preventDefault();
          lastTap = null;
          if (typeof gtag === 'function') gtag('event', 'photo_zoom_pinch', { how: 'double_tap' });
        } else lastTap = { at: now, p: p };
      }
      g = null;
    });
    zTrack.addEventListener('touchcancel', function () { g = null; if (zs.s < 1.05) { zReset(false); zAlign(zAt, false); } });
    // Safari would zoom the whole page with two fingers
    zoom.addEventListener('gesturestart', function (e) { e.preventDefault(); });
    // a mouse: a double click zooms in and out, a drag moves a zoomed photo; a trackpad pinch (ctrl + wheel) zooms
    zTrack.addEventListener('dblclick', function (e) {
      if (Date.now() - touchAt < 1000) return;   // a phone's double tap is handled above
      var r = rect(); if (!r) return;
      zs = ZM.toggle(zs.s, zs.tx, zs.ty, e.clientX - r.left, e.clientY - r.top, r.width, r.height); zDraw(true);
      if (zs.s === 1) zAlign(zAt, false);
    });
    var drag = null;
    zTrack.addEventListener('mousedown', function (e) {
      if (zs.s <= 1 || e.button !== 0) return;
      e.preventDefault(); drag = { x: e.clientX, y: e.clientY, tx0: zs.tx, ty0: zs.ty };
    });
    window.addEventListener('mousemove', function (e) {
      if (!drag) return; var r = rect(); if (!r) return;
      zs = ZM.clampPan(zs.s, drag.tx0 + e.clientX - drag.x, drag.ty0 + e.clientY - drag.y, r.width, r.height); zDraw(false);
    });
    window.addEventListener('mouseup', function () { drag = null; });
    zTrack.addEventListener('wheel', function (e) {
      if (!e.ctrlKey) return;
      e.preventDefault();
      var r = rect(); if (!r) return;
      var m = { x: e.clientX - r.left, y: e.clientY - r.top };
      zs = ZM.pinch(zs.s, zs.tx, zs.ty, m, 100, m, 100 * Math.exp(-e.deltaY / 100), r.width, r.height); zDraw(false);
      if (zs.s === 1) zAlign(zAt, false);
    }, { passive: false });
  }
  // Back closes the photo (app-core.js asks here first): the step that opening it added is the one Back takes
  var zName = '';
  function zPage() { var pg = document.getElementById('page-cultivar'), h = pg && pg.classList.contains('active') && pg.querySelector('h1'); return h ? h.textContent.trim() : ''; }
  window.aoZoomPop = function (e) {
    if (zSkipPop) { zSkipPop = false; return true; }
    if (zoom && zoom.open && zPushed) { zPushed = false; zoom.close(); return true; }
    // Forward onto the step a closed photo left: the same page, nothing to do. From another page it is an ordinary Back
    if (e && e.state && e.state.aoZoom && zName && zName === zPage()) return true;
    return false;
  };
  gal.addEventListener('click', function (e) {
    var im = e.target.closest && e.target.closest('.gallery--b .gallery__item .gallery__img img');
    if (!im || e.target.closest('a')) return;
    if (!zoom) zBuild();
    if (typeof zoom.showModal !== 'function') return;
    zItems = photos();
    var at = Math.max(0, zItems.indexOf(im.closest('.gallery__item')));
    zTrack.innerHTML = zItems.map(function () { return '<div class="photo-zoom__slide"><img alt="" decoding="async"></div>'; }).join('');
    zSlides = [].slice.call(zTrack.children);
    zoom.classList.toggle('is-one', zItems.length < 2);
    zs = { s: 1, tx: 0, ty: 0 }; zAt = at;
    zTexts();
    zoom.showModal();
    zAlign(at, false); zMark(at);
    if (zMove) zMove.opened();
    zName = zPage();
    try { history.pushState(Object.assign({}, history.state || {}, { aoZoom: 1 }), '', location.href); zPushed = true; } catch (er) { zPushed = false; }
    if (typeof gtag === 'function') gtag('event', 'photo_zoom_open', { n: zItems.length });
  });
  layout();
})();

// ---- 「？」 beside the words a newcomer may not know (owner, 11-27: 正しい知識がない人も投稿しやすく). A tap opens one
//      short line under the word; a second tap closes it. The labels themselves are left as they are ----
(function () {
  var TERMS = {
    species: ['原種', '自然の中に生えている野生の種そのものです。学名（例: Anthurium crystallinum）がついています。人が交配して作ったものではありません。'],
    hybrid: ['Hybrid', '人が 2 つ以上の種や品種を交配して作った植物です。作った人やナーセリー（作出者）が説明していることが多いです。'],
    unknown: ['不明', '野生の種なのか、交配で作られたのか、はっきり書いた情報が見つからない名前です。迷ったらこれで大丈夫です。不明の名前はいつも 1 株だけの名前（Clone）として登録します。'],
    clone: ['Clone', '1 株と、その株から株分けや茎からの組織培養で増やした株だけが名乗る名前です。種から育てた兄弟の株は、同じ名前を名乗れません。'],
    qualifier: ['分類', 'ほとんどの場合は「記載種」のままで大丈夫です。sp. などは、学名がまだ決まっていない株や、亜種・変種のときに使います。'],
    author: ['記載者', 'その種の学名を、論文などで初めて発表した人です。Engl.（エングラー）のように略して書かれます。わからなければ空欄で大丈夫です。「AI自動記入」でも調べられます。'],
    year: ['発表年', 'その学名が発表された年です。わからなければ空欄で大丈夫です。'],
    collector: ['採集者', '学名のもとになった標本（タイプ標本）を野外で採った人です。お店や輸入した人ではありません。'],
    locality: ['タイプ産地', '学名のもとになった標本が採られた場所です。買ったお店や、輸入元の国とは別のものです。'],
    habitat: ['分布', 'その種が野生で生えている国や地域です。'],
    cross: ['交配式', '母（種をつけた株）× 父（花粉を出した株）の組み合わせです。「A × B」のように書きます。わからなければ「親が不明」を選んでください。'],
    namer: ['名付けた人', 'その名前や番号をつけた人やナーセリーです。ラベルや販売ページに書かれていることがあります。わからなければ空欄で大丈夫です。']
  };
  function button(key) {
    var b = document.createElement('button');
    b.type = 'button'; b.className = 'term-help'; b.setAttribute('data-term', key);
    b.setAttribute('aria-expanded', 'false'); b.setAttribute('aria-label', '「' + TERMS[key][0] + '」とは');
    b.textContent = '?';
    return b;
  }
  function add(el, key, where) {
    if (!el || el.querySelector('.term-help[data-term="' + key + '"]')) return;
    if (where === 'after') { if (el.nextElementSibling && el.nextElementSibling.matches && el.nextElementSibling.matches('.term-help[data-term="' + key + '"]')) return; el.insertAdjacentElement('afterend', button(key)); }
    else el.appendChild(button(key));
  }
  // a label whose own words start with the given text (labels are matched by text: they carry no ids)
  function labelIn(root, text) {
    if (!root) return null;
    var ls = root.querySelectorAll('label.form-label');
    for (var i = 0; i < ls.length; i++) if (ls[i].textContent.trim().indexOf(text) === 0) return ls[i];
    return null;
  }
  function wire() {
    var p = document.getElementById('page-contribute');
    if (!p) return;
    ['species', 'hybrid', 'unknown'].forEach(function (v) {
      var r = p.querySelector('input[name="cultivar-parentage"][value="' + v + '"]');
      var term = r && r.closest('.form-radio') && r.closest('.form-radio').querySelector('.type-term');
      add(term, v, 'after');
    });
    var q2 = p.querySelector('#kind-clone-q .type-q'); add(q2, 'clone');
    var sub = p.querySelector('#species-subcategory > label'); add(sub, 'qualifier');
    var sf = document.getElementById('species-fields');
    add(labelIn(sf, '記載者'), 'author'); add(labelIn(sf, '発表年'), 'year'); add(labelIn(sf, '採集者'), 'collector');
    add(labelIn(sf, 'タイプ産地'), 'locality'); add(labelIn(sf, '分布'), 'habitat');
    add(labelIn(document.getElementById('clone-fields'), '名付けた人物'), 'namer');
    add(labelIn(document.getElementById('hybrid-fields'), '作出者'), 'namer');
    ['clone-fields', 'hybrid-fields', 'seedling-fields'].forEach(function (id) { add(labelIn(document.getElementById(id), '交配式'), 'cross'); });
  }
  document.addEventListener('click', function (e) {
    var b = e.target.closest && e.target.closest('.term-help');
    if (!b) return;
    // inside a radio's label: open the line, do not choose the radio
    e.preventDefault(); e.stopPropagation();
    var key = b.getAttribute('data-term'), t = TERMS[key];
    if (!t) return;
    var host = b.closest('.form-radio') || b.closest('label') || b.parentElement;
    var tip = host.nextElementSibling && host.nextElementSibling.classList && host.nextElementSibling.classList.contains('term-tip') && host.nextElementSibling.getAttribute('data-term') === key ? host.nextElementSibling : null;
    if (tip) { tip.remove(); b.setAttribute('aria-expanded', 'false'); return; }
    tip = document.createElement('p');
    tip.className = 'term-tip'; tip.setAttribute('data-term', key); tip.setAttribute('role', 'note');
    tip.innerHTML = '<b></b>';
    tip.firstChild.textContent = t[0];
    tip.appendChild(document.createTextNode(' ' + t[1]));
    host.insertAdjacentElement('afterend', tip);
    b.setAttribute('aria-expanded', 'true');
    if (typeof gtag === 'function') gtag('event', 'term_help', { term: key });
  }, true);
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', wire); else wire();
  document.addEventListener('ao:page', function (e) { if (e.detail === 'contribute') setTimeout(wire, 0); });
})();

/* ============================================================
   写真と名前だけ (proposal 5): with the name in the name fields, the origin fields step aside; the record is tagged
   quick_post and, being short of a record, sits folded under 「記録が足りない名前」 until someone fills it in.
   (The label box that stood above the kind questions was taken out on 11-27 at the owner's word: with the name
   fields below it, there were two places to write the name. Its reading of the name lives in those fields.)
   ============================================================ */
(function () {
  'use strict';
  var $ = function (id) { return document.getElementById(id); };
  function pg() { return $('page-contribute'); }

  // 写真と名前だけ: the name as written in the fields, the second step is the photos alone, and the record is tagged
  function quick() {
    var p = pg(); if (!p) return;
    var nm = $('cultivar-name-input'), t = (p.querySelector('input[name="cultivar-type"]:checked') || {}).value || 'species';
    if (!nm || !nm.value.trim()) {
      var f = window.nameBuilderPrimaryField ? window.nameBuilderPrimaryField(t) : nm;
      if (f) { f.focus(); if (typeof showFieldError === 'function') showFieldError(f, 'まず名前を入れてください'); }
      return;
    }
    p.classList.add('contribute--quick');
    if (typeof gtag === 'function') gtag('event', 'quick_post_start');
    setTimeout(function () { var n = $('cstep-next'); if (n) n.click(); }, 120);
  }
  window.aoQuickPost = function () { var p = pg(); return !!(p && p.classList.contains('contribute--quick')); };

  function build(tries) {
    var p = pg(); if (!p || $('nf-quick')) return;
    if (!p.classList.contains('contribute--stepped')) { if ((tries || 0) < 20) setTimeout(function () { build((tries || 0) + 1); }, 150); return; }
    var img = $('contribute-upload-area'), card = img && img.closest('.card'), origin = $('origin-card');
    if (!card || !origin) return;
    // the way in comes after the name and the photos, the two things it records
    var q = document.createElement('p');
    q.className = 'nf-quick'; q.setAttribute('data-cstep', '1');
    q.innerHTML = '<button type="button" class="nf-link" id="nf-quick">わからないことが多いときは、写真と名前だけで投稿する</button>';
    card.appendChild(q);
    // the second step in 写真と名前だけ (a Hybrid, Clone or 不明 name): what happens to the record, and the parents if known
    if (!$('quick-note')) {
      var box = document.createElement('div');
      box.className = 'quick-box'; box.id = 'quick-box'; box.setAttribute('data-cstep', '2');
      origin.insertAdjacentElement('beforebegin', box);
      var n = document.createElement('p');
      n.className = 'quick-note'; n.id = 'quick-note';
      n.textContent = 'わからない所は空けたままで大丈夫です。区分や由来は、詳しい人や管理者があとで確かめて足します。';
      box.appendChild(n);
      var back = document.createElement('p');
      back.className = 'quick-back'; back.id = 'quick-back';
      back.innerHTML = '<button type="button" class="nf-link" id="quick-off">由来もわかるので、ふつうに書く</button>';
      n.insertAdjacentElement('afterend', back);
      // the parents, when the label or the seller gives them (item 3, 11-27). Optional; written into the cross
      // fields the full form uses, so they are saved the same way. A wild species has no parents: not asked then
      var qp = document.createElement('div');
      qp.className = 'quick-parents'; qp.id = 'quick-parents';
      qp.innerHTML = '<label class="form-label" for="qp-a">交配親（わかれば）</label>'
        + '<div class="formula-box"><input type="text" class="form-input flex-1" id="qp-a" placeholder="母（種子親）" autocomplete="off" autocapitalize="off" autocorrect="off" spellcheck="false">'
        + '<span class="formula-operator">&times;</span><input type="text" class="form-input flex-1" id="qp-b" placeholder="父（花粉親）" autocomplete="off" autocapitalize="off" autocorrect="off" spellcheck="false"></div>'
        + '<p class="type-def">ラベルに「crystallinum × magnificum」のように親が書いてあれば、2 つとも入れてください。わからなければ空けたままで大丈夫です。</p>';
      back.insertAdjacentElement('afterend', qp);
    }
  }
  document.addEventListener('click', function (e) {
    if (!e.target.closest) return;
    if (e.target.closest('#nf-quick')) { e.preventDefault(); quick(); return; }
    if (e.target.closest('#quick-off')) { e.preventDefault(); var p = pg(); if (p) p.classList.remove('contribute--quick'); }
  });
  // the quick post's parents go into the cross fields of the kind as read: Clone → 交配式, Hybrid / 不明 → 交配式.
  // Both given: the 'parents unknown' tick that 不明 sets by itself comes off. One or none: nothing is recorded as a cross
  function quickParents() {
    var a = $('qp-a'), b = $('qp-b'); if (!a || !b) return;
    var t = (document.querySelector('#page-contribute input[name="cultivar-type"]:checked') || {}).value;
    var box = t === 'clone' ? $('formula-inputs') : t === 'hybrid' ? $('hybrid-formula-inputs') : null;
    var unk = t === 'clone' ? $('formula-unknown') : t === 'hybrid' ? $('hybrid-formula-unknown') : null;
    if (!box) return;
    var ins = box.querySelectorAll('input');
    if (ins.length < 2) return;
    var va = a.value.trim(), vb = b.value.trim();
    ins[0].value = va; ins[1].value = vb;
    if (va && vb && unk && unk.checked) { unk.checked = false; unk.dispatchEvent(new Event('change', { bubbles: true })); }
    var cx = $('hybrid-formula-complex');
    if (va && vb && t === 'hybrid' && cx && cx.checked) { cx.checked = false; cx.dispatchEvent(new Event('change', { bubbles: true })); }
  }
  document.addEventListener('input', function (e) { if (e.target && (e.target.id === 'qp-a' || e.target.id === 'qp-b')) quickParents(); });
  // a fresh start empties them with the rest
  document.addEventListener('ao:page', function (e) { if (e.detail === 'contribute') { var a = $('qp-a'), b = $('qp-b'); if (a) a.value = ''; if (b) b.value = ''; } });
  // a fresh visit starts as a full post
  function reset() {
    var p = pg(); if (!p) return;
    build();
    p.classList.remove('contribute--quick');
  }
  document.addEventListener('ao:page', function (e) { if (e.detail === 'contribute') setTimeout(reset, 60); });
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', function () { setTimeout(build, 300); }); else setTimeout(build, 300);
})();

/* ============================================================
   Names already in the archive, under the name field being typed (owner, 11-27: kept from the label box that was
   taken out). From three letters: names of the chosen genus that hold what is typed, or are a letter or two from it.
   The same name is left to the duplicate note under the registered name; this list is for finding it before that.
   ============================================================ */
(function () {
  'use strict';
  var $ = function (id) { return document.getElementById(id); };
  var FIELDS = ['nb-epithet', 'nb-cultivar'];
  var KIND = { species: '原種', hybrid: 'Hybrid', clone: 'Clone', seedling: '実生' };
  function esc(s) { return String(s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function data() { return window.cultivarData || (typeof cultivarData !== 'undefined' ? cultivarData : null); }
  function editing() { return typeof window.isContributeEditMode === 'function' && window.isContributeEditMode(); }
  function hits(raw) {
    var d = data(), fold = window.foldName;
    if (!d || !fold || !window.nameMatches) return [];
    var q = fold(raw);
    if (q.length < 3) return [];
    var G = ($('contribute-genus-select') || {}).value || '', g = G.toLowerCase(), reg = (($('cultivar-name-input') || {}).value || '').trim();
    var type = (document.querySelector('#page-contribute input[name="cultivar-type"]:checked') || {}).value || 'species';
    // what the duplicate note under the registered name already names (the same name, or a letter off) is not listed twice
    var dup = reg && window.findContributeDuplicate && window.buildContributeFullName ? window.findContributeDuplicate(window.buildContributeFullName(G, type, reg), G) : null;
    var shown = dup ? [dup.exact].concat(dup.near || []).filter(Boolean) : [];
    var out = [], near = [];
    Object.keys(d).forEach(function (name) {
      var e = d[name] || {};
      if (e._isPrivate || shown.indexOf(name) !== -1) return;
      if (g && name.toLowerCase().indexOf(g + ' ') !== 0) return;
      var item = { fullName: name, entry: e };
      if (window.nameMatches(item, raw)) out.push(name);
      else if (window.nameNearly && window.nameNearly(item, raw)) near.push(name);
    });
    out.sort(function (a, b) { return a.length - b.length || (a < b ? -1 : 1); });
    return out.concat(near).slice(0, 5);
  }
  function box(field) {
    var b = $('nb-hits');
    if (!b) { b = document.createElement('div'); b.className = 'nb-hits'; b.id = 'nb-hits'; b.setAttribute('aria-live', 'polite'); }
    var at = (field.closest && field.closest('.nb-slot')) || field;   // under the field and its caption
    if (b.previousElementSibling !== at) at.insertAdjacentElement('afterend', b);
    return b;
  }
  function hide() { var b = $('nb-hits'); if (b) { b.hidden = true; b.innerHTML = ''; } }
  function draw(field) {
    if (editing()) { hide(); return; }
    var hs = hits(field.value);
    if (!hs.length) { hide(); return; }
    var b = box(field);
    b.innerHTML = '<p class="nb-hits__q">登録済みの名前</p><ul>' + hs.map(function (n) {
      var short = n.replace(/^\S+\s+/, '').replace(' [Seedling]', '');
      return '<li><a href="' + esc(aoEntryHref(n)) + '" data-nav="cultivar" data-key="' + esc(n) + '"><span><i>' + esc(short) + '</i> <span class="nb-hits__kind">' + esc(KIND[String((data()[n] || {})._type || '').toLowerCase()] || '') + '</span></span><span class="nb-hits__go">写真や記録を足す →</span></a></li>';
    }).join('') + '</ul><p class="nb-hits__note">同じ植物なら、新しく登録せずに、そのページから写真や記録を足せます。</p>';
    b.hidden = false;
  }
  var timer = null;
  document.addEventListener('input', function (e) {
    var f = e.target;
    if (!f || FIELDS.indexOf(f.id) === -1) return;
    clearTimeout(timer);
    timer = setTimeout(function () { draw(f); }, 150);
  });
  // another field, another kind or a fresh visit: the list goes
  document.addEventListener('focusin', function (e) {
    var f = e.target, b = $('nb-hits');
    if (!b || b.hidden || !f || !f.id) return;
    if (FIELDS.indexOf(f.id) !== -1) { if (b.previousElementSibling !== ((f.closest && f.closest('.nb-slot')) || f)) draw(f); return; }
    if (b.contains(f)) return;
    if (f.closest && f.closest('#page-contribute') && /^(INPUT|TEXTAREA|SELECT)$/.test(f.tagName) && f.type !== 'radio') hide();
  });
  document.addEventListener('change', function (e) {
    var n = e.target && e.target.name;
    if (n === 'cultivar-type' || n === 'cultivar-parentage' || (e.target && e.target.id === 'contribute-genus-select')) hide();
  });
  document.addEventListener('ao:page', function (e) { if (e.detail === 'contribute') hide(); });
})();

/* ============================================================
   12-20 メニュー (便3, SPEC §4.1, design Fable 5.2): the new look only (html.ao-new, the admin's trial; css/ao-new.css
   「12-20 メニュー・人物・産地・年表」). The menu's own links keep their ids and data-nav: in the new look they are
   gathered into white cards — the card about you (or the sign-in), 図鑑を読む, このサイト, 設定 — then OFUSE, the small
   print and ログアウト at the foot. The rows only the new look has (the headings, 名前の違い, the small print, 言語) are
   in index.html with hidden and are shown here. When the look goes, every link goes back where it was and they hide.
   ============================================================ */
(function () {
  'use strict';
  var nav = document.getElementById('mobileNav');
  if (!nav) return;
  function aoNew() { return !!(window.aoNewUi && window.aoNewUi()); }
  function en() { return window.currentLang === 'en'; }
  function L(ja, e) { return en() ? e : ja; }
  function kid(sel) { return nav.querySelector(':scope > ' + sel); }
  function div(cls) { var d = document.createElement('div'); d.className = cls; return d; }
  // the menu's links as index.html has them (taken now, before anything moves)
  var R = {
    profile: document.getElementById('nav-profile'), auth: document.getElementById('nav-auth'),
    reading: kid('a[data-nav="reading"]'), glossary: kid('a[data-nav="glossary"]'), people: kid('a[data-nav="people"]'),
    locality: kid('a[data-nav="locality"]'), climate: kid('a[data-nav="climate"]'), nurseries: kid('a[data-nav="nurseries"]'), tools: kid('a[data-nav="tools"]'),
    guide: kid('a[data-nav="guide"]'), about: kid('a[data-nav="about"]'), contact: kid('a[data-nav="contact"]'),
    more: kid('.mnav__more'), names: nav.querySelector('.mnav__more > a[data-nav="names"]'), login: kid('.mnav__login'),
    divider: kid('.mobile-nav__divider'), donate: kid('.donate-slot'), legal: kid('.mnav__legal'),
    hRead: kid('[data-mnav-h="read"]'), hSite: kid('[data-mnav-h="site"]'), hSet: kid('[data-mnav-h="set"]'),
    lab: nav.querySelector('.mnav__lab')
  };
  var only = Array.prototype.slice.call(nav.querySelectorAll('.ao-only'));
  var orig = null, made = [], built = false, who = { uid: '', name: '', av: '' };

  function words() {
    if (R.hRead) R.hRead.textContent = L('図鑑を読む', 'Read the guide');
    if (R.hSite) R.hSite.textContent = L('このサイト', 'This site');
    if (R.hSet) R.hSet.textContent = L('設定', 'Settings');
    if (R.lab) R.lab.textContent = L('言語', 'Language');
    if (R.login) R.login.textContent = L('ログインすると、自分の株を記録できます', 'Sign in to keep a record of your plants');
  }
  // the card about you: the round picture, the name, 「プロフィールを見る」 (the link itself is the menu's own)
  function meCard() {
    var u = window._currentUser, a = R.profile;
    if (!a || !u) return;
    if (who.uid !== u.id) {
      who = { uid: u.id, name: (window._profileCache && window._profileCache[u.id]) || '', av: '' };
      var sb = window._supabaseClient;
      if (sb && sb.from) {
        var uid = u.id;
        sb.from('profiles').select('display_name, avatar_url').eq('id', uid).maybeSingle().then(function (r) {
          if (who.uid !== uid || !r || !r.data) return;
          who.name = r.data.display_name || who.name;
          who.av = (window.usableAvatarUrl && window.usableAvatarUrl(r.data.avatar_url)) || '';
          if (built) meCard();
        }, function () { /* the card keeps the leaf and the word */ });
      }
    }
    var fall = window.defaultAvatarUrl ? window.defaultAvatarUrl(u.id) : '';
    var av = a.querySelector('.mnav__av');
    if (!av) {
      a.textContent = '';
      av = document.createElement('span'); av.className = 'mnav__av'; av.setAttribute('aria-hidden', 'true');
      var img = document.createElement('img'); img.alt = ''; img.width = 48; img.height = 48; img.decoding = 'async';
      img.addEventListener('error', function () { var f = window.defaultAvatarUrl ? window.defaultAvatarUrl(who.uid) : ''; if (f && img.getAttribute('src') !== f) img.src = f; });
      av.appendChild(img);
      var tx = document.createElement('span'); tx.className = 'mnav__who';
      tx.innerHTML = '<b class="mnav__name"></b><span class="mnav__sub"></span>';
      a.appendChild(av); a.appendChild(tx);
    }
    var im = av.querySelector('img'), src = who.av || fall;
    if (src && im.getAttribute('src') !== src) im.src = src;
    a.querySelector('.mnav__name').textContent = who.name || L('プロフィール', 'Profile');
    a.querySelector('.mnav__sub').textContent = L('プロフィールを見る', 'View profile');
  }
  // ログイン: under the line about signing in, at the top; ログアウト: a plain link at the very foot
  function placeAuth() {
    if (!R.auth) return;
    var box = nav.querySelector(':scope > .mnav__loginbox');
    if (window._currentUser) {
      R.auth.classList.remove('mnav__signin');
      if (box) box.hidden = true;
      nav.appendChild(R.auth);
    } else if (box) {
      box.hidden = false;
      R.auth.classList.add('mnav__signin');
      box.appendChild(R.auth);
    }
  }
  function build() {
    if (!built) {
      orig = Array.prototype.slice.call(nav.children);
      var head = kid('.mobile-nav__head'), box = div('mnav__loginbox'), g1 = div('mnav__group'), g2 = div('mnav__group');
      made = [box, g1, g2];
      [R.reading, R.glossary, R.names, R.people, R.locality, R.climate, R.nurseries, R.tools].forEach(function (a) { if (a) g1.appendChild(a); });
      [R.guide, R.about, R.contact].forEach(function (a) { if (a) g2.appendChild(a); });
      if (R.login) box.appendChild(R.login);
      if (R.divider) R.divider.classList.add('mnav__group', 'mnav__set');
      // the order on screen and for the keyboard: you, 図鑑を読む, このサイト, 設定, OFUSE, the small print, ログアウト
      var seq = [head, R.profile, box, R.hRead, g1, R.hSite, g2, R.hSet, R.divider, R.donate, R.legal].filter(Boolean);
      var at = head ? head.nextSibling : nav.firstChild;
      seq.slice(head ? 1 : 0).forEach(function (n) { nav.insertBefore(n, at); at = n.nextSibling; });
      nav.classList.add('mnav--new');
      built = true;
    }
    only.forEach(function (e) { e.hidden = e === R.more; });   // 名前の違い has left its holder for the first card
    words();
    placeAuth();
    meCard();
  }
  function unbuild() {
    if (!built) return;
    built = false;
    if (R.names && R.more) R.more.appendChild(R.names);
    if (R.login) nav.appendChild(R.login);
    orig.forEach(function (n) { nav.appendChild(n); });
    made.forEach(function (n) { if (n.parentNode) n.parentNode.removeChild(n); });
    made = [];
    if (R.divider) R.divider.classList.remove('mnav__group', 'mnav__set');
    if (R.auth) R.auth.classList.remove('mnav__signin');
    if (R.profile && R.profile.querySelector('.mnav__av')) R.profile.textContent = 'プロフィール';
    only.forEach(function (e) { e.hidden = true; });
    nav.classList.remove('mnav--new');
  }
  function sync() { if (aoNew()) build(); else unbuild(); }
  window._aoMenuLook = sync;
  sync();
  // the sign-in decides the look (plants.js syncNewUi listens to the same event and comes first)
  document.addEventListener('ao:auth', function () { setTimeout(sync, 0); });
  document.addEventListener('ao:lang', function () { if (built) { words(); meCard(); } });
  // checked again each time the menu opens (the look may have come since)
  if (window.MutationObserver) new MutationObserver(function () { if (nav.classList.contains('open')) sync(); }).observe(nav, { attributes: true, attributeFilter: ['class'] });
})();
