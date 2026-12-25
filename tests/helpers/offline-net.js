// Preloaded (node -r) by offline-build.js: answers the build scripts' database reads from a fixture file instead of
// the network, fixes the clock, and sets the opening-day switch (wireframe/js/record-gate.js) as the test asks.
'use strict';
const fs = require('fs');
const path = require('path');
const { Readable } = require('stream');
const https = require('https');

const FIX = JSON.parse(fs.readFileSync(process.env.AO_OFFLINE_FIXTURE, 'utf8'));
const NOW = Date.parse('2026-12-19T03:00:00Z');

// ---- a fixed clock (story plan, band, sitemap dates) ----
const RealDate = Date;
class FixedDate extends RealDate {
  constructor(...a) { if (a.length === 0) super(NOW); else super(...a); }
  static now() { return NOW; }
}
global.Date = FixedDate;

// ---- the database ----
function answer(u) {
  const url = new URL(u, 'https://offline.invalid');
  const table = url.pathname.replace(/^\/rest\/v1\//, '');
  const q = url.searchParams;
  let rows;
  if (table === 'genera') rows = FIX.genera;
  else if (table === 'cultivars') rows = FIX.rows.filter(r => q.get('is_private') !== 'eq.false' || !r.is_private);
  else if (table === 'cultivar_images') rows = FIX.images;
  else if (table === 'affiliates' || table === 'tool_genres') rows = [];
  else if (table === 'species_traits') rows = FIX.traits || [];
  else throw new Error('offline-net: no answer for ' + url.pathname);
  const off = parseInt(q.get('offset') || '0', 10), lim = q.get('limit') ? parseInt(q.get('limit'), 10) : Infinity;
  return rows.slice(off, off + lim);
}
https.get = function (u, options, cb) {
  if (typeof options === 'function') cb = options;
  const body = JSON.stringify(answer(String(u)));
  const res = Readable.from([body]);
  res.setEncoding = function () { return this; };
  res.statusCode = 200;
  setImmediate(() => cb(res));
  return { on() { return this; } };
};
global.fetch = async function (u) {
  const data = answer(String(u));
  return { ok: true, status: 200, json: async () => JSON.parse(JSON.stringify(data)) };
};

// ---- the switch (set either way, so the tests read the same whatever the file says) ----
{
  const RG = require(path.join(process.cwd(), 'wireframe', 'js', 'record-gate.js'));
  if ('HIDE_UNCONFIRMED_NAMES' in RG) RG.HIDE_UNCONFIRMED_NAMES = !!FIX.hideUnconfirmed;
  else if (FIX.hideUnconfirmed) throw new Error('offline-net: record-gate.js has no HIDE_UNCONFIRMED_NAMES');
}
