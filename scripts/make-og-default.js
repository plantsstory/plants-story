// The site-wide share card (top page and any page without its own card): the same paper mat as the
// per-entry cards (make-og-cards.js), with the site's address. Rendered once and committed; a new file
// name each time it changes, because X and LINE keep an old image for the same address.
// Usage: node scripts/make-og-default.js  →  wireframe/images/og-default-2026-12.png
'use strict';
const fs = require('fs');
const path = require('path');
const { Resvg } = require('@resvg/resvg-js');

const OUT = path.join(__dirname, '..', 'wireframe', 'images', 'og-default-2026-12.png');
const FONTS = ['CormorantGaramond-Bold.ttf', 'BIZUDMincho-Regular.ttf', 'IBMPlexMono-Regular.ttf']
  .map(f => path.join(__dirname, 'fonts', f));
const PAPER = '#F4F1EA', INK = '#1E2622', MID = '#5B625E', GREEN = '#2F5D4A', OCHRE = '#A8712E';

const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="630" viewBox="0 0 1200 630">
  <rect width="1200" height="630" fill="${PAPER}"/>
  <rect x="28.5" y="28.5" width="1143" height="573" fill="none" stroke="${INK}" stroke-width="1"/>
  <rect x="36.5" y="36.5" width="1127" height="557" fill="none" stroke="${INK}" stroke-width="1"/>
  <text x="72" y="96" font-family="IBM Plex Mono" font-size="19" letter-spacing="3" fill="${MID}">ANTHURIUM — FIELD ARCHIVE</text>
  <text x="1128" y="96" text-anchor="end" font-family="IBM Plex Mono" font-size="19" letter-spacing="3" fill="${MID}">EST. 2026</text>
  <line x1="72" y1="118" x2="1128" y2="118" stroke="${INK}" stroke-width="1"/>
  <text x="66" y="252" font-family="Cormorant Garamond" font-weight="bold" font-size="150" fill="${INK}">Aroid Origins</text>
  <text x="72" y="338" font-family="BIZ UDMincho" font-size="34" fill="${INK}">一葉に、千の物語。</text>
  <text x="72" y="418" font-family="BIZ UDMincho" font-size="30" fill="${INK}">誰が、いつ、どこで名付けたか</text>
  <text x="72" y="466" font-family="BIZ UDMincho" font-size="30" fill="${INK}">アロイドの由来を出典つきで記録する図鑑。</text>
  <line x1="72" y1="522" x2="1128" y2="522" stroke="${INK}" stroke-width="1"/>
  <text x="72" y="558" font-family="IBM Plex Mono" font-size="22" letter-spacing="2" fill="${GREEN}">aroidorigins.com</text>
  <text x="1128" y="558" text-anchor="end" font-family="BIZ UDMincho" font-size="19" letter-spacing="3" fill="${OCHRE}">記載者 ・ 年 ・ 産地 ・ 交配式 ・ 出典</text>
</svg>`;

const png = new Resvg(svg, { fitTo: { mode: 'width', value: 1200 }, font: { fontFiles: FONTS, loadSystemFonts: false, defaultFontFamily: 'BIZ UDMincho' } }).render().asPng();
fs.writeFileSync(OUT, png);
console.log('wrote ' + path.relative(process.cwd(), OUT) + ' (' + png.length + ' bytes)');
