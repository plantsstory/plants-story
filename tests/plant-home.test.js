// ふるさと (12-24): the card on a plant's page, made from the 図鑑 and data/species-maps.json only
const { test } = require('node:test');
const assert = require('node:assert');
const fs = require('fs'), path = require('path');
const W = path.join(__dirname, '..', 'wireframe');
const src = fs.readFileSync(path.join(W, 'js', 'archive.js'), 'utf8').replace(/\r\n/g, '\n');
const maps = JSON.parse(fs.readFileSync(path.join(W, 'data', 'species-maps.json'), 'utf8'));
const from = src.indexOf('  var MONTH_EN = ['), to = src.indexOf('  window.aoPlantHome = function');
assert.ok(from > 0 && to > from, 'the block is in archive.js');
const numOf = src.match(/ {2}function mapNum\(n\)[^\n]+\n {2}function mapRange[^\n]+\n/)[0];
function make(en) {
  return new Function('L', 'T', 'esc', 'sciNameHtml', 'distributionHtml', 'countryOf', 'countryLabel', 'CLIMATE', 'base', numOf + src.slice(from, to) + 'return { homeBred: homeBred, homeUndescribed: homeUndescribed, homeSpecies: homeSpecies };')(
    (a, b) => en ? b : a, k => k, s => String(s), s => s, v => v || '', v => (/Panama/.test(v || '') ? 'Panama' : ''), c => c,
    [['panama', 'パナマ', 'Panama'], ['colombia', 'コロンビア', 'Colombia']], '/');
}
const H = make(false), HE = make(true);
const sp = (name, more) => Object.assign({ displayName: name, author: 'Croat', pubYear: 2020, habitat: 'Panama', tags: [] }, more);

test('every species of the table gives a card without undefined or NaN, in every month and both languages', () => {
  for (const id of Object.keys(maps.sp)) for (let i = 0; i < 12; i++) for (const h of [H, HE]) {
    const html = h.homeSpecies(sp('Anthurium test'), maps.sp[id], i);
    assert.ok(html, id); assert.doesNotMatch(html, /undefined|NaN|null/, id);
  }
});
test('the climate is always said to be of the specimens, not of this plant', () => {
  for (const id of Object.keys(maps.sp)) {
    const o = maps.sp[id], html = H.homeSpecies(sp('Anthurium test'), o, 0);
    if (o.t && o.m) assert.match(html, /この株が採れた場所の値ではありません/, id);
    else assert.doesNotMatch(html, /pl-home__now|pl-home__clim/, id);
    if (o.t && o.m && (o.u || o.n) <= 2) assert.match(html, /確かめられたのは \d 回だけです/, id);
  }
});
test('no table: the author and the distribution only', () => {
  const html = H.homeSpecies(sp('Anthurium test'), null, 0);
  assert.match(html, /Croat（2020 年）/); assert.doesNotMatch(html, /℃/);
});
test('a Hybrid or Clone never gets a climate, and says nothing when the record says nothing', () => {
  const b = { breeder: 'A', namer: '', namingYear: '', parentA: "Anthurium 'X'", parentB: "Anthurium 'Y'", tags: [] };
  assert.match(H.homeBred(b), /'X' × Anthurium 'Y'/); assert.doesNotMatch(H.homeBred(b), /℃|ふるさと/);
  assert.doesNotMatch(H.homeBred(Object.assign({}, b, { tags: ['parentage_unconfirmed'] })), /×/);
  assert.doesNotMatch(H.homeBred(Object.assign({}, b, { parentB: '不明' })), /×/);
  assert.strictEqual(H.homeBred({ tags: [], breederSaid: 'B', creator: 'B' }), '');
});
test('the card of a Hybrid or Clone always says whose words it shows and whether they were checked', () => {
  const b = { breeder: 'A', namer: '', namingYear: '', tags: [], href: '/x/', hasSources: true, recordCount: 1, origin: { source_type: 'ai_research', author: { isAI: true } } };
  assert.match(H.homeBred(b), /AI が調べた記録です。正しいかどうかは、まだ確かめられていません。/); assert.doesNotMatch(H.homeBred(b), /ほかの説/);
  assert.match(H.homeBred(Object.assign({}, b, { recordCount: 2 })), /ほかの説もあります。/);
  const m = H.homeBred(Object.assign({}, b, { hasSources: false, origin: { source_type: 'manual', author: { isAI: false } } }));
  assert.match(m, /投稿した人の記録です。正しいかどうかは、まだ確かめられていません。/); assert.match(m, /図鑑で記録を見る/); assert.match(m, /この名前の説を足す/);
  const v = H.homeBred(Object.assign({}, b, { verifiedAt: '2026-12-24' }));
  assert.match(v, /運営が確かめた記録です。/); assert.doesNotMatch(v, /まだ確かめられていません/);
});
test('an undescribed name says its country only', () => {
  const html = H.homeUndescribed({ originRegion: 'Darién, Panama', tags: [] });
  assert.match(html, /Panama/); assert.doesNotMatch(html, /Darién|℃/);
  assert.strictEqual(H.homeUndescribed({ originRegion: '', habitat: '', tags: [] }), '');
});
