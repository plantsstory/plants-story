// 12-22 原種の「生え方」と「葉柄の断面」: the words each value needs are written in three places (the page, the AI fill and
// the database check). This keeps them alike, checks the AI fill's guards, and that the page shows only rows that pass.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const R = path.join(__dirname, '..');
const page = require(path.join(R, 'wireframe', 'js', 'traits.js'));
const sql = fs.readFileSync(path.join(R, 'supabase', 'migrations', '20261222200000_species_traits.sql'), 'utf8');
// the newest migration that defines species_trait_ok is the one in the database
const M = path.join(R, 'supabase', 'migrations');
const sqlOk = fs.readdirSync(M).filter((f) => f.endsWith('.sql')).sort().map((f) => fs.readFileSync(path.join(M, f), 'utf8'))
  .filter((s) => s.includes('function public.species_trait_ok(')).pop();

let shared;
test.before(async () => { shared = await import(require('url').pathToFileURL(path.join(R, 'supabase', 'functions', '_shared', 'species-traits.mjs')).href); });

test('the page and the AI fill use the same words, and the database has each of them', () => {
  assert.deepStrictEqual(page.PATTERNS, shared.PATTERNS);
  for (const f of Object.keys(page.PATTERNS)) {
    for (const [v, re] of Object.entries(page.PATTERNS[f])) {
      assert.ok(sqlOk.includes(`when '${v}' then '${re}'`), `${f}/${v}: not in the migration as '${re}'`);
      assert.ok(page.LABELS.jp[v] && page.LABELS.en[v], `${v}: label`);
    }
  }
});

test('a value needs its word in the quote', () => {
  const ok = (f, v, q) => page.supported(f, v, q) && shared.supported(f, v, q);
  const no = (f, v, q) => !page.supported(f, v, q) && !shared.supported(f, v, q);
  assert.ok(ok('habit', ['terrestrial'], 'Terrestrial; stem short'));
  assert.ok(ok('habit', ['terrestrial'], 'Planta terrestris; caudex brevis'));
  assert.ok(ok('habit', ['terrestrial', 'lithophytic'], 'Terrestrial or lithophytic; decumbent'));
  assert.ok(ok('habit', ['hemiepiphytic'], 'Hemiepiphytic; stem'));
  assert.ok(no('habit', ['epiphytic'], 'Hemiepiphytic; stem'));
  assert.ok(no('habit', ['epiphytic'], 'Hemi-epiphytic; stem'));
  assert.ok(no('habit', ['epiphytic'], 'Terrestrial; stem short'));
  assert.ok(ok('petiole', ['subterete', 'sulcate'], 'petiolus subteres, 16.5-34 cm longus, leviter sulcatus;'));
  assert.ok(no('petiole', ['terete'], 'petioles subterete, sulcate'));
  assert.ok(ok('petiole', ['terete', 'ribbed'], 'terete and 7-9 ribbed circumferentially'));
  assert.ok(ok('petiole', ['d_shaped'], 'petioles D-shaped, 4 mm diam.'));
  // 12-23: Spanish, the Latin plural, and "wings"
  assert.ok(ok('habit', ['epiphytic', 'terrestrial'], 'Epífita y terrestre'));
  assert.ok(no('habit', ['epiphytic'], 'Hemiepífita'));
  assert.ok(ok('petiole', ['terete'], 'petiolis … teretibus nec canaliculatis'));
  assert.ok(ok('petiole', ['subterete', 'sulcate'], 'petiolis subteretibus, antice profunde sulcatis'));
  assert.ok(no('petiole', ['terete'], 'petiolis subteretibus'));
  assert.ok(no('petiole', ['terete'], 'petiolis semiteretibus'));
  assert.ok(ok('petiole', ['subterete', 'winged', 'flattened'], 'petioles … subterete, bearing (5)10–14 membranous wings, … flattened adaxially'));
  assert.ok(no('petiole', ['round'], 'petioles terete'));
  assert.ok(no('petiole', ['terete', 'terete'], 'petioles terete'));
  assert.ok(no('petiole', [], 'petioles terete'));
});

