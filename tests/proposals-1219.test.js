// 12-19 daily proposals: (3) on touch screens no typing box is under 16px, so an iPhone does not zoom in on a tap.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const ROOT = path.join(__dirname, '..');
const read = p => fs.readFileSync(path.join(ROOT, p), 'utf8');

test('3. touch screens: typing boxes are at least the body size, ticks and buttons untouched', () => {
  const css = read('wireframe/css/utilities.css');
  const at = css.indexOf('@media (hover: none) and (pointer: coarse)');
  assert.ok(at > 0, 'the touch-screen rule is there');
  const block = css.slice(at, css.indexOf('\n}\n', at));
  assert.ok(block.includes('textarea { font-size: max(1rem, 1em) !important; }'));
  assert.ok(/input:not\(\[type="checkbox"\]\):not\(\[type="radio"\]\)/.test(block));
  assert.ok(block.includes('select,'));
  // the larger epithet boxes keep their size
  assert.ok(block.includes('#nb-epithet-row .form-input') && block.includes('max(17px, 1.0625rem)'));
  // utilities.css is loaded by both the site and the admin page (the admin link carries a version, so phones fetch the new file)
  assert.ok(/css\/utilities\.css\?v=/.test(read('wireframe/index.html')));
  assert.ok(/css\/utilities\.css\?v=/.test(read('wireframe/admin.html')));
});

// (2) the English pages' own addresses (/en/…)
const vm = require('vm');
const En = require('../scripts/lib/en-pages');
const EntryMeta = require('../wireframe/js/entry-meta');

