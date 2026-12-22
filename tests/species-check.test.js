// The check when a new species name is made (owner 12-20): GBIF / IPNI / WCVP only, never the AI; a match adds the
// database record, anything else adds nothing; the kind is never confirmed. Also the mail and push texts.
// species-db.ts is TypeScript for the edge runtime: its types are stripped with Node's own stripper to run it here.
// Run: node --test tests/species-check.test.js
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { pathToFileURL } = require('url');
const { stripTypeScriptTypes } = require('node:module');

const SRC = path.join(__dirname, '..', 'supabase', 'functions', '_shared', 'species-db.ts');
const tmp = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'ao-species-')), 'species-db.mjs');
fs.writeFileSync(tmp, stripTypeScriptTypes(fs.readFileSync(SRC, 'utf8'), { mode: 'strip' }));
const mod = import(pathToFileURL(tmp).href);
const pc = import('../supabase/functions/_shared/post-check.mjs');

const realFetch = global.fetch;
const realLog = console.log;
function fakeGbif(known, { down = false } = {}) {
  const calls = [];
  global.fetch = async (url) => {
    url = String(url);
    calls.push(url);
    const res = (body, ok = true) => ({ ok, status: ok ? 200 : 500, json: async () => body, text: async () => '' });
    if (down) throw new Error('network');
    if (url.includes('anthropic') || url.includes('openai')) throw new Error('AI must not be called');
    const q = decodeURIComponent((url.match(/[?&](?:name|q)=([^&]+)/) || [])[1] || '').toLowerCase();
    if (url.includes('/species/match')) {
      const hit = known[q];
      return res(hit ? { usageKey: hit.key, status: 'ACCEPTED', canonicalName: q.replace(/^./, (c) => c.toUpperCase()), rank: 'SPECIES', scientificName: hit.sci, matchType: 'EXACT' }
        : { matchType: 'NONE' });
    }
    if (url.includes('/species/search')) return res({ results: [] });
    if (/\/species\/\d+\/distributions/.test(url)) return res({ results: [{ source: 'WCVP', locality: 'Colombia' }] });
    if (/\/species\/\d+$/.test(url)) {
      const k = +url.match(/\/species\/(\d+)$/)[1];
      const hit = Object.values(known).find((h) => h.key === k);
      return res({ canonicalName: hit.name, authorship: hit.authors, publishedIn: hit.pub });
    }
    if (url.includes('/occurrence/search')) return res({ facets: [] });
    if (url.includes('ipni.org/api')) return res({ results: [] });
    return res({}, false);
  };
  return calls;
}
function fakeDb(row) {
  const db = { row: JSON.parse(JSON.stringify(row)), updates: [], appended: [] };
  db.from = () => {
    const q = {
      update(fields) { return { eq: async () => { db.updates.push(fields); Object.assign(db.row, fields); return { error: null }; } }; },
      select() { return q; }, eq() { return q; },
      maybeSingle: async () => ({ data: db.row, error: null }),
    };
    return q;
  };
  db.rpc = async (name, args) => {
    assert.equal(name, 'append_ai_origin');
    db.appended.push(args.p_origin);
    db.row.origins = (db.row.origins || []).concat([args.p_origin]);
    return { data: { success: true }, error: null };
  };
  return db;
}
const KNOWN = { 'anthurium crystallinum': { key: 2872001, sci: 'Anthurium crystallinum Linden & André', name: 'Anthurium crystallinum', authors: 'Linden & André', pub: 'Ill. Hort. 20: 113 (1873)' } };
const fresh = (name, extra) => Object.assign({ id: 7, cultivar_name: name, genus: 'Anthurium', type: 'species', origins: [], ai_status: 'completed', ai_research_data: null, tags: ['from_plant', 'quick_post', 'needs_kind'] }, extra || {});

test.after(() => { global.fetch = realFetch; console.log = realLog; });
test.beforeEach(() => { console.log = () => {}; });

