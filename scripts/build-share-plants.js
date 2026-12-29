// 12-29 (owner 「1〜9を全部進める」, 2): wireframe/plant/<id>/index.html for every public plant, so a /plant/<id>/ sent on LINE
// or X shows the plant's name and photo (those readers run no script, and 404.html names nothing).
// A light page: the title, one photo, then the same hand-over to the app as 404.html. Not for search engines.
// The photo is a copy beside the page. One already on the live site is taken from there, so an original is read from
// Supabase only when the cover changes. A plant made private, hidden or deleted has no page or copy after the next deploy.
// Never blocks a deploy: without this step the addresses work as before, with no card.
'use strict';
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const P = require('./lib/photos');
const { SUPABASE_URL, SUPABASE_ANON_KEY } = require('./lib/rest');
const ROOT = path.join(__dirname, '..', 'wireframe');
const SITE = 'https://aroidorigins.com';
const VERSION = 'v1';   // change to remake every picture
const PAPER = '#F4F1EA';
const HOP = fs.readFileSync(path.join(ROOT, '404.html'), 'utf8').match(/<script>[\s\S]*?<\/script>/)[0];
const DEFAULT_IMAGE = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8').match(/property="og:image" content="([^"]+)"/)[1];

const esc = s => String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
// the 個体名 without the quotes typed around it (plants.js bareName)
function bareName(v) {
  const Q = '[\'‘’＇"“”]';
  let s = String(v || '').trim().replace(new RegExp('^' + Q + '+'), '');
  if (!new RegExp(Q).test(s.slice(0, -1))) s = s.replace(new RegExp(Q + '+$'), '');
  return s.trim();
}

// p: a row of share_plants(); file: its picture beside the page, '' = none
function page(p, file) {
  const nick = bareName(p.nick), owner = String(p.owner || '').trim();
  const title = p.name + (nick ? " '" + nick + "'" : '') + ' – ' + (owner ? owner + ' さんの株' : '株のページ');
  const text = owner ? owner + ' さんが育てている ' + p.name + ' の記録。' : p.name + ' の記録。';
  const url = SITE + '/plant/' + p.id + '/', image = file ? url + file : DEFAULT_IMAGE;
  return `<!DOCTYPE html>
<html lang="ja">
<head>
  <meta charset="utf-8">
  <title>${esc(title)} | Aroid Origins</title>
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <meta name="robots" content="noindex">
  <meta name="description" content="${esc(text)}">
  <meta property="og:type" content="article">
  <meta property="og:site_name" content="Aroid Origins">
  <meta property="og:title" content="${esc(title)}">
  <meta property="og:description" content="${esc(text)}">
  <meta property="og:url" content="${url}">
  <meta property="og:image" content="${esc(image)}">
  <meta property="og:image:width" content="1200">
  <meta property="og:image:height" content="630">
  <meta name="twitter:card" content="summary_large_image">
  <meta name="twitter:title" content="${esc(title)}">
  <meta name="twitter:description" content="${esc(text)}">
  <meta name="twitter:image" content="${esc(image)}">
  ${HOP}
</head>
<body></body>
</html>
`;
}

const pictureName = cover => crypto.createHash('sha1').update(VERSION + ':' + cover).digest('hex').slice(0, 12) + '.jpg';
async function read(url, doFetch, headers) {
  try {
    const r = await doFetch(url, headers ? { headers } : undefined);
    return r.ok && /^image\//.test(r.headers.get('content-type') || '') ? Buffer.from(await r.arrayBuffer()) : null;
  } catch (e) { return null; }
}
// the whole photo on the site's paper, 1200 × 630 (sharp leaves out what the camera wrote, the place included)
const shape = buf => require('sharp')(buf).rotate().resize({ width: 1200, height: 630, fit: 'contain', background: PAPER })
  .flatten({ background: PAPER }).jpeg({ quality: 80 }).toBuffer();

async function pictureOf(p, file, deps) {
  const live = await read(SITE + '/plant/' + p.id + '/' + file, deps.fetch);
  if (live) return live;
  let orig;
  if (/^pv:/.test(p.cover)) {   // a photo not in the 図鑑: anyone may read it while its plant is public (20261221010000)
    orig = await read(SUPABASE_URL + '/storage/v1/object/authenticated/private-images/' + p.cover.slice(3).split('/').map(encodeURIComponent).join('/'), deps.fetch,
      { apikey: SUPABASE_ANON_KEY, Authorization: 'Bearer ' + SUPABASE_ANON_KEY });
  } else {
    orig = deps.local(p.cover) || await read(SUPABASE_URL + '/storage/v1/object/public/gallery-images/' + p.cover.split('/').map(encodeURIComponent).join('/'), deps.fetch);
  }
  return orig ? deps.shape(orig) : null;
}

async function run(rows, deps) {
  const n = { pages: 0, pictures: 0 }, queue = rows.filter(p => p && /^\d+$/.test(String(p.id)) && p.name);
  const worker = async () => {
    for (let p; (p = queue.shift());) {
      const file = p.cover ? pictureName(p.cover) : '';
      let pic = null;
      if (file) try { pic = await pictureOf(p, file, deps); } catch (e) { /* the page stands without its photo */ }
      if (pic) { deps.write(p.id + '/' + file, pic); n.pictures++; }
      deps.write(p.id + '/index.html', page(p, pic ? file : '')); n.pages++;
    }
  };
  await Promise.all([1, 2, 3, 4].map(worker));
  return n;
}

async function main() {
  const r = await fetch(SUPABASE_URL + '/rest/v1/rpc/share_plants', { method: 'POST', body: '{}', headers: { apikey: SUPABASE_ANON_KEY, Authorization: 'Bearer ' + SUPABASE_ANON_KEY, 'Content-Type': 'application/json' } });
  if (!r.ok) throw new Error('share_plants → ' + r.status);
  const rows = await r.json(), manifest = P.loadManifest(), out = path.join(ROOT, 'plant');
  fs.rmSync(out, { recursive: true, force: true });
  const n = await run(rows, {
    fetch, shape,
    local: cover => { const f = P.localFile(manifest, cover, 1200); return f && fs.existsSync(f) ? fs.readFileSync(f) : null; },
    write: (f, b) => { fs.mkdirSync(path.join(out, path.dirname(f)), { recursive: true }); fs.writeFileSync(path.join(out, f), b); },
  });
  console.log('plant pages for sharing: ' + n.pages + ' of ' + rows.length + ' public plants, ' + n.pictures + ' with a photo');
}

module.exports = { page, run, shape, pictureName };
if (require.main === module) main().catch(e => { console.log('::warning::plant pages for sharing not made (' + e.message + '); the addresses work without a card'); });
