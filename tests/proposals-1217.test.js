// 12-17 daily proposals: Japanese left in the English view (update notice, 特商法, report dialog and more), no
// autocorrect in the name search boxes and the cross (母・父) boxes, the glossary's F2 / self / sib in the 12-11
// notation, and the privacy policy's outside services (no jsDelivr; translations and the post check send text to
// Anthropic; GBIF).
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const W = path.join(__dirname, '..', 'wireframe');
const read = f => fs.readFileSync(path.join(W, f), 'utf8');

test('every data-i18n key on the page has an English text', () => {
  const t = JSON.parse(read('i18n/translations.json'));
  const html = read('index.html');
  for (const m of html.matchAll(/data-i18n(?:-placeholder|-list|-html)?="([A-Za-z0-9_]+)"/g)) {
    assert.ok(t[m[1]] && t[m[1]].en, m[1]);
  }
});

test('English for the notices and messages named in the proposal', () => {
  const en = JSON.parse(read('i18n/ui-en.json')).text;
  for (const k of ['新しいバージョンがあります', '更新', '送信中...', '送信に失敗しました', '読み込めませんでした', 'もう一度', '並び順', '関連リンク（任意）']) {
    assert.ok(en[k], k);
  }
  const d = read('js/dialogs.js');
  assert.match(d, /function askPh\(ask\)/);
  assert.match(d, /other: \{[^}]*phEn: 'Add details\.\.\.'/);
});

test('name search boxes and the cross boxes do not correct or capitalise', () => {
  const html = read('index.html');
  const inputs = [...html.matchAll(/<input type="search"[^>]*>/g)].map(m => m[0])
    .concat([...html.matchAll(/<input[^>]*placeholder="(?:母|父)（[^>]*>/g)].map(m => m[0]));
  assert.ok(inputs.length >= 16);
  for (const tag of inputs) {
    assert.match(tag, /autocapitalize="off"/, tag);
    assert.match(tag, /autocorrect="off"/, tag);
    assert.match(tag, /spellcheck="false"/, tag);
  }
});

test('glossary: F only counts generations, self / S and sib explained, in both languages', () => {
  const html = read('index.html');
  assert.match(html, /<dt id="g-f1">F1 \/ F2 \/ sib<\/dt><dd>F は何代目かを示すだけ/);
  assert.match(html, /<dt id="g-self">self \/ S<\/dt>/);
  assert.doesNotMatch(html, /F2 は F1 同士を交配した第2世代/);
  const block = JSON.parse(read('i18n/ui-en.json')).blocks['#page-glossary .glossary-body'];
  assert.match(block, /<dt id="g-f1">F1 \/ F2 \/ sib<\/dt>/);
  assert.match(block, /<dt id="g-self">self \/ S<\/dt>/);
  assert.match(read('js/archive.js'), /\['self', 'g-self'\]/);
});

test('privacy policy: no jsDelivr, AI and GBIF as they are used', () => {
  const html = read('index.html');
  const t = JSON.parse(read('i18n/translations.json')).privacy_4_list;
  for (const s of [html, t.jp, t.en]) assert.doesNotMatch(s, /jsDelivr/);
  assert.match(t.jp, /訳す下書き/);
  assert.match(t.jp, /区分と綴りを点検/);
  assert.match(t.en, /GBIF/);
});
