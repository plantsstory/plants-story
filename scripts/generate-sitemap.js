// Generate sitemap.xml from Supabase cultivars data
// Usage: node scripts/generate-sitemap.js
const https = require('https');
const fs = require('fs');
const path = require('path');
const people = require('./lib/people');
// lastmod: the newer of updated_at and the day the newest origin was added (scripts/lib/entry-dates.js, 12-06)
const EntryDates = require('./lib/entry-dates');
const newest = (rows, today) => EntryDates.newestDay(rows, today);
const geo = require('./lib/geo');
const RecordGate = require('../wireframe/js/record-gate');
const EntryMeta = require('../wireframe/js/entry-meta');
const Addresses = require('./lib/entry-addresses');
const { getAll } = require('./lib/rest');

const SUPABASE_URL = 'https://jpgbehsrglsiwijglhjo.supabase.co';
const SUPABASE_ANON_KEY = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImpwZ2JlaHNyZ2xzaXdpamdsaGpvIiwicm9sZSI6ImFub24iLCJpYXQiOjE3NzMzMzQwNzAsImV4cCI6MjA4ODkxMDA3MH0.Up-z0b60_81GoLBpzoXZI01mPBSbvUS7t5MbrEWXkXA';

function fetchJSON(urlPath) {
  return new Promise((resolve, reject) => {
    const url = new URL(urlPath, SUPABASE_URL);
    const options = {
      headers: {
        'apikey': SUPABASE_ANON_KEY,
        'Authorization': 'Bearer ' + SUPABASE_ANON_KEY,
      }
    };
    https.get(url.toString(), options, (res) => {
      let data = '';
      res.on('data', chunk => data += chunk);
      res.on('end', () => resolve(JSON.parse(data)));
    }).on('error', reject);
  });
}

