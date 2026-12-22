const puppeteer = require('../live/node_modules/puppeteer-core'), fs = require('fs');
const J = n => JSON.parse(fs.readFileSync('cache/' + n + '.json', 'utf8')).features;
// points far outside the map are thinned (every 200th kept): they only close the shape; everything inside stays as it is
const near = q => q[0] > -87 && q[0] < -68 && q[1] > -2 && q[1] < 15;
const thin = R => R.filter((q, i) => near(q) || i === 0 || i === R.length - 1 || i % 200 === 0);
const G = n => J(n).map(f => { const g = f.geometry, t = g.type; return { type: t, coordinates: t === "LineString" ? thin(g.coordinates) : t === "Polygon" || t === "MultiLineString" ? g.coordinates.map(thin) : g.coordinates.map(P => P.map(thin)) }; });
const data = { land: G('ne_10m_land').concat(G('ne_10m_minor_islands')), lakes: G('ne_10m_lakes'), rivers: G('ne_10m_rivers_lake_centerlines'), b0: G('ne_10m_admin_0_boundary_lines_land'), b1: G('ne_10m_admin_1_states_provinces_lines'),
  cities: J('ne_10m_populated_places_simple').map(f => ({ n: f.properties.name, x: f.geometry.coordinates[0], y: f.geometry.coordinates[1] })), pts: JSON.parse(fs.readFileSync('points.json', 'utf8')),
  tiles: fs.readdirSync('cache').filter(f => /^t_/.test(f)).map(f => { const m = f.match(/t_(\d+)_(\d+)/); return { x: +m[1], y: +m[2], d: 'data:image/png;base64,' + fs.readFileSync('cache/' + f).toString('base64') }; }) };
