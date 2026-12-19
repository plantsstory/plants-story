/* Record gate (BOARD §3, 2026-09-05): one function decides whether a record is
   「収録済み」 or 「未収録」, shared by the site (archive.js / app-core.js / pages.js),
   the CI generators (scripts/generate-sitemap.js, generate-static-pages.js) and admin.
   Input is a row-like object: { type, origins, formula, parent_a_text, parent_b_text,
   formula_status, species_qualifier, selected_from_id, tags, locality, ai_status,
   updated_at, cultivar_name }. Pure; no DOM. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.RecordGate = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  var NULLISH = { '': 1, 'null': 1, 'undefined': 1, '不明': 1, '未確認': 1, '未詳': 1, 'unknown': 1, 'n/a': 1, 'none': 1, '-': 1, '—': 1 };
  var AUTHORITY = /(^|\.)(ipni\.org|powo\.science\.kew\.org|gbif\.org|tropicos\.org|biodiversitylibrary\.org)\//i;
  var SIZE = /\d+(?:[.,]\d+)?\s?(?:cm|mm|m)\b/;
  var RESEARCH_HOURS = 72;

  function clean(v) {
    if (v == null) return '';
    v = String(v).trim();
    return NULLISH[v.toLowerCase()] ? '' : v;
  }
  function num(v) { var n = parseInt(v, 10); return isNaN(n) ? 0 : n; }
  function records(rec) {
    return ((rec && rec.origins) || []).filter(function (o) { return o && typeof o === 'object' && !o._type; });
  }
  function formulaOf(rec) {
    if (rec && rec.formula && typeof rec.formula === 'object') return rec.formula;
    var f = ((rec && rec.origins) || []).filter(function (o) { return o && o._type === 'formula' && o.formula; })[0];
    return f ? f.formula : null;
  }
  function urlsOf(o) {
    if (!o) return [];
    var out = (o.sources || []).map(function (s) { return s && (s.url || s.text); });
    out = out.concat(((o.structured && o.structured.citation_links) || []).map(function (l) { return l && l.url; }));
    out.push(o.source_url);
    return out.map(clean).filter(Boolean);
  }
  function hasSourceUrl(o) {
    if (!o) return false;
    if (((o.sources || []).some(function (s) { return s && clean(s.url); }))) return true;
    var links = (o.structured && o.structured.citation_links) || [];
    if (links.some(function (l) { return l && clean(l.url); })) return true;
    return !!clean(o.source_url);
  }
  // AI text with no citable source and low trust: shown folded as a draft, never counted as a record
  function isDraft(o) {
    if (!o || o.source_type === 'ipni_powo' || o.source_type === 'manual') return false;
    var ai = !!(o.author && o.author.isAI) || /^ai_/.test(String(o.source_type || ''));
    return ai && num(o.trust) < 40 && !hasSourceUrl(o) && !o.verified;
  }
  function qualifierOf(rec) {
    var q = clean(rec && rec.species_qualifier).toLowerCase();
    if (q) return q;
    var m = clean(rec && rec.cultivar_name).match(/\b(sp|aff|cf|ssp|subsp|var)\.(?:\s|$)/);
    return m ? m[1] : '';
  }
  function textLen(o) {
    var s = (o && o.structured) || {};
    return Math.max(clean(s.notes).length, clean(o && o.body).length);
  }
  function isIndividual(rec) {
    var tags = (rec && rec.tags) || [];
    return tags.indexOf('individual') !== -1;
  }
  function parentsOf(rec, s) {
    var f = formulaOf(rec) || (s && s.formula) || {};
    var a = clean(rec && rec.parent_a_text) || clean(f.parentA), b = clean(rec && rec.parent_b_text) || clean(f.parentB);
    return { a: a, b: b, both: !!(a && b), any: !!(a || b), creator: clean(f.creatorName) };
  }

  /* gate(rec) → { pass, missing: [key...] } ; keys map to i18n gate_missing_<key> */
  function gate(rec) {
    var type = String((rec && rec.type) || 'species').toLowerCase();
    var os = records(rec).filter(function (o) { return !isDraft(o); })
      .sort(function (a, b) { return num(b.trust) - num(a.trust); });
    var missing = [];
    if (!os.length) return { pass: false, missing: ['record'] };
    var o = os[0], s = o.structured || {};
    var anySource = os.some(hasSourceUrl);
    var authoritySource = os.some(function (x) { return urlsOf(x).some(function (u) { return AUTHORITY.test(u); }); });
    var humanLongest = Math.max.apply(null, os.map(function (x) { return (x.author && x.author.isAI) ? 0 : textLen(x); }));
    var sized = os.some(function (x) { return SIZE.test(clean(x.body) + ' ' + clean(x.structured && x.structured.notes)); });
    var longest = Math.max.apply(null, os.map(textLen));
    var q = qualifierOf(rec);
    var p = parentsOf(rec, s);
    // 'not known' written down as a fact (BOARD 10-07b T78): sine loc. in the protologue, no breeder for a trade label
    var absent = (s.absent && typeof s.absent === 'object') ? s.absent : {};
    var unconfirmed = (rec.tags || []).indexOf('parentage_unconfirmed') !== -1;

    if (type === 'species') {
      var undescribed = (q === 'sp' || q === 'aff' || q === 'cf') || (clean(s.species_status) && clean(s.species_status) !== 'described');
      if (undescribed) {
        var loc = clean(s.type_locality) || clean(s.known_habitats) || clean(o.native_region) || clean(rec.locality);
        var ctx = clean(s.closest_species) || clean(s.introduced_by) || clean(s.species_status) || longest >= 40;
        if (!loc) missing.push('locality');
        if (!ctx) missing.push('context');
      } else {
        if (!clean(s.author_name)) missing.push('author');
        if (!(num(s.publication_year) || num(o.discovery_year))) missing.push('year');
        if (!(clean(s.type_locality) || clean(s.known_habitats) || clean(o.native_region) || clean(rec.locality) || absent.type_locality === 'sine_loc')) missing.push('place');
        if (!(clean(o.first_description) || clean(s.first_description))) missing.push('publication');
        if (!authoritySource) missing.push('source');
      }
    } else if (type === 'hybrid') {
      // not clean(): its NULLISH table would turn 'unknown' into '' and fail every Hybrid with unknown parents
      var fs = String((rec && rec.formula_status) || '').trim().toLowerCase();
      if (!((p.both && !unconfirmed) || fs === 'unknown' || fs === 'complex')) missing.push('parents');
      if (!(clean(s.breeder) || clean(s.namer) || num(s.naming_year) || clean(o.discoverer_or_breeder) || p.creator || absent.breeder === 'not_applicable')) missing.push('person');
      if (!(anySource || humanLongest >= 80)) missing.push('evidence');
    } else if (type === 'clone') {
      if (isIndividual(rec)) {
        if (!(rec.selected_from_id || p.any)) missing.push('parents');
      } else {
        var facts = 0;
        if (clean(s.namer) || clean(s.breeder) || clean(o.discoverer_or_breeder)) facts++;
        if (num(s.naming_year) || num(o.discovery_year)) facts++;
        // a disputed or unsourced parent / selected-from is not counted as a fact
        var disputed = ((rec.tags || []).indexOf('disputed_parentage') !== -1) || clean(rec.formula_status).toLowerCase() === 'disputed' || unconfirmed;
        if (!disputed && (p.any || rec.selected_from_id)) facts++;
        if (humanLongest >= 80) facts++;
        if (anySource) facts++;
        if (facts < 2) missing.push('clone_facts');
      }
    } else if (type === 'seedling') {
      if (!p.both) missing.push('parents');
      if (!clean(s.sowing_date)) missing.push('sowing');
      if (!(clean(s.breeder) || p.creator || clean(o.discoverer_or_breeder))) missing.push('breeder');
    }
    if (sized) missing.push('size');
    return { pass: missing.length === 0, missing: missing };
  }

  /* state(rec) → 'ok' | 'unrecorded' | 'researching' | 'none' */
  function state(rec, now) {
    var os = records(rec).filter(function (o) { return !isDraft(o); });
    if (!os.length) {
      var st = String((rec && rec.ai_status) || '');
      if (st === 'pending' || st === 'researching') {
        var t = rec && rec.updated_at ? new Date(rec.updated_at).getTime() : 0;
        if (t && ((now || Date.now()) - t) < RESEARCH_HOURS * 3600 * 1000) return 'researching';
      }
      return 'none';
    }
    return gate(rec).pass ? 'ok' : 'unrecorded';
  }
  function visibleCount(rec) { return records(rec).filter(function (o) { return !isDraft(o); }).length; }

  /* The opening-day switch (12-19, 個人の株ページ). A name made from a plant page (「自分の株を登録」, register_plant)
     is tagged needs_kind until an admin sets its kind (admin-verify.js). Once the plant pages are open to everyone,
     such a name stays out of every public list (genus lists and counts, the top band, search and its suggestions,
     related names, people and places, the sitemap and the deploy's static pages) and opens only by its own address,
     for the person who registered it and from the plant pages that link to it.
     ONE switch for the site and the deploy scripts (they all read this file): false = nothing changes anywhere.
     Turn it to true on the day the plant pages open (/mnt/project-files/plants-page/全員に公開する日の手順.md). */
  var api = { gate: gate, state: state, isDraft: isDraft, hasSourceUrl: hasSourceUrl, visibleCount: visibleCount, RESEARCH_HOURS: RESEARCH_HOURS };
  api.HIDE_UNCONFIRMED_NAMES = false;
  // listed(rec) → false for a name to keep out of the lists. rec: a row ({ tags }) or an archive entry ({ _tags })
  api.listed = function (rec) {
    if (!api.HIDE_UNCONFIRMED_NAMES || !rec) return true;
    var tags = rec.tags || rec._tags || [];
    return !(tags.indexOf && tags.indexOf('needs_kind') !== -1);
  };
  return api;
});
