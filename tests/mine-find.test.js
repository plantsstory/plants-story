// 12-25 自分の株をさがす (js/plants.js): the name search, the order 「記録が古い順」, and what the SQL lets out
// (the SQL scenarios themselves run against Postgres in tests/sql/my-plants-last-record-run.sh).
const { test } = require('node:test');
const assert = require('node:assert');
const fs = require('fs'), path = require('path');
const R = p => fs.readFileSync(path.join(__dirname, '..', p), 'utf8').replace(/\r\n/g, '\n');
const src = R('wireframe/js/plants.js'), core = R('wireframe/js/app-core.js'), css = R('wireframe/css/ao-new.css');
const sql = R('supabase/migrations/20261225110000_my_plants_last_record.sql');
const fold = core.slice(core.indexOf('function foldName(s)'), core.indexOf('function editDistance('));
const part = (a, b) => { const i = src.indexOf(a); assert.ok(i > 0, a); return src.slice(i, src.indexOf(b, i)); };
const F = new Function('entryOf', fold
  + part('  function shown(n)', '  // ') + part('  function bareName(v)', '  function sendBtn(') + part('  function plantName(', '  // ')
  + part('  function plantFound(', '  // the day of each own plant') + part('  function lastFirst(', '  function findTools(')
  + 'return { plantFound, lastFirst };')(n => n === 'Anthurium crystallinum' ? { _aliases: ['クリスタリナム'] } : null);
const P = (n, nick, mark) => ({ cultivar_name: n, nickname: nick || null, seed_mark: mark || null });

test('a plant is found by its name, its 呼び名, its mark and the katakana of the 図鑑', () => {
  const c = P('Anthurium crystallinum', 'HR1', 'self');
  for (const q of ['crysta', 'Anthurium crystallinum', 'くりすたりなむ', 'hr1', 'HR-1', 'self', 'hr1 crysta', 'hr1　crysta']) assert.ok(F.plantFound(c, q), q);
  for (const q of ['regale', 'hr2', 'crysta regale']) assert.ok(!F.plantFound(c, q), q);
  assert.ok(F.plantFound(P("Anthurium 'King of Spades'"), 'king spades'));
});
test('only the genus typed: every plant stays', () => { for (const q of ['anthurium', 'アンスリウム', ' ']) assert.ok(F.plantFound(P('Anthurium regale'), q), q); });
test('記録が古い順: the oldest day first; a plant with no day read yet goes last; the list given is not changed', () => {
  const l = [{ id: 1 }, { id: 2 }, { id: 3 }, { id: 4 }];
  assert.deepStrictEqual(F.lastFirst(l, { 1: '2026-05-01', 2: '2024-01-01', 4: '2024-01-01' }).map(p => p.id), [2, 4, 1, 3]);
  assert.deepStrictEqual(F.lastFirst([{ id: 1, created_at: '2025-01-01T00:00:00Z' }, { id: 2 }], { 1: null, 2: '2024-06-01' }).map(p => p.id), [2, 1]);
  assert.deepStrictEqual(l.map(p => p.id), [1, 2, 3, 4]);
});
test('the days are one\'s own plants\' only, and the function is not for the signed-out', () => {
  assert.match(sql, /auth\.uid\(\) is not null and pl\.user_id = auth\.uid\(\)/);
  assert.match(sql, /revoke all on function public\.my_plants_last_record\(\) from public, anon;/);
  assert.doesNotMatch(sql, /\b(insert|update|delete)\b/i);
});
test('the box and the order are 48px high and 16px, so an iPhone does not zoom in', () => {
  const rule = css.slice(css.indexOf('html.ao-new .pl-find__q, html.ao-new .pl-find__sort {'));
  assert.match(rule.slice(0, rule.indexOf('}')), /height: 48px;[\s\S]*font-size: var\(--fs-body\)/);
});