test('2. the address decides the language, and each page has its address in the other language', () => {
  const src = read('wireframe/js/app-core.js');
  const a = src.indexOf('function aoPathLang'), b = src.indexOf('window.aoPathLang = aoPathLang');
  for (const root of ['/', '/plants-story/']) {
    const ctx = { _rootPath: root };
    vm.runInNewContext(src.slice(a, b), ctx);
    const R = p => root + p;
    assert.strictEqual(ctx.aoPathLang(R('en/anthurium/x/')), 'en');
    assert.strictEqual(ctx.aoPathLang(R('en')), 'en');
    assert.strictEqual(ctx.aoPathLang(R('entry/')), 'jp', 'a page whose name starts with en is not English');
    assert.strictEqual(ctx.aoPathLang(R('anthurium/')), 'jp');
    assert.strictEqual(ctx.aoPathIn('en', R('anthurium/crystallinum/')), R('en/anthurium/crystallinum/'));
    assert.strictEqual(ctx.aoPathIn('en', root), R('en/'));
    assert.strictEqual(ctx.aoPathIn('jp', R('en/anthurium/crystallinum/')), R('anthurium/crystallinum/'));
    assert.strictEqual(ctx.aoPathIn('jp', R('en/')), root);
    assert.strictEqual(ctx.aoPathIn('jp', R('en')), root);
    assert.strictEqual(ctx.aoPathIn('en', R('en/glossary/')), R('en/glossary/'));
  }
  // links written into the page go to /en/ on an English page; files (and a file written under /en/) stay at the root
  {
    const x = src.indexOf('var AO_FILE_PATH'), y = src.indexOf('function aoEnLinks');
    const c = { _rootPath: '/' };
    vm.runInNewContext(src.slice(x, y), c);
    assert.strictEqual(c.aoEnHref('/'), '/en/');
    assert.strictEqual(c.aoEnHref('/people/'), '/en/people/');
    assert.strictEqual(c.aoEnHref('/anthurium/?kind=species'), '/en/anthurium/?kind=species');
    assert.strictEqual(c.aoEnHref('/en/about/'), '/en/about/');
    assert.strictEqual(c.aoEnHref('/images/a.png'), '/images/a.png');
    assert.strictEqual(c.aoEnHref('/admin.html'), '/admin.html');
    assert.strictEqual(c.aoEnHref('/en/admin.html'), '/admin.html');
    assert.strictEqual(c.aoEnHref('https://example.com/'), 'https://example.com/');
  }
  // the route base carries /en/, files and the login's return address stay at the root
  assert.ok(src.includes("var _basePath = _aoLang === 'en' ? _rootPath + 'en/' : _rootPath;"));
  assert.ok(!/redirectTo: window\.location\.origin \+ _basePath/.test(src));
  assert.ok(src.includes("_rootPath + 'images/' + g.card_image_path"));
  // forms.js takes the language from app-core.js and only the button saves it
  const forms = read('wireframe/js/forms.js');
  assert.ok(forms.includes('var currentLang = window._aoLang ||'));
  assert.strictEqual((forms.match(/localStorage\.setItem\('plants-story-lang'/g) || []).length, 1);
  assert.ok(forms.includes('location.assign(window.aoPathIn(want, location.pathname)'));
  // a browser's language never moves a reader to /en/ by itself (only the saved choice does), crawlers never move,
  // and a browser not set to Japanese gets the small 「English version」 notice instead
  const decide = src.slice(src.indexOf('var _aoLang = (function'), src.indexOf('window._aoLang = _aoLang;'));
  assert.ok(!/navigator\.language/.test(decide), 'the language is not taken from the browser');
  assert.ok(decide.includes("if (_aoIsCrawler) return 'jp';"));
  assert.ok(decide.includes("return saved === 'en' ? 'en' : 'jp';"));
  assert.ok(src.includes("if (_aoLang === 'en' && !_aoIsCrawler && !window._aoAuthReturn && aoPathLang(location.pathname) !== 'en'"));
  const hint = src.slice(src.indexOf('(function aoEnHint()'), src.indexOf('})();', src.indexOf('(function aoEnHint()')));
  assert.ok(hint.includes("if (_aoLang !== 'jp' || _aoIsCrawler || window._aoAuthReturn) return;"));
  assert.ok(hint.includes("nav.indexOf('ja') === 0) return;"));
  assert.ok(hint.includes("localStorage.getItem('ao-en-hint-off') === '1'"));
  assert.ok(read('wireframe/css/utilities.css').includes('.ao-en-hint {'));
  // story-early.js reads the address first
  assert.ok(read('wireframe/js/story-early.js').includes("indexOf(root + 'en/') === 0) lang = 'en'"));
});

test('2. English title and description of an entry', () => {
  const rec = { cultivar_name: 'Anthurium crystallinum', type: 'species', aliases: ['クリスタリナム', 'A. crystalinum'],
    origins: [{ trust: 95, source_type: 'ipni_powo', body: 'クリスタリナム。', body_en: 'Described by Linden & André in 1873 from Colombia.', structured: { author_name: 'Linden & André', publication_year: '1873' } }] };
  assert.strictEqual(EntryMeta.titleEn(rec), 'Anthurium crystallinum — name and origin, Linden & André 1873 · Aroid Origins');
  assert.strictEqual(EntryMeta.descriptionEn(rec), 'Described by Linden & André in 1873 from Colombia. Also known as: A. crystalinum');
  assert.strictEqual(EntryMeta.englishText(rec), 'Described by Linden & André in 1873 from Colombia.');
  // a person's Japanese words with no approved translation: no English text, so no English page
  const jp = { cultivar_name: "Anthurium 'X'", type: 'hybrid', origins: [{ trust: 80, source_type: 'manual', author: { isAI: false }, body: 'エースオブスペードの交配種です。作出者は不明。', structured: { breeder: 'A' } }] };
  assert.strictEqual(EntryMeta.englishText(jp), '');
  assert.strictEqual(EntryMeta.titleEn(jp), "Anthurium 'X' — origin and breeder, A · Aroid Origins");
});

test('2. an English stub: lang, meta, the hreflang pair, English words and /en/ links', () => {
  const words = En.loadWords();
  const tpl = read('wireframe/index.html');
  const ja = 'https://aroidorigins.com/guide/';
  const html = En.toEnglish(tpl, { url: ja, title: 'How to use | Aroid Origins', description: 'Guide.' }, words);
  assert.ok(html.startsWith('<!DOCTYPE html>\n<html lang="en"'));
  assert.ok(html.includes('<title>How to use | Aroid Origins</title>'));
  assert.ok(html.includes('<link rel="canonical" id="canonical-link" href="https://aroidorigins.com/en/guide/">'));
  assert.ok(html.includes('<link rel="alternate" hreflang="ja" id="hreflang-ja" href="https://aroidorigins.com/guide/">'));
  assert.ok(html.includes('<link rel="alternate" hreflang="en" id="hreflang-en" href="https://aroidorigins.com/en/guide/">'));
  assert.ok(html.includes('<link rel="alternate" hreflang="x-default" id="hreflang-x-default" href="https://aroidorigins.com/en/guide/">'));
  assert.ok(html.includes('<meta property="og:locale" content="en_US">'));
  assert.ok(html.includes('"inLanguage": "en"'));
  // the template's words in English (data-i18n, a list, the guide block)
  assert.ok(html.includes('<h1 data-i18n="about_title">' + JSON.parse(read('wireframe/i18n/translations.json')).about_title.en + '</h1>'));
  assert.ok(!html.includes('<li>原種の記載者・発表年・タイプ産地を'));
  assert.ok(/<div class="guide-body" data-ui-en="">/.test(html));
  // page links go to /en/, files keep their address, scripts are left as they were
  assert.ok(html.includes('href="/en/glossary/"') && !html.includes('href="/glossary/"'));
  assert.ok(html.includes('href="/manifest.json"') && html.includes('href="/icons/favicon-32.png'));
  assert.ok(html.includes('<script src="js/app-core.js'));
  const scripts = s => (s.match(/<script\b[\s\S]*?<\/script>/g) || []).join('');
  assert.strictEqual(scripts(html).replace(/"inLanguage": "en"/, '').replace(/"description": "[^"]*"/, ''), scripts(tpl).replace(/"inLanguage": "ja"/, '').replace(/"description": "[^"]*"/, ''));
  // the Japanese page names the pair too
  const jp = En.withAlternates(tpl, ja, En.enUrl(ja));
  assert.ok(jp.includes('hreflang="en" id="hreflang-en" href="https://aroidorigins.com/en/guide/"'));
  assert.strictEqual((jp.match(/hreflang="en"/g) || []).length, 1);
  assert.strictEqual((En.withAlternates(jp, ja, En.enUrl(ja)).match(/hreflang="en"/g) || []).length, 1);
});

test('2. the glossary terms in English, the sitemap and the deploy', () => {
  const t = En.glossaryTerms(En.loadWords());
  assert.strictEqual(t['g-petiole'].term, 'petiole');
  assert.ok(Object.keys(t).length >= 50);
  const gen = read('scripts/generate-static-pages.js');
  assert.ok(gen.includes("const EN_STATIC = ['about', 'guide', 'glossary', 'species-names'];"));
  assert.ok(gen.includes('En.mirrorRest(EN_WORDS)') && gen.includes('En.addToSitemap(enUrls)'));
  // the deploy runs the sitemap before the stubs, so the stubs can add to it
  const wf = read('.github/workflows/deploy.yml');
  assert.ok(wf.indexOf('generate-sitemap.js') < wf.indexOf('generate-static-pages.js'));
  // the app keeps the noindex copies noindex
  assert.ok(read('wireframe/js/app-core.js').includes('meta[name="ao-en-noindex"]'));
});
