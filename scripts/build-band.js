// 「最近更新された品種」 drawn at deploy (12-13 (5), owner 「最近追加された品種の表示は早くできる？」→「進めて」).
// The band on the top page used to come only after every script had run, two questions to the database and the
// whole archive (up to 3 s more), so on a phone it showed several seconds after the rest. This writes
// wireframe/data/band.json: the band's markup in Japanese and English, by the page's own rules and markup
// (wireframe/js/band.js), from the archive file (data/cultivars.json), the photos and the photo copies of this
// deploy. scripts/generate-static-pages.js puts it in index.html and js/story-early.js puts it up at once; the
// page keeps it when its own band comes out the same and draws the new one when something changed since.
// Never blocks a deploy: without the file the band comes as before.
'use strict';
const fs = require('fs');
const path = require('path');
const { getAll } = require('./lib/rest');
const P = require('./lib/photos');
const EntryMeta = require('../wireframe/js/entry-meta.js');
const AoBand = require('../wireframe/js/band.js');
const RecordGate = require('../wireframe/js/record-gate.js');
const PhotoParts = require('../wireframe/js/photo-parts.js');
const { sciNameHtml } = require('./build-story-plan');

const SUPABASE_URL = 'https://jpgbehsrglsiwijglhjo.supabase.co';
const SUPABASE_ANON_KEY = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImpwZ2JlaHNyZ2xzaXdpamdsaGpvIiwicm9sZSI6ImFub24iLCJpYXQiOjE3NzMzMzQwNzAsImV4cCI6MjA4ODkxMDA3MH0.Up-z0b60_81GoLBpzoXZI01mPBSbvUS7t5MbrEWXkXA';
const ROOT = path.join(__dirname, '..', 'wireframe');
const OUT = path.join(ROOT, 'data', 'band.json');
const LIST = path.join(ROOT, 'data', 'cultivars.json');
const WORDS = path.join(ROOT, 'i18n', 'translations.json');

// app-core.js archiveEntryOf + addCultivarRow, the parts the band reads
function storeOf(rows) {
  const store = {};
  for (const row of rows) {
    if (!row || !row.cultivar_name) continue;
    store[row.cultivar_name] = {
      origins: (row.origins || []).filter(o => !(o && o._type === 'formula')),
      _qualifier: row.species_qualifier || null, _tags: row.tags || null, _isPrivate: !!row.is_private,
      _changedAt: row.changed_at || null, _type: row.type || 'Hybrid', _created_at: row.created_at || '', _id: row.id,
    };
  }
  return store;
}

// app-core.js refreshRecentlyUpdated: the 12 newest public names of the genera shown (a new name waiting for its
// kind is left out once the opening-day switch is on: RecordGate.listed, wireframe/js/record-gate.js)
function newestPosts(rows, genusNames) {
  return rows.filter(r => r && r.cultivar_name && !r.is_private && (!genusNames || genusNames.has(r.genus)) && RecordGate.listed(r))
    .slice()
    .sort((a, b) => {
      const ta = a.created_at ? new Date(a.created_at).getTime() : -Infinity, tb = b.created_at ? new Date(b.created_at).getTime() : -Infinity;
      return (tb - ta) || ((b.id || 0) - (a.id || 0));
    })
    .slice(0, 12)
    .map(r => ({ id: r.id, cultivar_name: r.cultivar_name, genus: r.genus, type: r.type, origins: r.origins, updated_at: r.updated_at, created_at: r.created_at }));
}

