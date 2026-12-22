// Base map sources: Natural Earth 1:10m v5.1.2 (public domain), Terrain Tiles on AWS (SRTM and others) at zoom 8.
const fs = require('fs'), BB = [-84, 1.5, -71, 11.5];
const NE = 'https://raw.githubusercontent.com/nvkelso/natural-earth-vector/v5.1.2/geojson/';
const get = async (u, t = 3) => { for (let i = 0; i < t; i++) { try { const r = await fetch(u, { signal: AbortSignal.timeout(50000) }); if (r.ok) return Buffer.from(await r.arrayBuffer()); } catch (e) { } } throw new Error(u); };
const hit = g => { let a = 1e9, b = 1e9, c = -1e9, d = -1e9; (function w(x) { if (typeof x[0] === 'number') { a = Math.min(a, x[0]); c = Math.max(c, x[0]); b = Math.min(b, x[1]); d = Math.max(d, x[1]); } else x.forEach(w); })(g.coordinates); return a < BB[2] && c > BB[0] && b < BB[3] && d > BB[1]; };
(async () => {
  const L = ['ne_10m_land', 'ne_10m_minor_islands', 'ne_10m_lakes', 'ne_10m_rivers_lake_centerlines', 'ne_10m_admin_0_boundary_lines_land', 'ne_10m_admin_1_states_provinces_lines', 'ne_10m_admin_1_states_provinces', 'ne_10m_populated_places_simple'];
  await Promise.all(L.map(async n => { const o = 'cache/' + n + '.json'; if (fs.existsSync(o)) return; const j = JSON.parse(await get(NE + n + '.geojson')); j.features = j.features.filter(f => f.geometry && hit(f.geometry)); fs.writeFileSync(o, JSON.stringify(j)); console.log(n, j.features.length); }));
  const Z = 8, n = 2 ** Z, tx = l => Math.floor((l + 180) / 360 * n), ty = l => Math.floor((1 - Math.asinh(Math.tan(l * Math.PI / 180)) / Math.PI) / 2 * n), T = [];
  for (let x = tx(BB[0]); x <= tx(BB[2]); x++) for (let y = ty(BB[3]); y <= ty(BB[1]); y++) T.push([x, y]);
  for (let i = 0; i < T.length; i += 12) await Promise.all(T.slice(i, i + 12).map(async ([x, y]) => { const o = `cache/t_${x}_${y}.png`; if (!fs.existsSync(o)) fs.writeFileSync(o, await get(`https://s3.amazonaws.com/elevation-tiles-prod/terrarium/${Z}/${x}/${y}.png`)); }));
  console.log('tiles', T.length);
})();
