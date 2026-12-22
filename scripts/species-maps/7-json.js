// points2.json + sizes.json → species-maps.json (what the pages show; no coordinates in it)
const fs = require('fs'), P = JSON.parse(fs.readFileSync('points2.json')).filter(e => e.q !== 'doubt'), SZ = JSON.parse(fs.readFileSync('sizes.json'));
const q = (a, p) => { a = a.slice().sort((x, y) => x - y); const i = (a.length - 1) * p, l = Math.floor(i); return a[l] + ((a[l + 1] ?? a[l]) - a[l]) * (i - l); };
const rng = a => a.length >= 10 ? [q(a, .1), q(a, .9)] : [Math.min(...a), Math.max(...a)], R = (a, n) => a.map(x => Math.round(x / n) * n), rain = e => e.bio12 === 65535 ? 6553.5 : e.bio12;
const code = s => (s.match(/\(([^)]+)\)\s*$/) || [0, s])[1];
function sum(g, min) {
  const v = g.filter(e => e.h === true && e.bio1 != null), y = g.map(e => e.year).filter(Boolean), o = { n: g.length }; if (y.length) o.y = [Math.min(...y), Math.max(...y)];
  if (v.length < min) return o; const e = rng(v.map(x => x.label)); if (e[1] - e[0] > 2000) { o.wide = 1; return o; }
  o.e = R(e, 10); o.t = R(rng(v.map(x => x.bio1)), 1); o.lo = R(rng(v.map(x => x.bio6)), 1)[0]; o.hi = R(rng(v.map(x => x.bio5)), 1)[1]; o.r = R(rng(v.map(rain)), 100); if (o.r[1] >= 6500) { o.r = [Math.min(o.r[0], 6500), 6500]; o.over = 1; } if (v.length >= 10) o.mid = 1; return o;
}
const out = { made: '2026-12-22', sp: {}, c: {}, all: { size: SZ.all, n: P.length, s: new Set(P.map(e => e.id)).size } };
for (const id of [...new Set(P.map(e => e.id))].sort((a, b) => a - b)) if (SZ[id]) { const g = P.filter(e => e.id === id); out.sp[id] = { size: SZ[id], ...sum(g, 3), inst: [...new Set(g.flatMap(e => e.inst.map(code)))].sort() }; }
const ids = g => { const c = {}; g.forEach(e => c[e.id] = (c[e.id] || 0) + 1); return Object.keys(c).sort((a, b) => c[b] - c[a]).map(Number); };
for (const c of new Set(P.map(e => e.country))) { const g = P.filter(e => e.country === c), k = c.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '-'); if (!SZ[k]) continue;
  const by = {}; g.forEach(e => (by[e.adm] = by[e.adm] || []).push(e)); out.c[c] = { slug: k, size: SZ[k], ...sum(g, 3), inst: [...new Set(g.flatMap(e => e.inst.map(code)))].sort(), rows: Object.entries(by).sort((a, b) => b[1].length - a[1].length || a[0].localeCompare(b[0])).map(([n, x]) => ({ a: n, j: x[0].admJa || n, ...sum(x, 1), s: ids(x) })) }; }
fs.writeFileSync('species-maps.json', JSON.stringify(out)); console.log(Buffer.byteLength(JSON.stringify(out)), Object.keys(out.sp).length, Object.keys(out.c));
for (const c in out.c) { console.log(c, JSON.stringify({ ...out.c[c], rows: 0, inst: out.c[c].inst.length })); out.c[c].rows.slice(0, 25).forEach(r => console.log('   ', JSON.stringify(r))); }
