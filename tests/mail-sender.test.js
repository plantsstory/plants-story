// 12-11: every function that sends mail sends from aroidorigins.com first and, while Resend refuses that domain
// (not verified yet), once more from the old plantsstory.com address. The block is copied into each function (they
// are deployed one by one from the dashboard), so this test keeps the copies identical and checks how it behaves.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const F = path.join(__dirname, '..', 'supabase', 'functions');

const senders = fs.readdirSync(F).filter(d => fs.existsSync(path.join(F, d, 'index.ts')))
  .filter(d => fs.readFileSync(path.join(F, d, 'index.ts'), 'utf8').includes('api.resend.com'));
const block = d => {
  const s = fs.readFileSync(path.join(F, d, 'index.ts'), 'utf8');
  const m = s.match(/\/\/ --- Mail sender[\s\S]*?\/\/ --- end mail sender/);
  return m ? m[0] : '';
};

test('every mail-sending function has the same sender block, and no other sender', () => {
  assert.ok(senders.length >= 6, senders.join(','));
  const first = block(senders[0]);
  assert.ok(first, senders[0]);
  for (const d of senders) {
    const s = fs.readFileSync(path.join(F, d, 'index.ts'), 'utf8');
    assert.strictEqual(block(d), first, d + ': the block differs');
    assert.strictEqual((s.match(/api\.resend\.com/g) || []).length, 1, d + ': mail sent around sendMail');
    assert.doesNotMatch(s.replace(first, ''), /from:\s*"/, d + ': a fixed sender outside the block');
    assert.doesNotMatch(s.replace(first, ''), /@plantsstory\.com/, d + ': an old-domain address outside the block');
  }
});

function load(env) {
  const js = block(senders[0])
    .replace('(resendKey: string, mail: Record<string, unknown>): Promise<Response>', '(resendKey, mail)')
    .replace('(from: string)', '(from)');
  const calls = [];
  const statuses = env.statuses.slice();
  const fetch = async (url, init) => {
    calls.push(JSON.parse(init.body).from);
    const status = statuses.shift();
    return { ok: status < 300, status, body: { cancel: async () => {} } };
  };
  const Deno = { env: { get: k => env[k] } };
  const sendMail = new Function('Deno', 'fetch', js + '\nreturn sendMail;')(Deno, fetch);
  return { sendMail, calls };
}

test('sends from aroidorigins.com when it is accepted', async () => {
  const { sendMail, calls } = load({ statuses: [200] });
  const r = await sendMail('k', { to: ['a@example.com'], subject: 's', text: 't' });
  assert.strictEqual(r.status, 200);
  assert.deepStrictEqual(calls, ['Aroid Origins <noreply@aroidorigins.com>']);
});

test('falls back to the old address while the new domain is refused', async () => {
  for (const refused of [403, 422]) {
    const { sendMail, calls } = load({ statuses: [refused, 200] });
    const r = await sendMail('k', { to: ['a@example.com'] });
    assert.strictEqual(r.status, 200);
    assert.deepStrictEqual(calls, ['Aroid Origins <noreply@aroidorigins.com>', 'Aroid Origins <noreply@plantsstory.com>']);
  }
});

test('other failures are not sent twice', async () => {
  const { sendMail, calls } = load({ statuses: [500] });
  const r = await sendMail('k', {});
  assert.strictEqual(r.status, 500);
  assert.strictEqual(calls.length, 1);
});

test('MAIL_FROM can name another sender', async () => {
  const { sendMail, calls } = load({ statuses: [200], MAIL_FROM: 'X <x@aroidorigins.com>' });
  await sendMail('k', {});
  assert.deepStrictEqual(calls, ['X <x@aroidorigins.com>']);
});
