// 12-15 改善提案 1〜3: paused membership not shipped, small parent photos that open by keyboard, photo shrink lets go
// Run: node --test tests/proposals-1215.test.js
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const W = path.join(__dirname, '..', 'wireframe');
const read = f => fs.readFileSync(path.join(W, f), 'utf8');
function extract(src, name) {
  const start = src.indexOf('function ' + name + '(');
  if (start < 0) throw new Error(name + ' not found');
  let depth = 0;
  for (let i = src.indexOf('{', start); i < src.length; i++) {
    if (src[i] === '{') depth++; else if (src[i] === '}') { depth--; if (depth === 0) return src.slice(start, i + 1); }
  }
}

// ---------- 1. membership ----------
test('the paused membership is not in the page, the core script or the CSP', () => {
  const html = read('index.html'), core = read('js/app-core.js');
  assert.ok(!html.includes('id="paywall-modal"'), 'modal not in index.html');
  assert.ok(!/pay\.jp/.test(html), 'no PAY.JP in the CSP');
  assert.ok(!/js\.pay\.jp|payjp-subscribe|create-checkout|Payjp\(/.test(core), 'no checkout code in app-core.js');
  assert.ok(!/<script[^>]+membership\.js/.test(html), 'membership.js not loaded by the page');
  assert.ok(!read('sw.js').includes('membership.js'), 'not kept ahead by the service worker while paused');
});

test('membership.js keeps the modal and the checkout, ready to turn back on', () => {
  const m = read('js/membership.js');
  ['id="paywall-modal"', 'id="payjp-card-element"', 'https://js.pay.jp/v2/pay.js', '/functions/v1/create-checkout',
    '/functions/v1/payjp-subscribe', '/functions/v1/payjp-cancel', 'window.aoMember'].forEach(s => assert.ok(m.includes(s), s));
  assert.ok(!m.includes('psExport('), 'names stay defined in app-core.js');
  new vm.Script(m);   // parses
});

test('the names other scripts call do nothing while paused and load membership.js when on', async () => {
  const core = read('js/app-core.js');
  const a = core.indexOf('  var _memberLoading = null;');
  const b = core.indexOf("if (!window._MEMBER_PAUSED) loadMembership()");
  assert.ok(a > 0 && b > a);
  const added = [];
  const ctx = {
    window: { _MEMBER_PAUSED: true, PlantStory: {}, aoAsset: p => p + '?v=X' }, URL,
    document: { createElement: () => ({}), body: { appendChild: s => { added.push(s); ctx.window.aoMember = { showPaywallModal: x => { ctx.called = x; } }; s.onload(); } } },
    showToast: () => {}, _coreScriptSrc: 'https://aroidorigins.com/js/app-core.js?v=X'
  };
  ctx.psExport = (n, v) => { ctx.window[n] = v; };
  vm.createContext(ctx);
  vm.runInContext(core.slice(a, b), ctx);
  ctx.window.showPaywallModal('pricing');
  assert.equal(added.length, 0, 'paused: nothing loaded');
  ctx.window._MEMBER_PAUSED = false;
  ctx.window.showPaywallModal('pricing');
  await new Promise(r => setTimeout(r, 0));
  assert.equal(added.length, 1);
  assert.equal(added[0].src, 'https://aroidorigins.com/js/membership.js?v=X');
  assert.equal(ctx.called, 'pricing');
});

// ---------- 2. parent photos ----------
function formula(lang, local) {
  const src = read('js/pages.js');
  const ctx = {
    currentLang: lang,
    escHtml: s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;'),
    window: {
      aoParentPhotoUrl: p => /^pv:/.test(p) ? '' : 'https://x.supabase.co/storage/v1/object/public/gallery-images/' + p,
      localPhotoUrl: (p, w) => local && local[p] ? '/p/' + local[p] + '-' + (w <= 240 ? 240 : 480) + '.webp' : ''
    }
  };
  vm.createContext(ctx);
  vm.runInContext(extract(src, 'buildFormulaHtml'), ctx);
  return ctx.buildFormulaHtml({ formula: { parentA: 'A. crystallinum', parentB: 'A. warocqueanum', motherPhoto: 'seedling-parents/x/mother_1.jpg', fatherPhoto: 'pv:u/seedling-parents/x/father_1.jpg' } }, true, {});
}

test('the round photo is a small copy, the enlarged view keeps the original', () => {
  const h = formula('ja', { 'seedling-parents/x/mother_1.jpg': 'aaaaaaaaaaaaaaaa' });
  assert.match(h, /src="\/p\/aaaaaaaaaaaaaaaa-240\.webp"/);
  assert.match(h, /data-full="https:\/\/x\.supabase\.co\/storage\/v1\/object\/public\/gallery-images\/seedling-parents\/x\/mother_1\.jpg"/);
  // no copy yet: the original, as before
  const h2 = formula('ja', {});
  assert.match(h2, /src="https:\/\/x\.supabase\.co\/storage\/v1\/object\/public\/gallery-images\/seedling-parents\/x\/mother_1\.jpg"/);
});

test('the round photo is a button and its words follow the language', () => {
  const ja = formula('ja', {}), en = formula('en', {});
  assert.equal((ja.match(/<button type="button" class="parent-photo-open"/g) || []).length, 2);
  assert.ok(!/Mother \(母\)|Father \(父\)/.test(ja + en), 'no mixed label');
  assert.ok(ja.includes('>母株<') && ja.includes('>父株<') && ja.includes('aria-label="母株の写真を拡大"') && ja.includes('data-title="母株：A. crystallinum"'));
  assert.ok(en.includes('>Mother<') && en.includes('>Father<') && en.includes('aria-label="Enlarge the photo of the mother plant"') && en.includes('data-title="Mother: A. crystallinum"'));
});

test('the dialog opens from the button and shows the original', () => {
  const d = read('js/dialogs.js');
  assert.ok(d.includes(".parent-photo-display .parent-photo-open"));
  assert.ok(d.includes("getAttribute('data-full')"));
  assert.ok(!d.includes('dlgImg.src = el.src;'));
});

test('public seedlings\' parent photos get deploy-time copies, private ones never', () => {
  const B = require('../scripts/build-photos');
  const rows = [
    { origins: [{ _type: 'formula', formula: { motherPhoto: 'sp/a/m.jpg', fatherPhoto: 'pv:u/sp/a/f.jpg' } }, { body: 'x' }] },
    { origins: [{ _type: 'formula', formula: { motherPhoto: 'sp/a/m.jpg', fatherPhoto: 'sp/b/f.jpg' } }] },
    { origins: null }, { origins: [{ _type: 'formula', formula: { motherPhoto: 'G/1.jpg' } }] }
  ];
  assert.deepEqual(B.parentPhotoPaths(rows, ['G/1.jpg']), ['sp/a/m.jpg', 'sp/b/f.jpg']);
});

// ---------- 3. photo shrink ----------
test('shrinking a photo lets go of its address, the decoded original and the canvas', async () => {
  const src = read('js/forms.js');
  const made = [], revoked = [], canvases = [];
  class FakeImage {
    set src(v) { this._src = v; if (v) setTimeout(() => this.onload && this.onload(), 0); }
    get src() { return this._src; }
    removeAttribute(n) { if (n === 'src') this._src = ''; }
  }
  const ctx = {
    Image: FakeImage, File: class { constructor(parts, name, o) { this.name = name; this.type = o.type; } },
    URL: { createObjectURL: () => { const u = 'blob:' + made.length; made.push(u); return u; }, revokeObjectURL: u => revoked.push(u) },
    document: { createElement: () => { const c = { getContext: () => ({ drawImage() {} }), toBlob: (cb, type) => cb({ type }) }; canvases.push(c); return c; } },
    Promise, setTimeout, Math, Error
  };
  vm.createContext(ctx);
  vm.runInContext(extract(src, 'compressImage'), ctx);
  const fake = { name: 'a.jpg' };
  const img = new FakeImage(); img.naturalWidth = 4000; img.naturalHeight = 3000;
  ctx.Image = function () { const i = new FakeImage(); i.naturalWidth = 4000; i.naturalHeight = 3000; ctx.last = i; return i; };
  const out = await ctx.compressImage(fake);
  assert.equal(out.type, 'image/webp');
  assert.equal(out.name, 'a.webp');
  assert.deepEqual(revoked, made, 'every address made is let go');
  assert.equal(ctx.last.src, '', 'the original is not kept');
  assert.equal(canvases[0].width, 0, 'canvas emptied');
  // a file that cannot be read lets go too
  ctx.Image = function () { const i = new FakeImage(); Object.defineProperty(i, 'src', { set(v) { this._s = v; if (v) setTimeout(() => this.onerror(), 0); }, get() { return this._s; } }); return i; };
  await assert.rejects(ctx.compressImage(fake));
  assert.deepEqual(revoked, made);
});

test('the 送信中 previews let their addresses go', () => {
  const src = read('js/forms.js');
  const i = src.indexOf('var clearPending = function()');
  assert.ok(src.slice(i, i + 300).includes('URL.revokeObjectURL'));
});
