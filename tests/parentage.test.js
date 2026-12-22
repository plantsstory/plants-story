// 12-22 (docs/ai-fill-rules.md 5-1, 5-2): the AI's "A × B" is cut only at the cross sign, and a Clone's namer is not shown as its breeder.
const test = require('node:test');
const assert = require('node:assert');
const path = require('path');
const { pathToFileURL } = require('url');
const R = path.join(__dirname, '..');
const META = require(path.join(R, 'wireframe', 'js', 'entry-meta.js'));

let split;
test.before(async () => { split = (await import(pathToFileURL(path.join(R, 'supabase', 'functions', '_shared', 'parentage.mjs')).href)).splitParentage; });

test('an x inside a name is not a cross sign', () => {
  assert.deepStrictEqual(split('Anthurium luxurians × Anthurium magnificum'), { parentA: 'Anthurium luxurians', parentB: 'Anthurium magnificum' });
  assert.deepStrictEqual(split('Anthurium luxurians x Anthurium magnificum'), { parentA: 'Anthurium luxurians', parentB: 'Anthurium magnificum' });
});
test('anything that is not two parents gives nothing', () => {
  for (const t of [null, '', 'unknown', 'Anthurium luxurians', 'A × B × C', 'unknown × unknown', 'Unknown; reportedly from a batch']) assert.strictEqual(split(t), null, String(t));
});
test("a Clone's namer is not titled as its breeder", () => {
  const rec = (type, s, who) => ({ cultivar_name: "Anthurium 'Test'", type, origins: [{ discoverer_or_breeder: who, trust: 50, structured: s }] });
  assert.ok(!META.title(rec('clone', { namer: 'Someone' }, 'Someone')).includes('作出者'));
  assert.ok(META.title(rec('clone', { namer: 'Someone', breeder: 'Maker' }, 'Maker')).includes('作出者'));
  assert.ok(META.title(rec('hybrid', { }, 'Maker')).includes('作出者'));
});
