// 個体名を直す (12-28): the team puts right how someone's plant is written (a missing ' '), and nothing else of it
const test = require('node:test'), assert = require('node:assert'), fs = require('fs'), path = require('path');
const rd = (f) => fs.readFileSync(path.join(__dirname, '..', f), 'utf8');
test('the button comes only once the function is there, and a 図鑑 name is not sent', () => {
  const s = rd('wireframe/js/admin-plants.js');
  assert.ok(/fixOk \? '<button/.test(s) && /rpc\('admin_fix_plant_name', \{ p_plant_id: 0 \}\)/.test(s));
  assert.ok(/p_name: p\.cultivar_id \? null : val\('name'\)/.test(s));
  assert.ok(/plant_name_fix: '株の個体名を直した'/.test(rd('wireframe/js/admin-cases.js')));
});
test('the SQL: only the admin, only the words, and the log keeps what was there', { skip: !fs.existsSync(path.join(__dirname, '../supabase/migrations/20261228120000_admin_fix_plant_name.sql')) }, () => {
  const s = rd('supabase/migrations/20261228120000_admin_fix_plant_name.sql');
  assert.ok(/if not public\.is_admin\(\) then/.test(s));
  assert.ok(/revoke all on function public\.admin_fix_plant_name\(bigint, text, text, text\) from public, anon;/.test(s));
  assert.deepStrictEqual(s.match(/update public\.plants set [^;]+;/g), ['update public.plants set nickname = v_nick, seed_mark = v_mark, cultivar_name = v_name where id = v.id;']);
  assert.ok(/'from', jsonb_build_object/.test(s) && /'to', jsonb_build_object/.test(s));
});
