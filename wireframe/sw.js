// Service Worker for Aroid Origins PWA
var CACHE_VERSION = 'aroid-origins-v468';
// Must match the ?v= cache buster in index.html — otherwise the precache
// URLs never match real requests and every asset downloads twice.
var ASSET_VERSION = '20261226l';
var OFFLINE_PAGE = './offline.html';
// 12-14: pages seen are kept for offline use in a cache of their own, the newest PAGE_LIMIT only (each is ~190KB;
// with no cap, a reader who opened many pages between two updates kept them all on the phone)
var PAGE_CACHE = CACHE_VERSION + '-pages';
var PAGE_LIMIT = 30;
// the site's top address ('/' on the custom domain), where index.html is the app shell
var ROOT_PATH = new URL('./', self.location).pathname;
var STATIC_ASSETS = [
  './',
  './index.html',
  OFFLINE_PAGE,
  './js/textsize.js?v=' + ASSET_VERSION,
  './js/no-page-zoom.js?v=' + ASSET_VERSION,
  './js/story-early.js?v=' + ASSET_VERSION,
  './js/tool-gate.js?v=' + ASSET_VERSION,
  './js/entry-meta.js?v=' + ASSET_VERSION,
  './js/tools.js?v=' + ASSET_VERSION,
  './js/db-pace.js?v=' + ASSET_VERSION,
  './js/record-gate.js?v=' + ASSET_VERSION,
  './js/record-text.js?v=' + ASSET_VERSION,
  './js/app-core.js?v=' + ASSET_VERSION,
  './js/pages.js?v=' + ASSET_VERSION,
  './js/photo-parts.js?v=' + ASSET_VERSION,
  './js/forms.js?v=' + ASSET_VERSION,
  // forms-post.js, named.js, photo-pick.js and official-post.js are not kept ahead: post-lazy.js loads them when
  // posting starts, and the fetch handler below keeps them then (12-08)
  './js/post-lazy.js?v=' + ASSET_VERSION,
  './js/ui-en.js?v=' + ASSET_VERSION,
  './js/band.js?v=' + ASSET_VERSION,
  './js/traits.js?v=' + ASSET_VERSION,
  './js/archive.js?v=' + ASSET_VERSION,
  './js/find.js?v=' + ASSET_VERSION,
  './js/moves.js?v=' + ASSET_VERSION,
  './js/plants.js?v=' + ASSET_VERSION,
  './js/plant-register.js?v=' + ASSET_VERSION,
  './css/ao-new.css?v=' + ASSET_VERSION,
  './js/dialogs.js?v=' + ASSET_VERSION,
  './js/sp-ask.js?v=' + ASSET_VERSION,
  './js/blocks.js?v=' + ASSET_VERSION,
  './js/gtag-init.js?v=' + ASSET_VERSION,
  './js/vendor/supabase-js-2.99.1.js',
  './js/sw-register.js?v=' + ASSET_VERSION,
  './css/variables.css?v=' + ASSET_VERSION,
  './css/reset.css?v=' + ASSET_VERSION,
  './css/layout.css?v=' + ASSET_VERSION,
  './css/components.css?v=' + ASSET_VERSION,
  './css/pages.css?v=' + ASSET_VERSION,
  './css/utilities.css?v=' + ASSET_VERSION,
  './css/archive.css?v=' + ASSET_VERSION,
  './manifest.json',
  './icons/icon-192.svg',
  './icons/icon-512.svg',
  './icons/default-avatar-1.png',
  './icons/default-avatar-2.png',
  './icons/default-avatar-3.png',
  './icons/default-avatar-4.png',
  './icons/default-avatar-5.png'
];

// Install: cache static assets
self.addEventListener('install', function(event) {
  event.waitUntil(
    caches.open(CACHE_VERSION).then(function(cache) {
      return cache.addAll(STATIC_ASSETS);
    }).then(function() {
      return self.skipWaiting();
    })
  );
});

// Activate: clean old caches and notify clients to reload
self.addEventListener('activate', function(event) {
  event.waitUntil(
    caches.keys().then(function(keys) {
      return Promise.all(
        keys.filter(function(key) { return key !== CACHE_VERSION && key !== PAGE_CACHE; })
            .map(function(key) { return caches.delete(key); })
      );
    }).then(function() {
      return self.clients.claim();
    }).then(function() {
      // Notify all clients that a new version is active
      return self.clients.matchAll().then(function(clients) {
        clients.forEach(function(client) {
          client.postMessage({ type: 'SW_UPDATED' });
        });
      });
    })
  );
});

// 12-09: a page is kept once, whatever marker brought them to it. ?src=pwa (the home-screen icon), Instagram's
// ?igsh=, ?fbclid= and utm_ tags used to each keep their own copy of the same page. Other query words (such as
// ?do=seedling or ?q=) change what the page shows, so they stay in the key.
var MARKER_PARAM = /^(src|igsh|igshid|fbclid|gclid|msclkid|ttclid|twclid|si|utm_[a-z_]+)$/i;
function pageKey(request) {
  var u = new URL(request.url);
  var keep = [];
  u.searchParams.forEach(function(v, k) { if (!MARKER_PARAM.test(k)) keep.push([k, v]); });
  u.search = '';
  keep.forEach(function(kv) { u.searchParams.append(kv[0], kv[1]); });
  u.hash = '';
  return new Request(u.toString());
}

