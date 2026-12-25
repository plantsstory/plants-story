// 12-19 (daily proposal 2): the English pages' own addresses, /en/ + the Japanese address.
//
// The deploy writes an English copy of a page only where its English is real (the top page, the genus lists, an
// entry whose top record has English words, the glossary, about and guide), so search engines never meet a page
// that is Japanese under an English address. Each pair names the other (hreflang ja / en; x-default, for a reader of any other language, = English since 12-25).
//
// toEnglish(jpHtml, meta) turns a Japanese stub (generate-static-pages.js buildStub) into the English one:
//   lang, title, description, share tags, canonical and hreflang; the template's words that have an English
//   version (i18n/translations.json data-i18n keys, i18n/ui-en.json exact texts and the guide / glossary blocks)
//   are written in English, so a reader or a crawler sees English before any script runs; links to the site's
//   pages point at /en/ (files and the admin page keep their address).
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const WIREFRAME = path.join(__dirname, '..', '..', 'wireframe');
const SITE = 'https://aroidorigins.com';
const JA = /[぀-ヿ㐀-鿿ｦ-ﾟ]/;

// the English titles the app uses (app-core.js, between AO_EN_META_START and AO_EN_META_END): one source of words
function appMeta() {
  const src = fs.readFileSync(path.join(WIREFRAME, 'js', 'app-core.js'), 'utf8');
  const a = src.indexOf('// AO_EN_META_START'), b = src.indexOf('// AO_EN_META_END');
  if (a < 0 || b < 0) throw new Error('app-core.js: AO_EN_META block not found');
  const ctx = {};
  vm.runInNewContext(src.slice(a, b) + '\nthis.T = AO_PAGE_TITLES_EN; this.D = AO_PAGE_DESCRIPTIONS_EN; this.GT = AO_GENUS_TITLE_EN; this.GD = AO_GENUS_DESC_EN; this.TT = AO_GLOSSARY_TERM_TITLE_EN;', ctx);
  return { titles: ctx.T, descriptions: ctx.D, genusTitle: ctx.GT, genusDesc: ctx.GD, termTitle: ctx.TT };
}

function loadWords() {
  const tr = JSON.parse(fs.readFileSync(path.join(WIREFRAME, 'i18n', 'translations.json'), 'utf8'));
  const ui = JSON.parse(fs.readFileSync(path.join(WIREFRAME, 'i18n', 'ui-en.json'), 'utf8'));
  return { tr, ui };
}

function escAttr(s) {
  return String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}
