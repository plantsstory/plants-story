// 12-19 js/plants-lazy.js: the plant pages' files (plants.js, plant-register.js, css/ao-new.css) load for the admin
// account only; everyone else downloads none of them and gets the not-found page on /plant/<id>/, as before.
const test = require('node:test');
const assert = require('node:assert');
const vm = require('vm');
const fs = require('fs');
const path = require('path');
const W = path.join(__dirname, '..', 'wireframe');
const SRC = fs.readFileSync(path.join(W, 'js', 'plants-lazy.js'), 'utf8');

function load(opts) {
  opts = opts || {};
  const added = [], nav = [], listeners = {}, store = Object.assign({}, opts.store || {});
  const mk = (tag) => {
    const n = { tag, classList: { contains() { return false; } }, addEventListener(t, f) { (n._l = n._l || {})[t] = f; } };
    return n;
  };
  const document = {
    currentScript: { src: 'https://example.com/js/plants-lazy.js?v=T' },
    getElementById(id) { return id === 'page-plant' ? (document._pp = document._pp || { innerHTML: '' }) : null; },
    createElement: mk,
    head: { appendChild(n) { added.push(n); setTimeout(() => n._l && n._l.load && n._l.load(), 0); } },
    body: { appendChild(n) { added.push(n); setTimeout(() => n.onload && n.onload(), 0); } },
    addEventListener(t, f) { (listeners[t] = listeners[t] || []).push(f); },
    dispatchEvent(e) { (listeners[e.type] || []).forEach(f => f(e)); }
  };
  const localStorage = { getItem: k => (k in store ? store[k] : null), setItem: (k, v) => { store[k] = String(v); }, removeItem: k => { delete store[k]; } };
  const user = opts.user || null;
  const win = { _currentUser: opts.signedInAtLoad ? user : null, currentLang: 'ja',
    _supabaseClient: { auth: { getSession: () => Promise.resolve({ data: { session: user ? { user } : null } }) } } };
  function CustomEvent(type, init) { this.type = type; this.detail = init && init.detail; }
  const ctx = vm.createContext({ window: win, document, localStorage, console, Promise, URL, setTimeout, clearTimeout, CustomEvent,
    navigateTo: (p) => nav.push(p) });
  vm.runInContext(SRC, ctx);
  const auth = (u) => { win._currentUser = u; document.dispatchEvent(new CustomEvent('ao:auth', {})); };
  const tick = () => new Promise(r => setTimeout(r, 20));
  return { win, added, nav, store, auth, tick };
}
const ADMIN = { id: 'a', app_metadata: { role: 'admin' } };
const MEMBER = { id: 'm', app_metadata: {} };

test('a visitor and a member download none of the files', async () => {
  for (const u of [null, MEMBER]) {
    const t = load({ user: u });
    t.auth(u);
    await t.tick();
    assert.deepStrictEqual(t.added, []);
    assert.strictEqual(t.store['ao-plants-admin'], undefined);
  }
});

test('the admin: the stylesheet first, then plants.js and plant-register.js in that order, and the hint is kept', async () => {
  const t = load({ user: ADMIN });
  t.auth(ADMIN);
  await t.tick();
  assert.strictEqual(t.added[0].tag, 'link');
  assert.strictEqual(t.added[0].href, 'https://example.com/css/ao-new.css?v=T');
  assert.deepStrictEqual(t.added.slice(1).map(s => s.src), ['https://example.com/js/plants.js?v=T', 'https://example.com/js/plant-register.js?v=T']);
  assert.strictEqual(t.added[1].async, false);
  assert.strictEqual(t.store['ao-plants-admin'], '1');
  t.auth(ADMIN);   // a token refresh loads nothing twice
  await t.tick();
  assert.strictEqual(t.added.length, 3);
});

test('a browser that was the admin starts at once; a member there drops the hint', async () => {
  const t = load({ user: MEMBER, store: { 'ao-plants-admin': '1' } });
  assert.strictEqual(t.added.length, 1);   // the stylesheet is on its way before any sign-in
  await t.tick();
  assert.strictEqual(t.store['ao-plants-admin'], undefined);
});

test('/plant/<id>/ for anyone but the admin: 読み込み中, then the not-found page; nothing loads', async () => {
  for (const u of [null, MEMBER]) {
    const t = load({ user: u });
    t.win.renderPlantPage(12);
    await t.tick();
    assert.deepStrictEqual(t.nav, ['notfound']);
    assert.deepStrictEqual(t.added, []);
  }
});

test('/plant/<id>/ for the admin loads the files and hands over to plants.js', async () => {
  const t = load({ user: ADMIN });
  const stub = t.win.renderPlantPage;
  const drawn = [];
  // plants.js, when it runs, puts its own renderPlantPage in place
  const origAdd = t.added.push.bind(t.added);
  t.added.push = (n) => { if (n.src && /plants\.js/.test(n.src)) { t.win.renderPlantPage = (id) => drawn.push(id); t.win.aoPlants = { drawEntrySection() {}, drawProfileSection() {} }; } return origAdd(n); };
  stub(12);
  await t.tick(); await t.tick();
  assert.deepStrictEqual(drawn, [12]);
  assert.deepStrictEqual(t.nav, []);
});

test('the styles: ao-new.css holds only the new look and the plant parts; archive.css keeps what everyone has', () => {
  const strip = (c) => c.replace(/\/\*[\s\S]*?\*\//g, '');
  const selectors = (c) => {
    const out = []; let buf = '';
    for (const ch of strip(c)) {
      if (ch === '{') { const s = buf.trim(); if (!s.startsWith('@')) s.split(',').forEach(x => out.push(x.trim().replace(/\s+/g, ' '))); buf = ''; }
      else if (ch === '}' || ch === ';') buf = '';
      else buf += ch;
    }
    return out;
  };
  const moved = selectors(fs.readFileSync(path.join(W, 'css', 'ao-new.css'), 'utf8'));
  assert.ok(moved.length > 400);
  const odd = moved.filter(s => !/^html\.ao-new\b/.test(s) && !/pl-|plant-sheet|#page-plant|preg-/.test(s));
  assert.deepStrictEqual(odd, []);
  const arch = fs.readFileSync(path.join(W, 'css', 'archive.css'), 'utf8');
  assert.ok(!/html\.ao-new/.test(strip(arch)));
  assert.ok(arch.includes('.ps-new { display: none; }') && arch.includes('.photo-sheet__hint-short { display: none; }'));
  // the first paint of a browser that was the admin has the styles (textsize.js, in <head>)
  assert.ok(fs.readFileSync(path.join(W, 'js', 'textsize.js'), 'utf8').includes("'../css/ao-new.css'"));
});
