// entry-dates: the sitemap's lastmod and the page's dateModified move when an origin is added (12-06)
// Run: node --test tests/entry-dates.test.js
var test = require('node:test');
var assert = require('node:assert/strict');
var D = require('../scripts/lib/entry-dates');

test('a newer origin moves the date past updated_at', function () {
  var c = { updated_at: '2026-11-01T10:00:00+00:00', origins: [{ author: { date: '2026-12-05' } }, { _type: 'formula' }, { author: { isAI: true, date: '2026-10-01' } }] };
  assert.deepEqual(D.modified(c), { day: '2026-12-05', iso: '2026-12-05' });
});
test('updated_at stays when it is the newer one', function () {
  var c = { updated_at: '2026-12-06T10:00:00+00:00', origins: [{ author: { date: '2026-12-05' } }] };
  assert.deepEqual(D.modified(c), { day: '2026-12-06', iso: '2026-12-06T10:00:00+00:00' });
});
test('no dates at all, odd dates ignored', function () {
  assert.deepEqual(D.modified({ origins: null }), { day: '', iso: '' });
  assert.deepEqual(D.modified({ origins: [{ author: { date: 'soon' } }] }), { day: '', iso: '' });
});
test('newest day among several entries, with a fallback', function () {
  assert.equal(D.newestDay([{ updated_at: '2026-01-02T00:00:00Z' }, { origins: [{ author: { date: '2026-03-04' } }] }], 'X'), '2026-03-04');
  assert.equal(D.newestDay([], 'X'), 'X');
});
