// 今日の一葉 decided at deploy (12-13, owner: 「今日の一葉を含む最初のサイトの処理が遅い」).
// The top page used to pick the day's leaf only after every record and every photo had come from Supabase (about
// 6 s on a phone), so its photo, the largest thing on the page, started loading last. This writes
// wireframe/data/story-plan.json: the leaf of each day from yesterday to DAYS_AHEAD days on, per language, with its
// photo's address. The page fetches it in <head> and starts the photo at once (js/story-early.js); archive.js draws
// the leaf from data/cultivars.json without waiting, and always shows the plan's leaf when it has one.
// The pick follows archive.js renderStory (same tiers, same order), and the leaves of yesterday and today are kept
// from the live plan, so a deploy during the day does not change the day's leaf. Never blocks a deploy: without
// the file the page picks the leaf itself, as before.
'use strict';
const fs = require('fs');
const path = require('path');
const { getAll } = require('./lib/rest');
const P = require('./lib/photos');
const RecordText = require('../wireframe/js/record-text.js');
const EntryMeta = require('../wireframe/js/entry-meta.js');
const PhotoParts = require('../wireframe/js/photo-parts.js');

const SUPABASE_URL = 'https://jpgbehsrglsiwijglhjo.supabase.co';
const SUPABASE_ANON_KEY = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImpwZ2JlaHNyZ2xzaXdpamdsaGpvIiwicm9sZSI6ImFub24iLCJpYXQiOjE3NzMzMzQwNzAsImV4cCI6MjA4ODkxMDA3MH0.Up-z0b60_81GoLBpzoXZI01mPBSbvUS7t5MbrEWXkXA';
const LIVE = process.env.LIVE_SITE || 'https://aroidorigins.com';
const ROOT = path.join(__dirname, '..', 'wireframe');
const OUT = path.join(ROOT, 'data', 'story-plan.json');
const LIST = path.join(ROOT, 'data', 'cultivars.json');
const DAYS_AHEAD = 21;   // the scheduled deploy runs only when the archive changes: three weeks covers a quiet spell

// the day of the leaf turns at 0 時 in Japan (archive.js storyDay)
const storyDay = now => Math.floor((now + 9 * 36e5) / 864e5);

// archive.js clean / topOrigin / describe, the parts the pick reads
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
function describeRow(row) {
  const name = row.cultivar_name;
  const o = topOrigin(row.origins);
  const s = (o && o.structured) || {};
  const byPerson = o && (o.source_type === 'manual' || (o.author && o.author.isAI === false)) && !o.body_generated;
  let text = byPerson ? (clean(o.body) || clean(s.notes) || '') : (clean(s.notes) || clean(o && o.body) || '');
  let textEn = clean(o && o.body_en) || text;
  if (byPerson && clean(o.body)) {
    const rtJ = RecordText.recordText(o, 'jp'), rtE = RecordText.recordText(o, 'en');
    text = rtJ.state === 'pending' ? '' : rtJ.text;
    textEn = rtE.state === 'pending' ? '' : rtE.text;
  }
  const displayName = name.replace(' [Seedling]', '');
  const type = row.type || 'Hybrid';
  let shown = displayName;
  try { shown = EntryMeta.name({ cultivar_name: displayName, type, origins: row.origins || [], species_qualifier: row.species_qualifier || null }) || displayName; } catch (e) {}
  return {
    fullName: name, displayName, genus: (row.genus || name.split(' ')[0]),
    type, trust: o ? (parseInt(o.trust, 10) || 0) : 0, text, textEn, shown,
  };
}

