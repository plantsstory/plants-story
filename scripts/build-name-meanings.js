// 名前の意味 (12-24): writes wireframe/data/name-meanings.json from the ones the owner has published (name_meanings,
// status approved; the drafts of the AI are not readable here). The page and generate-static-pages.js read the file.
// The file in the repository stays as it is when the table cannot be read or is empty, so a deploy never loses them.
// Usage: node scripts/build-name-meanings.js
const fs = require('fs');
const path = require('path');
const URL_ = 'https://jpgbehsrglsiwijglhjo.supabase.co';
const KEY = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImpwZ2JlaHNyZ2xzaXdpamdsaGpvIiwicm9sZSI6ImFub24iLCJpYXQiOjE3NzMzMzQwNzAsImV4cCI6MjA4ODkxMDA3MH0.Up-z0b60_81GoLBpzoXZI01mPBSbvUS7t5MbrEWXkXA';
const FILE = path.join(__dirname, '..', 'wireframe', 'data', 'name-meanings.json');

const okSrc = s => s && typeof s.q === 'string' && typeof s.t === 'string' && /^https?:\/\/\S+$/i.test(s.u || '');
function fileOf(rows) {
  const out = {};
  for (const r of rows) {
    if (!r || r.status !== 'approved' || !r.name || !r.ja || !r.en || !Array.isArray(r.src) || !r.src.length || !r.src.every(okSrc)) continue;
    out[r.cultivar_id] = { n: r.name, ja: r.ja, en: r.en, src: r.src.map(s => ({ q: s.q, t: s.t, u: s.u })) };
  }
  return out;
}
const textOf = o => '{\n' + Object.keys(o).sort((a, b) => a - b).map(i => JSON.stringify(i) + ': ' + JSON.stringify(o[i])).join(',\n') + '\n}\n';

async function main() {
  const r = await fetch(URL_ + '/rest/v1/name_meanings?select=cultivar_id,name,ja,en,src,status&status=eq.approved&order=cultivar_id&limit=1000', { headers: { apikey: KEY, Authorization: 'Bearer ' + KEY } });
  if (!r.ok) throw new Error('name_meanings ' + r.status);
  const o = fileOf(await r.json()), n = Object.keys(o).length;
  if (!n) throw new Error('no published meaning');
  fs.writeFileSync(FILE, textOf(o));
  console.log('name meanings: ' + n);
}
if (require.main === module) main().catch(e => { console.warn('kept the file as it is: ' + e.message); });
module.exports = { fileOf, textOf };
