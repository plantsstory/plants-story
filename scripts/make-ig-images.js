// Instagram portrait images (BOARD 10-07b T94): one 1080×1350 PNG per recorded entry, on the same paper mat as the
// share cards, so the owner can post today's leaf in a few minutes; plus five launch slides (images/ig/launch-1..5.png).
// No AI marks, no %, no affiliate anything. Written to wireframe/images/ig/ in CI. Usage: node scripts/make-ig-images.js
'use strict';
const fs = require('fs');
const path = require('path');
const { Resvg } = require('@resvg/resvg-js');
const { ogSlug } = require('./lib/og-slug');
const RecordGate = require('../wireframe/js/record-gate');
const EntryMeta = require('../wireframe/js/entry-meta');
const PhotoParts = require('../wireframe/js/photo-parts');
const geo = require('./lib/geo');
const { getAll } = require('./lib/rest');

const SUPABASE_URL = 'https://jpgbehsrglsiwijglhjo.supabase.co';
const SUPABASE_ANON_KEY = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImpwZ2JlaHNyZ2xzaXdpamdsaGpvIiwicm9sZSI6ImFub24iLCJpYXQiOjE3NzMzMzQwNzAsImV4cCI6MjA4ODkxMDA3MH0.Up-z0b60_81GoLBpzoXZI01mPBSbvUS7t5MbrEWXkXA';
const OUT = path.join(__dirname, '..', 'wireframe', 'images', 'ig');
const FONTS = ['CormorantGaramond-Bold.ttf', 'CormorantGaramond-Italic.ttf', 'BIZUDMincho-Regular.ttf', 'IBMPlexMono-Regular.ttf', 'IBMPlexMono-Medium.ttf']
  .map(f => path.join(__dirname, 'fonts', f));
const PAPER = '#F4F1EA', PLATE = '#EDE9E0', INK = '#1E2622', MID = '#5B625E', GREEN = '#2F5D4A';
const W = 1080, H = 1350;
const KIND_JP = { species: '原種', hybrid: 'Hybrid', clone: 'Clone', seedling: '実生' };

