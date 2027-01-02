// 12-29 (owner 「1〜9を全部進める」): the open proposals gone through again, first the ones that need no SQL:
// 6 a 成長記録 that could not be read, 7 the short notices in English, 8 the contact form as a link
const test = require('node:test'), assert = require('node:assert'), fs = require('fs'), path = require('path');
const R = path.join(__dirname, '..'), rd = f => fs.readFileSync(path.join(R, f), 'utf8').replace(/\r\n/g, '\n');
const P = rd('wireframe/js/plants.js');
const cut = (from, to) => { const a = P.indexOf(from), b = P.indexOf(to, a); assert.ok(a > 0 && b > a, from); return P.slice(a, b); };

// the 成長記録 part on its own, with a page that only counts how often it is drawn
function growth(answers) {
  const drawn = [];
  const src = cut('  var _ev = {};', '  function evSort(') + cut('  function evSort(', '  function loadEvents(')
    + cut('  function tlPartHtml(p) {', '  // この名前の説を足す') + cut('  function syncEvents(s, p, again) {', '  // 成長記録: the days of')
    + cut('  function timelineHtml(p, events) {', '  function wireTimeline(');
  const env = { L: ja => ja, tlRows: e => e, TL_FIRST: 20, evAddBtn: () => '[追加]', tlRowsHtml: (p, r) => r.map(x => '<' + x.note + '>').join(''), isShown: () => true, pageEl: () => page,
    loadEvents: () => Promise.resolve(answers.shift()), redrawTl: (s, p) => { s._tl = api.tlPartHtml(p); drawn.push(s._tl); } };
  const api = new Function(...Object.keys(env), src + '\nreturn { tlPartHtml, syncEvents };')(...Object.values(env));
  const p = { id: 7, mine: true }, page = { _plant: p, _tl: api.tlPartHtml(p) };
  return { p, page, drawn, sync: async again => { api.syncEvents(page, p, again); await new Promise(r => setImmediate(r)); return page._tl; } };
}
const ev = (id, note) => ({ id, on_date: '2026-12-0' + id, note });

test('6: a failed reading keeps the events and 「出来事を追加」, and says so with もう一度', async () => {
  const g = growth([[ev(1, '植え替え')], null, [ev(1, '植え替え'), ev(2, '開花')]]);
  assert.match(await g.sync(), /\[追加\].*<植え替え>/s);
  const t = await g.sync();
  assert.match(t, /\[追加\]/); assert.match(t, /<植え替え>/); assert.match(t, /いまの内容を確かめられませんでした/); assert.match(t, /data-pl-tl-again/);
  const u = await g.sync(true);
  assert.match(u, /<開花>/); assert.ok(!u.includes('data-pl-tl-again'));
});
test('6: nothing read yet: the part stands there with もう一度, and never says there are no events', async () => {
  const g = growth([null, null, []]);
  const t = await g.sync();
  assert.match(t, /成長記録を読み込めませんでした/); assert.ok(!t.includes('[追加]') && !t.includes('植え替えや開花などの日を記録できます'));
  await g.sync(true); assert.strictEqual(g.drawn.length, 2, 'drawn again after もう一度, so the button can be pressed again');
  assert.match(await g.sync(true), /\[追加\].*植え替えや開花などの日を記録できます/s);
});
test('6: someone else\'s plant with no events still shows nothing', async () => {
  const g = growth([[]]); g.p.mine = false;
  assert.match(await g.sync(), /d-none/);
});

