// 12-25 「見た目をそろえる」 (docs/design-rules.md): the ONE LOOK block at the end of ao-new.css keeps its own rules.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const read = f => fs.readFileSync(path.join(__dirname, '..', f), 'utf8').replace(/\r\n/g, '\n');
const css = read('wireframe/css/ao-new.css');
const from = css.indexOf('/* ==== ONE LOOK');
const block = css.slice(from).replace(/\/\*[\s\S]*?\*\//g, '').replace(/@keyframes [\w-]+ \{[^}]*\} \}/g, '');

test('ONE LOOK: every rule is under html.ao-new, never on html or body itself', () => {
  assert.ok(from > 0);
  const selectors = block.replace(/@media[^{]*\{/g, '').split('}').map(r => r.split('{')[0].trim()).filter(Boolean);
  assert.ok(selectors.length > 40);
  for (const s of selectors) for (const one of s.split(/,\s*\n/)) assert.match(one.trim(), /^html\.ao-new(\.app-ui)? \S/, one);
  assert.ok(!/touch-action/.test(block));
});

test('ONE LOOK: sizes, corners and colours come from the tokens', () => {
  assert.ok(!/font-size:\s*[\d.]/.test(block));
  // the one square: a sheet that fills the phone's screen
  const full = /html\.ao-new\.app-ui \.sheet-dialog\.sheet-dialog--full \{ border-radius: 0;/;
  assert.match(block, full);
  for (const m of block.replace(full, '').matchAll(/border-radius:\s*([^;}]+)/g)) assert.match(m[1].replace('!important', '').trim(), /^var\(--(ao-r-sm|ao-r-md|ao-r-lg|radius-full)\)( var\(--ao-r-lg\) 0 0)?$/, m[1]);
  assert.deepStrictEqual([...new Set((block.match(/#[0-9a-f]{3,6}\b/gi) || []))], ['#fff']);
});

test('a tool without a picture says 写真なし', () => {
  const t = JSON.parse(read('wireframe/i18n/translations.json')).tools_plate_none;
  assert.deepStrictEqual([t.jp, t.en], ['写真なし', 'No photo']);
  assert.ok(read('wireframe/js/tools.js').includes("tools_plate_none: '写真なし'"));
});
