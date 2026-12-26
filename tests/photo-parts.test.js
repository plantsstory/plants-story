'use strict';
// 写真の部位 (12-26): the chips under a photo, the order of close-ups, the invitation after posting (js/photo-parts.js)
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const read = (f) => fs.readFileSync(path.join(__dirname, '..', f), 'utf8');
const SRC = read('wireframe/js/photo-parts.js');
function load(lang) {
  const window = { currentLang: lang || 'jp' };
  const store = {};
  const localStorage = { getItem: (k) => (k in store ? store[k] : null), setItem: (k, v) => { store[k] = v; } };
  new Function('window', 'localStorage', SRC)(window, localStorage);
  return window.aoPhotoParts;
}

test('nothing is chosen at the start, and only the six parts are known', () => {
  const P = load();
  assert.match(P.chooser(''), /data-ph-part value=""/);
  assert.ok(!/aria-pressed="true"/.test(P.chooser('')) && !/aria-pressed="true"/.test(P.chooser('root')));
  assert.strictEqual((P.chooser('petiole').match(/aria-pressed="true"/g) || []).length, 1);
  assert.strictEqual(P.label('<b>'), '');
  // the database takes the same six
  const sql = read('supabase/migrations/20261226200000_photo_parts.sql');
  for (const m of sql.matchAll(/part in \(([^)]+)\)\)/g)) assert.deepStrictEqual([...m[1].matchAll(/'(\w+)'/g)].map((x) => x[1]).sort(), [...P.list].sort());
  assert.deepStrictEqual(P.list.map((v) => P.text(v)), ['葉', '葉柄', '新葉', '葉の裏', '花', '株全体']);
  assert.strictEqual(load('en').text('petiole'), 'Petiole');
});

test('leaves go in front, close-ups of another part to the end', () => {
  const o = load().orders;
  assert.deepStrictEqual(o(['', ''], -3, 5), [-5, -4], 'as before the parts');
  assert.deepStrictEqual(o(['petiole', 'leaf', 'flower', 'whole'], -3, 5), [6, -5, 7, -4]);
  assert.deepStrictEqual(o(['leaf', 'petiole'], null, null), [-1, 0], 'the first photos of a name');
});

test('the invitation names only the parts the plant has no photo labelled with, and can be put away', () => {
  const P = load();
  assert.deepStrictEqual(P.missing([{ part: null }, { part: 'leaf' }]), ['petiole', 'leaf_back', 'new_leaf', 'flower']);
  assert.deepStrictEqual(P.missing([{ part: 'petiole' }, { part: 'flower' }]), ['leaf_back', 'new_leaf']);
  P.off(1); P.off(1);
  assert.ok(P.isOff(1) && !P.isOff(2));
  P.off(2); P.off(3);
  assert.ok(P.isOff(99), 'three × : not asked again on this device');
});

test('the part goes with the photo: to the 図鑑 photo, or to a photo of the plant page alone', () => {
  const forms = read('wireframe/js/forms.js'), plants = read('wireframe/js/plants.js');
  assert.ok(forms.includes('if (part) row.part = part;'));
  assert.ok(plants.includes('if (part) rowIn.part = part;'));
  assert.ok(plants.includes("c.from('cultivar_images').update({ part: x.arc.part })"));
  assert.ok(read('wireframe/index.html').indexOf('js/photo-parts.js') < read('wireframe/index.html').indexOf('js/forms.js'));
});

test('a photo the chips hide is never the one shown, and new photos are not hidden behind the chosen part', () => {
  const a = read('wireframe/js/archive.js');
  assert.ok(a.includes("all.forEach(function (it) { it.classList.toggle('is-shown', it === cur); });"));
  assert.ok(a.includes("document.addEventListener('ao:photo-sent', function () { if (part) { part = ''; layout(); } });"));
  // the part named by the invitation is chosen beforehand only when one photo was picked
  assert.ok(read('wireframe/js/forms.js').includes("_partPre = (single && !reg && opts && opts.part) || '';"));
});
