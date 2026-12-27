// 古い名前（異名） (12-27, Yuta さん「全部進めて」): writes wireframe/data/old-names.json, the old names of each 原種 that has a page,
// taken from the list 株を追加 and 学名をしらべる use (data/anthurium-species.json, Kew's WCVP). A small file, so a 原種's page
// does not have to read the whole list (130 KB). The page (archive.js fillOldNames) and generate-static-pages.js read it.
//   { made: WCVP's release day, sp: { "Anthurium crystallinum": [["killipianum", "L.Uribe", 1948], …] } }
// Run at deploy after build-cultivars-json.js. The file in the repository stays when the archive's list cannot be read.
// Usage: node scripts/build-old-names.js
'use strict';
const fs = require('fs');
const path = require('path');
const DATA = path.join(__dirname, '..', 'wireframe', 'data');
const FILE = path.join(DATA, 'old-names.json');

// a plain, described 原種 of Anthurium: no sp. / aff. / cf., no numbered plant
const hasList = r => r && (r.type || 'species') === 'species' && !r.species_qualifier && (r.tags || []).indexOf('individual') === -1 && /^Anthurium [a-z-]+$/.test(r.cultivar_name || '');
function fileOf(dict, names) {
  const sp = {};
  for (const n of [...new Set(names)].sort()) {
    // names of species first, then varieties and forms; the older first
    const rank = e => (e.n.indexOf(' ') === -1 ? 0 : 1);
    const olds = dict.synonyms.filter(e => e.to === n).sort((a, b) => rank(a) - rank(b) || (a.y || 9999) - (b.y || 9999) || (a.n < b.n ? -1 : 1));
    if (olds.length) sp[n] = olds.map(e => [e.n, e.a || '', e.y || 0]);
  }
  return { made: dict.meta.wcvp.released, sp };
}
const textOf = o => '{"made": ' + JSON.stringify(o.made) + ', "sp": {\n' + Object.keys(o.sp).map(n => JSON.stringify(n) + ': ' + JSON.stringify(o.sp[n])).join(',\n') + '\n}}\n';

function main() {
  const dict = JSON.parse(fs.readFileSync(path.join(DATA, 'anthurium-species.json'), 'utf8'));
  let names;
  try { names = JSON.parse(fs.readFileSync(path.join(DATA, 'cultivars.json'), 'utf8')).rows.filter(hasList).map(r => r.cultivar_name); }
  catch (e) { console.log('old names: kept the file as it is (no list of the archive)'); return; }
  if (!names.length) { console.log('old names: kept the file as it is (no 原種 in the list)'); return; }
  const o = fileOf(dict, names);
  fs.writeFileSync(FILE, textOf(o));
  console.log('old names: ' + Object.keys(o.sp).length + ' of ' + names.length + ' species');
}
if (require.main === module) main();
module.exports = { fileOf, textOf, hasList };
