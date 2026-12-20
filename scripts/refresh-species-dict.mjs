#!/usr/bin/env node
// Anthurium species-name dictionary — monthly refresh (owner 12-20; .github/workflows/species-dict.yml runs it on the 5th).
//
//   node scripts/refresh-species-dict.mjs [--out wireframe/data] [--changes species-dict-changes.json]
//        [--overrides scripts/species-dict/overrides.json] [--zip <local wcvp.zip> --released YYYY-MM-DD] [--no-ipni] [--recent-years 6]
// Paths are taken from the repository root, wherever it is run from.
//
// Sources (public, no keys):
//   WCVP  https://sftp.kew.org/pub/data-repositories/WCVP/wcvp.zip   (Kew, CC BY 3.0)  = base
//   IPNI  https://www.ipni.org/api/1/search?q=genus:Anthurium        (Kew, CC BY)      = newly published names
// Needs: Node 18+ (global fetch) and `unzip` on PATH (present on ubuntu-latest and Git Bash).
//
// Writes:
//   wireframe/data/anthurium-species.json      the dictionary (names only), read by js/species-dict.js (株を追加)
//   wireframe/data/species-dict-changes.json   what changed; the admin page's データ点検 lists `pending`
//   the date in the credit line of the about page (wireframe/index.html, wireframe/i18n/translations.json:
//   <span data-spd-released>YYYY-MM-DD</span>) when the WCVP release changes with the data
// Reads: scripts/species-dict/overrides.json  { "acceptUpstream": ["epithet", ...] } — the admin releases a held name
//
// Rules:
//   * newly accepted names are added automatically
//   * a name that was accepted last time and is no longer accepted upstream is NOT dropped:
//     it stays in `accepted` with a `hold` note and is listed in species-dict-changes.json `pending`
//     until the admin puts it in overrides.json acceptUpstream.

