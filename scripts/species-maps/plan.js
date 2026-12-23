// the decisions of run.js, apart from the reading and drawing (tests/species-maps.test.js)
const MIN = 1;   // 12-23, Yuta さん「1点でも場所があれば表示して欲しい」; the page says when it is only one or two
// are two sheets the same collection? the names on them, without order, initials or accents
const collectors = s => [...new Set(String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().split(/[^a-z\u00f8\u00e6\u00df]+/).filter(w => w.length > 3))];
const sameCollector = (a, b) => a.some(w => b.includes(w));
const numberOf = s => { const n = String(s == null ? '' : s).toLowerCase().replace(/\s+/g, ''); return /\d/.test(n) ? n : ''; };   // 's.n.' is no number
// which species get a first map, which have too few checked specimens, and what must be looked at before publishing
// described: the species of described.json, mapped from the words of the paper while no specimen has a place that can be checked
function plan(old, species, points, described = []) {
  const n = {}; points.forEach(e => { if (e.q !== 'doubt') n[e.id] = (n[e.id] || 0) + 1; });
  const added = [], missing = [], hold = [];
  species.forEach(s => {
    const c = n[s.id] || 0, was = old.sp[s.id];
    if (was && was.d && c >= MIN) added.push({ id: s.id, name: s.name, n: c });   // a real place at last: its marks replace the ring
    else if (was && was.d) return;
    else if (!was && c < MIN && described.includes(s.name)) added.push({ id: s.id, name: s.name, n: 0 });
    else if (was) { if (c < MIN || c < was.n * 0.8) hold.push({ id: s.id, name: s.name, was: was.n, n: c }); }
    else if (c >= MIN) added.push({ id: s.id, name: s.name, n: c });
    else missing.push({ id: s.id, name: s.name, n: c, why: s.hab ? 'few' : 'range' });
  });
  // a mapped species that is no longer in the list (renamed, made a synonym, deleted)
  Object.keys(old.sp).forEach(id => { if (!species.some(s => String(s.id) === id)) hold.push({ id: +id, name: '', was: old.sp[id].n, n: 0 }); });
  return { added, missing, hold };
}
// a picture is replaced only when what it shows changed (n or the size); otherwise the one on the site stays
function keepOld(old, now) {
  const copy = [], look = (name, a, b) => { if (!a || a.n !== b.n || a.size.join() !== b.size.join()) copy.push(name); };
  Object.keys(now.sp).forEach(id => look(id, old.sp[id], now.sp[id]));
  Object.keys(now.c).forEach(c => look(now.c[c].slug, old.c[c], now.c[c]));
  look('all', old.all, now.all);
  const drop = Object.keys(old.c).filter(c => !now.c[c]).map(c => old.c[c].slug);   // a country with fewer than 5 again
  return { table: now, copy, drop };
}
function report(before, p, skip, today, published) {
  const runs = Array.isArray(before.runs) ? before.runs.slice() : [];
  if (published && p.added.length) runs.unshift({ date: today, added: p.added });
  return { checked: today, hold: p.hold, waiting: published ? [] : p.added, missing: p.missing.concat(skip).sort((a, b) => a.name.localeCompare(b.name)), runs: runs.slice(0, 24) };
}
module.exports = { plan, keepOld, report, MIN, collectors, sameCollector, numberOf };