async function main() {
  // Fetch genera (public site shows visible genera only)
  let genera = await fetchJSON('/rest/v1/genera?select=slug,name&is_visible=eq.true&order=display_order');
  if (!Array.isArray(genera)) {
    // is_visible column may not exist yet — retry unfiltered
    genera = await fetchJSON('/rest/v1/genera?select=slug,name&order=display_order');
  }
  const visibleGenusNames = new Set(genera.map(g => g.name));
  // Fetch cultivars (non-seedling only for public sitemap)
  const allCultivars = await getAll('/rest/v1/cultivars?select=cultivar_name,genus,type,origins,updated_at,parent_a_text,parent_b_text,formula_status,species_qualifier,selected_from_id,tags,locality,ai_status&is_private=eq.false&order=genus,cultivar_name,id');
  const cultivars = allCultivars.filter(c => visibleGenusNames.has(c.genus || 'Anthurium'));

  const SITE = 'https://aroidorigins.com';
  const today = new Date().toISOString().split('T')[0];

  let xml = '<?xml version="1.0" encoding="UTF-8"?>\n';
  xml += '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n';

  // Static pages (trailing slash = the URL GitHub Pages actually serves after 301)
  const staticPages = [
    { loc: '/', changefreq: 'daily', priority: '1.0' },
    { loc: '/about/', changefreq: 'monthly', priority: '0.5' },
    { loc: '/guide/', changefreq: 'monthly', priority: '0.5' },
    { loc: '/terms/', changefreq: 'monthly', priority: '0.3' },
    { loc: '/privacy/', changefreq: 'monthly', priority: '0.3' },
    { loc: '/tokushoho/', changefreq: 'monthly', priority: '0.3' },
    { loc: '/contact/', changefreq: 'monthly', priority: '0.3' },
    { loc: '/glossary/', changefreq: 'monthly', priority: '0.5' },
    { loc: '/explore/', changefreq: 'weekly', priority: '0.6' },
    { loc: '/species-names/', changefreq: 'monthly', priority: '0.6' },
    { loc: '/pricing/', changefreq: 'monthly', priority: '0.6' },
  ];
  for (const p of staticPages) {
    xml += `  <url>\n    <loc>${SITE}${p.loc}</loc>\n    <changefreq>${p.changefreq}</changefreq>\n    <priority>${p.priority}</priority>\n  </url>\n`;
  }

  // Genus pages
  for (const g of genera) {
    xml += `  <url>\n    <loc>${SITE}/${g.slug}/</loc>\n    <changefreq>daily</changefreq>\n    <priority>0.9</priority>\n  </url>\n`;
  }

  // Cultivar pages
  const ADDR = Addresses.assign(cultivars);
  for (const c of cultivars) {
    // Individuals are listed on their species page; unrecorded entries (seedlings included) are noindex.
    // Public seedlings are free to read and get their own page (BOARD 10-07b T85).
    if ((c.tags || []).includes('individual')) continue;
    if (RecordGate.state(c) !== 'ok') continue;
    // a new name waiting for its kind stays out once the opening-day switch is on (RecordGate.listed, record-gate.js)
    if (!RecordGate.listed(c)) continue;

    const genus = c.genus || 'Anthurium';
    const genusSlug = genus.toLowerCase();
    const rest = c.cultivar_name.replace(' [Seedling]', '').replace(genus + ' ', '');
    // the entry's address (item 8, 11-26): ace-of-spades, not 'Ace%20of%20Spades' (the same as its static page)
    const encodedRest = ADDR.get(Addresses.fullNameOf(c.cultivar_name, genus)) || EntryMeta.segment(rest);
    const lastmod = EntryDates.modified(c).day || today;

    xml += `  <url>\n    <loc>${SITE}/${genusSlug}/${encodedRest}/</loc>\n    <lastmod>${lastmod}</lastmod>\n    <changefreq>weekly</changefreq>\n    <priority>0.7</priority>\n  </url>\n`;
  }

  // People pages
  xml += `  <url>\n    <loc>${SITE}/people/</loc>\n    <changefreq>weekly</changefreq>\n    <priority>0.6</priority>\n  </url>\n`;
  for (const p of people.peopleIndex(cultivars.filter(c => !c.cultivar_name.includes('[Seedling]') && RecordGate.listed(c)))) {
    xml += `  <url>\n    <loc>${SITE}/people/${encodeURIComponent(p.slug)}/</loc>\n    <lastmod>${newest(p.rows || [], today)}</lastmod>\n    <changefreq>weekly</changefreq>\n    <priority>0.5</priority>\n  </url>\n`;
  }

  // Locality pages
  // name-confusion pages (T99)
  {
    const NAMES = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'wireframe', 'data', 'names.json'), 'utf8')).pages || [];
    xml += `  <url>\n    <loc>${SITE}/names/</loc>\n    <changefreq>monthly</changefreq>\n    <priority>0.5</priority>\n  </url>\n`;
    for (const pg of NAMES) xml += `  <url>\n    <loc>${SITE}/names/${pg.slug}/</loc>\n    <changefreq>monthly</changefreq>\n    <priority>0.6</priority>\n  </url>\n`;
  }
  // 現地の気候 (12-23)
  {
    const all = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'wireframe', 'data', 'climate', 'all.json'), 'utf8'));
    for (const s of [''].concat(all.c.map(c => c.slug + '/'))) xml += `  <url>\n    <loc>${SITE}/climate/${s}</loc>\n    <changefreq>monthly</changefreq>\n    <priority>0.5</priority>\n  </url>\n`;
  }
  // glossary terms (T100), read from the page itself
  {
    const html = fs.readFileSync(path.join(__dirname, '..', 'wireframe', 'index.html'), 'utf8');
    const gStart = html.indexOf('<dl class="glossary">', html.indexOf('id="page-glossary"'));
    const part = gStart >= 0 ? html.slice(gStart, html.indexOf('</section>', gStart)) : '';
    for (const m of part.matchAll(/<dt id="(g-[a-z0-9-]+)">/g)) xml += `  <url>\n    <loc>${SITE}/glossary/${m[1]}/</loc>\n    <changefreq>monthly</changefreq>\n    <priority>0.4</priority>\n  </url>\n`;
  }
  xml += `  <url>\n    <loc>${SITE}/locality/</loc>\n    <changefreq>weekly</changefreq>\n    <priority>0.6</priority>\n  </url>\n`;
  for (const l of geo.localityIndex(cultivars.filter(c => !c.cultivar_name.includes('[Seedling]') && RecordGate.listed(c)), c => RecordGate.state(c) === 'ok')) {
    xml += `  <url>\n    <loc>${SITE}/locality/${encodeURIComponent(l.slug)}/</loc>\n    <lastmod>${newest(l.rows, today)}</lastmod>\n    <changefreq>weekly</changefreq>\n    <priority>0.5</priority>\n  </url>\n`;
  }

  // Tools catalogue: only once it is open, and only the pages that pass the tool gate
  const ToolGate = require('../wireframe/js/tool-gate');
  const toolRows = await fetchJSON('/rest/v1/affiliates?select=slug,genre,product_name,maker,model,summary,body,rakuten,yahoo,amazon,is_published,updated_at&is_published=eq.true');
  const tools = (Array.isArray(toolRows) ? toolRows : []).filter(t => t.slug && t.genre);
  if (ToolGate.catalogueOpen(tools)) {
    xml += `  <url>\n    <loc>${SITE}/tools/</loc>\n    <changefreq>weekly</changefreq>\n    <priority>0.5</priority>\n  </url>\n`;
    for (const t of tools.filter(t => ToolGate.gate(t).pass)) {
      xml += `  <url>\n    <loc>${SITE}/tools/${encodeURIComponent(t.slug)}/</loc>\n    <lastmod>${String(t.updated_at || today).slice(0, 10)}</lastmod>\n    <changefreq>monthly</changefreq>\n    <priority>0.4</priority>\n  </url>\n`;
    }
  }

  xml += '</urlset>\n';

  const outPath = path.join(__dirname, '..', 'wireframe', 'sitemap.xml');
  fs.writeFileSync(outPath, xml, 'utf8');
  const urlCount = (xml.match(/<url>/g) || []).length;
  console.log(`Generated sitemap.xml with ${urlCount} URLs`);
}

main().catch(err => { console.error(err); process.exit(1); });