import { spawn } from 'node:child_process';
import { createInterface } from 'node:readline';
import { createWriteStream, existsSync, readFileSync, writeFileSync, mkdirSync, rmSync } from 'node:fs';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { join, resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { tmpdir } from 'node:os';

const UA = 'aroidorigins-species-dict/1.0';
const GENUS = 'Anthurium';
const WCVP_URL = 'https://sftp.kew.org/pub/data-repositories/WCVP/wcvp.zip';
const IPNI_URL = 'https://www.ipni.org/api/1/search';

const args = process.argv.slice(2);
const opt = (k, d) => { const i = args.indexOf(k); return i >= 0 ? args[i + 1] : d; };
const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const OUT = resolve(ROOT, opt('--out', 'wireframe/data'));
const LOCAL_ZIP = opt('--zip', null) && resolve(opt('--zip', null));
const NO_IPNI = args.includes('--no-ipni');
const RECENT_YEARS = Number(opt('--recent-years', 6));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const today = new Date().toISOString().slice(0, 10);

async function get(url, tries = 4) {
  for (let i = 1; ; i++) {
    try {
      const res = await fetch(url, { headers: { 'User-Agent': UA, Accept: 'application/json' } });
      if (res.ok) return res;
      if (i >= tries || (res.status < 500 && res.status !== 429)) throw new Error(`HTTP ${res.status} ${url}`);
    } catch (e) { if (i >= tries) throw e; }
    await sleep(5000 * i);
  }
}

// ---------- WCVP ----------
async function wcvpZip() {
  if (LOCAL_ZIP) return { path: LOCAL_ZIP, lastModified: opt('--released', null), etag: null, temp: false };
  const res = await get(WCVP_URL);
  const dir = join(tmpdir(), 'spdict-wcvp'); mkdirSync(dir, { recursive: true });
  const path = join(dir, 'wcvp.zip');
  await pipeline(Readable.fromWeb(res.body), createWriteStream(path));
  const lm = res.headers.get('last-modified');
  return { path, lastModified: lm ? new Date(lm).toISOString().slice(0, 10) : null, etag: res.headers.get('etag'), temp: true };
}

async function readWcvp(zipPath) {
  // Data only: the CSV is streamed out of the archive and parsed as text, nothing is executed.
  const child = spawn('unzip', ['-p', zipPath, 'wcvp_names.csv'], { stdio: ['ignore', 'pipe', 'inherit'] });
  const rl = createInterface({ input: child.stdout, crlfDelay: Infinity });
  let H = null; const rows = []; const nameById = new Map(); let total = 0;
  for await (const line of rl) {
    const c = line.split('|');
    if (!H) { H = Object.fromEntries(c.map((k, i) => [k.replace(/^\uFEFF/, ''), i])); continue; }
    total++;
    nameById.set(c[H.plant_name_id], c[H.taxon_name]);
    if (c[H.genus] !== GENUS) continue;
    rows.push({
      id: c[H.plant_name_id], ipni: c[H.ipni_id], rank: c[H.taxon_rank], status: c[H.taxon_status],
      hyb: c[H.species_hybrid], name: c[H.taxon_name], auth: c[H.taxon_authors],
      year: Number((c[H.first_published].match(/(\d{4})/) || [])[1]) || undefined,
      acc: c[H.accepted_plant_name_id], formula: c[H.hybrid_formula],
    });
  }
  await new Promise((res, rej) => child.on('close', (code) => (code ? rej(new Error('unzip exit ' + code)) : res())));
  if (!H || total < 1000000 || rows.length < 1500) throw new Error(`WCVP looks wrong (rows ${total}, ${GENUS} ${rows.length}) — not writing anything`);
  return { rows, nameById, total };
}

const strip = (name) => name.replace(new RegExp('^' + GENUS + '\\s+'), '').replace(/^×\s*/, '');
const STATUS_CODE = { Synonym: undefined, Illegitimate: 'illeg', Invalid: 'inval', Orthographic: 'orth', Misapplied: 'misap' };

function buildFromWcvp({ rows, nameById }) {
  const accepted = [], synonyms = [], hybrids = [], unplaced = [];
  for (const r of rows) {
    if (r.rank === 'Genus' || !strip(r.name) || r.name === GENUS) continue;
    const e = { n: strip(r.name), a: r.auth || undefined, y: r.year };
    if (r.status === 'Accepted' && !r.hyb) accepted.push(e);
    else if (r.status === 'Artificial Hybrid' || (r.status === 'Accepted' && r.hyb)) hybrids.push({ ...e, f: r.formula || undefined });
    else if (r.acc && r.acc !== r.id && nameById.has(r.acc)) synonyms.push({ ...e, to: nameById.get(r.acc), s: STATUS_CODE[r.status] ?? (r.status === 'Synonym' ? undefined : r.status.toLowerCase()), x: r.hyb ? 1 : undefined });
    else unplaced.push({ ...e, s: r.status.toLowerCase(), x: r.hyb ? 1 : undefined });
  }
  const by = (a, b) => (a.n < b.n ? -1 : a.n > b.n ? 1 : (a.a || '') < (b.a || '') ? -1 : 1);
  return { accepted: accepted.sort(by), synonyms: synonyms.sort(by), hybrids: hybrids.sort(by), unplaced: unplaced.sort(by) };
}

// ---------- IPNI ----------
async function readIpni() {
  const out = []; let cursor = '*', total = 0;
  for (let page = 0; page < 40; page++) {
    const res = await get(`${IPNI_URL}?q=${encodeURIComponent('genus:' + GENUS)}&perPage=500&cursor=${encodeURIComponent(cursor)}`);
    const j = await res.json();
    total = j.totalResults;
    out.push(...(j.results || []));
    if (!j.results || j.results.length < 500 || !j.cursor || out.length >= total) break;
    cursor = j.cursor;
    await sleep(1500);
  }
  if (out.length < 1500) throw new Error(`IPNI returned only ${out.length} names`);
  return out;
}

function ipniNotInWcvp(ipni, rows) {
  const ids = new Set(rows.map((r) => r.ipni).filter(Boolean));
  const names = new Set(rows.map((r) => r.name.replace(/×\s*/, '').toLowerCase()));
  const RANKS = new Set(['spec.', 'var.', 'subsp.', 'f.', 'subvar.']);
  const seen = new Set(), recent = [], older = [];
  const minYear = new Date().getFullYear() - RECENT_YEARS;
  for (const r of ipni) {
    if (r.genus !== GENUS || !RANKS.has(r.rank) || r.suppressed || r.topCopy === false) continue;
    const clean = String(r.name).replace(/×\s*/, '');
    if (ids.has(r.id) || names.has(clean.toLowerCase()) || seen.has(clean)) continue;
    seen.add(clean);
    const e = { n: strip(r.name), a: r.authors || undefined, y: r.publicationYear || undefined, id: r.id, ref: (r.reference || '').trim() || undefined, x: r.hybrid ? 1 : undefined };
    ((e.y || 0) >= minYear ? recent : older).push(e);
  }
  const by = (a, b) => (a.n < b.n ? -1 : 1);
  return { recent: recent.sort(by), older: older.sort(by) };
}

// ---------- diff / hold ----------
function applyHolds(now, prev, overrides) {
  const release = new Set((overrides.acceptUpstream || []).map((s) => s.trim()));
  const nowAcc = new Set(now.accepted.map((e) => e.n));
  const synBy = new Map(now.synonyms.map((e) => [e.n, e]));
  const unpBy = new Map(now.unplaced.map((e) => [e.n, e]));
  const run = { date: today, added: [], becameSynonym: [], removed: [], released: [], ipniAdded: [], ipniNowInWcvp: [] };
  if (!prev) return run;
  const prevAcc = new Map(prev.accepted.map((e) => [e.n, e]));
  for (const e of now.accepted) if (!prevAcc.has(e.n)) run.added.push(e.n);
  for (const [n, e] of prevAcc) {
    if (nowAcc.has(n)) continue;
    const syn = synBy.get(n), unp = unpBy.get(n);
    const hold = syn ? { s: 'synonym', to: syn.to } : { s: unp ? unp.s : 'removed' };
    if (release.has(n)) { run.released.push(n); continue; }
    const firstSeen = e.hold ? e.hold.since : today;
    if (!e.hold) (syn ? run.becameSynonym : run.removed).push(syn ? { n, to: syn.to } : { n, now: hold.s });
    now.accepted.push({ n, a: e.a, y: e.y, hold: { ...hold, since: firstSeen } });
  }
  now.accepted.sort((a, b) => (a.n < b.n ? -1 : a.n > b.n ? 1 : 0));
  const prevIpni = new Set((prev.ipniNew || []).map((e) => e.n));
  const nowIpni = new Set(now.ipniNew.map((e) => e.n));
  for (const n of nowIpni) if (!prevIpni.has(n)) run.ipniAdded.push(n);
  for (const n of prevIpni) if (!nowIpni.has(n) && nowAcc.has(n)) run.ipniNowInWcvp.push(n);
  return run;
}

// ---------- main ----------
const readJson = (p) => (existsSync(p) ? JSON.parse(readFileSync(p, 'utf8')) : null);
mkdirSync(OUT, { recursive: true });
const dictPath = join(OUT, 'anthurium-species.json');
const changesPath = join(OUT, opt('--changes', 'species-dict-changes.json'));
const prev = readJson(dictPath);
const prevChanges = readJson(changesPath) || { runs: [] };
const overrides = readJson(resolve(ROOT, opt('--overrides', 'scripts/species-dict/overrides.json'))) || {};

const zip = await wcvpZip();
const wcvp = await readWcvp(zip.path);
if (zip.temp) rmSync(zip.path, { force: true });
const now = buildFromWcvp(wcvp);

let ipniMeta = prev?.meta?.ipni || null, ipniOlder = prev?.ipniOlderNotInWcvp;
now.ipniNew = prev?.ipniNew || [];
if (!NO_IPNI) {
  try {
    const ipni = await readIpni();
    const { recent, older } = ipniNotInWcvp(ipni, wcvp.rows);
    now.ipniNew = recent; ipniOlder = older.length;
    ipniMeta = { fetched: today, names: ipni.length, url: 'https://www.ipni.org/' };
  } catch (e) { console.error('IPNI failed, keeping the previous ipniNew list:', e.message); }
}

const run = applyHolds(now, prev, overrides);
const isInfra = (n) => /\s(var|subsp|f|subvar)\.\s/.test(' ' + n);
const counts = {
  acceptedSpecies: now.accepted.filter((e) => !isInfra(e.n)).length,
  acceptedInfraspecific: now.accepted.filter((e) => isInfra(e.n)).length,
  held: now.accepted.filter((e) => e.hold).length,
  synonyms: now.synonyms.length, hybrids: now.hybrids.length, unplaced: now.unplaced.length,
  ipniNew: now.ipniNew.length, ipniOlderNotInWcvp: ipniOlder,
};
const body = { accepted: now.accepted, synonyms: now.synonyms, hybrids: now.hybrids, unplaced: now.unplaced, ipniNew: now.ipniNew };
const same = prev && JSON.stringify({ accepted: prev.accepted, synonyms: prev.synonyms, hybrids: prev.hybrids, unplaced: prev.unplaced, ipniNew: prev.ipniNew }) === JSON.stringify(body);
console.log(JSON.stringify({ counts, wcvpRows: wcvp.total, changed: !same, run }, null, 1));
if (same) { console.log('no change — files left as they are'); process.exit(0); }

const dict = {
  meta: {
    genus: GENUS, generated: today, counts,
    wcvp: { released: zip.lastModified || prev?.meta?.wcvp?.released || null, etag: zip.etag || undefined, url: 'https://sftp.kew.org/pub/data-repositories/WCVP/' },
    ipni: ipniMeta,
    credit: 'WCVP (2026). World Checklist of Vascular Plants. Facilitated by the Royal Botanic Gardens, Kew. https://powo.science.kew.org/ — CC BY 3.0. / IPNI (2026). International Plant Names Index. The Royal Botanic Gardens, Kew, Harvard University Herbaria & Libraries and Australian National Herbarium. https://www.ipni.org — CC BY.',
    keys: 'n = name after "Anthurium " · a = authors · y = year · to = accepted name · s = status note · x = written with × · f = hybrid formula · hold = no longer accepted upstream, waiting for the admin',
  },
  ...body,
};
// one entry per line: small diffs in git, still compact
const lines = (arr) => '[\n' + arr.map((e) => JSON.stringify(e)).join(',\n') + '\n]';
writeFileSync(dictPath, '{"meta":' + JSON.stringify(dict.meta) + ',\n' + Object.keys(body).map((k) => JSON.stringify(k) + ':' + lines(body[k])).join(',\n') + '}\n');

const pending = now.accepted.filter((e) => e.hold).map((e) => ({ n: e.n, ...e.hold }));
const hasNews = run.added.length || run.becameSynonym.length || run.removed.length || run.released.length || run.ipniAdded.length || run.ipniNowInWcvp.length;
const runs = prev ? (hasNews ? [run, ...prevChanges.runs].slice(0, 12) : prevChanges.runs) : [{ date: today, first: true, note: 'first build — everything is new', counts }];
writeFileSync(changesPath, JSON.stringify({ generated: today, wcvpReleased: dict.meta.wcvp.released, pending, runs }, null, 1) + '\n');
// the credit line on the about page says which WCVP release the names come from
const released = dict.meta.wcvp.released;
if (released) {
  for (const f of ['wireframe/index.html', 'wireframe/i18n/translations.json']) {
    const fp = join(ROOT, f);
    if (!existsSync(fp)) continue;
    const t = readFileSync(fp, 'utf8'), u = t.replace(/(<span data-spd-released>)\d{4}-\d{2}-\d{2}(<\/span>)/g, '$1' + released + '$2');
    if (u !== t) writeFileSync(fp, u);
  }
}
console.log('wrote', dictPath, changesPath);