test('7: every short notice written straight into showToast has its English', () => {
  const ui = JSON.parse(rd('wireframe/i18n/ui-en.json')), rules = ui.rules.map(r => [new RegExp(r[0]), r[1]]);
  const en = s => ui.text[s] || (rules.find(r => r[0].test(s)) || [])[1];
  const skip = ['カード情報を入力してください', 'お知らせの登録を取り消しました', '取り消せませんでした。時間をおいてお試しください', '品種IDが不明です', '無料投稿枠（', '無料投稿枠: あと'];   // paused membership, admin
  const miss = [];
  for (const f of ['app-core', 'archive', 'pages', 'forms', 'forms-post', 'dialogs', 'band', 'blocks', 'find', 'climate']) {
    const s = rd('wireframe/js/' + f + '.js');
    for (const m of s.matchAll(/showToast\('((?:[^'\\]|\\.)*[ぁ-んァ-ヶ一-龥](?:[^'\\]|\\.)*)'(\s*\+)?/g)) if (!m[2] && !en(m[1]) && !skip.includes(m[1])) miss.push(f + ': ' + m[1]);
  }
  assert.deepStrictEqual(miss, []);
  for (const [k, v] of [['ログインできませんでした: access denied', 'Could not sign in: access denied'], ['記録 3 件・写真 12 枚を書き出しました', 'Exported 3 records and 12 photos'], ['「A. regale」のページを見る →', 'See the page for A. regale →'], ['写真 2 枚も戻しました ·', 'Your photos are back too ·']]) {
    const r = rules.find(x => x[0].test(k)); assert.ok(r, k); assert.strictEqual(k.replace(r[0], r[1]), v);
  }
  for (const v of Object.values(ui.text)) assert.ok(v.trim());
});
test('7: the lines at the top of 自分の株 follow the language', () => {
  const s = rd('wireframe/js/archive.js'), f = s.slice(s.indexOf('window.drawMyUpdates = function'), s.indexOf('  // back after 30+ minutes away'));
  const h = upd('en').updatesHtml({ photos: [{ name: 'A' }], records: [{ name: 'B' }], verified: [{ name: 'C' }], as_parent: [{ name: 'D', parent: 'E' }], comments: [{ name: 'F', n: 1 }], parent_asks: [{ plant_id: 1, parent: 'G', name: 'H', role: 'from' }] }, 'Since');
  assert.strictEqual(h.match(/<li>/g).length, 6); assert.ok(!/[ぁ-んァ-ヶ一-龥]/.test(h), h);
  assert.ok(f.includes("L('この 2 週間', 'The last two weeks')"));
});
test('8: the notes about a hidden plant or one left out of the 図鑑 open the contact form', () => {
  const link = new Function('esc', 'base', cut('  function contactLink(words) {', '  // 「図鑑から外す」') + 'return contactLink;')(x => x, () => '/en/');
  assert.strictEqual(link('contact form'), '<a href="/en/contact/" data-nav="contact">contact form</a>');
  assert.strictEqual(P.split("contactLink('お問い合わせ')").length, 3);
  assert.ok(!/お問い合わせから聞けます/.test(P));
});

// ---- 3 ----
const AR = rd('wireframe/js/archive.js');
const acut = (from, to) => { const a = AR.indexOf(from), b = AR.indexOf(to, a); assert.ok(a > 0 && b > a, from); return AR.slice(a, b); };
const upd = (lang) => new Function('L', 'esc', 'window', acut('  function updatesCount(', '  // how many updates there are') + '\nreturn { updatesCount, updatesHtml };')(
  (ja, en) => lang === 'en' ? en : ja, s => String(s).replace(/</g, '&lt;').replace(/"/g, '&quot;'), { entryPathOf: n => n.toLowerCase().replace(/ /g, '-') });
const ask = { plant_id: 5, parent: 'Anthurium crystallinum', name: "Anthurium 'Dark Mama'", role: 'mother' };
const none = { success: true, photos: [], records: [], verified: [], as_parent: [], parent_asks: [], comments: [] };

test('3: a request waiting for an answer and comments light the dot, with the photos and records', () => {
  const u = upd('ja');
  assert.strictEqual(u.updatesCount(none), 0); assert.strictEqual(u.updatesCount(null), 0);
  assert.strictEqual(u.updatesCount({ ...none, parent_asks: [ask] }), 1);
  assert.strictEqual(u.updatesCount({ ...none, comments: [{ name: 'x', n: 3 }] }), 1);
  assert.strictEqual(u.updatesCount({ success: true, photos: [1], records: [1], verified: [1] }), 3, 'before the SQL: as it was');
});
test('3: the request stands first, under its own heading, and its link opens the plant with the two buttons', () => {
  const h = upd('ja').updatesHtml({ ...none, parent_asks: [ask], photos: [{ name: 'A' }] }, '前回から');
  assert.match(h, /^<p class="mypost-updates__head">つながりの確認<\/p>/);
  assert.match(h, /href="\/plant\/5\/" data-ao-plant="5"/);
  assert.match(h, /<i>Anthurium 'Dark Mama'<\/i> の母株に、あなたの <i>Anthurium crystallinum<\/i>/);
  assert.ok(h.indexOf('前回から') > h.indexOf('data-ao-plant'));
  assert.match(upd('en').updatesHtml({ ...none, parent_asks: [ask] }, ''), /as the mother of <i>Anthurium 'Dark Mama'<\/i>/);
});
test('3: a comment line says how many and opens the name; no news, no heading', () => {
  const h = upd('ja').updatesHtml({ ...none, comments: [{ name: 'Anthurium sp. #12', n: 2 }] }, '前回から');
  assert.match(h, /data-nav="cultivar" data-key="Anthurium sp. #12"/); assert.match(h, /コメントが 2 件/); assert.ok(!h.includes('つながりの確認'));
  assert.strictEqual(upd('ja').updatesHtml(none, '前回から'), '');
  assert.ok(!upd('ja').updatesHtml({ ...none, parent_asks: [ask] }, '前回から').includes('前回から'));
});
test('3: the lines stand above the plants, whatever the list of names holds; one line a name, with how many', () => {
  const page = rd('wireframe/index.html'), a = page.indexOf('id="mypost-updates"');
  assert.ok(a > page.indexOf('id="mypost-desc"') && a < page.indexOf('id="mypost-grid"'));
  const mine = acut('  function loadMine() {', '  // home-screen hint');
  assert.ok(mine.indexOf('window.drawMyUpdates($(') < mine.indexOf('if (!rows.length)'), 'before the list, also when it is empty');
  const two = { ...none, photos: [{ name: 'A' }, { name: 'B' }, { name: 'A' }], records: [{ name: 'A' }, { name: 'A' }, { name: 'A' }] };
  const h = upd('ja').updatesHtml(two, '前回から');
  assert.deepStrictEqual(h.match(/<li>.*?<\/li>/g), ['<li><i>A</i> に写真が 2 枚足されました</li>', '<li><i>B</i> に写真が足されました</li>', '<li><i>A</i> に記録が 3 件足されました</li>']);
  assert.match(upd('en').updatesHtml(two, ''), /2 photos were added to <i>A<\/i>/);
});

// ---- 4 ----
test('4: past the day\'s 50 plants the reason is said, and no もう一度 that cannot work', () => {
  const said = [];
  const src = cut('  function dayLimitText(', '  // the sheet closed when 株のページを作る') + cut('  function failQuick(', '  // ======');
  const f = new Function('L', 'toast', 'quickCreate', src + '\nreturn failQuick;')(ja => ja, (t, e, o) => said.push([t, !!(o && o.action)]), () => {});
  f({}, { hint: 'plants_day', message: 'x' }); f({}, { message: 'boom' }); f({});
  assert.match(said[0][0], /1 日 50 株まで/); assert.strictEqual(said[0][1], false);
  assert.deepStrictEqual(said[1], ['株を追加できませんでした', true]); assert.deepStrictEqual(said[2], said[1]);
  assert.strictEqual((P.match(/failQuick\(job, r\.error\)|refused\('', r\.error\)|dayLimitText\(r2?\.error\)/g) || []).length, 4, 'every place that adds a plant');
});

// ---- 5 ----
test('5: a merge the database stopped says what is on the name', () => {
  const A = rd('wireframe/js/admin-verify.js'), a = A.indexOf('  function mergeStopText('), b = A.indexOf('\n  }\n', a); assert.ok(a > 0);
  const f = new Function(A.slice(a, b + 5) + 'return mergeStopText;')();
  const t = f("Anthurium 'X'", { error: 'has_records', origins: 1, comments: 2, linked: 0 });
  assert.match(t, /由来 1 件/); assert.match(t, /コメント 2 件/); assert.ok(!t.includes('つながり')); assert.match(t, /まとめていません/);
  assert.strictEqual(f('x', { error: 'same' }), '');
});
