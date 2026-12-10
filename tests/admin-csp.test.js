// 12-10: the admin page allows only the site's own script files (script-src 'self'): no inline <script>, and no
// onclick="..." / onerror="..." text in the admin page or in HTML the admin scripts draw. Buttons say data-act instead.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const W = path.join(__dirname, '..', 'wireframe');

test('admin.html: script-src is self only, and every script is a file', () => {
  const html = fs.readFileSync(path.join(W, 'admin.html'), 'utf8');
  const csp = (html.match(/Content-Security-Policy" content="([^"]+)"/) || [])[1] || '';
  assert.match(csp, /script-src 'self';/);
  assert.doesNotMatch(csp, /script-src[^;]*'unsafe-inline'/);
  assert.match(csp, /object-src 'none'/);
  assert.match(csp, /base-uri 'self'/);
  const inline = html.match(/<script(?![^>]*\bsrc=)[^>]*>/g) || [];
  assert.deepStrictEqual(inline, []);
  assert.doesNotMatch(html, /\son[a-z]+\s*=\s*["']/);
});

test('admin scripts draw no inline event handlers', () => {
  const files = fs.readdirSync(path.join(W, 'js')).filter(f => /^admin-.*\.js$/.test(f));
  for (const f of files) {
    const src = fs.readFileSync(path.join(W, 'js', f), 'utf8');
    const hits = src.split('\n').filter(l => /\son(click|change|input|submit|load|error|keydown|keyup|focus|blur)\s*=\s*\\?["']/.test(l) && !/^\s*(\/\/|\*|\/\*)/.test(l));
    assert.deepStrictEqual(hits, [], f);
  }
});

test('index.html: the public policy blocks plugins and foreign <base>', () => {
  const html = fs.readFileSync(path.join(W, 'index.html'), 'utf8');
  const csp = (html.match(/Content-Security-Policy" content="([^"]+)"/) || [])[1] || '';
  assert.match(csp, /object-src 'none'/);
  assert.match(csp, /base-uri 'self'/);
});
