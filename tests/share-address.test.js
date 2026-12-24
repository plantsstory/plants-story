// Old share links (functions/v1/share) go straight to the page's address (proposal 12-12 #3), the same one the
// share button gives (getShareUrl, EntryMeta.slug). The function is deployed on its own, so it keeps a copy of slug().
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const E = require('../wireframe/js/entry-meta.js');
const src = fs.readFileSync(path.join(__dirname, '..', 'supabase', 'functions', 'share', 'index.ts'), 'utf8');
const block = src.match(/\/\/ --- page address[\s\S]*?\/\/ --- end page address/)[0]
  .replace(/export function/, 'function')
  .replace(/\(rest: string\): string \| null/, '(rest)')
  .replace(/\(genus: string, name: string\): string/, '(genus, name)')
  .replace(/\(s: string\)/g, '(s)');
const F = new Function('SITE_URL', block + '\n; return { slug, pageUrl };')('https://aroidorigins.com/');

const NAMES = ["'Ace of Spades'", 'sp. "Peru"', 'aff. besseae', "papillilaminum 'Ree Garden'", 'wendlingeri',
  "carlablackiae 'HR1' × carlablackiae 'HR2'", 'André', 'ひなた', "''Burle Marx's Flame''", "'Mystique a88'"];

test('the function names a page exactly as the site does', () => {
  for (const n of NAMES) assert.strictEqual(F.slug(n), E.slug(n), n);
});

test('an old link lands on the page in one step', () => {
  assert.strictEqual(F.pageUrl('Anthurium', "Anthurium 'Ace of Spades'"), 'https://aroidorigins.com/anthurium/ace-of-spades/');
  assert.strictEqual(F.pageUrl('Anthurium', 'Anthurium sp. "Peru"'), 'https://aroidorigins.com/anthurium/sp-peru/');
  assert.strictEqual(F.pageUrl('Anthurium', "Anthurium papillilaminum 'Ree Garden' [Seedling]"), 'https://aroidorigins.com/anthurium/papillilaminum-ree-garden/');
  // a name outside plain Latin keeps the encoded form, as on the site
  assert.strictEqual(F.pageUrl('Anthurium', 'Anthurium ひなた'), 'https://aroidorigins.com/anthurium/' + encodeURIComponent('ひなた') + '/');
});

test('the old sitemap function is gone', () => {
  assert.ok(!fs.existsSync(path.join(__dirname, '..', 'supabase', 'functions', 'sitemap')));
  assert.doesNotMatch(fs.readFileSync(path.join(__dirname, '..', 'supabase', 'config.toml'), 'utf8'), /functions\.sitemap/);
});

test('12-25: only a page below the top one waits behind the start flag; /en/ is a top page', () => {
  const src = require('fs').readFileSync(require('path').join(__dirname, '..', 'wireframe', 'js', 'textsize.js'), 'utf8');
  const block = src.slice(src.indexOf('  try {\n    var path = location.pathname'), src.indexOf('  window.setTextSize'));
  const flag = (pathname, search) => { let v = null; new Function('location', 'root', 'setTimeout', block)({ pathname, search: search || '' }, { setAttribute: (k, x) => { v = x; }, getAttribute: () => v, removeAttribute() {} }, () => {}); return v; };
  for (const p of ['/', '/index.html', '/en/', '/en', '/en/index.html', '/plants-story/', '/plants-story/en/']) assert.strictEqual(flag(p), null, p);
  for (const p of ['/anthurium/', '/en/anthurium/', '/en/climate/', '/entries/']) assert.strictEqual(flag(p), 'deep', p);
  assert.strictEqual(flag('/en/', '?spa_path=/en/people/'), 'deep');
});
