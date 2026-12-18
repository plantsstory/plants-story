// 12-18: the section 「アンスリウムの原種が自生する国」 (POWO counts by country) for the static /locality/ page.
// The app draws it from wireframe/js/archive.js after the page opens; search engines and share previews read the
// page as it is served, so the deploy writes the same counts, words and source into /locality/index.html.
// One copy of the numbers: they are read from archive.js (POWO_TOTAL, POWO_BY_COUNTRY), the words from
// i18n/translations.json (Japanese; the static pages are Japanese).
const fs = require('fs');
const path = require('path');
const WIREFRAME = path.join(__dirname, '..', '..', 'wireframe');

function load(wireframe) {
  const dir = wireframe || WIREFRAME;
  const js = fs.readFileSync(path.join(dir, 'js', 'archive.js'), 'utf8');
  const tr = JSON.parse(fs.readFileSync(path.join(dir, 'i18n', 'translations.json'), 'utf8'));
  const m = js.match(/var POWO_BY_COUNTRY = (\[[\s\S]*?\]\]);/);
  const t = js.match(/var POWO_TOTAL = (\d+);/);
  if (!m || !t) throw new Error('POWO_BY_COUNTRY / POWO_TOTAL not found in archive.js');
  const rows = JSON.parse(m[1].replace(/'/g, '"')).map(r => ({ en: r[0], ja: r[1], n: r[2] }));
  const T = k => (tr[k] && tr[k].jp) || '';
  return { rows, total: Number(t[1]), T };
}

function esc(s) {
  return String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

// The section as HTML. linkOf(englishCountryName) gives the address of the site's own country page, or '' (no link).
function sectionHtml(data, linkOf) {
  const { rows, total, T } = data;
  let h = '<section class="locality-powo" aria-labelledby="locality-powo-title">'
    + '<h2 class="section-title" id="locality-powo-title"><span>' + esc(T('locality_powo_title')) + '</span></h2>'
    + '<p>' + T('locality_powo_lead') + '</p>'
    + '<ol class="locality-powo__list">';
  for (const c of rows) {
    const rank = 1 + rows.filter(x => x.n > c.n).length;
    const href = linkOf ? linkOf(c.en) : '';
    const name = href ? '<a href="' + esc(href) + '">' + esc(c.ja) + '</a>' : esc(c.ja);
    h += '<li><span class="locality-powo__rank">' + rank + '</span><span class="locality-powo__name">' + name + '</span><span class="locality-powo__n">'
      + esc(T('locality_powo_n').replace('{n}', c.n)) + '</span></li>';
  }
  return h + '</ol>'
    + '<p class="locality-powo__total">' + esc(T('locality_powo_total').replace('{n}', total.toLocaleString('en-US'))) + '</p>'
    + '<h3>' + esc(T('locality_powo_read_title')) + '</h3>'
    + '<p>' + T('locality_powo_read1') + '</p>'
    + '<p>' + T('locality_powo_read2') + '</p>'
    + '<p>' + T('locality_powo_read3') + '</p>'
    + '<p class="locality-powo__src">' + T('locality_powo_source') + '</p>'
    + '</section>';
}

// One line for the meta description and share card: the top countries with their counts, and the total.
function summary(data, top) {
  const n = top || 5;
  return 'アンスリウムの原種が自生するのはアメリカ大陸だけ。POWO（キュー王立植物園）の記録では'
    + data.rows.slice(0, n).map(c => c.ja + ' ' + c.n + '種').join('、')
    + 'など、全' + data.total.toLocaleString('en-US') + '種。';
}

module.exports = { load, sectionHtml, summary };
