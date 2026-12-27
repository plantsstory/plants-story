// 12-26 改善提案の 4 件: 採集者の紹介・保存できなかったときの文・確認の窓・長押しメニュー
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const ROOT = path.join(__dirname, '..');
const read = (f) => fs.readFileSync(path.join(ROOT, f), 'utf8');
const people = require('../scripts/lib/people.js');
const A = JSON.parse(read('wireframe/data/people-authority.json'));

test('the collectors of the 12-26 species review reach a person in the table', () => {
  assert.deepStrictEqual(people.splitPeople('G. Wallis'), ['Gustav Wallis']);
  for (const raw of ['G. Wallis', 'A. Ramírez', 'Braam', 'E. Ule', 'T. MacDougall', 'K. Wendlinger', 'Sodiro', 'B. Sparre', 'J. Vannini', 'Carla Black', 'R. L. Dressler']) {
    const [k] = people.splitPeople(raw);
    assert.ok(A[k] && A[k].name && !A[k].alias_of, raw + ' → ' + k);
  }
  for (const k of ['A. Ramírez', 'Braam', 'Ule', 'T. MacDougall', 'Wendlinger']) assert.ok(A[k].src && A[k].note && A[k].note_en, k);
});
test('every alias leads to a person who is there', () => {
  for (const [k, v] of Object.entries(A)) if (v && v.alias_of) assert.ok(A[v.alias_of] && !A[v.alias_of].alias_of, k);
});
test('the browser table lookup is the same as the one of the static pages', () => {
  const src = read('wireframe/js/archive.js');
  const fn = src.match(/function personKey\(p\) \{[\s\S]*?\n  \}\n  function personKeyRaw\(p\) \{[\s\S]*?\n  \}/)[0];
  const key = new Function('_authority', fn + '; return personKey;')(A);
  for (const raw of ['G. Wallis', 'E. Ule', 'T. MacDougall', 'A. Ramírez', 'K. Wendlinger']) assert.strictEqual(key(raw), people.personKey(raw));
});

function fail(lang) {
  const src = read('wireframe/js/dialogs.js');
  const fn = src.match(/window\.aoFailText = (function\(err, what\) \{[\s\S]*?\n    \});/)[1];
  const L = (ja, en) => (lang === 'en' ? en : ja);
  return new Function('L', 'navigator', 'console', 'return ' + fn)(L, { onLine: true }, { warn() {} });
}
test('a failed save says what to do next, not the system\'s words', () => {
  for (const lang of ['jp', 'en']) {
    const f = fail(lang);
    for (const raw of ['TypeError: Failed to fetch', 'Load failed', 'NetworkError when attempting to fetch resource.', 'JWT expired', 'Permission denied',
      'Cultivar not found', 'Rate limited', 'duplicate key value violates unique constraint "x"', 'canceling statement due to statement timeout', '{}', '']) {
      const out = f({ message: raw }, lang === 'en' ? 'Could not save it' : '保存できませんでした');
      if (raw) assert.ok(!out.includes(raw), raw);
      assert.ok(lang === 'en' ? !/[ぁ-んァ-ヶ一-龠]/.test(out) && /^Could not save it\. /.test(out) : /^保存できませんでした。/.test(out), out);
    }
  }
  assert.strictEqual(fail('jp')('Failed to fetch', '保存できませんでした'), '保存できませんでした。通信を確かめて、もう一度お試しください');
  assert.strictEqual(fail('jp')({ message: 'この名前はもう収録されています' }, 'x'), 'この名前はもう収録されています');
});
test('the reasons the database writes for the reader have English', () => {
  const ui = JSON.parse(read('wireframe/i18n/ui-en.json')).text;
  for (const k of ['この名前はもう収録されています', '文字数が多すぎます。短くしてお試しください。', 'このユーザー名は既に使われています', 'このアカウントは利用を停止しているため、投稿や編集はできません。']) assert.ok(ui[k], k);
});

test('the public pages never use the browser\'s own confirm window', () => {
  const pub = fs.readdirSync(path.join(ROOT, 'wireframe/js')).filter((f) => f.endsWith('.js') && !f.startsWith('admin') && f !== 'membership.js');
  for (const f of pub) {
    const n = (read('wireframe/js/' + f).match(/(?<![\w.])(?:window\.)?confirm\(/g) || []).length;
    assert.strictEqual(n, f === 'dialogs.js' ? 1 : 0, f);   // dialogs.js: only where the browser has no <dialog>
  }
});
test('Back closes the confirm window before anything under it', () => {
  const core = read('wireframe/js/app-core.js');
  const pop = core.slice(core.indexOf("window.addEventListener('popstate'"));
  assert.ok(pop.indexOf('aoConfirmPop') > 0 && pop.indexOf('aoConfirmPop') < pop.indexOf('aoZoomPop'));
});

test('the long-press menu of the home-screen icon: 株を追加 and 自分の株', () => {
  const m = JSON.parse(read('wireframe/manifest.json'));
  assert.deepStrictEqual(m.shortcuts.map((s) => [s.name, s.url]), [['株を追加', '/?do=plant&src=pwa'], ['自分の株', '/mypost?src=pwa']]);
  assert.ok(/if \(act === 'plant'\) \{[\s\S]{0,700}if \(window\.aoOpenPlantForm\) window\.aoOpenPlantForm\(\); return;/.test(read('wireframe/js/archive.js')));
});
