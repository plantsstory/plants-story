// Species look-up in the botanical databases (moved here from research-origin on 12-20, unchanged): GBIF's accepted
// backbone name, then IPNI (protologue citation, type specimen) and WCVP (native distribution) through GBIF.
// No AI and no web search: every call is a free public API. Used by research-origin (route A) and by post-check
// (the check when a new species name is made, owner 12-20: 原種で作られた名前はすぐ原種として調べる).

// ============================================================
// POWO + IPNI: Search and get botanical data
// ============================================================
export interface BotanicalResult {
  name: string;
  authors: string;
  fqId: string;
  nativeDistribution: string[];
  publicationYear: string;
  publication: string;
  referenceCollation: string;
  // Type data from IPNI HTML scraping
  collectorTeam: string;
  collectionDate: string;
  typeLocality: string;
  typeRemarks: string;
  typeDistribution: string;
}

// Step 1: Search POWO for accepted species
async function searchPOWO(genus: string, species: string): Promise<{ name: string; fqId: string; accepted: boolean } | null> {
  const query = encodeURIComponent(`${genus} ${species}`);
  const url = `https://powo.science.kew.org/api/1/search?q=${query}&perPage=10&cursor=*`;

  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      const res = await fetch(url);
      if (res.status === 249 || res.status === 429) {
        console.log(`POWO search rate limited, waiting 5s`);
        await new Promise(r => setTimeout(r, 5000));
        continue;
      }
      if (!res.ok) return null;
      const data = await res.json();
      const results = data?.results || [];

      // Find accepted species matching our query
      const match = results.find((r: any) =>
        r.accepted === true &&
        r.rank === "Species" &&
        r.name?.toLowerCase() === `${genus} ${species}`.toLowerCase()
      );

      if (match) {
        return { name: match.name, fqId: match.fqId, accepted: true };
      }
      // (12-22) no "any species" fallback: another species' result would put that species' author, year and range
      // under this name (the same rule as GBIF: only the accepted name asked for).
      return null;
    } catch (e) {
      console.error(`POWO search error:`, e);
      if (attempt < 2) await new Promise(r => setTimeout(r, 2000));
    }
  }
  return null;
}

// Step 2: Get POWO taxon record (author + distribution)
async function lookupPOWO(fqId: string): Promise<{ author: string; distributions: string[] } | null> {
  const url = `https://powo.science.kew.org/api/1/taxon/${fqId}?fields=distribution`;

  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      const res = await fetch(url);
      if (res.status === 249 || res.status === 429) {
        await new Promise(r => setTimeout(r, 5000));
        continue;
      }
      if (!res.ok) return null;
      const data = await res.json();

      // POWO taxon returns: { author, scientificName, distributions: [{name, establishment, ...}] }
      const distributions = (data?.distributions || [])
        .filter((d: any) => d.establishment === "Native")
        .map((d: any) => d.name)
        .filter(Boolean);

      return {
        author: data?.author || "",
        distributions,
      };
    } catch (e) {
      console.error(`POWO lookup error:`, e);
      if (attempt < 2) await new Promise(r => setTimeout(r, 2000));
    }
  }
  return null;
}

// TDWG level-3 region names → plain country names ("Mexico Southeast" → "Mexico", "Panamá" → "Panama")
function normalizeTdwg(names: string[]): string[] {
  const out: string[] = [];
  for (const n of names) {
    const c = String(n || "").replace(/\s*\([^)]*\)/g, "").replace(/Panamá/g, "Panama")
      .replace(/\b(Mexico|Brazil|Argentina|Colombia|Venezuela|Peru|Ecuador|Bolivia|Chile) (Southeast|Southwest|Northeast|Northwest|North|South|East|West|Central|Gulf|Distrito Federal)\b/g, "$1")
      .trim();
    if (c && !out.includes(c)) out.push(c);
  }
  return out;
}

// An infraspecific name (subsp. / var. / f.) is looked up as itself, never as its species (11-30)
export type Infra = { rank: "subsp." | "var." | "f."; epithet: string };
const GBIF_RANK: Record<string, string> = { "subsp.": "SUBSPECIES", "var.": "VARIETY", "f.": "FORM" };
function ipniRankOf(r: any): string {
  const v = String(r?.rank || "").toLowerCase().replace(/\.$/, "");
  return v === "ssp" || v === "subsp" ? "subsp." : v === "var" ? "var." : v === "f" || v === "forma" ? "f." : v;
}