// one page kept: put last (a page seen again moves to the end), then the oldest beyond PAGE_LIMIT are dropped.
// Writes go one after another, so two pages opened at once cannot both read the old count.
var pageWrites = Promise.resolve();
function keepPage(key, response) {
  pageWrites = pageWrites.then(function() {
    return caches.open(PAGE_CACHE).then(function(cache) {
      return cache.delete(key).then(function() { return cache.put(key, response); })
        .then(function() { return cache.keys(); })
        .then(function(keys) {
          var extra = keys.length - PAGE_LIMIT;
          return extra > 0 ? Promise.all(keys.slice(0, extra).map(function(k) { return cache.delete(k); })) : null;
        });
    });
  }).catch(function() {});
  return pageWrites;
}

// Fetch strategy: network-first with SPA navigation support
self.addEventListener('fetch', function(event) {
  var url = new URL(event.request.url);

  // Skip non-GET requests
  if (event.request.method !== 'GET') return;

  // Skip external resources (Supabase API, CDNs, etc.) — always network
  if (url.hostname !== self.location.hostname) return;

  // Skip admin.html and static legal pages — always fetch from network, never SPA fallback
  if (url.pathname.indexOf('admin') !== -1) return;
  if (url.pathname.indexOf('/tokushoho') !== -1) return;
  // photo copies (/p/…webp): the browser's own cache keeps them; storing every photo seen here would grow without limit
  if (url.pathname.indexOf('/p/') === 0) return;
  // the climate maps (12-23): 48 pictures a country, the same reason
  if (url.pathname.indexOf('/images/climate/') === 0) return;

  // the photo list (data/photos.js?v=…, a new version at each deploy that changes photos): from the network, so a
  // page never runs with an old list; one copy is kept, under one name, for offline use (proposal 12-12 #4)
  if (url.pathname === ROOT_PATH + 'data/photos.js') {
    var photoListKey = new Request(ROOT_PATH + 'data/photos.js');
    event.respondWith(
      fetch(event.request).then(function(response) {
        if (response.ok) {
          var copy = response.clone();
          caches.open(CACHE_VERSION).then(function(cache) { cache.put(photoListKey, copy); });
        }
        return response;
      }).catch(function() {
        return caches.match(photoListKey).then(function(cached) { return cached || Response.error(); });
      })
    );
    return;
  }

  // SPA navigation requests: serve index.html for client-side routing
  if (event.request.mode === 'navigate') {
    event.respondWith(
      fetch(event.request).then(function(response) {
        // Only the top page itself is kept as the app shell (index.html). Every page used to be kept under that
        // name, so after opening a plant's page, a page the server answers with 404 (such as /contribute) showed
        // that plant for a moment before the app moved on (11-27). Other pages are kept under their own address,
        // for offline use, and only when they are HTML.
        if (response.ok) {
          var type = response.headers.get('content-type') || '';
          if (type.indexOf('text/html') !== -1) {
            var clone = response.clone();
            var isTop = url.pathname === ROOT_PATH || url.pathname === ROOT_PATH + 'index.html';
            if (isTop) caches.open(CACHE_VERSION).then(function(cache) { cache.put(new Request('./index.html'), clone); });
            else { var kept = keepPage(pageKey(event.request), clone); try { event.waitUntil(kept); } catch (e) {} }
          }
          return response;
        }
        // For 404s on navigation, serve cached index.html (SPA routing)
        return caches.match('./index.html').then(function(cached) {
          return cached || response;
        });
      }).catch(function() {
        // offline: the page itself if it was kept, otherwise the app shell
        return caches.match(pageKey(event.request)).then(function(own) { return own || caches.match('./index.html'); }).then(function(cached) {
          return cached || caches.match(OFFLINE_PAGE);
        });
      })
    );
    return;
  }

  // Static assets: stale-while-revalidate (instant from cache, update in background)
  event.respondWith(
    caches.match(event.request).then(function(cached) {
      var fetchPromise = fetch(event.request).then(function(response) {
        if (response.ok) {
          var clone = response.clone();
          caches.open(CACHE_VERSION).then(function(cache) {
            cache.put(event.request, clone);
          });
        }
        return response;
      });
      return cached || fetchPromise;
    })
  );
});

// 12-20 (owner 「通知を作って。管理人専用です」): Web Push for the admin's devices. Only the admin can subscribe
// (admin.html, js/admin-push.js; table admin_push_subscriptions); post-check sends one when someone else adds a name.
// Every push shows a notification (iOS revokes a subscription whose pushes show nothing). Tapping it opens the
// admin page it names (same site only), reusing an open window when there is one.
self.addEventListener('push', function(event) {
  var d = {};
  try { d = event.data ? event.data.json() : {}; } catch (e) { d = { body: event.data ? event.data.text() : '' }; }
  var title = String(d.title || 'Aroid Origins').slice(0, 80);
  event.waitUntil(self.registration.showNotification(title, {
    body: String(d.body || '').slice(0, 300),
    tag: d.tag ? String(d.tag).slice(0, 64) : undefined,
    icon: './icons/icon-192.png',
    data: { url: typeof d.url === 'string' ? d.url : '' }
  }));
});
self.addEventListener('notificationclick', function(event) {
  event.notification.close();
  var fallback = new URL('./admin.html', self.registration.scope).href;
  var target = fallback;
  try {
    var u = new URL((event.notification.data && event.notification.data.url) || fallback, self.registration.scope);
    if (u.origin === self.location.origin) target = u.href;
  } catch (e) { target = fallback; }
  event.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(function(list) {
    for (var i = 0; i < list.length; i++) {
      var c = list[i];
      if (new URL(c.url).pathname === new URL(target).pathname && 'navigate' in c) {
        return c.navigate(target).then(function(w) { return (w || c).focus(); }).catch(function() { return self.clients.openWindow(target); });
      }
    }
    return self.clients.openWindow(target);
  }));
});
