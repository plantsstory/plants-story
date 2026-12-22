// One row per collection event: where it is, and how far the position can be trusted.
const fs = require('fs');
const parse = t => { const R = []; let r = [''], q = false; for (let i = 0; i < t.length; i++) { const c = t[i]; if (q) { if (c === '"') { if (t[i + 1] === '"') { r[r.length - 1] += '"'; i++; } else q = false; } else r[r.length - 1] += c; } else if (c === '"') q = true; else if (c === ',') r.push(''); else if (c === '\n') { R.push(r); r = ['']; } else if (c !== '\r') r[r.length - 1] += c; } if (r.length > 1) R.push(r); const h = R.shift(); return R.map(x => Object.fromEntries(h.map((k, i) => [k, x[i]]))); };
const rows = parse(fs.readFileSync('clean.csv', 'utf8')), raw = new Map(JSON.parse(fs.readFileSync('out.json', 'utf8')).records.map(r => [String(r.key), r]));
const adm = JSON.parse(fs.readFileSync('cache/ne_10m_admin_1_states_provinces.json', 'utf8')).features;
const inR = (p, R) => { let c = false; for (let i = 0, j = R.length - 1; i < R.length; j = i++) { const [a, b] = R[i], [d, e] = R[j]; if ((b > p[1]) !== (e > p[1]) && p[0] < (d - a) * (p[1] - b) / (e - b) + a) c = !c; } return c; };
const inP = (p, g) => (g.type === 'Polygon' ? [g.coordinates] : g.coordinates).some(P => inR(p, P[0]) && !P.slice(1).some(h => inR(p, h)));
const at = (x, y) => { const f = adm.find(f => inP([x, y], f.geometry)); return f ? f.properties.name : null; };
const N = s => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/departamento (de|del)|provincia de|department|province|comarca|[^a-z ]/g, '').replace(/\s+/g, ' ').trim();
const same = (a, b) => { a = N(a); b = N(b); if (!a || !b) return null; const k = s => s.replace('kuna yala', 'san blas').replace('guna yala', 'san blas'); a = k(a); b = k(b); return a === b || a.includes(b) || b.includes(a); };
const free = x => /publicdomain|licenses\/by\/4/.test(x.license || ''); const ev = new Map();
for (const r of rows) { if (r.exclude) continue; const x = raw.get(r.key), e = ev.get(r.event) || { sp: r.species, spec: false, lat: x.lat, lon: x.lon, dem: x.elev_dem, label: null, state: null, year: r.year, unc: null }; if (r.basis === 'PRESERVED_SPECIMEN') { e.spec = true; if (free(x)) { if (!e.free) { e.lat = x.lat; e.lon = x.lon; e.dem = x.elev_dem; } e.free = true; e.ds = [...new Set([...(e.ds || []), x.inst])]; } } if (e.label == null && x.elev_label != null) e.label = x.elev_label; if (!e.state && x.state) e.state = x.state; if (x.unc != null) e.unc = Math.max(e.unc || 0, x.unc); ev.set(r.event, e); }
const out = [], mism = [];
for (const e of ev.values()) {
  e.on = at(e.lon, e.lat);
  // a point within ~5 km of the department it names is taken as inside it (rounded coordinates, 1:10m outlines)
  let ok = same(e.state, e.on);
  if (ok !== true && e.state) for (const [dx, dy] of [[.05, 0], [-.05, 0], [0, .05], [0, -.05]]) if (same(e.state, at(e.lon + dx, e.lat + dy)) === true) { ok = true; break; }
  const h = e.label != null && e.dem != null ? Math.abs(e.label - e.dem) <= 300 : null;
  e.q = !e.spec ? 'obs' : (ok === false || h === false || (!e.on && ok !== true)) ? 'doubt' : (ok && h) ? 'sure' : 'part';
  if (ok !== true) mism.push([e.sp, e.spec ? 'spec' : 'obs', 'label:' + e.state, 'on map:' + e.on, e.lat.toFixed(2), e.lon.toFixed(2)].join(' | '));
  out.push(e);
}
fs.writeFileSync('points-site.json', JSON.stringify(out));
const c = {}; out.forEach(e => { c[e.sp] = c[e.sp] || {}; c[e.sp][e.q] = (c[e.sp][e.q] || 0) + 1; }); console.log(c); console.log(mism.join('\n')); console.log('bbox', Math.min(...out.map(e => e.lon)), Math.max(...out.map(e => e.lon)), Math.min(...out.map(e => e.lat)), Math.max(...out.map(e => e.lat)));

const L={};out.filter(e=>e.q==='sure'||e.q==='part').forEach(e=>{const k=L[e.sp]=L[e.sp]||{free:0,ncOnly:0};e.free?k.free++:k.ncOnly++;});console.log('green by licence',L);