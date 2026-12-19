/* 「最近更新された品種」 (the band on the top page): which plants it shows and its markup, in one place for the
   page (archive.js renderNewStrip) and the deploy (scripts/build-band.js).
   12-13 (5), owner 「最近追加された品種の表示は早くできる？」→「進めて」: the deploy draws the band with the same
   rules and the same markup, and the page puts that band up as soon as its place is read (js/story-early.js),
   instead of after every script, two questions to the database and the whole archive. When the page's own band
   comes out the same, it keeps the one on screen (no jump); when something changed since the deploy, it draws
   the new one. Pure; no DOM. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.AoBand = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  function jstDay(t) { return new Date(t + 9 * 3600e3).toISOString().slice(0, 10); }

  /* the plants something happened to lately, newest first — a new name, a photo added, an origin added (owner,
     12-08). One card per plant, dated by its latest move:
     - a new name: the entry's created_at
     - a photo: the photo's created_at; a photo put up within two hours of the name counts as the name itself
     - an origin: the record's date (a day, Japan time); the time is the entry's changed_at when that falls on the
       same day, else noon of that day. An origin dated the day the name came is part of the name (origins are
       read only once the whole archive is in: full).
     store: { <cultivar_name>: entry } (app-core.js archiveEntryOf + addCultivarRow: origins, _id, _type,
     _created_at, _changedAt, _isPrivate); vis: { <genus slug>: truthy }. Private entries, entries of hidden genera
     and deleted ones never show.
     listed (optional, 12-19): RecordGate.listed — a new name waiting for its kind never shows once the opening-day
     switch is on (wireframe/js/record-gate.js); it answers true for every name while the switch is off. */
  function recentMoves(store, posts, photos, vis, full, now, max, listed) {
    var by = {};
    function ms(v) { var t = new Date(v || 0).getTime(); return t > 0 ? Math.min(t, now) : 0; }
    function shown(key) {
      var e = store[key];
      return !!e && !e._isPrivate && !!vis[key.split(' ')[0].toLowerCase()] && (!listed || listed(e));
    }
    function rowOf(key) {
      var e = store[key];
      return { id: e._id, cultivar_name: key, type: e._type, origins: e.origins || [], created_at: e._created_at || '' };
    }
    function put(key, t, kind, row, photo) {
      if (!t) return;
      var had = by[key];
      if (had && had.t >= t) return;
      by[key] = { key: key, t: t, kind: kind, row: row || (had && had.row) || null, photo: photo || (had && had.photo) || '' };
    }
    (posts || []).forEach(function (row) {
      if (store[row.cultivar_name] && store[row.cultivar_name]._isPrivate) return;
      if (listed && !(listed(row) && (!store[row.cultivar_name] || listed(store[row.cultivar_name])))) return;
      put(row.cultivar_name, ms(row.created_at), 'post', row);
    });
    (photos || []).forEach(function (img) {
      var name = String(img.cultivar_name || '');
      var key = store[name] ? name : store[name + ' [Seedling]'] ? name + ' [Seedling]' : null;
      if (!key || !shown(key)) return;
      var t = ms(img.created_at), made = ms(store[key]._created_at);
      if (made && t - made < 2 * 3600e3) put(key, made, 'post', rowOf(key), img.storage_path);
      else put(key, t, 'photo', rowOf(key), img.storage_path);
    });
    if (full) {
      Object.keys(store).forEach(function (key) {
        if (!shown(key)) return;
        var e = store[key], day = '';
        (e.origins || []).forEach(function (o) {
          var d = o && o.author && typeof o.author.date === 'string' ? o.author.date.slice(0, 10) : '';
          if (/^\d{4}-\d{2}-\d{2}$/.test(d) && d > day) day = d;
        });
        if (!day) return;
        var made = ms(e._created_at);
        if (made && jstDay(made) >= day) return;
        var changed = ms(e._changedAt);
        var t = changed && jstDay(changed) === day ? changed : ms(day + 'T12:00:00+09:00');
        put(key, t, 'origin', rowOf(key));
      });
    }
    return Object.keys(by).map(function (k) { return by[k]; })
      .sort(function (a, b) { return (b.t - a.t) || ((b.row && b.row.id || 0) - (a.row && a.row.id || 0)); })
      .slice(0, max || 12);
  }

  // the ones with a photo come first, newest first within each group, so the band doesn't open on a row of
  // 写真募集中 (owner, 12-04)
  function photoFirst(moves, thumbOf) {
    return moves.map(function (mv, i) { return { mv: mv, i: i }; })
      .sort(function (a, b) { return ((thumbOf(a.mv.key, a.mv) ? 0 : 1) - (thumbOf(b.mv.key, b.mv) ? 0 : 1)) || (a.i - b.i); })
      .map(function (x) { return x.mv; });
  }

  function esc(s) {
    return String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  }
  var LEAF = '<svg viewBox="0 0 24 24" width="36" height="36" fill="none" stroke="currentColor" stroke-width="1.1" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 19C5 10 11 5 19 5c0 9-5 14-14 14Z"/><path d="M5 19C9 13 13 9 19 5"/></svg>';
  // 「Anthurium papillilaminum 'Ree garden's'」 → 「A. papillilaminum 'Ree garden's'」: two lines fit a card
  function shortGenus(name) {
    return String(name || '').replace(/^([A-Z])[a-z]+ (?=\S)/, '$1. ');
  }

  /* the band's markup. cards: [{ href, key, src, nameHtml (escaped), move ('post' | 'photo' | 'origin'),
     moveWord, kindWord }]; wanted: the words under the leaf of a card with no photo (a card with no photo asks
     for one, quietly, owner 12-02). One half of the band: every plant once (read out), then copies (not read out)
     until it is wider than a screen; the other half repeats it, so moving the band by half its width brings it
     back where it started. '' with no cards. */
  function html(cards, wanted) {
    if (!cards || !cards.length) return '';
    var wantedHtml = '<span class="nstrip__wanted">' + esc(wanted) + '</span>';
    function card(c, hidden) {
      return '<a class="nstrip__card" href="' + esc(c.href) + '" data-nav="cultivar" data-key="' + esc(c.key) + '"'
        + (hidden ? ' aria-hidden="true" tabindex="-1"' : '') + '>'
        + '<span class="nstrip__img' + (c.src ? '' : ' nstrip__img--none') + '">' + (c.src ? '<img src="' + esc(c.src) + '" alt="" width="128" height="160" decoding="async">' : LEAF + wantedHtml) + '</span>'
        + '<span class="nstrip__name">' + c.nameHtml + '</span>'
        + '<span class="nstrip__kind"><b data-i18n="strip_move_' + esc(c.move) + '">' + esc(c.moveWord) + '</b> ' + esc(c.kindWord) + '</span></a>';
    }
    var half = cards.map(function (c) { return card(c, false); }), copies = [];
    while (half.length + copies.length < 10) copies = copies.concat(cards.map(function (c) { return card(c, true); }));
    var n = half.length + copies.length;
    return '<div class="nstrip" style="--nstrip-time:' + Math.round(n * 4.5) + 's">'
      + '<div class="nstrip__track">' + half.join('') + copies.join('') + cards.map(function (c) { return card(c, true); }).join('') + copies.join('') + '</div></div>';
  }

  return { jstDay: jstDay, recentMoves: recentMoves, photoFirst: photoFirst, shortGenus: shortGenus, html: html, LEAF: LEAF, esc: esc };
});
