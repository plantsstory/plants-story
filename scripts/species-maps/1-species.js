// node 1-species.js rows.json : the site's described Anthurium species → species.json with their GBIF keys
// rows.json: npx supabase db query --linked --read-only -o json "select id, cultivar_name, species_qualifier q, tags, origins o from cultivars where type='species' and genus='Anthurium'"
const fs = require('fs'), rows = JSON.parse(fs.readFileSync(process.argv[2])).rows;
(async () => {
  const out = await Promise.all(rows.filter(r => !r.q && !/sp\.|aff\.|cf\./.test(r.cultivar_name) && !/synonym|undescribed/.test(JSON.stringify(r.tags || []))).map(async r => {
    const j = await (await fetch('https://api.gbif.org/v1/species/match?kingdom=Plantae&strict=true&name=' + encodeURIComponent(r.cultivar_name))).json();
    const hab = (r.o || []).filter(x => !x._type).map(x => (x.structured && x.structured.known_habitats) || x.native_region).filter(Boolean)[0] || '';
    return { id: r.id, name: r.cultivar_name, key: j.acceptedUsageKey || j.usageKey, status: j.status, match: j.matchType, hab };
  }));
  fs.writeFileSync('species.json', JSON.stringify(out.sort((a, b) => a.id - b.id))); out.forEach(o => console.log(o.id, o.name, o.key, o.status, o.match, o.hab));
})();
