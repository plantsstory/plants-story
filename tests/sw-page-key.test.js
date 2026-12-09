// 12-09: the offline copy of a page is kept once, whatever marker (?src=pwa, ?igsh=, utm_) brought them to it
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');

const src = fs.readFileSync(path.join(__dirname, '..', 'wireframe', 'sw.js'), 'utf8');
const marker = src.match(/var MARKER_PARAM = [^\n]+/)[0];
const fn = src.match(/function pageKey\(request\) \{[\s\S]*?\n\}/)[0];
const pageKey = new Function('Request', marker + '\n' + fn + '\nreturn pageKey;')(function (u) { this.url = u; });
const key = (u) => pageKey({ url: u }).url;

test('markers are left out of the page key', () => {
  assert.strictEqual(key('https://aroidorigins.com/wanted/?src=pwa'), 'https://aroidorigins.com/wanted/');
  assert.strictEqual(key('https://aroidorigins.com/anthurium/x/?igsh=abc&utm_source=ig_web'), 'https://aroidorigins.com/anthurium/x/');
  assert.strictEqual(key('https://aroidorigins.com/anthurium/x/?fbclid=1#top'), 'https://aroidorigins.com/anthurium/x/');
});

test('query words that change the page stay in the key', () => {
  assert.strictEqual(key('https://aroidorigins.com/contribute?do=seedling&src=pwa'), 'https://aroidorigins.com/contribute?do=seedling');
  assert.strictEqual(key('https://aroidorigins.com/search?q=dark&utm_medium=social'), 'https://aroidorigins.com/search?q=dark');
});
