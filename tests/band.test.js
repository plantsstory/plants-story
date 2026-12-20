// 「最近更新された品種」 drawn at deploy (scripts/build-band.js, 12-13 (5)): the same rules and markup as the page
// (wireframe/js/band.js, archive.js renderNewStrip), so the page can keep the deploy's band when nothing changed.
'use strict';
var test = require('node:test');
var assert = require('node:assert/strict');
var B = require('../scripts/build-band.js');
var AoBand = require('../wireframe/js/band.js');
var EntryMeta = require('../wireframe/js/entry-meta.js');
var fs = require('fs'), path = require('path'), vm = require('vm');

var WORDS = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'wireframe', 'i18n', 'translations.json'), 'utf8'));
var NOW = Date.parse('2026-12-13T12:00:00Z');
var GENERA = [{ slug: 'anthurium', name: 'Anthurium' }];
var MANIFEST = { 'a/1.jpg': '0123456789abcdef' };

function row(id, name, extra) {
  return Object.assign({ id: id, cultivar_name: name, genus: name.split(' ')[0], type: 'species', origins: [], created_at: '2026-11-01T00:00:00Z', is_private: false }, extra || {});
}

test('the band: newest names, photos and origins, the ones with a photo first', () => {
  var rows = [
    row(1, 'Anthurium old', { created_at: '2026-01-01T00:00:00Z' }),
    row(2, 'Anthurium newname', { created_at: '2026-12-12T00:00:00Z' }),
    row(3, "Anthurium 'Ree garden's'", { type: 'clone', created_at: '2026-12-10T00:00:00Z', origins: [{ trust: 50, structured: { origin_type: 'species' } }] }),
    row(4, 'Anthurium secret', { created_at: '2026-12-13T00:00:00Z', is_private: true }),
    row(5, 'Monstera hidden', { created_at: '2026-12-13T00:00:00Z' }),
    row(6, 'Anthurium dated', { created_at: '2026-06-01T00:00:00Z', changed_at: '2026-12-11T03:00:00Z', origins: [{ trust: 80, author: { date: '2026-12-11' } }] }),
  ];
  var images = [
    { id: 10, cultivar_name: 'Anthurium old', storage_path: 'a/1.jpg', created_at: '2026-12-11T12:00:00Z', display_order: 0 },
    { id: 11, cultivar_name: 'Anthurium dated', storage_path: 'b/2.jpg', created_at: '2026-06-01T00:30:00Z', display_order: 0 },
  ];
  var band = B.buildBand({ rows: rows, images: images, genera: GENERA, manifest: MANIFEST, words: WORDS, now: NOW });
  var keys = (band.jp.match(/data-key="[^"]*"(?! aria-hidden)/g) || []).map(function (k) { return k.slice(10, -1); });
  // private and hidden-genus entries never show; photo cards first (old: photo 12-11, dated: origin 12-11 with an
  // older photo), then the rest newest first
  assert.deepEqual(keys.slice(0, 2), ['Anthurium old', 'Anthurium dated']);
  assert.ok(keys.indexOf('Anthurium secret') === -1 && keys.indexOf('Monstera hidden') === -1);
  assert.deepEqual(keys.slice(2), ['Anthurium newname', 'Anthurium &#39;Ree garden&#39;s&#39;']);
  assert.match(band.jp, /href="\/anthurium\/old\/"[^>]*><span class="nstrip__img"><img src="\/p\/0123456789abcdef-240\.webp"/);
  // a photo with no copy yet comes from Supabase at the same width
  assert.match(band.jp, /storage\/v1\/render\/image\/public\/gallery-images\/b\/2\.jpg\?width=240&amp;height=480/);
  assert.match(band.jp, /<b data-i18n="strip_move_photo">写真追加<\/b> 原種/);
  assert.match(band.jp, /<b data-i18n="strip_move_origin">由来追加<\/b>/);
  assert.match(band.en, /<b data-i18n="strip_move_post">New<\/b>/);
  // 写真募集中 was given up on 12-20 (Yuta): a card without a photo carries no call for one
  assert.doesNotMatch(band.jp, /写真募集中|nstrip__wanted/);
  assert.doesNotMatch(band.en, /Photo wanted|nstrip__wanted/);
  assert.equal(band.jp.indexOf('<div class="nstrip" style="--nstrip-time:'), 0);
  // every plant is read out once, the copies are not
  assert.equal((band.jp.match(/data-key="Anthurium old"(?! aria-hidden)/g) || []).length, 1);
});

// archive.js kindWord, run as the page runs it, against the deploy's copy
function pageKindWord(lang) {
  var src = fs.readFileSync(path.join(__dirname, '..', 'wireframe', 'js', 'archive.js'), 'utf8');
  function cut(name) {
    var at = src.indexOf('function ' + name + '(');
    var depth = 0, i = src.indexOf('{', at);
    for (; i < src.length; i++) { if (src[i] === '{') depth++; else if (src[i] === '}' && --depth === 0) break; }
    return src.slice(at, i + 1);
  }
  var ctx = { window: { EntryMeta: EntryMeta }, currentLang: lang === 'en' ? 'en' : 'jp' };
  ctx.T = function (k) { var e = WORDS[k]; return e ? (e[ctx.currentLang] || e.jp) : k; };
  vm.runInNewContext(cut('isUndescribed') + cut('kindWord') + '; this.f = kindWord;', ctx);
  return ctx.f;
}
test("the card's kind word matches archive.js kindWord", () => {
  var cases = [
    ['Anthurium a', { _tags: [] }, 'species'],
    ['Anthurium sp. b', { _tags: [], _qualifier: 'sp.' }, 'species'],
    ['Anthurium c', { _tags: [], _qualifier: 'cf.' }, 'species'],
    ['Anthurium d', { _tags: ['synonym'] }, 'species'],
    ['Anthurium e', { _tags: [], origins: [{ trust: 5, structured: { species_status: 'undescribed' } }] }, 'species'],
    ["Anthurium f 'RA1'", { _tags: ['individual'] }, 'clone'],
    ["Anthurium 'G'", { _tags: [] }, 'clone'],
    ['Anthurium h × i', { _tags: [] }, 'hybrid'],
    ['Anthurium j [Seedling]', { _tags: [] }, 'seedling'],
    ['Anthurium k', { _tags: [], origins: [{ trust: 5, structured: { species_status: '不明' } }] }, 'species'],
  ];
  ['jp', 'en'].forEach(function (lang) {
    var kw = pageKindWord(lang);
    cases.forEach(function (c) {
      var entry = Object.assign({ origins: [] }, c[1]);
      var d = B.cardEntry(c[0], entry, c[2]);
      var o = (entry.origins || [])[0], s = (o && o.structured) || {};
      var pageD = { isIndividual: d.isIndividual, isSynonym: d.isSynonym, type: d.type, qualifier: entry._qualifier || null, tags: entry._tags || [],
        speciesStatus: s.species_status && s.species_status !== '不明' ? s.species_status : '' };
      assert.equal(B.kindWordOf(d, lang, WORDS), kw(pageD), c[0] + ' ' + lang);
    });
  });
});

test('the markup: one band whose halves match, a card with no photo shows the leaf alone', () => {
  var cards = [{ href: '/anthurium/a/', key: 'Anthurium a', src: '', nameHtml: '<i>A. a</i>', move: 'post', moveWord: '新規', kindWord: '原種' }];
  var html = AoBand.html(cards);
  assert.equal((html.match(/class="nstrip__card"/g) || []).length, 20);   // 10 for each half
  assert.match(html, /--nstrip-time:45s/);
  assert.match(html, /nstrip__img--none"><svg[^<]*<path[^]*?<\/svg><\/span>/);
  assert.doesNotMatch(html, /nstrip__wanted|写真募集中/);
  assert.equal(AoBand.html([]), '');
  assert.equal(AoBand.shortGenus("Anthurium papillilaminum 'Ree garden's'"), "A. papillilaminum 'Ree garden's'");
});
