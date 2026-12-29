// 12-29: put a copy back (docs/backup.md).
//   node scripts/backup/restore.js <folder> [table …] > back.sql   → SQL that adds the rows that are missing (never changes a row
//        that is there), for the Supabase SQL editor
//   node scripts/backup/restore.js --test <folder>   → puts the whole copy into an empty Postgres (PG* env vars), reads it again and
//        compares every row; the weekly job does this before it keeps the copy
'use strict';
const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');
const id = s => '"' + String(s).replace(/"/g, '""') + '"';
const lit = s => "'" + String(s).replace(/'/g, "''") + "'";
const cols = shape => shape.columns.filter(c => !c.generated).map(c => id(c.name)).join(', ');

function putBack(table, rows, shape) {
  const out = [];
  for (let i = 0; i < rows.length; i += 200) {
    out.push('insert into public.' + id(table) + ' (' + cols(shape) + ') overriding system value\nselect ' + cols(shape)
      + ' from jsonb_populate_recordset(null::public.' + id(table) + ', ' + lit(JSON.stringify(rows.slice(i, i + 200))) + '::jsonb)\non conflict do nothing;');
  }
  return out.join('\n');
}
// triggers and links between tables are not run while the rows go in (the rows are already as the site made them)
const wrap = sql => "begin;\nset local standard_conforming_strings = on;\nset local session_replication_role = replica;\n" + sql + '\ncommit;\n';
const load = (dir, t) => JSON.parse(fs.readFileSync(path.join(dir, t + '.json'), 'utf8'));

function psql(sql) { return execFileSync('psql', ['-q', '-t', '-A', '-v', 'ON_ERROR_STOP=1', '-f', '-'], { input: sql, encoding: 'utf8', maxBuffer: 1 << 30, stdio: ['pipe', 'pipe', 'inherit'] }); }
const same = (a, b) => JSON.stringify(sorted(a)) === JSON.stringify(sorted(b));
const sorted = v => Array.isArray(v) ? v.map(sorted) : v && typeof v === 'object' ? Object.fromEntries(Object.keys(v).sort().map(k => [k, sorted(v[k])])) : v;
function tryIt(dir) {
  const shape = JSON.parse(fs.readFileSync(path.join(dir, 'shape.json'), 'utf8')), about = JSON.parse(fs.readFileSync(path.join(dir, 'about.json'), 'utf8'));
  let n = 0;
  for (const t of Object.keys(about.counts)) {
    const rows = load(dir, t), s = shape[t];
    if (rows.length !== about.counts[t]) throw new Error(t + ': ' + rows.length + ' rows in the file, ' + about.counts[t] + ' read');
    psql('create table public.' + id(t) + ' (' + s.columns.map(c => id(c.name) + ' ' + c.type + (c.not_null ? ' not null' : '')).join(', ') + (s.key ? ', primary key (' + s.key.map(id).join(', ') + ')' : '') + ');');
    if (!rows.length) continue;
    const all = { columns: s.columns.map(c => ({ ...c, generated: false })) };   // a plain table here: every column is put in and compared
    psql("set time zone 'UTC';\n" + wrap(putBack(t, rows, all)));
    const back = JSON.parse(psql("set time zone 'UTC';\nselect jsonb_agg(to_jsonb(t)" + (s.key ? ' order by ' + s.key.map(id).join(', ') : '') + ') from public.' + id(t) + ' t;'));
    if (back.length !== rows.length) throw new Error(t + ': ' + rows.length + ' rows went in, ' + back.length + ' came back');
    rows.forEach((r, i) => { if (!same(r, back[i])) throw new Error(t + ': row ' + (i + 1) + ' came back different'); });
    n += rows.length;
  }
  return { tables: Object.keys(about.counts).length, rows: n };
}

module.exports = { putBack, wrap, tryIt };
if (require.main === module) {
  const a = process.argv.slice(2);
  try {
    if (a[0] === '--test') { const r = tryIt(a[1]); console.log('put back and compared: ' + r.rows + ' rows in ' + r.tables + ' tables, all the same'); }
    else {
      const shape = JSON.parse(fs.readFileSync(path.join(a[0], 'shape.json'), 'utf8')), which = a.length > 1 ? a.slice(1) : Object.keys(shape);
      process.stdout.write(wrap(which.map(t => putBack(t, load(a[0], t), shape[t])).join('\n')));
    }
  } catch (e) { console.error('::error::' + e.message); process.exit(1); }
}
