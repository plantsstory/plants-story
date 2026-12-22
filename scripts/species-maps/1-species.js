// node 1-species.js : the site's described Anthurium species (public table, the key every page uses) → species.json with
// their GBIF keys, and skip.json for names GBIF does not confirm. A synonym's page gets no map: the specimens belong to
// the accepted name. sp. / aff. / cf. are not looked up: without a species the specimens cannot be tied to them.
const fs = require('fs'), path = require('path');
const core = fs.readFileSync(path.join(__dirname, '..', '..', 'wireframe', 'js', 'app-core.js'), 'utf8'), URL_ = core.match(/SUPABASE_URL = '([^']+)'/)[1], KEY = core.match(/SUPABASE_ANON_KEY = '([^']+)'/)[1];
const get = async (u, h) => { for (let i = 0; ; i++) try { const r = await fetch(u, { headers: h, signal: AbortSignal.timeout(30000) }); if (!r.ok) throw new Error(r.status + ' ' + u); return await r.json(); } catch (e) { if (i === 4) throw e; await new Promise(z => setTimeout(z, 1500 * (i + 1))); } };
(async () => {
  const rows = await get(URL_ + '/rest/v1/cultivars?type=eq.species&genus=eq.Anthurium&select=id,cultivar_name,species_qualifier,tags,origins&order=id', { apikey: KEY });
  if (!Array.isArray(rows) || !rows.length) throw new Error('no species read');
  const out = [], skip = [];
  for (const r of rows.filter(r => !r.species_qualifier && !/\b(sp|aff|cf)\./.test(r.cultivar_name) && !/synonym|undescribed/.test(JSON.stringify(r.tags || [])))) {
    const j = await get('https://api.gbif.org/v1/species/match?kingdom=Plantae&strict=true&name=' + encodeURIComponent(r.cultivar_name));
    const hab = (Array.isArray(r.origins) ? r.origins : []).filter(x => x && !x._type).map(x => (x.structured && x.structured.known_habitats) || x.native_region).filter(Boolean)[0] || '';
    if (j.matchType !== 'EXACT' || j.status !== 'ACCEPTED' || j.rank !== 'SPECIES' || j.canonicalName !== r.cultivar_name.trim()) { skip.push({ id: r.id, name: r.cultivar_name, why: 'name', gbif: [j.matchType, j.status, j.species].filter(Boolean).join(' ') }); continue; }
    out.push({ id: r.id, name: r.cultivar_name, key: j.usageKey, hab });
  }
  fs.writeFileSync('species.json', JSON.stringify(out)); fs.writeFileSync('skip.json', JSON.stringify(skip)); console.log('species', out.length, 'not confirmed', skip.map(s => s.name + ' ' + s.gbif).join('; ') || 'none');
})().catch(e => { console.error(e); process.exit(1); });
