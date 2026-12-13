/* Starts, from <head>, what the first screen waits for (12-13, owner: 「今日の一葉を含む最初のサイトの処理が遅い」).
   - data/cultivars.json, the list every page reads (app-core.js loadArchiveRows takes this same request)
   - on the top page, data/story-plan.json (the leaf of each day, decided at deploy by scripts/build-story-plan.js)
     and the photo of today's leaf, the largest thing on the first screen, which used to start loading only after
     every record and photo had come from Supabase (about 6 s on a phone)
   Loaded async: it never holds the page. archive.js draws the leaf; without the plan it picks one as before. */
(function () {
  if (typeof fetch !== 'function') return;
  var w = window;
  var json = function (url) {
    return fetch(url).then(function (r) { return r.ok ? r.json() : null; }).catch(function () { return null; });
  };
  if (!w._archiveFileP) w._archiveFileP = json('/data/cultivars.json');
  var p = location.pathname;
  if (p !== '/' && p !== '/index.html') return;
  // 12-13 (2): the plan rides in index.html itself (scripts/generate-static-pages.js puts it just before this
  // script), which saves the trip for data/story-plan.json; the file stays for a page built without it
  if (!w._storyPlanP) {
    var inline = null;
    try {
      var el = document.getElementById('story-plan-boot');
      if (el) inline = JSON.parse(el.textContent);
    } catch (e) { inline = null; }
    w._storyPlanP = inline && inline.days ? Promise.resolve(inline) : json('/data/story-plan.json');
  }
  // the reader's language as forms.js decides it
  var lang = null;
  try { lang = localStorage.getItem('plants-story-lang'); } catch (e) {}
  if (!lang) lang = /bot|crawl|spider|slurp|Google-InspectionTool|Lighthouse/i.test(navigator.userAgent || '') || String(navigator.language || '').toLowerCase().indexOf('ja') === 0 ? 'jp' : 'en';
  var day = Math.floor((Date.now() + 9 * 36e5) / 864e5);   // archive.js storyDay: turns at 0 時 in Japan
  w._storyPlanP.then(function (plan) {
    var t = plan && plan.days && plan.days[day] && plan.days[day][lang === 'en' ? 'en' : 'jp'];
    if (!t || !t.img || !/^(\/p\/|https:\/\/jpgbehsrglsiwijglhjo\.supabase\.co\/)/.test(t.img)) return;
    var l = document.createElement('link');
    l.setAttribute('rel', 'preload');
    l.setAttribute('as', 'image');
    l.setAttribute('href', t.img);
    l.setAttribute('fetchpriority', 'high');
    document.head.appendChild(l);
  });
})();
