/* The order the page's questions go to the database in (12-26, Yuta さん「すすめて」: ログイン後の表示を速くする).

   Measured: when nobody has read the site for a minute, the database has closed its connections, and each question
   sent at that moment has to open one of its own. 28 at once (what a page used to send as it opened) all come back
   together, after 2.6 s on a good day and 7.7 s on a bad one. 3 come back after 0.7 to 2.2 s; the last of the
   28 then comes in at about the same time as before, sometimes a little later. Once it is awake, 28 at once take 0.25 s.

   So after a quiet while only FIRST questions go out; the rest wait for the first answer.
   - answered at once (awake): everything goes, as before
   - answered slowly (it was asleep): the rest follow COLD at a time, on the connections that are now open, until
     the line is empty
   What the screen needs goes ahead of what it can do without (LATER). Saving is never held back, nor are photos,
   signing in and the functions: only reads (/rest/v1/ GET, HEAD and the reading functions) take turns.
   Nothing waits longer than PATIENCE for its turn, whatever happens to the questions before it. */
(function (root, make) {
  'use strict';
  if (typeof module === 'object' && module.exports) module.exports = make();
  else root.aoDbPace = make().start();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  var FIRST = 3, COLD = 3, QUIET = 25000, AWAKE = 700, PATIENCE = 6000;
  // reading functions are POSTed too; any other function may change something and goes at once
  var READ_RPC = /\/rpc\/(get_|list_|site_|my_|is_|follow_feed|search_|resolve_)/;
  // the page is complete without these for a moment
  var LATER = /\/rpc\/(get_genus_counts|is_subscribed|my_suspension|my_updates|list_grow_wishes|list_following|follow_feed)|\/(genera|affiliates|tool_genres|species_traits|articles|nurseries|member_interest)\?|\/profiles\?select=display_name(,|%2C)?(avatar_url)?&|ask_topics=|ai_status=in|[?&]limit=60(&|$)/;

  function isRead(url, method) {
    if (url.indexOf('/rest/v1/') === -1) return false;
    if (method === 'GET' || method === 'HEAD') return true;
    return method === 'POST' && READ_RPC.test(url);
  }

  // send: the real fetch; clock: { now, later, stop } (the tests use their own)
  function pacer(send, clock) {
    var soon = [], late = [], out = 0, limit = Infinity, last = -Infinity, waking = false;

    // while it wakes, only one of the first places may go to something that can wait
    function room(isLate) { return out < limit && !(isLate && waking && out > 0); }
    function next() {
      while (soon.length ? room(false) : late.length && room(true)) (soon.shift() || late.shift()).go();
    }
    function wake(ms) {
      last = clock.now();
      if (!waking) return;
      waking = false;
      limit = ms < AWAKE ? Infinity : COLD;
    }
    function read(input, init, url) {
      if (!out && !soon.length && !late.length && clock.now() - last > QUIET) { waking = true; limit = FIRST; }
      return new Promise(function (ok, fail) {
        var gone = false, timer = null, line = LATER.test(url) ? late : soon;
        var turn = { go: function () {
          if (gone) return;
          gone = true;
          if (timer) clock.stop(timer);
          var t = clock.now(), counted = true;
          out++;
          var done = function () { if (!counted) return; counted = false; out--; wake(clock.now() - t); if (!out && !soon.length && !late.length) limit = Infinity; next(); };
          var p;
          try { p = Promise.resolve(send(input, init)); } catch (e) { p = Promise.reject(e); }
          p.then(function (r) { done(); ok(r); }, function (e) { done(); fail(e); });
        } };
        if (room(line === late) && !(soon.length && line === late)) { turn.go(); return; }
        timer = clock.later(function () {
          var i = line.indexOf(turn);
          if (i !== -1) line.splice(i, 1);
          turn.go();
        }, PATIENCE);
        line.push(turn);
      });
    }
    return function (input, init) {
      var url = String((input && input.url) || input || ''), method = String((init && init.method) || (input && input.method) || 'GET').toUpperCase();
      return isRead(url, method) ? read(input, init, url) : send(input, init);
    };
  }

  return {
    pacer: pacer, isRead: isRead, later: function (u) { return LATER.test(u); },
    FIRST: FIRST, COLD: COLD, QUIET: QUIET, AWAKE: AWAKE, PATIENCE: PATIENCE,
    start: function () {
      if (typeof fetch !== 'function') return { fetch: undefined };
      return { fetch: pacer(function (a, b) { return fetch(a, b); }, {
        now: function () { return Date.now(); }, later: function (f, ms) { return setTimeout(f, ms); }, stop: function (t) { clearTimeout(t); }
      }) };
    }
  };
});
