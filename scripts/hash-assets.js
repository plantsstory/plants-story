// 12-27 (改善提案 4, owner 「全部進めて」): each file of the live site carries a version made from its own contents, so a
// release makes a phone fetch only the files that changed. Before, one ?v= for all files changed at every release and
// every phone read all of them again (11 releases on 12-27).
//
// Runs in deploy.yml after esbuild, last of all, on wireframe/ as it is uploaded. The source keeps its one ?v= by hand
// (index.html, sw.js); nothing here is written back to the repository.
//   - every page's HTML: src / href="…?v=…" → ?v=h + the first 12 hex digits of the file's SHA-256
//   - pages that run the app: the list <script id="asset-v">, for the files that the app reads later (window.aoAsset)
//   - sw.js: the addresses kept ahead. sw.js checks a file against its version before it keeps it
// data/photos.js keeps the version build-photos.js gives it.
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const versionOf = bytes => 'h' + crypto.createHash('sha256').update(bytes).digest('hex').slice(0, 12);

// read later with window.aoAsset(), never named in the HTML
const DATA = ['anthurium-species', 'name-meanings', 'names', 'old-names', 'people-authority', 'species-maps', 'type-specimens']
  .map(n => 'data/' + n + '.json');
const list = (root, dir, ok) => {
  let names = [];
  try { names = fs.readdirSync(path.join(root, dir)); } catch (e) { return []; }
  return names.filter(ok).sort().map(n => dir + '/' + n);
};

function versions(root) {
  const seen = {};
  return file => {
    if (!(file in seen)) {
      try { seen[file] = versionOf(fs.readFileSync(path.join(root, file))); } catch (e) { seen[file] = ''; }
    }
    return seen[file];
  };
}

// the files the app may read later: whatever the page's own HTML does not name
function laterFiles(root, html) {
  const js = list(root, 'js', n => /\.js$/.test(n) && !/^admin-/.test(n));
  const css = list(root, 'css', n => /\.css$/.test(n) && n !== 'admin.css');
  const i18n = list(root, 'i18n', n => /\.json$/.test(n));
  const climate = list(root, 'data/climate', n => /\.json$/.test(n));
  return js.concat(css).filter(f => !html.includes('"' + f + '?v=')).concat(i18n, DATA, climate);
}

const REF = /((?:src|href)="\/?)([A-Za-z0-9_][A-Za-z0-9_\-./]*)\?v=[A-Za-z0-9]*(")/g;
function stampHtml(html, v, later) {
  let out = html.replace(REF, (all, a, file, z) => {
    if (file === 'data/photos.js') return all;
    const h = v(file);
    if (!h) { if (/\.(js|css)$/.test(file)) throw new Error('named in a page but not there: ' + file); return all; }
    return a + file + '?v=' + h + z;
  });
  if (later && /<script src="js\/app-core\.js\?v=/.test(out)) {
    out = out.replace(/\s*<script type="application\/json" id="asset-v">[\s\S]*?<\/script>/, '');
    out = out.replace('</head>', () => '  <script type="application/json" id="asset-v">' + JSON.stringify(later) + '</script>\n</head>');
  }
  return out;
}

function stampWorker(sw, v, topHtml) {
  const out = sw.replace(/'\.\/([A-Za-z0-9_\-./]+)\?v=' \+ ASSET_VERSION/g, (_m, file) => {
    const h = v(file);
    if (!h) throw new Error('kept ahead by sw.js but not there: ' + file);
    // sw.js refuses a new version whose top page names other files than it keeps, so the two must agree here
    if (!topHtml.includes('"' + file + '?v=' + h + '"')) throw new Error('kept ahead by sw.js but not named in index.html: ' + file);
    return "'./" + file + '?v=' + h + "'";
  });
  if (/' \+ ASSET_VERSION/.test(out)) throw new Error('an address in sw.js was not given its version');
  return out;
}

function pages(root, dir = '') {
  const out = [];
  for (const e of fs.readdirSync(path.join(root, dir), { withFileTypes: true })) {
    const p = dir ? dir + '/' + e.name : e.name;
    if (e.isDirectory()) { if (!/^(js|css|data|i18n|images|icons|fonts|p)$/.test(p)) out.push(...pages(root, p)); }
    else if (/\.html$/.test(e.name)) out.push(p);
  }
  return out;
}

function run(root) {
  const v = versions(root);
  const index = path.join(root, 'index.html');
  const top = fs.readFileSync(index, 'utf8');
  const later = {};
  for (const f of laterFiles(root, top)) { const h = v(f); if (h) later[f] = h; else console.warn('not there, left out of the list: ' + f); }
  // everything is made before anything is written: a mistake stops the deploy with the files as they were
  const made = pages(root).map(p => [p, stampHtml(fs.readFileSync(path.join(root, p), 'utf8'), v, later)]);
  const worker = stampWorker(fs.readFileSync(path.join(root, 'sw.js'), 'utf8'), v, stampHtml(top, v, later));
  for (const [p, html] of made) fs.writeFileSync(path.join(root, p), html);
  fs.writeFileSync(path.join(root, 'sw.js'), worker);
  return { pages: made.length, later };
}

module.exports = { run, versionOf, stampHtml, stampWorker, versions, laterFiles };

if (require.main === module) {
  const r = run(path.join(__dirname, '..', 'wireframe'));
  console.log('file versions: ' + r.pages + ' pages, ' + Object.keys(r.later).length + ' files read later');
}
