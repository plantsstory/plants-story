// snsHandle / snsUrl: profile Instagram and X fields, however typed (12-01)
// Run: node --test tests/sns-handle.test.js
var test = require('node:test');
var assert = require('node:assert/strict');
var fs = require('fs');
var src = fs.readFileSync(__dirname + '/../wireframe/js/app-core.js', 'utf8');
function extract(name) {
  var m = new RegExp('function ' + name + '\\s*\\([^)]*\\)\\s*\\{').exec(src);
  var depth = 0;
  for (var i = m.index + m[0].length - 1; i < src.length; i++) {
    if (src[i] === '{') depth++;
    else if (src[i] === '}' && --depth === 0) return src.substring(m.index, i + 1);
  }
}
var f = new Function(extract('snsHandle') + '\n' + extract('snsUrl') + '\nreturn { snsHandle: snsHandle, snsUrl: snsUrl };')();

test('instagram: every way of writing the same account gives one handle', function() {
  ['@greenparadaise707', 'greenparadaise707', '＠greenparadaise707', ' @ greenparadaise707 ', '@@greenparadaise707',
   'https://www.instagram.com/greenparadaise707/', 'instagram.com/greenparadaise707', 'www.instagram.com/greenparadaise707?igsh=abc',
   'https://instagram.com/greenparadaise707/#x', 'ｇｒｅｅｎｐａｒａｄａｉｓｅ７０７'].forEach(function(v) {
    assert.equal(f.snsHandle(v, 'ig'), 'greenparadaise707', v);
  });
  assert.equal(f.snsUrl('@a.b_c', 'ig'), 'https://www.instagram.com/a.b_c/');
});

test('x: handles, twitter.com and x.com URLs', function() {
  ['@yuta_x', 'yuta_x', '＠yuta_x', 'https://x.com/yuta_x', 'https://twitter.com/yuta_x?s=20', 'mobile.twitter.com/yuta_x/'].forEach(function(v) {
    assert.equal(f.snsHandle(v, 'x'), 'yuta_x', v);
  });
  assert.equal(f.snsUrl('yuta_x', 'x'), 'https://x.com/yuta_x');
});

test('not a handle: no link', function() {
  ['', null, 'なな', 'https://example.com/foo', 'a b/c d', 'javascript:alert(1)', 'x'.repeat(31)].forEach(function(v) {
    assert.equal(f.snsUrl(v, 'ig'), '', String(v));
  });
  assert.equal(f.snsHandle('has.dot', 'x'), '');
  assert.equal(f.snsHandle('x'.repeat(16), 'x'), '');
});