// archive.js clean / topOrigin / isUndescribed / kindWord, with the word list in place of t()
function clean(v) {
  if (v == null) return '';
  v = String(v).trim();
  if (!v || v === 'null' || v === 'undefined' || v === '不明' || /^unknown$/i.test(v) || /^n\/?a$/i.test(v)) return '';
  return v;
}
function topOrigin(origins) {
  const os = (origins || []).filter(o => o && !o._type);
  os.sort((a, b) => (parseInt(b.trust, 10) || 0) - (parseInt(a.trust, 10) || 0));
  return os[0] || null;
}
function kindWordOf(d, lang, words) {
  const en = lang === 'en';
  const T = k => { const e = words[k]; return e ? (e[lang] || e.jp) : k; };
  if (d.isIndividual) return EntryMeta.kind({ type: 'clone', tags: ['individual'] }, en);
  if (d.isSynonym) return T('kind_synonym');
  if (d.type === 'species') {
    const q = String(d.qualifier || '').toLowerCase().replace(/\./g, '');
    if (q === 'cf') return T('kind_cf');
    const undescribed = q === 'sp' || q === 'aff' || q === 'cf' || (!!d.speciesStatus && d.speciesStatus !== 'described');
    return undescribed ? T('kind_undescribed') : T('kind_species');
  }
  if (d.type === 'seedling') return T('kind_seedling');
  return EntryMeta.kind({ type: d.type, tags: d.tags }, en);
}
// archive.js describe, the parts a card reads
function cardEntry(fullName, entry, rowType) {
  const displayName = fullName.replace(' [Seedling]', '');
  const genus = displayName.split(' ')[0], epithet = displayName.slice(genus.length + 1);
  const o = topOrigin(entry.origins);
  const s = (o && o.structured) || {};
  const type = rowType || entry._type || (o && o.structured && o.structured.origin_type) || 'species';
  const tags = entry._tags || [];
  const d = {
    fullName, displayName, type, tags, qualifier: entry._qualifier || null,
    speciesStatus: clean(s.species_status),
    isIndividual: tags.indexOf('individual') !== -1,
  };
  d.isSynonym = d.type === 'species' && tags.indexOf('synonym') !== -1;
  d.href = '/' + EntryMeta.path(genus + ' ' + epithet) + '/';
  d.shownName = EntryMeta.name({ cultivar_name: displayName, type, origins: entry.origins || [], species_qualifier: entry._qualifier });
  if (d.isIndividual) d.shownName = d.shownName.replace(/(['’])\s+\([^()]*\)$/, '$1');
  return d;
}

// window.galleryImg(path, 240): the copy on Pages, else Supabase's resized photo; a private photo has none
function photoUrl(manifest, storagePath) {
  if (!storagePath || /^pv:/.test(storagePath)) return '';
  const local = P.localUrl(manifest, storagePath, 240);
  if (local) return local;
  const p = String(storagePath).split('/').map(encodeURIComponent).join('/');
  return SUPABASE_URL + '/storage/v1/render/image/public/gallery-images/' + p + '?width=240&height=480&resize=contain&quality=72';
}

/* the band as archive.js renderNewStrip draws it once everything is in.
   opts: rows (data/cultivars.json), images (every photo: cultivar_name, storage_path, created_at, display_order, part, id),
   genera ([{ slug, name }] shown), manifest (photo copies), words (translations.json), now */
function buildBand(opts) {
  const rows = opts.rows || [];
  const genera = opts.genera || [];
  const vis = {};
  genera.forEach(g => { vis[String(g.slug).toLowerCase()] = true; });
  const names = genera.length ? new Set(genera.map(g => g.name)) : null;
  const store = storeOf(rows);
  const posts = newestPosts(rows, names);
  const images = opts.images || [];
  const time = v => { const t = new Date(v || 0).getTime(); return t > 0 ? t : 0; };
  // the newest 60 photos (refreshRecentlyUpdated)
  const newest = images.slice().sort((a, b) => (time(b.created_at) - time(a.created_at)) || ((b.id || 0) - (a.id || 0))).slice(0, 60);
  // each plant's first photo in its page's order: for the 12 newest names any photo (renderRecentCards), for the
  // rest the first that is not private (pages.js loadCultivarThumbnails)
  const ordered = PhotoParts.sort(images.slice().sort((a, b) => ((a.display_order == null ? Infinity : a.display_order) - (b.display_order == null ? Infinity : b.display_order))
    || (time(b.created_at) - time(a.created_at)) || ((b.id || 0) - (a.id || 0))));
  const postNames = new Set(posts.map(p => p.cultivar_name.replace(' [Seedling]', '')));
  const firstAny = {}, firstPublic = {};
  for (const im of ordered) {
    if (!im || !im.cultivar_name) continue;
    if (postNames.has(im.cultivar_name) && !(im.cultivar_name in firstAny)) firstAny[im.cultivar_name] = im.storage_path;
    if (!firstPublic[im.cultivar_name] && !/^pv:/.test(im.storage_path || '')) firstPublic[im.cultivar_name] = im.storage_path;
  }
  const thumbOf = (key, mv) => {
    const k = String(key || '').replace(' [Seedling]', '');
    return firstAny[k] || firstPublic[k] || (mv && mv.photo) || '';
  };
  const moves = AoBand.photoFirst(AoBand.recentMoves(store, posts, newest, vis, true, opts.now || Date.now(), 12, RecordGate.listed), thumbOf);
  const words = opts.words || {};
  const W = (k, lang, jp, en) => { const e = words[k]; return (e && (e[lang] || e.jp)) || (lang === 'en' ? en : jp); };
  const out = {};
  for (const lang of ['jp', 'en']) {
    const cards = moves.map(mv => {
      const item = mv.row || { cultivar_name: mv.key };
      const entry = store[item.cultivar_name] || { origins: (item.origins || []).filter(o => !(o && o._type === 'formula')), _type: item.type, _id: item.id };
      const d = cardEntry(item.cultivar_name, entry, item.type);
      return {
        href: d.href, key: d.fullName, src: photoUrl(opts.manifest, thumbOf(item.cultivar_name, mv)),
        nameHtml: sciNameHtml(AoBand.shortGenus(d.shownName)), move: mv.kind,
        moveWord: W('strip_move_' + mv.kind, lang, { post: '新規', photo: '写真追加', origin: '由来追加' }[mv.kind], { post: 'New', photo: 'Photo', origin: 'Origin' }[mv.kind]),
        kindWord: kindWordOf(d, lang, words),
      };
    });
    out[lang] = AoBand.html(cards);
  }
  return { built_at: new Date(opts.now || Date.now()).toISOString(), count: moves.length, jp: out.jp, en: out.en };
}

async function fetchJSON(url, headers) {
  const r = await fetch(url, { headers: headers || {} });
  if (!r.ok) throw new Error(url.replace(/\?.*/, '') + ' → ' + r.status);
  return r.json();
}

async function main() {
  const list = JSON.parse(fs.readFileSync(LIST, 'utf8'));
  const key = { apikey: SUPABASE_ANON_KEY, Authorization: 'Bearer ' + SUPABASE_ANON_KEY };
  let genera = await fetchJSON(SUPABASE_URL + '/rest/v1/genera?select=slug,name&is_visible=eq.true&order=display_order', key).catch(() => null);
  if (!Array.isArray(genera)) genera = await fetchJSON(SUPABASE_URL + '/rest/v1/genera?select=slug,name&order=display_order', key);
  const images = await getAll('/rest/v1/cultivar_images?select=id,cultivar_name,storage_path,created_at,display_order,part&order=display_order,created_at.desc,id.desc');
  const band = buildBand({
    rows: list.rows || [], images, genera, manifest: P.loadManifest(),
    words: JSON.parse(fs.readFileSync(WORDS, 'utf8')), now: Date.now(),
  });
  if (!band.jp || !band.en) throw new Error('nothing for the band');
  fs.writeFileSync(OUT, JSON.stringify(band));
  console.log('wrote band.json: ' + band.count + ' plants (' + Math.round(band.jp.length / 1024) + ' KB jp, ' + Math.round(band.en.length / 1024) + ' KB en)');
}

module.exports = { storeOf, newestPosts, kindWordOf, cardEntry, photoUrl, buildBand };
if (require.main === module) main().catch(e => {
  try { fs.unlinkSync(OUT); } catch (_) {}
  console.log('band.json not written (' + e.message + '); the band comes as before');
});
