// 12-29 (owner 「1〜9を全部進める」, 1): the weekly copy of the site's data, run in the owner's private repository (docs/backup.md).
//   BACKUP_KEY=… node scripts/backup/run.js <folder>    → <folder>/<table>.json, <folder>/shape.json, <folder>/about.json
//   BACKUP_KEY=… node scripts/backup/run.js --done <folder>    → tells the site the copy is kept
// The key only opens backup_read / backup_done (SQL 20261229250000). Nothing read is printed: only counts.
'use strict';
const fs = require('fs');
const path = require('path');
const { SUPABASE_URL, SUPABASE_ANON_KEY } = require('../lib/rest');
const PAGE = 500;
const PERSONAL = /^(ip|ip_address|e?mail|email_address|user_agent|phone)$/i;

const caller = (key, doFetch) => async (fn, args) => {
  const r = await doFetch(SUPABASE_URL + '/rest/v1/rpc/' + fn, { method: 'POST', headers: { apikey: SUPABASE_ANON_KEY, Authorization: 'Bearer ' + SUPABASE_ANON_KEY, 'Content-Type': 'application/json' },
    body: JSON.stringify({ p_key: key, ...args }) });
  if (!r.ok) {
    let code = ''; try { code = String(JSON.parse(await r.text()).code || '').replace(/[^A-Z0-9]/g, '').slice(0, 9); } catch (e) { /* no answer to read */ }
    throw new Error(fn + (args && args.p_table ? ' ' + args.p_table : '') + ' → ' + r.status + (code ? ' ' + code : '') + (code === 'P0001' ? ' (the key may be old: make a new one in the admin)' : ''));
  }
  return fn === 'backup_read' ? r.json() : null;
};
// the columns are left out by the database; this takes the same things out of the records inside a column (origins …)
function scrub(v) {
  if (Array.isArray(v)) return v.map(scrub);
  if (!v || typeof v !== 'object') return v;
  return Object.fromEntries(Object.entries(v).filter(([k]) => !PERSONAL.test(k)).map(([k, x]) => [k, scrub(x)]));
}
async function copy(call) {
  const { tables, undecided, shape } = await call('backup_read', {});
  const rows = {};
  for (const t of tables) {
    rows[t] = [];
    for (let at = 0; ; at += PAGE) {
      const part = await call('backup_read', { p_table: t, p_offset: at, p_limit: PAGE });
      rows[t].push(...part.map(scrub));
      if (part.length < PAGE) break;
    }
  }
  return { rows, undecided, shape };
}
function sane(c) {
  for (const t of ['cultivars', 'profiles', 'plants']) if (!(c.rows[t] || []).length) throw new Error('nothing read from ' + t + ': this is not kept as a copy');
}

function save(dir, c) {
  fs.mkdirSync(dir, { recursive: true });
  const counts = {};
  for (const t of Object.keys(c.rows)) { counts[t] = c.rows[t].length; fs.writeFileSync(path.join(dir, t + '.json'), '[\n' + c.rows[t].map(r => JSON.stringify(r)).join(',\n') + '\n]\n'); }
  fs.writeFileSync(path.join(dir, 'shape.json'), JSON.stringify(c.shape, null, 1));
  fs.writeFileSync(path.join(dir, 'about.json'), JSON.stringify({ at: new Date().toISOString(), rows: Object.values(counts).reduce((a, b) => a + b, 0), counts, undecided: c.undecided }, null, 1));
  return counts;
}

async function main() {
  const done = process.argv[2] === '--done', dir = process.argv[done ? 3 : 2], key = process.env.BACKUP_KEY || '';
  if (!dir) throw new Error('which folder?');
  if (key.length < 60) throw new Error('BACKUP_KEY is not set (docs/backup.md)');
  const call = caller(key.trim(), fetch);
  if (done) { await call('backup_done', { p_note: JSON.parse(fs.readFileSync(path.join(dir, 'about.json'), 'utf8')) }); return; }
  const c = await copy(call);
  sane(c);
  const counts = save(dir, c);
  console.log(Object.keys(counts).map(t => t + ' ' + counts[t]).join(', '));
  if (c.undecided.length) console.log('::warning::tables nobody has decided about, not copied: ' + c.undecided.join(', '));
}
module.exports = { caller, copy, scrub, sane, save };
if (require.main === module) main().catch(e => { console.error('::error::' + e.message); process.exit(1); });
