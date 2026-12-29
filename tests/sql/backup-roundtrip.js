// called by backup-run.sh: node tests/sql/backup-roundtrip.js <database read> <empty database>
const { execFileSync } = require('child_process'), fs = require('fs'), os = require('os'), path = require('path');
const B = require('../../scripts/backup/run'), S = require('../../scripts/backup/restore');
const [from, to] = process.argv.slice(2), dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ao-back-'));
const q = (db, sql) => execFileSync('psql', ['-q', '-t', '-A', '-v', 'ON_ERROR_STOP=1', '-d', db, '-f', '-'], { input: sql, encoding: 'utf8', maxBuffer: 1 << 28 }).trim();
const lit = s => "'" + String(s).replace(/'/g, "''") + "'";
(async () => {
  q(from, `update auth.ctx set uid = null, admin = false;
    insert into public.cultivars (cultivar_name, type, genus, origins, tags) select 'Anthurium ''N' || n || '''', 'clone', 'Anthurium', jsonb_build_array(jsonb_build_object('body', '「引用」 "x" \\n $ao$ it''s ' || n)), array['a b', '"q"'] from generate_series(1, 1100) n;
    insert into public.plants (user_id, cultivar_id, cultivar_name, propagation, visibility, acquired_ym) values ('00000000-0000-0000-0000-00000000000b', 10, 'x', 'seed', 'private', null);
    insert into public.follows (follower_id, followee_id) values ('00000000-0000-0000-0000-00000000000b', '00000000-0000-0000-0000-00000000000c')`);
  const key = q(from, "update auth.ctx set admin = true, uid = '00000000-0000-0000-0000-00000000000a'; select public.admin_new_backup_key()").split('\n').pop();
  const call = B.caller(key, async (u, o) => { const a = JSON.parse(o.body), n = v => v === undefined ? 'null' : lit(v);
    return { ok: true, json: async () => JSON.parse(q(from, `set time zone 'UTC'; select public.backup_read(${lit(a.p_key)}, ${n(a.p_table)}, ${a.p_offset || 0}, ${a.p_limit || 500})`)) }; });
  const c = await B.copy(call); B.sane(c); B.save(dir, c);
  process.env.PGDATABASE = to;
  const r = S.tryIt(dir);
  if (r.rows < 1100) throw new Error('too few rows: ' + r.rows);
  console.log('ok round trip: ' + r.rows + ' rows in ' + r.tables + ' tables came back the same');
  // a mistake put right: a member's plant and 1,000 names gone from the site, everything else left as it is now
  q(from, "delete from public.plants; delete from public.cultivars where cultivar_name like '%''N%'; update public.cultivars set type = 'hybrid' where id = 10");
  const shape = JSON.parse(fs.readFileSync(path.join(dir, 'shape.json')));
  q(from, S.wrap(['cultivars', 'plants'].map(t => S.putBack(t, c.rows[t], shape[t])).join('\n')));
  const after = q(from, "select (select count(*) from public.cultivars where cultivar_name like '%''N%') || ' ' || (select count(*) from public.plants) || ' ' || (select type from public.cultivars where id = 10)");
  if (after !== '1100 1 hybrid') throw new Error('put back into the site: ' + after);
  console.log('ok put back into the site: what was missing only');
  // a file cut short is noticed
  fs.writeFileSync(path.join(dir, 'plants.json'), '[]');
  q(to, 'drop schema public cascade; create schema public');
  try { S.tryIt(dir); throw new Error('should not pass'); } catch (e) { if (!/rows in the file/.test(e.message)) throw e; console.log('ok a short file is refused'); }
  fs.rmSync(dir, { recursive: true, force: true });
})().catch(e => { console.error('FAIL ' + e.message); process.exit(1); });