const esc = s => String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const clean = v => { if (v == null) return ''; v = String(v).trim(); return /^(不明|unknown|null|undefined|n\/a)$/i.test(v) ? '' : v; };
async function getJSON(p) {
  const r = await fetch(SUPABASE_URL + p, { headers: { apikey: SUPABASE_ANON_KEY, Authorization: 'Bearer ' + SUPABASE_ANON_KEY } });
  if (!r.ok) throw new Error('fetch ' + p + ' → ' + r.status);
  return r.json();
}
function topRecord(origins) {
  return (origins || []).filter(o => o && !o._type && !RecordGate.isDraft(o)).sort((a, b) => (parseInt(b.trust, 10) || 0) - (parseInt(a.trust, 10) || 0))[0] || null;
}
// wrap Japanese / Latin text into lines of at most `cols` full-width columns
function wrap(text, cols, maxLines) {
  const out = []; let line = '', w = 0, cut = false;
  for (const ch of String(text || '')) {
    const cw = /[　-鿿＀-￯]/.test(ch) ? 2 : 1;
    if (w + cw > cols * 2) {
      // line-break rules (layout only, the words stay as written): no line starts with 。、）」, and an opening
      // quote or bracket does not hang at the end of a line (board 11)
      if (/[。、，．）」』！？]/.test(ch)) { line += ch; w += cw; continue; }
      let carry = '';
      // a Latin word is not cut in two ('Floris / t'): the whole word goes to the next line (12-02)
      const word = /[A-Za-z0-9.&'’\-]/.test(ch) ? line.match(/[A-Za-z0-9.&'’\-]+$/) : null;
      const m = line.match(/(['‘“「『（(]+)$/);
      if (word && word[0].length < line.length) { carry = word[0]; line = line.slice(0, -carry.length); }
      else if (m && m[1].length < line.length) { carry = m[1]; line = line.slice(0, -carry.length); }
      out.push(line.replace(/\s+$/, '')); line = carry; w = [...carry].reduce((a, c) => a + (/[　-鿿＀-￯]/.test(c) ? 2 : 1), 0);
      if (out.length === maxLines) { cut = true; break; }
      if (!line && ch === ' ') continue; // a new line does not start with a space
    }
    line += ch; w += cw;
  }
  if (line && out.length < maxLines) out.push(line);
  if (cut) out[maxLines - 1] = out[maxLines - 1].replace(/.$/, '…');
  return out;
}
function textLines(lines, x, y, lh, attrs) {
  return lines.map((l, i) => `<text x="${x}" y="${y + i * lh}" ${attrs}>${esc(l)}</text>`).join('\n');
}
function frame(inner) {
  return `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">
  <rect width="${W}" height="${H}" fill="${PAPER}"/>
  <rect x="32.5" y="32.5" width="${W - 65}" height="${H - 65}" fill="none" stroke="${INK}" stroke-width="1"/>
  <rect x="40.5" y="40.5" width="${W - 81}" height="${H - 81}" fill="none" stroke="${INK}" stroke-width="1"/>
  ${inner}
  <line x1="80" y1="${H - 120}" x2="${W - 80}" y2="${H - 120}" stroke="${INK}" stroke-width="1"/>
  <text x="80" y="${H - 78}" font-family="IBM Plex Mono" font-size="26" letter-spacing="2" fill="${GREEN}">aroidorigins.com</text>
  <text x="${W - 80}" y="${H - 78}" text-anchor="end" font-family="IBM Plex Mono" font-size="24" letter-spacing="3" fill="${MID}">AROID ORIGINS</text>
</svg>`;
}

function entrySvg(c, photo) {
  const genus = c.genus || 'Anthurium';
  const name = EntryMeta.name(c);
  const rest = name.startsWith(genus + ' ') ? name.slice(genus.length + 1) : name;
  const type = String(c.type || 'species').toLowerCase();
  const o = topRecord(c.origins) || {}, s = o.structured || {};
  const species = type === 'species';
  const who = species ? clean(s.author_name) : (clean(s.breeder) || clean(s.namer) || clean(o.discoverer_or_breeder));
  const year = (String(species ? (s.publication_year || o.discovery_year) : (s.naming_year || o.discovery_year) || '').match(/\d{4}/) || [''])[0];
  const cc = species ? (geo.countryOf(s.type_locality) || geo.countriesOf(s.known_habitats)[0] || '') : '';
  const place = species ? (cc ? geo.countryJa(cc) : '') : ((c.parent_a_text || c.parent_b_text) ? (c.parent_a_text || '?').replace(genus + ' ', '') + ' × ' + (c.parent_b_text || '?').replace(genus + ' ', '') : '');
  let first = String(o.body || '').replace(/\s+/g, ' ').trim();
  const m = first.match(/^(.+?。)(.+?。)?/); first = m ? (m[1] + (m[2] || '')) : first;
  const firstOnly = m ? m[1] : first;
  const kind = type === 'species' ? '原種' : (EntryMeta.kind(c) || KIND_JP[type] || type);
  const size = [...rest].length <= 14 ? 84 : [...rest].length <= 22 ? 64 : 50;
  const cite = [who, year, place].filter(Boolean).join(' · ');
  if (!photo) {
    const y0 = 300;
    return frame(`
  <text x="80" y="104" font-family="BIZ UDMincho" font-size="28" fill="${MID}">${esc(genus)} · ${esc(kind)}</text>
  <text x="80" y="${y0}" font-family="Cormorant Garamond" font-weight="bold" font-style="${species ? 'italic' : 'normal'}" font-size="${size}" fill="${INK}">${esc(rest)}</text>
  <text x="80" y="${y0 + 62}" font-family="BIZ UDMincho" font-size="32" fill="${INK}">${esc(cite)}</text>
  ${textLines(wrap(first, 26, 8), 80, y0 + 140, 50, `font-family="BIZ UDMincho" font-size="32" fill="${INK}"`)}`);
  }
  // the photo is the post (12-02, the owner's choice): as large as the frame allows, whole (never cropped), with a
  // thin rule round the picture itself; the kind moves into the line under the name
  const boxX = 80, boxY = 72, boxW = W - 160, boxH = 850;
  let pw = boxW, ph = boxH;
  if (photo.w && photo.h) { const k = Math.min(boxW / photo.w, boxH / photo.h); pw = Math.round(photo.w * k); ph = Math.round(photo.h * k); }
  // a wide photo leaves room below: the photo and its text sit in the middle of the page together
  const lastBase = H - 150, lh = 46;
  const maxLines = Math.max(2, Math.min(5, Math.floor((lastBase - (boxY + ph + 214)) / lh) + 1));
  let fit = wrap(first, 28, maxLines);
  // two sentences that do not fit end on a whole sentence, the first, rather than on '…' (12-02)
  if (firstOnly !== first && /…$/.test(fit[fit.length - 1] || '')) { const f1 = wrap(firstOnly, 28, maxLines); if (!/…$/.test(f1[f1.length - 1] || '')) fit = f1; }
  const spare = lastBase - (boxY + ph + 214 + (fit.length - 1) * lh);
  const px = Math.round((W - pw) / 2), py = boxY + Math.max(0, Math.round(spare / 2));
  const pic = photo.w && photo.h
    ? `<image x="${px}" y="${py}" width="${pw}" height="${ph}" preserveAspectRatio="xMidYMid meet" href="${photo.uri}"/>
       <rect x="${px + 0.5}" y="${py + 0.5}" width="${pw - 1}" height="${ph - 1}" fill="none" stroke="${INK}" stroke-width="1"/>`
    : `<rect x="${boxX}" y="${boxY}" width="${boxW}" height="${boxH}" fill="${PLATE}"/>
       <image x="${boxX}" y="${boxY}" width="${boxW}" height="${boxH}" preserveAspectRatio="xMidYMid meet" href="${photo.uri}"/>`;
  const y0 = py + ph + 96;
  const bodyTop = y0 + 118;
  return frame(`
  ${pic}
  <text x="80" y="${y0}" font-family="Cormorant Garamond" font-weight="bold" font-style="${species ? 'italic' : 'normal'}" font-size="${size}" fill="${INK}">${esc(rest)}</text>
  <text x="80" y="${y0 + 58}" font-family="BIZ UDMincho" font-size="30" fill="${MID}">${esc([kind, cite].filter(Boolean).join(' · '))}</text>
  ${textLines(fit, 80, bodyTop, lh, `font-family="BIZ UDMincho" font-size="30" fill="${INK}"`)}`);
}

function launchSvgs(byName) {
  const cr = byName['Anthurium crystallinum'], dm = byName["Anthurium 'Dark Mama'"];
  const big = (t, y, size) => `<text x="80" y="${y}" font-family="BIZ UDMincho" font-size="${size || 64}" fill="${INK}">${esc(t)}</text>`;
  const small = (lines, y) => textLines(lines, 80, y, 54, `font-family="BIZ UDMincho" font-size="34" fill="${INK}"`);
  const box = (x, y, w, label, sub, roman) => `<rect x="${x}" y="${y}" width="${w}" height="120" fill="${PLATE}" stroke="${INK}" stroke-width="1"/>
    <text x="${x + w / 2}" y="${y + 58}" text-anchor="middle" font-family="Cormorant Garamond" font-weight="bold" font-style="${roman ? 'normal' : 'italic'}" font-size="40" fill="${INK}">${esc(label)}</text>
    <text x="${x + w / 2}" y="${y + 96}" text-anchor="middle" font-family="BIZ UDMincho" font-size="24" fill="${MID}">${esc(sub)}</text>`;
  const crRec = cr ? topRecord(cr.origins) : null;
  const dmRec = dm ? topRecord(dm.origins) : null;
  return [
    frame(`<text x="80" y="104" font-family="IBM Plex Mono" font-size="26" letter-spacing="3" fill="${MID}">1 / 5</text>
      ${big('誰が、いつ、どこで', 420, 76)}${big('名付けたか。', 520, 76)}
      ${small(['アロイド（アンスリウムなど）の品種の由来を、', '出典つきで記録する図鑑を作りました。', '', '原種は学名データベースと原記載で照合、', '交配種・クローンは作出者と交配式を記録。'], 700)}`),
    frame(`<text x="80" y="104" font-family="IBM Plex Mono" font-size="26" letter-spacing="3" fill="${MID}">2 / 5 · 原種</text>
      <text x="80" y="380" font-family="Cormorant Garamond" font-weight="bold" font-style="italic" font-size="88" fill="${INK}">Anthurium crystallinum</text>
      ${big('Linden & André · 1873', 470, 44)}
      ${small(wrap(crRec ? String(crRec.body || '').replace(/\s+/g, ' ') : '', 26, 8), 600)}`),
    frame(`<text x="80" y="104" font-family="IBM Plex Mono" font-size="26" letter-spacing="3" fill="${MID}">3 / 5 · 交配式</text>
      ${big('親の名前は、書いたとおりに残す。', 260, 44)}
      ${box(80, 380, 420, 'warocqueanum', '原種 · 1878')}
      <text x="${W / 2}" y="460" text-anchor="middle" font-family="Cormorant Garamond" font-size="56" fill="${MID}">×</text>
      ${box(580, 380, 420, 'papillilaminum', '原種 · 1986')}
      <line x1="${W / 2}" y1="520" x2="${W / 2}" y2="640" stroke="${INK}" stroke-width="1"/>
      ${box(290, 640, 500, "'Dark Mama'", 'Hybrid', true)}
      ${small(['同じ名前の親でも、株が違えば別の個体です。', 'ほかの品種のページとはつなげません。'], 900)}`),
    frame(`<text x="80" y="104" font-family="IBM Plex Mono" font-size="26" letter-spacing="3" fill="${MID}">4 / 5 · 説が分かれるとき</text>
      <text x="80" y="330" font-family="Cormorant Garamond" font-weight="bold" font-size="96" fill="${INK}">'Dark Mama'</text>
      ${big('親は 2 つの出典で一致。', 450, 46)}${big('作出者には異説あり。', 520, 46)}
      ${small(wrap(dmRec ? String(dmRec.body || '').replace(/\s+/g, ' ') : '', 26, 7), 640)}`),
    frame(`<text x="80" y="104" font-family="IBM Plex Mono" font-size="26" letter-spacing="3" fill="${MID}">5 / 5</text>
      ${big('あなたの交配を、', 420, 76)}${big('記録に。', 520, 76)}
      ${small(['実生の交配式と播種日を記録すると、', 'あなたの実生のページに残ります。', '', '閲覧は無料。投稿は Google でログインして。'], 700)}`)
  ];
}

// a resized copy first (1080 px wide): an original is ≈5 MB and every deploy fetches each photo (Free plan egress)
async function fetchPhoto(storagePath) {
  const p = String(storagePath).split('/').map(encodeURIComponent).join('/');
  for (const url of [SUPABASE_URL + '/storage/v1/render/image/public/gallery-images/' + p + '?width=1080&height=1350&resize=contain&quality=80',
                     SUPABASE_URL + '/storage/v1/object/public/gallery-images/' + p]) {
    try { const r = await fetch(url); if (r.ok && /^image\//.test(r.headers.get('content-type') || '')) return r; } catch (e) {}
  }
  return null;
}
// the deploy-time copy (scripts/build-photos.js) when there is one: no Supabase traffic at all. resvg reads JPEG
// for certain, so the WebP copy is turned into a JPEG here
const Photos = require('./lib/photos');
let photoManifest = null;
async function localPhotoDataUri(storagePath) {
  if (!photoManifest) photoManifest = Photos.loadManifest();
  const file = Photos.localFile(photoManifest, storagePath, 1080);
  if (!file || !fs.existsSync(file)) return null;
  try {
    const { data, info } = await require('sharp')(file).rotate().jpeg({ quality: 85 }).toBuffer({ resolveWithObject: true });
    return { uri: 'data:image/jpeg;base64,' + data.toString('base64'), w: info.width, h: info.height };
  } catch (e) { return null; }
}
async function photoDataUri(storagePath) {
  if (!storagePath) return null;
  const local = await localPhotoDataUri(storagePath);
  if (local) return local;
  try {
    const r = await fetchPhoto(storagePath);
    if (!r) return null;
    const buf = Buffer.from(await r.arrayBuffer());
    if (buf.length > 12 * 1024 * 1024) return null;
    // the size is needed to draw the photo large and whole; a JPEG copy also keeps resvg on a format it reads
    try {
      const { data, info } = await require('sharp')(buf).rotate().jpeg({ quality: 85 }).toBuffer({ resolveWithObject: true });
      return { uri: 'data:image/jpeg;base64,' + data.toString('base64'), w: info.width, h: info.height };
    } catch (e) {}
    return { uri: 'data:' + ((r.headers.get('content-type') || '').split(';')[0] || (/\.png$/i.test(storagePath) ? 'image/png' : 'image/jpeg')) + ';base64,' + buf.toString('base64') };
  } catch (e) { return null; }
}

async function main() {
  const genera = await getJSON('/rest/v1/genera?select=name,is_visible');
  const visible = new Set(genera.filter(g => g.is_visible !== false).map(g => g.name));
  const rows = await getAll('/rest/v1/cultivars?select=id,cultivar_name,genus,type,origins,parent_a_text,parent_b_text,formula_status,species_qualifier,selected_from_id,tags,locality,ai_status,updated_at&is_private=eq.false&order=genus,cultivar_name,id');
  const images = PhotoParts.sort(await getAll('/rest/v1/cultivar_images?select=cultivar_name,storage_path,display_order,part,created_at&order=display_order,created_at.desc,id.desc'));
  const firstImage = {};
  for (const im of images) if (!firstImage[im.cultivar_name]) firstImage[im.cultivar_name] = im.storage_path;
  fs.mkdirSync(OUT, { recursive: true });
  const fonts = FONTS.filter(f => fs.existsSync(f));
  const render = svg => new Resvg(svg, { fitTo: { mode: 'width', value: W }, font: { fontFiles: fonts, loadSystemFonts: false, defaultFontFamily: 'BIZ UDMincho' } }).render().asPng();
  const byName = {};
  let n = 0;
  for (const c of rows) {
    byName[c.cultivar_name] = c;
    if (!visible.has(c.genus || 'Anthurium')) continue;
    if (c.type === 'seedling' || (c.tags || []).includes('individual') || RecordGate.state(c) !== 'ok' || !RecordGate.listed(c)) continue;
    const photo = await photoDataUri(firstImage[c.cultivar_name]);
    fs.writeFileSync(path.join(OUT, ogSlug(c.genus || 'Anthurium', c.cultivar_name) + '.png'), render(entrySvg(c, photo)));
    n++;
  }
  launchSvgs(byName).forEach((svg, i) => fs.writeFileSync(path.join(OUT, 'launch-' + (i + 1) + '.png'), render(svg)));
  console.log('wrote ' + n + ' Instagram images and 5 launch slides to ' + path.relative(process.cwd(), OUT));
}
main().catch(e => { console.error(e); process.exit(1); });