test('the rows the migration adds pass the check', () => {
  const rows = [...sql.matchAll(/\('Anthurium [a-z]+', '(habit|petiole)', array\[([^\]]+)\],\s*'((?:[^']|'')+)'/g)];
  assert.strictEqual(rows.length, 10);
  for (const m of rows) {
    const vals = m[2].split(',').map((x) => x.trim().replace(/'/g, ''));
    assert.ok(page.supported(m[1], vals, m[3].replace(/''/g, "'")), m[0]);
  }
});

test('the page shows a row only with a source and the words', () => {
  assert.ok(page.showable({ field: 'habit', vals: ['terrestrial'], quote: 'Terrestrial;', source: 'Croat 2010' }));
  assert.ok(!page.showable({ field: 'habit', vals: ['terrestrial'], quote: 'Terrestrial;', source: '' }));
  assert.ok(!page.showable({ field: 'habit', vals: ['epiphytic'], quote: 'Terrestrial;', source: 'Croat 2010' }));
  assert.strictEqual(page.valueText({ vals: ['terrestrial', 'lithophytic'] }, 'jp'), '地生・岩上生');
  assert.strictEqual(page.valueText({ vals: ['sulcate'] }, 'en'), 'Grooved above (sulcate)');
});

test('12-23 a herbarium label counts for the habit only, with its page and the counts, and is shown apart', () => {
  const row = { field: 'habit', vals: ['terrestrial'], quote: 'Terrestre, pecíolos tetragonales', source: 'W. Vargas WV 9445 (2002), ICESI 1229',
    url: 'https://www.gbif.org/occurrence/3319847373', source_kind: 'specimen', label_counts: { terrestrial: 4, epiphytic: 1 } };
  assert.ok(page.showable(row));
  assert.ok(!page.showable({ ...row, url: null }));
  assert.ok(!page.showable({ ...row, label_counts: null }));
  assert.ok(!page.showable({ ...row, label_counts: { epiphytic: 1 } }));
  assert.ok(!page.showable({ ...row, label_counts: { terrestrial: 0 } }));
  assert.ok(!page.showable({ ...row, field: 'petiole', vals: ['terete'], quote: 'petioles terete' }));
  assert.strictEqual(page.countsTotal(row.label_counts), 5);
  assert.strictEqual(page.countsText({ epiphytic: 1, terrestrial: 4 }, 'jp'), '地生 4・着生 1');
  const m = fs.readFileSync(path.join(M, '20261223120000_species_traits_specimen_labels.sql'), 'utf8');
  for (const k of Object.keys(page.PATTERNS.habit)) assert.ok(m.includes("'" + k + "'"), k);
  // the AI never writes a label as a source
  const url = 'https://www.gbif.org/occurrence/3319847373';
  assert.strictEqual(shared.checkAnswer('habit', { ...row, url }, [row.quote], [url]).source_kind, null);
  const tr = JSON.parse(fs.readFileSync(path.join(R, 'wireframe', 'i18n', 'translations.json'), 'utf8'));
  for (const k of ['trait_label_quote', 'trait_specimen', 'trait_label_counts']) assert.ok(tr[k] && tr[k].jp && tr[k].en, k);
});

test('the AI fill keeps only words read from a fetched page', () => {
  const url = 'https://www.aroid.org/gallery/croat/0330004.pdf';
  const read = ['Terrestrial; stem short, less than 20 cm long; internodes short, 2.5 cm diam.; cataphylls pale green'];
  const a = { vals: ['terrestrial'], quote: 'Terrestrial; stem short, less than 20 cm long;', source: 'Croat & Vannini 2010, Aroideana 33: 162', url, source_kind: 'protologue' };
  assert.ok(shared.checkAnswer('habit', a, read, [url]));
  // words the model wrote but no page gave
  assert.strictEqual(shared.checkAnswer('habit', { ...a, quote: 'Terrestrial herb of wet forest' }, read, [url]), null);
  // a page not fetched in this run
  assert.strictEqual(shared.checkAnswer('habit', a, read, ['https://example.org/other']), null);
  // a value the words do not say
  assert.strictEqual(shared.checkAnswer('habit', { ...a, vals: ['epiphytic'] }, read, [url]), null);
  // no source
  assert.strictEqual(shared.checkAnswer('habit', { ...a, source: '' }, read, [url]), null);
  // line breaks and OCR hyphens on the page do not stop a true quote
  assert.ok(shared.checkAnswer('habit', a, ['Terres-\ntrial;  stem\nshort, less than 20 cm long;'], [url]));
});

test('12-23 the petiole quote names the petiole, and one "…" may leave out the sizes', () => {
  const url = 'https://archive.org/details/biostor-12340';
  const read = ['LEAVES erect-spreading; petioles 28-45 cm long, 4-7 mm diam., te-\nrete, heavily tinged red-violet; geniculum 2.3-2.5 cm long, weakly sulcate; INFLORESCENCE spreading; peduncle 30 cm long, terete'];
  const a = { vals: ['terete'], quote: 'petioles … terete', source: 'Croat 1983, Ann. Missouri Bot. Gard. 70(2): 211-420', url, source_kind: 'redescription' };
  const check = (o, texts) => shared.checkAnswer('petiole', { ...a, ...o }, texts || read, [url]);
  assert.strictEqual(check({}).quote, 'petioles … terete');
  assert.ok(check({ quote: 'petioles ... terete' }));
  assert.ok(check({ quote: 'petioles terete' }, ['petioles terete, sometimes tinged red-violet at base']));
  assert.ok(check({ quote: 'petiolis teres' }, ['foliorum petiolis teres']));
  // a sheathed petiole is still the petiole
  assert.ok(check({}, ['petioles sheathed 3-7 cm at base, terete, green']));
  // the shape alone: could be the peduncle
  assert.strictEqual(check({ quote: 'terete' }), null);
  // the words of another part of the plant
  assert.strictEqual(check({ vals: ['sulcate'], quote: 'petioles … weakly sulcate' }), null);
  assert.strictEqual(check({}, ['petioles 28-45 cm long, green; peduncle 30 cm long, terete']), null);
  // too far apart, the wrong way round, in two texts, or more than one part left out
  assert.strictEqual(check({}, ['petioles green, ' + 'matte, '.repeat(40) + 'terete']), null);
  assert.strictEqual(check({}, ['terete stems; petioles green']), null);
  assert.strictEqual(check({}, ['petioles green', 'terete']), null);
  assert.strictEqual(check({ quote: 'petioles … 4-7 mm diam., … rete' }), null);
  // a later petiole clause still counts when the first one does not fit
  assert.ok(check({}, ['petioles longer than the blade; ' + read[0]]));
  // the page and the database accept the same quote
  assert.ok(page.supported('petiole', ['terete'], 'petioles … terete'));
  // the habit needs no organ
  assert.ok(shared.checkAnswer('habit', { ...a, vals: ['terrestrial'], quote: 'Terrestrial;' }, ['Terrestrial; stem short'], [url]));
});

test('the site loads traits.js before archive.js, and the service worker keeps it', () => {
  const idx = fs.readFileSync(path.join(R, 'wireframe', 'index.html'), 'utf8');
  assert.ok(idx.indexOf('js/traits.js') > 0 && idx.indexOf('<script src="js/traits.js') < idx.indexOf('<script src="js/archive.js'));
  assert.ok(fs.readFileSync(path.join(R, 'wireframe', 'sw.js'), 'utf8').includes("'./js/traits.js?v=' + ASSET_VERSION"));
  const adm = fs.readFileSync(path.join(R, 'wireframe', 'admin.html'), 'utf8');
  assert.ok(adm.indexOf('js/traits.js') > 0 && adm.indexOf('js/traits.js') < adm.indexOf('js/admin-traits.js'));
});

test('the species label gets the two rows before 検証, from the table, and nothing when empty', async () => {
  const SRC = fs.readFileSync(path.join(R, 'wireframe', 'js', 'archive.js'), 'utf8');
  const m = SRC.match(/  var _traits = \{\};[\s\S]*?(?=  function renderSpecimen\()/);
  assert.ok(m, 'trait code is in archive.js');
  const T = (k) => ({ spec_habit: '生え方', spec_petiole: '葉柄の断面', trait_quote: '記載文', trait_protologue: '原記載', trait_redescription: '再記載' })[k] || k;
  const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;');
  const rows = { 1: [
    { field: 'petiole', vals: ['sulcate'], quote: 'petioles sharply sulcate adaxially', source: 'Ortiz et al. 2020, Phytotaxa 467(1): 10', url: 'https://example.org/a.pdf', source_kind: 'protologue' },
    { field: 'habit', vals: ['terrestrial'], quote: 'Terrestrial;', source: 'Ortiz et al. 2020', url: null, source_kind: null },
    { field: 'habit', vals: ['epiphytic'], quote: 'Terrestrial;', source: 'bad row' }
  ], 2: [] };
  const win = { AoTraits: page, currentLang: 'jp', _aoSpecD: { id: 1 },
    _supabaseClient: { from: () => ({ select: () => ({ eq: (k, id) => Promise.resolve({ data: rows[id], error: null }) }) }) } };
  const fakeEl = () => {
    const box = { html: '<verify>', querySelector: (q) => (q === '.specimen__cell--verify' ? { insertAdjacentHTML: (w, h) => { box.html = h + box.html; } } : q === '.specimen__cell--trait' ? (box.html.includes('trait') ? {} : null) : null) };
    return { isConnected: true, box, querySelector: (q) => (q === '.specimen' ? box : null) };
  };
  const api = new Function('window', 'T', 'esc', m[0] + '; return { fillTraits: fillTraits };')(win, T, esc);
  const el = fakeEl();
  api.fillTraits(el, 1);
  await new Promise((r) => setTimeout(r, 10));
  const h = el.box.html;
  assert.ok(h.indexOf('生え方') < h.indexOf('葉柄の断面') && h.indexOf('葉柄の断面') < h.indexOf('<verify>'), h);
  assert.ok(h.includes('地生') && h.includes('上面に溝') && h.includes('原記載: <a href="https://example.org/a.pdf"'));
  assert.ok(!h.includes('着生'), 'a row the quote does not say is not shown');
  // a second draw of the same page uses the rows it has, once
  api.fillTraits(el, 1);
  assert.strictEqual(el.box.html, h);
  win._aoSpecD = { id: 2 };
  const el2 = fakeEl();
  api.fillTraits(el2, 2);
  await new Promise((r) => setTimeout(r, 10));
  assert.strictEqual(el2.box.html, '<verify>');
});
