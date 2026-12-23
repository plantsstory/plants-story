// every specimen of the 28 species → one row per collecting event, with how far its place can be trusted
const fs = require('fs'), R = JSON.parse(fs.readFileSync('rec.json', 'utf8')), S = JSON.parse(fs.readFileSync('species.json', 'utf8')), dem = JSON.parse(fs.readFileSync('s_dem.json'));
const V = {}; for (const v of ['bio1', 'bio5', 'bio6', 'bio12', 'bio14']) if (fs.existsSync(`s_${v}.json`)) V[v] = JSON.parse(fs.readFileSync(`s_${v}.json`));
const adm = JSON.parse(fs.readFileSync('ne/ne_10m_admin_1_states_provinces.json', 'utf8')).features; adm.forEach(f => { let a = 1e9, b = 1e9, c = -1e9, d = -1e9; (function w(x) { if (typeof x[0] === 'number') { a = Math.min(a, x[0]); c = Math.max(c, x[0]); b = Math.min(b, x[1]); d = Math.max(d, x[1]); } else x.forEach(w); })(f.geometry.coordinates); f.bb = [a, b, c, d]; });
const inR = (p, R) => { let c = false; for (let i = 0, j = R.length - 1; i < R.length; j = i++) { const [a, b] = R[i], [d, e] = R[j]; if ((b > p[1]) !== (e > p[1]) && p[0] < (d - a) * (p[1] - b) / (e - b) + a) c = !c; } return c; };
const inP = (p, g) => (g.type === 'Polygon' ? [g.coordinates] : g.coordinates).some(P => inR(p, P[0]) && !P.slice(1).some(h => inR(p, h)));
const at = (x, y) => adm.find(f => x >= f.bb[0] && x <= f.bb[2] && y >= f.bb[1] && y <= f.bb[3] && inP([x, y], f.geometry));
const N = s => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/departamento (de|del)|estado (de|do)|provincia de|department|province|comarca|region|[^a-z ]/g, ' ').replace(/\s+/g, ' ').trim().replace(/(kuna|guna) yala/, 'san blas').replace(/^santo domingo.*/, 'pichincha').replace(/^santa elena$/, 'guayas').replace(/^orellana$/, 'napo');
const same = (a, b) => { a = N(a); b = N(b); if (!a || !b) return null; return a === b || a.includes(b) || b.includes(a); };
const num = t => { const m = String(t == null ? '' : t).match(/-?\d+(\.\d+)?/); return m ? +m[0] : null; };
const dec = x => (String(x).split('.')[1] || '').length;
const CULT = /\bcultiv|\bcult\.|greenhouse|glasshouse|invernadero|jard[ií]n bot[aá]nico|botanical garden|botanic garden|cultivad|living collection|grown at/i;
const { sameCollector, collectors, numberOf } = require('./plan.js'), byNum = {};
const free = x => /publicdomain|licenses\/by\/4/.test(x.license || ''), drop = {}, ev = new Map(), D = (s, k) => { (drop[s] = drop[s] || {})[k] = (drop[s][k] || 0) + 1; };
for (const r of R) {
  const n = S.find(s => s.id === r.id).name.replace('Anthurium ', '');
  if (r.em && /introduc|manag|cultiv/i.test(typeof r.em === 'string' ? r.em : JSON.stringify(r.em)) || CULT.test(r.loc)) { D(n, 'cultivated'); continue; }
  if ((r.unc || 0) > 5000) { D(n, 'unc>5km'); continue; }
  if (dec(r.lat) <= 1 && dec(r.lon) <= 1) { D(n, 'rounded'); continue; }
  if ((r.issues || []).some(i => /COUNTRY_COORDINATE_MISMATCH|ZERO_COORDINATE|PRESUMED_|COORDINATE_INVALID/.test(i))) { D(n, 'issue'); continue; }
  if (!free(r)) { D(n, 'licence NC'); continue; }
  // one collection = the same number by the same people, however the sheet writes their names (12-23: 'Thomas B. Croat' and 'Croat, T.B.' counted twice)
  const no = numberOf(r.num), who = collectors(r.rec), L = no && who.length ? byNum[r.id + '|' + no] = byNum[r.id + '|' + no] || [] : null, hit = L && L.find(g => (!g.year || !r.year || g.year === r.year) && sameCollector(g.who, who));
  if (hit) { hit.who = [...new Set(hit.who.concat(who))]; hit.year = hit.year || r.year; }
  const k = hit ? hit.k : r.id + '|' + (L ? no + '|' + L.length : r.lat.toFixed(2) + ',' + r.lon.toFixed(2) + ',' + r.year); if (L && !hit) L.push({ k, who, year: r.year });
  const id = r.lat + ',' + r.lon, e = ev.get(k) || { id: r.id, sp: n, lat: r.lat, lon: r.lon, cc: r.cc, dem: dem[id], label: null, state: null, year: null, inst: [] };
  if (e.label == null) { const l = num(r.label); if (l != null && l >= 0 && l < 5000) e.label = l; } if (!e.state) e.state = r.state; if (!e.year) e.year = r.year; if (r.inst && !e.inst.includes(r.inst)) e.inst.push(r.inst); if (r.dsn || r.ds) e.ds = r.ds; if (r.type) e.type = r.type;
  if (ev.has(k) && (e.lat !== r.lat || e.lon !== r.lon)) (e.alt = e.alt || []).push({ lat: r.lat, lon: r.lon, dem: dem[id] });   // another sheet of it with another position: used when the first one cannot be checked
  if (!ev.has(k)) for (const v in V) e[v] = V[v][id];   // the climate of the place on the map: the first sheet's, like lat/lon/dem (12-23: a later sheet with other coordinates overwrote it)
  ev.set(k, e);
}
// only the countries of the range recorded in the archive (POWO); a specimen elsewhere is grown or another species
const ISL = { 'Netherlands Antilles': ['Curaçao', 'Bonaire', 'Aruba', 'Sint Maarten', 'Netherlands'], 'Trinidad-Tobago': ['Trinidad and Tobago'], 'Windward Is.': ['Saint Lucia', 'Grenada', 'Saint Vincent and the Grenadines', 'Martinique', 'France', 'Dominica', 'Barbados'], 'Venezuelan Antilles': ['Venezuela'], 'Leeward Is.': ['Antigua and Barbuda', 'Saint Kitts and Nevis', 'Montserrat', 'Anguilla', 'Guadeloupe', 'France', 'Saint Martin', 'Sint Maarten', 'United States Virgin Islands', 'British Virgin Islands'], 'Brazil North': ['Brazil'], 'Brazil Northeast': ['Brazil'], 'Mexico Southeast': ['Mexico'], 'Mexico Oaxaca': ['Mexico'] };
const RANGE = e => { const h = S.find(s => s.id === e.id).hab; return h.split(/,\s*/).some(x => (ISL[x] || [/^(Mexico|Brazil) /.test(x) ? x.split(' ')[0] : x]).includes(e.country)); };
const out = [];
const judge = e => {
  let f = at(e.lon, e.lat), ok = f ? same(e.state, f.properties.name) : null, near = null;
  if (ok !== true || !f) for (const [dx, dy] of [[.05, 0], [-.05, 0], [0, .05], [0, -.05]]) { const g = at(e.lon + dx, e.lat + dy); if (g && !f) near = near || g; if (g && e.state && (same(e.state, g.properties.name) || same(e.state, g.properties.name_alt))) { ok = true; if (!f) near = g; break; } }
  if (ok !== true && f && e.state && String(f.properties.name_alt || '').split('|').some(a => same(e.state, a))) ok = true;
  f = f || near; e.adm = f ? f.properties.name : null; e.admJa = f ? f.properties.name_ja : null; e.iso = f ? f.properties.iso : null; e.country = f ? f.properties.admin : null;
  if (e.cc === 'GF' || e.adm === 'Guyane française') { e.country = 'French Guiana'; e.iso = 'GF'; }
  const cok = !e.cc || !e.iso || e.iso === '-1' || e.cc === e.iso || (e.iso === 'FR' && /^(GF|GP|MQ|BL|MF)$/.test(e.cc)), inRange = RANGE(e), h = e.label != null && e.dem != null ? Math.abs(e.label - e.dem) <= 300 : null;
  e.h = h; e.q = !f || !cok || !inRange || ok === false || h === false || (ok !== true && h !== true) ? 'doubt' : ok && h ? 'sure' : 'part'; e.why = !f ? 'sea' : !cok ? 'country ' + e.cc + '/' + e.iso : !inRange ? 'outside-range ' + e.sp + ' ' + e.country : ok !== true && h !== true && h !== false && ok !== false ? 'nothing-to-check' : ok === false ? 'state ' + e.state + '/' + e.adm : h === false ? 'elev ' + e.label + '/' + e.dem : '';
  return e;
};
for (const e of ev.values()) {
  const alt = e.alt || []; delete e.alt; let g = judge(e);
  for (const a of alt) { if (g.q !== 'doubt') break; const x = { ...e, ...a }; for (const v in V) x[v] = V[v][a.lat + ',' + a.lon]; if (judge(x).q !== 'doubt') g = x; }
  out.push(g);
}
fs.writeFileSync('points2.json', JSON.stringify(out));
for (const s of S) { const n = s.name.replace('Anthurium ', ''), P = out.filter(e => e.id === s.id), g = P.filter(e => e.q !== 'doubt'), el = g.map(e => e.label ?? null).filter(x => x != null).sort((a, b) => a - b), cs = {}; g.forEach(e => cs[e.country] = (cs[e.country] || 0) + 1);
  console.log(n.padEnd(17), 'ev', P.length, 'ok', g.length, 'sure', g.filter(e => e.q === 'sure').length, '| elev', el.slice(0, 3).join(','), '…', el.slice(-3).join(','), '|', JSON.stringify(cs).replace(/["{}]/g, ''), '| rec', s.hab.replace(/Netherlands.*/, ''), '| drop', JSON.stringify(drop[n] || {}).replace(/["{}]/g, '')); }
const w = {}; out.filter(e => e.why).forEach(e => { const k = /^(state|country|outside)/.test(e.why) ? e.why : e.why.split(' ')[0]; w[k] = (w[k] || 0) + 1; }); console.log(Object.entries(w).sort((a, b) => b[1] - a[1]).slice(0, 45).map(x => x.join(': ')).join('; '));