// The leaf's card drawn before the scripts (12-13 (3), owner 「進めて」): js/story-early.js paints the photo, the
// name, the words and the links from these, in archive.js renderStory's markup, and archive.js draws it again when
// it runs (keeping the photo). Copies of archive.js excerpt and app-core.js sciNameHtml / italicizeSciNames
// (tests/story-plan.test.js checks that they match).
function esc(s) { return String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;'); }
function excerpt(text, max) {
  text = String(text || '').replace(/\s+/g, ' ').trim();
  if (text.length <= max) return text;
  const cut = text.slice(0, max);
  let m = Math.max(cut.lastIndexOf('。'), cut.lastIndexOf('！'), cut.lastIndexOf('？'));
  if (m < 0 && !/[぀-ヿ一-鿿]/.test(cut)) {
    const re = /[a-z0-9)]{3,}\. /g;
    let hit;
    while ((hit = re.exec(cut))) m = hit.index + hit[0].length - 2;
  }
  if (m > max * 0.5) return cut.slice(0, m + 1);
  return cut + '…';
}
function sciNameHtml(name) {
  const e = x => String(x).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  const parts = String(name == null ? '' : name).match(/'[^']*'(?:[A-Za-z]+')?|"[^"]*"|‘[^’]*’|“[^”]*”|\s+|[^\s'"‘“’”]+|['"‘“’”]/g) || [];
  let html = '', run = '';
  const flush = () => { if (run) { html += '<i>' + run + '</i>'; run = ''; } };
  parts.forEach(p => {
    if (/^\s+$/.test(p)) { if (run) run += ' '; else html += ' '; return; }
    const latin = /^[A-Za-zÀ-ÿ.-]+$/.test(p) && !/^(sp|spp|aff|cf|var|subsp|ssp|f|nothosp)\.$/i.test(p) && !/^\[/.test(p) && p !== '×' && p !== 'x';
    if (latin) { run += e(p); return; }
    flush();
    html += e(p);
  });
  flush();
  return html.replace(/<\/i> <i>/g, ' ').replace(/ +<\/i>/g, '</i> ').trim();
}
const SCI_GENERA = 'Anthurium|Monstera|Philodendron|Platycerium|Alocasia|Syngonium|Rhaphidophora|Amydrium|Epipremnum';
function italicizeSciNames(html) {
  return String(html || '')
    .replace(new RegExp('\\b(' + SCI_GENERA + ')\\s+(?!(?:sp|aff|cf|var|subsp|ssp|x)\\b)([a-z][a-z-]{2,})\\b', 'g'), '<i>$1 $2</i>')
    .replace(new RegExp('\\b(' + SCI_GENERA + ')(?=\\s+(?:sp|aff|cf)\\.)', 'g'), '<i>$1</i>')
    .replace(/(^|[^A-Za-z])([AMP])\.\s?(?!(?:sp|aff|cf)\b)([a-z][a-z-]{3,})\b/g, '$1<i>$2. $3</i>');
}
function cardOf(d, lang) {
  const said = (lang === 'en' ? d.textEn : d.text) || '';
  return {
    href: '/' + EntryMeta.path(d.fullName) + '/',
    alt: d.displayName,
    title: sciNameHtml(d.shown || d.displayName),
    text: italicizeSciNames(esc(excerpt(said, lang === 'en' ? 320 : 170))),
  };
}

// archive.js renderStory: the first tier that has entries with a photo, else the first that has any; by name
function storyPool(all, lang, hasThumb) {
  const said = d => (lang === 'en' ? d.textEn : d.text) || '';
  const tiers = [
    all.filter(d => d.type === 'species' && d.trust >= 70 && said(d).length >= 60),
    all.filter(d => said(d).length >= 60),
  ];
  let pool = [];
  for (let i = 0; i < tiers.length && !pool.length; i++) pool = tiers[i].filter(d => hasThumb(d.displayName));
  for (let i = 0; i < tiers.length && !pool.length; i++) pool = tiers[i];
  return pool.slice().sort((a, b) => a.displayName.localeCompare(b.displayName));
}

// each plant's first photo in its page's order (pages.js loadCultivarThumbnails)
function thumbMapOf(images) {
  const map = {};
  for (const im of PhotoParts.sort(images)) {
    if (im && im.cultivar_name && !map[im.cultivar_name] && im.storage_path && !/^pv:/.test(im.storage_path)) map[im.cultivar_name] = im.storage_path;
  }
  return map;
}
// window.galleryImg(path, 800): the copy on Pages, else Supabase's resized photo
function photoUrl(manifest, storagePath) {
  if (!storagePath) return '';
  const local = P.localUrl(manifest, storagePath, 800);
  if (local) return local;
  const p = String(storagePath).split('/').map(encodeURIComponent).join('/');
  return SUPABASE_URL + '/storage/v1/render/image/public/gallery-images/' + p + '?width=800&height=1600&resize=contain&quality=72';
}

// { days: { <day>: { jp: {name, img}, en: {name, img} } } } for yesterday … today + ahead; yesterday's and today's
// leaf stay as the live plan had them while they are still in the pool
function buildPlan(rows, opts) {
  const visible = opts.visibleGenera;   // Set of genus slugs (lower case), or null for all
  const thumbs = opts.thumbs || {};
  const all = rows
    .filter(r => r && r.cultivar_name && !r.is_private)
    .map(describeRow)
    .filter(d => !visible || visible.has(d.displayName.split(' ')[0].toLowerCase()));
  const today = storyDay(opts.now);
  const live = (opts.live && opts.live.days) || {};
  const days = {};
  for (const lang of ['jp', 'en']) {
    const pool = storyPool(all, lang, n => !!thumbs[n]);
    if (!pool.length) continue;
    const byName = {};
    pool.forEach(d => { byName[d.fullName] = d; });
    for (let day = today - 1; day <= today + (opts.ahead || DAYS_AHEAD); day++) {
      const kept = day <= today && live[day] && live[day][lang] && byName[live[day][lang].name];
      const d = kept || pool[((day % pool.length) + pool.length) % pool.length];
      (days[day] = days[day] || {})[lang] = Object.assign({ name: d.fullName, img: photoUrl(opts.manifest, thumbs[d.displayName]) }, cardOf(d, lang));
    }
  }
  return { built_at: new Date(opts.now).toISOString(), days };
}

async function fetchJSON(url, headers) {
  const r = await fetch(url, { headers: headers || {} });
  if (!r.ok) throw new Error(url.replace(/\?.*/, '') + ' → ' + r.status);
  return r.json();
}

async function main() {
  const list = JSON.parse(fs.readFileSync(LIST, 'utf8'));
  const key = { apikey: SUPABASE_ANON_KEY, Authorization: 'Bearer ' + SUPABASE_ANON_KEY };
  let genera = await fetchJSON(SUPABASE_URL + '/rest/v1/genera?select=slug&is_visible=eq.true&order=display_order', key).catch(() => null);
  if (!Array.isArray(genera)) genera = await fetchJSON(SUPABASE_URL + '/rest/v1/genera?select=slug&order=display_order', key).catch(() => null);
  const images = await getAll('/rest/v1/cultivar_images?select=cultivar_name,storage_path,part,created_at&order=display_order,created_at.desc,id.desc');
  const live = await fetchJSON(LIVE + '/data/story-plan.json').catch(() => null);
  const plan = buildPlan(list.rows || [], {
    now: Date.now(), thumbs: thumbMapOf(images), manifest: P.loadManifest(), live,
    visibleGenera: Array.isArray(genera) && genera.length ? new Set(genera.map(g => String(g.slug).toLowerCase())) : null,
  });
  if (!Object.keys(plan.days).length) throw new Error('no entry can be the leaf of the day');
  try { await addPhotoSets(plan, require('sharp')); } catch (e) { console.log('phone sizes of the photo not added (' + e.message + ')'); }
  fs.writeFileSync(OUT, JSON.stringify(plan));
  const t = plan.days[storyDay(Date.now())] || {};
  console.log('wrote story-plan.json: today ' + (t.jp && t.jp.name) + ' / ' + (t.en && t.en.name) + ' (' + Object.keys(plan.days).length + ' days)'
    + (t.jp && t.jp.sizes ? '; phone photo ' + t.jp.sizes : ''));
}

// 12-13 (4), owner 「進めて」: on a phone the photo of the day is offered at 480, 720 and 800 px wide (srcset), so a
// phone takes the smallest copy that is still at least as sharp as its screen shows it; a PC keeps the 800 copy.
// On a phone (≤ 640 px) the photo fills the width of the screen in a 4:5 frame, whole (object-fit: contain): a photo
// taller than 4:5 shows narrower, by its own shape. w × h are the 800 copy's pixels; null when it is not a /p/ copy.
const PHONE_WIDTHS = [480, 720, 800];
function photoSet(img, w, h, has) {
  const m = /^\/p\/([0-9a-f]{16})-800\.webp$/.exec(img || '');
  if (!m || !(w > 0) || !(h > 0)) return null;
  const files = PHONE_WIDTHS.map(x => '/p/' + m[1] + '-' + x + '.webp');
  if (has && !files.every(has)) return null;
  const share = Math.min(1, 1.25 * w / h);   // the photo's width over the frame's
  const vw = Math.min(100, Math.ceil(share * 100));
  return { srcset: files.map((f, i) => f + ' ' + PHONE_WIDTHS[i] + 'w').join(', '), sizes: '(max-width: 640px) ' + vw + 'vw, 800px' };
}
async function addPhotoSets(plan, sharp) {
  const seen = {};
  for (const day of Object.keys(plan.days)) {
    for (const lang of Object.keys(plan.days[day])) {
      const t = plan.days[day][lang];
      if (!(t.img in seen)) {
        seen[t.img] = null;
        const m = /^\/p\/([0-9a-f]{16})-800\.webp$/.exec(t.img || '');
        if (m) {
          try {
            const meta = await sharp(path.join(ROOT, t.img.slice(1))).metadata();
            seen[t.img] = photoSet(t.img, meta.width, meta.height, f => fs.existsSync(path.join(ROOT, f.slice(1))));
          } catch (e) { seen[t.img] = null; }
        }
      }
      if (seen[t.img]) Object.assign(t, seen[t.img]);
    }
  }
  return plan;
}

// the plan that rides in index.html (scripts/generate-static-pages.js): every day keeps its leaf and photo, and
// the words of the card only for yesterday to three days on, so the page stays small
function inlinePlan(plan, now) {
  const today = storyDay(now);
  const days = {};
  Object.keys((plan && plan.days) || {}).forEach(k => {
    const near = +k >= today - 1 && +k <= today + 3;
    days[k] = {};
    Object.keys(plan.days[k]).forEach(lang => {
      const t = plan.days[k][lang];
      days[k][lang] = near ? t : { name: t.name, img: t.img, srcset: t.srcset, sizes: t.sizes };
    });
  });
  return { built_at: plan && plan.built_at, days };
}

module.exports = { storyDay, describeRow, storyPool, thumbMapOf, photoUrl, buildPlan, inlinePlan, photoSet, excerpt, sciNameHtml, italicizeSciNames, cardOf };
if (require.main === module) main().catch(e => {
  try { fs.unlinkSync(OUT); } catch (_) {}
  console.log('story-plan.json not written (' + e.message + '); the page picks the leaf itself');
});
