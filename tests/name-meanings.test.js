// 名前の意味 (12-24): data/name-meanings.json and the line it draws at the top of a 原種's label
const { test } = require('node:test');
const assert = require('node:assert');
const fs = require('fs'), path = require('path');
const R = path.join(__dirname, '..'), W = path.join(R, 'wireframe');
const D = JSON.parse(fs.readFileSync(path.join(W, 'data', 'name-meanings.json'), 'utf8'));
const src = fs.readFileSync(path.join(W, 'js', 'archive.js'), 'utf8').replace(/\r\n/g, '\n');

test('every meaning has both languages, a name and at least one quoted source', () => {
  for (const [id, m] of Object.entries(D)) {
    assert.match(id, /^\d+$/); assert.match(m.n, /^Anthurium [a-z]+$/, id);
    assert.match(m.ja, /。$/, id); assert.match(m.en, /[.]$/, id); assert.doesNotMatch(m.en, /[ぁ-んァ-ヶ一-龠]/, id);
    assert.doesNotMatch(m.ja, /\d\s*(cm|mm)|推測|と思われ|おそらく|かもしれ/, id);
    assert.ok(m.src.length >= 1, id);
    for (const s of m.src) { assert.ok(s.q.length >= 4 && s.q.split(/\s+/).length <= 20, id); assert.ok(s.t.length > 5, id); assert.match(s.u, /^https?:\/\/[^\s]+$/, id); }
  }
});
test('no source that refuses automated reading, and no copy of one', () => {
  for (const [id, m] of Object.entries(D)) for (const s of m.src)
    assert.doesNotMatch(s.u, /aroid\.org|aroidsociety|aroidpedia|exoticaesoterica|web\.archive|logeion|anastrophe|mobot\.org\/mobot|powo\.|biodiversitylibrary/, id);
});
test('a meaning without a stated reason says so, or says only what the source shows', () => {
  for (const [id, m] of Object.entries(D)) if (/を合わせた言葉|という意味の言葉/.test(m.ja) && !/書いて|としています/.test(m.ja)) assert.match(m.ja, /理由/, id);
});
test('the line: first in the label, only for the same species, nothing for one not in the file', () => {
  const from = src.indexOf('  function meaningCell(m) {'), to = src.indexOf('  // 生え方・葉柄の断面 (12-22): only what');
  assert.ok(from > 0 && to > from);
  const win = { currentLang: 'jp' }, esc = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;');
  const fill = new Function('window', 'T', 'esc', '_means', src.slice(from, to) + 'return fillMeaning;')(win, k => k, esc, D);
  const draw = d => { let h = '|first|'; const box = { querySelector: () => (h.includes('--mean') ? {} : null), insertAdjacentHTML: (w, x) => { h = x + h; } }; win._aoSpecD = d; fill({ querySelector: () => box }, d); fill({ querySelector: () => box }, d); return h; };
  const id = Object.keys(D)[0], h = draw({ id: +id, displayName: D[id].n });
  assert.ok(h.startsWith('<div') && h.endsWith('|first|') && h.split('specimen__cell--mean').length === 2, h);
  assert.strictEqual(draw({ id: +id, displayName: 'Anthurium other' }), '|first|');
  assert.strictEqual(draw({ id: 999999, displayName: D[id].n }), '|first|');
});
test('the static pages use the same file, and a 原種 heading does not invite records', () => {
  const g = fs.readFileSync(path.join(R, 'scripts', 'generate-static-pages.js'), 'utf8');
  assert.ok(g.includes('meaningHtml(c, false)') && g.includes('meaningHtml(c, true)'));
  assert.match(fs.readFileSync(path.join(W, 'js', 'plants.js'), 'utf8'), /contains\('is-species'\)\s*\? L\('名前の情報（出典つき）'/);
});

/* ---------- the AI's drafts (12-24): _shared/name-meaning.mjs, and what the deploy writes ---------- */
let S;
test.before(async () => { S = await import(require('url').pathToFileURL(path.join(R, 'supabase', 'functions', '_shared', 'name-meaning.mjs')).href); });
const U = 'https://archive.org/details/x', D2 = 'http://www.calflora.net/botanicalnames/pageD.html';
const READS = [{ url: U, text: 'The species is named in honor of Libby Besse, long-time bene-\nfactor. Leaves pallid.' }, { url: D2, text: "deb'ilis: weak, frail" }];
const word = { ja: 'ラテン語で「弱い」という意味の言葉です。', en: 'The word is Latin for "weak".' };
const reason = { ja: 'Libby Besse への献名です。', en: 'It is named in honor of Libby Besse.' };
const wsrc = { for: 'word', quote: "deb'ilis: weak, frail", source: 'Charters', url: D2 };
const rsrc = { for: 'reason', quote: 'named in honor of Libby Besse, long-time benefactor', source: 'Croat 2005', url: U };
const run = (a, reads, fetched) => S.checkMeaning(a, reads || READS, fetched || [U, D2]);

test('AI draft: a stated reason is kept; without one the sentence that says so is added by the server', () => {
  const m = run({ word, reason, reason_by: 'author', sources: [wsrc, rsrc] });
  assert.strictEqual(m.level, 'author'); assert.strictEqual(m.src.length, 2); assert.doesNotMatch(m.ja, /確かめられていません/);
  const w = run({ word, reason: null, sources: [wsrc] });
  assert.strictEqual(w.level, 'word'); assert.ok(w.ja.endsWith(S.NO_REASON.ja) && w.en.endsWith(S.NO_REASON.en));
});
test('AI draft: a reason whose quote does not state one is thrown away (the mistake of 12-24)', () => {
  const m = run({ word, reason: { ja: '葉が淡いことから名付けられました。', en: 'It is named for its pale leaves.' }, reason_by: 'author', sources: [wsrc, { for: 'reason', quote: 'Leaves pallid', source: 'Croat', url: U }] });
  assert.strictEqual(m.level, 'word'); assert.doesNotMatch(m.ja, /葉が淡い/); assert.strictEqual(m.src.length, 1);
});
test('AI draft: only words read on that very page, on a page fetched in this run', () => {
  assert.strictEqual(run({ word, sources: [{ ...wsrc, quote: 'weak and lame' }] }), null);
  assert.strictEqual(run({ word, sources: [{ ...wsrc, url: U }] }), null);
  assert.strictEqual(run({ word, sources: [wsrc] }, READS, [U]), null);
  assert.ok(run({ word, sources: [wsrc] }, [{ url: '', text: "deb'ilis: weak, frail" }]), 'a citation of a PDF names no page');
  assert.strictEqual(run({ word, sources: [] }), null); assert.strictEqual(run(null), null);
});
test('AI draft: sites that refuse are never a source, guesses and sizes never a sentence', () => {
  for (const u of ['https://www.aroid.org/a', 'http://www.mobot.org/mobot/latindict/x', 'https://web.archive.org/web/2020/https://x.org', 'https://logeion.uchicago.edu/debilis'])
    assert.strictEqual(run({ word, sources: [{ ...wsrc, url: u }] }, [{ url: u, text: wsrc.quote }], [u]), null, u);
  assert.ok(!S.isBlocked('https://www.missouribotanicalgarden.org/a.pdf') && S.isBlocked('nonsense'));
  for (const ja of ['おそらく「弱い」という意味です。', '「弱い」という意味と思われます。', '弱いという意味です', '葉は 30 cm になる名前です。'])
    assert.strictEqual(run({ word: { ja, en: word.en }, sources: [wsrc] }), null, ja);
  assert.ok(run({ word: { ja: 'ラテン語で「すばらしい」という意味の言葉です。', en: word.en }, sources: [wsrc] }));
});
test('AI draft: the reasons already on the site would pass the reason check, plain descriptions would not', () => {
  for (const q of ['has been dedicated to M. Warocque, an eminent Belgian amateur', 'He was also honoured in Araceae with the Colombian Anthurium forgetii', 'The epithet refers to the leaf', 'nommé en l’honneur de', 'at whose request the plant is named as above']) assert.ok(S.saysReason(q), q);
  for (const q of ['Crece en los bosques occidentales', 'spadix tenuiter cylindricus pallidiflorus', 'supra maculis discoloribus marmoratis']) assert.ok(!S.saysReason(q), q);
});
test('the deploy writes published rows only, in the shape the page reads', () => {
  const B = require(path.join(R, 'scripts', 'build-name-meanings.js'));
  const row = { cultivar_id: 5, name: 'Anthurium x', ja: 'a。', en: 'a.', src: [{ q: 'q', t: 't', u: U, use: 'word' }], status: 'approved' };
  assert.deepStrictEqual(B.fileOf([row, { ...row, cultivar_id: 6, status: 'draft' }, { ...row, cultivar_id: 7, src: [] }]), { 5: { n: 'Anthurium x', ja: 'a。', en: 'a.', src: [{ q: 'q', t: 't', u: U }] } });
  assert.strictEqual(B.textOf(D), fs.readFileSync(path.join(W, 'data', 'name-meanings.json'), 'utf8').replace(/\r\n/g, '\n'));
  const y = fs.readFileSync(path.join(R, '.github', 'workflows', 'deploy.yml'), 'utf8');
  assert.ok(y.indexOf('build-name-meanings.js') > 0 && y.indexOf('build-name-meanings.js') < y.indexOf('generate-static-pages.js'));
});
test('a new species: the traits and the meaning start side by side, and the meaning is only ever a draft', () => {
  const pc = fs.readFileSync(path.join(R, 'supabase', 'functions', 'post-check', 'index.ts'), 'utf8');
  assert.match(pc, /call\("species-traits"[^\n]+call\("name-meaning"/);
  const f = fs.readFileSync(path.join(R, 'supabase', 'functions', 'name-meaning', 'index.ts'), 'utf8');
  assert.ok(f.includes('status: "draft"') && !f.includes('"approved"') && f.includes('budgetGate(db)') && f.includes('blocked_domains: BLOCKED'));
});

test('12-25: the 由来 of a 原種 is closed to visitors on the page, in the edit form and in the database', () => {
  const f = fs.readFileSync(path.join(W, 'js', 'forms-post.js'), 'utf8');
  assert.match(f, /originCard\.classList\.toggle\('d-none', speciesRecordLocked\(type\)\)/);
  assert.match(f, /p_origins: recordLocked \? null : dbOrigins/);
  const q = fs.readFileSync(path.join(R, 'supabase', 'migrations', '20261225090000_species_origin_lock.sql'), 'utf8');
  assert.ok(q.includes('before update of origins on public.cultivars') && q.includes('public.is_admin()') && q.includes('full join'));
  const q2 = fs.readFileSync(path.join(R, 'supabase', 'migrations', '20261225100000_species_origin_lock_new.sql'), 'utf8');
  assert.ok(q2.includes('before insert or update of origins, type on public.cultivars') && q2.includes('full join') && /TG_OP = 'INSERT' then\s+NEW\.origins := '\[\]'::jsonb;/.test(q2));
});
