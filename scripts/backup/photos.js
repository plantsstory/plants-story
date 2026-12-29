// 12-29: the monthly copy of the photos (docs/backup.md): BACKUP_KEY=… node scripts/backup/photos.js <folder>
// <folder>/files/<bucket>/<path> and <folder>/index.json. Only a photo not there yet is fetched. One that left the site stays 50 days,
// so a mistake can be put right, and a deleted one does not stay for good. 自分だけ plants' photos cannot be read with this key: counted.
'use strict';
const fs = require('fs');
const path = require('path');
const { SUPABASE_URL, SUPABASE_ANON_KEY } = require('../lib/rest');
const KEEP_DAYS = 50;   // looked at once a month: gone from here within about three months of leaving the site

function paths(rows) {
  const s = new Set();
  const add = p => { if (typeof p === 'string' && p) s.add(p); };
  (rows.cultivar_images || []).forEach(r => add(r.storage_path));
  (rows.plant_photos || []).forEach(r => add(r.storage_path));
  (rows.cultivars || []).forEach(c => (Array.isArray(c.origins) ? c.origins : []).forEach(o => { const f = o && o._type === 'formula' && o.formula; if (f) { add(f.motherPhoto); add(f.fatherPhoto); } }));
  return [...s];
}
function place(p) {
  const priv = /^pv:/.test(p), at = priv ? p.slice(3) : p;
  if (/(^|\/)\.\.?(\/|$)|^\/|\\|\0/.test(at) || /^https?:/i.test(at)) throw new Error('an odd path');
  return { bucket: priv ? 'private-images' : 'gallery-images', at };
}
async function run(list, index, deps) {
  const next = {}, n = { added: 0, unread: 0, why: {} }, now = new Set(list);
  list.forEach(place);
  for (const p of Object.keys(index)) {
    if (now.has(p)) { next[p] = {}; continue; }
    const gone = index[p].gone || deps.today;
    if (Date.parse(deps.today) - Date.parse(gone) > KEEP_DAYS * 864e5) { const w = place(p); deps.remove(w.bucket + '/' + w.at); } else next[p] = { gone };
  }
  for (const p of list) {
    if (next[p]) continue;
    const w = place(p), url = SUPABASE_URL + '/storage/v1/object/' + (w.bucket === 'private-images' ? 'authenticated' : 'public') + '/' + w.bucket + '/' + w.at.split('/').map(encodeURIComponent).join('/');
    let b = null, st = 'no answer';
    try {
      const r = await deps.fetch(url, w.bucket === 'private-images' ? { headers: { apikey: SUPABASE_ANON_KEY, Authorization: 'Bearer ' + SUPABASE_ANON_KEY } } : undefined);
      st = r.status;
      if (r.ok && /^image\//.test(r.headers.get('content-type') || '')) b = Buffer.from(await r.arrayBuffer());
    } catch (e) { /* counted, tried again next month */ }
    await deps.wait(200);
    if (!b) { n.unread++; const k = w.bucket + ' ' + st; n.why[k] = (n.why[k] || 0) + 1; continue; }   // never the path: it holds a member's id
    deps.write(w.bucket + '/' + w.at, b); next[p] = {}; n.added++;
  }
  return { index: next, ...n };
}

async function main() {
  const dir = process.argv[2], B = require('./run');
  if (!dir) throw new Error('which folder?');
  const { rows } = await B.copy(B.caller((process.env.BACKUP_KEY || '').trim(), fetch));
  B.sane({ rows });
  const list = paths(rows), file = path.join(dir, 'index.json'), at = f => path.join(dir, 'files', f);
  if (!list.length) throw new Error('no photos read');
  const index = fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf8')) : {};
  const r = await run(list, index, { fetch, today: new Date().toISOString().slice(0, 10), wait: ms => new Promise(f => setTimeout(f, ms)),
    write: (f, b) => { fs.mkdirSync(path.dirname(at(f)), { recursive: true }); fs.writeFileSync(at(f), b); }, remove: f => fs.rmSync(at(f), { force: true }) });
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(file, JSON.stringify(r.index, null, 1));
  console.log('photos: ' + Object.keys(r.index).length + ' kept, ' + r.added + ' new, ' + r.unread + ' could not be read' + (r.unread ? ' (' + Object.keys(r.why).map(k => k + ': ' + r.why[k]).join(', ') + ')' : ''));
}
module.exports = { paths, run };
if (require.main === module) main().catch(e => { console.error('::error::' + e.message); process.exit(1); });
