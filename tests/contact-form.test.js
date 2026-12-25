// Contact form (proposal 12-12 #1, #2): the notice is sent through supabase-js, which carries the site key the
// function's gateway asks for, and the form checks the same limits as the server, so a wrong address or a long
// message gets a message on that field instead of "try again later".
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const R = path.join(__dirname, '..');
const forms = fs.readFileSync(path.join(R, 'wireframe/js/forms.js'), 'utf8');
const sql = fs.readFileSync(path.join(R, 'supabase/migrations/20261225120000_contact_account_deletion.sql'), 'utf8');
const fnStart = sql.indexOf('function public.submit_contact_message');
const contactSql = sql.slice(fnStart, sql.indexOf('$$;', fnStart));

test('the notice goes through functions.invoke, never a bare fetch with no key', () => {
  assert.match(forms, /functions\.invoke\('contact-notify'/);
  assert.doesNotMatch(forms, /fetch\([^)]*contact-notify/);
  const toml = fs.readFileSync(path.join(R, 'supabase/config.toml'), 'utf8');
  assert.match(toml, /\[functions\.contact-notify\]\s*\nverify_jwt = true/);
});

test('the form limits are the server limits', () => {
  const max = JSON.parse(forms.match(/var CONTACT_MAX = (\{[^}]+\})/)[1].replace(/(\w+):/g, '"$1":'));
  assert.match(contactSql, new RegExp('length\\(p_name\\) > ' + max.name + '\\b'));
  assert.match(contactSql, new RegExp('length\\(p_email\\) > ' + max.email + '\\b'));
  assert.match(contactSql, new RegExp('length\\(p_message\\) > ' + max.message + '\\b'));
  const jsRe = forms.match(/var CONTACT_EMAIL_RE = \/(.+)\/;/)[1];
  assert.ok(contactSql.includes("p_email !~ '" + jsRe + "'"), 'same address pattern as the server');
});

test('the address check accepts ordinary addresses and refuses broken ones', () => {
  const re = new RegExp(forms.match(/var CONTACT_EMAIL_RE = \/(.+)\/;/)[1]);
  for (const ok of ['a@b.co', 'name.surname+tag@example.co.jp']) assert.ok(re.test(ok), ok);
  for (const bad of ['name', 'name@', 'name@example', '@example.com', 'a b@example.com']) assert.ok(!re.test(bad), bad);
});

test('every server refusal has its own message, and the new messages have English', () => {
  for (const e of ['Invalid email', 'Invalid message', 'Invalid name', 'Rate limited']) assert.ok(forms.includes("err === '" + e + "'"), e);
  const en = JSON.parse(fs.readFileSync(path.join(R, 'wireframe/i18n/ui-en.json'), 'utf8'));
  for (const jp of ['メールアドレスの形が正しくありません（例: name@example.com）', 'メッセージは5000文字以内にしてください', 'お名前は100文字以内で入力してください']) {
    assert.ok(en.text[jp], jp);
  }
  assert.ok(en.rules.some(r => new RegExp(r[0]).test('メッセージは5000文字以内にしてください（今 5123文字）')));
});

test('every category of the form is one the server keeps, and the admin pages can name it (12-25: アカウントの削除)', () => {
  const read = f => fs.readFileSync(path.join(R, f), 'utf8');
  const sel = read('wireframe/index.html').match(/<select[^>]*id="contact-category">([\s\S]*?)<\/select>/)[1];
  const values = [...sel.matchAll(/<option value="(\w+)" data-i18n="(\w+)">([^<]+)</g)];
  assert.ok(values.some(v => v[1] === 'account_deletion'));
  const kept = contactSql.match(/p_category not in \(([^)]+)\)/)[1];
  const tr = JSON.parse(read('wireframe/i18n/translations.json'));
  for (const [, v, key, ja] of values) {
    assert.ok(kept.includes("'" + v + "'"), v);
    assert.strictEqual(tr[key].jp, ja); assert.ok(tr[key].en, key);
    for (const f of ['wireframe/js/admin-contact.js', 'wireframe/js/admin-inbox.js']) assert.match(read(f), new RegExp('CAT = \\{[^}]*\\b' + v + ': '), f);
    assert.match(read('supabase/functions/contact-notify/index.ts'), new RegExp('\\b' + v + ': "'));
  }
  assert.ok(tr.contact_account_template.jp && tr.contact_account_template.en);
});

test('the outline waits for the word list, never the key itself; it follows the language and goes when untouched (12-25)', async () => {
  const at = forms.indexOf('window.prefillContact = function'), end = forms.indexOf('\n(function() {', forms.indexOf("e.target.id !== 'contact-category'"));
  const tr = JSON.parse(fs.readFileSync(path.join(R, 'wireframe/i18n/translations.json'), 'utf8'));
  const sel = { id: 'contact-category', value: 'general', querySelector: () => ({}) }, msg = { value: '' }, on = {};
  let ready;
  const ctx = { window: {}, translations: {}, lang: 'jp', setTimeout, _translationsReady: new Promise(r => { ready = r; }),
    document: { getElementById: id => id === 'contact-category' ? sel : msg, addEventListener: (n, f) => { (on[n] = on[n] || []).push(f); } } };
  ctx.t = k => ctx.translations[k] ? ctx.translations[k][ctx.lang] : k;
  require('vm').runInNewContext(forms.slice(at, end), ctx);
  const tick = () => new Promise(r => setTimeout(r, 0));
  const choose = async v => { sel.value = v; on.change.forEach(f => f({ target: sel })); await tick(); };
  ctx.window.prefillContact('account_deletion'); await tick();
  assert.strictEqual(sel.value, 'account_deletion'); assert.strictEqual(msg.value, '');
  ctx.translations = tr; ready(); await tick();
  assert.strictEqual(msg.value, tr.contact_account_template.jp);
  ctx.lang = 'en'; on['ao:lang'].forEach(f => f()); assert.strictEqual(msg.value, tr.contact_account_template.en);
  await choose('bug'); assert.strictEqual(msg.value, '');
  await choose('account_deletion'); assert.strictEqual(msg.value, tr.contact_account_template.en);
  msg.value += 'Aroid'; await choose('general'); assert.ok(msg.value.endsWith('Aroid'), 'what was written stays');
  msg.value = ''; ctx.window.prefillContact('shop'); await tick(); assert.strictEqual(msg.value, tr.contact_shop_template.en);
});
