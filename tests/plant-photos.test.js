// 12-27 (Yuta さん 「自分の株の写真…複数枚あるときスライドに戻して欲しい」): the photos of a plant page lie side by side.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const read = f => fs.readFileSync(path.join(__dirname, '..', f), 'utf8').replace(/\r\n/g, '\n');
const P = read('wireframe/js/plants.js'), C = read('wireframe/css/ao-new.css');
const m = P.match(/function slideOrder\([\s\S]*?\} \/\/ end slideOrder/);
const slideOrder = new Function(m[0] + '\nreturn slideOrder;')();
const ph = (id, taken_on, sort_order) => ({ id, taken_on, sort_order });

test('the order: the cover, then from the newest day to the oldest, then the ones without a day', () => {
  const all = [ph(1, null, 0), ph(2, '2025-10-25', 1), ph(3, '2026-11-21', 2), ph(4, '2026-02-01', 3), ph(5, '2026-02-01', 1), ph(6, null, 1)];
  assert.deepStrictEqual(slideOrder(all[1], all).map(x => x.id), [2, 3, 5, 4, 1, 6]);
  assert.deepStrictEqual(slideOrder(all[0], all).map(x => x.id), [1, 3, 5, 4, 2, 6]);
  assert.deepStrictEqual(all.map(x => x.id), [1, 2, 3, 4, 5, 6]);   // the list itself is left as it was
});
test('no photo stands in the 成長記録: every photo is in the row, and the row follows the finger as on a 図鑑 page', () => {
  assert.ok(!/pl-tl__(photos|ph|fig)/.test(P + C));
  assert.ok(/window\.aoRowSwipe\(row,/.test(P));
  assert.ok(/window\.aoRowSwipe = function/.test(read('wireframe/js/app-core.js')));
  assert.ok(/window\.aoRowSwipe\(gal,/.test(read('wireframe/js/archive.js')));
  assert.ok(/\.pl-slides__row \{ touch-action: pan-y;[^}]*scroll-snap-type: x mandatory/.test(C));
});
test('the events are drawn when the page does not show them yet, also when it was drawn twice', () => {
  assert.ok(/if \(again \|\| tlPartHtml\(p\) !== s\._tl\) redrawTl\(s, p\);/.test(P));
});
test('the large photo is the same size on a 図鑑 page, on a plant page and on the first screen (12-27)', () => {
  assert.ok(/#page-plant \.pl-cover img \{ width: 100%; max-width: calc\(62svh \* 3 \/ 4\);[^}]*object-fit: cover/.test(C));
  assert.ok(/> \.gallery__img \{ flex: 0 0 auto; width: min\(100%, 62svh \* 3 \/ 4\)/.test(C));
  assert.ok(/\.static-entry__plate \{ aspect-ratio: 3 \/ 4; width: 100%; max-width: calc\(62svh \* 3 \/ 4\)/.test(C));
  assert.ok(/gallery__img-full \{ object-fit: cover; \}/.test(C) && /static-entry__plate img \{[^}]*object-fit: cover/.test(C));
});

test('a plant page whose database never answers says so and offers another try (12-29)', async () => {
  const src = P.slice(P.indexOf('  var PLANT_WAIT'), P.indexOf('  function genusShown('));
  const make = rpc => new Function('sb', 'noteMissing', 'hid', src.replace(/PLANT_WAIT = \d+/, 'PLANT_WAIT = 30') + '; return getPlant;')(() => ({ rpc }), () => {}, () => false);
  await assert.rejects(make(() => new Promise(() => {}))(1), /no answer/);
  await assert.rejects(make(() => Promise.reject(new Error('dropped')))(1), /dropped/);
  assert.deepEqual(await make(() => Promise.resolve({ data: { id: 1 } }))(1), { id: 1 });
  assert.ok(+P.match(/PLANT_WAIT = (\d+)/)[1] >= 15000, 'longer than the database takes to wake');
});