(async () => {
  console.time("t");const b = await puppeteer.launch({ protocolTimeout: 50000, executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: 'new' }), p = await b.newPage();
  p.on("console",m=>console.timeLog("t",m.text()));p.on("pageerror",e=>console.log(e.message));await p.setContent('<meta charset=utf-8><body></body>');
  const res = await p.evaluate(async D => {
    const Z = 8, S = 256 * 2 ** Z, X = l => (l + 180) / 360 * S, Y = l => (1 - Math.asinh(Math.tan(l * Math.PI / 180)) / Math.PI) / 2 * S;
    const x0 = Math.min(...D.tiles.map(t => t.x)) * 256, y0 = Math.min(...D.tiles.map(t => t.y)) * 256, W = Math.max(...D.tiles.map(t => t.x)) * 256 + 256 - x0, H = Math.max(...D.tiles.map(t => t.y)) * 256 + 256 - y0;
    const mk = (w, h) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; };
    const c = mk(W, H), g = c.getContext('2d', { willReadFrequently: true });
    await Promise.all(D.tiles.map(t => new Promise(r => { const i = new Image(); i.onload = () => { g.drawImage(i, t.x * 256 - x0, t.y * 256 - y0); r(); }; i.onerror = () => { console.log("bad tile", t.x, t.y); r(); }; i.src = t.d; })));
    const a = g.getImageData(0, 0, W, H).data, E = new Float32Array(W * H); for (let i = 0; i < W * H; i++) E[i] = a[i * 4] * 256 + a[i * 4 + 1] + a[i * 4 + 2] / 256 - 32768;
    console.log("tiles");const poly = (g, gs, f) => { g.beginPath(); gs.forEach(o => (o.type === 'Polygon' ? [o.coordinates] : o.type === 'MultiPolygon' ? o.coordinates : []).forEach(P => P.forEach(R => { R.forEach((q, i) => i ? g.lineTo(f(q)[0], f(q)[1]) : g.moveTo(...f(q))); g.closePath(); }))); };
    const line = (g, gs, f) => { g.beginPath(); gs.forEach(o => (o.type === 'LineString' ? [o.coordinates] : o.type === 'MultiLineString' ? o.coordinates : []).forEach(R => R.forEach((q, i) => i ? g.lineTo(...f(q)) : g.moveTo(...f(q))))); };
    // how well the coastline and the terrain agree: share of pixels where one says land and the other sea
    const m = mk(W, H), mg = m.getContext('2d', { willReadFrequently: true }); poly(mg, D.land, q => [X(q[0]) - x0, Y(q[1]) - y0]); mg.fill('evenodd'); const M = mg.getImageData(0, 0, W, H).data; let bad = 0; for (let i = 0; i < W * H; i++) { const l = M[i * 4 + 3] > 127; if (l ? E[i] < -5 : E[i] > 10) bad++; }
    console.log("coast");const ST = [[0, [226, 232, 214]], [300, [232, 232, 206]], [1000, [236, 224, 190]], [2000, [222, 202, 168]], [3000, [205, 186, 162]], [4500, [240, 238, 235]]];
    const col = e => { e = Math.max(0, Math.min(4499, e)); let k = 0; while (e >= ST[k + 1][0]) k++; const t = (e - ST[k][0]) / (ST[k + 1][0] - ST[k][0]); return ST[k][1].map((v, i) => v + (ST[k + 1][1][i] - v) * t); };
    const R = mk(W, H), rg = R.getContext('2d'), im = rg.createImageData(W, H); for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const i = y * W + x, e = E[i], dx = (E[y * W + Math.min(W - 1, x + 1)] - E[y * W + Math.max(0, x - 1)]) / 1220, dy = (E[Math.min(H - 1, y + 1) * W + x] - E[Math.max(0, y - 1) * W + x]) / 1220, s = Math.max(.62, Math.min(1.12, 1 - (dx + dy) * 1.5)), k = col(e); im.data[i * 4] = k[0] * s; im.data[i * 4 + 1] = k[1] * s; im.data[i * 4 + 2] = k[2] * s; im.data[i * 4 + 3] = 255; } rg.putImageData(im, 0, 0);
    console.log("relief");const CN = { 'Panama City': 'パナマシティ', 'Medellín': 'メデジン', 'Medellin': 'メデジン', 'Bogota': 'ボゴタ', 'Bogotá': 'ボゴタ', 'Cali': 'カリ', 'Quibdo': 'キブド', 'Quibdó': 'キブド', 'Buenaventura': 'ブエナベントゥラ', 'Cartagena': 'カルタヘナ', 'Bucaramanga': 'ブカラマンガ', 'Pereira': 'ペレイラ', 'David': 'ダビド', 'Colon': 'コロン', 'Colón': 'コロン', 'Monteria': 'モンテリア', 'Montería': 'モンテリア', 'Ibague': 'イバゲ', 'Ibagué': 'イバゲ' };
    const OUT = {}, G = .1, F = '"Yu Gothic UI","Meiryo",sans-serif';
    for (const sp of ['crystallinum', 'warocqueanum', 'veitchii', 'forgetii', 'carlablackiae']) {
      const P = D.pts.filter(e => e.sp === sp); let l = Math.min(...P.map(e => e.lon)) - .7, r = Math.max(...P.map(e => e.lon)) + .7, t = Math.max(...P.map(e => e.lat)) + .7, b = Math.min(...P.map(e => e.lat)) - .7;
      const grow = (lo, hi, m) => hi - lo < m ? [(lo + hi - m) / 2, (lo + hi + m) / 2] : [lo, hi]; [l, r] = grow(l, r, 4.6); [b, t] = grow(b, t, 4.6); l = Math.max(l, -83.9); 
      const w = 1200, k = w / (X(r) - X(l)), h = Math.round((Y(b) - Y(t)) * k), f = q => [(X(q[0]) - X(l)) * k, (Y(q[1]) - Y(t)) * k + 110];
      const o = mk(w, h + 110 + 250), c = o.getContext('2d'); c.fillStyle = '#fff'; c.fillRect(0, 0, o.width, o.height); c.save(); c.beginPath(); c.rect(0, 110, w, h); c.clip(); c.fillStyle = '#cfe0ea'; c.fillRect(0, 110, w, h);
      c.save(); poly(c, D.land, f); c.clip('evenodd'); c.imageSmoothingQuality = 'high'; c.drawImage(R, X(l) - x0, Y(t) - y0, w / k, h / k, 0, 110, w, h); c.restore();
      c.fillStyle = '#cfe0ea'; poly(c, D.lakes, f); c.fill(); c.strokeStyle = '#8fb4c9'; c.lineWidth = 2; line(c, D.rivers, f); c.stroke();
      c.strokeStyle = '#6f8ea0'; c.lineWidth = 1.5; poly(c, D.land, f); c.stroke(); c.strokeStyle = 'rgba(90,80,65,.45)'; c.lineWidth = 1.2; c.setLineDash([5, 5]); line(c, D.b1, f); c.stroke(); c.setLineDash([]); c.strokeStyle = '#4d463a'; c.lineWidth = 3; line(c, D.b0, f); c.stroke();
      const rank = { obs: 0, doubt: 1, part: 2, sure: 3 }, cell = {}; P.forEach(e => { const id = Math.floor(e.lon / G + 1e-9) + ',' + Math.floor(e.lat / G + 1e-9); if (!cell[id] || rank[e.q] > rank[cell[id]]) cell[id] = e.q; });
      const used = []; D.cities.forEach(d => { if (!CN[d.n]) return; const q = f([d.x, d.y]); if (q[0] < 20 || q[0] > w - 170 || q[1] < 140 || q[1] > h + 90 || used.some(u => Math.hypot(u[0] - q[0], u[1] - q[1]) < 70)) return; used.push(q); c.fillStyle = '#222'; c.beginPath(); c.arc(q[0], q[1], 5, 0, 7); c.fill(); c.font = '26px ' + F; c.lineWidth = 6; c.strokeStyle = 'rgba(255,255,255,.85)'; c.strokeText(CN[d.n], q[0] + 11, q[1] + 9); c.fillText(CN[d.n], q[0] + 11, q[1] + 9); });
      Object.entries(cell).sort((a, b) => rank[a[1]] - rank[b[1]]).forEach(([id, q]) => { const [i, j] = id.split(',').map(Number), A = f([i * G, (j + 1) * G]), B = f([(i + 1) * G, j * G]), x = A[0], y = A[1], s = B[0] - A[0], v = B[1] - A[1]; c.lineWidth = 3; c.fillStyle = q === 'sure' ? '#1f5a35' : q === 'part' ? '#5f9a6b' : q === 'obs' ? '#fff' : 'rgba(255,255,255,.55)'; c.strokeStyle = q === 'doubt' ? '#c2571a' : q === 'obs' ? '#1f5a35' : '#fff'; c.fillRect(x, y, s, v); c.strokeRect(x, y, s, v); });
      const km = 100, px = km / (40075 * Math.cos((t + b) / 2 * Math.PI / 180)) * S * k; c.fillStyle = 'rgba(255,255,255,.85)'; c.fillRect(w - px - 60, h + 110 - 70, px + 45, 55); c.fillStyle = '#222'; c.fillRect(w - px - 38, h + 110 - 28, px, 5); c.font = '24px ' + F; c.fillText('100 km', w - px - 38, h + 110 - 38); c.restore();
      c.fillStyle = '#1e2622'; c.font = 'italic 600 46px ' + F; c.fillText('Anthurium ' + sp, 24, 70);
      const n = q => P.filter(e => e.q === q).length; [['sure', '標本・位置を確かめた', '（県と標高が合う）'], ['part', '標本・一部だけ確かめた', '（標高か県の記載なし）'], ['doubt', '標本・位置が怪しい', '（県か標高がずれる）'], ['obs', '写真などの観察だけ', '']].forEach(([q, s, u], i) => { const y = h + 110 + 34 + i * 50; c.lineWidth = 3; c.fillStyle = q === 'sure' ? '#1f5a35' : q === 'part' ? '#5f9a6b' : '#fff'; c.strokeStyle = q === 'doubt' ? '#c2571a' : '#1f5a35'; c.fillRect(28, y, 26, 26); c.strokeRect(28, y, 26, 26); c.fillStyle = '#1e2622'; c.font = '28px ' + F; c.fillText(s + '  ' + n(q) + ' 回' + u, 72, y + 24); }); 
      c.font = '20px ' + F; c.fillStyle = '#666'; c.textAlign = 'right'; c.fillText('1マス＝約11km', w - 24, h + 160); c.fillText('地形: Terrain Tiles (SRTM ほか)', w - 24, h + 190); c.fillText('海岸・国境: Natural Earth 1:10m', w - 24, h + 220); c.fillText('記録: GBIF.org', w - 24, h + 250);
      console.log(sp);OUT[sp] = o.toDataURL('image/png');
    }
    return { OUT, bad: (bad / (W * H) * 100).toFixed(2), W, H };
  }, data);
  for (const s in res.OUT) fs.writeFileSync(`map-${s}.png`, Buffer.from(res.OUT[s].split(',')[1], 'base64'));
  console.log('coast vs terrain disagree %', res.bad, res.W, res.H); await b.close();
})();
