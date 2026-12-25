// When an entry's page last changed, for the sitemap's <lastmod> and the page's dateModified (12-06).
// updated_at alone is not enough: adding an origin (append_origin, the AI's and 運営's records) leaves it as it is,
// so a page that got a new origin kept its old date. Each origin carries the day it was added (author.date, Japan
// time, YYYY-MM-DD), so the newest of those days counts too. changed_at is not used: votes and other small edits move
// it, and the date search engines see should move only when what the page says has changed.
const DAY = /^\d{4}-\d{2}-\d{2}$/;

function newestOriginDay(c) {
  let best = '';
  for (const o of Array.isArray(c && c.origins) ? c.origins : []) {
    const d = o && o.author && typeof o.author.date === 'string' ? o.author.date.slice(0, 10) : '';
    if (DAY.test(d) && d > best) best = d;
  }
  return best;
}

// -> { day: 'YYYY-MM-DD' or '', iso: a value for schema.org dateModified or '' }
// also: other days the page changed on (12-25: a photo added, the type specimen / the meaning of the name / 生え方 put
// on the page), which the row itself does not carry
function modified(c, also) {
  const upd = c && c.updated_at ? new Date(c.updated_at) : null;
  const updDay = upd && !isNaN(upd) ? upd.toISOString().slice(0, 10) : '';
  let originDay = newestOriginDay(c);
  for (const d of also || []) { const x = String(d || '').slice(0, 10); if (DAY.test(x) && x > originDay) originDay = x; }
  if (originDay && originDay > updDay) return { day: originDay, iso: originDay };
  return { day: updDay, iso: updDay ? c.updated_at : '' };
}

// the newest day among a set of entries (people and locality pages), or the fallback
function newestDay(rows, fallback) {
  let best = '';
  for (const r of rows || []) { const d = modified(r).day; if (d > best) best = d; }
  return best || fallback;
}

module.exports = { modified, newestDay, newestOriginDay };
