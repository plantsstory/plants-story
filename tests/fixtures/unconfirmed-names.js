// Made-up archive for the opening-day switch tests (tests/unconfirmed-names.test.js): recorded names, an ordinary
// name short of a record, and three names made from a plant page that still wait for their kind (tag needs_kind) —
// one name only, two already researched to a full record (so they would reach every list but for the switch).
'use strict';
const IPNI = [{ url: 'https://www.ipni.org/n/1' }];
function species(author, year, place, extra) {
  return [Object.assign({ trust: 90, source_type: 'ipni_powo', body: 'Described by ' + author + ' in ' + year + ' from ' + place + '.',
    structured: { author_name: author, publication_year: year, type_locality: place, known_habitats: place, first_description: 'Journal 1: ' + year },
    sources: IPNI }, extra || {})];
}
function row(id, name, type, extra) {
  return Object.assign({ id, cultivar_name: name, genus: 'Anthurium', type, origins: [], aliases: null, tags: null,
    created_at: '2026-10-0' + (id % 9 + 1) + 'T00:00:00Z', updated_at: '2026-11-01T00:00:00Z', changed_at: '2026-11-01T00:00:00Z',
    verified_at: null, parent_a_id: null, parent_b_id: null, parent_a_text: null, parent_b_text: null, formula_status: null,
    species_qualifier: null, selected_from_id: null, locality: null, ai_status: null, is_private: false, user_id: null,
    name_status: null, verification_note: null }, extra || {});
}
const NEW = ['from_plant', 'quick_post', 'needs_kind'];
const rows = [
  row(1, 'Anthurium crystallinum', 'species', { origins: species('Linden & André', 1873, 'Colombia') }),
  row(2, 'Anthurium magnificum', 'species', { origins: species('Linden', 1865, 'Colombia') }),
  row(3, "Anthurium 'Dark Mama'", 'hybrid', { parent_a_text: 'Anthurium crystallinum', parent_b_text: 'Anthurium magnificum', parent_a_id: 1, parent_b_id: 2,
    tags: ['parentage:hybrid'],
    origins: [{ trust: 70, source_type: 'manual', author: { isAI: false }, body: 'Made by Old Breeder from crystallinum and magnificum.',
      structured: { breeder: 'Old Breeder', naming_year: 2015 }, sources: [{ url: 'https://example.org/dark-mama' }] }] }),
  row(4, 'Anthurium shortone', 'species', { origins: [{ trust: 50, source_type: 'manual', author: { isAI: false }, body: 'A species.', structured: { author_name: 'Engler' } }] }),
  row(5, 'Anthurium Little [Seedling]', 'seedling', { user_id: '00000000-0000-0000-0000-000000000005' }),
  // made from a plant page, name only (the usual case)
  row(10, 'Anthurium newname', 'species', { tags: NEW.slice(), created_at: '2026-12-18T09:00:00Z', user_id: '00000000-0000-0000-0000-00000000000b' }),
  // made from a plant page and already researched (AI) to a full record, before the admin set the kind
  row(11, 'Anthurium hiddenspecies', 'species', { tags: NEW.slice(), created_at: '2026-12-18T10:00:00Z', user_id: '00000000-0000-0000-0000-00000000000b',
    origins: species('Croat', 1991, 'Ecuador') }),
  row(12, "Anthurium 'Night Sky'", 'clone', { tags: ['parentage:unknown'].concat(NEW), created_at: '2026-12-18T11:00:00Z', parent_a_id: 1, parent_a_text: 'Anthurium crystallinum',
    origins: [{ trust: 60, source_type: 'manual', author: { isAI: false }, body: 'Named by New Namer in 2024 from a crystallinum seedling, as sold by a nursery.',
      structured: { namer: 'New Namer', naming_year: 2024 }, sources: [{ url: 'https://example.org/night-sky' }] }] }),
];
const images = [
  { id: 1, cultivar_name: 'Anthurium crystallinum', storage_path: 'u/crystallinum.jpg', created_at: '2026-12-01T00:00:00Z', display_order: 0 },
  { id: 2, cultivar_name: 'Anthurium newname', storage_path: 'u/newname.jpg', created_at: '2026-12-18T09:30:00Z', display_order: 0 },
  { id: 3, cultivar_name: "Anthurium 'Night Sky'", storage_path: 'u/nightsky.jpg', created_at: '2026-12-18T12:00:00Z', display_order: 0 },
];
// the same archive as if nobody had tagged the new names (the switch off must not care about the tag)
function untagged() {
  return rows.map(r => Object.assign({}, r, { tags: r.tags ? r.tags.filter(t => t !== 'needs_kind') : r.tags }));
}
const HIDDEN = ['Anthurium newname', 'Anthurium hiddenspecies', "Anthurium 'Night Sky'"];
module.exports = { rows, images, untagged, HIDDEN };
