// The deploy's list-making steps (.github/workflows/deploy.yml: generate-sitemap → build-cultivars-json → build-old-names → build-band →
// generate-static-pages) run offline on made-up rows, in a throwaway copy of the repo, so a test can read what they
// write. The database answers come from offline-net.js (no network is touched) and the clock is fixed.
//   build({ root, rows, images, genera, hideUnconfirmed }) → { dir, files: { <path under wireframe/>: sha256 }, read(rel) }
'use strict';
const fs = require('fs');
const os = require('os');
const path = require('path');
const crypto = require('crypto');
const { execFileSync } = require('child_process');

const REPO = path.join(__dirname, '..', '..');
const STEPS = ['generate-sitemap.js', 'build-cultivars-json.js', 'build-old-names.js', 'build-band.js', 'generate-static-pages.js'];

function walk(dir, base, out) {
  for (const n of fs.readdirSync(dir)) {
    const p = path.join(dir, n), rel = base ? base + '/' + n : n;
    const st = fs.statSync(p);
    if (st.isDirectory()) walk(p, rel, out);
    else out[rel] = crypto.createHash('sha256').update(fs.readFileSync(p)).digest('hex');
  }
  return out;
}

// a plain recursive copy: fs.cpSync kills the process on Windows (Node 24, 0xC0000409) when the source path has
// non-ASCII letters, as the owner's PC folder does (デスクトップ)
function copyDir(src, dst) {
  fs.mkdirSync(dst, { recursive: true });
  for (const e of fs.readdirSync(src, { withFileTypes: true })) {
    const s = path.join(src, e.name), d = path.join(dst, e.name);
    if (e.isDirectory()) copyDir(s, d); else if (e.isFile()) fs.copyFileSync(s, d);
  }
}

function build(opts) {
  const root = opts.root || REPO;
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ao-build-'));
  for (const d of ['scripts', 'wireframe']) copyDir(path.join(root, d), path.join(dir, d));
  fs.symlinkSync(path.join(REPO, 'node_modules'), path.join(dir, 'node_modules'), process.platform === 'win32' ? 'junction' : 'dir');
  const fixture = path.join(dir, 'fixture.json');
  fs.writeFileSync(fixture, JSON.stringify({
    rows: opts.rows || [], images: opts.images || [],
    genera: opts.genera || [{ id: 1, slug: 'anthurium', name: 'Anthurium', is_visible: true, display_order: 1 }],
    hideUnconfirmed: !!opts.hideUnconfirmed,
  }));
  const env = Object.assign({}, process.env, { AO_OFFLINE_FIXTURE: fixture, TZ: 'Asia/Tokyo' });
  for (const s of STEPS) {
    execFileSync(process.execPath, ['-r', path.join(__dirname, 'offline-net.js'), path.join(dir, 'scripts', s)], { cwd: dir, env, stdio: 'pipe' });
  }
  const files = walk(path.join(dir, 'wireframe'), '', {});
  return {
    dir, files,
    read: rel => fs.readFileSync(path.join(dir, 'wireframe', rel), 'utf8'),
    has: rel => fs.existsSync(path.join(dir, 'wireframe', rel)),
    clean: () => fs.rmSync(dir, { recursive: true, force: true }),
  };
}

module.exports = { build, STEPS };
