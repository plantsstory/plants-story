// 12-14: list rows are real links (Ctrl/⌘-click and a long press open a new tab), and the click handler leaves
// such clicks to the browser
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const J = path.join(__dirname, '..', 'wireframe', 'js');
const core = fs.readFileSync(path.join(J, 'app-core.js'), 'utf8');
const pages = fs.readFileSync(path.join(J, 'pages.js'), 'utf8');

test('genus list rows are <a href> unless they hold another link', () => {
  assert.match(core, /var rowTag = \(locked \|\| hasPosterLink\) \? 'div' : 'a';/);
  assert.match(core, /' href="' \+ escHtml\(rowHref\) \+ '" data-nav="cultivar"'/);
});

test('a modified click on a real link is left to the browser', () => {
  const fn = pages.match(/function navNewTabOk\(target, navEl\) \{[\s\S]*?\n\}/)[0];
  const ok = new Function(fn + '\nreturn navNewTabOk;')();
  const el = (attrs, parent) => ({
    attrs, parent,
    getAttribute(k) { return this.attrs[k] == null ? null : this.attrs[k]; },
    closest(sel) { let n = this; while (n) { if (sel === 'a[href]' && n.attrs.tag === 'a' && n.attrs.href != null) return n; n = n.parent; } return null; },
    contains(x) { let n = x; while (n) { if (n === this) return true; n = n.parent; } return false; }
  });
  const row = el({ tag: 'a', href: '/anthurium/x/', 'data-nav': 'cultivar' });
  const inner = el({ tag: 'span' }, row);
  assert.strictEqual(ok(inner, row), true);
  assert.strictEqual(ok(el({ tag: 'a', href: '#', 'data-nav': 'cultivar' }), el({ tag: 'a', href: '#', 'data-nav': 'cultivar' })), false);
  const post = el({ tag: 'a', href: '/contribute', 'data-nav': 'contribute' });
  assert.strictEqual(ok(post, post), false);
  assert.match(pages, /if \(\(e\.ctrlKey \|\| e\.metaKey \|\| e\.shiftKey \|\| e\.button > 0\) && navNewTabOk\(e\.target, navEl\)\) return;\s*e\.preventDefault\(\);/);
});

test('the crawl link list on genus pages holds recorded entries only', () => {
  const gen = fs.readFileSync(path.join(__dirname, '..', 'scripts', 'generate-static-pages.js'), 'utf8');
  assert.match(gen, /const genusLinks = \(entryOrder\[g\.name\] \|\| \[\]\)/);
});

test('12-25: the 「、」 of an entry line belongs to the part before it, and the names under the Home search are not cut off', () => {
  const a = fs.readFileSync(path.join(J, 'archive.js'), 'utf8');
  assert.match(a, /entry__seg">' \+ x \+ \(LABEL && i < last \? \(en \? ',' : '、'\) : ''\)/);
  const css = fs.readFileSync(path.join(J, '..', 'css', 'ao-new.css'), 'utf8');
  assert.match(css, /#page-top \.masthead > \.search-bar \{[^}]*overflow: visible/);
});
