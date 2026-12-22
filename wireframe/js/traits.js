/* 原種の「生え方」と「葉柄の断面」(2026-12-22, owner: 「記載があれば書く、憶測では書かないような仕組みにして欲しい」)
   A value is shown only when the words of the description quoted with it say it, and it has a source.
   The same words and checks are in the database (supabase/migrations/20261223100000_species_traits_more_words.sql,
   species_trait_ok) and in the AI fill (supabase/functions/_shared/species-traits.mjs);
   tests/species-traits.test.js keeps the three alike. Used by archive.js (the species page) and the admin. */
(function (root) {
  'use strict';
  // value → the words a description uses for it (case-insensitive; Latin forms too)
  var PATTERNS = {
    habit: {
      epiphytic: '(^|[^a-z-])(epiphyt|ep[ií]fit)',
      terrestrial: 'terrestr',
      hemiepiphytic: 'hemi-?epiphyt',
      lithophytic: 'lithophyt|epilith|epipetr|rupicol|saxicol'
    },
    petiole: {
      terete: '(^|[^a-z])tere(te|s|tibus)([^a-z]|$)',
      subterete: 'subtere(te|s|tibus)',
      d_shaped: 'd-shaped',
      sulcate: 'sulcat|canalicul|canicul|grooved',
      flattened: 'flattened|complanat',
      angular: 'angul|angled|tetragon',
      ribbed: 'ribbed|costat|costa([^a-z]|$)|(^|[^a-z])ribs?([^a-z]|$)',
      winged: 'winged|(^|[^a-z])wings?([^a-z]|$)|(^|[^a-z])alat'
    }
  };
  var LABELS = {
    jp: {
      epiphytic: '着生', terrestrial: '地生', hemiepiphytic: '半着生', lithophytic: '岩上生',
      terete: '円い', subterete: 'ほぼ円い', d_shaped: 'D字形', sulcate: '上面に溝', flattened: '上面が平ら',
      angular: '角ばる', ribbed: '縦に稜（すじ）がある', winged: '翼がある'
    },
    en: {
      epiphytic: 'Epiphytic', terrestrial: 'Terrestrial', hemiepiphytic: 'Hemiepiphytic', lithophytic: 'Lithophytic (on rocks)',
      terete: 'Terete (round)', subterete: 'Subterete (almost round)', d_shaped: 'D-shaped', sulcate: 'Grooved above (sulcate)',
      flattened: 'Flattened above', angular: 'Angular', ribbed: 'Ribbed', winged: 'Winged'
    }
  };
  // the words the database's own check uses, word for word (tests compare them with the migration)
  function supported(field, vals, quote) {
    var pats = PATTERNS[field];
    var q = String(quote || '').toLowerCase();
    if (!pats || !Array.isArray(vals) || !vals.length || vals.length > 4 || q.length < 4) return false;
    var seen = {};
    for (var i = 0; i < vals.length; i++) {
      var v = vals[i];
      if (!Object.prototype.hasOwnProperty.call(pats, v) || seen[v]) return false;
      seen[v] = 1;
      if (!new RegExp(pats[v]).test(q)) return false;
    }
    return true;
  }
  // a row the page may show: known words that the quote says, and a source
  function showable(row) {
    return !!row && supported(row.field, row.vals, row.quote) && String(row.source || '').trim().length >= 3;
  }
  function label(v, lang) { return (LABELS[lang === 'en' ? 'en' : 'jp'] || {})[v] || v; }
  function valueText(row, lang) {
    return (row.vals || []).map(function (v) { return label(v, lang); }).join(lang === 'en' ? ', ' : '・');
  }
  var api = { PATTERNS: PATTERNS, LABELS: LABELS, FIELDS: ['habit', 'petiole'], supported: supported, showable: showable, label: label, valueText: valueText };
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.AoTraits = api;
})(typeof window !== 'undefined' ? window : this);
