// Generate static SEO stub pages for genus / cultivar URLs.
//
// GitHub Pages serves SPA deep links via 404.html (HTTP 404), which search
// engines refuse to index. This script writes a real index.html for every
// genus and cultivar URL so crawlers get HTTP 200 + correct meta/OGP/JSON-LD.
// Each stub is a copy of wireframe/index.html with page-specific meta tags;
// the SPA's dynamic <base href="/"> makes all relative assets resolve from
// the site root, and handleInitialRoute() renders the right page on load.
//
// Intended to run in CI (Linux) right before upload — generated directories
// are NOT committed. Usage: node scripts/generate-static-pages.js
const https = require('https');
const fs = require('fs');
const path = require('path');
const people = require('./lib/people');
const geo = require('./lib/geo');
const LocalityPowo = require('./lib/locality-powo');
const RecordGate = require('../wireframe/js/record-gate');
const ToolGate = require('../wireframe/js/tool-gate');
const EntryMeta = require('../wireframe/js/entry-meta');
const PhotoParts = require('../wireframe/js/photo-parts');
const Photos = require('./lib/photos');
const EntryDates = require('./lib/entry-dates');
const SearchPhotos = require('./lib/search-photos');   // 12-25: the photos in the JSON-LD, the HTML and the sitemap
const AoTraits = require('../wireframe/js/traits');
const photoManifest = Photos.loadManifest();   // written by scripts/build-photos.js earlier in the deploy
const AUTHORITY = (() => { try { return JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'wireframe', 'data', 'people-authority.json'), 'utf8')); } catch (e) { return {}; } })();
const { ogSlug } = require('./lib/og-slug');
// 名前の意味 (12-24): the first line of a 原種's label, the same words as the app's (archive.js meaningCell), sources too
const MEANINGS = (() => { try { return JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'wireframe', 'data', 'name-meanings.json'), 'utf8')); } catch (e) { return {}; } })();
function meaningHtml(c, en) {
  const m = MEANINGS[c.id];
  if (!m || m.n !== c.cultivar_name) return '';
  return '<div class="specimen__cell specimen__cell--wide specimen__cell--mean"><span class="specimen__k">' + (en ? 'Meaning of the name' : '名前の意味') + '</span><span class="specimen__v">' + escAttr(en ? m.en : m.ja)
    + '<details class="trait-src"><summary>' + (en ? 'Sources' : '出典') + '</summary>' + m.src.map(s => '<q lang="la-x-en" class="trait-src__q">' + escAttr(s.q) + '</q><span class="trait-src__cite"><a href="' + escAttr(s.u) + '" target="_blank" rel="noopener">' + escAttr(s.t) + '</a></span>').join('') + '</details></span></div>';
}
// 名前のもとになった標本 (12-25): where the type specimen is kept, the same words as the app's (archive.js typeSpecimenCell)
const TYPESP = (() => { try { return JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'wireframe', 'data', 'type-specimens.json'), 'utf8')); } catch (e) { return {}; } })();
const TYPESP_T = (() => { try { return JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'wireframe', 'i18n', 'translations.json'), 'utf8')); } catch (e) { return {}; } })();
function typeSpecimenHtml(c, en) {
  const m = TYPESP[c.id], t = k => escAttr((TYPESP_T[k] || {})[en ? 'en' : 'jp'] || '');
  if (!m || m.n !== c.cultivar_name) return '';
  return '<div class="specimen__cell specimen__cell--wide specimen__cell--typesp"><span class="specimen__k">' + t('spec_type_specimen') + '</span><span class="specimen__v">' + escAttr(en ? m.en : m.ja)
    + '<span class="typesp__kind">' + t('typesp_' + m.k) + '</span><a class="typesp__link" href="' + escAttr(m.u) + '" target="_blank" rel="noopener">' + t(m.l ? 'typesp_open_' + m.l : m.k === 'figure' ? 'typesp_open_figure' : m.p ? 'typesp_open_photo' : 'typesp_open') + '</a>'
    + '<details class="trait-src"><summary>' + (en ? 'Sources' : '出典') + '</summary>' + m.src.map(s => '<q lang="la-x-en" class="trait-src__q">' + escAttr(s.q) + '</q><span class="trait-src__cite"><a href="' + escAttr(s.u) + '" target="_blank" rel="noopener">' + escAttr(s.t) + '</a></span>').join('') + '</details></span></div>';
}
// 古い名前（異名） (12-27): under the year of publication, the app's own words (entry-meta.js oldNamesHtml)
const OLDS = (() => { try { return JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'wireframe', 'data', 'old-names.json'), 'utf8')); } catch (e) { return { sp: {} }; } })();
const oldNamesCell = (c, en) => EntryMeta.oldNamesHtml(c.cultivar_name, OLDS.sp[c.cultivar_name], OLDS.made, en, en ? '/en/' : '/');
// 生え方・葉柄の断面 (12-25): the app fills these in after the page opens (archive.js traitCell); the plain HTML has them too,
// the same words and the same rule for what may be shown (traits.js showable)
let TRAITS = {};
function traitsHtml(c, en) {
  const t = k => (TYPESP_T[k] || {})[en ? 'en' : 'jp'] || '', lang = en ? 'en' : 'jp';
  return ['habit', 'petiole'].map(f => {
    const r = (TRAITS[c.id] || []).find(x => x.field === f && AoTraits.showable(x));
    if (!r) return '';
    const spm = r.source_kind === 'specimen';
    const kind = spm ? t('trait_specimen') + ': ' : r.source_kind === 'protologue' ? t('trait_protologue') + ': ' : r.source_kind === 'redescription' ? t('trait_redescription') + ': ' : '';
    const src = r.url && /^https?:\/\//i.test(r.url) ? '<a href="' + escAttr(r.url) + '" target="_blank" rel="noopener">' + escAttr(r.source) + '</a>' : escAttr(r.source);
    return '<div class="specimen__cell specimen__cell--trait"><span class="specimen__k">' + escAttr(t(f === 'habit' ? 'spec_habit' : 'spec_petiole')) + '</span><span class="specimen__v">' + escAttr(AoTraits.valueText(r, lang))
      + '<details class="trait-src"><summary>' + escAttr(t(spm ? 'trait_label_quote' : 'trait_quote')) + '</summary><q lang="la-x-en" class="trait-src__q">' + escAttr(r.quote) + '</q><span class="trait-src__cite">' + escAttr(kind) + src + '</span></details></span></div>';
  }).join('');
}
// 原種の短い説明 (12-25): EntryMeta.lead, with the app's own names for places (the tables in archive.js, so both say the same)
const placeJa = (() => {
  const src = fs.readFileSync(path.join(__dirname, '..', 'wireframe', 'js', 'archive.js'), 'utf8');
  const a = src.indexOf('  var COUNTRY_JA = {'), b = src.indexOf('  function regionJa(', a);
  if (a < 0 || b < 0) throw new Error('archive.js: the tables of place names not found');
  const t = require('vm').runInNewContext('(function () {' + src.slice(a, b) + ' return [COUNTRY_JA, REGION_JA]; })()');
  return r => t[0][r] || t[1][r] || '';
})();
function leadHtml(c, en) {
  const r = (TRAITS[c.id] || []).find(x => x.field === 'habit' && AoTraits.showable(x));
  const text = EntryMeta.lead(c, { en, place: placeJa, habit: r ? { words: r.vals.map(v => AoTraits.label(v, en ? 'en' : 'jp')), specimen: r.source_kind === 'specimen' } : null });
  return text ? '<p class="entry-lead">' + sciHtmlIn(text, EntryMeta.name(c)) + '</p>' : '';
}
// the plant's own name in italics, the rest as it is
function sciHtmlIn(text, name) { return escAttr(text).split(escAttr(name)).join(sciHtml(name)); }
// what stands between the name and the photo on the plant page (12-25): the one line, then the place of the buttons, which
// the app fills. Same order and heights, so nothing moves when the app takes over.
function underNameHtml(c, en) {
  const o = (c.origins || []).filter(x => x && !x._type).sort((a, b) => (parseInt(b.trust, 10) || 0) - (parseInt(a.trust, 10) || 0))[0] || {}, s = o.structured || {};
  const t = String, v = x => t(x == null ? '' : x).trim(), tags = c.tags || [], type = c.type || s.origin_type || 'species', year = x => (v(x).match(/\b(1[6-9]\d{2}|20\d{2})\b/) || [''])[0];
  const d = { type, tags, isIndividual: tags.indexOf('individual') !== -1, author: v(s.author_name), pubYear: year(s.publication_year) || year(o.discovery_year),
    breeder: v(s.breeder) || (type === 'clone' && v(s.namer) ? '' : v(o.discoverer_or_breeder)), namer: v(s.namer), namingYear: year(s.naming_year),
    parentA: v(c.parent_a_text), parentB: v(c.parent_b_text) };
  d.year = d.pubYear || d.namingYear;
  if (d.isIndividual) { d.namer = d.namer || d.breeder; d.breeder = ''; }
  if (tags.indexOf('breeder_unconfirmed') !== -1) { d.breederSaid = d.breeder; d.breeder = ''; }
  const line = EntryMeta.oneLine(d, en);
  return (line && !(en && require('./lib/en-pages').JA.test(line)) ? '<p class="pl-origin-line">' + sciText(line) + '&nbsp;<span aria-hidden="true">›</span></p>' : '')
    + '<div class="static-entry__row" aria-hidden="true"></div>';
}
function partHtml(c, en) {
  const sp = (c.type || 'species') === 'species';
  return '<p class="pl-part">' + (en ? (sp ? 'Name details (sourced)' : 'Name details (sourced, anyone can add)') : (sp ? '名前の情報（出典つき）' : '名前の情報（出典つき・だれでも追加できます）')) + '</p>';
}
function kindHtml(kind, en) { return '<div class="detail-kindline"><p class="mono detail-standard"><span class="pl-zukan">' + (en ? 'Archive' : '図鑑') + '</span>' + escAttr(kind) + '</p></div>'; }
// the habit and the petiole with their sources, for the app (archive.js): the page is whole without waiting for the table
function traitsDataHtml(c) {
  const rows = TRAITS[c.id] || [];
  return rows.length ? '<script type="application/json" id="ao-traits" data-id="' + c.id + '">' + JSON.stringify(rows).replace(/</g, '\\u003c') + '</script>' : '';
}
// 12-19 (daily proposal 2): English pages at /en/ (scripts/lib/en-pages.js)
const En = require('./lib/en-pages');

const SUPABASE_URL = 'https://jpgbehsrglsiwijglhjo.supabase.co';
const SUPABASE_ANON_KEY = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImpwZ2JlaHNyZ2xzaXdpamdsaGpvIiwicm9sZSI6ImFub24iLCJpYXQiOjE3NzMzMzQwNzAsImV4cCI6MjA4ODkxMDA3MH0.Up-z0b60_81GoLBpzoXZI01mPBSbvUS7t5MbrEWXkXA';
const SITE = 'https://aroidorigins.com';
const WIREFRAME = path.join(__dirname, '..', 'wireframe');
// an entry's address (item 8, 11-26): /anthurium/ace-of-spades/ rather than /anthurium/'Ace%20of%20Spades'/
const Addresses = require('./lib/entry-addresses');
const { getAll } = require('./lib/rest');
const fullNameOf = Addresses.fullNameOf;
// name -> the URL segment it was given (scripts/lib/entry-addresses.js); a name not in it takes the plain rule
let ADDR = new Map();
const restOfFull = Addresses.restOf;
const entryHref = (name, genus) => {
  const full = fullNameOf(name, genus);
  return SITE + '/' + full.split(' ')[0].toLowerCase() + '/' + (ADDR.has(full) ? ADDR.get(full) : EntryMeta.segment(restOfFull(full))) + '/';
};

