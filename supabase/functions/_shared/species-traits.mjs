// 原種の「生え方」と「葉柄の断面」(12-22): the words a description must contain for each value.
// Same patterns as wireframe/js/traits.js and the database check species_trait_ok
// (supabase/migrations/20261223100000_species_traits_more_words.sql); tests/species-traits.test.js keeps them alike.
export const PATTERNS = {
  habit: {
    epiphytic: '(^|[^a-z-])(epiphyt|ep[ií]fit)',
    terrestrial: 'terrestr',
    hemiepiphytic: 'hemi-?epiphyt',
    lithophytic: 'lithophyt|epilith|epipetr|rupicol|saxicol',
  },
  petiole: {
    terete: '(^|[^a-z])tere(te|s|tibus)([^a-z]|$)',
    subterete: 'subtere(te|s|tibus)',
    d_shaped: 'd-shaped',
    sulcate: 'sulcat|canalicul|canicul|grooved',
    flattened: 'flattened|complanat',
    angular: 'angul|angled|tetragon',
    ribbed: 'ribbed|costat|costa([^a-z]|$)|(^|[^a-z])ribs?([^a-z]|$)',
    winged: 'winged|(^|[^a-z])wings?([^a-z]|$)|(^|[^a-z])alat',
  },
};

export function supported(field, vals, quote) {
  const pats = PATTERNS[field];
  const q = String(quote || '').toLowerCase();
  if (!pats || !Array.isArray(vals) || !vals.length || vals.length > 4 || q.length < 4) return false;
  const seen = new Set();
  for (const v of vals) {
    if (!Object.prototype.hasOwnProperty.call(pats, v) || seen.has(v)) return false;
    seen.add(v);
    if (!new RegExp(pats[v]).test(q)) return false;
  }
  return true;
}

// spaces, line breaks, OCR hyphenation at a line end and typographic quotes/dashes do not count
export function norm(s) {
  return String(s || '')
    .replace(/-\s*\n\s*/g, '')
    .replace(/[\u2010-\u2015\u2212]/g, '-')
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201c\u201d]/g, '"')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();
}

// the quote must be words the server itself read from a page in this run (a citation's cited_text or a fetched text page).
// "petioles … terete" (12-23): one "…" may stand for a short part left out (the sizes). Both parts must then be in the
// same text, in this order, close together, with no other organ named between them ("petioles green; peduncle terete").
const GAP_MAX = 200;
const OTHER_ORGAN = /pedunc|spath|spadi|blade|lamina|limb|genicul|cataphyll|midrib|stem|caud|internod/;
export function quoteFound(quote, texts) {
  const parts = norm(quote).split(/\s*(?:…|\.\.\.)\s*/);
  if (parts.length > 2 || parts.some((p) => p.length < 4)) return false;
  return (texts || []).some((text) => {
    const t = norm(text);
    if (parts.length === 1) return t.includes(parts[0]);
    for (let i = t.indexOf(parts[0]); i >= 0; i = t.indexOf(parts[0], i + 1)) {
      const from = i + parts[0].length;
      const j = t.indexOf(parts[1], from);
      if (j < 0) return false;
      const gap = t.slice(from, j);
      if (gap.length <= GAP_MAX && !OTHER_ORGAN.test(gap)) return true;
    }
    return false;
  });
}

// the words about the petiole must say it is the petiole (12-23, yetlense: the quote was only "terete", which
// descriptions also say of the peduncle)
export function namesOrgan(field, quote) {
  return field !== 'petiole' || /petiol/i.test(String(quote || ''));
}

// one field of the model's answer, checked; null when anything is missing or not shown by the page text
export function checkAnswer(field, a, texts, fetchedUrls) {
  if (!a || typeof a !== 'object') return null;
  const vals = Array.isArray(a.vals) ? a.vals.map((v) => String(v)) : [];
  const quote = String(a.quote || '').replace(/\s+/g, ' ').trim();
  const source = String(a.source || '').trim();
  const url = String(a.url || '').trim();
  const kind = a.source_kind === 'protologue' || a.source_kind === 'redescription' ? a.source_kind : null;
  if (quote.length > 600 || source.length < 3 || source.length > 300) return null;
  if (!/^https?:\/\//i.test(url) || !(fetchedUrls || []).includes(url)) return null;
  if (!supported(field, vals, quote)) return null;
  if (!namesOrgan(field, quote)) return null;
  if (!quoteFound(quote, texts)) return null;
  return { vals, quote, source, url, source_kind: kind };
}
