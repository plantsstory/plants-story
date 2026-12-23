// rec.json → ev.json: one row per collecting event, checked as scripts/species-maps/5-points.js does (state, elevation, range, licence)
const fs = require('fs'), J = f => JSON.parse(fs.readFileSync(f, 'utf8')); const R = J('rec.json'), dem = J('s_dem.json'), range = J('range.json'), D = J(process.argv[2]), adm = J(process.argv[3]).features.filter(f => /^(Ecuador|Peru|Colombia)$/.test(f.properties.admin));
// Natural Earth 5.1.2 has the names of these two provinces the wrong way round (Tena lies in its 'Tungurahua')
const sw = { Napo: ['Tungurahua', 'トゥングラワ県'], Tungurahua: ['Napo', 'ナポ県'] }; adm.forEach(f => { const x = f.properties.admin === 'Ecuador' && sw[f.properties.name]; if (x) { f.properties.name = x[0]; f.properties.name_ja = x[1]; } });
const acc = new Set(D.accepted.concat(D.ipniNew).map(x => x.n)), syn = new Map(D.synonyms.map(x => [x.n, x.to]));
const inR = (p, R) => { let c = false; for (let i = 0, j = R.length - 1; i < R.length; j = i++) { const [a, b] = R[i], [d, e] = R[j]; if ((b > p[1]) !== (e > p[1]) && p[0] < (d - a) * (p[1] - b) / (e - b) + a) c = !c; } return c; };
const inP = (p, g) => (g.type === 'Polygon' ? [g.coordinates] : g.coordinates).some(P => inR(p, P[0]) && !P.slice(1).some(h => inR(p, h))), at = (x, y) => adm.find(f => inP([x, y], f.geometry));
const N = s => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/provincia de|provincia|province|prov|region|[^a-z ]/g, ' ').replace(/\s+/g, ' ').trim();
// provinces made after many sheets were written: the province they were cut from is right too
const OLD = { 'santo domingo de los tsachilas': ['pichincha'], 'santa elena': ['guayas'], orellana: ['napo'], sucumbios: ['napo'], 'morona santiago': ['santiago zamora', 'morona'], 'zamora chinchipe': ['santiago zamora', 'zamora'], napo: ['napo pastaza'], pastaza: ['napo pastaza'] };
const same = (s, p) => { s = N(s); p = N(p); if (!s) return null; return s === p || s.includes(p) || p.includes(s) || (OLD[p] || []).includes(s); };
const num = t => { const m = String(t == null ? '' : t).match(/-?\d+(\.\d+)?/); return m ? +m[0] : null; }, dec = x => (String(x).split('.')[1] || '').length;
const CULT = /\bcultiv|\bcult\.|greenhouse|glasshouse|invernadero|jard[ií]n bot[aá]nico|botanical garden|botanic garden|cultivad|living collection|grown at/i, free = x => /publicdomain|licenses\/by\/4/.test(x.license || '');
const why = {}, W = k => why[k] = (why[k] || 0) + 1, ev = new Map(), odd = {};
const clean = s => String(s || '').replace(/^Anthurium /, '').trim();
for (const r of R) {
  if (r.em && /introduc|manag|cultiv/i.test(JSON.stringify(r.em)) || CULT.test(r.loc)) { W('cultivated'); continue; }
  if (!free(r)) { W('licence'); continue; }
  if ((r.unc || 0) > 5000) { W('unc>5km'); continue; }
  if (dec(r.lat) <= 1 && dec(r.lon) <= 1) { W('rounded'); continue; }
  if ((r.issues || []).some(i => /COUNTRY_COORDINATE_MISMATCH|ZERO_COORDINATE|PRESUMED_|COORDINATE_INVALID/.test(i))) { W('issue'); continue; }
  let n = clean(r.species); if (!n) { W('no species'); continue; }
  if (!acc.has(n)) { const t = syn.get(n); const m = t && /^Anthurium /.test(t) ? clean(t).split(' ')[0] : null; if (!m) { W('name not accepted'); odd[n] = (odd[n] || 0) + 1; continue; } n = m; }
  const who = N(r.rec).split(' ').slice(-1)[0], k = n + '|' + (r.num && who ? who + r.num : r.lat.toFixed(2) + ',' + r.lon.toFixed(2) + ',' + r.year);
  const e = ev.get(k) || { n, lat: r.lat, lon: r.lon, dem: dem[r.lat + ',' + r.lon], label: null, state: null, year: r.year, inst: r.inst };
  if (e.label == null) { const l = num(r.label); if (l != null && l >= 0 && l < 5500) e.label = l; } if (!e.state) e.state = r.state; ev.set(k, e);
}
const out = [], bad = {}, noR = {}; const B = k => bad[k] = (bad[k] || 0) + 1;
for (const e of ev.values()) {
  let f = at(e.lon, e.lat), ok = f && f.properties.admin === 'Ecuador' ? same(e.state, f.properties.name) : null;
  if (ok !== true) for (const [dx, dy] of [[.05, 0], [-.05, 0], [0, .05], [0, -.05]]) { const g = at(e.lon + dx, e.lat + dy); if (g && g.properties.admin === 'Ecuador' && e.state && same(e.state, g.properties.name)) { ok = true; f = f && f.properties.admin === 'Ecuador' ? f : g; break; } }
  if (!f || f.properties.admin !== 'Ecuador') { B('outside'); continue; } if (e.lon < -85) { B('galapagos'); continue; }
  const h = e.label != null && e.dem != null ? Math.abs(e.label - e.dem) <= 300 : null;
  if (ok === false) { B('state'); continue; } if (h === false) { B('elevation'); continue; } if (ok !== true && h !== true) { B('nothing to check'); continue; }
  // the range Kew records; a name with no range there (new names) needs no such check
  const rg = range[e.n.split(' ')[0]]; if (rg && !rg.includes('ECU')) { B('not in Ecuador (Kew)'); noR[e.n] = (noR[e.n] || 0) + 1; continue; }
  out.push({ n: e.n.split(' ')[0], lat: e.lat, lon: e.lon, el: h ? e.label : null, dem: e.dem, p: f.properties.name, pj: f.properties.name_ja, y: e.year, h, inst: e.inst });
}
fs.writeFileSync('ev.json', JSON.stringify(out));
const top = o => Object.entries(o).sort((a, b) => b[1] - a[1]).slice(0, 12).map(x => x.join(' ')).join(', ');
console.log('records', R.length, 'events', ev.size, 'kept', out.length, 'species', new Set(out.map(e => e.n)).size, 'cells', new Set(out.map(e => Math.floor(e.lon * 10) + ',' + Math.floor(e.lat * 10))).size, 'elevation agrees', out.filter(e => e.h).length); console.log('dropped sheets', why); console.log('dropped events', bad); console.log('not accepted:', top(odd)); console.log('not Ecuador:', top(noR)); console.log('provinces', top(out.reduce((a, e) => (a[e.pj] = (a[e.pj] || 0) + 1, a), {})));