function fetchJSON(urlPath) {
  return new Promise((resolve, reject) => {
    const url = new URL(urlPath, SUPABASE_URL);
    const options = {
      headers: {
        'apikey': SUPABASE_ANON_KEY,
        'Authorization': 'Bearer ' + SUPABASE_ANON_KEY,
      }
    };
    https.get(url.toString(), options, (res) => {
      // Without utf8 encoding, multi-byte chars split across chunks become U+FFFD
      res.setEncoding('utf8');
      let data = '';
      res.on('data', chunk => data += chunk);
      res.on('end', () => resolve(JSON.parse(data)));
    }).on('error', reject);
  });
}

// plain first screen of a cultivar page (removed by the SPA once it renders)
const TYPE_JP = { species: '原種', hybrid: 'Hybrid', clone: 'Clone', seedling: '実生' };
function sciHtml(name) {
  return String(name).split(/('[^']*'|"[^"]*")/).map(part => {
    if (/^['"]/.test(part)) return escAttr(part);
    return part.split(/(\s+)/).map(w => (/^[A-Za-z][A-Za-z.-]*$/.test(w) && !/^(sp|aff|cf|var|subsp)\.$/.test(w)) ? '<i>' + escAttr(w) + '</i>' : escAttr(w)).join('');
  }).join('').replace(/<\/i>(\s+)<i>/g, '$1');
}
// scientific names inside prose, as italicizeSciNames does on the site (app-core.js)
function sciText(text) {
  const G = 'Anthurium|Monstera|Philodendron|Platycerium|Alocasia|Syngonium|Rhaphidophora|Amydrium|Epipremnum';
  return escAttr(text)
    .replace(new RegExp('\\b(' + G + ')\\s+(?!(?:sp|aff|cf|var|subsp|ssp|x)\\b)([a-z][a-z-]{2,})\\b', 'g'), '<i>$1 $2</i>')
    .replace(new RegExp('\\b(' + G + ')(?=\\s+(?:sp|aff|cf)\\.)', 'g'), '<i>$1</i>');
}
function namesTitle(t) { return sciText(t).replace(/(^|[\s・（(])([a-z][a-z-]{3,})(?=[\s・）)]|$)/g, '$1<i>$2</i>'); }
// the stub photo's shown width: a phone's full width, else the 720 px it has always been drawn at
const PHOTO_SIZES = '(max-width: 768px) 100vw, 720px';
// a distribution with a noted region (structured.range_notes, basis 'cultivated'; archive.js rangeNotesOf, 12-23):
// the plain regions first, the noted one last with its note. null when there is no note to show.
function notedRange(kh, s, en) {
  const notes = (Array.isArray(s.range_notes) ? s.range_notes : []).filter(n => n && n.region && n.basis === 'cultivated');
  if (!notes.length || !kh) return null;
  const parts = String(kh).split(/\s*,\s*/).filter(Boolean);
  const plain = [], noted = [];
  for (const p of parts) {
    const c = geo.countryOf(p);
    if (!c) return null;
    const n = notes.find(x => x.region === p || geo.countryOf(x.region) === c);
    const label = en ? p : geo.countryJa(c);
    if (!n) { plain.push(escAttr(label)); continue; }
    const k = parseInt(n.count, 10) || 1;
    noted.push(escAttr(label + (en ? ' (' + (k === 1 ? 'one cultivated plant only' : k + ' cultivated plants only') + ')' : '（栽培株' + k + '点の記録のみ）')));
  }
  return plain.concat(noted).join(en ? ', ' : '、');
}
function staticEntryHtml(c, ctx) {
  // laid out like the plant page (same classes), so the page does not move when the app takes over (BOARD 10-07b T98)
  const os = (c.origins || []).filter(o => o && !o._type).sort((a, b) => (parseInt(b.trust, 10) || 0) - (parseInt(a.trust, 10) || 0));
  const o = os[0] || {}, s = o.structured || {};
  const type = c.type || s.origin_type || 'species';
  const genus = c.genus || 'Anthurium';
  const q = String(c.species_qualifier || '').toLowerCase().replace(/\./g, '');
  const undescribed = type === 'species' && (q === 'sp' || q === 'aff' || q === 'cf' || (s.species_status && s.species_status !== 'described'));
  const individual = (c.tags || []).indexOf('individual') !== -1;
  // the kind in two parts (owner, 11-25): 原種 / Hybrid / 不明, ・Clone for a one-plant name
  const kind = individual ? EntryMeta.kind({ type: 'clone', tags: ['individual'] }) : undescribed ? '未記載' : type === 'species' ? '原種' : (EntryMeta.kind(c) || TYPE_JP[type] || '');
  const name = EntryMeta.name(c);
  const yearOf = v => (String(v || '').match(/\b(1[6-9]\d{2}|20\d{2})\b/) || [''])[0];
  const absent = s.absent || {};
  const none = '<span class="absent absent--none">記録なし</span>';
  const cell = (k, v) => v ? '<div class="specimen__cell"><span class="specimen__k">' + escAttr(k) + '</span><span class="specimen__v">' + v + '</span></div>' : '';
  const places = v => { const ps = String(v || '').split(/\s*,\s*/).map(placeJa); if (ps.every(Boolean)) return ps.join('、'); const cs = geo.countriesOf(v); return cs.length && cs.length === String(v).split(/\s*,\s*/).length ? cs.map(geo.countryJa).join('、') : escAttr(v || ''); };
  let cells = '';
  if (type === 'species' && !undescribed && !individual) {
    cells += meaningHtml(c, false);
    cells += cell('記載者', escAttr(s.author_name || '') || none);
    cells += cell('発表年', yearOf(s.publication_year || o.discovery_year) ? '<span class="year">' + yearOf(s.publication_year || o.discovery_year) + '</span>' : none);
    cells += oldNamesCell(c, false);
    const tl = s.type_locality, kh = s.known_habitats || o.native_region;
    if (tl && kh && tl === kh) cells += cell('タイプ産地・分布', places(tl));
    else {
      cells += cell('タイプ産地', tl ? escAttr(geo.countryJa(tl)) : (absent.type_locality === 'sine_loc' ? '<span class="absent">原記載に記載なし（sine loc.）</span>' : none));
      cells += cell('分布', kh ? (notedRange(kh, s, false) || places(kh)) : none);
    }
    cells += typeSpecimenHtml(c, false);
    cells += traitsHtml(c, false);
  } else if (undescribed) {
    cells += cell('名前の状態', '未記載種');
    cells += cell('報告されている産地', places(s.origin_region || s.known_habitats || ''));
    cells += cell('近縁とされる種', escAttr(s.closest_species || ''));
  } else {
    // a Clone with a namer and no breeder: discoverer_or_breeder is that namer, shown as 命名者 (12-22, ai-fill-rules 5-2)
    const who = s.breeder || s.namer || o.discoverer_or_breeder || '';
    cells += cell(type === 'clone' && !s.breeder && s.namer ? '命名者' : '作出者', escAttr(who) || (type === 'seedling' || individual ? '' : (absent.breeder === 'not_applicable' ? '<span class="absent">該当なし（流通ラベル）</span>' : none)));
    cells += cell(type === 'seedling' ? '播種日' : '命名年', escAttr(type === 'seedling' ? String(s.sowing_date || '').replace(/^(\d{4})-(\d{2})-(\d{2}).*$/, '$1.$2.$3') : yearOf(s.naming_year || o.discovery_year)));
    if (c.parent_a_text || c.parent_b_text) cells += cell('交配式', sciHtml((c.parent_a_text || '不明') + ' × ' + (c.parent_b_text || '不明')));
  }
  if (type !== 'seedling') cells += '<div class="specimen__cell specimen__cell--wide specimen__cell--verify"><span class="specimen__k">検証</span><span class="specimen__v">' + (c.verified_at ? '<span class="verified-mark">✓</span> 検証済 <span class="num">' + new Date(c.verified_at).toLocaleDateString('sv-SE', { timeZone: 'Asia/Tokyo' }).replace(/-/g, '.') + '</span>' : '未検証') + '</span></div>';
  const aliases = EntryMeta.shownAliases(name, c.aliases, type);
  const rest = name.startsWith(genus + ' ') ? name.slice(genus.length + 1) : name;
  // the stub is the Japanese page: an English record with an approved Japanese translation shows the translation (11-27)
  const trJa = o.tr && o.tr.ja && o.tr.ja.from === o.body && !o.tr.ja.keep ? String(o.tr.ja.text || '') : '';
  let text = String(trJa || o.body || s.notes || '').replace(/<[^>]*>/g, '').replace(/\s+/g, ' ').trim();
  if (text.length > 260) text = text.slice(0, 259) + '…';
  let h = '<article id="static-entry" class="container static-entry static-entry--plant" data-id="' + c.id + '">';
  h += '<nav class="breadcrumb" aria-label="パンくずリスト"><a href="' + SITE + '/">トップ</a><span class="breadcrumb__sep">/</span><a href="' + SITE + '/' + genus.toLowerCase() + '/">' + escAttr(genus) + '</a><span class="breadcrumb__sep">/</span><span>' + escAttr(rest) + '</span></nav>';
  h += kindHtml(kind, false);
  h += '<h1 class="detail-title">' + sciHtml(name) + '</h1>';
  if (aliases.length) h += '<p class="detail-aliases">別名・旧綴り: ' + escAttr(aliases.join(' / ')) + '</p>';
  h += underNameHtml(c, false);
  // the photo right under the name, as on the plant page (owner, 12-04)
  if (ctx.photo) h += '<figure class="static-entry__plate"><img data-for="' + escAttr(c.cultivar_name.replace(' [Seedling]', '')) + '" src="' + escAttr(ctx.photo) + '"' + (ctx.photoSet ? ' srcset="' + escAttr(ctx.photoSet) + '" sizes="' + PHOTO_SIZES + '"' : '') + ' alt="' + escAttr(ctx.photoAlt || c.cultivar_name) + '" width="720" decoding="async" fetchpriority="high"></figure><div class="static-entry__under' + (ctx.morePhotos ? ' static-entry__under--many' : '') + '" aria-hidden="true"></div>';
  h += partHtml(c, false) + leadHtml(c, false);
  if (cells) h += '<div class="specimen">' + cells + '</div>';
  h += traitsDataHtml(c) + '<div class="static-entry__actions" aria-hidden="true"></div>';
  if (text) h += '<h2 class="section-title">由来の記録</h2><div class="record__body"><p>' + sciText(text) + '</p></div>';
  h += ctx.morePhotos || '';
  // links a crawler can follow from every entry (BOARD 10-07b T84): people, place, neighbours, the genus list
  const lk = (x, sci) => '<a href="' + escAttr(x.url) + '">' + (sci ? sciHtml(x.name) : escAttr(x.name)) + '</a>';
  const lines = [];
  if (ctx.people && ctx.people.length) lines.push((type === 'species' ? '記載者・採集者: ' : '人物: ') + ctx.people.map(x => lk(x)).join('、'));
  if (ctx.place) lines.push('産地: ' + lk(ctx.place));
  if (ctx.parents && ctx.parents.length) lines.push('交配親: ' + ctx.parents.map(x => lk(x, true)).join(' × '));
  if (ctx.selectedFrom) lines.push('選抜元: ' + lk(ctx.selectedFrom, true));
  if (ctx.children && ctx.children.length) lines.push('この' + (type === 'species' ? '種' : '品種') + 'を親にした記録: ' + ctx.children.map(x => lk(x, true)).join('、'));
  if (ctx.selections && ctx.selections.length) lines.push('選抜された個体: ' + ctx.selections.map(x => lk(x, true)).join('、'));
  if (ctx.namesPage) lines.push('取り違えやすい名前: <a href="' + escAttr(ctx.namesPage.url) + '">' + namesTitle(ctx.namesPage.name) + '</a>');
  if (ctx.prev || ctx.next) lines.push([ctx.prev ? '← ' + lk(ctx.prev, true) : '', ctx.next ? lk(ctx.next, true) + ' →' : ''].filter(Boolean).join(' · '));
  if (ctx.genusList) lines.push(lk(ctx.genusList) + ' →');
  if (lines.length) h += '<nav class="static-entry__links" aria-label="関連">' + lines.map(x => '<p>' + x + '</p>').join('') + '</nav>';
  return h + '</article>';
}

// the first screen of an entry's English page (/en/…): the same layout as staticEntryHtml, in English, with the top
// record's English words (EntryMeta.englishText). Links go to the English page where there is one.
function staticEntryHtmlEn(c, ctx) {
  const os = (c.origins || []).filter(o => o && !o._type).sort((a, b) => (parseInt(b.trust, 10) || 0) - (parseInt(a.trust, 10) || 0));
  const o = os[0] || {}, s = o.structured || {};
  const type = c.type || s.origin_type || 'species';
  const genus = c.genus || 'Anthurium';
  const q = String(c.species_qualifier || '').toLowerCase().replace(/\./g, '');
  const undescribed = type === 'species' && (q === 'sp' || q === 'aff' || q === 'cf' || (s.species_status && s.species_status !== 'described'));
  const individual = (c.tags || []).indexOf('individual') !== -1;
  const kind = individual ? EntryMeta.kind({ type: 'clone', tags: ['individual'] }, true) : undescribed ? 'Undescribed' : type === 'species' ? 'Species' : (EntryMeta.kind(c, true) || '');
  const name = EntryMeta.name(c);
  const yearOf = v => (String(v || '').match(/\b(1[6-9]\d{2}|20\d{2})\b/) || [''])[0];
  const absent = s.absent || {};
  const none = '<span class="absent absent--none">Not recorded</span>';
  const ok = v => v && !En.JA.test(String(v));
  const cell = (k, v) => v ? '<div class="specimen__cell"><span class="specimen__k">' + escAttr(k) + '</span><span class="specimen__v">' + v + '</span></div>' : '';
  let cells = '';
  if (type === 'species' && !undescribed && !individual) {
    cells += meaningHtml(c, true);
    cells += cell('Author', ok(s.author_name) ? escAttr(s.author_name) : none);
    const y = yearOf(s.publication_year || o.discovery_year);
    cells += cell('Published', y ? '<span class="year">' + y + '</span>' : none);
    cells += oldNamesCell(c, true);
    const tl = s.type_locality, kh = s.known_habitats || o.native_region;
    if (tl && kh && tl === kh && ok(tl)) cells += cell('Type locality and range', escAttr(tl));
    else {
      cells += cell('Type locality', ok(tl) ? escAttr(tl) : (absent.type_locality === 'sine_loc' ? '<span class="absent">Not given in the protologue (sine loc.)</span>' : none));
      cells += cell('Distribution', ok(kh) ? (notedRange(kh, s, true) || escAttr(kh)) : none);
    }
    cells += typeSpecimenHtml(c, true);
    cells += traitsHtml(c, true);
  } else if (undescribed) {
    cells += cell('Status', 'Undescribed species');
    const r = s.origin_region || s.known_habitats || '';
    if (ok(r)) cells += cell('Reported from', escAttr(r));
    if (ok(s.closest_species)) cells += cell('Said to be close to', escAttr(s.closest_species));
  } else {
    const who = s.breeder || s.namer || o.discoverer_or_breeder || '';
    const namedOnly = type === 'clone' && !s.breeder && !o.discoverer_or_breeder && s.namer;
    if (ok(who)) cells += cell(namedOnly ? 'Named by' : 'Breeder', escAttr(who));
    const y = type === 'seedling' ? '' : yearOf(s.naming_year || o.discovery_year);
    if (y) cells += cell('Named', y);
    if ((c.parent_a_text || c.parent_b_text) && ok(c.parent_a_text || '') && ok(c.parent_b_text || '')) cells += cell('Cross', sciHtml((c.parent_a_text || 'unknown') + ' × ' + (c.parent_b_text || 'unknown')));
  }
  if (type !== 'seedling') cells += '<div class="specimen__cell specimen__cell--wide specimen__cell--verify"><span class="specimen__k">Checked</span><span class="specimen__v">' + (c.verified_at ? '<span class="verified-mark">✓</span> Verified <span class="num">' + new Date(c.verified_at).toLocaleDateString('sv-SE', { timeZone: 'Asia/Tokyo' }).replace(/-/g, '.') + '</span>' : 'Not yet verified') + '</span></div>';
  const aliases = EntryMeta.shownAliases(name, (c.aliases || []).filter(a => !En.JA.test(a)), type);
  const rest = name.startsWith(genus + ' ') ? name.slice(genus.length + 1) : name;
  let text = String(EntryMeta.englishText(c) || '').replace(/<[^>]*>/g, '').replace(/\s+/g, ' ').trim();
  if (text.length > 260) text = text.slice(0, 259) + '…';
  let h = '<article id="static-entry" class="container static-entry static-entry--plant" data-id="' + c.id + '">';
  h += '<nav class="breadcrumb" aria-label="Breadcrumb"><a href="' + SITE + '/en/">Home</a><span class="breadcrumb__sep">/</span><a href="' + SITE + '/en/' + genus.toLowerCase() + '/">' + escAttr(genus) + '</a><span class="breadcrumb__sep">/</span><span>' + escAttr(rest) + '</span></nav>';
  h += kindHtml(kind, true);
  h += '<h1 class="detail-title">' + sciHtml(name) + '</h1>';
  if (aliases.length) h += '<p class="detail-aliases">Also known as: ' + escAttr(aliases.join(' / ')) + '</p>';
  h += underNameHtml(c, true);
  if (ctx.photo) h += '<figure class="static-entry__plate"><img data-for="' + escAttr(c.cultivar_name.replace(' [Seedling]', '')) + '" src="' + escAttr(ctx.photo) + '"' + (ctx.photoSet ? ' srcset="' + escAttr(ctx.photoSet) + '" sizes="' + PHOTO_SIZES + '"' : '') + ' alt="' + escAttr(ctx.photoAlt || c.cultivar_name) + '" width="720" decoding="async" fetchpriority="high"></figure><div class="static-entry__under' + (ctx.morePhotos ? ' static-entry__under--many' : '') + '" aria-hidden="true"></div>';
  h += partHtml(c, true) + leadHtml(c, true);
  if (cells) h += '<div class="specimen">' + cells + '</div>';
  h += traitsDataHtml(c) + '<div class="static-entry__actions" aria-hidden="true"></div>';
  if (text) h += '<h2 class="section-title">The record of its origin</h2><div class="record__body"><p>' + escAttr(text) + '</p></div>';
  h += ctx.morePhotos || '';
  const lk = (x, sci) => '<a href="' + escAttr(x.url) + '">' + (sci ? sciHtml(x.name) : escAttr(x.name)) + '</a>';
  const lines = [];
  if (ctx.parents && ctx.parents.length) lines.push('Parents: ' + ctx.parents.map(x => lk(x, true)).join(' × '));
  if (ctx.selectedFrom) lines.push('Selected from: ' + lk(ctx.selectedFrom, true));
  if (ctx.children && ctx.children.length) lines.push('Crosses with this ' + (type === 'species' ? 'species' : 'plant') + ' as a parent: ' + ctx.children.map(x => lk(x, true)).join(', '));
  if (ctx.selections && ctx.selections.length) lines.push('Selected plants: ' + ctx.selections.map(x => lk(x, true)).join(', '));
  if (ctx.prev || ctx.next) lines.push([ctx.prev ? '← ' + lk(ctx.prev, true) : '', ctx.next ? lk(ctx.next, true) + ' →' : ''].filter(Boolean).join(' · '));
  lines.push('<a href="' + SITE + '/en/' + genus.toLowerCase() + '/">All ' + escAttr(genus) + '</a> →');
  if (ctx.jaUrl) lines.push('<a href="' + escAttr(ctx.jaUrl) + '" hreflang="ja" lang="ja">日本語</a>');
  h += '<nav class="static-entry__links" aria-label="Related">' + lines.map(x => '<p>' + x + '</p>').join('') + '</nav>';
  return h + '</article>';
}

function escAttr(s) {
  return String(s == null ? '' : s)
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}

// the page left at an entry's old address: the canonical names the new one and the browser goes there at once
// (Google reads a 0-second refresh as a permanent move). No app, no styles: nothing else to load.
function movedPage(to, name) {
  const u = escAttr(to);
  return '<!DOCTYPE html>\n<html lang="ja">\n<head>\n<meta charset="UTF-8">\n<title>' + escAttr(name) + ' · Aroid Origins</title>\n'
    + '<link rel="canonical" href="' + u + '">\n<meta http-equiv="refresh" content="0; url=' + u + '">\n'
    + '<script>location.replace(' + JSON.stringify(to).replace(/</g, '\\u003c') + ' + location.search + location.hash);</script>\n'
    + '</head>\n<body>\n<p><a href="' + u + '">' + escAttr(name) + '</a> のページは新しいアドレスに移りました。</p>\n</body>\n</html>\n';
}

function jsonLd(obj) {
  // </script> injection-safe JSON-LD
  return JSON.stringify(obj).replace(/</g, '\\u003c');
}

// Build a plain-text description from the origins JSON (highest-trust first)
function originDescription(origins) {
  if (!Array.isArray(origins)) return '';
  const sorted = origins
    .filter(o => o && !o._type)
    .sort((a, b) => (parseInt(b.trust, 10) || 0) - (parseInt(a.trust, 10) || 0));
  for (const o of sorted) {
    let text = '';
    if (typeof o.body === 'string' && o.body.trim()) text = o.body;
    else if (o.structured && typeof o.structured.notes === 'string') text = o.structured.notes;
    text = text.replace(/<[^>]*>/g, '').replace(/\s+/g, ' ').trim();
    if (text.length > 20) {
      return text.length > 150 ? text.slice(0, 147) + '...' : text;
    }
  }
  return '';
}

// Apply page-specific meta to the index.html template
function buildStub(template, meta) {
  let html = template;
  // the home page's forest picture sits hidden on every other page: fetched at high priority it took the
  // bandwidth the page's own photo needed (126 KB, 11-26). Lazy, it loads only when the home page is shown.
  html = html.replace('<img src="images/bg/forest-rio-800.webp" alt="" width="800" height="519" decoding="async" fetchpriority="high">',
    '<img src="images/bg/forest-rio-800.webp" alt="" width="800" height="519" decoding="async" loading="lazy">');
  html = html.replace(/<title>[^<]*<\/title>/, () => '<title>' + escAttr(meta.title) + '</title>');
  if (meta.noindex) html = html.replace(/<meta name="robots" content="[^"]*">/, '<meta name="robots" content="noindex, follow">');
  // the stored name of the entry this page is for: the app reads it to open the right entry from its address
  if (meta.entryKey) html = html.replace('</head>', () => '<meta name="ao-entry" content="' + escAttr(meta.entryKey) + '">\n</head>');
  html = html.replace(/(<meta name="description" content=")[^"]*(">)/, (_m, a, b) => a + escAttr(meta.description) + b);
  html = html.replace(/(<meta property="og:title" content=")[^"]*(">)/, (_m, a, b) => a + escAttr(meta.title) + b);
  html = html.replace(/(<meta property="og:description" content=")[^"]*(">)/, (_m, a, b) => a + escAttr(meta.description) + b);
  html = html.replace(/(<meta property="og:type" content=")[^"]*(">)/, (_m, a, b) => a + (meta.ogType || 'website') + b);
  html = html.replace(/(<meta name="twitter:title" content=")[^"]*(">)/, (_m, a, b) => a + escAttr(meta.title) + b);
  html = html.replace(/(<meta name="twitter:description" content=")[^"]*(">)/, (_m, a, b) => a + escAttr(meta.description) + b);
  if (meta.image) {
    html = html.replace(/(<meta property="og:image" content=")[^"]*(">)/, (_m, a, b) => a + escAttr(meta.image) + b);
    html = html.replace(/(<meta name="twitter:image" content=")[^"]*(">)/, (_m, a, b) => a + escAttr(meta.image) + b);
  }
  // og:url (not present in the template) — insert after og:site_name
  html = html.replace(/(<meta property="og:site_name"[^>]*>)/, (_m, m1) => m1 + '\n  <meta property="og:url" content="' + escAttr(meta.url) + '">');
  // canonical + hreflang all point at this page
  html = html.replace(/(<link rel="canonical" id="canonical-link" href=")[^"]*(">)/, (_m, a, b) => a + escAttr(meta.url) + b);
  html = html.replace(/(<link rel="alternate" hreflang="ja" id="hreflang-ja" href=")[^"]*(">)/, (_m, a, b) => a + escAttr(meta.url) + b);
  // Page-specific JSON-LD before </head>
  if (meta.jsonLd && meta.jsonLd.length) {
    const blocks = meta.jsonLd.map(o => '  <script type="application/ld+json">\n  ' + jsonLd(o) + '\n  </script>').join('\n');
    html = html.replace('</head>', () => blocks + '\n</head>');
  }
  return html;
}

// File-system safety: allow only names GitHub Pages can serve as directories
function safeDirName(name) {
  if (!name || name.startsWith('.') || name.includes('/') || name.includes('\\') || name.includes('..')) return null;
  return name;
}

// The genera ride in every page as data (owner's check 12-04: a deep link stayed blank until the app had fetched
// them from the database, because the first route waits for them). Not a script: a JSON block, which the CSP
// leaves alone. `<` is escaped so no value can close the block.
function withGeneraBoot(html, rows) {
  const json = JSON.stringify(rows).replace(/</g, '\\u003c');
  const block = '<script type="application/json" id="genera-boot">' + json + '</script>';
  html = html.replace(/\s*<script type="application\/json" id="genera-boot">[\s\S]*?<\/script>/, '');
  return html.replace('</head>', () => '  ' + block + '\n</head>');   // a function: a $ in the data is not a pattern
}

// The leaf of each day (data/story-plan.json, scripts/build-story-plan.js) rides in the top page as data, just
// before js/story-early.js, so today's photo starts without a trip for the file (12-13 (2)). Top page only: the
// other pages never read it. Same JSON block and escaping as the genera.
function withStoryPlan(html) {
  html = html.replace(/\s*<script type="application\/json" id="story-plan-boot">[\s\S]*?<\/script>/, '');
  let plan = null;
  try { plan = JSON.parse(fs.readFileSync(path.join(WIREFRAME, 'data', 'story-plan.json'), 'utf8')); } catch (e) { plan = null; }
  if (!plan || !plan.days) return html;
  plan = require('./build-story-plan').inlinePlan(plan, Date.now());   // the card's words for the next few days only
  const block = '<script type="application/json" id="story-plan-boot">' + JSON.stringify(plan).replace(/</g, '\\u003c') + '</script>';
  const tag = '<script async src="js/story-early.js';
  const at = html.indexOf(tag);
  if (at < 0) return html;
  return html.slice(0, at) + block + '\n  ' + html.slice(at);
}

// 12-13 (5): the band 「最近更新された品種」 as the deploy drew it (scripts/build-band.js), in the same place, for
// js/story-early.js to put up at once. Top page only. Only </ and <!-- are escaped (the markup is most of it, and
// a \u003c for every tag would make the page a third larger); neither can end or open anything inside the block.
function withBand(html) {
  html = html.replace(/\s*<script type="application\/json" id="band-boot">[\s\S]*?<\/script>/, '');
  let band = null;
  try { band = JSON.parse(fs.readFileSync(path.join(WIREFRAME, 'data', 'band.json'), 'utf8')); } catch (e) { band = null; }
  if (!band || typeof band.jp !== 'string' || typeof band.en !== 'string' || !band.jp || !band.en) return html;
  const block = '<script type="application/json" id="band-boot">' + JSON.stringify({ built_at: band.built_at, jp: band.jp, en: band.en }).replace(/<\//g, '<\\/').replace(/<!--/g, '\\u003c!--') + '</script>';
  const tag = '<script async src="js/story-early.js';
  const at = html.indexOf(tag);
  if (at < 0) return html;
  return html.slice(0, at) + block + '\n  ' + html.slice(at);
}

async function main() {
  let template = fs.readFileSync(path.join(WIREFRAME, 'index.html'), 'utf8');
  // the English pair is named per page (12-19); a template left by an earlier run carries none
  template = template.replace(/\s*<link rel="alternate" hreflang="(?:en|x-default)"[^>]*>/g, '');
  let generaBoot = await fetchJSON('/rest/v1/genera?select=*&is_visible=eq.true&order=display_order');
  if (!Array.isArray(generaBoot)) generaBoot = await fetchJSON('/rest/v1/genera?select=*&order=display_order');
  if (Array.isArray(generaBoot) && generaBoot.length) template = withGeneraBoot(template, generaBoot);
  // 12-19: the English pages (/en/…) are made from the same pages; the folder is made fresh every deploy
  const EN_META = En.appMeta(), EN_WORDS = En.loadWords();
  fs.rmSync(path.join(WIREFRAME, 'en'), { recursive: true, force: true });
  const enUrls = [];   // [Japanese address, English address] for the sitemap
  // writes the English copy of a Japanese page and returns the Japanese page with the pair named in it
  const withEnglish = (jpHtml, rel, meta) => {
    const ja = SITE + '/' + rel;
    const html = En.toEnglish(jpHtml, Object.assign({ url: ja }, meta), EN_WORDS);
    En.writePage(rel, html);
    if (!meta.noindex) enUrls.push([ja, En.enUrl(ja)]);
    return En.withAlternates(jpHtml, ja, En.enUrl(ja));
  };
  const topHtml = withBand(withStoryPlan(template));
  fs.writeFileSync(path.join(WIREFRAME, 'index.html'), withEnglish(topHtml, '', { title: EN_META.titles.top, description: EN_META.descriptions.top }));

  let genera = await fetchJSON('/rest/v1/genera?select=slug,name&is_visible=eq.true&order=display_order');
  if (!Array.isArray(genera)) {
    // is_visible column may not exist yet — retry unfiltered
    genera = await fetchJSON('/rest/v1/genera?select=slug,name&order=display_order');
  }
  const visibleGenusNames = new Set(genera.map(g => g.name));
  const allCultivars = await getAll('/rest/v1/cultivars?select=id,cultivar_name,genus,type,origins,aliases,updated_at,verified_at,parent_a_id,parent_b_id,parent_a_text,parent_b_text,formula_status,species_qualifier,selected_from_id,tags,locality,ai_status&is_private=eq.false&order=genus,cultivar_name,id');
  const cultivars = allCultivars.filter(c => visibleGenusNames.has(c.genus || 'Anthurium'));
  // the plant page's order: by part, then a photo added later first (photo-parts.js); the lists and the page's own photo use its first
  const images = PhotoParts.sort(await getAll('/rest/v1/cultivar_images?select=cultivar_name,storage_path,caption,credit,created_at,part&order=display_order,created_at.desc,id.desc'));
  const photosOf = SearchPhotos.byName(images);
  {
    // a failed read never stops a deploy: the app still fills these in when the page opens
    const rows = await fetchJSON('/rest/v1/species_traits?select=cultivar_id,field,vals,quote,source,url,source_kind,label_counts').catch(() => []);
    TRAITS = {};
    for (const r of Array.isArray(rows) ? rows : []) (TRAITS[r.cultivar_id] = TRAITS[r.cultivar_id] || []).push(r);
  }
  const sitemapPhotos = {};   // address → its photos' addresses and its newest change, for the sitemap
  // the day the type specimens, the meanings of names and 生え方 came onto the pages (12-24/25): a change the row does not carry
  const FACTS_DAY = '2026-12-25';
  const firstByDate = {};
  for (const img of images) {
    if (!firstByDate[img.cultivar_name] && !/^pv:/.test(img.storage_path || '')) firstByDate[img.cultivar_name] = img.storage_path;
  }

  const imageMap = {};
  for (const img of images) {
    if (!imageMap[img.cultivar_name] && !/^pv:/.test(img.storage_path || '')) imageMap[img.cultivar_name] = img.storage_path;
  }

  const publicCultivars = cultivars.filter(c =>
    c.type !== 'seedling' && !String(c.cultivar_name).includes('[Seedling]'));
  ADDR = Addresses.assign(cultivars, m => console.warn(m));
  // 12-19 opening-day switch (RecordGate.listed, wireframe/js/record-gate.js): a new name waiting for its kind
  // (needs_kind) keeps its own page (noindex) but stays out of every list, link list, index and English page.
  // With the switch off every name is listed and nothing below changes.
  const listed = c => RecordGate.listed(c);

  // Generated directories only: clear them so renamed or removed entries leave no stale stub behind
  for (const g of genera) { if (safeDirName(g.slug)) fs.rmSync(path.join(WIREFRAME, g.slug), { recursive: true, force: true }); }
  for (const d of ['people', 'locality', 'tools']) fs.rmSync(path.join(WIREFRAME, d), { recursive: true, force: true });

  const countByGenus = {};
  for (const c of publicCultivars) {
    if (RecordGate.state(c) !== 'ok' || !listed(c)) continue; // recorded entries only (individuals count since 11-25)
    const g = c.genus || 'Anthurium';
    countByGenus[g] = (countByGenus[g] || 0) + 1;
  }

  let written = 0, skipped = 0;

  // 12-19: the entries that get an English page: recorded, public, not a numbered plant, with English words in the
  // top record (an entry without them would be a Japanese page under an English address)
  const EN_STATIC = ['about', 'guide', 'glossary', 'species-names'];
  const enEntry = new Set(publicCultivars.filter(c => RecordGate.state(c) === 'ok' && listed(c) && !(c.tags || []).includes('individual') && EntryMeta.englishText(c)).map(c => c.cultivar_name));
  const enHref = (name, genus) => enEntry.has(name) ? En.enUrl(entryHref(name, genus)) : entryHref(name, genus);


  // ---- Static SPA routes (previously HTTP 404 despite being in the sitemap) ----
  const staticRoutes = [
    { dir: 'about', title: 'この図鑑について | Aroid Origins', description: '誰が、いつ、どこで名付けたか — アロイドの由来を出典つきで記録する図鑑「Aroid Origins」の記録の方針・料金・運営情報。' },
    // 読みもの (board 12): noindex until the owner's OK
    { dir: 'reading', noindex: true, title: '読みもの — アンスリウムの分類・交配・現地の記事 | Aroid Origins', description: '分類・交配・現地・栽培について、経験のある人が書いた記事の索引。紹介文は編集部、本文は各サイトで。' },
    // ナーセリー (owner, 11-25): 「近日公開」, noindex until it opens
    { dir: 'nurseries', noindex: true, title: 'ナーセリー — アンスリウムの販売サイト一覧 | Aroid Origins', description: 'アンスリウムを扱うナーセリー（株を育てて販売している園芸店）の販売サイトの一覧。' },
    // 調べる (board 13, direction B): noindex until the owner's OK
    { dir: 'explore', title: '調べる — 原種・交配・人物・産地から | Aroid Origins', description: '原種の一覧、交配と系統、人物索引、産地索引、記載史年表、名前の違い、用語集。アンスリウムの由来へのすべての入口。' },
    { dir: 'species-names', title: 'アンスリウムの学名をしらべる — 今も使われている名前か、古い名前か | Aroid Origins', description: 'アンスリウムの学名を入れると、今も使われている名前か、古い名前（異名）なら今は何と呼ぶのかがわかります。Kew の WCVP と IPNI の一覧から引きます。' },
    { dir: 'timeline', noindex: true, title: '記載の歴史 | Aroid Origins', description: 'アンスリウムの原種が学名として発表された年を、年代ごとに並べた年表。' },
    { dir: 'ig', noindex: true, title: 'Instagram の図版 | Aroid Origins', description: 'Instagram の投稿の「図版」の番号から、その植物の由来のページへ。' },
    { dir: 'guide', title: '使い方ガイド | Aroid Origins', description: '品種の検索・由来の閲覧・投稿・画像アップロードなど、Aroid Originsの使い方を解説します。' },
    { dir: 'terms', title: '利用規約 | Aroid Origins', description: 'Aroid Originsの利用規約。投稿コンテンツの取り扱い、料金（すべて無料）、道具の目録とアフィリエイト、取扱店の掲載、禁止行為について定めています。' },
    { dir: 'privacy', title: 'プライバシーポリシー | Aroid Origins', description: 'Aroid Originsの個人情報・Cookie・アクセス解析（GA4）・外部サービスへの送信（Supabase、AI 調査、アフィリエイト、楽天ウェブサービスなど）の取り扱いについて説明します。' },
    { dir: 'contact', title: 'お問い合わせ | Aroid Origins', description: 'Aroid Originsへのお問い合わせ・不具合報告・コンテンツ削除要請の窓口です。' },
    { dir: 'tokushoho', title: '特定商取引法に基づく表記 | Aroid Origins', description: 'Aroid Origins（運営者: 久恒 佑太）の特定商取引法に基づく表記。一般の利用者向けの有料サービスはなく、事業者向けの取扱店の掲載について記載しています。' },
    { dir: 'pricing', title: '料金とサービス内容 | Aroid Origins', description: 'Aroid Origins の料金とサービス内容。閲覧も投稿も、自分の株と実生の記録もすべて無料で、有料の会員はありません。運営費の出どころと、事業者向けの取扱店の掲載について。' },
    { dir: 'glossary', title: '由来の用語集 — sp. / aff. / cf.、記載者、タイプ産地、交配式、クローン | Aroid Origins', description: 'アロイド品種の由来を読むための用語集。学名と記載、sp./aff./cf.、タイプ産地、交配式、F1、オリジナル個体、クローン、TC、流通名、信頼度 Tier の意味と、葉脈・葉柄・仏炎苞などアンスリウムの部位の名前を解説します。' },
  ];
  // /ig/ in plain HTML (T157): the same plates as the app draws — recorded entries, photos first, newest first,
  // 「図版 n」 = the entry id
  const igStatic = html => {
    const plates = publicCultivars.filter(c => !(c.tags || []).includes('individual') && RecordGate.state(c) === 'ok' && listed(c) && c.id)
      .map(c => ({ c, p: firstByDate[c.cultivar_name] || '' }))
      .sort((a, b) => (!!b.p - !!a.p) || (b.c.id - a.c.id));
    const li = plates.map(({ c, p }) => {
      const g = c.genus || 'Anthurium';
      const href = entryHref(c.cultivar_name, g);
      const src = p ? (Photos.localUrl(photoManifest, p, 360) || SUPABASE_URL + '/storage/v1/render/image/public/gallery-images/' + p.split('/').map(encodeURIComponent).join('/') + '?width=360&height=720&resize=contain&quality=72') : '';
      return '<li id="p' + c.id + '"><a href="' + escAttr(href) + '"><span class="ig-grid__img">' + (src ? '<img src="' + escAttr(src) + '" alt="' + escAttr(EntryMeta.name(c)) + '" loading="lazy" decoding="async">' : '<span class="ig-grid__name">' + sciHtml(EntryMeta.name(c)) + '</span>') + '</span><span class="ig-grid__no num">図版 ' + c.id + '</span></a></li>';
    }).join('');
    const art = '<article id="static-entry" class="container container--narrow static-entry"><nav class="breadcrumb" aria-label="パンくずリスト"><a href="' + SITE + '/">トップ</a><span class="breadcrumb__sep">/</span><span>Instagram の図版</span></nav>'
      + '<h1 class="section-title">Instagram の図版</h1><p class="people__intro">投稿の「図版」の番号から、その植物の由来のページへ。番号は変わりません。</p><ol class="ig-grid">' + li + '</ol></article>';
    return html.replace('<img src="images/anthurium.png"', '<img loading="lazy" src="images/anthurium.png"').replace(/(<main[^>]*>)/, (_m, m1) => m1 + '\n' + art).replace(/<body([^>]*)>/, (m, at) => /class="/.test(at) ? m.replace('class="', 'class="stub-entry-page ') : '<body' + at + ' class="stub-entry-page">');
  };
  for (const r of staticRoutes) {
    const url = SITE + '/' + r.dir + '/';
    const html = buildStub(template, {
      title: r.title,
      description: r.description,
      url: url,
      ogType: 'website',
      noindex: !!r.noindex,
    });
    const dir = path.join(WIREFRAME, r.dir);
    fs.mkdirSync(dir, { recursive: true });
    let out = r.dir === 'ig' ? igStatic(html) : html;
    // English copies: only the pages whose English is complete (about, guide, the glossary, 学名をしらべる)
    if (EN_STATIC.includes(r.dir)) {
      out = withEnglish(out, r.dir + '/', { title: EN_META.titles[r.dir], description: EN_META.descriptions[r.dir],
        jsonLd: r.dir === 'glossary' ? [{ '@context': 'https://schema.org', '@type': 'DefinedTermSet', 'name': 'Glossary of origins', 'url': SITE + '/en/glossary/', 'inLanguage': 'en' }] : undefined });
    }
    fs.writeFileSync(path.join(dir, 'index.html'), out, 'utf8');
    written++;
  }
  // /wanted/ (写真を募集中) was given up on 12-20 (Yuta): its old address forwards to 調べる
  fs.mkdirSync(path.join(WIREFRAME, 'wanted'), { recursive: true });
  fs.writeFileSync(path.join(WIREFRAME, 'wanted', 'index.html'), movedPage(SITE + '/explore/', '調べる'), 'utf8');

  // recorded entries per genus in the genus-list order (kind, then the name without quotes and sp./aff./cf.)
  const KIND_RANK = { species: 0, hybrid: 1, clone: 2 };
  const listKey = n => String(n).replace(/^\S+\s+/, '').replace(/['"‘’“”]/g, '').replace(/^(sp|aff|cf)\.\s*/i, '').toLowerCase();
  const entryOrder = {};
  for (const c of publicCultivars) {
    if (RecordGate.state(c) !== 'ok' || !listed(c)) continue;
    (entryOrder[c.genus || 'Anthurium'] = entryOrder[c.genus || 'Anthurium'] || []).push(c);
  }
  for (const k of Object.keys(entryOrder)) entryOrder[k].sort((a, b) => ((KIND_RANK[a.type] || 0) - (KIND_RANK[b.type] || 0)) || listKey(a.cultivar_name).localeCompare(listKey(b.cultivar_name)));

  // ---- Genus pages ----
  for (const g of genera) {
    const slug = safeDirName(g.slug);
    if (!slug) { skipped++; continue; }
    const count = countByGenus[g.name] || 0;
    // Trailing slash: GitHub Pages 301s /slug -> /slug/, so canonical points at the final URL
    const url = SITE + '/' + slug + '/';
    // Crawlable link list to the recorded entries only (the SPA removes #static-seo-links on boot).
    // 12-14: entries without a record are noindex, so the list no longer sends crawlers to them.
    const genusLinks = (entryOrder[g.name] || [])
      .map(c => '<li><a href="' + escAttr(entryHref(c.cultivar_name, g.name)) + '">' + escAttr(c.cultivar_name) + '</a></li>').join('');
    const html = buildStub(template, {
      title: (g.name === 'Anthurium' ? 'アンスリウム' : g.name) + 'の原種・品種一覧（' + count + '品種）— 記載者・発表年・原産国 | Aroid Origins',
      description: g.name + 'の収録 ' + count + ' 件。誰が、いつ、どこで名付けたか — 原種・Hybrid・Clone の由来を出典つきで記録する図鑑。',
      url: url,
      ogType: 'website',
      jsonLd: [{
        '@context': 'https://schema.org',
        '@type': 'BreadcrumbList',
        'itemListElement': [
          { '@type': 'ListItem', 'position': 1, 'name': 'Aroid Origins', 'item': SITE + '/' },
          { '@type': 'ListItem', 'position': 2, 'name': g.name, 'item': url }
        ]
      }]
    });
    // Inject the crawlable cultivar link list right after <main> opens
    let htmlWithLinks = genusLinks
      ? html.replace(/(<main[^>]*>)/, (_m, m1) => m1 + '\n<nav id="static-seo-links" aria-label="' + escAttr(g.name) + ' cultivars"><ul>' + genusLinks + '</ul></nav>')
      : html;
    // the English list links to the entries that have an English page
    const enLinks = (entryOrder[g.name] || []).filter(c => enEntry.has(c.cultivar_name))
      .map(c => '<li><a href="' + escAttr(enHref(c.cultivar_name, g.name)) + '">' + escAttr(c.cultivar_name) + '</a></li>').join('');
    const enGenusUrl = SITE + '/en/' + slug + '/';
    htmlWithLinks = withEnglish(htmlWithLinks, slug + '/', {
      title: EN_META.genusTitle(g.name), description: EN_META.genusDesc(g.name),
      jsonLd: [{ '@context': 'https://schema.org', '@type': 'BreadcrumbList', 'itemListElement': [
        { '@type': 'ListItem', 'position': 1, 'name': 'Aroid Origins', 'item': SITE + '/en/' },
        { '@type': 'ListItem', 'position': 2, 'name': g.name, 'item': enGenusUrl }] }],
      seoLinks: enLinks ? '<nav id="static-seo-links" aria-label="' + escAttr(g.name) + ' cultivars"><ul>' + enLinks + '</ul></nav>' : ''
    });
    const dir = path.join(WIREFRAME, slug);
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(path.join(dir, 'index.html'), htmlWithLinks, 'utf8');
    written++;
  }

  // parents ⇄ children and selections, by id or by the exact registered name only (never a partial match)
  const NAMES_PAGES = JSON.parse(fs.readFileSync(path.join(WIREFRAME, 'data', 'names.json'), 'utf8')).pages || [];
  const linkable = new Map();   // id → row, only entries with a page worth following (recorded)
  for (const c of publicCultivars) if (RecordGate.state(c) === 'ok' && listed(c)) linkable.set(c.id, c);
  const byExactName = new Map(); for (const c of linkable.values()) byExactName.set(c.cultivar_name, c);
  const parentOf = (id, text) => (id && linkable.get(id)) || (text && byExactName.get(String(text).trim())) || null;
  const relUrl = x => entryHref(x.cultivar_name, x.genus || 'Anthurium');
  const childrenOf = new Map(), selectionsOf = new Map();
  for (const k of linkable.values()) {
    for (const p of [parentOf(k.parent_a_id, k.parent_a_text), parentOf(k.parent_b_id, k.parent_b_text)]) {
      if (p && p.id !== k.id) { const arr = childrenOf.get(p.id) || []; if (!arr.includes(k)) arr.push(k); childrenOf.set(p.id, arr); }
    }
    const sf = k.selected_from_id && linkable.get(k.selected_from_id);
    if (sf) { const arr = selectionsOf.get(sf.id) || []; arr.push(k); selectionsOf.set(sf.id, arr); }
  }

  // ---- Cultivar pages ----
  // entry stubs: named entries and the public seedlings (a shared seedling page shows a card, BOARD 10-07b T85)
  const seedlingRows = cultivars.filter(c => c.type === 'seedling' || String(c.cultivar_name).includes('[Seedling]'));
  const usedDirs = new Set();
  const movedFrom = [];   // [old dir, new url, name]: written after every new page, so a new page always wins a clash
  for (const c of publicCultivars.concat(seedlingRows)) {
    const genus = c.genus || 'Anthurium';
    const slug = genus.toLowerCase();
    const shown = String(c.cultivar_name).replace(' [Seedling]', '');
    const rest = shown.startsWith(genus + ' ') ? shown.slice(genus.length + 1) : shown;
    // the page lives at the new address; the old one (the name itself) gets a page that sends readers and
    // crawlers on to it (GitHub Pages cannot answer 301, so: canonical + an immediate refresh)
    const full = fullNameOf(c.cultivar_name, genus);
    if (!ADDR.has(full)) { skipped++; continue; }
    const seg = ADDR.get(full);
    const restDir = safeDirName(decodeURIComponent(seg));
    if (!restDir || !safeDirName(slug) || usedDirs.has(slug + '/' + restDir)) { skipped++; continue; }
    usedDirs.add(slug + '/' + restDir);
    const oldDir = rest !== restDir ? safeDirName(rest) : null;

    const url = SITE + '/' + slug + '/' + seg + '/';
    const desc = RecordGate.state(c) !== 'ok'
      ? c.cultivar_name + ' — 記録なし · 出典募集中 | Aroid Origins'
      : EntryMeta.description(c);
    // the photos for search engines (scripts/lib/search-photos.js): on a page that shows its record
    const shownPhotos = RecordGate.state(c) === 'ok' ? (photosOf[c.cultivar_name] || []) : [];
    const photoUrl = (p, w) => { const l = Photos.localUrl(photoManifest, p, w); return l ? SITE + l : SUPABASE_URL + '/storage/v1/object/public/gallery-images/' + p.split('/').map(encodeURIComponent).join('/'); };
    const photoLd = en => { const os = SearchPhotos.imageObjects(c, shownPhotos, photoUrl, en); return os.length ? { primaryImageOfPage: os[0], image: os } : {}; };
    const changed = EntryDates.modified(c, shownPhotos.map(p => p.created_at).concat(MEANINGS[c.id] || TYPESP[c.id] || TRAITS[c.id] ? [FACTS_DAY] : []));
    const plantImage = shownPhotos.length ? shownPhotos.map(p => photoUrl(p.storage_path, 1200)) : undefined;
    // Share card rendered by scripts/make-og-cards.js (every public cultivar has one); raw photos are never the og:image
    const img = SITE + '/images/og/' + ogSlug(genus, c.cultivar_name) + '.png';

    const html = buildStub(template, {
      noindex: RecordGate.state(c) !== 'ok' || !listed(c),
      entryKey: fullNameOf(c.cultivar_name, genus),
      title: EntryMeta.title(c),
      description: desc,
      url: url,
      ogType: 'article',
      image: img,
      jsonLd: [{
        '@context': 'https://schema.org',
        '@type': 'BreadcrumbList',
        'itemListElement': [
          { '@type': 'ListItem', 'position': 1, 'name': 'Aroid Origins', 'item': SITE + '/' },
          { '@type': 'ListItem', 'position': 2, 'name': genus, 'item': SITE + '/' + slug + '/' },
          { '@type': 'ListItem', 'position': 3, 'name': EntryMeta.name(c), 'item': url }
        ]
      }, {
        '@context': 'https://schema.org',
        '@type': 'ItemPage',
        'name': EntryMeta.title(c).replace(/ · Aroid Origins$/, ''),
        'url': url,
        'inLanguage': 'ja',
        'dateModified': changed.iso || undefined,
        ...photoLd(false),
        'about': {
          '@type': 'Thing',
          'name': c.cultivar_name,
          'alternateName': (c.aliases && c.aliases.length) ? c.aliases : undefined,
          'description': desc,
          'image': plantImage
        }
      }]
    });

    // first screen in plain HTML
    const photoPath = imageMap[c.cultivar_name];
    // the deploy-time copies (scripts/build-photos.js) when there are: the app asks for the same addresses
    // (window.galleryImg), so the photo is fetched once. 720 maps to the 800 copy
    const localAt = w => Photos.localUrl(photoManifest, photoPath, w);
    const photoAt = w => localAt(w) || SUPABASE_URL + '/storage/v1/render/image/public/gallery-images/' + photoPath.split('/').map(encodeURIComponent).join('/') + '?width=' + w + '&height=' + (w * 2) + '&resize=contain&quality=72';
    const photo = photoPath ? photoAt(720) : '';
    // phones took the 720 copy here and then the plant page's own 1200 copy (window.galleryImg(path, 1200), the same
    // address byte for byte): a phone now picks the 1200 copy at once and the page reuses it (11-26)
    const photoSet = photoPath ? photo + (localAt(720) ? ' 800w, ' : ' 720w, ') + photoAt(1200) + ' 1200w' : '';
    // people, place (same country rule as the site), neighbours in the genus-list order, the list
    const photoSrc = (p, w) => photoUrl(p, w).replace(SITE + '/', '/');
    if (listed(c) && RecordGate.state(c) === 'ok') sitemapPhotos[url] = { images: plantImage || [], day: changed.day };
    const ctx = { photo, photoSet, photoAlt: EntryMeta.photoAlt(c, 0, (shownPhotos[0] || {}).caption, false), morePhotos: SearchPhotos.moreHtml(c, shownPhotos, photoSrc, false), people: [], place: null, prev: null, next: null, genusList: { name: (c.genus || 'Anthurium') + ' の一覧', url: SITE + '/' + (c.genus || 'Anthurium').toLowerCase() + '/' } };
    ctx.people = people.peopleOfRow(c).slice(0, 3).map(pp => ({ name: (AUTHORITY[pp.key] && AUTHORITY[pp.key].name) || pp.key, url: SITE + '/people/' + encodeURIComponent(people.personSlug(pp.key)) + '/' }));
    {
      const st = (((c.origins || []).filter(o => o && !o._type)[0]) || {}).structured || {};
      const cc = c.type === 'species' ? (geo.countryOf(st.type_locality) || geo.countriesOf(st.known_habitats)[0] || '') : '';
      if (cc) ctx.place = { name: geo.countryJa(cc) + 'の原種', url: SITE + '/locality/' + encodeURIComponent(geo.countrySlug(cc)) + '/' };
    }
    {
      const ref = x => ({ name: EntryMeta.name(x), url: relUrl(x), key: x.cultivar_name });
      ctx.parents = [parentOf(c.parent_a_id, c.parent_a_text), parentOf(c.parent_b_id, c.parent_b_text)].filter(p => p && p.id !== c.id).map(ref);
      ctx.children = (childrenOf.get(c.id) || []).slice(0, 8).map(ref);
      const sf = c.selected_from_id && linkable.get(c.selected_from_id);
      ctx.selectedFrom = sf ? ref(sf) : null;
      ctx.selections = (selectionsOf.get(c.id) || []).slice(0, 8).map(ref);
      const np = NAMES_PAGES.find(pg => (pg.items || []).some(it => it.entry === c.cultivar_name));
      ctx.namesPage = np ? { name: np.title, url: SITE + '/names/' + np.slug + '/' } : null;
    }
    const order = entryOrder[c.genus || 'Anthurium'] || [];
    const at = order.indexOf(c);
    const entryUrl = x => entryHref(x.cultivar_name, x.genus || 'Anthurium');
    if (at > 0) ctx.prev = { name: EntryMeta.name(order[at - 1]), url: entryUrl(order[at - 1]), key: order[at - 1].cultivar_name };
    if (at >= 0 && at < order.length - 1) ctx.next = { name: EntryMeta.name(order[at + 1]), url: entryUrl(order[at + 1]), key: order[at + 1].cultivar_name };
    // the entry's photo is asked for first; the front page's plate (hidden here) is not fetched at all (T156)
    const htmlFast = photo
      ? html.replace('<meta charset="UTF-8">', () => '<meta charset="UTF-8">\n  <link rel="preload" as="image" href="' + escAttr(photo) + '" imagesrcset="' + escAttr(photoSet) + '" imagesizes="' + PHOTO_SIZES + '" fetchpriority="high">').replace('<img src="images/anthurium.png"', '<img loading="lazy" src="images/anthurium.png"')
      : html.replace('<img src="images/anthurium.png"', '<img loading="lazy" src="images/anthurium.png"');
    let htmlWithEntry = RecordGate.state(c) === 'ok' ? htmlFast.replace(/(<main[^>]*>)/, (_m, m1) => m1 + '\n' + staticEntryHtml(c, ctx)).replace(/<body([^>]*)>/, (m, at) => /class="/.test(at) ? m.replace('class="', 'class="stub-entry-page ') : '<body' + at + ' class="stub-entry-page">') : htmlFast;
    // 12-19: the English page of the entry, when its record has English words
    if (enEntry.has(c.cultivar_name) && restDir) {
      const enEntryUrl = En.enUrl(url);
      // a related entry's English page where it has one, else its Japanese page
      const toEn = x => x && { name: x.name, url: x.key && enEntry.has(x.key) ? En.enUrl(x.url) : x.url };
      const ctxEn = Object.assign({}, ctx, {
        jaUrl: url, photoAlt: EntryMeta.photoAlt(c, 0, (shownPhotos[0] || {}).caption, true), morePhotos: SearchPhotos.moreHtml(c, shownPhotos, photoSrc, true),
        parents: (ctx.parents || []).map(toEn), children: (ctx.children || []).map(toEn), selections: (ctx.selections || []).map(toEn),
        selectedFrom: toEn(ctx.selectedFrom), prev: toEn(ctx.prev), next: toEn(ctx.next)
      });
      const descEn = EntryMeta.descriptionEn(c);
      htmlWithEntry = withEnglish(htmlWithEntry, slug + '/' + seg + '/', {
        title: EntryMeta.titleEn(c), description: descEn,
        jsonLd: [{ '@context': 'https://schema.org', '@type': 'BreadcrumbList', 'itemListElement': [
          { '@type': 'ListItem', 'position': 1, 'name': 'Aroid Origins', 'item': SITE + '/en/' },
          { '@type': 'ListItem', 'position': 2, 'name': genus, 'item': SITE + '/en/' + slug + '/' },
          { '@type': 'ListItem', 'position': 3, 'name': EntryMeta.name(c), 'item': enEntryUrl }] },
        { '@context': 'https://schema.org', '@type': 'ItemPage', 'name': EntryMeta.titleEn(c).replace(/ · Aroid Origins$/, ''), 'url': enEntryUrl, 'inLanguage': 'en',
          'dateModified': changed.iso || undefined, ...photoLd(true),
          'about': { '@type': 'Thing', 'name': c.cultivar_name, 'description': descEn, 'image': plantImage } }],
        staticHtml: staticEntryHtmlEn(c, ctxEn)
      });
    }

    const dir = path.join(WIREFRAME, slug, restDir);
    try {
      fs.mkdirSync(dir, { recursive: true });
      fs.writeFileSync(path.join(dir, 'index.html'), htmlWithEntry, 'utf8');
      written++;
    } catch (e) {
      // Windows refuses names with quotes; CI (Linux) writes them fine
      console.warn('skip ' + c.cultivar_name + ': ' + e.code);
      skipped++;
    }
    if (oldDir) movedFrom.push([slug + '/' + oldDir, url, EntryMeta.name(c)]);
    // a former name kept as an alias ('Anthurium antolakii' → sp. "antolakii", 12-20): its old address forwards too
    for (const a of (c.aliases || [])) {
      const ar = String(a || '').trim();
      if (!ar.startsWith(genus + ' ') || !/^[a-z]/.test(ar.slice(genus.length + 1))) continue;
      const aDir = safeDirName(decodeURIComponent(EntryMeta.segment(ar.slice(genus.length + 1))));
      if (aDir && aDir !== restDir && aDir !== oldDir) movedFrom.push([slug + '/' + aDir, url, EntryMeta.name(c)]);
    }
  }
  let moved = 0;
  for (const [rel, to, name] of movedFrom) {
    if (usedDirs.has(rel)) continue;   // another entry's new page is there
    try {
      fs.mkdirSync(path.join(WIREFRAME, rel), { recursive: true });
      fs.writeFileSync(path.join(WIREFRAME, rel, 'index.html'), movedPage(to, name), 'utf8');
      moved++;
    } catch (e) { console.warn('skip old address of ' + name + ': ' + e.code); }
  }
  console.log('old entry addresses forwarded: ' + moved);

  // ---- People pages (/people/ and /people/<slug>/) ----
  const ROLE_JP = { author: '記載者', collector: '採集者', breeder: '作出者', namer: '命名者', introducer: '導入者' };
  const personList = people.peopleIndex(cultivars.filter(listed));
  const peopleUrl = SITE + '/people/';
  const peopleLinks = personList.map(p => '<li><a href="' + peopleUrl + encodeURIComponent(p.slug) + '/">' + escAttr(p.key) + '</a></li>').join('');
  let html = buildStub(template, {
    title: '人物索引 — 記載者・採集者・作出者 | Aroid Origins',
    description: 'アロイド品種の原種を記載・採集した植物学者と、交配種・クローンを作出・命名した人物の索引。人物ごとに関連する品種をたどれます。',
    url: peopleUrl,
    ogType: 'website',
    jsonLd: [{ '@context': 'https://schema.org', '@type': 'BreadcrumbList', 'itemListElement': [
      { '@type': 'ListItem', 'position': 1, 'name': 'Aroid Origins', 'item': SITE + '/' },
      { '@type': 'ListItem', 'position': 2, 'name': '人物索引', 'item': peopleUrl } ] }]
  });
  html = html.replace(/(<main[^>]*>)/, (_m, m1) => m1 + '\n<nav id="static-seo-links" aria-label="people"><ul>' + peopleLinks + '</ul></nav>');
  fs.mkdirSync(path.join(WIREFRAME, 'people'), { recursive: true });
  fs.writeFileSync(path.join(WIREFRAME, 'people', 'index.html'), html, 'utf8');
  written++;
  for (const p of personList) {
    const dir = safeDirName(p.slug);
    if (!dir) { skipped++; continue; }
    const url = peopleUrl + encodeURIComponent(p.slug) + '/';
    const roles = Object.keys(ROLE_JP).filter(r => p.roles[r]).map(r => ROLE_JP[r] + ' ' + p.roles[r] + '種').join('・');
    const names = p.rows.map(r => r.cultivar_name);
    // 12-14: recorded entries only, as on the genus pages (the others are noindex)
    const links = p.rows.filter(r => RecordGate.state(r) === 'ok').map(r => {
      return '<li><a href="' + escAttr(entryHref(r.cultivar_name, r.genus || 'Anthurium')) + '">' + escAttr(r.cultivar_name) + '</a></li>';
    }).join('');
    const full = (AUTHORITY[p.key] && AUTHORITY[p.key].name) || p.key;
    let ph = buildStub(template, {
      title: full + ' — 関連する品種 ' + p.rows.length + '件 | Aroid Origins',
      description: (full !== p.key ? full + '（' + p.key + '）' : p.key) + '・' + roles + '。関連するアロイド品種: ' + names.slice(0, 6).join('、') + (names.length > 6 ? ' ほか' : '') + '。記載者・採集者・作出者から品種の由来をたどる索引。',
      url: url,
      ogType: 'profile',
      jsonLd: [{ '@context': 'https://schema.org', '@type': 'BreadcrumbList', 'itemListElement': [
        { '@type': 'ListItem', 'position': 1, 'name': 'Aroid Origins', 'item': SITE + '/' },
        { '@type': 'ListItem', 'position': 2, 'name': '人物索引', 'item': peopleUrl },
        { '@type': 'ListItem', 'position': 3, 'name': p.key, 'item': url } ] },
        { '@context': 'https://schema.org', '@type': 'Person', 'name': (AUTHORITY[p.key] && AUTHORITY[p.key].name) || p.key, 'alternateName': (AUTHORITY[p.key] && AUTHORITY[p.key].name && AUTHORITY[p.key].name !== p.key) ? p.key : undefined, 'url': url, 'description': roles }]
    });
    ph = ph.replace(/(<main[^>]*>)/, (_m, m1) => m1 + '\n<nav id="static-seo-links" aria-label="' + escAttr(p.key) + '"><ul>' + links + '</ul></nav>');
    fs.mkdirSync(path.join(WIREFRAME, 'people', dir), { recursive: true });
    fs.writeFileSync(path.join(WIREFRAME, 'people', dir, 'index.html'), ph, 'utf8');
    written++;
  }

  // ---- Name-confusion pages (/names/ and /names/<slug>/) from wireframe/data/names.json (T99) ----
  {
    const NAMES = JSON.parse(fs.readFileSync(path.join(WIREFRAME, 'data', 'names.json'), 'utf8')).pages || [];
    fs.rmSync(path.join(WIREFRAME, 'names'), { recursive: true, force: true });
    const entryUrl = n => entryHref(n);
    let ih = buildStub(template, { title: '名前の違い — 似た名前の別の植物 | Aroid Origins', description: NAMES.map(x => x.title).join('、'), url: SITE + '/names/', ogType: 'website' });
    ih = ih.replace(/(<main[^>]*>)/, (_m, m1) => m1 + '\n<nav id="static-seo-links" aria-label="名前の違い"><ul>' + NAMES.map(x => '<li><a href="' + SITE + '/names/' + x.slug + '/">' + namesTitle(x.title) + '</a></li>').join('') + '</ul></nav>');
    fs.mkdirSync(path.join(WIREFRAME, 'names'), { recursive: true });
    fs.writeFileSync(path.join(WIREFRAME, 'names', 'index.html'), ih, 'utf8');
    written++;
    for (const pg of NAMES) {
      const url = SITE + '/names/' + pg.slug + '/';
      let ph = buildStub(template, { title: pg.title + ' | Aroid Origins', description: (pg.lead + ' ' + pg.summary).slice(0, 120), url, ogType: 'article',
        jsonLd: [{ '@context': 'https://schema.org', '@type': 'BreadcrumbList', 'itemListElement': [
          { '@type': 'ListItem', 'position': 1, 'name': 'Aroid Origins', 'item': SITE + '/' },
          { '@type': 'ListItem', 'position': 2, 'name': '名前の違い', 'item': SITE + '/names/' },
          { '@type': 'ListItem', 'position': 3, 'name': pg.title, 'item': url } ] }] });
      const items = pg.items.map(it => '<li><p class="names__name">' + (it.entry ? '<a href="' + entryUrl(it.entry) + '">' + sciHtml(it.entry) + '</a>' : sciHtml(it.name)) + ' — ' + escAttr(it.kind || '') + '</p><p>' + escAttr(it.text) + '</p></li>').join('');
      ph = ph.replace(/(<main[^>]*>)/, (_m, m1) => m1 + '\n<article id="static-entry" class="container static-entry"><p class="detail-standard">名前の違い</p><h1 class="detail-title">' + namesTitle(pg.title) + '</h1><p class="static-entry__text">' + escAttr(pg.lead) + '</p><ol>' + items + '</ol><p class="static-entry__text">' + escAttr(pg.summary) + '</p></article>');
      fs.mkdirSync(path.join(WIREFRAME, 'names', pg.slug), { recursive: true });
      fs.writeFileSync(path.join(WIREFRAME, 'names', pg.slug, 'index.html'), ph, 'utf8');
      written++;
    }
  }

  // ---- 現地の気候 (/climate/ and /climate/<country>/, 12-23): the year of each country in a plain table ----
  {
    const all = JSON.parse(fs.readFileSync(path.join(WIREFRAME, 'data', 'climate', 'all.json'), 'utf8'));
    const mean = a => a.reduce((x, y) => x + y, 0) / 12, sum = a => a.reduce((x, y) => x + y, 0);
    const table = c => '<table><thead><tr><th></th>' + c.pr.map((_, i) => '<th>' + (i + 1) + '月</th>').join('') + '</tr></thead><tbody>'
      + [['雨（mm）', c.pr], ['平均気温（℃）', c.tas], ['湿度（%）', c.rh], ['風（m/s）', c.wind]].map(r => '<tr><th>' + r[0] + '</th>' + r[1].map(x => '<td>' + x + '</td>').join('') + '</tr>').join('') + '</tbody></table>';
    fs.rmSync(path.join(WIREFRAME, 'climate'), { recursive: true, force: true });
    const put = (dir, meta, body) => {
      const html = buildStub(template, meta).replace(/(<main[^>]*>)/, (_m, m1) => m1 + '\n<article id="static-entry" class="container static-entry">' + body + '</article>');
      fs.mkdirSync(path.join(WIREFRAME, 'climate', dir), { recursive: true }); fs.writeFileSync(path.join(WIREFRAME, 'climate', dir, 'index.html'), html, 'utf8'); written++;
    };
    put('', { title: '現地の気候 — アンスリウムの産地の雨・気温・湿度を月ごとに | Aroid Origins', description: 'アンスリウムの標本が採れた中南米の場所の、1月から12月までの雨・気温・湿度・風。国ごとの地図で、場所ごとの1年と採れた原種が分かります。', url: SITE + '/climate/', ogType: 'website' },
      '<h1 class="detail-title">現地の気候</h1><ul>' + all.c.map(c => '<li><a href="' + SITE + '/climate/' + c.slug + '/">' + escAttr(c.ja) + 'の気候</a>（標本が採れた場所 ' + c.places + ' か所・' + c.species + ' 種）</li>').join('') + '</ul>');
    for (const c of all.c) put(c.slug, { title: c.ja + 'の気候 — アンスリウムの産地の雨・気温・湿度を月ごとに | Aroid Origins', description: c.ja + 'でアンスリウムの標本が採れた ' + c.places + ' か所の気候。平均気温は年 ' + mean(c.tas).toFixed(1) + '℃、雨は年 ' + Math.round(sum(c.pr) / 50) * 50 + ' mm、湿度は ' + Math.round(mean(c.rh)) + '%。場所ごとの1月から12月までと、採れた原種が分かります。', url: SITE + '/climate/' + c.slug + '/', ogType: 'article' },
      '<h1 class="detail-title">' + escAttr(c.ja) + 'の気候</h1><p class="static-entry__text">アンスリウムの標本が採れた ' + c.places + ' か所の平均です（' + c.species + ' 種）。</p>' + table(c));
  }

  // ---- Glossary terms (/glossary/<id>/): one page per term for 「〜とは」 searches (T100) ----
  {
    const enTerms = En.glossaryTerms(EN_WORDS);
    const gStart = template.indexOf('<dl class="glossary">', template.indexOf('id="page-glossary"'));
    const gEnd = template.indexOf('</section>', gStart);
    const part = gStart >= 0 ? template.slice(gStart, gEnd) : '';
    const re = /<dt id="(g-[a-z0-9-]+)">([\s\S]*?)<\/dt>\s*<dd>([\s\S]*?)<\/dd>/g;
    let m;
    while ((m = re.exec(part))) {
      // a plant part (12-04): the term is 「葉柄（petiole）」, not the run of English, katakana and reading
      const pj = m[2].match(/<span class="parts-ja">([^<]*)/), pe = m[2].match(/<span class="parts-en"[^>]*>([^<]*)/);
      const id = m[1], term = pj && pe ? pj[1].trim() + '（' + pe[1].trim() + '）' : m[2].replace(/<[^>]+>/g, '').trim(), def = m[3].replace(/<[^>]+>/g, '').replace(/\s+/g, ' ').trim();
      const url = SITE + '/glossary/' + id + '/';
      let gh = buildStub(template, {
        title: term + 'とは — 由来の用語集 | Aroid Origins',
        description: def.slice(0, 120),
        url: url,
        ogType: 'article',
        jsonLd: [{ '@context': 'https://schema.org', '@type': 'DefinedTerm', 'name': term, 'description': def, 'url': url,
          'inDefinedTermSet': { '@type': 'DefinedTermSet', 'name': '由来の用語集', 'url': SITE + '/glossary/' } }]
      });
      gh = gh.replace(/(<main[^>]*>)/, (_m, m1) => m1 + '\n<article id="static-entry" class="container static-entry"><p class="detail-standard">由来の用語集</p><h1 class="detail-title">' + escAttr(term) + '</h1><p class="static-entry__text">' + escAttr(def) + '</p><nav class="static-entry__links"><p><a href="' + SITE + '/glossary/">用語集をすべて見る →</a></p></nav></article>');
      // 12-19: the English page of the term, when the glossary has it in English (i18n/ui-en.json)
      const te = enTerms[id];
      if (te) {
        const enTermUrl = SITE + '/en/glossary/' + id + '/';
        gh = withEnglish(gh, 'glossary/' + id + '/', {
          title: EN_META.termTitle(te.term), description: te.def.slice(0, 155),
          jsonLd: [{ '@context': 'https://schema.org', '@type': 'DefinedTerm', 'name': te.term, 'description': te.def, 'url': enTermUrl, 'inLanguage': 'en',
            'inDefinedTermSet': { '@type': 'DefinedTermSet', 'name': 'Glossary of origins', 'url': SITE + '/en/glossary/' } }],
          staticHtml: '<article id="static-entry" class="container static-entry"><p class="detail-standard">Glossary of origins</p><h1 class="detail-title">' + escAttr(te.term) + '</h1><p class="static-entry__text">' + escAttr(te.def) + '</p><nav class="static-entry__links"><p><a href="' + SITE + '/en/glossary/">The whole glossary →</a></p><p><a href="' + escAttr(url) + '" hreflang="ja" lang="ja">日本語</a></p></nav></article>'
        });
      }
      fs.mkdirSync(path.join(WIREFRAME, 'glossary', id), { recursive: true });
      fs.writeFileSync(path.join(WIREFRAME, 'glossary', id, 'index.html'), gh, 'utf8');
      written++;
    }
  }

  // ---- Locality pages (/locality/ and /locality/<slug>/) ----
  const localityUrl = SITE + '/locality/';
  const localities = geo.localityIndex(publicCultivars.filter(listed), c => RecordGate.state(c) === 'ok');
  // 12-18: the section 「アンスリウムの原種が自生する国」 (POWO counts) is in the served page too, not only drawn by the
  // app after it opens, so search engines and share previews read the counts and the source (scripts/lib/locality-powo.js)
  const powo = LocalityPowo.load();
  const localityByKey = new Map(localities.map(l => [l.key, l]));
  let lh = buildStub(template, {
    title: '産地索引 — アンスリウムの原種が自生する国 | Aroid Origins',
    description: LocalityPowo.summary(powo) + 'この図鑑に記録した原種も、タイプ産地と分布の国ごとにまとめています。',
    url: localityUrl,
    ogType: 'website',
    jsonLd: [{ '@context': 'https://schema.org', '@type': 'BreadcrumbList', 'itemListElement': [
      { '@type': 'ListItem', 'position': 1, 'name': 'Aroid Origins', 'item': SITE + '/' },
      { '@type': 'ListItem', 'position': 2, 'name': '産地索引', 'item': localityUrl } ] }]
  });
  lh = lh.replace(/(<main[^>]*>)/, (_m, m1) => m1 + '\n<nav id="static-seo-links" aria-label="localities"><ul>' + localities.map(l => '<li><a href="' + localityUrl + encodeURIComponent(l.slug) + '/">' + escAttr(l.ja) + '</a></li>').join('') + '</ul></nav>'
    + '\n<article id="static-entry" class="container static-entry"><h1 class="detail-title">産地索引</h1>'
    + '<p class="static-entry__text">この図鑑に記録した原種を、タイプ産地と分布の国ごとにまとめています。</p><ul>'
    + localities.map(l => '<li><a href="' + localityUrl + encodeURIComponent(l.slug) + '/">' + escAttr(l.ja) + '</a> ' + l.rows.length + '種</li>').join('') + '</ul>'
    + LocalityPowo.sectionHtml(powo, en => localityByKey.has(en) ? localityUrl + encodeURIComponent(localityByKey.get(en).slug) + '/' : '')
    + '</article>');
  fs.mkdirSync(path.join(WIREFRAME, 'locality'), { recursive: true });
  fs.writeFileSync(path.join(WIREFRAME, 'locality', 'index.html'), lh, 'utf8');
  written++;
  for (const l of localities) {
    const dir = safeDirName(l.slug);
    if (!dir) { skipped++; continue; }
    const url = localityUrl + encodeURIComponent(l.slug) + '/';
    const names = l.rows.map(r => EntryMeta.name(r));
    const linkOf = r => {
      return '<li><a href="' + escAttr(entryHref(r.cultivar_name, r.genus || 'Anthurium')) + '">' + escAttr(EntryMeta.name(r)) + '</a></li>';
    };
    const links = (l.typeRows.length ? '<li>タイプ産地が' + escAttr(l.ja) + '</li>' + l.typeRows.map(linkOf).join('') : '')
      + (l.rangeRows.length ? '<li>分布に' + escAttr(l.ja) + 'を含む</li>' + l.rangeRows.map(linkOf).join('') : '');
    let ph = buildStub(template, {
      title: l.ja + 'のアンスリウム原種 ' + l.rows.length + '種（タイプ産地 ' + l.typeRows.length + ' · 分布 ' + l.rangeRows.length + '） | Aroid Origins',
      description: l.ja + 'をタイプ産地または分布にもつアンスリウムの原種: ' + names.slice(0, 6).join('、') + (names.length > 6 ? ' ほか' : '') + '。記載者・発表年・産地から由来をたどる索引。',
      url: url,
      ogType: 'website',
      jsonLd: [{ '@context': 'https://schema.org', '@type': 'BreadcrumbList', 'itemListElement': [
        { '@type': 'ListItem', 'position': 1, 'name': 'Aroid Origins', 'item': SITE + '/' },
        { '@type': 'ListItem', 'position': 2, 'name': '産地索引', 'item': localityUrl },
        { '@type': 'ListItem', 'position': 3, 'name': l.ja, 'item': url } ] }]
    });
    ph = ph.replace(/(<main[^>]*>)/, (_m, m1) => m1 + '\n<nav id="static-seo-links" aria-label="' + escAttr(l.ja) + '"><ul>' + links + '</ul></nav>');
    fs.mkdirSync(path.join(WIREFRAME, 'locality', dir), { recursive: true });
    fs.writeFileSync(path.join(WIREFRAME, 'locality', dir, 'index.html'), ph, 'utf8');
    written++;
  }

  // ---- Tools catalogue (/tools/ and /tools/<slug>/) — noindex until the catalogue opens (BOARD 第5回) ----
  const toolRows = await fetchJSON('/rest/v1/affiliates?select=id,slug,genre,product_name,maker,model,price_band,summary,body,rakuten,yahoo,amazon,is_published&is_published=eq.true&order=sort_order');
  const toolGenres = await fetchJSON('/rest/v1/tool_genres?select=slug,label&order=sort_order');
  const tools = (Array.isArray(toolRows) ? toolRows : []).filter(t => t.slug && t.genre);
  const genreLabel = {};
  for (const g of (Array.isArray(toolGenres) ? toolGenres : [])) genreLabel[g.slug] = g.label;
  const catalogueOpen = ToolGate.catalogueOpen(tools);
  const toolsUrl = SITE + '/tools/';
  const toolLead = '自生地の条件（雲霧林・着生・標高）に近づける道具を部門別に。販売実績（レビュー数・評価）と仕様で選んでいます。育て方は書きません。';
  let th = buildStub(template, {
    title: '道具の目録 — アロイドの自生地環境に近づける道具 | Aroid Origins',
    description: toolLead,
    url: toolsUrl,
    noindex: !catalogueOpen,
    jsonLd: [{ '@context': 'https://schema.org', '@type': 'BreadcrumbList', 'itemListElement': [
      { '@type': 'ListItem', 'position': 1, 'name': 'Aroid Origins', 'item': SITE + '/' },
      { '@type': 'ListItem', 'position': 2, 'name': '道具の目録', 'item': toolsUrl } ] },
      { '@context': 'https://schema.org', '@type': 'ItemList', 'name': '道具の目録', 'itemListElement': tools.map((t, i) => ({ '@type': 'ListItem', 'position': i + 1, 'name': t.product_name, 'url': toolsUrl + encodeURIComponent(t.slug) + '/' })) }]
  });
  th = th.replace(/(<main[^>]*>)/, (_m, m1) => m1 + '\n<nav id="static-seo-links" aria-label="tools"><ul>' + tools.map(t => '<li><a href="' + toolsUrl + encodeURIComponent(t.slug) + '/">' + escAttr(t.product_name) + '</a></li>').join('') + '</ul></nav>');
  fs.mkdirSync(path.join(WIREFRAME, 'tools'), { recursive: true });
  fs.writeFileSync(path.join(WIREFRAME, 'tools', 'index.html'), th, 'utf8');
  written++;
  for (const t of tools) {
    const dir = safeDirName(t.slug);
    if (!dir) { skipped++; continue; }
    const url = toolsUrl + encodeURIComponent(t.slug) + '/';
    const g = genreLabel[t.genre] || t.genre;
    const desc = t.summary || String(t.body || '').replace(/\s+/g, ' ').slice(0, 110) || (t.product_name + '（' + g + '）。' + toolLead);
    const ph = buildStub(template, {
      title: t.product_name + ' — ' + g + ' · 道具の目録 | Aroid Origins',
      description: desc,
      url: url,
      noindex: !(catalogueOpen && ToolGate.gate(t).pass),
      jsonLd: [{ '@context': 'https://schema.org', '@type': 'BreadcrumbList', 'itemListElement': [
        { '@type': 'ListItem', 'position': 1, 'name': 'Aroid Origins', 'item': SITE + '/' },
        { '@type': 'ListItem', 'position': 2, 'name': '道具の目録', 'item': toolsUrl },
        { '@type': 'ListItem', 'position': 3, 'name': t.product_name, 'item': url } ] }]
    });
    fs.mkdirSync(path.join(WIREFRAME, 'tools', dir), { recursive: true });
    fs.writeFileSync(path.join(WIREFRAME, 'tools', dir, 'index.html'), ph, 'utf8');
    written++;
  }
  console.log('Tools: ' + tools.length + ' stubs, catalogue ' + (catalogueOpen ? 'open' : 'closed (noindex)'));

  console.log('Generated ' + written + ' static stub pages (' + skipped + ' skipped)');
  // 12-19: the rest of the pages in English too (noindex), then the English addresses into the sitemap
  console.log('English copies of the other pages (noindex): ' + En.mirrorRest(EN_WORDS));
  // 12-19: the English addresses into the sitemap (written by generate-sitemap.js a step earlier)
  console.log('English pages: ' + enUrls.length + ' in the sitemap (' + enEntry.size + ' entries with English words), added ' + En.addToSitemap(enUrls));
  // 12-25: each entry's photos under its addresses in the sitemap, Japanese and English
  for (const [ja, en] of enUrls) if (sitemapPhotos[ja]) sitemapPhotos[en] = sitemapPhotos[ja];
  {
    const file = path.join(WIREFRAME, 'sitemap.xml');
    try {
      const r = SearchPhotos.addToSitemap(fs.readFileSync(file, 'utf8'), sitemapPhotos);
      fs.writeFileSync(file, r.xml, 'utf8');
      console.log('Photos in the sitemap: ' + r.n);
    } catch (e) { console.warn('sitemap photos: ' + e.message); }
  }
}

main().catch(err => { console.error(err); process.exit(1); });
