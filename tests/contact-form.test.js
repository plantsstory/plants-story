// Contact form (proposal 12-12 #1, #2): the notice is sent through supabase-js, which carries the site key the
// function's gateway asks for, and the form checks the same limits as the server, so a wrong address or a long
// message gets a message on that field instead of "try again later".
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const R = path.join(__dirname, '..');
const forms = fs.readFileSync(path.join(R, 'wireframe/js/forms.js'), 'utf8');
const sql = fs.readFileSync(path.join(R, 'supabase/migrations/20261127110000_abuse_limits.sql'), 'utf8');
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