// Step 3: Try IPNI for publication year/name (supplemental)
async function searchIPNI(genus: string, species: string, infra?: Infra | null): Promise<{ year: string; publication: string; collation: string; ipniId: string; hasTypeData: boolean } | null> {
  const query = encodeURIComponent(infra ? `${genus} ${species} ${infra.rank} ${infra.epithet}` : `${genus} ${species}`);
  const url = `https://www.ipni.org/api/1/search?q=${query}&perPage=20&cursor=*`;

  try {
    const res = await fetch(url);
    if (!res.ok) return null;
    const data = await res.json();
    const results = data?.results || [];

    // Find species-rank match. A name can have two records: an invalid first publication
    // (nom. inval., e.g. A. nutibarense, Aroideana 2005: holotype herbarium not given) and the one that
    // validated it (Novon 2008). Take the valid one: accepted in POWO, not nom. inval./illeg.
    const candidates = results.filter((r: any) =>
      (infra
        ? ipniRankOf(r) === infra.rank && String(r.infraspecies || "").toLowerCase() === infra.epithet.toLowerCase()
        : (r.rank === "SPECIES" || r.rank === "spec.") && !r.infraspecies) &&
      !r.suppressed &&
      r.genus?.toLowerCase() === genus.toLowerCase() &&
      r.species?.toLowerCase() === species.toLowerCase()
    );
    const invalid = (r: any) => /nom\. (inval|illeg)/i.test(String(r.nameStatusType || r.nameStatus || ""));
    const score = (r: any) => (r.inPowo ? 2 : 0) + (invalid(r) ? 0 : 1) + (r.validationOf ? 1 : 0);
    const match = candidates.sort((x: any, y: any) => score(y) - score(x))[0];

    if (match?.publicationYear) {
      return {
        year: match.publicationYear || "",
        publication: match.publication || "",
        collation: match.referenceCollation || "",
        ipniId: match.id || "",
        hasTypeData: !!match.hasTypeData,
      };
    }
    return null;
  } catch {
    return null;
  }
}

// Step 4: Scrape IPNI HTML for type specimen data (Collector, Locality, Type Remarks)
interface IpniTypeData {
  collectorTeam: string;
  collectionDate: string;
  locality: string;
  typeRemarks: string;
  typeDistribution: string;
}