function escText(s) { return String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;'); }

// '/anthurium/x/' -> '/en/anthurium/x/'; 'https://aroidorigins.com/x/' -> 'https://aroidorigins.com/en/x/'
const FILE = /^(?:images|icons|data|js|css|fonts|i18n|admin\.html|manifest\.json|sw\.js|offline\.html|favicon|robots\.txt|sitemap\.xml|googlef|login-check\.html|en(?:\/|$))/;
function enPath(p) {
  const rest = String(p || '/').replace(/^\//, '');
  return FILE.test(rest) ? p : '/en/' + rest;
}
function enUrl(jaUrl) { return SITE + enPath(String(jaUrl).slice(SITE.length) || '/'); }

// the hreflang pair, put on both pages (after the template's hreflang-ja line)
function withAlternates(html, jaUrl, en) {
  html = html.replace(/\s*<link rel="alternate" hreflang="(?:en|x-default)"[^>]*>/g, '');
  return html.replace(/(<link rel="alternate" hreflang="ja" id="hreflang-ja" href="[^"]*">)/,
    '$1\n  <link rel="alternate" hreflang="en" id="hreflang-en" href="' + escAttr(en) + '">'
    + '\n  <link rel="alternate" hreflang="x-default" id="hreflang-x-default" href="' + escAttr(en) + '">');
}

// the inner HTML of the element whose opening tag starts at `at` (same-name tags counted, so nested ones are kept)
function innerRange(html, at) {
  const open = html.slice(at).match(/^<([a-z0-9]+)\b[^>]*>/i);
  if (!open) return null;
  const tag = open[1].toLowerCase(), start = at + open[0].length;
  const re = new RegExp('<(/?)' + tag + '\\b[^>]*>', 'gi');
  re.lastIndex = start;
  let depth = 1, m;
  while ((m = re.exec(html))) {
    if (m[1]) { if (--depth === 0) return [start, m.index]; } else if (!/\/>$/.test(m[0])) depth++;
  }
  return null;
}
function replaceInner(html, at, inner) {
  const r = innerRange(html, at);
  return r ? html.slice(0, r[0]) + inner + html.slice(r[1]) : html;
}

// the template's words in English (what forms.js applyLanguage and ui-en.js do in the browser, for the parts
// that are plain text; anything more involved is left to the app, which does it on load)
function bakeWords(html, words) {
  const { tr, ui } = words;
  // the guide and glossary blocks (ui-en.json blocks, '#page-x .y-body')
  for (const [sel, inner] of Object.entries(ui.blocks || {})) {
    const m = sel.match(/^#([\w-]+) \.([\w-]+)$/);
    if (!m) continue;
    const sec = html.indexOf('id="' + m[1] + '"');
    if (sec < 0) continue;
    const at = html.indexOf('<div class="' + m[2] + '"', sec);
    if (at < 0) continue;
    html = replaceInner(html, at, inner);
    html = html.slice(0, at) + html.slice(at).replace(/^<div class="([^"]+)"/, '<div class="$1" data-ui-en=""');
  }
  // lists and paragraph blocks (data-i18n-list: one <li> per line; data-i18n-html: one <p> per line), as forms.js does
  for (const [attr, tag] of [['data-i18n-list', 'li'], ['data-i18n-html', 'p']]) {
    const re = new RegExp('<[a-z0-9]+\\b[^>]*\\s' + attr + '="([\\w.-]+)"[^>]*>', 'gi');
    let m, out = '', last = 0;
    while ((m = re.exec(html))) {
      const e = tr[m[1]], r = innerRange(html, m.index);
      if (!e || typeof e.en !== 'string' || !r) continue;
      out += html.slice(last, r[0]) + e.en.split('\n').map(line => '<' + tag + '>' + escText(line) + '</' + tag + '>').join('');
      last = r[1];
      re.lastIndex = r[1];
    }
    html = out + html.slice(last);
  }
  // data-i18n whose text is HTML (links inside, as forms.js sets innerHTML): the whole inside of the element
  {
    const re = /<[a-z0-9]+\b[^>]*\sdata-i18n="([\w.-]+)"[^>]*>/gi;
    let m, out = '', last = 0;
    while ((m = re.exec(html))) {
      const e = tr[m[1]], r = e && e.html && typeof e.en === 'string' ? innerRange(html, m.index) : null;
      if (!r) continue;
      out += html.slice(last, r[0]) + e.en;
      last = r[1];
      re.lastIndex = r[1];
    }
    html = out + html.slice(last);
  }
  // data-i18n on an element with plain text inside
  html = html.replace(/(<([a-z0-9]+)\b[^>]*\sdata-i18n="([\w.-]+)"[^>]*>)([^<]*)(<\/\2>)/gi, (all, open, tag, key, text, close) => {
    const e = tr[key];
    if (!e || typeof e.en !== 'string') return all;
    return open + (e.html ? e.en : escText(e.en)) + close;
  });
  html = html.replace(/(<[a-z0-9]+\b[^>]*\sdata-i18n-placeholder="([\w.-]+)"[^>]*>)/gi, (all, open, key) => {
    const e = tr[key];
    if (!e || typeof e.en !== 'string') return all;
    return /\splaceholder="/.test(open) ? open.replace(/\splaceholder="[^"]*"/, ' placeholder="' + escAttr(e.en) + '"') : open;
  });
  // exact texts (ui-en.json text): text between tags and the placeholder / aria-label / title / alt attributes,
  // outside scripts, styles and text areas
  const dict = ui.text || {};
  const parts = html.split(/(<script\b[\s\S]*?<\/script>|<style\b[\s\S]*?<\/style>|<textarea\b[\s\S]*?<\/textarea>)/i);
  for (let i = 0; i < parts.length; i += 2) {
    parts[i] = parts[i]
      .replace(/>([^<>]+)</g, (all, text) => {
        const k = text.trim();
        if (!k || !JA.test(k) || dict[k] == null) return all;
        return '>' + text.replace(k, escText(dict[k])) + '<';
      })
      .replace(/(\s(?:placeholder|aria-label|title|alt)=")([^"]*)(")/g, (all, a, v, z) => {
        const k = v.trim();
        return k && JA.test(k) && dict[k] != null ? a + escAttr(dict[k]) + z : all;
      });
  }
  return parts.join('');
}

// links to the site's pages, written as /x/ in the template, go to /en/x/
function enLinks(html) {
  return html.replace(/(<a\b[^>]*\shref=")(\/[^"]*)(")/gi, (all, a, href, z) => a + enPath(href) + z);
}

/* meta: { url (the Japanese address), title, description, jsonLd (array, replaces the page's own JSON-LD),
           staticHtml (the first screen in English, replacing #static-entry; '' removes it),
           seoLinks (replacing #static-seo-links), noindex } */
function toEnglish(jpHtml, meta, words) {
  const url = enUrl(meta.url);
  let html = jpHtml;
  html = html.replace(/<html lang="ja"/, '<html lang="en"');
  html = html.replace(/<title>[^<]*<\/title>/, '<title>' + escAttr(meta.title) + '</title>');
  const set = (re, v) => { html = html.replace(re, '$1' + escAttr(v) + '$2'); };
  set(/(<meta name="description" content=")[^"]*(">)/, meta.description);
  set(/(<meta property="og:title" content=")[^"]*(">)/, meta.title);
  set(/(<meta property="og:description" content=")[^"]*(">)/, meta.description);
  set(/(<meta name="twitter:title" content=")[^"]*(">)/, meta.title);
  set(/(<meta name="twitter:description" content=")[^"]*(">)/, meta.description);
  set(/(<meta property="og:locale" content=")[^"]*(">)/, 'en_US');
  set(/(<meta property="og:url" content=")[^"]*(">)/, url);
  set(/(<link rel="canonical" id="canonical-link" href=")[^"]*(">)/, url);
  set(/(<link rel="alternate" hreflang="ja" id="hreflang-ja" href=")[^"]*(">)/, meta.url);
  html = withAlternates(html, meta.url, url);
  // the template's site-wide JSON-LD (WebSite) in English; the page's own blocks are replaced
  html = html.replace(/"description": "[^"]*",\n(\s*)"inLanguage": "ja"/, '"description": ' + JSON.stringify(meta.siteDescription || 'Who named it, when and where — an encyclopedia that records the origins of aroids, with sources.') + ',\n$1"inLanguage": "en"');
  if (meta.jsonLd) {
    html = html.replace(/\n  <script type="application\/ld\+json">\n  \{"@context"[\s\S]*?<\/script>/g, '');
    if (meta.jsonLd.length) {
      const blocks = meta.jsonLd.map(o => '  <script type="application/ld+json">\n  ' + JSON.stringify(o).replace(/</g, '\\u003c') + '\n  </script>').join('\n');
      html = html.replace('</head>', blocks + '\n</head>');
    }
  }
  if (meta.noindex) {
    if (/<meta name="robots"/.test(html)) html = html.replace(/<meta name="robots" content="[^"]*">/, '<meta name="robots" content="noindex, follow">');
    else html = html.replace('</head>', '<meta name="robots" content="noindex, follow">\n</head>');
  }
  if ('staticHtml' in meta) {
    html = html.replace(/\n?<article id="static-entry"[\s\S]*?<\/article>/, '');
    if (meta.staticHtml) html = html.replace(/(<main[^>]*>)/, '$1\n' + meta.staticHtml);
    else html = html.replace(/(<body[^>]*?) class="stub-entry-page ?/, '$1 class="');
  }
  if ('seoLinks' in meta) {
    html = html.replace(/\n?<nav id="static-seo-links"[\s\S]*?<\/nav>/, '');
    if (meta.seoLinks) html = html.replace(/(<main[^>]*>)/, '$1\n' + meta.seoLinks);
  }
  html = bakeWords(html, words);
  html = enLinks(html);
  return html;
}

// the glossary's terms in English, from the ui-en.json block: { 'g-x': { term, def } }
function glossaryTerms(words) {
  const out = {};
  const block = (words.ui.blocks || {})['#page-glossary .glossary-body'] || '';
  const re = /<dt id="(g-[a-z0-9-]+)">([\s\S]*?)<\/dt>\s*<dd>([\s\S]*?)<\/dd>/g;
  let m;
  while ((m = re.exec(block))) {
    // a plant part's figure number (<span class="parts-n">3</span>) is not part of the term
    const term = m[2].replace(/<span class="parts-n"[^>]*>[^<]*<\/span>/g, '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
    const def = m[3].replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
    if (term && def && !JA.test(term) && !JA.test(def)) out[m[1]] = { term, def };
  }
  return out;
}

function writePage(rel, html) {
  const dir = path.join(WIREFRAME, 'en', rel);
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, 'index.html'), html, 'utf8');
}

// the English addresses go into the sitemap the deploy wrote a step earlier (generate-sitemap.js), each next to
// the Japanese one's lastmod
function addToSitemap(enUrls) {
  const file = path.join(WIREFRAME, 'sitemap.xml');
  let xml;
  try { xml = fs.readFileSync(file, 'utf8'); } catch (e) { return 0; }
  xml = xml.replace(/\s*<url>\s*<loc>https:\/\/aroidorigins\.com\/en\/[\s\S]*?<\/url>/g, '');
  const lastmod = {};
  for (const m of xml.matchAll(/<loc>([^<]+)<\/loc>\s*<lastmod>([^<]+)<\/lastmod>/g)) lastmod[m[1]] = m[2];
  const add = enUrls.map(([ja, en]) => '  <url>\n    <loc>' + escText(en) + '</loc>\n'
    + (lastmod[ja] ? '    <lastmod>' + lastmod[ja] + '</lastmod>\n' : '') + '    <changefreq>weekly</changefreq>\n    <priority>0.5</priority>\n  </url>\n').join('');
  xml = xml.replace('</urlset>', add + '</urlset>');
  fs.writeFileSync(file, xml, 'utf8');
  return enUrls.length;
}

// Every other page the deploy wrote gets an English copy too, marked noindex and left out of the sitemap and of the
// hreflang pairs: links on the English pages (/en/people/, an entry without English words …) then open a page
// rather than an error, and the app draws it in English. Its Japanese first screen is taken out (the app draws the
// page); pages that only forward to a new address are not copied.
const SKIP_DIRS = new Set(['en', 'images', 'icons', 'data', 'js', 'css', 'fonts', 'i18n']);
function mirrorRest(words) {
  let n = 0;
  const walk = rel => {
    const dir = path.join(WIREFRAME, rel);
    let names;
    try { names = fs.readdirSync(dir, { withFileTypes: true }); } catch (e) { return; }
    for (const d of names) {
      if (!d.isDirectory() || (!rel && SKIP_DIRS.has(d.name))) continue;
      const sub = rel + d.name + '/';
      const file = path.join(WIREFRAME, sub, 'index.html');
      if (fs.existsSync(file) && !fs.existsSync(path.join(WIREFRAME, 'en', sub, 'index.html'))) {
        const jp = fs.readFileSync(file, 'utf8');
        if (!/http-equiv="refresh"/.test(jp) && /<html lang="ja"/.test(jp)) {
          const title = (jp.match(/<title>([^<]*)<\/title>/) || [])[1] || 'Aroid Origins';
          const desc = (jp.match(/<meta name="description" content="([^"]*)">/) || [])[1] || '';
          const unesc = v => v.replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');
          const ja = SITE + '/' + sub;
          let html = toEnglish(jp, { url: ja, title: unesc(title), description: unesc(desc), noindex: true, staticHtml: '' }, words);
          // no pair named on either page
          html = html.replace(/\s*<link rel="alternate" hreflang="(?:en|x-default)"[^>]*>/g, '');
          // the app keeps it noindex when it draws the page (app-core.js updateMeta)
          html = html.replace('</head>', '<meta name="ao-en-noindex" content="1">\n</head>');
          writePage(sub, html);
          n++;
        }
      }
      walk(sub);
    }
  };
  walk('');
  return n;
}

module.exports = { mirrorRest,  appMeta, loadWords, toEnglish, withAlternates, enPath, enUrl, bakeWords, enLinks, glossaryTerms, writePage, addToSitemap, innerRange, JA, SITE };
