// 12-20 (owner): deleting a plant also deletes the 図鑑 entry that adding it made, when nothing else is on it
// (SQL 20261220110000_delete_plant_entry.sql delete_plant + js/plants.js deletePlant).
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const ROOT = path.join(__dirname, '..');
const SQL = fs.readFileSync(path.join(ROOT, 'supabase', 'migrations', '20261220110000_delete_plant_entry.sql'), 'utf8');
const SRC = fs.readFileSync(path.join(ROOT, 'wireframe', 'js', 'plants.js'), 'utf8');

test('the SQL runs inside the workflow transaction and can run again', () => {
  assert.ok(!/^\s*(begin|commit|start transaction)\s*;/im.test(SQL), 'no begin/commit of its own');
  assert.ok(/create or replace function public\.delete_plant\(p_id bigint, p_dry_run boolean default false\)/.test(SQL));
  assert.ok(/create or replace function public\.delete_plant_entry_kept\(/.test(SQL));
  assert.ok(!/create function /i.test(SQL.replace(/create or replace function/gi, '')), 'every function is create or replace');
});

test('delete_plant: definer, search_path, authenticated only; the helper for nobody', () => {
  const fn = SQL.slice(SQL.indexOf('create or replace function public.delete_plant('));
  assert.ok(/security definer\s+set search_path = public/.test(fn));
  assert.ok(/revoke all on function public\.delete_plant\(bigint, boolean\) from public, anon;/.test(SQL));
  assert.ok(/grant execute on function public\.delete_plant\(bigint, boolean\) to authenticated;/.test(SQL));
  assert.ok(/revoke all on function public\.delete_plant_entry_kept\(bigint, bigint, uuid\) from public, anon, authenticated;/.test(SQL));
  assert.ok(!/grant execute on function public\.delete_plant_entry_kept/.test(SQL));
});

test('the entry is locked, and every agreed reason keeps it', () => {
  assert.ok(/from public\.cultivars where id = v\.cultivar_id for update/.test(SQL));
  assert.ok(/pg_advisory_xact_lock\(hashtext\('ao_plant_name:'/.test(SQL), "register_plant's lock for the spelling");
  ['not_from_plant', 'other_owner', 'confirmed', 'other_plants', 'others_photos', 'photo_on_other_plant', 'human_origins', 'linked',
   'comments', 'wishes', 'favorites', 'votes', 'photo_permissions'].forEach((r) => assert.ok(SQL.includes("then '" + r + "'"), r));
  assert.ok(/parent_a_id = c\.id or x\.parent_b_id = c\.id or x\.selected_from_id = c\.id/.test(SQL));
  assert.ok(/'synonym_of:' \|\| c\.id/.test(SQL));
  assert.ok(/in \('ai', 'database'\)/.test(SQL) && /'isAI', ''\) = 'true'/.test(SQL));
  // a dry run deletes nothing
  assert.ok(/if not coalesce\(p_dry_run, false\) then\s+delete from public\.plants/.test(SQL));
});

test('plants.js asks the database first, says when the entry goes, and falls back before the SQL', () => {
  const i = SRC.indexOf('function deletePlant()');
  assert.ok(i > 0);
  const body = SRC.slice(i, SRC.indexOf('\n  }\n', i));
  assert.ok(body.includes('delRpc(p.id, true)'), 'dry run before the question');
  assert.ok(body.includes("'図鑑の『' + nm + '』も消えます（ほかに株や記録がないため）'"));
  assert.ok(body.includes("'株のページと図鑑の『' + nm + '』を消しました'"));
  assert.ok(body.includes("c.from('plants').delete().eq('id', p.id)"), 'the old delete when the function is not there');
  assert.ok(body.includes('removeStored(res.archive_paths)'));
  assert.ok(/function delRpc\(id, dry\)[\s\S]*?isMissing\(r\.error\)\) \{ _delRpcMissing = true; return null; \}/.test(SRC));
  assert.ok(/c\.rpc\('delete_plant', \{ p_id: id, p_dry_run: !!dry \}\)/.test(SRC));
});