async function scrapeIpniTypeData(ipniId: string): Promise<IpniTypeData | null> {
  if (!ipniId) return null;
  const url = `https://www.ipni.org/n/${ipniId}`;
  try {
    const res = await fetch(url, { headers: { "User-Agent": "Mozilla/5.0 (compatible; AroidOrigins/1.0; +https://aroidorigins.com)" } });
    if (!res.ok) return null;
    const html = await res.text();

    // Extract <dt>...</dt><dd>...</dd> pairs
    const extractField = (fieldName: string): string => {
      // Match <dt>fieldName</dt><dd>value</dd> (possibly with whitespace/newlines)
      const re = new RegExp(`<dt>${fieldName}</dt>\\s*<dd>([^<]*(?:<[^/][^>]*>[^<]*)*)</dd>`, "i");
      const m = html.match(re);
      if (!m) return "";
      // Strip HTML tags and decode entities
      return m[1]
        .replace(/<br\s*\/?>/gi, ", ")
        .replace(/<[^>]+>/g, "")
        .replace(/&amp;/g, "&")
        .replace(/&lt;/g, "<")
        .replace(/&gt;/g, ">")
        .replace(/&#x27;/g, "'")
        .replace(/&quot;/g, '"')
        .trim();
    };

    const result: IpniTypeData = {
      collectorTeam: extractField("Collector Team"),
      collectionDate: extractField("Collection Date"),
      locality: extractField("Locality"),
      typeRemarks: extractField("Type Remarks"),
      typeDistribution: extractField("Distribution Of Types"),
    };

    const hasData = result.collectorTeam || result.locality || result.typeRemarks;
    if (!hasData) return null;

    console.log(`[IPNI HTML] Type data scraped: collector="${result.collectorTeam}", date="${result.collectionDate}", locality="${result.locality}", remarks="${result.typeRemarks.substring(0, 80)}..."`);
    return result;
  } catch (e) {
    console.log(`[IPNI HTML] Scrape failed:`, String(e));
    return null;
  }
}

// ============================================================
// GBIF: bot-friendly replacement for POWO/IPNI (both are now behind
// Cloudflare bot protection and unreachable from server-side fetch).
// GBIF's backbone taxonomy mirrors Kew data and its API stays open.
// ============================================================
async function queryGBIF(genus: string, species: string, infra?: Infra | null): Promise<(BotanicalResult & { gbifKey?: number }) | null> {
  try {
    const wantRank = infra ? GBIF_RANK[infra.rank] : "SPECIES";
    const q = encodeURIComponent(infra ? `${genus} ${species} ${infra.rank} ${infra.epithet}` : `${genus} ${species}`);
    const matchRes = await fetch(`https://api.gbif.org/v1/species/match?name=${q}`);
    if (!matchRes.ok) return null;
    let match = await matchRes.json();
    if (!match?.usageKey || match.matchType === "NONE" || match.rank !== wantRank) {
      // /match sometimes stops at the genus (HIGHERRANK) for recently published names
      // that the backbone search does know — look the exact canonical name up directly.
      // (GBIF's canonical name has no rank word: "Genus species epithet")
      const canonical = (infra ? `${genus} ${species} ${infra.epithet}` : `${genus} ${species}`).toLowerCase();
      const searchRes = await fetch(`https://api.gbif.org/v1/species/search?q=${q}&rank=${wantRank}&limit=10`);
      const found = searchRes.ok ? (await searchRes.json())?.results || [] : [];
      const hit = found.find((r: any) => String(r.canonicalName || "").toLowerCase() === canonical && r.nubKey)
        || found.find((r: any) => String(r.canonicalName || "").toLowerCase() === canonical);
      if (!hit) return null;
      match = { usageKey: hit.nubKey || hit.key, acceptedUsageKey: hit.acceptedKey, scientificName: hit.scientificName, canonicalName: hit.canonicalName, status: hit.taxonomicStatus, rank: wantRank };
      console.log(`[GBIF] /match missed; backbone search found ${hit.scientificName}`);
    }
    // Only an accepted name that is the name asked for takes the S route. A DOUBTFUL backbone name proves nothing,
    // and a synonym or a fuzzy match would write another species' facts under this name (10-03: queremalense,
    // portillae were DOUBTFUL; villenaorum matched vallense; angamarcanum resolved to dolichostachyum).
    const asked = (infra ? `${genus} ${species} ${infra.epithet}` : `${genus} ${species}`).toLowerCase();
    if (String(match.status || "").toUpperCase() !== "ACCEPTED" || String(match.canonicalName || "").toLowerCase() !== asked) {
      console.log(`[GBIF] ${match.scientificName} is ${match.status}${String(match.canonicalName || "").toLowerCase() !== asked ? " / not the name asked" : ""}: not used as an authority`);
      return null;
    }
    const key = match.usageKey;
    console.log(`[GBIF] Matched ${match.scientificName} (key: ${key}, ${match.status})`);

    const [detailRes, typeRes, facetRes] = await Promise.all([
      fetch(`https://api.gbif.org/v1/species/${key}`),
      fetch(`https://api.gbif.org/v1/occurrence/search?taxonKey=${key}&typeStatus=Holotype&typeStatus=Lectotype&typeStatus=Isotype&limit=1`),
      fetch(`https://api.gbif.org/v1/occurrence/search?taxonKey=${key}&limit=0&facet=country`),
    ]);

    const detail = detailRes.ok ? await detailRes.json() : {};
    const publishedIn: string = detail?.publishedIn || "";
    const yearMatch = publishedIn.match(/\((\d{4})\)/) || publishedIn.match(/\b(1[6-9]\d\d|20\d\d)\b/);

    // Collector / type locality are NOT taken from GBIF type occurrences: those include isotypes of synonyms and
    // mis-flagged specimens (e.g. an H.H. Smith 1898 "isotype" under A. hookeri Kunth 1841). Only the IPNI
    // protologue record (scraped in queryBotanicalDBs) may supply them.
    const collectorTeam = "", collectionDate = "", typeLocality = "", typeRemarks = "";

    let countries: string[] = [];
    if (facetRes.ok) {
      const facetData = await facetRes.json();
      const regionNames = new Intl.DisplayNames(["en"], { type: "region" });
      countries = (facetData?.facets?.[0]?.counts || [])
        .filter((c: any) => c.count >= 2 && c.name !== "ZZ")
        .slice(0, 6)
        .map((c: any) => { try { return regionNames.of(c.name) || c.name; } catch { return c.name; } });
    }

    return {
      name: infra ? `${genus} ${species} ${infra.rank} ${infra.epithet}` : (detail?.canonicalName || match.canonicalName || `${genus} ${species}`),
      authors: detail?.authorship || match.scientificName?.replace(match.canonicalName || "", "").trim() || "",
      fqId: "",
      gbifKey: key,
      nativeDistribution: [], // occurrence countries (incl. cultivation) are not a distribution; POWO native fills this in queryBotanicalDBs
      publicationYear: yearMatch ? yearMatch[1] : "",
      publication: publishedIn,
      referenceCollation: "",
      collectorTeam,
      collectionDate,
      typeLocality,
      typeRemarks,
      typeDistribution: "",
    };
  } catch (e) {
    console.log("[GBIF] Error:", String(e));
    return null;
  }
}

// Combined: get all botanical data for a species (GBIF first; POWO/IPNI legacy fallback)
// opts.noPowo (12-20, the check when a name is made): only an accepted GBIF name counts; the legacy POWO search is not
// tried, so a name GBIF does not accept is reported as not found.
export async function queryBotanicalDBs(genus: string, species: string, infra?: Infra | null, opts: { noPowo?: boolean } = {}): Promise<(BotanicalResult & { gbifKey?: number }) | null> {
  const gbif = await queryGBIF(genus, species, infra);
  if (gbif && gbif.authors) {
    console.log(`[DB] GBIF: ${gbif.name} by ${gbif.authors}, published: ${gbif.publication}`);
    // Protologue citation + IPNI id (for the IPNI/POWO links) and type-specimen data (the only allowed source of a collector)
    try {
      const ipni = await searchIPNI(genus, species, infra);
      if (ipni) {
        if (ipni.ipniId) gbif.fqId = `urn:lsid:ipni.org:names:${ipni.ipniId}`;
        if (ipni.year) gbif.publicationYear = ipni.year;
        if (ipni.publication) { gbif.publication = ipni.publication; gbif.referenceCollation = ipni.collation || ""; }
        if (ipni.ipniId && ipni.hasTypeData && !gbif.collectorTeam) {
          const t = await scrapeIpniTypeData(ipni.ipniId);
          if (t) {
            gbif.collectorTeam = t.collectorTeam || "";
            gbif.collectionDate = t.collectionDate || "";
            gbif.typeLocality = t.locality || "";
            gbif.typeRemarks = t.typeRemarks || "";
            gbif.typeDistribution = t.typeDistribution || "";
          }
        }
      }
    } catch (e) { console.log("[DB] IPNI enrichment failed:", String(e)); }
    // Native distribution: the World Checklist of Vascular Plants (the data behind POWO), read through GBIF because
    // powo.science.kew.org itself sits behind Cloudflare. Never GBIF occurrence countries.
    try {
      const key = (gbif as any).gbifKey;
      if (key) {
        const dres = await fetch(`https://api.gbif.org/v1/species/${key}/distributions?limit=200`);
        if (dres.ok) {
          const dj = await dres.json();
          const wcvp = (dj?.results || []).filter((x: any) => /WCVP/i.test(String(x.source || "")) && x.locality);
          if (wcvp.length) gbif.nativeDistribution = normalizeTdwg(wcvp.map((x: any) => String(x.locality)));
        }
      }
    } catch (e) { console.log("[DB] WCVP distribution failed:", String(e)); }
    console.log(`[DB] enriched: ipni=${gbif.fqId || "-"} dist=${gbif.nativeDistribution.join(", ") || "-"} collector=${gbif.collectorTeam || "-"}`);
    return gbif;
  }
  // the legacy POWO search knows species only: an infraspecific name it cannot tell apart is not looked up there
  if (infra) {
    console.log(`[DB] GBIF has no accepted ${genus} ${species} ${infra.rank} ${infra.epithet}: not looked up as its species`);
    return null;
  }
  if (opts.noPowo) {
    console.log(`[DB] GBIF has no accepted ${genus} ${species}: legacy POWO not tried`);
    return null;
  }
  console.log(`[DB] GBIF incomplete, trying legacy POWO for ${genus} ${species}...`);
  const powoSearch = await searchPOWO(genus, species);
  if (!powoSearch) {
    console.log(`[DB] POWO search: no results`);
    return null;
  }
  console.log(`[DB] POWO found: ${powoSearch.name} (fqId: ${powoSearch.fqId})`);

  const powoTaxon = await lookupPOWO(powoSearch.fqId);
  if (!powoTaxon) {
    console.log(`[DB] POWO taxon lookup failed`);
    return null;
  }
  console.log(`[DB] POWO author: ${powoTaxon.author}, distribution: ${powoTaxon.distributions.join(", ")}`);

  // Try IPNI for publication details
  const ipni = await searchIPNI(genus, species);
  if (ipni) {
    console.log(`[DB] IPNI found: ${ipni.year} ${ipni.publication} ${ipni.collation} (id: ${ipni.ipniId})`);
  }

  // Scrape IPNI HTML for type specimen data (Collector, Locality, Type Remarks)
  let typeData: IpniTypeData | null = null;
  if (ipni?.ipniId) {
    typeData = await scrapeIpniTypeData(ipni.ipniId);
  }

  return {
    name: powoSearch.name,
    authors: powoTaxon.author,
    fqId: powoSearch.fqId,
    nativeDistribution: powoTaxon.distributions,
    publicationYear: ipni?.year || "",
    publication: ipni?.publication || "",
    referenceCollation: ipni?.collation || "",
    collectorTeam: typeData?.collectorTeam || "",
    collectionDate: typeData?.collectionDate || "",
    typeLocality: typeData?.locality || "",
    typeRemarks: typeData?.typeRemarks || "",
    typeDistribution: typeData?.typeDistribution || "",
  };
}

// ============================================================
// Parse species name from cultivar_name
// e.g., "Monstera deliciosa 'Thai Constellation'" -> { genus: "Monstera", species: "deliciosa" }
// e.g., "Anthurium crystallinum" -> { genus: "Anthurium", species: "crystallinum" }
// ============================================================
export function parseSpeciesName(cultivarName: string): { genus: string; species: string | null; infra: Infra | null } {
  // Remove a cultivar epithet in quotes and the [Seedling] mark
  const cleaned = cultivarName.replace(/'[^']+'/g, "").replace(/\[[^\]]*\]/g, "").trim();
  const parts = cleaned.split(/\s+/).filter(Boolean);
  const genus = parts[0] || "";
  const sp = parts[1] || "";
  // sp. / aff. / cf. / nr. names are not in the databases: no lookup (the undescribed-species research takes them)
  if (!sp || /^(sp|spp|aff|cf|nr|x|×)\.?$/i.test(sp) || /^[×x]$/.test(sp)) return { genus, species: null, infra: null };
  let infra: Infra | null = null;
  if (parts.length >= 4) {
    const marker = parts[2].toLowerCase().replace(/\.$/, "");
    const rank = marker === "ssp" || marker === "subsp" ? "subsp." : marker === "var" ? "var." : marker === "f" || marker === "forma" ? "f." : null;
    if (rank && /^[a-z][a-z-]+$/.test(parts[3])) infra = { rank, epithet: parts[3] };
  }
  return { genus, species: sp, infra };
}

// the S-tier label of research-origin's TIER_CONFIG (the same text)
const TIER_S = { label_en: "IPNI / POWO (Kew)", label_jp: "IPNI / POWO（キュー王立植物園）" };

// the one database record for an accepted species name (research-origin route A, unchanged)
// deno-lint-ignore no-explicit-any
// 12-22 (owner: 「両方OK」): a database record that says nothing the archive's own database record does not already say is
// not added a second time. Compared with database records only (source_type ipni_powo); a person's record never counts.
// A different author, year, publication, type locality, collector or country is new, so it is added.
// deno-lint-ignore no-explicit-any
export function nothingNew(rec: any, origins: any[] | null | undefined): boolean {
  const flat = (v: unknown) => String(v ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase()
    .replace(/\b[ivxlc]+(?=\.?[\s:.])/g, (m) => {
      const V: Record<string, number> = { i: 1, v: 5, x: 10, l: 50, c: 100 };
      return String([...m].reduce((n, ch, i, a) => n + (V[ch] < (V[a[i + 1]] || 0) ? -V[ch] : V[ch]), 0));
    }).replace(/[^a-z0-9]+/g, "");
  const within = (a: unknown, b: unknown) => !flat(a) || flat(b).includes(flat(a));
  const places = (v: unknown) => String(v ?? "").split(",").map(flat).filter(Boolean);
  // "Matuda, Anales … 32: 151 (1962)" → the publication alone, without the year and the figure
  // deno-lint-ignore no-explicit-any
  const pub = (o: any) => String(o.first_description || "").replace(/\s*\(\d{4}\)\s*$/, "").replace(/,\s*(?:figs?|t|tab|pl)\b.*$/i, "");
  const n = rec?.structured || {};
  return (origins || []).some((o) => {
    if (!o || o._type || o.source_type !== "ipni_powo") return false;
    const s = o.structured || {};
    const has = places([o.native_region, s.known_habitats].filter(Boolean).join(","));
    return within(n.author_name, s.author_name) && (!n.publication_year || Number(n.publication_year) === Number(s.publication_year))
      && within(pub(rec), pub(o)) && within(n.type_locality, s.type_locality) && within(n.collector, s.collector)
      && places(rec.native_region).every((p) => has.includes(p));
  });
}

export function speciesDbRecord(botResult: BotanicalResult & { gbifKey?: number }): any {
  // Build body text from structured data for backward compatibility
  const dist = botResult.nativeDistribution.join(", ");
  // Japanese body: country names in Japanese, no source tag in the prose (the source line carries it)
  const COUNTRY_JP: Record<string, string> = { Colombia: "コロンビア", Panama: "パナマ", "Panamá": "パナマ", Mexico: "メキシコ", "México": "メキシコ", "Costa Rica": "コスタリカ", Nicaragua: "ニカラグア", Peru: "ペルー", "Perú": "ペルー", Ecuador: "エクアドル", Brazil: "ブラジル", Venezuela: "ベネズエラ", Guyana: "ガイアナ", Suriname: "スリナム", "French Guiana": "フランス領ギアナ", Bolivia: "ボリビア", Honduras: "ホンジュラス", Guatemala: "グアテマラ", Belize: "ベリーズ", "El Salvador": "エルサルバドル" };
  const jpCountry = (c: string) => COUNTRY_JP[c.trim()] || c.trim();
  const distJp = botResult.nativeDistribution.map(jpCountry).join("、");
  // Protologue citation without a repeated "(year)" (GBIF publishedIn often carries one already)
  const pubClean = `${botResult.publication || ""} ${botResult.referenceCollation || ""}`.replace(/\s*\(\d{4}\)\s*/g, " ").replace(/^in\s+/, "").replace(/\s+/g, " ").replace(/\s*\.\s*$/, "").trim()
    // figure and plate references are not part of the short citation
    .replace(/(?:^|,|\s)\s*(?:figs?|t|tab|pl)\.?(?:\s*[\d,\s-]+)?$/i, "").replace(/,\s*(\d)/, " $1").replace(/\s*\.\s*$/, "").trim();
  const ipniCollectorForBody = botResult.collectorTeam ? botResult.collectorTeam.replace(/\s+\d+$/, "") : "";
  const ipniLocalityForBody = botResult.typeLocality && botResult.typeLocality !== "sine loc." ? botResult.typeLocality : "";
  let bodyJp = `${botResult.name} は ${botResult.publicationYear ? botResult.publicationYear + " 年、" : ""}${botResult.authors} が${pubClean ? " " + pubClean + " で" : ""}記載した。`;
  // type locality and distribution with the same value are said once (BOARD 10-07 T70)
  let locJp = "";
  if (ipniLocalityForBody) {
    // "Chiapas, Mexico" → "メキシコ、Chiapas"
    const parts = ipniLocalityForBody.split(/,\s*/);
    const last = parts[parts.length - 1];
    locJp = COUNTRY_JP[last] ? COUNTRY_JP[last] + (parts.length > 1 ? "、" + parts.slice(0, -1).join(", ") : "") : ipniLocalityForBody;
  }
  const sameRange = !!locJp && !!dist && locJp === distJp;
  if (sameRange) bodyJp += `タイプ産地・分布とも${locJp}。`;
  else if (locJp) bodyJp += `タイプ産地は${locJp}。`;
  if (ipniCollectorForBody) bodyJp += `採集者は ${ipniCollectorForBody}${botResult.collectionDate ? "（" + botResult.collectionDate.replace(/^.*?(\d{4}).*$/, "$1") + " 年採集）" : ""}。`;
  if (dist && !sameRange) bodyJp += `分布は${distJp}。`;
  let bodyEn = `${botResult.name} was described by ${botResult.authors}${botResult.publicationYear ? " in " + botResult.publicationYear : ""}${pubClean ? " in " + pubClean : ""}.`;
  if (sameRange) bodyEn += ` Type locality and distribution: ${ipniLocalityForBody}.`;
  else if (ipniLocalityForBody) bodyEn += ` Type locality: ${ipniLocalityForBody}.`;
  if (ipniCollectorForBody) bodyEn += ` Collected by ${ipniCollectorForBody}${botResult.collectionDate ? " (" + botResult.collectionDate.replace(/^.*?(\d{4}).*$/, "$1") + ")" : ""}.`;
  if (dist && !sameRange) bodyEn += ` Distribution: ${dist}.`;

  const tierInfo = TIER_S;
  const ipniId = botResult.fqId.replace("urn:lsid:ipni.org:names:", "");
  // DB links: IPNI + POWO taxon (LSID) whenever the id is known; GBIF species page as a third link
  const gbifKey = (botResult as any).gbifKey;
  const dbLinks: { url: string; label: string }[] = [];
  if (ipniId) {
    dbLinks.push({ url: `https://www.ipni.org/n/${ipniId}`, label: "IPNI" });
    dbLinks.push({ url: `https://powo.science.kew.org/taxon/urn:lsid:ipni.org:names:${ipniId}`, label: "POWO (Kew)" });
  }
  if (gbifKey) dbLinks.push({ url: `https://www.gbif.org/species/${gbifKey}`, label: "GBIF (Kew Backbone)" });
  const dbSourceUrl = ipniId
    ? `https://powo.science.kew.org/taxon/urn:lsid:ipni.org:names:${ipniId}`
    : (gbifKey ? `https://www.gbif.org/species/${gbifKey}` : "");
  return {
    body: bodyJp,
    body_en: bodyEn,
    trust: 95,
    trustClass: "trust--high",
    source_type: "ipni_powo",
    source_tier: "S",
    source_tier_label_en: tierInfo.label_en,
    source_tier_label_jp: tierInfo.label_jp,
    source_name: gbifKey ? "GBIF / Kew Backbone Taxonomy" : "IPNI / POWO (Kew Gardens)",
    source_url: dbSourceUrl,
    source_language: "en",
    parentage: null,
    discovery_year: botResult.publicationYear ? parseInt(botResult.publicationYear) : null,
    discoverer_or_breeder: botResult.authors,
    native_region: botResult.nativeDistribution.join(", ") || null,
    first_description: pubClean
      ? `${botResult.authors}, ${pubClean}${botResult.publicationYear ? " (" + botResult.publicationYear + ")" : ""}`
      : `${botResult.authors}${botResult.publicationYear ? " (" + botResult.publicationYear + ")" : ""}`,
    structured: (() => {
      const ipniCollector = botResult.collectorTeam ? botResult.collectorTeam.replace(/\s+\d+$/, "") : "";
      const ipniLocality = botResult.typeLocality && botResult.typeLocality !== "sine loc." ? botResult.typeLocality : "";
      return {
        origin_type: "species" as const,
        author_name: botResult.authors || "不明",
        publication_year: botResult.publicationYear ? parseInt(botResult.publicationYear) : null,
        // collector / collection_year: type-specimen data only (protologue rule); the AI may not supply them
        collector: ipniCollector || null,
        collection_year: (() => {
          const m = String(botResult.collectionDate || "").match(/\b(\d{4})\b/);
          return ipniCollector && m ? parseInt(m[1]) : null;
        })(),
        // type locality: IPNI type-specimen data only
        type_locality: ipniLocality || null,
        // distribution: POWO native only
        known_habitats: dist || null,
        notes: "",
        citation_links: [...dbLinks],
      };
    })(),
    author: {
      name: gbifKey ? "GBIF / Kew" : "IPNI / POWO",
      isAI: true,
      date: new Date().toISOString().split("T")[0],
    },
    sources: [...dbLinks],
    votes: { agree: 0, disagree: 0 },
    verified: true,
  };
}

// ---- the check when a new species name is made (owner 12-20) ----
// 「作成時の区分で原種であれば原種として調べてほしい。その上で aff や cf などで出ない場合は確認待ちになる」
// post-check runs this once per new entry, server-side with the service role (no person can start it). Only the free
// databases are asked, never the AI: an accepted GBIF name adds the database record (as research-origin route A does,
// append_ai_origin); anything else (sp. / aff. / cf., a misspelling, a doubtful or new name) adds nothing. The entry's
// kind is never confirmed here: a name made from a plant keeps needs_kind until the owner decides it in the admin.
// What was found is kept in ai_research_data.db_check for the admin list and the mails:
//   { result: "matched" | "not_found" | "error", reason?, asked?, name?, authors?, year?, gbif_key?, ipni_id?, checked_at }
// ai_status: "completed" when the record was added; null when nothing was found (no research has run, nothing waits);
// unchanged when GBIF could not be asked.
export type DbCheck = {
  result: "matched" | "not_found" | "error";
  reason?: string;
  asked?: string;
  name?: string;
  authors?: string;
  year?: string;
  gbif_key?: number | null;
  ipni_id?: string;
  checked_at: string;
};

// deno-lint-ignore no-explicit-any
const hasDbRecord = (origins: any) => (Array.isArray(origins) ? origins : [])
  // deno-lint-ignore no-explicit-any
  .some((o: any) => o && typeof o === "object" && !o._type && o.source_type === "ipni_powo");

// a new species entry that no research has touched yet
// deno-lint-ignore no-explicit-any
export function wantsSpeciesCheck(row: any): boolean {
  if (!row || row.type !== "species") return false;
  if (hasDbRecord(row.origins)) return false;
  const st = String(row.ai_status || "");
  if (st === "researching" || st === "pending") return false;   // research-origin is on it
  const d = row.ai_research_data;
  if (d && typeof d === "object" && (d.researched_at || d.db_check)) return false;
  return true;
}

async function gbifAnswers(name: string): Promise<boolean> {
  const ctl = new AbortController();
  const to = setTimeout(() => ctl.abort(), 6000);
  try {
    const r = await fetch("https://api.gbif.org/v1/species/match?name=" + encodeURIComponent(name), { signal: ctl.signal });
    return r.ok;
  } catch {
    return false;
  } finally {
    clearTimeout(to);
  }
}

// deno-lint-ignore no-explicit-any
export async function speciesCheckOnCreate(db: any, row: any): Promise<DbCheck | null> {
  if (!wantsSpeciesCheck(row)) return null;
  const now = () => new Date().toISOString();
  const name = String(row.cultivar_name || "");
  const parsed = parseSpeciesName(name);
  // deno-lint-ignore no-explicit-any
  const save = async (fields: Record<string, any>) => {
    const { error } = await db.from("cultivars").update(fields).eq("id", row.id);
    if (error) console.log("[species check] could not save:", error.message);
  };
  if (!parsed.species) {
    // sp. / aff. / cf. / nr., or no epithet: not a name the databases hold
    const dbc: DbCheck = { result: "not_found", reason: /\s(sp|spp|aff|cf|nr)\.?(\s|$)/i.test(name) ? "qualifier" : "no_epithet", asked: name, checked_at: now() };
    await save({ ai_status: null, ai_research_data: { db_check: dbc } });
    return dbc;
  }
  const asked = `${parsed.genus} ${parsed.species}${parsed.infra ? " " + parsed.infra.rank + " " + parsed.infra.epithet : ""}`;
  let bot: (BotanicalResult & { gbifKey?: number }) | null = null;
  try {
    bot = await queryBotanicalDBs(parsed.genus, parsed.species, parsed.infra, { noPowo: true });
  } catch (e) {
    console.log("[species check] look-up failed:", String(e));
  }
  if (!bot) {
    // no accepted name, or GBIF was not there: tell the two apart with one more question
    if (!(await gbifAnswers(asked))) {
      const dbc: DbCheck = { result: "error", reason: "gbif_unreachable", asked, checked_at: now() };
      await save({ ai_research_data: { db_check: dbc } });
      return dbc;
    }
    const dbc: DbCheck = { result: "not_found", reason: "no_match", asked, checked_at: now() };
    await save({ ai_status: null, ai_research_data: { db_check: dbc } });
    return dbc;
  }
  // the entry again, just before writing: research-origin may have started on it meanwhile (an admin's run)
  const { data: fresh } = await db.from("cultivars").select("id, type, origins, ai_status, ai_research_data").eq("id", row.id).maybeSingle();
  if (!fresh || !wantsSpeciesCheck(fresh)) return null;
  const rec = speciesDbRecord(bot);
  // deno-lint-ignore no-explicit-any
  const aiRecord: any = { ...rec, author: { isAI: true, name: "AI", date: now().split("T")[0] }, provenance: "ai" };
  delete aiRecord.verified;
  const { data: appended, error: appendError } = await db.rpc("append_ai_origin", { p_cultivar_id: row.id, p_origin: aiRecord });
  if (appendError || !appended?.success) {
    const msg = String(appendError?.message || appended?.error || "append failed").slice(0, 160);
    const dbc: DbCheck = { result: "error", reason: "save: " + msg, asked, checked_at: now() };
    await save({ ai_research_data: { db_check: dbc } });
    return dbc;
  }
  const dbc: DbCheck = {
    result: "matched", asked, name: bot.name, authors: bot.authors || "", year: bot.publicationYear || "",
    gbif_key: bot.gbifKey ?? null, ipni_id: String(bot.fqId || "").replace("urn:lsid:ipni.org:names:", ""), checked_at: now(),
  };
  await save({
    ai_status: "completed",
    ai_research_data: {
      research_source: "ipni-powo", model: null, origins_count: 1, best_trust: rec.trust || 0,
      researched_at: dbc.checked_at, db_check: dbc,
    },
  });
  return dbc;
}