test('an accepted GBIF name: the database record is added, ai_status completed, the kind still waits', async () => {
  const m = await mod;
  const calls = fakeGbif(KNOWN);
  const db = fakeDb(fresh('Anthurium crystallinum'));
  const r = await m.speciesCheckOnCreate(db, db.row);
  assert.equal(r.result, 'matched');
  assert.equal(r.authors, 'Linden & André');
  assert.equal(r.year, '1873');
  assert.equal(db.appended.length, 1);
  assert.equal(db.appended[0].source_type, 'ipni_powo');
  assert.equal(db.appended[0].provenance, 'ai');
  assert.equal('verified' in db.appended[0], false);
  assert.equal(db.row.ai_status, 'completed');
  assert.equal(db.row.ai_research_data.db_check.result, 'matched');
  assert.ok(db.row.ai_research_data.researched_at);
  assert.ok(db.row.tags.includes('needs_kind'), 'never confirmed here');
  assert.ok(calls.every((u) => /gbif\.org|ipni\.org/.test(u)), calls.join('\n'));
  // a second run does nothing (the record is there)
  assert.equal(await m.speciesCheckOnCreate(db, db.row), null);
  assert.equal(db.appended.length, 1);
});

test('aff. / cf. / sp. and names GBIF does not accept: nothing added, no AI, ai_status cleared', async () => {
  const m = await mod;
  for (const name of ['Anthurium aff. crystallinum', 'Anthurium cf. crystallinum', "Anthurium sp. 'Peru'"]) {
    const calls = fakeGbif(KNOWN);
    const db = fakeDb(fresh(name));
    const r = await m.speciesCheckOnCreate(db, db.row);
    assert.equal(r.result, 'not_found', name);
    assert.equal(r.reason, 'qualifier', name);
    assert.deepEqual(calls, [], name + ': no look-up at all');
    assert.equal(db.appended.length, 0);
    assert.equal(db.row.ai_status, null);
  }
  const calls = fakeGbif(KNOWN);
  const db = fakeDb(fresh('Anthurium crystalinum'));   // a misspelling
  const r = await m.speciesCheckOnCreate(db, db.row);
  assert.equal(r.result, 'not_found');
  assert.equal(r.reason, 'no_match');
  assert.equal(db.appended.length, 0);
  assert.equal(db.row.ai_status, null);
  assert.ok(!calls.some((u) => /powo\.science/.test(u)), 'the legacy POWO search is not tried');
});

test('GBIF down: nothing added, ai_status kept, the check says so', async () => {
  const m = await mod;
  fakeGbif(KNOWN, { down: true });
  const db = fakeDb(fresh('Anthurium crystallinum'));
  const r = await m.speciesCheckOnCreate(db, db.row);
  assert.equal(r.result, 'error');
  assert.equal(db.appended.length, 0);
  assert.equal(db.row.ai_status, 'completed');
});

test('only new species entries that no research has touched', async () => {
  const m = await mod;
  assert.equal(m.wantsSpeciesCheck(fresh('Anthurium crystallinum', { type: 'clone' })), false);
  assert.equal(m.wantsSpeciesCheck(fresh('Anthurium crystallinum', { ai_status: 'researching' })), false);
  assert.equal(m.wantsSpeciesCheck(fresh('Anthurium crystallinum', { ai_research_data: { researched_at: '2026-12-01' } })), false);
  assert.equal(m.wantsSpeciesCheck(fresh('Anthurium crystallinum', { origins: [{ source_type: 'ipni_powo', body: 'x' }] })), false);
  assert.equal(m.wantsSpeciesCheck(fresh('Anthurium crystallinum', { origins: [{ source_type: 'manual', body: 'mine' }] })), true);
  assert.equal(m.wantsSpeciesCheck(fresh('Anthurium crystallinum')), true);
});

