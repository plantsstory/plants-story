// points2.json + sizes.json → species-maps.json (what the pages show; no coordinates in it)
const fs = require('fs'), P = JSON.parse(fs.readFileSync('points2.json')).filter(e => e.q !== 'doubt'), SZ = JSON.parse(fs.readFileSync('sizes.json'));
const q = (a, p) => { a = a.slice().sort((x, y) => x - y); const i = (a.length - 1) * p, l = Math.floor(i); return a[l] + ((a[l + 1] ?? a[l]) - a[l]) * (i - l); };
const rng = a => a.length >= 10 ? [q(a, .1), q(a, .9)] : [Math.min(...a), Math.max(...a)], R = (a, n) => a.map(x => Math.round(x / n) * n);
const code = s => (s.match(/\(([^)]+)\)\s*$/) || [0, s])[1];
// 12 months: the average of the places (one per ~11 km square, so a much-visited place does not weigh more)
const MM = ['01','02','03','04','05','06','07','08','09','10','11','12'], MV = {}; for (const v of ['pr', 'tas', 'tasmin', 'tasmax']) MV[v] = MM.map(m => JSON.parse(fs.readFileSync('c_' + v + '_' + m + '.json')));
const avg = a => a.reduce((x, y) => x + y, 0) / a.length;
const corr = (a, b) => { const x = avg(a), y = avg(b); let n = 0, p = 0, q = 0; a.forEach((u, i) => { n += (u - x) * (b[i] - y); p += (u - x) ** 2; q += (b[i] - y) ** 2; }); return n / Math.sqrt(p * q || 1); };
function months(v) {
  const cell = {}; v.forEach(e => (cell[e.lat.toFixed(1) + ',' + e.lon.toFixed(1)] = cell[e.lat.toFixed(1) + ',' + e.lon.toFixed(1)] || new Set()).add(e.lat + ',' + e.lon));
  const at = k => Object.values(cell).map(s => MM.map((_, i) => avg([...s].map(p => MV[k][i][p])))), mean = a => MM.map((_, i) => avg(a.map(r => r[i]))), pr = at('pr'), r = mean(pr);
  const o = { k: pr.length, r: r.map(x => Math.round(x / 5) * 5), t10: mean(at('tas')).map(x => Math.round(x * 10)), lo: mean(at('tasmin')).map(Math.round), hi: mean(at('tasmax')).map(Math.round) };
  const off = pr.filter(x => corr(x, r) < 0).length / pr.length; if (process.env.SHOW && off) console.log('off', off.toFixed(2), 'of', pr.length, v[0].sp, v[0].adm); if (off >= 0.2) o.mx = 1;   // wet and dry months differ from place to place: the average flattens them
  return o;
}
function sum(g, min) {
  const v = g.filter(e => e.h === true && e.bio1 != null), y = g.map(e => e.year).filter(Boolean), o = { n: g.length }; if (y.length) o.y = [Math.min(...y), Math.max(...y)];
  if (v.length < min) return o; if (v.length < 3 && v.length < g.length) o.u = v.length;   // the climate rests on fewer collections than the map: the page says so
  const e = rng(v.map(x => x.label)); if (e[1] - e[0] > 2000) { o.wide = 1; return o; }
  o.e = R(e, 10); o.t = R(rng(v.map(x => x.bio1)), 1); o.lo = R(rng(v.map(x => x.bio6)), 1)[0]; o.hi = R(rng(v.map(x => x.bio5)), 1)[1]; o.r = R(rng(v.map(x => x.bio12)), 100); if (v.length >= 10) o.mid = 1; o.m = months(v); return o;
}
const out = { made: process.env.MADE || new Date(Date.now() + 9 * 3600e3).toISOString().slice(0, 10), sp: {}, c: {}, all: { size: SZ.all, n: P.length, s: new Set(P.map(e => e.id)).size } };
for (const id of [...new Set(P.map(e => e.id))].sort((a, b) => a - b)) if (SZ[id]) { const g = P.filter(e => e.id === id); out.sp[id] = { size: SZ[id], ...sum(g, 1), inst: [...new Set(g.flatMap(e => e.inst.map(code)))].sort() }; }
// known only from the words of the paper (described.json): the ring, those words, and no climate
for (const x of require('./described.json')) { const s = JSON.parse(fs.readFileSync('species.json')).find(s => s.name === x.name); if (s && !out.sp[s.id] && SZ[s.id]) { const { name, lat, lon, country, label, ...d } = x; out.sp[s.id] = { size: SZ[s.id], n: 0, d }; } }
// the countries whose /climate/ page has a climate for the species, most places first (the link from the species' page)
const path = require('path'), CD = path.join(__dirname, '..', '..', 'wireframe', 'data', 'climate'), NM = JSON.parse(fs.readFileSync('species.json')), CL = {};
fs.readdirSync(CD).filter(f => f !== 'all.json').sort().forEach(f => { const d = JSON.parse(fs.readFileSync(path.join(CD, f))), n = {}; d.cells.forEach(c => { if (c[5]) for (let i = 0; i < c[6].length; i += 2) n[d.names[c[6][i]]] = (n[d.names[c[6][i]]] || 0) + 1; }); for (const k in n) (CL[k] = CL[k] || []).push([d.slug, n[k]]); });
NM.forEach(s => { const a = CL[s.name.replace('Anthurium ', '')]; if (a && out.sp[s.id]) out.sp[s.id].cl = a.sort((x, y) => y[1] - x[1]).map(x => x[0]); });
const ids = g => { const c = {}; g.forEach(e => c[e.id] = (c[e.id] || 0) + 1); return Object.keys(c).sort((a, b) => c[b] - c[a]).map(Number); };
for (const c of new Set(P.map(e => e.country))) { const g = P.filter(e => e.country === c), k = c.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '-'); if (!SZ[k]) continue;
  const by = {}; g.forEach(e => (by[e.adm] = by[e.adm] || []).push(e)); out.c[c] = { slug: k, size: SZ[k], ...sum(g, 3), m: undefined, inst: [...new Set(g.flatMap(e => e.inst.map(code)))].sort(), rows: Object.entries(by).sort((a, b) => b[1].length - a[1].length || a[0].localeCompare(b[0])).map(([n, x]) => ({ a: n, j: x[0].admJa || n, ...sum(x, 1), s: ids(x) })) }; }
fs.writeFileSync('species-maps.json', JSON.stringify(out)); console.log(Buffer.byteLength(JSON.stringify(out)), Object.keys(out.sp).length, Object.keys(out.c));
for (const c in out.c) { console.log(c, JSON.stringify({ ...out.c[c], rows: 0, inst: out.c[c].inst.length })); out.c[c].rows.slice(0, 25).forEach(r => console.log('   ', JSON.stringify(r))); }
