// 原種の「生え方」と「葉柄の断面」(12-22): the words a description must contain for each value.
// Same patterns as wireframe/js/traits.js and the database check species_trait_ok
// (supabase/migrations/20261222200000_species_traits.sql); tests/species-traits.test.js keeps them alike.
export const PATTERNS = {
  habit: {
    epiphytic: '(^|[^a-z-])epiphyt',
    terrestrial: 'terrestr',
    hemiepiphytic: 'hemi-?epiphyt',
    lithophytic: 'lithophyt|epilith|epipetr|rupicol|saxicol',
  },
  petiole: {
    terete: '(^|[^a-z])tere(te|s)([^a-z]|$)',
    subterete: 'subtere(te|s)',
    d_shaped: 'd-shaped',
    sulcate: 'sulcat|canalicul|canicul|grooved',
    flattened: 'flattened|complanat',
    angular: 'angul|angled|tetragon',
    ribbed: 'ribbed|costat|costa([^a-z]|$)|(^|[^a-z])ribs?([^a-z]|$)',
    winged: 'winged|(^|[^a-z])alat',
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

// the quote must be words the server itself read from a page in this run (a citation's cited_text or a fetched text page)
export function quoteFound(quote, texts) {
  const q = norm(quote);
  if (q.length < 4) return false;
  return (texts || []).some((t) => norm(t).includes(q));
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
  if (!quoteFound(quote, texts)) return null;
  return { vals, quote, source, url, source_kind: kind };
}
