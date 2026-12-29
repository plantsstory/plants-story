// The archive's state in one line (latest change to entries and photos). The deploy workflow compares it with the
// one the live site was built from and skips a scheduled rebuild when nothing changed (board 9, T116: share cards
// for new entries within 30 minutes instead of the next 03:00).
// Usage: node scripts/build-stamp.js            → prints the current stamp
//        node scripts/build-stamp.js --write    → also writes wireframe/data/build-stamp.txt
const fs = require('fs');
const path = require('path');
const SUPABASE_URL = 'https://jpgbehsrglsiwijglhjo.supabase.co';
const SUPABASE_ANON_KEY = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImpwZ2JlaHNyZ2xzaXdpamdsaGpvIiwicm9sZSI6ImFub24iLCJpYXQiOjE3NzMzMzQwNzAsImV4cCI6MjA4ODkxMDA3MH0.Up-z0b60_81GoLBpzoXZI01mPBSbvUS7t5MbrEWXkXA';
async function latest(table, col) {
  const r = await fetch(SUPABASE_URL + '/rest/v1/' + table + '?select=' + col + '&order=' + col + '.desc.nullslast&limit=1', {
    headers: { apikey: SUPABASE_ANON_KEY, Authorization: 'Bearer ' + SUPABASE_ANON_KEY },
  });
  if (!r.ok) throw new Error(table + ' ' + r.status);
  const j = await r.json();
  return (j[0] && j[0][col]) || '';
}
(async () => {
  const count = table => fetch(SUPABASE_URL + '/rest/v1/' + table + '?select=id', { method: 'HEAD', headers: { apikey: SUPABASE_ANON_KEY, Authorization: 'Bearer ' + SUPABASE_ANON_KEY, Prefer: 'count=exact' } })
    .then(r => (r.headers.get('content-range') || '').split('/')[1] || '');
  const [c, i, n, m, w] = await Promise.all([
    // changed_at moves on every edit (origins, votes, verification); updated_at until that column exists
    latest('cultivars', 'changed_at').catch(() => latest('cultivars', 'updated_at')),
    latest('cultivar_images', 'created_at'),
    count('cultivars'),
    // a removed photo changes no date, only the count: the next scheduled run then drops its copy from Pages
    count('cultivar_images'),
    // 名前の意味 published, changed or taken back in the admin (12-24): the site's file is written at the deploy
    Promise.all([latest('name_meanings', 'updated_at'), fetch(SUPABASE_URL + '/rest/v1/name_meanings?select=cultivar_id', { method: 'HEAD', headers: { apikey: SUPABASE_ANON_KEY, Authorization: 'Bearer ' + SUPABASE_ANON_KEY, Prefer: 'count=exact' } })
      .then(r => (r.headers.get('content-range') || '').split('/')[1] || '')]).then(x => x.join('/')).catch(() => ''),
  ]);
  // 12-29: the public plants (name, 個体名, owner, cover), whose pages for sharing are made at the deploy
  const s = await fetch(SUPABASE_URL + '/rest/v1/rpc/share_plants', { method: 'POST', body: '{}', headers: { apikey: SUPABASE_ANON_KEY, Authorization: 'Bearer ' + SUPABASE_ANON_KEY, 'Content-Type': 'application/json' } })
    .then(async r => (r.ok ? require('crypto').createHash('sha1').update(await r.text()).digest('hex').slice(0, 12) : '')).catch(() => '');
  const stamp = [c, i, n, m, w, s].join('|');
  if (process.argv.includes('--write')) fs.writeFileSync(path.join(__dirname, '..', 'wireframe', 'data', 'build-stamp.txt'), stamp + '\n');
  process.stdout.write(stamp);
})().catch(e => { console.error(e.message); process.exit(1); });
