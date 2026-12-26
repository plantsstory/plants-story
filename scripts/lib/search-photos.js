// Photos for search engines (owner 12-25: 「Anthurium 〇〇 と種の検索のときに上位に」「画像検索も一緒」).
// Google's image guide: the picture that stands for a page should be the photo itself, not a card with words on it
// (developers.google.com/search/docs/appearance/google-images). So every entry's page names its photos in three places,
// made at each deploy from the photos that are on the page — a new name gets all of it without anyone doing anything:
//   JSON-LD   ItemPage.primaryImageOfPage + image (ImageObject), and the plant's own image
//   HTML      the photos after the first, small and lazy, with the photographer's words (the app draws its own gallery)
//   sitemap   <image:image> for each photo, on the Japanese and the English address
// The share card (images/og/…) stays the picture for Instagram, X and LINE only (og:image, twitter:image).
// The alt text is EntryMeta.photoAlt, the same words in the app's gallery.
'use strict';
const EntryMeta = require('../../wireframe/js/entry-meta');
const MAX = 12;
// 12-26 (Search Console: copyrightNotice, license, acquireLicensePage missing): the words of 利用規約 第5条 — the photographer
// keeps the copyright, and the page that says how a photo may be used is the terms. acquireLicensePage is left out on
// purpose: it offers a way to obtain the photo, and nobody here can grant that for the people who took them.
const TERMS = 'https://aroidorigins.com/terms/', TERMS_EN = 'https://aroidorigins.com/en/terms/';

// { name: [photo rows, the page's order, private ones left out] }
function byName(images) {
  const out = Object.create(null);
  for (const im of images || []) {
    if (!im || !im.storage_path || /^pv:/.test(im.storage_path)) continue;
    const a = out[im.cultivar_name] = out[im.cultivar_name] || [];
    if (a.length < MAX && !a.some(x => x.storage_path === im.storage_path)) a.push(im);
  }
  return out;
}

// urlOf(storage_path, width) → absolute address. The photographer is named only where the photo itself names one
// (credit); an uploader's profile name is not readable here and is never guessed.
function imageObjects(rec, photos, urlOf, en) {
  return (photos || []).map((p, i) => {
    const o = { '@type': 'ImageObject', contentUrl: urlOf(p.storage_path, 1200), thumbnailUrl: urlOf(p.storage_path, 480), name: EntryMeta.photoAlt(rec, i, p.caption, en) };
    if (i === 0) o.representativeOfPage = true;
    const who = String(p.credit || '').trim();
    o.copyrightNotice = who ? '© ' + who : en ? 'Copyright in this photo belongs to the person who took it' : '写真の著作権は撮影した人にあります';
    o.license = en ? TERMS_EN : TERMS;
    if (who) { o.creditText = who; o.creator = { '@type': 'Person', name: who }; }
    return o;
  });
}

const esc = s => String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

// the photos after the first one (the first is the plate under the name)
function moreHtml(rec, photos, urlOf, en) {
  const rest = (photos || []).slice(1);
  if (!rest.length) return '';
  return '<div class="static-entry__photos">' + rest.map((p, i) => {
    const who = String(p.credit || '').trim();
    return '<figure><img src="' + esc(urlOf(p.storage_path, 480)) + '" alt="' + esc(EntryMeta.photoAlt(rec, i + 1, p.caption, en)) + '" width="240" loading="lazy" decoding="async">'
      + (who ? '<figcaption>' + (en ? 'Photo: ' : '写真: ') + esc(who) + '</figcaption>' : '') + '</figure>';
  }).join('') + '</div>';
}

// xml with <image:image> added under each address in map { address: { images: [addresses], day } }; day is the page's
// newest change (entry-dates.js), which moves the <lastmod> forward, never back
function addToSitemap(xml, map) {
  let n = 0;
  xml = xml.replace(/\s*<image:image>[\s\S]*?<\/image:image>/g, '');
  xml = xml.replace(/<url>\s*<loc>([^<]+)<\/loc>[\s\S]*?<\/url>/g, (block, loc) => {
    const e = map[loc.replace(/&amp;/g, '&')];
    if (!e) return block;
    if (e.day) block = block.replace(/<lastmod>([^<]+)<\/lastmod>/, (m, d) => e.day > d ? '<lastmod>' + e.day + '</lastmod>' : m);
    const list = e.images || [];
    if (!list.length) return block;
    n += list.length;
    return block.replace(/\s*<\/url>$/, '\n' + list.map(u => '    <image:image><image:loc>' + esc(u) + '</image:loc></image:image>').join('\n') + '\n  </url>');
  });
  if (n && !/xmlns:image=/.test(xml)) xml = xml.replace('<urlset ', '<urlset xmlns:image="http://www.google.com/schemas/sitemap-image/1.1" ');
  return { xml, n };
}

module.exports = { MAX, byName, imageObjects, moreHtml, addToSitemap };
