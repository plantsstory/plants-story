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

test('the part is written under the photos, never on them, and a name\'s page has no filter by part (owner 12-26)', () => {
  const f = read('wireframe/js/forms.js'), p = read('wireframe/js/plants.js'), a = read('wireframe/js/archive.js'), css = read('wireframe/css/ao-new.css');
  assert.ok(f.includes("overlayHtml + '</div>' + partLabel + creditHtml +"), 'after the photo frame, before the credit');
  assert.ok(f.includes("var badgeHtml = kindLabel ? '<span class=\"photo-badge\">' + kindLabel + '</span>' : '';"), 'the mark on the photo is the kind alone');
  assert.ok(f.includes("'</span></span>' + (part ? window.aoPhotoParts.label(part, 'photo-sheet__tile-part')"));
  assert.ok(/<\/span><\/span>'\n\s+\+ '<span class="photo-sheet__tile-part" data-pl-part>/.test(p));
  assert.ok(!/position: absolute/.test((css.match(/\.photo-sheet__tile-part \{[^}]*\}/) || [''])[0]));
  assert.ok(!/gallery-parts|data-part-show|is-part-off/.test(a + css + f));
  // the enlarged photo of a plant page: fitted above its words, which go while it is zoomed further
  assert.match(css, /\.photo-zoom\.pl-zoom img, \.photo-zoom \.photo-zoom__slide img \{ height: calc\(100% - var\(--cap-h, 0px\)\); \}/);
  assert.match(css, /\.pl-zoom\.is-pz-zoomed \.pl-zoom__cap, \.photo-zoom\.is-zoomed \.pl-zoom__cap \{ opacity: 0;/);
  assert.ok(/_zoom\.showModal\(\);\n    zoomRoom\(\);\n    if \(_zoomMove\) _zoomMove\.opened\(\);/.test(p), 'measured before the photo opens out of its place');
  // the part named by the invitation is chosen beforehand only when one photo was picked
  assert.ok(f.includes("_partPre = (single && !reg && opts && opts.part) || '';"));
});

test('管理画面 部位なしの写真: the six parts are buttons side by side, no select; private photos are left out', () => {
  const j = read('wireframe/js/admin-photo-parts.js'), m = read('wireframe/js/admin-main.js'), h = read('wireframe/admin.html');
  assert.ok(!/<select[^>]*写っている部位/.test(m + j));
  assert.ok(m.includes("window.partButtons('img', img.id, img.part || '')"));
  const keys = [...m.match(/var PART_LABEL = \{([^}]*)\}/)[1].matchAll(/(\w+): '/g)].map((x) => x[1]);
  assert.deepStrictEqual(keys.sort(), [...load().list].sort());
  assert.ok(j.includes("!/^pv:/.test(x.storage_path || '')") && j.includes("c.is_private") && j.includes("visibility === 'public'"));
  // the inbox reads loadPartless as it draws, so the file comes before it
  assert.ok(h.indexOf('js/admin-photo-parts.js') < h.indexOf('js/admin-inbox.js'));
});

test('an enlarged photo makes room for its words only where they would lie over it', () => {
  const src = read('wireframe/js/app-core.js'), i = src.indexOf('window.aoCapRoom = '), window = {};
  new Function('window', src.slice(i, src.indexOf('\n};', i) + 3))(window);
  const room = (w, h, nw, nh, cap) => { let v = ''; window.aoCapRoom({ clientWidth: w, clientHeight: h, style: { setProperty: (k, x) => { v = x; } } }, { naturalWidth: nw, naturalHeight: nh }, { getBoundingClientRect: () => ({ height: cap }) }); return v; };
  assert.strictEqual(room(390, 750, 900, 1200, 47), '0px', 'a 3:4 photo on a phone, one line: as before');
  assert.strictEqual(room(390, 750, 900, 1200, 137), '137px', 'a long 一言');
  assert.strictEqual(room(375, 553, 900, 1200, 47), '47px', 'a small phone');
  assert.strictEqual(room(1280, 700, 900, 1200, 47), '47px', 'a PC');
});

test('株を追加・編集: one set of chips under the small photos; a part chosen goes on to the next photo without one', () => {
  const P = load(), it = (v) => ({ v, querySelector: () => ({ value: v }) });
  const a = it('leaf'), b = it(''), c = it('petiole'), d = it('');
  assert.strictEqual(P.nextWithout([a, b, c, d], b), d, 'one that has a part is passed over');
  assert.strictEqual(P.nextWithout([a, b, c, d], d), b, 'then from the first');
  assert.strictEqual(P.nextWithout([a, c], c), null, 'none left: it stays');
  assert.strictEqual(P.nextWithout([a, b], b), null, 'never the same photo again');
  // the chips carry no value of their own: each photo keeps its own, read by the saving code as before
  assert.ok(!/data-ph-part/.test(P.picker()) && (P.picker().match(/data-ph-pick=/g) || []).length === 6);
  assert.strictEqual(P.hidden('petiole'), '<input type="hidden" data-ph-part value="petiole">');
  assert.strictEqual(P.hidden('<b>'), '<input type="hidden" data-ph-part value="">');
  const f = read('wireframe/js/forms.js'), p = read('wireframe/js/plants.js'), css = read('wireframe/css/ao-new.css');
  assert.ok(f.includes("window.aoPhotoParts.hidden('')") && f.includes('window.aoPhotoParts.bindPicker(wrap, {'));
  assert.ok(p.includes('window.aoPhotoParts.hidden(k ? k.part : ph.part)') && p.includes('window.aoPhotoParts.bindPicker(ph, {'));
  // the usual sheet keeps the chips under its photo
  assert.ok(f.includes("fig.insertAdjacentHTML('beforeend', window.aoPhotoParts.chooser(_partPre))"));
  // it lets go while a field is written in or a photo is framed, and on a low screen
  assert.match(css, /\.is-tuning-any \.ph-pin, html\.ao-new :is\(\.photo-sheet__photos, \.pl-edit-photos\):has\(input:focus\) > \.ph-pin \{ position: relative;/);
});
