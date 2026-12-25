// After the pages are made (12-25): does every recorded entry's page carry what a search for 「Anthurium 〇〇」 and an
// image search need? Reads the written pages, Japanese and English, and names each one that lacks something.
// Report only in the deploy; tests/search-pages.test.js runs the same rules on made-up rows and stops a publish.
//   node scripts/check-search-pages.js
'use strict';
const fs = require('fs');
const path = require('path');
const ROOT = path.join(__dirname, '..', 'wireframe');
const SITE = 'https://aroidorigins.com';
const unesc = s => String(s || '').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');

// what is missing on one page: [] when all is there
function problems(html, url) {
  const out = [], g = re => unesc((html.match(re) || [])[1]);
  const title = g(/<title>([^<]*)<\/title>/), robots = g(/<meta name="robots" content="([^"]*)"/);
  if (!title) out.push('no title');
  if (!g(/<meta name="description" content="([^"]*)"/)) out.push('no description');
  if (g(/<link rel="canonical"[^>]*href="([^"]*)"/) !== url) out.push('canonical is another address');
  if (!/max-image-preview:large/.test(robots) || /noindex/.test(robots)) out.push('robots: ' + robots);
  if ((html.match(/<meta name="robots"/g) || []).length !== 1) out.push('robots named more than once');
  const art = (html.match(/<article id="static-entry"[\s\S]*?<\/article>/) || [''])[0];
  if (!art) return out.concat('no record in the HTML');
  const name = unesc((art.match(/<h1[^>]*>([\s\S]*?)<\/h1>/) || ['', ''])[1].replace(/<[^>]+>/g, '')).trim();
  if (!name || !title.includes(name)) out.push('the title does not carry the name');
  let page = null;
  for (const m of html.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)) {
    let d; try { d = JSON.parse(m[1]); } catch (e) { out.push('JSON-LD cannot be read'); continue; }
    if (d['@type'] === 'ItemPage') page = d;
  }
  if (!page) return out.concat('no ItemPage');
  if (/images\/og\//.test(JSON.stringify(page))) out.push('the share card is named as a photo');
  const imgs = [...art.matchAll(/<img [^>]*>/g)].map(m => m[0]);
  if (imgs.some(i => !unesc((i.match(/ alt="([^"]*)"/) || [])[1]).includes(name))) out.push('a photo without its name');
  if ((page.image || []).length !== imgs.length) out.push('photos in the page ' + imgs.length + ', in the JSON-LD ' + (page.image || []).length);
  if (imgs.length && !page.primaryImageOfPage) out.push('no main photo');
  return out;
}

module.exports = { problems };

if (require.main === module) {
  const xml = fs.readFileSync(path.join(ROOT, 'sitemap.xml'), 'utf8');
  let n = 0, bad = 0;
  const bare = [];
  for (const m of xml.matchAll(/<url>\s*<loc>([^<]+)<\/loc>[\s\S]*?<\/url>/g)) {
    const url = unesc(m[1]), rel = url.slice(SITE.length + 1);
    if (!/^(?:en\/)?anthurium\/[^/]+\/$/.test(rel)) continue;
    n++;
    let html = '';
    try { html = fs.readFileSync(path.join(ROOT, decodeURIComponent(rel), 'index.html'), 'utf8'); } catch (e) { console.log('no page: ' + rel); bad++; continue; }
    const p = problems(html, url);
    if (p.length) { bad++; console.log(rel + ': ' + p.join('; ')); }
    if (!/<image:image>/.test(m[0]) && !/^en\//.test(rel)) bare.push(rel.split('/')[1]);
  }
  console.log('Pages for search: ' + n + ' checked, ' + bad + ' with something missing. No photo yet (nothing for an image search): ' + (bare.join(', ') || 'none'));
}
