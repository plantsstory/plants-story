// 12-29 (owner 「1〜9を全部進める」, 9): once a month, open every source link of the public records and write the ones that are
// gone to wireframe/data/source-links.json, which the admin page shows (データ点検 and 待っていること). Nothing else is changed.
// Gone = the page itself answers 404 or 410, twice, at least ten minutes apart. A refusal (403), a busy site, a slow one
// or no answer says nothing about the page, so it is only counted. A site whose robots.txt says no is not opened.
// One address at a time per site, three seconds apart. Started by .github/workflows/source-links.yml.
'use strict';
const fs = require('fs');
const path = require('path');
const { getAll, SUPABASE_URL, SUPABASE_ANON_KEY } = require('./lib/rest');
const ROOT = path.join(__dirname, '..', 'wireframe');
const OUT = path.join(ROOT, 'data', 'source-links.json');
const AGENT = 'Mozilla/5.0 (compatible; source-link-check/1.0)';
const GAP = 3000, AGAIN = 10 * 60 * 1000, TIMEOUT = 20000;

// rows: [{id, name, data}] → Map(address → [{id, name}]); only fields that hold an address, never addresses inside a text
function gather(rows) {
  const out = new Map();
  for (const r of rows) {
    (function walk(v, key) {
      if (Array.isArray(v)) v.forEach(x => walk(x, key));
      else if (v && typeof v === 'object') Object.keys(v).forEach(k => walk(v[k], k));
      else if (typeof v === 'string' && /url$|^u$|link/i.test(key || '') && /^https?:\/\/[^\s]+$/i.test(v)) {
        let u; try { u = new URL(v); } catch (e) { return; }
        if (/(^|\.)(aroidorigins\.com|plantsstory\.com|supabase\.co)$/.test(u.hostname)) return;
        u.hash = '';
        const at = out.get(u.href) || out.set(u.href, []).get(u.href);
        if (!at.some(x => x.id === r.id)) at.push({ id: r.id, name: r.name });
      }
    })(r.data, '');
  }
  return out;
}

// the rules for everyone (User-agent: *); the longest rule that fits decides, Allow on a tie
function allowed(robots, target) {
  let mine = false, inHead = false, best = { n: -1, ok: true };
  for (const line of String(robots || '').split(/\r?\n/)) {
    const m = line.replace(/#.*/, '').match(/^\s*([A-Za-z-]+)\s*:\s*(.*?)\s*$/);
    if (!m) continue;
    const k = m[1].toLowerCase(), v = m[2];
    if (k === 'user-agent') { if (!inHead) mine = false; inHead = true; if (v === '*') mine = true; continue; }
    if (k !== 'allow' && k !== 'disallow') continue;
    inHead = false;
    if (!mine || !v) continue;
    const re = new RegExp('^' + v.replace(/[.+?^{}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*').replace(/\$(?!$)/g, '\\$'));
    if (re.test(target) && (v.length > best.n || (v.length === best.n && k === 'allow'))) best = { n: v.length, ok: k === 'allow' };
  }
  return best.ok;
}

async function check(links, deps) {
  const get = u => deps.fetch(u, { redirect: 'follow', signal: AbortSignal.timeout(TIMEOUT), headers: { 'User-Agent': AGENT, Accept: 'text/html,application/pdf,*/*' } });
  const look = async u => { try { const r = await get(u); if (r.body && r.body.cancel) await r.body.cancel().catch(() => {}); return r.status; } catch (e) { return 0; } };
  const sites = new Map(), n = { total: links.size, ok: 0, unsure: 0, refused: 0 }, first = [];
  for (const u of links.keys()) { const o = new URL(u).origin; (sites.get(o) || sites.set(o, []).get(o)).push(u); }
  const queue = [...sites], good = s => s >= 200 && s < 400, goneIs = s => s === 404 || s === 410;
  const worker = async () => {
    for (let s; (s = queue.shift());) {
      let robots = '';
      try { const r = await get(s[0] + '/robots.txt'); if (r.status === 200) robots = await r.text(); } catch (e) { /* no rules read */ }
      for (const u of s[1]) {
        const p = new URL(u);
        if (!allowed(robots, p.pathname + p.search)) { n.refused++; continue; }
        await deps.wait(GAP);
        const st = await look(u);
        if (goneIs(st)) first.push(u); else if (good(st)) n.ok++; else n.unsure++;
      }
    }
  };
  await Promise.all([1, 2, 3, 4, 5, 6].map(worker));
  const gone = [];
  if (first.length) await deps.wait(AGAIN);
  for (const u of [...links.keys()].filter(x => first.includes(x))) {
    await deps.wait(GAP);
    const st = await look(u);
    if (goneIs(st)) gone.push({ url: u, status: st, where: links.get(u) }); else if (good(st)) n.ok++; else n.unsure++;
  }
  return { ...n, gone };
}

// the two small tables have no column called id, which getAll pages by (one row or two a species)
async function small(p) {
  const r = await fetch(SUPABASE_URL + p, { headers: { apikey: SUPABASE_ANON_KEY, Authorization: 'Bearer ' + SUPABASE_ANON_KEY } });
  if (!r.ok) throw new Error('fetch ' + p + ' → ' + r.status);
  return r.json();
}

async function main() {
  const [entries, traits, meanings] = await Promise.all([
    getAll('/rest/v1/cultivars?select=id,cultivar_name,origins&is_private=eq.false&order=id'),
    small('/rest/v1/species_traits?select=cultivar_id,field,url&order=cultivar_id,field'),
    small('/rest/v1/name_meanings?select=cultivar_id,src&order=cultivar_id'),
  ]);
  const name = new Map(entries.map(e => [e.id, String(e.cultivar_name).replace(' [Seedling]', '')]));
  const types = JSON.parse(fs.readFileSync(path.join(ROOT, 'data', 'type-specimens.json'), 'utf8'));
  const rows = entries.map(e => ({ id: e.id, data: e.origins }))
    .concat(traits.map(t => ({ id: t.cultivar_id, data: { url: t.url } })), meanings.map(m => ({ id: m.cultivar_id, data: m.src })),
      Object.keys(types).filter(k => /^\d+$/.test(k)).map(k => ({ id: +k, data: types[k] })))
    .filter(r => name.has(r.id)).map(r => ({ ...r, name: name.get(r.id) }));
  const links = gather(rows);
  if (!links.size) throw new Error('no links read');
  const r = await check(links, { fetch, wait: ms => new Promise(f => setTimeout(f, ms)) });
  let was = {}; try { was = JSON.parse(fs.readFileSync(OUT, 'utf8')); } catch (e) { /* the first run */ }
  const today = new Date().toISOString().slice(0, 10), since = new Map((was.gone || []).map(x => [x.url, x.since]));
  r.gone.forEach(x => { x.since = since.get(x.url) || today; });
  fs.writeFileSync(OUT, JSON.stringify({ checked: today, ...r }, null, 1) + '\n');
  console.log('source links: ' + r.total + ' — open ' + r.ok + ', gone ' + r.gone.length + ', could not tell ' + r.unsure + ', site asks not to ' + r.refused);
  r.gone.forEach(x => console.log('  ' + x.status + ' ' + x.url + ' — ' + x.where.map(w => w.name).join(', ')));
}

module.exports = { gather, allowed, check };
if (require.main === module) main().catch(e => { console.error(e.message); process.exit(1); });
