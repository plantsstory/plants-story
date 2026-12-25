// gtag.js itself comes after the page has loaded, so it does not hold up the first view from a slow phone line
// (board 11 T156); the calls made before then wait in dataLayer and are sent when it arrives.
(function () {
  var loaded = false;
  function load() {
    if (loaded) return; loaded = true;
    var g = document.createElement('script');
    g.async = true;
    g.src = 'https://www.googletagmanager.com/gtag/js?id=G-KJK72JH471';
    document.head.appendChild(g);
  }
  // 12-13: after the page has finished loading (it used to come right after parsing, when it took the line from the
  // records and today's photo: 180 KB on a phone). The 8 s timer covers a page whose loading never settles.
  if (document.readyState === 'complete') setTimeout(load, 0);
  else window.addEventListener('load', function () { setTimeout(load, 0); });
  setTimeout(load, 8000);
})();
window.dataLayer = window.dataLayer || [];
function gtag(){dataLayer.push(arguments);}
gtag('js', new Date());
// coming back from the sign-in, the address carries the session after the #: it is not sent (12-26)
gtag('config', 'G-KJK72JH471', location.hash.indexOf('access_token') !== -1
  ? { send_page_view: true, page_location: location.href.split('#')[0] } : { send_page_view: true });

// Core Web Vitals → GA4
(function() {
  function sendToGA4(metric) {
    gtag('event', metric.name, {
      value: Math.round(metric.name === 'CLS' ? metric.delta * 1000 : metric.delta),
      event_category: 'Web Vitals',
      event_label: metric.id,
      non_interaction: true
    });
  }
  // Self-hosted (unpkg.com is blocked by CSP); absolute path works from static stub pages too
  var vitalsRoot = location.hostname === 'plantsstory.github.io' ? '/plants-story/' : '/';
  var s = document.createElement('script');
  s.src = vitalsRoot + 'js/vendor/web-vitals.iife.js';
  s.async = true;
  s.onload = function() {
    if (window.webVitals) {
      webVitals.onCLS(sendToGA4);
      webVitals.onINP(sendToGA4);
      webVitals.onLCP(sendToGA4);
      webVitals.onFCP(sendToGA4);
      webVitals.onTTFB(sendToGA4);
    }
  };
  document.head.appendChild(s);
}());

// Script errors on readers' phones reach GA as js_error (board 11 T158): the launch week is not for changes, so the
// errors must be seen without anyone reporting them. Our own files only, five a page, no personal data in the text.
(function() {
  var sent = 0;
  function report(msg, src, line) {
    if (sent >= 5 || typeof gtag !== 'function') return;
    src = String(src || '');
    if (src && !/(?:aroidorigins|plantsstory)\.com|localhost|\/js\//.test(src)) return;   // extensions and third parties stay out
    sent++;
    gtag('event', 'js_error', {
      message: String(msg || '').slice(0, 100),
      where: src.replace(/^.*\/(js\/[^?#]+).*$/, '$1') + ':' + (line || 0),
      page: location.pathname.slice(0, 80),
      non_interaction: true
    });
  }
  window.addEventListener('error', function(e) { if (e && e.message) report(e.message, e.filename, e.lineno); });
  window.addEventListener('unhandledrejection', function(e) {
    var r = e && e.reason;
    report('promise: ' + (r && r.message ? r.message : String(r)), (r && r.stack && (String(r.stack).match(/https?:\/\/[^\s)]+/) || [''])[0]) || '/js/', 0);
  });
}());
