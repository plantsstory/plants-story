// 標本が採れた場所の地図を作る一式 (12-23, Yuta さん「両方お願い」). The monthly job (.github/workflows/species-maps.yml) runs it.
//   node scripts/species-maps/run.js <empty work folder> [--publish] [--all] [--accept]
// 1. the species on the site, their specimens and how far each place can be trusted (about 3 minutes)
// 2. only when a species can have its first map: the climate, every map and the table again (about 15 minutes)
// 3. what happened, for the admin page: wireframe/data/species-maps-changes.json
// Nothing is published when a species would lose its map or a fifth of its specimens: that is a change at the source to
// look at first (the admin page says so; --accept publishes after that look). --all makes everything even with nothing new. Without --publish the site's
// files are left alone and the results stay in the work folder. The coordinates never leave the work folder.
const fs = require('fs'), path = require('path'), { spawnSync } = require('child_process');
const HERE = __dirname, SITE = path.join(HERE, '..', '..', 'wireframe'), WORK = path.resolve(process.argv[2] || ''), PUB = process.argv.includes('--publish'), ALL = process.argv.includes('--all'), OK = process.argv.includes('--accept');
if (!process.argv[2] || process.argv[2].startsWith('--')) { console.error('usage: node run.js <work folder> [--publish] [--all]'); process.exit(1); }
if (!path.relative(path.join(HERE, '..', '..'), WORK).startsWith('..') && !path.isAbsolute(path.relative(path.join(HERE, '..', '..'), WORK))) { console.error('the work folder must be outside the repository (it holds coordinates)'); process.exit(1); }
fs.mkdirSync(WORK, { recursive: true });
const today = process.env.MADE || new Date(Date.now() + 9 * 3600e3).toISOString().slice(0, 10), J = f => JSON.parse(fs.readFileSync(f, 'utf8'));
const step = f => { console.log('== ' + f); const r = spawnSync(f.endsWith('.py') ? process.env.PYTHON || 'python' : process.execPath, [path.join(HERE, f)], { cwd: WORK, stdio: 'inherit', env: { ...process.env, MADE: today, PYTHONUTF8: '1' } }); if (r.status !== 0) { console.error(f + ' failed'); process.exit(1); } };
const { plan, report, keepOld } = require('./plan.js');
['1-species.js', '2-gbif.py', '3-sample.py', '4-outlines.js', '5-points.js'].forEach(step);
const old = J(path.join(SITE, 'data', 'species-maps.json')), species = J(path.join(WORK, 'species.json')), points = J(path.join(WORK, 'points2.json')), described = J(path.join(HERE, 'described.json')).map(x => x.name);
const p = plan(old, species, points, described); console.log(JSON.stringify(p));
const make = ALL || (p.added.length && (OK || !p.hold.length));
if (make) {
  ['3b-monthly.py', '3c-correct.py', '5-points.js', '6-render.js', '7-json.js'].forEach(step);
  if (PUB && (OK || !p.hold.length)) {
    const { table, copy, drop } = keepOld(old, J(path.join(WORK, 'species-maps.json'))), dir = path.join(SITE, 'images', 'maps');
    copy.forEach(n => fs.copyFileSync(path.join(WORK, 'out', n + '.webp'), path.join(dir, n + '.webp')));
    drop.forEach(n => fs.rmSync(path.join(dir, n + '.webp'), { force: true }));
    fs.writeFileSync(path.join(SITE, 'data', 'species-maps.json'), JSON.stringify(table)); console.log('maps written', copy.length);
  }
}
if (OK && make && PUB) p.hold = [];
const cf = path.join(SITE, 'data', 'species-maps-changes.json'), rep = report(fs.existsSync(cf) ? J(cf) : {}, p, J(path.join(WORK, 'skip.json')), today, !!(make && !p.hold.length));
fs.writeFileSync(PUB ? cf : path.join(WORK, 'species-maps-changes.json'), JSON.stringify(rep, null, 1) + '\n'); console.log(JSON.stringify(rep));
