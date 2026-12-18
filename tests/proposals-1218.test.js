// 12-18 daily proposals (all four): the POWO country counts in the served /locality/ page, the offline page's words
// on draft photos, 16px sort selects (no iPhone zoom), and 「本文へ移動」 that stays on the page.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const ROOT = path.join(__dirname, '..');
const W = path.join(ROOT, 'wireframe');
const read = p => fs.readFileSync(path.join(ROOT, p), 'utf8');

test('1. the POWO section is written into the static locality page, with the counts and the source', () => {
  const P = require('../scripts/lib/locality-powo');
  const d = P.load();
  assert.strictEqual(d.rows.length, 27);
  assert.strictEqual(d.total, 1460);
  const html = P.sectionHtml(d, en => en === 'Colombia' ? 'https://aroidorigins.com/locality/colombia/' : '');
  assert.ok(html.includes('アンスリウムの原種が自生する国'));
  assert.ok(html.includes('<a href="https://aroidorigins.com/locality/colombia/">コロンビア</a>'));
  assert.ok(html.includes('エクアドル') && html.includes('435種'));
  assert.ok(html.includes('全部で 1,460種'));
  assert.ok(html.includes('出典　POWO'));
  assert.strictEqual((html.match(/<li>/g) || []).length, 27);
  const s = P.summary(d);
  assert.ok(/コロンビア 458種、エクアドル 435種、パナマ 297種/.test(s), s);
  assert.ok(s.includes('1,460'));
  const gen = read('scripts/generate-static-pages.js');
  assert.ok(gen.includes("require('./lib/locality-powo')"));
  assert.ok(gen.includes('description: LocalityPowo.summary(powo)'));
  assert.ok(gen.includes('LocalityPowo.sectionHtml(powo'));
  assert.ok(gen.includes('<article id="static-entry" class="container static-entry"><h1 class="detail-title">産地索引</h1>'));
});

test('2. the offline page says the draft photos are kept', () => {
  const h = read('wireframe/offline.html');
  assert.ok(!h.includes('写真は残らない'));
  assert.ok(!h.includes('Photos are not kept'));
  assert.ok(h.includes('入れた文字と選んだ写真は、この端末に下書きとして残っています'));
  assert.ok(h.includes('and the photos you chose are kept on this device as a draft'));
  assert.ok(read('wireframe/js/forms-post.js').includes("'ao-draft-photos'"), 'the photos really are kept');
});

test('3. the sort and kind selects are 16px, so iPhone does not zoom on tap', () => {
  const css = read('wireframe/css/archive.css');
  const rule = css.match(/\.sort-select, \.filter-select \{[^}]*\}/)[0];
  assert.ok(/font-size: 1rem;/.test(rule), rule);
  assert.ok(/\.shop-sort \{[^}]*font-size: 1rem;/.test(css));
  assert.ok(/html \{\s*font-size: 16px;/.test(read('wireframe/css/reset.css')));
});

test('4. 「本文へ移動」 is the first thing Tab reaches, and it stays on the page', () => {
  const h = read('wireframe/index.html');
  const body = h.slice(h.indexOf('<body>'));
  const first = body.match(/<(a|button|input|select|textarea)\b[^>]*>/)[0];
  assert.ok(first.includes('class="skip-to-content"'), first);
  assert.ok(body.includes('class="skip-to-content">本文へ移動</a>'));
  assert.ok(h.includes('<main id="app-main"'));
  assert.strictEqual(JSON.parse(read('wireframe/i18n/ui-en.json')).text['本文へ移動'], 'Skip to content');
  const js = read('wireframe/js/textsize.js');
  assert.ok(js.includes(".closest('.skip-to-content')") && js.includes('e.preventDefault()'));
  assert.ok(h.indexOf('js/textsize.js') < h.indexOf('<body>'), 'loaded in <head>, works from the first paint');
});
