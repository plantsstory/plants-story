// 12-29 (owner 「1〜9を全部進める」, 1): the weekly copy — everything is read, nothing personal by its key slips in, and a short or
// failed reading never counts as a copy. The whole way round (read → put back → compare) runs on a real database: tests/sql/backup-run.sh
const test = require('node:test'), assert = require('node:assert'), fs = require('fs'), path = require('path');
const R = path.join(__dirname, '..'), rd = f => fs.readFileSync(path.join(R, f), 'utf8');
const B = require('../scripts/backup/run'), S = require('../scripts/backup/restore'), F = require('../scripts/backup/photos');

test('every page of every table is read, with the key in the body only', async () => {
  const all = { a: Array.from({ length: 1201 }, (_, i) => ({ id: i })), b: [] }, urls = [];
  const call = B.caller('K', async (u, o) => { urls.push(u); const q = JSON.parse(o.body); assert.strictEqual(q.p_key, 'K');
    return { ok: true, json: async () => q.p_table ? all[q.p_table].slice(q.p_offset, q.p_offset + q.p_limit) : { tables: ['a', 'b'], undecided: [], shape: {} } }; });
  const c = await B.copy(call);
  assert.strictEqual(c.rows.a.length, 1201); assert.deepStrictEqual(c.rows.b, []); assert.ok(!urls.some(u => u.includes('K')));
});
test('a refused reading stops the job, and the message does not carry the key', async () => {
  await assert.rejects(B.copy(B.caller('SECRET', async () => ({ ok: false, status: 400, text: async () => 'SECRET' }))), e => /400/.test(e.message) && !/SECRET/.test(e.message));
});
test('addresses inside a record are taken out by their key; the words people wrote stay', () => {
  assert.deepStrictEqual(B.scrub({ id: 1, o: [{ body: 'mail me: a@b.example', ip: '1.2.3.4', author: { name: 'x', email: 'a@b.example', isAI: false } }], description: 'd', shipped: 1 }),
    { id: 1, o: [{ body: 'mail me: a@b.example', author: { name: 'x', isAI: false } }], description: 'd', shipped: 1 });
});
test('a copy with the main tables empty is refused', () => {
  assert.throws(() => B.sane({ rows: { cultivars: [], profiles: [{}], plants: [{}] } }), /cultivars/);
  B.sane({ rows: { cultivars: [{}], profiles: [{}], plants: [{}] } });
});
test('putting back: generated columns are left to the database, a row already there is left alone, quotes cannot break out', () => {
  const shape = { t: { columns: [{ name: 'id', type: 'bigint' }, { name: 'Odd "n"', type: 'text' }, { name: 'g', type: 'text', generated: true }], key: ['id'] } };
  const q = S.putBack('t', [{ id: 1, 'Odd "n"': "it's $ao$", g: 'x' }], shape.t);
  assert.match(q, /insert into public\."t" \("id", "Odd ""n"""\) overriding system value/); assert.match(q, /on conflict do nothing/); assert.ok(q.includes("it''s $ao$"));
});
test('photos: only new ones are fetched, one that left the site stays 50 days, a private one is counted and left', async () => {
  const files = {}, gone = [], asked = [];
  const day = d => new Date(Date.UTC(2026, 11, 29) - d * 864e5).toISOString().slice(0, 10);
  const index = { 'g/old.jpg': {}, 'g/left.jpg': {}, 'g/long.jpg': { gone: day(61) }, 'g/back.jpg': { gone: day(3) } };
  const r = await F.run(['g/old.jpg', 'g/new.jpg', 'pv:u/x.jpg', 'g/back.jpg'], index, { today: day(0), wait: async () => {}, write: (f, b) => { files[f] = String(b); }, remove: f => gone.push(f),
    fetch: async u => { asked.push(u); return u.includes('new') ? { ok: true, headers: { get: () => 'image/jpeg' }, arrayBuffer: async () => Buffer.from('n') } : { ok: false, status: 400, headers: { get: () => '' } }; } });
  assert.strictEqual(asked.length, 2); assert.deepStrictEqual(Object.keys(files), ['gallery-images/g/new.jpg']); assert.deepStrictEqual(gone, ['gallery-images/g/long.jpg']);
  assert.deepStrictEqual(r.index, { 'g/old.jpg': {}, 'g/left.jpg': { gone: day(0) }, 'g/back.jpg': {}, 'g/new.jpg': {} }); assert.deepStrictEqual([r.added, r.unread, r.why], [1, 1, { 'private-images 400': 1 }]);
  await assert.rejects(F.run(['../x.jpg'], {}, {}), /path/);
});
test('the photo addresses come from the photos, the plants and the parents of a cross', () => {
  assert.deepStrictEqual(F.paths({ cultivar_images: [{ storage_path: 'a.jpg' }], plant_photos: [{ storage_path: 'pv:b.jpg' }, { storage_path: null }], cultivars: [{ origins: [{ _type: 'formula', formula: { motherPhoto: 'c.jpg' } }] }, { origins: null }] }).sort(), ['a.jpg', 'c.jpg', 'pv:b.jpg']);
});
test('the admin tells when the last copy was made, and warns when it has stopped', () => {
  const w = {}, src = rd('wireframe/js/admin-backup.js');
  new Function('window', 'document', src)(w, { getElementById: () => null });
  const f = w.aoBackupStatusText, now = Date.parse('2026-12-29T00:00:00Z');
  assert.match(f(null, now).t, /まだ始まっていません/); assert.match(f({ made_at: '2026-12-28T00:00:00Z' }, now).t, /最初の控えを待っています/);
  const ok = f({ made_at: '2026-12-01T00:00:00Z', last_at: '2026-12-27T00:00:00Z', last: { rows: 9, undecided: [] } }, now); assert.strictEqual(ok.warn, false); assert.match(ok.t, /9 件/);
  assert.strictEqual(f({ last_at: '2026-12-10T00:00:00Z' }, now).warn, true); assert.match(f({ last_at: '2026-12-28T00:00:00Z', last: { undecided: ['x'] } }, now).t, /新しい表: x/);
});
test('the private job keeps a copy only after it was put back, for 60 days, and tells the site last', () => {
  const y = rd('scripts/backup/private-repo/backup.yml'), at = s => { const i = y.indexOf(s); assert.ok(i > 0, s); return i; };
  assert.ok(at('run.js "$') < at('--test') && at('--test') < at('upload-artifact') && at('upload-artifact') < at('--done')); assert.match(y, /retention-days: 60/); assert.ok(!/echo.*BACKUP_KEY/.test(y));
});
test('12-29: the live database refuses an update with no where (safeupdate), also inside a function', () => {
  const q = fs.readdirSync(path.join(R, 'supabase/migrations')).filter(f => rd('supabase/migrations/' + f).includes('function public.backup_done')).sort().map(f => rd('supabase/migrations/' + f)).pop();
  assert.match(q, /update public\.backup_key set last_at = now\(\), last = p_note where one;/);
});
test('a refusal is told with its code: only P0001 is about the key', async () => {
  const no = code => B.caller('SECRET', async () => ({ ok: false, status: 400, text: async () => JSON.stringify({ code, message: 'SECRET' }) }))('backup_done', {});
  await assert.rejects(no('21000'), e => /21000/.test(e.message) && !/key|SECRET/.test(e.message)); await assert.rejects(no('P0001'), e => /key may be old/.test(e.message) && !/SECRET/.test(e.message));
});