test('the mail and the notification say the name, the kind, GBIF and who; link to the entry', async () => {
  const p = await pc;
  const row = { id: 42, cultivar_name: 'Anthurium crystallinum', type: 'species', tags: ['from_plant', 'quick_post', 'needs_kind'] };
  const dbc = { result: 'matched', name: 'Anthurium crystallinum', authors: 'Linden & André', year: '1873' };
  const mail = p.arrivalMail([{ row, dbc, who: 'はな', flags: [] }]);
  assert.equal(mail.subject, '[Aroid Origins] 新しい投稿: Anthurium crystallinum（原種・GBIF 一致／確認待ち）');
  assert.match(mail.text, /GBIF で一致: Anthurium crystallinum Linden & André 1873/);
  assert.match(mail.text, /投稿した人: はな/);
  assert.match(mail.text, /admin\.html\?open=quick&entry=42/);
  const push = p.arrivalPush([{ row, dbc, who: 'はな' }]);
  assert.deepEqual([push.title, push.body], ['新しい投稿', 'Anthurium crystallinum（原種・GBIF 一致／確認待ち）・はな さん']);
  assert.equal(push.url, 'https://aroidorigins.com/admin.html?open=quick&entry=42');
  // aff.: not found; それ以外; a full post (not quick) opens the entry page
  const aff = p.arrivalMail([{ row: { ...row, cultivar_name: 'Anthurium aff. crystallinum' }, dbc: { result: 'not_found', reason: 'qualifier' }, who: '' }]);
  assert.equal(aff.subject, '[Aroid Origins] 新しい投稿: Anthurium aff. crystallinum（原種・GBIF になし／確認待ち）');
  const other = p.arrivalPush([{ row: { id: 5, cultivar_name: "Anthurium 'Ace'", type: 'clone', tags: ['parentage:unknown', 'needs_kind'] }, dbc: null, who: '' }]);
  assert.equal(other.body, "Anthurium 'Ace'（それ以外／確認待ち）・名前のない人");
  assert.equal(p.arrivalUrl([{ row: { id: 9, cultivar_name: "Anthurium 'X'", type: 'clone', tags: ['parentage:hybrid'] } }]), 'https://aroidorigins.com/admin.html?open=entry&entry=9');
  // several in one run: one mail, one notification
  const two = p.arrivalMail([{ row, dbc, who: 'a' }, { row: { ...row, id: 43, cultivar_name: 'Anthurium sp.' }, dbc: { result: 'not_found', reason: 'qualifier' }, who: 'b' }]);
  assert.match(two.subject, /新しい投稿 2 件: Anthurium crystallinum、Anthurium sp\./);
  // a line break in a name cannot break the subject
  assert.doesNotMatch(p.arrivalMail([{ row: { ...row, cultivar_name: 'Anthurium a\nBcc: x' }, dbc: null }]).subject, /\n/);
});

test('a repeated database record is not added again (12-22, the three records of that day)', async () => {
  const { nothingNew } = await mod;
  const wOld = {"source_type":"ipni_powo","first_description":"G.M.Barroso, Bol. Soc. Venez. Ci. Nat. 26: 151, fig (1965)","native_region":"Panama, Colombia, Costa Rica, Nicaragua","structured":{"author_name":"G.M.Barroso","publication_year":1965,"type_locality":"Pavones (published as 'Turones' in the protologue), near Turrialba, Cartago, Costa Rica, 700 m","collector":"K. Wendlinger","known_habitats":"Panama, Colombia, Costa Rica, Nicaragua"}};
  const wNew = {"source_type":"ipni_powo","first_description":"G.M.Barroso, Bol. Soc. Venez. Ci. Nat. 26: 151 (1965)","native_region":"Colombia, Costa Rica, Nicaragua, Panama","structured":{"author_name":"G.M.Barroso","publication_year":1965,"type_locality":null,"collector":null,"known_habitats":"Colombia, Costa Rica, Nicaragua, Panama"}};
  const yOld = {"source_type":"ipni_powo","first_description":"Matuda, Anales Inst. Biol. Univ. Nac. México 32: 151 (1962)","native_region":"Mexico","structured":{"author_name":"Matuda","publication_year":1962,"type_locality":null,"collector":null,"known_habitats":"Mexico"}};
  const rOld = {"source_type":"ipni_powo","first_description":"Linden, Belgique Hort. xvi. 200 (1866)","native_region":"Peru","structured":{"author_name":"Linden","publication_year":1866,"type_locality":null,"collector":null,"known_habitats":"Peru"}};
  const rNew = {"source_type":"ipni_powo","first_description":"Linden, Ann. Hort. Belge Étrangère 16: 200 (1866)","native_region":"Peru","structured":{"author_name":"Linden","publication_year":1866,"type_locality":null,"collector":null,"known_habitats":"Peru"}};
  assert.equal(nothingNew(wNew, [wOld]), true, 'the figure, the order of the countries and a fuller old record do not matter');
  assert.equal(nothingNew(yOld, [yOld]), true);
  assert.equal(nothingNew(rNew, [rOld]), false, 'another publication is news');
  assert.equal(nothingNew({ ...rNew, first_description: 'Linden, Belgique Hort. 16: 200 (1866)' }, [rOld]), true, 'xvi is 16');
  assert.equal(nothingNew(wOld, [wNew]), false, 'a type locality and a collector are news');
  assert.equal(nothingNew({ ...yOld, native_region: 'Mexico, Guatemala' }, [yOld]), false, 'a new country is news');
  assert.equal(nothingNew(yOld, [{ ...yOld, source_type: 'manual' }]), false, "a person's record never counts");
  assert.equal(nothingNew(yOld, []), false);
  assert.equal(nothingNew(yOld, null), false);
});
