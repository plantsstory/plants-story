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

test('図鑑: the part decides which photo comes first, then the page\'s own order (owner 12-29)', () => {
  const P = load(), ph = (id, part) => ({ id, part });
  // a petiole and a flower sent last, one of them labelled later: neither is the face
  assert.deepStrictEqual(P.sort([ph(1, 'petiole'), ph(2, 'flower'), ph(3, null), ph(4, 'leaf'), ph(5, 'whole'), ph(6, 'leaf'), ph(7, 'new_leaf'), ph(8, 'leaf_back'), ph(9)]).map((x) => x.id),
    [4, 6, 5, 7, 1, 8, 2, 3, 9], '葉 株全体 新葉 葉柄 葉の裏 花, then the ones nobody labelled');
  const same = [ph(1), ph(2), ph(3)];
  assert.deepStrictEqual(P.sort(same), same, 'photos of one part stay as they were');
  assert.notStrictEqual(P.sort(same), same, 'a new list: the answer is shared between readers');
  assert.deepStrictEqual(P.sort(null), []);
  assert.deepStrictEqual(P.sort([ph(1, 'petiole')]).map((x) => x.id), [1], 'the only photo is shown');
  // one part: the newer one first, whatever number it was given; photos sent together keep the order they were picked in
  const at = (id, t, n) => ({ id, cultivar_name: n || 'a', created_at: t });
  assert.deepStrictEqual(P.sort([at(1, '2026-03-14T01:27:00Z'), at(2, '2026-03-14T14:20:00Z'), at(3, '2026-03-16T16:00:00Z')]).map((x) => x.id), [3, 2, 1]);
  assert.deepStrictEqual(P.sort([at(1, '2026-12-27T04:00:00Z'), at(2, '2026-12-27T04:00:40Z'), at(3, '2026-12-01T00:00:00Z'), at(4, '2026-12-28T00:00:00Z')]).map((x) => x.id), [4, 1, 2, 3]);
  assert.deepStrictEqual(P.sort([at(1, '2026-01-01T00:00:00Z', 'a'), at(2, '2026-05-01T00:00:00Z', 'b'), at(3, '2026-02-01T00:00:00Z', 'a')]).filter((x) => x.cultivar_name === 'a').map((x) => x.id), [3, 1], 'each name by itself');
  assert.ok(P.list.every((v) => P.rank(v) >= 0) && new Set(P.list.map(P.rank)).size === P.list.length, 'every part has its own place');
});

test('a photo just sent becomes the face only when its part comes first; photos sent together keep their order', () => {
  const P = load();
  assert.ok(P.takesFace('leaf', 'leaf', false) && !P.takesFace('leaf', 'leaf', true) && P.takesFace('leaf', 'petiole', true));
  assert.ok(!P.takesFace('petiole', 'leaf', false) && P.takesFace('petiole', '', false) && !P.takesFace('', 'leaf', false));
  assert.deepStrictEqual(P.orders(2, -3), [-5, -4]);
  assert.deepStrictEqual(P.orders(2, null), [-2, -1], 'the first photos of a name');
});

test('every reader of a name\'s first photo uses the one order: the page, the lists, the band, the deployed pages and cards', () => {
  assert.ok(read('wireframe/js/forms.js').includes('window.aoPhotoParts.sort(res.data).filter('));
  assert.ok(read('wireframe/js/pages.js').includes('window.aoPhotoParts.sort(res.data).forEach('));
  assert.strictEqual((read('wireframe/js/app-core.js').match(/window\.aoPhotoParts\.sort\(/g) || []).length, 2);
  for (const f of ['generate-static-pages', 'build-band', 'build-story-plan', 'make-og-cards', 'make-ig-images']) {
    const s = read('scripts/' + f + '.js');
    assert.ok(s.includes('PhotoParts.sort('), f);
    assert.match(s, /cultivar_images\?select=[^&']*\bpart\b/, f + ' asks for the part');
    assert.match(s, /cultivar_images\?select=[^&']*\bcreated_at\b/, f + ' asks for the day');
  }
  const h = read('wireframe/index.html');
  assert.ok(h.indexOf('<script src="js/photo-parts.js') < h.indexOf('<script src="js/app-core.js'), 'there before the first answer');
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
  assert.ok(f.includes("overlayHtml + '</div>' + partLabel + kindHtml + creditHtml +"), 'after the photo frame, before the credit');
  assert.ok(!/photo-badge/.test(f + css + read('wireframe/css/archive.css')), 'no mark on the photo (12-27)');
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
