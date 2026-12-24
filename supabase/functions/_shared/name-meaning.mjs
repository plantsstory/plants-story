// 名前の意味 (owner 12-24): what the AI may write about a species' name, checked by the server before it is kept as a
// draft. Used by supabase/functions/name-meaning; tests/name-meanings.test.js runs these.
// The mistake to prevent is a reason written as if it were known: 3 of the first 29 species had one (12-24).
import { norm } from './species-traits.mjs';

// sites that refuse automated reading (docs/handoff/README.md 12-24), and the copies of them
export const BLOCKED = ['aroid.org', 'aroidsociety.org', 'powo.science.kew.org', 'biodiversitylibrary.org', 'cate-araceae.org',
  'aroidpedia.com', 'exoticaesoterica.com', 'forums.botanicalgarden.ubc.ca', 'mobot.org', 'logeion.uchicago.edu', 'web.archive.org'];

// words a sentence uses when it says why, or for whom, a name was chosen (English, Spanish, French, German, Latin)
const REASON = /(^|[^a-zà-ÿ])(named|name (was|is)|honou?r|epithet|etymolog|eponym|dedicat|refer(s|ring)|allud|allusion|hence the name|commemorat|nombre|nombrad|epíteto|dedicad|en honor|nomm[ée]|dédi[ée]|benannt|zu ehren|in honorem|nominat)/i;
const HEDGE = /おそらく|たぶん|と思われ|かもしれ|推測|と考えられ|ようです|(?<!ば)らしい|probably|perhaps|presumably|likely|might|may (?:be|refer|have)/i;
const SIZE = /\d\s*(?:mm|cm|m)\b/i;
const JA = /[ぁ-んァ-ヶ一-龠]/;
export const NO_REASON = { ja: '名付けた理由は確かめられていません。', en: 'The reason for the name has not been confirmed.' };

const hostOf = (u) => { try { return new URL(u).hostname.toLowerCase(); } catch (_e) { return ''; } };
export const isBlocked = (u) => { const h = hostOf(u); return !h || BLOCKED.some((b) => h === b || h.endsWith('.' + b)); };
export const saysReason = (q) => REASON.test(String(q || ''));

// reads: [{ url, text }], the words the server got in this run; url '' is a citation (its page is not named)
export function checkSource(s, reads, fetched) {
  if (!s || typeof s !== 'object') return null;
  const q = String(s.quote || '').replace(/\s+/g, ' ').trim();
  const t = String(s.source || '').trim();
  const u = String(s.url || '').trim();
  const use = ['word', 'reason', 'fact'].includes(s.for) ? s.for : null;
  if (!use || q.length < 4 || q.split(' ').length > 25 || q.length > 300 || t.length < 3 || t.length > 300) return null;
  if (!/^https?:\/\/\S+$/i.test(u) || isBlocked(u) || !(fetched || []).includes(u)) return null;
  const n = norm(q);
  if (!(reads || []).some((r) => (r.url === u || !r.url) && norm(r.text).includes(n))) return null;
  if (use === 'reason' && !saysReason(q)) return null;
  return { q, t, u, use };
}

function part(p) {
  const ja = String((p && p.ja) || '').replace(/\s+/g, ' ').trim(), en = String((p && p.en) || '').replace(/\s+/g, ' ').trim();
  if (ja.length < 5 || ja.length > 220 || en.length < 5 || en.length > 400) return null;
  if (!/。$/.test(ja) || !JA.test(ja) || !/[.]$/.test(en) || JA.test(en)) return null;
  if (HEDGE.test(ja) || HEDGE.test(en) || SIZE.test(ja) || SIZE.test(en)) return null;
  return { ja, en };
}

// the model's answer → the draft, or null. A part stands only with a source of its own that was really read; without a
// reason that a source states, the sentence that says so is added here, not left to the model.
export function checkMeaning(a, reads, fetched) {
  if (!a || typeof a !== 'object') return null;
  const src = (Array.isArray(a.sources) ? a.sources : []).slice(0, 6).map((s) => checkSource(s, reads, fetched)).filter(Boolean);
  const got = (use) => (src.some((s) => s.use === use) ? part(a[use]) : null);
  const word = got('word'), reason = got('reason'), fact = reason ? null : got('fact');
  if (!word && !reason && !fact) return null;
  const parts = [word, reason || fact, reason ? null : NO_REASON].filter(Boolean);
  const kept = { word, reason, fact };
  return {
    ja: parts.map((p) => p.ja).join(''),
    en: parts.map((p) => p.en).join(' '),
    level: reason ? (a.reason_by === 'author' ? 'author' : 'literature') : 'word',
    src: src.filter((s) => kept[s.use]).slice(0, 4).map(({ q, t, u }) => ({ q, t, u })),
  };
}
