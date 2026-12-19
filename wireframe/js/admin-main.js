/* Admin screen: the main script (12-10). It was written inside admin.html; it moved here so the admin page's script
   policy can allow only the site's own files (no inline scripts, no onclick text on buttons), like the public side.
   Loaded as a plain script at the same place in the page, so every function and var stays global as before. */
// ========================================
// Supabase Client
// ========================================
var SUPABASE_URL = 'https://jpgbehsrglsiwijglhjo.supabase.co';
var SUPABASE_ANON_KEY = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImpwZ2JlaHNyZ2xzaXdpamdsaGpvIiwicm9sZSI6ImFub24iLCJpYXQiOjE3NzMzMzQwNzAsImV4cCI6MjA4ODkxMDA3MH0.Up-z0b60_81GoLBpzoXZI01mPBSbvUS7t5MbrEWXkXA';
var sb = window.supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY);

var allCultivars = [];
var currentSession = null;

// ========================================
// Access Gate (Basic Auth equivalent)
// ========================================
// SHA-256 hash of access code — change this when you change the code
// Current code hash is set via: crypto.subtle.digest('SHA-256', new TextEncoder().encode('YOUR_CODE'))
var ACCESS_CODE_HASH = '14438b9e3bf65f61e89443ff1ccee7f52a65af06154c1429d58784e846d445ce';

// On page load, check if gate was already passed in this session
(function() {
  if (sessionStorage.getItem('admin_gate_passed') === 'true') {
    document.getElementById('access-gate').classList.add('hidden');
    document.getElementById('login-screen').classList.remove('hidden');
  }
})();

async function hashCode(code) {
  var encoded = new TextEncoder().encode(code);
  var buffer = await crypto.subtle.digest('SHA-256', encoded);
  return Array.from(new Uint8Array(buffer)).map(function(b) { return b.toString(16).padStart(2, '0'); }).join('');
}

document.getElementById('btn-gate').addEventListener('click', async function() {
  var code = document.getElementById('gate-code').value;
  var errEl = document.getElementById('gate-error');
  errEl.style.display = 'none';

  if (!code) {
    errEl.textContent = 'アクセスコードを入力してください';
    errEl.style.display = 'block';
    return;
  }

  var hash = await hashCode(code);
  if (hash !== ACCESS_CODE_HASH) {
    errEl.textContent = 'アクセスコードが正しくありません';
    errEl.style.display = 'block';
    return;
  }

  sessionStorage.setItem('admin_gate_passed', 'true');
  document.getElementById('access-gate').classList.add('hidden');
  document.getElementById('login-screen').classList.remove('hidden');
  // already signed in as admin? go straight in now that the gate is passed
  var gatedSession = (await sb.auth.getSession()).data.session;
  if (gatedSession && gatedSession.user && gatedSession.user.app_metadata && gatedSession.user.app_metadata.role === 'admin') {
    currentSession = gatedSession;
    enterAdmin(gatedSession.user);
  }
});

document.getElementById('gate-code').addEventListener('keydown', function(e) {
  if (e.key === 'Enter') document.getElementById('btn-gate').click();
});

// Compress image using Canvas API (preserves aspect ratio)
function compressImage(file, maxLongSide, quality) {
  maxLongSide = maxLongSide || 2048;
  quality = quality || 0.9;
  return new Promise(function(resolve, reject) {
    var img = new Image();
    img.onload = function() {
      var w = img.width;
      var h = img.height;
      if (Math.max(w, h) > maxLongSide) {
        if (w > h) { h = Math.round(h * maxLongSide / w); w = maxLongSide; }
        else { w = Math.round(w * maxLongSide / h); h = maxLongSide; }
      }
      var canvas = document.createElement('canvas');
      canvas.width = w; canvas.height = h;
      canvas.getContext('2d').drawImage(img, 0, 0, w, h);
      canvas.toBlob(function(blob) {
        if (!blob) { reject(new Error('Compression failed')); return; }
        resolve(new File([blob], file.name.replace(/\.\w+$/, '.jpg'), { type: 'image/jpeg' }));
      }, 'image/jpeg', quality);
    };
    img.onerror = function() { reject(new Error('Failed to load image')); };
    img.src = URL.createObjectURL(file);
  });
}

// ========================================
// Utility
// ========================================
function toast(msg) {
  var el = document.getElementById('toast');
  el.textContent = msg;
  el.classList.add('show');
  setTimeout(function() { el.classList.remove('show'); }, 3000);
}

function showModal(html) {
  document.getElementById('modal-content').innerHTML = html;
  document.getElementById('modal-overlay').classList.add('active');
}

function closeModal() {
  document.getElementById('modal-overlay').classList.remove('active');
}

document.getElementById('modal-overlay').addEventListener('click', function(e) {
  if (e.target === this) closeModal();
});

function escapeHtml(str) {
  if (!str) return '';
  return String(str).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');
}

// ========================================
// Buttons drawn as HTML text (12-10)
// ========================================
// The admin page's script policy no longer runs onclick="..." text. A button drawn as HTML says which function to
// run in data-act and its arguments in data-args (a JSON list); this one listener runs it. Only the names listed
// here can be run, so text that reaches the page from a post cannot call anything else.
var ADM_ACTS = {
  closeModal: 1, editCultivar: 1, saveCultivar: 1, reresearchCultivar: 1, editOrigin: 1, deleteOrigin: 1, saveOrigin: 1,
  usersPrevPage: 1, usersNextPage: 1, toggleAffiliatePublish: 1, editAffiliate: 1, markAffiliateChecked: 1,
  deleteAffiliate: 1, toggleGenusVisibility: 1, openEditGenusModal: 1, deleteGenus: 1, saveNewGenus: 1, saveEditGenus: 1
};
function admAct(name, args) {
  return ' data-act="' + name + '"' + (args && args.length ? ' data-args="' + escapeHtml(JSON.stringify(args)) + '"' : '');
}
function usersPrevPage() { usersPage--; loadUsers(); }
function usersNextPage() { usersPage++; loadUsers(); }
document.addEventListener('click', function(e) {
  var el = e.target && e.target.closest ? e.target.closest('[data-act]') : null;
  if (!el) return;
  var name = el.getAttribute('data-act');
  if (!ADM_ACTS[name] || typeof window[name] !== 'function') return;
  var args = [];
  try { args = JSON.parse(el.getAttribute('data-args') || '[]'); } catch (er) { args = []; }
  if (!Array.isArray(args)) args = [];
  window[name].apply(el, args);
});
// A photo that fails to load shows a grey 「Error」 card (was onerror="..." text on the img)
var ADM_IMG_ERROR = 'data:image/svg+xml,<svg xmlns=%22http://www.w3.org/2000/svg%22 width=%22200%22 height=%22160%22><rect fill=%22%23eee%22 width=%22200%22 height=%22160%22/><text x=%2250%%22 y=%2250%%22 text-anchor=%22middle%22 fill=%22%23999%22>Error</text></svg>';
document.addEventListener('error', function(e) {
  var img = e.target;
  if (!img || img.tagName !== 'IMG' || !img.hasAttribute('data-err-fallback')) return;
  img.removeAttribute('data-err-fallback'); // once only, so a failing fallback cannot loop
  img.src = ADM_IMG_ERROR;
}, true);

function tierBadge(tier) {
  if (!tier) return '';
  return '<span class="badge badge-' + tier.toLowerCase() + '">Tier ' + tier + '</span>';
}

function trustColor(trust) {
  if (trust >= 70) return 'var(--color-trust-high)';
  if (trust >= 40) return 'var(--color-trust-mid)';
  return 'var(--color-trust-low)';
}

// ========================================
// Auth
// ========================================
// ---- Account Lock (10 failures = 30 min lock) ----
var MAX_LOGIN_ATTEMPTS = 10;
var LOCK_DURATION_MS = 30 * 60 * 1000; // 30 minutes

function getLoginAttempts() {
  try {
    var data = JSON.parse(localStorage.getItem('admin_login_attempts') || '{}');
    // Reset if lock has expired
    if (data.lockedUntil && Date.now() > data.lockedUntil) {
      localStorage.removeItem('admin_login_attempts');
      return { count: 0, lockedUntil: null };
    }
    return { count: data.count || 0, lockedUntil: data.lockedUntil || null };
  } catch (e) {
    return { count: 0, lockedUntil: null };
  }
}

function recordFailedAttempt() {
  var attempts = getLoginAttempts();
  attempts.count += 1;
  if (attempts.count >= MAX_LOGIN_ATTEMPTS) {
    attempts.lockedUntil = Date.now() + LOCK_DURATION_MS;
  }
  localStorage.setItem('admin_login_attempts', JSON.stringify(attempts));
  return attempts;
}

function resetLoginAttempts() {
  localStorage.removeItem('admin_login_attempts');
}

function formatLockRemaining(lockedUntil) {
  var remaining = Math.ceil((lockedUntil - Date.now()) / 60000);
  return remaining + '分';
}

document.getElementById('btn-login').addEventListener('click', async function() {
  var email = document.getElementById('login-email').value.trim();
  var password = document.getElementById('login-password').value;
  var errEl = document.getElementById('login-error');
  errEl.style.display = 'none';

  // Check if account is locked
  var attempts = getLoginAttempts();
  if (attempts.lockedUntil && Date.now() < attempts.lockedUntil) {
    errEl.textContent = 'アカウントがロックされています。' + formatLockRemaining(attempts.lockedUntil) + '後に再試行してください。';
    errEl.style.display = 'block';
    return;
  }

  if (!email || !password) {
    errEl.textContent = 'メールとパスワードを入力してください';
    errEl.style.display = 'block';
    return;
  }

  var result = await sb.auth.signInWithPassword({ email: email, password: password });
  if (result.error) {
    var updated = recordFailedAttempt();
    if (updated.lockedUntil) {
      errEl.textContent = 'ログイン試行回数の上限に達しました。アカウントは' + formatLockRemaining(updated.lockedUntil) + 'ロックされます。';
    } else {
      var remaining = MAX_LOGIN_ATTEMPTS - updated.count;
      errEl.textContent = 'ログインに失敗しました。残り' + remaining + '回でアカウントがロックされます。';
    }
    errEl.style.display = 'block';
    return;
  }

  var role = result.data.user && result.data.user.app_metadata && result.data.user.app_metadata.role;
  if (role !== 'admin') {
    await sb.auth.signOut();
    errEl.textContent = '管理者権限がありません';
    errEl.style.display = 'block';
    return;
  }

  // Login success — reset attempts
  resetLoginAttempts();
  currentSession = result.data.session;
  enterAdmin(result.data.user);
});

document.getElementById('login-password').addEventListener('keydown', function(e) {
  if (e.key === 'Enter') document.getElementById('btn-login').click();
});

document.getElementById('btn-logout').addEventListener('click', async function() {
  await sb.auth.signOut();
  currentSession = null;
  sessionStorage.removeItem('admin_gate_passed');
  document.getElementById('admin-app').classList.add('hidden');
  document.getElementById('login-screen').classList.add('hidden');
  document.getElementById('access-gate').classList.remove('hidden');
});

// Check existing session on load — but only after the access code has been entered,
// so a remembered admin session alone never opens the panel without passing the gate
(async function() {
  if (sessionStorage.getItem('admin_gate_passed') !== 'true') return;
  var result = await sb.auth.getSession();
  if (result.data.session) {
    var user = result.data.session.user;
    var role = user && user.app_metadata && user.app_metadata.role;
    if (role === 'admin') {
      currentSession = result.data.session;
      enterAdmin(user);
    }
  }
})();

function enterAdmin(user) {
  document.getElementById('access-gate').classList.add('hidden');
  document.getElementById('login-screen').classList.add('hidden');
  document.getElementById('admin-app').classList.remove('hidden');
  document.getElementById('admin-email').textContent = user.email;
  var navEmail = document.getElementById('nav-email');
  if (navEmail) navEmail.textContent = user.email;
  window._adminUser = user;
  // the records first (the inbox and the lists read them), then what waits for the owner
  loadAllCultivars().then(function() { if (window.refreshInbox) window.refreshInbox(); });
  showSection('inbox');
  // a notification's link (?open=quick&entry=ID, js/admin-push.js) opens that list instead (12-20)
  if (window.aoAdminLanding) window.aoAdminLanding();
}

// ========================================
// Navigation
// ========================================
// ---- Mobile nav toggle ----
var navEl = document.querySelector('.admin-nav');
var overlayEl = document.getElementById('nav-overlay');
var hamburgerEl = document.getElementById('hamburger-btn');
function closeNav() { navEl.classList.remove('open'); overlayEl.classList.remove('show'); }
function openNav() { navEl.classList.add('open'); overlayEl.classList.add('show'); }
hamburgerEl.addEventListener('click', function() { navEl.classList.contains('open') ? closeNav() : openNav(); });
overlayEl.addEventListener('click', closeNav);

// what each page loads when it opens (one place, so a page never shows stale or empty data)
var SECTION_LOADERS = {
  'inbox': function() { if (window.refreshInbox) window.refreshInbox(); },
  'delete-requests': function() { loadDeletionRequests(); },
  'contact': function() { if (window.loadContactMessages) window.loadContactMessages(); },
  'ai-suggest': function() { if (window.loadAiSuggestions) window.loadAiSuggestions(); },
  'translations': function() { if (window.loadTranslations) window.loadTranslations(); },
  'research-requests': function() { loadResearchRequests(); },
  'genus-requests': function() { loadGenusRequests().then(function() { if (window.markInboxSeen) window.markInboxSeen('genus'); }); },
  'new-posts': function() { if (window.loadNewPosts) window.loadNewPosts(); },
  'post-checks': function() { if (window.loadPostChecks) window.loadPostChecks(); },
  'cultivars': function() { renderCultivarTable(); },
  'gate': function() { loadGateList(); },
  'verify': function() { if (window.loadVerify) window.loadVerify(); },
  'name-checks': function() { if (window.loadNameChecks) window.loadNameChecks(); },
  'images': function() { loadImages(); },
  'photo-owners': function() { if (window.loadPhotoOwners) window.loadPhotoOwners(); },
  'official-post': function() { if (window.loadOfficialPost) window.loadOfficialPost(); },
  'photo-permissions': function() { if (window.loadPhotoPermissions) window.loadPhotoPermissions(); },
  'ai-usage': function() { loadAiUsage(); },
  'keyword-research': function() { populateKRSelect(); },
  'genera': function() { loadAdminGenera(); },
  'articles': function() { if (window.loadArticlesAdmin) window.loadArticlesAdmin(); },
  'nurseries': function() { if (window.loadNurseriesAdmin) window.loadNurseriesAdmin(); },
  'shops': function() { if (window.loadShops) window.loadShops(); },
  'affiliates': function() { loadAffiliates(); },
  'visits': function() { if (window.loadVisits) window.loadVisits(); },
  'dashboard': function() { loadDashboard(); if (window.loadMemberInterestCount) window.loadMemberInterestCount(); },
  'users': function() { usersPage = 0; loadUsers(); },
  'poster': function() { if (window.loadPosterLookup) window.loadPosterLookup(); },
  'error-logs': function() { loadErrorLogs(); },
  'cases': function() { if (window.loadCases) window.loadCases(); },
  'suspensions': function() { if (window.loadSuspensions) window.loadSuspensions(); },
  'actions': function() { if (window.loadActions) window.loadActions(); },
  'plants': function() { if (window.loadPlantsAdmin) window.loadPlantsAdmin(); }
};

// open one page; navKey is the menu item to mark (an entry's page keeps 記録の一覧 marked)
function showSection(section, navKey) {
  var el = document.getElementById('sec-' + section);
  if (!el) return;
  var key = navKey || section;
  document.querySelectorAll('.admin-nav a').forEach(function(a) { a.classList.toggle('active', a.getAttribute('data-section') === key); });
  document.querySelectorAll('.admin-content > section').forEach(function(s) { s.classList.add('hidden'); });
  el.classList.remove('hidden');
  if (SECTION_LOADERS[section]) SECTION_LOADERS[section]();
  window.scrollTo(0, 0);
  closeNav();
}
window.showSection = showSection;

document.querySelectorAll('.admin-nav a').forEach(function(link) {
  link.addEventListener('click', function(e) {
    e.preventDefault();
    showSection(this.getAttribute('data-section'));
  });
});
// any [data-goto="section"] button elsewhere (the inbox cards) opens that page
document.addEventListener('click', function(e) {
  var g = e.target.closest && e.target.closest('[data-goto]');
  if (!g) return;
  e.preventDefault();
  showSection(g.getAttribute('data-goto'));
});

// ========================================
// Load All Cultivars (shared data)
// ========================================
var allImageRows = [];      // every photo row, small columns (counts and the entry page)
var peopleNames = {};       // user id -> display name
var OWNER_ID = '629508da-9fdd-4d3a-9ec6-22fd3bdb7346';

// every row of a query: the API returns at most 1000 rows per call, so read in pages
async function fetchAllRows(make) {
  var out = [], from = 0;
  for (;;) {
    var r = await make().range(from, from + 999);
    if (r.error) return { data: out, error: r.error };
    out = out.concat(r.data || []);
    if (!r.data || r.data.length < 1000) return { data: out, error: null };
    from += 1000;
  }
}

async function loadAllCultivars() {
  var result = await fetchAllRows(function() { return sb.from('cultivars').select('*').order('created_at', { ascending: false }).order('id'); });
  if (result.error) { toast('データ取得エラー: ' + result.error.message); return; }
  allCultivars = result.data || [];
  var im = await fetchAllRows(function() { return sb.from('cultivar_images').select('id, cultivar_id, cultivar_name, storage_path, user_id, created_at, credit').order('created_at', { ascending: false }).order('id'); });
  if (im.error) toast('写真の一覧を読めませんでした: ' + im.error.message);
  allImageRows = im.data || [];
  await loadPeopleNames(allCultivars.map(function(c) { return c.user_id; }).concat(allImageRows.map(function(r) { return r.user_id; })));
  renderCultivarTable();
  populateOriginSelect();
  loadOrigins();
  // an open entry page follows the new data (after an edit, a delete or a re-research)
  var ent = document.getElementById('sec-entry');
  if (ent && !ent.classList.contains('hidden') && window.renderEntry) window.renderEntry();
}

// display names for a set of user ids, kept in peopleNames (profiles are readable by the admin)
async function loadPeopleNames(ids) {
  var want = [];
  (ids || []).forEach(function(id) { if (id && !peopleNames[id] && want.indexOf(id) === -1) want.push(id); });
  for (var i = 0; i < want.length; i += 100) {
    var r = await sb.from('profiles').select('id, display_name, username').in('id', want.slice(i, i + 100));
    ((r && r.data) || []).forEach(function(p) { peopleNames[p.id] = p.display_name || (p.username ? '@' + p.username : p.id.slice(0, 8)); });
  }
}
window.loadPeopleNames = loadPeopleNames;
function personName(id) {
  if (!id) return '（なし）';
  if (id === OWNER_ID) return '運営';
  return peopleNames[id] || id.slice(0, 8);
}
window.personName = personName;
// the public page of an entry (relative to admin.html, which sits at the site root)
function entryUrl(name) {
  return window.EntryMeta ? window.EntryMeta.path(name) : '#';
}
window.entryUrl = entryUrl;
function photosOf(c) {
  return allImageRows.filter(function(r) { return r.cultivar_id === c.id || (!r.cultivar_id && r.cultivar_name === c.cultivar_name); });
}
window.photosOf = photosOf;
function gateState(c) {
  if (!window.RecordGate) return '';
  var st = RecordGate.state(c);
  if ((c.ai_status === 'pending' || c.ai_status === 'researching') && st === 'none') return 'failed';
  return st;
}
window.gateState = gateState;
var GATE_LABEL = { ok: '収録', unrecorded: '未収録', none: '記録なし', researching: '調査中', failed: '調査失敗' };
window.GATE_LABEL = GATE_LABEL;
function fmtDate(d) { if (!d) return ''; d = new Date(d); return d.getFullYear() + '.' + String(d.getMonth() + 1).padStart(2, '0') + '.' + String(d.getDate()).padStart(2, '0'); }
window.fmtDate = fmtDate;

// ========================================
// DASHBOARD
// ========================================
async function loadDashboard() {
  var result = await sb.from('cultivars').select('*');
  if (result.error) return;
  var data = result.data || [];

  document.getElementById('stat-cultivars').textContent = data.length;
  // board 17 (BOARD §1): people who put photos up in 30 days (not the owner), names with a photo, people back in 2+ months
  (async function () {
    var OWNER = '629508da-9fdd-4d3a-9ec6-22fd3bdb7346';
    var im = await sb.from('cultivar_images').select('cultivar_name, user_id, created_at, storage_path');
    var rows = (im && im.data) || [];
    var since = new Date(Date.now() - 30 * 864e5).toISOString();
    var people30 = {}, months = {};
    rows.forEach(function (r) {
      if (!r.user_id || r.user_id === OWNER) return;
      if (r.created_at > since) people30[r.user_id] = 1;
      (months[r.user_id] = months[r.user_id] || {})[String(r.created_at).slice(0, 7)] = 1;
    });
    var back = Object.keys(months).filter(function (u) { return Object.keys(months[u]).length >= 2; }).length;
    var shown = data.filter(function (c) { return c.genus === 'Anthurium' && !c.is_private && c.type !== 'seedling' && !(c.tags || []).includes('individual'); });
    var withPhoto = {}; rows.forEach(function (r) { if (!/^pv:/.test(r.storage_path || '')) withPhoto[r.cultivar_name] = 1; });
    var nPhoto = shown.filter(function (c) { return withPhoto[c.cultivar_name]; }).length;
    var el = document.getElementById('stat-goals');
    if (el) el.textContent = '30 日に写真を載せた人（オーナー以外）' + Object.keys(people30).length + ' 人（12 月末の目標 3 人） · 写真のある名前 ' + nPhoto + ' / ' + shown.length + ' · 2 か月以上載せた人 ' + back + ' 人';
  })();

  var totalOrigins = 0;
  var totalTrust = 0;
  var trustCount = 0;
  var pendingCount = 0;
  var tierCounts = { S: 0, A: 0, B: 0, C: 0, D: 0 };
  var genusCounts = {};

  data.forEach(function(c) {
    var origins = c.origins || [];
    totalOrigins += origins.length;
    origins.forEach(function(o) {
      if (o.trust) { totalTrust += o.trust; trustCount++; }
      if (o.source_tier && tierCounts.hasOwnProperty(o.source_tier)) {
        tierCounts[o.source_tier]++;
      }
    });
    if (c.ai_status === 'pending' || c.ai_status === 'researching') pendingCount++;
    var g = c.genus || 'Unknown';
    genusCounts[g] = (genusCounts[g] || 0) + 1;
  });

  document.getElementById('stat-origins').textContent = totalOrigins;
  document.getElementById('stat-avg-trust').textContent = trustCount ? Math.round(totalTrust / trustCount) + '%' : '-';
  document.getElementById('stat-ai-pending').textContent = pendingCount;

  // Tier distribution
  var tierHtml = '';
  ['S', 'A', 'B', 'C', 'D'].forEach(function(t) {
    tierHtml += '<div class="stat-card" style="padding:var(--space-md);text-align:center;min-width:80px;">';
    tierHtml += tierBadge(t) + '<br>';
    tierHtml += '<span class="adm-stat-value">' + tierCounts[t] + '</span>';
    tierHtml += '</div>';
  });
  document.getElementById('tier-distribution').innerHTML = tierHtml;

  // Genus distribution
  var genusHtml = '';
  Object.keys(genusCounts).sort().forEach(function(g) {
    genusHtml += '<div class="stat-card" style="padding:var(--space-md);text-align:center;min-width:120px;">';
    genusHtml += '<span class="adm-stat-value">' + genusCounts[g] + '</span><br>';
    genusHtml += '<span style="font-size:var(--font-size-sm);color:var(--color-gray);">' + escapeHtml(g) + '</span>';
    genusHtml += '</div>';
  });
  document.getElementById('genus-distribution').innerHTML = genusHtml;

  // users, photos, storage
  loadSiteStats();
}

// AI usage summary: this month's token spend from ai_usage_log
// Unit prices (USD, editable): gpt-5-mini public pricing as of 2025-08
var AI_PRICING = {
  input_per_1m: 0.25,
  output_per_1m: 2.00,
  web_search_per_1k: 10.00
};

async function loadAiUsage() {
  try {
    // the budget period starts on the 12th (UTC), when the Claude credit renews — same as _shared/ai-budget.ts
    var _n = new Date(), _y = _n.getUTCFullYear(), _m = _n.getUTCMonth();
    if (_n.getUTCDate() < 12) { _m -= 1; if (_m < 0) { _m = 11; _y -= 1; } }
    var monthStart = new Date(Date.UTC(_y, _m, 12));
    var res = await sb.from('ai_usage_log')
      .select('provider,model,purpose,input_tokens,output_tokens,web_search_calls,created_at')
      .gte('created_at', monthStart.toISOString())
      .order('created_at', { ascending: false })
      .limit(2000);
    if (res.error) {
      document.getElementById('stat-ai-cost').textContent = '-';
      return;
    }
    var rows = res.data || [];
    // every engine (OpenAI and Claude), priced per model as the Edge Functions do (_shared/ai-budget.ts)
    var openai = rows.filter(function(r) { return r.provider === 'openai' || r.provider === 'anthropic'; });
    var PRICE = { 'claude-opus-5-5': [4, 20], 'claude-sonnet-5-5': [2, 10], 'claude-haiku-5-5': [0.10, 0.50], 'gpt-5-nano': [0.05, 0.40], 'gpt-5-mini': [0.25, 2] };
    var priceOf = function(m) { m = String(m || ''); var k = Object.keys(PRICE).sort(function(a, b) { return b.length - a.length; }).filter(function(x) { return m.indexOf(x) === 0; })[0]; return PRICE[k] || PRICE['gpt-5-mini']; };
    var usdTotal = 0;
    openai.forEach(function(r) { var p = priceOf(r.model); usdTotal += (r.input_tokens || 0) / 1e6 * p[0] + (r.output_tokens || 0) / 1e6 * p[1] + (r.web_search_calls || 0) * 0.01; });
    var inTok = 0, outTok = 0, searches = 0;
    var byModel = {};
    openai.forEach(function(r) {
      inTok += r.input_tokens || 0;
      outTok += r.output_tokens || 0;
      searches += r.web_search_calls || 0;
      var m = r.model || '?';
      if (!byModel[m]) byModel[m] = { calls: 0, inTok: 0, outTok: 0, searches: 0 };
      byModel[m].calls++;
      byModel[m].inTok += r.input_tokens || 0;
      byModel[m].outTok += r.output_tokens || 0;
      byModel[m].searches += r.web_search_calls || 0;
    });

    var cost = usdTotal;

    document.getElementById('stat-ai-calls').textContent = openai.length;
    document.getElementById('stat-ai-tokens').textContent =
      (inTok + outTok) >= 1e6 ? ((inTok + outTok) / 1e6).toFixed(2) + 'M' : Math.round((inTok + outTok) / 1000) + 'K';
    document.getElementById('stat-ai-searches').textContent = searches;
    // the same estimate the Edge Functions stop at (Secret AI_MONTHLY_BUDGET_YEN = 13,000 yen since 11-27, inside the $100/month Claude credit; the daily mail warns above AI_WARN_YEN = 10,000)
    document.getElementById('stat-ai-cost').textContent = '$' + cost.toFixed(2) + '（約 ' + Math.round(cost * 155).toLocaleString('ja-JP') + ' 円 / 上限 13,000 円）';

    // Per-model breakdown table
    var bd = document.getElementById('ai-usage-breakdown');
    if (bd) {
      var models = Object.keys(byModel);
      if (models.length === 0) {
        bd.innerHTML = '<span style="color:var(--color-gray);">今月のOpenAI利用はまだありません。</span>';
      } else {
        var html = '<table style="width:100%;border-collapse:collapse;">';
        html += '<tr style="text-align:left;color:var(--color-gray);"><th style="padding:4px 8px;">モデル</th><th style="padding:4px 8px;">回数</th><th style="padding:4px 8px;">入力</th><th style="padding:4px 8px;">出力</th><th style="padding:4px 8px;">検索</th><th style="padding:4px 8px;">概算</th></tr>';
        models.forEach(function(m) {
          var s = byModel[m];
          var pm = priceOf(m);
          var c = (s.inTok / 1e6) * pm[0] + (s.outTok / 1e6) * pm[1] + s.searches * 0.01;
          html += '<tr><td style="padding:4px 8px;">' + escapeHtml(m) + '</td><td style="padding:4px 8px;">' + s.calls + '</td><td style="padding:4px 8px;">' + s.inTok.toLocaleString() + '</td><td style="padding:4px 8px;">' + s.outTok.toLocaleString() + '</td><td style="padding:4px 8px;">' + s.searches + '</td><td style="padding:4px 8px;">$' + c.toFixed(3) + '</td></tr>';
        });
        html += '</table>';
        bd.innerHTML = html;
      }
    }
  } catch (e) {
    document.getElementById('stat-ai-cost').textContent = '-';
  }
}

async function loadSiteStats() {
  // User count
  try {
    var userRes = await sb.rpc('get_user_count');
    if (!userRes.error && userRes.data !== null) {
      document.getElementById('stat-users').textContent = userRes.data;
    } else {
      // Fallback: count profiles
      var profileRes = await sb.from('profiles').select('id', { count: 'exact', head: true });
      document.getElementById('stat-users').textContent = profileRes.count || '-';
    }
  } catch(e) { document.getElementById('stat-users').textContent = '-'; }

  // Image count
  try {
    var imgRes = await sb.from('cultivar_images').select('id', { count: 'exact', head: true });
    document.getElementById('stat-images').textContent = imgRes.count !== null ? imgRes.count : '-';
  } catch(e) { document.getElementById('stat-images').textContent = '-'; }

  // Storage: the real size from storage (admin_storage_usage); an estimate until that function exists
  var storageEl = document.getElementById('stat-storage');
  var storageLabel = document.getElementById('stat-storage-label');
  function mb(bytes) { var m = bytes / 1048576; return m < 1000 ? m.toFixed(m < 10 ? 1 : 0) + 'MB' : (m / 1024).toFixed(2) + 'GB'; }
  try {
    var su = await sb.rpc('admin_storage_usage');
    if (su.error) throw su.error;
    var rows = su.data || [];
    var total = rows.reduce(function(n, r) { return n + Number(r.bytes || 0); }, 0);
    storageEl.textContent = mb(total);
    storageEl.title = rows.map(function(r) { return r.bucket_id + ': ' + mb(Number(r.bytes || 0)) + '（' + r.files + '件）'; }).join('\n');
    if (storageLabel) storageLabel.textContent = '写真の保存容量';
  } catch(e) {
    var imgCount = parseInt(document.getElementById('stat-images').textContent, 10) || 0;
    var estMB = Math.round(imgCount * 0.25);
    storageEl.textContent = estMB < 1000 ? '~' + estMB + 'MB' : '~' + (estMB / 1000).toFixed(1) + 'GB';
    if (storageLabel) storageLabel.textContent = '写真の保存容量（推定）';
  }
}

// ========================================
// CULTIVAR MANAGEMENT
// ========================================
function renderCultivarTable() {
  var search = (document.getElementById('cultivar-search').value || '').toLowerCase();
  var genusFilter = document.getElementById('cultivar-genus-filter').value;
  var stateFilter = document.getElementById('cultivar-state-filter').value;
  var filtered = allCultivars.filter(function(c) {
    if (search && c.cultivar_name.toLowerCase().indexOf(search) === -1 && !(c.aliases || []).some(function(a) { return String(a).toLowerCase().indexOf(search) !== -1; })) return false;
    if (genusFilter && c.genus !== genusFilter) return false;
    if (stateFilter === 'others' && (!c.user_id || c.user_id === OWNER_ID)) return false;
    if (stateFilter === 'unrecorded' && ['unrecorded', 'none', 'failed'].indexOf(gateState(c)) === -1) return false;
    if (stateFilter === 'unverified' && (c.verified_at || c.type === 'seedling')) return false;
    if (stateFilter === 'private' && !c.is_private) return false;
    if (stateFilter === 'nophoto' && photosOf(c).length) return false;
    return true;
  });
  document.getElementById('cultivar-count').textContent = filtered.length + ' / ' + allCultivars.length + ' 件（新しい順）';

  var html = '';
  filtered.forEach(function(c) {
    var originCount = (c.origins || []).filter(function(o) { return o && !o._type; }).length;
    var st = gateState(c);
    var reCheck = String(c.verification_note || '').indexOf('[要再確認]') === 0;
    html += '<tr>';
    html += '<td><a href="#" data-open-entry="' + c.id + '"><strong>' + escapeHtml(c.cultivar_name) + '</strong></a>'
      + (c.is_private ? '' : ' <a href="' + escapeHtml(entryUrl(c.cultivar_name)) + '" target="_blank" rel="noopener" title="公開ページ" style="font-size:0.75rem;">↗</a>') + '</td>';
    html += '<td>' + escapeHtml(window.EntryMeta ? window.EntryMeta.kind(c) : c.type) + '</td>';
    html += '<td>' + originCount + '</td>';
    html += '<td>' + photosOf(c).length + '</td>';
    html += '<td>' + (st && st !== 'ok' ? '<span style="color:#a8712e;">' + escapeHtml(GATE_LABEL[st] || st) + '</span>' : escapeHtml(GATE_LABEL[st] || '')) + '</td>';
    html += '<td>' + (c.type === 'seedling' ? '<span class="text-muted">—</span>' : reCheck ? '<span style="color:#a8712e;">要再確認</span>' : c.verified_at ? '✓' : '<span class="text-muted">未</span>') + '</td>';
    html += '<td>' + (c.is_private ? '非公開' : '公開') + '</td>';
    html += '<td style="font-size:var(--font-size-xs);">' + escapeHtml(personName(c.user_id)) + '</td>';
    html += '<td style="font-size:var(--font-size-xs);white-space:nowrap;">' + escapeHtml(fmtDate(c.created_at)) + '</td>';
    html += '<td class="actions" style="white-space:nowrap;">';
    html += '<button class="btn btn-primary btn-sm" data-open-entry="' + c.id + '">開く</button> ';
    html += '<button class="btn btn-outline btn-sm" ' + admAct('editCultivar', [c.id]) + '>編集</button>';
    html += '</td>';
    html += '</tr>';
  });
  document.getElementById('cultivar-tbody').innerHTML = html || '<tr><td colspan="10" class="adm-text-center-gray">データなし</td></tr>';
}

document.getElementById('cultivar-search').addEventListener('input', renderCultivarTable);
document.getElementById('cultivar-genus-filter').addEventListener('change', renderCultivarTable);
document.getElementById('cultivar-state-filter').addEventListener('change', renderCultivarTable);
document.querySelectorAll('.rec-tab').forEach(function(tab) {
  tab.addEventListener('click', function() {
    document.querySelectorAll('.rec-tab').forEach(function(t) { t.classList.toggle('active', t === tab); });
    var which = tab.getAttribute('data-rec-tab');
    document.getElementById('rec-list-content').classList.toggle('d-none', which !== 'list');
    document.getElementById('rec-origins-content').classList.toggle('d-none', which !== 'origins');
    if (which === 'origins') { loadOrigins(); if (window.loadOriginHistory) window.loadOriginHistory({ host: document.getElementById('origin-history-card'), limit: 20, open: true }); }
  });
});
document.getElementById('btn-refresh-cultivars').addEventListener('click', function() {
  loadAllCultivars();
  toast('データを更新しました');
});

function editCultivar(id) {
  var c = allCultivars.find(function(x) { return x.id === id; });
  if (!c) return;
  var isSeedling = c.type === 'seedling';
  // Extract formula from origins if exists
  var formula = null;
  if (c.origins) {
    c.origins.forEach(function(o) { if (o && o._type === 'formula') formula = o.formula; });
  }
  var html = '<h2>品種を編集</h2>';
  html += '<label>品種名</label><input type="text" id="edit-name" value="' + escapeHtml(c.cultivar_name) + '">';
  html += '<label>属</label><select id="edit-genus">';
  (window._adminGeneraData || []).forEach(function(gObj) {
    html += '<option value="' + gObj.name + '"' + (c.genus === gObj.name ? ' selected' : '') + '>' + gObj.name + '</option>';
  });
  html += '</select>';
  // the kind in two parts (11-25): 原種 / Hybrid / 不明 (or 実生), and Clone as a tick — kept as type + tag parentage:X
  var par = c.type === 'seedling' ? 'seedling' : (window.EntryMeta ? window.EntryMeta.parentage(c) : (c.type === 'hybrid' ? 'hybrid' : c.type === 'species' ? 'species' : 'unknown'));
  html += '<label>区分（何から来た株か）</label><select id="edit-parentage">';
  [['species', '原種'], ['hybrid', 'Hybrid'], ['unknown', '不明'], ['seedling', '実生']].forEach(function(o) {
    html += '<option value="' + o[0] + '"' + (par === o[0] ? ' selected' : '') + '>' + o[1] + '</option>';
  });
  html += '</select>';
  html += '<label style="display:flex;gap:8px;align-items:center;margin-top:var(--space-sm);"><input type="checkbox" id="edit-clone"' + (c.type === 'clone' ? ' checked' : '') + '> 1 株だけの名前（Clone）</label>';
  html += '<p style="font-size:0.8rem;color:var(--color-gray);margin:4px 0 0;">表示は「Hybrid・Clone」のように並びます。不明＝野生か交配か確かめられる出典がない。実生のときは Clone は使いません。</p>';
  if (isSeedling) {
    html += '<hr style="margin:var(--space-md) 0;">';
    html += '<h3 style="font-size:1rem;margin-bottom:var(--space-sm);">交配情報</h3>';
    html += '<label>交配式 (母株)</label><input type="text" id="edit-parentA" value="' + escapeHtml((formula && formula.parentA) || '') + '" placeholder="例: Anthurium crystallinum">';
    html += '<label>交配式 (父株)</label><input type="text" id="edit-parentB" value="' + escapeHtml((formula && formula.parentB) || '') + '" placeholder="例: Anthurium magnificum">';
    html += '<label>作出者</label><input type="text" id="edit-creatorName" value="' + escapeHtml((formula && formula.creatorName) || '') + '" placeholder="作出者名">';
    html += '<label>播種日</label><input type="text" id="edit-sowingDate" value="' + escapeHtml((formula && formula.sowingDate) || '') + '" placeholder="例: 2025-01">';
    html += '<hr style="margin:var(--space-md) 0;">';
    html += '<h3 style="font-size:1rem;margin-bottom:var(--space-sm);">親株画像</h3>';
    html += '<label>母株 (Mother) 画像</label>';
    if (formula && formula.motherPhoto) {
      html += '<div id="edit-mother-preview" style="margin-bottom:var(--space-sm);">' + imgTag(formula.motherPhoto, 'adm-img-thumb') + (/^pv:/.test(formula.motherPhoto) ? ' <span class="photo-flag">非公開</span>' : '') + '</div>';
    } else {
      html += '<div id="edit-mother-preview" style="margin-bottom:var(--space-sm);color:var(--color-gray);font-size:0.85rem;">未設定</div>';
    }
    html += '<input type="file" id="edit-mother-photo" accept="image/jpeg,image/png,image/webp" style="margin-bottom:var(--space-md);">';
    html += '<label>父株 (Father) 画像</label>';
    if (formula && formula.fatherPhoto) {
      html += '<div id="edit-father-preview" style="margin-bottom:var(--space-sm);">' + imgTag(formula.fatherPhoto, 'adm-img-thumb') + (/^pv:/.test(formula.fatherPhoto) ? ' <span class="photo-flag">非公開</span>' : '') + '</div>';
    } else {
      html += '<div id="edit-father-preview" style="margin-bottom:var(--space-sm);color:var(--color-gray);font-size:0.85rem;">未設定</div>';
    }
    html += '<input type="file" id="edit-father-photo" accept="image/jpeg,image/png,image/webp" style="margin-bottom:var(--space-md);">';
  }
  html += '<div class="modal-actions">';
  html += '<button class="btn btn-outline" data-act="closeModal">キャンセル</button>';
  html += '<button class="btn btn-primary" ' + admAct('saveCultivar', [id]) + '>保存</button>';
  html += '</div>';
  showModal(html);
  fillPrivateImages(document.getElementById('modal-content'));
}

async function saveCultivar(id) {
  var name = document.getElementById('edit-name').value.trim();
  var genus = document.getElementById('edit-genus').value;
  var parSel = document.getElementById('edit-parentage').value, isClone = document.getElementById('edit-clone').checked;
  var type = parSel === 'seedling' ? 'seedling' : isClone ? 'clone' : (parSel === 'species' ? 'species' : 'hybrid');
  if (!name) { toast('品種名を入力してください'); return; }

  // Handle seedling formula fields and parent photo uploads
  var c = allCultivars.find(function(x) { return x.id === id; });
  var updatedOrigins = null;
  if (type === 'seedling' && c) {
    var parentAInput = document.getElementById('edit-parentA');
    var parentBInput = document.getElementById('edit-parentB');
    var creatorNameInput = document.getElementById('edit-creatorName');
    var sowingDateInput = document.getElementById('edit-sowingDate');
    var motherInput = document.getElementById('edit-mother-photo');
    var fatherInput = document.getElementById('edit-father-photo');
    var motherFile = motherInput && motherInput.files[0];
    var fatherFile = fatherInput && fatherInput.files[0];

    var parentA = parentAInput ? parentAInput.value.trim() : '';
    var parentB = parentBInput ? parentBInput.value.trim() : '';
    var creatorName = creatorNameInput ? creatorNameInput.value.trim() : '';
    var sowingDate = sowingDateInput ? sowingDateInput.value.trim() : '';

    // Always update formula fields if any seedling field is present
    var origins = c.origins ? c.origins.slice() : [];
    var formulaIdx = -1;
    var formula = null;
    origins.forEach(function(o, i) { if (o && o._type === 'formula') { formula = o.formula; formulaIdx = i; } });
    if (!formula) formula = {};

    // Update formula text fields
    if (parentA) formula.parentA = parentA; else delete formula.parentA;
    if (parentB) formula.parentB = parentB; else delete formula.parentB;
    if (creatorName) formula.creatorName = creatorName; else delete formula.creatorName;
    if (sowingDate) formula.sowingDate = sowingDate; else delete formula.sowingDate;

    var needsOriginUpdate = true;

    if (motherFile || fatherFile) {

      // Upload photos (with compression)
      if (motherFile) {
        var compressed = await compressImage(motherFile);
        var to = parentPhotoTargetFor(c, name, 'mother');
        var res = await sb.storage.from(to.bucket).upload(to.path, compressed, { contentType: 'image/jpeg', upsert: false });
        if (res.error) { toast('母株画像アップロードエラー: ' + res.error.message); return; }
        formula.motherPhoto = to.stored;
      }
      if (fatherFile) {
        var compressed = await compressImage(fatherFile);
        var to = parentPhotoTargetFor(c, name, 'father');
        var res = await sb.storage.from(to.bucket).upload(to.path, compressed, { contentType: 'image/jpeg', upsert: false });
        if (res.error) { toast('父株画像アップロードエラー: ' + res.error.message); return; }
        formula.fatherPhoto = to.stored;
      }

      // Update formula in origins
      if (formulaIdx >= 0) {
        origins[formulaIdx].formula = formula;
      } else {
        origins.push({ _type: 'formula', formula: formula });
      }
      updatedOrigins = origins;
    } else if (needsOriginUpdate) {
      // No photo changes but formula text fields changed
      if (formulaIdx >= 0) {
        origins[formulaIdx].formula = formula;
      } else {
        origins.push({ _type: 'formula', formula: formula });
      }
      updatedOrigins = origins;
    }
  }

  var updateData = {
    cultivar_name: name, genus: genus, type: type, updated_at: new Date().toISOString()
  };
  // the parentage tag goes on Hybrid and Clone rows only; the other tags stay as they are
  var keptTags = ((c && c.tags) || []).filter(function(t) { return !/^parentage:/.test(t); });
  if (type === 'hybrid' || type === 'clone') keptTags.push('parentage:' + parSel);
  updateData.tags = keptTags.length ? keptTags : null;
  if (updatedOrigins) updateData.origins = updatedOrigins;

  var result = await sb.from('cultivars').update(updateData).eq('id', id);

  if (result.error) { toast('更新エラー: ' + result.error.message); return; }
  closeModal();
  toast('品種を更新しました');
  loadAllCultivars();
  loadDashboard();
}

// the whole entry goes: its photo rows and files, its parent photos, then the row (admin-entry.js does the work)
async function deleteCultivar(id, name) {
  var c = allCultivars.find(function(x) { return x.id === id; });
  if (!c) return false;
  var n = photosOf(c).length;
  // 12-19: plant pages of this name stay (with their own photos); their 図鑑 photos go with the entry
  var plantN = window.plantCountOfEntry ? await window.plantCountOfEntry(id) : 0;
  var plantLine = plantN ? '\n\nこの名前の株ページが ' + plantN + ' 件あります。株ページと株だけの写真は残りますが、図鑑の記録へのつながりと、図鑑にも載せた写真は株ページから消えます。' : '';
  if (!confirm('「' + name + '」を記録ごと削除しますか？\n由来・写真 ' + n + ' 枚・親株の写真もすべて消え、取り消せません。' + plantLine)) return false;
  var res = await window.deleteCultivarFully(c);
  if (!res.ok) { toast('削除エラー: ' + res.error); return false; }
  toast('「' + name + '」を削除しました' + (res.fileErrors ? '（ファイル ' + res.fileErrors + ' 件は消せませんでした）' : ''));
  await loadAllCultivars();
  if (window.refreshInbox) window.refreshInbox();
  return true;
}

async function reresearchCultivar(id) {
  var c = allCultivars.find(function(x) { return x.id === id; });
  if (!c) return;
  var actionLabel = 'AI調査';
  if (!confirm('「' + c.cultivar_name + '」の' + actionLabel + 'を実行しますか？\nAIが新しい記録を1件足します。前の記録はそのまま残ります。\n（Web検索を行うため30〜90秒かかります）')) return;

  // Show progress on the button — the research takes 30-90s with web search
  var btns = document.querySelectorAll('[id="rr-btn-' + id + '"]');
  btns.forEach(function(b) { b.disabled = true; b.textContent = '調査中…'; });
  toast(actionLabel + 'を開始しました（30〜90秒お待ちください）');
  // the AI researches the name and adds one record of its own; nobody's words are sent (由来モデル 11-30)
  var payload = { cultivar_id: c.id, cultivar_name: c.cultivar_name, genus: c.genus, type: c.type };
  try {
    var session = (await sb.auth.getSession()).data.session;
    var token = session ? session.access_token : SUPABASE_ANON_KEY;
    var res = await fetch(SUPABASE_URL + '/functions/v1/research-origin', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'Authorization': 'Bearer ' + token },
      body: JSON.stringify(payload)
    });
    var data = await res.json();
    if (data.success) {
      toast('✅ ' + actionLabel + '完了: ' + (data.origins_count || 0) + '件の由来を更新しました');
    } else {
      toast('リサーチ失敗: ' + (data.error || 'Unknown'));
    }
  } catch (e) {
    toast('エラー: ' + e.message);
  }
  btns.forEach(function(b) { b.disabled = false; b.textContent = 'AI再調査'; });
  await loadAllCultivars();
  loadDashboard();
}

// ========================================
// ORIGIN MANAGEMENT
// ========================================
function populateOriginSelect() {
  var sel = document.getElementById('origin-cultivar-select');
  var prev = sel.value; // keep the admin's current filter across data reloads
  var html = '<option value="">すべての品種</option>';
  allCultivars.forEach(function(c) {
    var cnt = (c.origins || []).length;
    html += '<option value="' + c.id + '">' + escapeHtml(c.cultivar_name) + ' (' + cnt + '件)</option>';
  });
  sel.innerHTML = html;
  if (prev && sel.querySelector('option[value="' + prev + '"]')) sel.value = prev;
}

document.getElementById('origin-cultivar-select').addEventListener('change', loadOrigins);
document.getElementById('origin-type-filter').addEventListener('change', loadOrigins);
document.getElementById('origin-search').addEventListener('input', loadOrigins);

function originTypeBadge(t, structured) {
  var clsMap = { species: 'badge--species', clone: 'badge--clone', hybrid: 'badge--hybrid', seedling: 'badge--seedling' };
  var txtMap = { species: '原種', clone: 'Clone', hybrid: 'Hybrid', seedling: 'Seedling' };
  var cls = clsMap[t] || '';
  var label = txtMap[t] || t || '?';
  if (t === 'species' && structured && structured.species_subcategory && structured.species_subcategory !== 'species') {
    var subMap = { sp: 'sp.', ssp: 'ssp.', cf: 'cf.', aff: 'aff.' };
    label += ' (' + (subMap[structured.species_subcategory] || structured.species_subcategory) + ')';
  }
  return '<span class="badge ' + cls + ' badge--type-sm">' + escapeHtml(label) + '</span>';
}

function structuredSummaryHtml(s, cType, origin) {
  var body = origin ? origin.body : '';
  var parts = [];
  // Show formula from _type=formula origins
  if (origin && origin._type === 'formula' && origin.formula) {
    var f = origin.formula;
    parts.push('<b>交配式:</b> ' + escapeHtml((f.parentA || '?') + ' × ' + (f.parentB || '?')));
    if (f.motherPhoto) parts.push('<b>母株画像:</b> あり');
    if (f.fatherPhoto) parts.push('<b>父株画像:</b> あり');
    return parts.join('<br>');
  }
  if (s) {
    if (cType === 'species') {
      if (s.species_subcategory && s.species_subcategory !== 'species') {
        var subLabels = { sp: 'sp.', ssp: 'ssp.', cf: 'cf.', aff: 'aff.' };
        parts.push('<b>分類:</b> ' + escapeHtml(subLabels[s.species_subcategory] || s.species_subcategory));
      }
      if (s.author_name) parts.push('<b>発表者:</b> ' + escapeHtml(s.author_name));
      if (s.publication_year) parts.push('<b>発表年:</b> ' + escapeHtml(s.publication_year));
      if (s.collector) parts.push('<b>発見者:</b> ' + escapeHtml(s.collector));
      if (s.collection_year) parts.push('<b>採取年:</b> ' + escapeHtml(s.collection_year));
      if (s.type_locality) parts.push('<b>採取地:</b> ' + escapeHtml(s.type_locality));
      if (s.known_habitats) parts.push('<b>生息地:</b> ' + escapeHtml(s.known_habitats));
    } else if (cType === 'clone') {
      if (s.namer) parts.push('<b>命名者:</b> ' + escapeHtml(s.namer));
      if (s.naming_year) parts.push('<b>命名年:</b> ' + escapeHtml(s.naming_year));
      if (s.formula) parts.push('<b>交配式:</b> ' + escapeHtml((s.formula.parentA || '?') + ' × ' + (s.formula.parentB || '?')));
    } else if (cType === 'hybrid') {
      if (s.breeder) parts.push('<b>作出者:</b> ' + escapeHtml(s.breeder));
      if (s.naming_year) parts.push('<b>命名年:</b> ' + escapeHtml(s.naming_year));
      if (s.formula) parts.push('<b>交配式:</b> ' + escapeHtml((s.formula.parentA || '?') + ' × ' + (s.formula.parentB || '?')));
    } else if (cType === 'seedling') {
      if (s.breeder) parts.push('<b>作出者:</b> ' + escapeHtml(s.breeder));
      if (s.sowing_date) parts.push('<b>播種日:</b> ' + escapeHtml(s.sowing_date));
      if (s.formula) parts.push('<b>交配式:</b> ' + escapeHtml((s.formula.parentA || '?') + ' × ' + (s.formula.parentB || '?')));
    }
    if (s.notes) {
      parts.push('<b>補足:</b> ' + escapeHtml(s.notes));
    }
    if (s.citation_links && s.citation_links.length) {
      parts.push('<b>引用:</b> ' + s.citation_links.length + '件');
    }
  }
  if (!parts.length && body) {
    return '<span style="color:#666;">' + escapeHtml(body) + '</span>';
  }
  if (!parts.length) return '<span style="color:#999;">データ未入力</span>';
  return parts.join('<br>');
}

function loadOrigins() {
  var filterId = parseInt(document.getElementById('origin-cultivar-select').value) || 0;
  var filterType = document.getElementById('origin-type-filter').value;
  var search = (document.getElementById('origin-search').value || '').toLowerCase();

  var targets = allCultivars.filter(function(c) {
    if (filterId && c.id !== filterId) return false;
    if (filterType && (c.type || 'species') !== filterType) return false;
    if (search) {
      var match = (c.cultivar_name || '').toLowerCase().indexOf(search) >= 0
        || (c.genus || '').toLowerCase().indexOf(search) >= 0
        || (c.origins || []).some(function(o) {
          var s = o.structured || {};
          return (o.body || '').toLowerCase().indexOf(search) >= 0
            || (o.source_name || '').toLowerCase().indexOf(search) >= 0
            || (s.author_name || '').toLowerCase().indexOf(search) >= 0
            || (s.breeder || '').toLowerCase().indexOf(search) >= 0
            || (s.namer || '').toLowerCase().indexOf(search) >= 0
            || (s.collector || '').toLowerCase().indexOf(search) >= 0;
        });
      if (!match) return false;
    }
    return true;
  });

  document.getElementById('origins-list').innerHTML = originsTableHtml(targets);
}

// the origins of the given entries as one table (the 由来で探す tab and an entry's own page)
function originsTableHtml(targets) {
  if (!targets.length) return '<p style="color:var(--color-gray);margin-top:var(--space-md);">由来データなし</p>';
  var totalOrigins = targets.reduce(function(s, c) { return s + (c.origins || []).length; }, 0);
  var html = '<p style="color:var(--color-gray);font-size:var(--font-size-sm);margin:var(--space-sm) 0;">' + targets.length + ' 品種 / ' + totalOrigins + ' 件の由来</p>';
  html += '<div style="overflow-x:auto;-webkit-overflow-scrolling:touch;"><table class="data-table" style="margin-top:var(--space-sm);min-width:1000px;">';
  html += '<colgroup><col style="width:180px"><col style="width:30px"><col style="width:70px"><col style="width:100px"><col style="width:80px"><col style="width:340px"><col style="width:70px"><col style="width:100px"></colgroup>';
  html += '<thead><tr><th>品種</th><th>#</th><th>タイプ</th><th>ソース</th><th>信頼度</th><th>構造化データ</th><th>著者</th><th>投票</th></tr></thead><tbody>';

  targets.forEach(function(c) {
    var cType = c.type || 'species';
    var origins = c.origins || [];
    if (origins.length === 0) {
      html += '<tr>';
      html += '<td style="max-width:150px;font-size:var(--font-size-sm);vertical-align:top;border-right:2px solid var(--color-lighter);word-break:break-word;">';
      html += '<span style="font-weight:600;">' + escapeHtml(c.cultivar_name) + '</span>';
      html += '<div style="display:flex;gap:3px;margin-top:4px;flex-wrap:wrap;">';
      html += '<button class="btn btn-outline btn-sm" style="font-size:0.65rem;" ' + admAct('reresearchCultivar', [c.id]) + ' id="rr-btn-' + c.id + '">AI再調査</button>';
      html += '</div>';
      html += '</td>';
      html += '<td colspan="7" style="color:var(--color-gray);font-size:var(--font-size-sm);">由来データなし</td>';
      html += '</tr>';
    }
    origins.forEach(function(o, i) {
      var authorLabel;
      if (o.source_type === 'ipni_powo') {
        authorLabel = '<span class="badge badge--species badge--type-sm">&#x1F4DA; IPNI/Kew</span>';
      } else if (o.source_type === 'user_verified') {
        authorLabel = '<span class="badge badge--clone badge--type-sm">&#x2705; 旧AI検証</span>';
      } else if (o.author && o.author.isAI) {
        authorLabel = '<span class="badge badge--hybrid badge--type-sm">&#x1F916; AI</span>';
      } else {
        authorLabel = '<span class="badge badge--seedling badge--type-sm">&#x1F464; User</span>';
      }
      var trustPct = Math.max(0, Math.min(100, parseInt(o.trust, 10) || 0));
      var tColor = trustColor(trustPct);
      var s = o.structured || {};
      var oType = s.origin_type || cType;

      html += '<tr>';
      html += '<td style="max-width:150px;font-size:var(--font-size-sm);vertical-align:top;border-right:2px solid var(--color-lighter);word-break:break-word;">';
      if (i === 0) {
        html += '<span style="font-weight:600;">' + escapeHtml(c.cultivar_name) + '</span>';
      }
      html += '<div style="display:flex;gap:3px;margin-top:' + (i === 0 ? '4px' : '0') + ';flex-wrap:wrap;">';
      if (i === 0) {
        html += '<button class="btn btn-outline btn-sm" style="font-size:0.65rem;" ' + admAct('reresearchCultivar', [c.id]) + ' id="rr-btn-' + c.id + '">AI再調査</button>';
      }
      html += '<button class="btn btn-outline btn-sm" style="font-size:0.65rem;" ' + admAct('editOrigin', [c.id, i]) + '>編集</button>';
      html += '<button class="btn btn-danger btn-sm" style="font-size:0.65rem;" ' + admAct('deleteOrigin', [c.id, i]) + '>削除</button>';
      html += '</div>';
      html += '</td>';
      html += '<td>' + (i + 1) + '</td>';
      html += '<td>' + originTypeBadge(oType, o.structured) + '</td>';
      html += '<td style="font-size:var(--font-size-xs);">' + tierBadge(o.source_tier) + ' ' + escapeHtml(o.source_name || '-') + '</td>';
      html += '<td>';
      html += '<div class="trust-bar"><div class="trust-fill" style="width:' + trustPct + '%;background:' + tColor + ';"></div></div> ';
      html += trustPct + '%';
      html += '</td>';
      html += '<td style="font-size:var(--font-size-xs);line-height:1.5;">' + structuredSummaryHtml(s, oType, o) + '</td>';
      html += '<td>' + authorLabel + '</td>';
      var votes = o.votes || { agree: 0, disagree: 0 };
      html += '<td><div class="vote-group">';
      html += '<span class="vote-btn"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M7 10v12"/><path d="M15 5.88L14 10h5.83a2 2 0 0 1 1.92 2.56l-2.33 8A2 2 0 0 1 17.5 22H4a2 2 0 0 1-2-2v-8a2 2 0 0 1 2-2h2.76a2 2 0 0 0 1.79-1.11L12 2a3.13 3.13 0 0 1 3 3.88z"/></svg><span class="vote-btn__badge">' + (votes.agree || 0) + '</span></span>';
      html += '<span class="vote-btn"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M17 14V2"/><path d="M9 18.12L10 14H4.17a2 2 0 0 1-1.92-2.56l2.33-8A2 2 0 0 1 6.5 2H20a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2h-2.76a2 2 0 0 0-1.79 1.11L12 22a3.13 3.13 0 0 1-3-3.88z"/></svg><span class="vote-btn__badge">' + (votes.disagree || 0) + '</span></span>';
      html += '</div></td>';
      html += '</tr>';
    });
  });

  html += '</tbody></table></div>';
  return html;
}

function editOrigin(cultivarId, originIndex) {
  var c = allCultivars.find(function(x) { return x.id === cultivarId; });
  if (!c) return;
  var o = c.origins[originIndex];
  if (!o) return;
  var s = o.structured || {};
  var cType = c.type || 'species';

  var html = '<h2 style="margin-bottom:4px;">由来を編集 (#' + (originIndex + 1) + ')</h2>';
  html += '<div style="margin-bottom:12px;">' + originTypeBadge(cType, s) + ' <span style="font-size:0.85rem;color:#666;">' + escapeHtml(c.cultivar_name) + '</span></div>';

  // Structured fields by type
  html += '<div style="border:1px solid #ddd;border-radius:8px;padding:12px;margin-bottom:12px;background:#f9f9f9;">';

  if (cType === 'species') {
    html += '<h3 style="font-size:0.85rem;margin-bottom:8px;color:#1B4332;">記載情報</h3>';
    html += '<div class="adm-grid-2col">';
    html += '<div><label>発表者 (Author)</label><input type="text" id="edit-s-author-name" value="' + escapeHtml(s.author_name || '') + '" placeholder="例: Engl."></div>';
    html += '<div><label>発表年</label><input type="number" id="edit-s-publication-year" value="' + (s.publication_year || '') + '" placeholder="例: 1898"></div>';
    html += '</div>';
    html += '<h3 style="font-size:0.85rem;margin:12px 0 8px;color:#1B4332;">採取情報</h3>';
    html += '<div class="adm-grid-2col">';
    html += '<div><label>発見者 (Collector)</label><input type="text" id="edit-s-collector" value="' + escapeHtml(s.collector || '') + '"></div>';
    html += '<div><label>採取年</label><input type="number" id="edit-s-collection-year" value="' + (s.collection_year || '') + '"></div>';
    html += '</div>';
    html += '<label>採取地 (Type locality)</label><input type="text" id="edit-s-type-locality" value="' + escapeHtml(s.type_locality || '') + '">';
    html += '<label>生息地</label><textarea id="edit-s-known-habitats" rows="2">' + escapeHtml(s.known_habitats || '') + '</textarea>';
  } else if (cType === 'clone') {
    html += '<h3 style="font-size:0.85rem;margin-bottom:8px;color:#4A235A;">命名情報</h3>';
    html += '<div class="adm-grid-2col">';
    html += '<div><label>命名者</label><input type="text" id="edit-s-namer" value="' + escapeHtml(s.namer || '') + '"></div>';
    html += '<div><label>命名年</label><input type="number" id="edit-s-naming-year" value="' + (s.naming_year || '') + '"></div>';
    html += '</div>';
    var sf = s.formula || {};
    html += '<h3 style="font-size:0.85rem;margin:12px 0 8px;color:#4A235A;">交配式</h3>';
    html += '<div class="adm-grid-3col">';
    html += '<div><label>Parent A</label><input type="text" id="edit-s-parentA" value="' + escapeHtml(sf.parentA || '') + '"></div>';
    html += '<span class="adm-section-title">×</span>';
    html += '<div><label>Parent B</label><input type="text" id="edit-s-parentB" value="' + escapeHtml(sf.parentB || '') + '"></div>';
    html += '</div>';
  } else if (cType === 'hybrid') {
    html += '<h3 style="font-size:0.85rem;margin-bottom:8px;color:#7B2D26;">作出情報</h3>';
    html += '<div class="adm-grid-2col">';
    html += '<div><label>作出者 / ナーセリー</label><input type="text" id="edit-s-breeder" value="' + escapeHtml(s.breeder || '') + '"></div>';
    html += '<div><label>命名年</label><input type="number" id="edit-s-naming-year" value="' + (s.naming_year || '') + '"></div>';
    html += '</div>';
    var sf = s.formula || {};
    html += '<h3 style="font-size:0.85rem;margin:12px 0 8px;color:#7B2D26;">交配式</h3>';
    html += '<div class="adm-grid-3col">';
    html += '<div><label>Parent A</label><input type="text" id="edit-s-parentA" value="' + escapeHtml(sf.parentA || '') + '"></div>';
    html += '<span class="adm-section-title">×</span>';
    html += '<div><label>Parent B</label><input type="text" id="edit-s-parentB" value="' + escapeHtml(sf.parentB || '') + '"></div>';
    html += '</div>';
  } else if (cType === 'seedling') {
    html += '<h3 style="font-size:0.85rem;margin-bottom:8px;color:#1A5276;">作出情報</h3>';
    html += '<div class="adm-grid-2col">';
    html += '<div><label>作出者</label><input type="text" id="edit-s-breeder" value="' + escapeHtml(s.breeder || '') + '"></div>';
    html += '<div><label>播種日</label><input type="date" id="edit-s-sowing-date" value="' + escapeHtml(s.sowing_date || '') + '"></div>';
    html += '</div>';
    var sf = s.formula || {};
    html += '<h3 style="font-size:0.85rem;margin:12px 0 8px;color:#1A5276;">交配式</h3>';
    html += '<div class="adm-grid-3col">';
    html += '<div><label>Parent A</label><input type="text" id="edit-s-parentA" value="' + escapeHtml(sf.parentA || '') + '"></div>';
    html += '<span class="adm-section-title">×</span>';
    html += '<div><label>Parent B</label><input type="text" id="edit-s-parentB" value="' + escapeHtml(sf.parentB || '') + '"></div>';
    html += '</div>';
  }

  html += '<hr style="margin:12px 0;border:none;border-top:1px solid #ddd;">';
  html += '<label>補足欄 (notes)</label><textarea id="edit-s-notes" rows="3">' + escapeHtml(s.notes || '') + '</textarea>';

  var citationLinks = (s.citation_links || []).map(function(l) { return typeof l === 'string' ? l : l.url; }).join('\n');
  html += '<label>引用リンク (1行1URL)</label><textarea id="edit-s-citations" rows="3" style="font-family:monospace;font-size:0.8rem;">' + escapeHtml(citationLinks) + '</textarea>';
  html += '</div>';

  // Legacy fields
  html += '<details style="margin-bottom:12px;"><summary style="cursor:pointer;font-size:0.85rem;color:#666;">レガシーフィールド</summary>';
  html += '<label>本文（日本語）</label><textarea id="edit-body">' + escapeHtml(o.body || '') + '</textarea>';
  html += '<label>本文（英語）</label><textarea id="edit-body-en">' + escapeHtml(o.body_en || '') + '</textarea>';
  html += '<label>信頼度 (0-100)</label><input type="number" id="edit-trust" min="0" max="100" value="' + (o.trust || 0) + '">';
  html += '<label>ソース名</label><input type="text" id="edit-source-name" value="' + escapeHtml(o.source_name || '') + '">';
  html += '<label>ソースURL</label><input type="text" id="edit-source-url" value="' + escapeHtml(o.source_url || '') + '">';
  html += '<label>ソースTier</label><select id="edit-source-tier">';
  ['S', 'A', 'B', 'C', 'D'].forEach(function(t) {
    html += '<option value="' + t + '"' + (o.source_tier === t ? ' selected' : '') + '>' + t + '</option>';
  });
  html += '</select>';
  html += '<label>発見者/作出者</label><input type="text" id="edit-discoverer" value="' + escapeHtml(o.discoverer_or_breeder || '') + '">';
  html += '<label>発見年</label><input type="number" id="edit-year" value="' + (o.discovery_year || '') + '">';
  html += '<label>自生地域</label><input type="text" id="edit-region" value="' + escapeHtml(o.native_region || '') + '">';
  var sourcesJson = JSON.stringify(o.sources || []);
  html += '<label>リンク一覧 (JSON)</label><textarea id="edit-sources" style="font-family:var(--font-mono);font-size:var(--font-size-xs);">' + escapeHtml(sourcesJson) + '</textarea>';
  html += '</details>';

  html += '<div class="modal-actions">';
  html += '<button class="btn btn-outline" data-act="closeModal">キャンセル</button>';
  html += '<button class="btn btn-primary" ' + admAct('saveOrigin', [cultivarId, originIndex]) + '>保存</button>';
  html += '</div>';
  showModal(html);
}

async function saveOrigin(cultivarId, originIndex) {
  var c = allCultivars.find(function(x) { return x.id === cultivarId; });
  if (!c) return;
  var origins = JSON.parse(JSON.stringify(c.origins || []));
  var o = origins[originIndex];
  if (!o) return;
  var cType = c.type || 'species';

  // Save structured data
  var s = o.structured || { origin_type: cType };
  s.origin_type = cType;

  if (cType === 'species') {
    var v;
    v = document.getElementById('edit-s-author-name'); if (v) s.author_name = v.value.trim();
    v = document.getElementById('edit-s-publication-year'); if (v) s.publication_year = parseInt(v.value) || null;
    v = document.getElementById('edit-s-collector'); if (v) s.collector = v.value.trim();
    v = document.getElementById('edit-s-collection-year'); if (v) s.collection_year = parseInt(v.value) || null;
    v = document.getElementById('edit-s-type-locality'); if (v) s.type_locality = v.value.trim();
    v = document.getElementById('edit-s-known-habitats'); if (v) s.known_habitats = v.value.trim();
  } else if (cType === 'clone') {
    var v;
    v = document.getElementById('edit-s-namer'); if (v) s.namer = v.value.trim();
    v = document.getElementById('edit-s-naming-year'); if (v) s.naming_year = parseInt(v.value) || null;
    var pA = document.getElementById('edit-s-parentA'), pB = document.getElementById('edit-s-parentB');
    if (pA && pB && (pA.value.trim() || pB.value.trim())) {
      s.formula = { parentA: pA.value.trim(), parentB: pB.value.trim() };
    }
  } else if (cType === 'hybrid') {
    var v;
    v = document.getElementById('edit-s-breeder'); if (v) s.breeder = v.value.trim();
    v = document.getElementById('edit-s-naming-year'); if (v) s.naming_year = parseInt(v.value) || null;
    var pA = document.getElementById('edit-s-parentA'), pB = document.getElementById('edit-s-parentB');
    if (pA && pB && (pA.value.trim() || pB.value.trim())) {
      s.formula = { parentA: pA.value.trim(), parentB: pB.value.trim() };
    }
  } else if (cType === 'seedling') {
    var v;
    v = document.getElementById('edit-s-breeder'); if (v) s.breeder = v.value.trim();
    v = document.getElementById('edit-s-sowing-date'); if (v) s.sowing_date = v.value;
    var pA = document.getElementById('edit-s-parentA'), pB = document.getElementById('edit-s-parentB');
    if (pA && pB && (pA.value.trim() || pB.value.trim())) {
      s.formula = { parentA: pA.value.trim(), parentB: pB.value.trim() };
    }
  }

  var notesEl = document.getElementById('edit-s-notes');
  if (notesEl) s.notes = notesEl.value.trim();

  var citationsEl = document.getElementById('edit-s-citations');
  if (citationsEl) {
    s.citation_links = citationsEl.value.split('\n').filter(function(u) { return u.trim(); }).map(function(u) { return { url: u.trim() }; });
  }

  o.structured = s;

  // Legacy fields
  o.body = document.getElementById('edit-body').value;
  o.body_en = document.getElementById('edit-body-en').value;
  o.trust = parseInt(document.getElementById('edit-trust').value) || 0;
  o.trustClass = o.trust >= 70 ? 'trust--high' : (o.trust >= 40 ? 'trust--mid' : 'trust--low');
  o.source_name = document.getElementById('edit-source-name').value;
  o.source_url = document.getElementById('edit-source-url').value;
  o.source_tier = document.getElementById('edit-source-tier').value;
  o.discoverer_or_breeder = document.getElementById('edit-discoverer').value;
  o.discovery_year = parseInt(document.getElementById('edit-year').value) || null;
  o.native_region = document.getElementById('edit-region').value;

  try {
    var sourcesStr = document.getElementById('edit-sources').value;
    o.sources = JSON.parse(sourcesStr);
  } catch (e) { /* keep existing */ }

  var result = await sb.from('cultivars').update({
    origins: origins, updated_at: new Date().toISOString()
  }).eq('id', cultivarId);

  if (result.error) { toast('更新エラー: ' + result.error.message); return; }
  closeModal();
  toast('由来を更新しました');
  await loadAllCultivars();
  loadOrigins();
}

async function deleteOrigin(cultivarId, originIndex) {
  var c = allCultivars.find(function(x) { return x.id === cultivarId; });
  if (!c) return;
  var o = c.origins[originIndex];
  var bodyPreview = (o.body || '').substring(0, 40);
  if (!confirm('由来 #' + (originIndex + 1) + '「' + bodyPreview + '...」を削除しますか？')) return;

  var origins = JSON.parse(JSON.stringify(c.origins || []));
  origins.splice(originIndex, 1);

  var result = await sb.from('cultivars').update({
    origins: origins, updated_at: new Date().toISOString()
  }).eq('id', cultivarId);

  if (result.error) { toast('削除エラー: ' + result.error.message); return; }
  toast('由来を削除しました');
  await loadAllCultivars();
  loadOrigins();
  loadDashboard();
}

// ========================================
// EXPORT
// ========================================
document.getElementById('btn-export').addEventListener('click', async function() {
  var result = await sb.from('cultivars').select('*').order('id');
  if (result.error) { toast('エクスポートエラー'); return; }

  var blob = new Blob([JSON.stringify(result.data, null, 2)], { type: 'application/json' });
  var url = URL.createObjectURL(blob);
  var a = document.createElement('a');
  a.href = url;
  a.download = 'plants-story-export-' + new Date().toISOString().slice(0, 10) + '.json';
  a.click();
  URL.revokeObjectURL(url);
  toast('エクスポート完了');
});

// ========================================
// BULK IMAGE COMPRESSION
// ========================================
document.getElementById('btn-bulk-compress').addEventListener('click', async function() {
  var btn = this;
  var target = document.getElementById('compress-target').value;
  var progressEl = document.getElementById('compress-progress');
  var fillEl = document.getElementById('compress-progress-fill');
  var textEl = document.getElementById('compress-progress-text');
  var logEl = document.getElementById('compress-log');

  btn.disabled = true;
  progressEl.classList.remove('hidden');
  fillEl.style.width = '0%';
  logEl.innerHTML = '';
  var stats = { total: 0, compressed: 0, skipped: 0, error: 0, savedBytes: 0 };

  function log(msg) {
    logEl.innerHTML += msg + '<br>';
    logEl.scrollTop = logEl.scrollHeight;
  }

  // Collect image list
  var images = [];
  if (target === 'gallery' || target === 'all') {
    var res = await sb.from('cultivar_images').select('id, storage_path, cultivar_name');
    if (res.data) images = images.concat(res.data.map(function(r) { return { type: 'gallery', id: r.id, path: r.storage_path, name: r.cultivar_name }; }));
  }
  if (target === 'parent' || target === 'all') {
    var res2 = await sb.from('cultivars').select('id, cultivar_name, origins');
    if (res2.data) {
      res2.data.forEach(function(c) {
        if (!c.origins) return;
        c.origins.forEach(function(o) {
          if (o && o._type === 'formula' && o.formula) {
            if (o.formula.motherPhoto) images.push({ type: 'parent', cultivarId: c.id, path: o.formula.motherPhoto, name: c.cultivar_name, role: 'mother', origins: c.origins });
            if (o.formula.fatherPhoto) images.push({ type: 'parent', cultivarId: c.id, path: o.formula.fatherPhoto, name: c.cultivar_name, role: 'father', origins: c.origins });
          }
        });
      });
    }
  }

  stats.total = images.length;
  log('対象画像: ' + stats.total + '件');
  if (stats.total === 0) {
    textEl.textContent = '対象画像がありません';
    btn.disabled = false;
    return;
  }

  for (var i = 0; i < images.length; i++) {
    var img = images[i];
    var pct = Math.round(((i + 1) / images.length) * 100);
    fillEl.style.width = pct + '%';
    textEl.textContent = (i + 1) + ' / ' + images.length + ' (' + pct + '%)';

    // a private photo (pv:) is not in the public bucket; it is left as it is
    if (/^pv:/.test(img.path || '')) { log('[SKIP] ' + img.name + '（非公開の写真）'); stats.skipped++; continue; }
    try {
      // Download original image
      var publicUrl = SUPABASE_URL + '/storage/v1/object/public/gallery-images/' + img.path;
      var resp = await fetch(publicUrl);
      if (!resp.ok) { log('[ERROR] ' + img.name + ' (' + img.path + '): ダウンロード失敗'); stats.error++; continue; }
      var originalBlob = await resp.blob();
      var originalSize = originalBlob.size;

      // Check dimensions to decide skip
      var shouldSkip = await new Promise(function(resolve) {
        var testImg = new Image();
        testImg.onload = function() {
          var longSide = Math.max(testImg.width, testImg.height);
          // Skip if long side <= 2048 AND size < 500KB
          resolve(longSide <= 2048 && originalSize < 500 * 1024);
        };
        testImg.onerror = function() { resolve(false); };
        testImg.src = URL.createObjectURL(originalBlob);
      });

      if (shouldSkip) {
        log('[SKIP] ' + img.name + ' (' + Math.round(originalSize / 1024) + 'KB, 条件内)');
        stats.skipped++;
        continue;
      }

      // Compress
      var originalFile = new File([originalBlob], img.path.split('/').pop() || 'image.jpg', { type: originalBlob.type });
      var compressed = await compressImage(originalFile);
      var savedKB = Math.round((originalSize - compressed.size) / 1024);

      // Upload (overwrite)
      var upRes = await sb.storage.from('gallery-images').upload(img.path, compressed, { contentType: 'image/jpeg', upsert: true });
      if (upRes.error) { log('[ERROR] ' + img.name + ': アップロード失敗 - ' + upRes.error.message); stats.error++; continue; }

      stats.compressed++;
      stats.savedBytes += (originalSize - compressed.size);
      log('[OK] ' + img.name + ': ' + Math.round(originalSize / 1024) + 'KB → ' + Math.round(compressed.size / 1024) + 'KB (' + (savedKB > 0 ? '-' + savedKB + 'KB' : '+' + Math.abs(savedKB) + 'KB') + ')');
    } catch (e) {
      log('[ERROR] ' + img.name + ': ' + e.message);
      stats.error++;
    }
  }

  var totalSavedMB = (stats.savedBytes / (1024 * 1024)).toFixed(1);
  textEl.textContent = '完了! 圧縮: ' + stats.compressed + ' / スキップ: ' + stats.skipped + ' / エラー: ' + stats.error + ' / 削減: ' + totalSavedMB + 'MB';
  log('--- 完了 ---');
  btn.disabled = false;
});

// ========================================
// IMAGE MANAGEMENT
// ========================================
var allImages = [];
var imageUrlCache = {};   // storage path -> url (signed urls for private photos last an hour)

async function loadImages() {
  var result = await sb.from('cultivar_images').select('*').order('created_at', { ascending: false });
  if (result.error) { toast('画像取得エラー'); return; }
  allImages = result.data || [];
  await loadPeopleNames(allImages.map(function(r) { return r.user_id; }));
  renderImageGrid();
}

// a parent photo's new file (12-13): a 非公開 seedling's goes to its owner's folder in private-images (pv:), where
// the owner and admins read it with a signed url; any other seedling's to the public seedling-parents folder
function parentPhotoTargetFor(c, name, role) {
  var path = 'seedling-parents/' + String(name || '').replace(/[^a-zA-Z0-9]/g, '_') + '/' + role + '_' + Date.now() + '.jpg';
  if (c && c.is_private && c.user_id) return { bucket: 'private-images', path: c.user_id + '/' + path, stored: 'pv:' + c.user_id + '/' + path };
  return { bucket: 'gallery-images', path: path, stored: path };
}
window.parentPhotoTargetFor = parentPhotoTargetFor;

// a photo's address: public photos from gallery-images, private ones (pv:) by a signed url from private-images
function getImageUrl(storagePath) {
  if (/^pv:/.test(storagePath || '')) return imageUrlCache[storagePath] || '';
  return SUPABASE_URL + '/storage/v1/object/public/gallery-images/' + storagePath;
}
window.getImageUrl = getImageUrl;
async function fillPrivateImages(root) {
  var imgs = (root || document).querySelectorAll('img[data-pv-path]');
  for (var i = 0; i < imgs.length; i++) {
    var path = imgs[i].getAttribute('data-pv-path');
    if (!imageUrlCache[path]) {
      var r = await sb.storage.from('private-images').createSignedUrl(path.slice(3), 3600);
      if (r && r.data && r.data.signedUrl) imageUrlCache[path] = r.data.signedUrl;
    }
    if (imageUrlCache[path]) imgs[i].src = imageUrlCache[path];
  }
}
window.fillPrivateImages = fillPrivateImages;
var SPECIMEN_LABEL = { original: 'オリジナル由来', f_seedling: '実生（F 個体）', unknown: '不明' };
function imgTag(path, cls) {
  var pv = /^pv:/.test(path || '');
  return '<img ' + (pv ? 'data-pv-path="' + escapeHtml(path) + '" src=""' : 'src="' + escapeHtml(getImageUrl(path)) + '" loading="lazy"') + ' class="' + (cls || 'adm-img-cover') + '" alt="">';
}
window.imgTag = imgTag;
// one photo as a card: who put it up, the credit and when it was taken, the entry it belongs to
function photoCardHtml(img, opts) {
  opts = opts || {};
  var c = allCultivars.find(function(x) { return (img.cultivar_id && x.id === img.cultivar_id) || x.cultivar_name === img.cultivar_name; });
  var pv = /^pv:/.test(img.storage_path || '');
  var h = '<div class="photo-card" data-photo-id="' + img.id + '">'
    + '<div style="position:relative;">' + imgTag(img.storage_path) + (pv ? '<span class="photo-flag">非公開</span>' : '') + '</div>'
    + '<div class="photo-body">';
  if (!opts.noEntry) {
    h += '<div class="adm-text-truncate" title="' + escapeHtml(img.cultivar_name || '') + '">'
      + (c ? '<a href="#" data-open-entry="' + c.id + '">' + escapeHtml(img.cultivar_name) + '</a>' : escapeHtml(img.cultivar_name || '不明') + ' <span style="color:#a8712e;">（記録なし）</span>') + '</div>';
  }
  h += '<div class="item-meta">投稿: ' + escapeHtml(personName(img.user_id)) + ' · ' + escapeHtml(fmtDate(img.created_at)) + '</div>'
    + '<div class="item-meta">クレジット: ' + (img.credit ? escapeHtml(img.credit) : '<span style="color:#a8712e;">なし</span>')
    + (img.specimen_kind ? ' · ' + escapeHtml(SPECIMEN_LABEL[img.specimen_kind] || img.specimen_kind) : '')
    + (img.taken_on ? ' · 撮影 ' + escapeHtml(img.taken_on) : '') + '</div>'
    + (img.as_official ? '<div class="item-meta">運営として掲載（許可済み）' + (img.credit_instagram ? ' · @' + escapeHtml(img.credit_instagram) : '') + '</div>' : '')
    + '<input type="text" placeholder="補足（日付等）" value="' + escapeHtml(img.caption || '') + '" data-img-field="caption" data-img-id="' + img.id + '" class="adm-input-sm">'
    + '<input type="url" placeholder="リンクURL（https://…）" value="' + escapeHtml(img.link_url || '') + '" data-img-field="link_url" data-img-id="' + img.id + '" class="adm-input-sm">'
    + '<div><button class="btn btn-sm btn-danger" data-delete-image="' + img.id + '">削除</button></div>'
    + '</div></div>';
  return h;
}
window.photoCardHtml = photoCardHtml;

function renderImageGrid() {
  var grid = document.getElementById('image-grid');
  var statsEl = document.getElementById('image-stats');
  var search = (document.getElementById('image-search').value || '').toLowerCase().trim();
  var filter = document.getElementById('image-filter').value;

  var filtered = allImages.filter(function(img) {
    if (search && !((img.cultivar_name || '').toLowerCase().includes(search) || (img.credit || '').toLowerCase().includes(search))) return false;
    if (filter === 'others' && (!img.user_id || img.user_id === OWNER_ID)) return false;
    if (filter === 'private' && !/^pv:/.test(img.storage_path || '')) return false;
    if (filter === 'nocredit' && img.credit) return false;
    return true;
  });

  statsEl.textContent = filtered.length + ' / ' + allImages.length + ' 枚（新しい順）';
  grid.innerHTML = filtered.map(function(img) { return photoCardHtml(img); }).join('') || '<p class="desc-text">該当する写真はありません</p>';
  fillPrivateImages(grid);
}

document.getElementById('btn-refresh-images').addEventListener('click', loadImages);
document.getElementById('image-search').addEventListener('input', renderImageGrid);
document.getElementById('image-filter').addEventListener('change', renderImageGrid);

// a photo row and its file go together; the file is in private-images when the path starts with pv:
async function deletePhotoById(imageId) {
  var r = await sb.from('cultivar_images').select('id, storage_path').eq('id', imageId).limit(1);
  if (r.error) return { ok: false, error: r.error.message };
  var row = (r.data || [])[0];
  if (!row) return { ok: true, gone: true };
  return window.deletePhotoFully(row);
}
window.deletePhotoById = deletePhotoById;

// delete and caption edits work on any photo card on any page (photos, an entry, new posts, reports)
document.addEventListener('click', async function(e) {
  var btn = e.target.closest && e.target.closest('[data-delete-image]');
  if (!btn) return;
  var imageId = btn.getAttribute('data-delete-image');
  // 12-19: a photo can also be on its owner's plant page (株ページ); say so before it goes from there too
  var onPlant = window.plantNoteForImages ? await window.plantNoteForImages([imageId]) : '';
  if (!confirm('この写真を削除しますか？ファイルも消え、取り消せません。' + onPlant)) return;
  btn.disabled = true;
  btn.textContent = '削除中...';
  var res = await deletePhotoById(imageId);
  if (!res.ok) { toast('削除エラー: ' + res.error); btn.disabled = false; btn.textContent = '削除'; return; }
  allImages = allImages.filter(function(img) { return String(img.id) !== String(imageId); });
  allImageRows = allImageRows.filter(function(img) { return String(img.id) !== String(imageId); });
  var card = btn.closest('.photo-card');
  if (card) card.remove();
  toast('写真を削除しました' + (res.fileError ? '（ファイルは消せませんでした: ' + res.fileError + '）' : ''));
});

document.addEventListener('focusout', async function(e) {
  var inp = e.target.closest && e.target.closest('[data-img-field]');
  if (!inp) return;
  var field = inp.getAttribute('data-img-field');
  var imageId = inp.getAttribute('data-img-id');
  var val = inp.value.trim() || null;
  if (field === 'link_url' && val && !/^https?:\/\//i.test(val)) { toast('リンクは http:// か https:// で始めてください'); inp.style.borderColor = '#c62828'; return; }
  var imgObj = allImages.find(function(i) { return String(i.id) === String(imageId); });
  if (imgObj && imgObj[field] === val) return; // no change
  var updates = {};
  updates[field] = val;
  var res = await sb.from('cultivar_images').update(updates).eq('id', imageId);
  if (res.error) {
    toast(field + ' 保存エラー: ' + res.error.message);
    inp.style.borderColor = '#c62828';
  } else {
    if (imgObj) imgObj[field] = val;
    inp.style.borderColor = '#4caf50';
    setTimeout(function() { inp.style.borderColor = ''; }, 1500);
  }
});

// ========================================
// IMAGE TAB SWITCHING
// ========================================
document.querySelectorAll('.image-tab').forEach(function(tab) {
  tab.addEventListener('click', function() {
    document.querySelectorAll('.image-tab').forEach(function(t) { t.classList.toggle('active', t === tab); });
    var which = this.getAttribute('data-image-tab');
    document.getElementById('gallery-tab-content').classList.toggle('d-none', which !== 'gallery');
    document.getElementById('formula-tab-content').classList.toggle('d-none', which !== 'formula');
    document.getElementById('compress-tab-content').classList.toggle('d-none', which !== 'compress');
    if (which === 'formula') loadFormulaImages();
  });
});

// ========================================
// FORMULA (PARENT) IMAGE MANAGEMENT
// ========================================
var allFormulaImages = [];

async function loadFormulaImages() {
  var result = await sb.from('cultivars').select('id, cultivar_name, origins, is_private, user_id').eq('type', 'seedling');
  if (result.error) { toast('交配式画像の取得エラー'); return; }
  allFormulaImages = [];
  (result.data || []).forEach(function(c) {
    if (!c.origins || !Array.isArray(c.origins)) return;
    var formula = null;
    c.origins.forEach(function(o) { if (o && o._type === 'formula') formula = o.formula; });
    if (!formula) return;
    ['mother', 'father'].forEach(function(role) {
      var p = formula[role + 'Photo'];
      if (p) allFormulaImages.push({ cultivarId: c.id, cultivarName: c.cultivar_name, role: role, storagePath: p, isPrivate: !!c.is_private, ownerId: c.user_id });
    });
  });
  renderFormulaImageGrid();
}

// a 非公開 seedling's parent photo still in the public bucket (put there before 12-13): anyone with its address
// could open it. Moved into the owner's private folder: copy, point the record at the copy, remove the old file.
function misplacedFormulaImages() {
  return allFormulaImages.filter(function(img) { return img.isPrivate && img.ownerId && !/^pv:/.test(img.storagePath); });
}
async function moveFormulaImagesPrivate() {
  var list = misplacedFormulaImages();
  if (!list.length) return;
  if (!confirm('非公開の実生の親写真 ' + list.length + ' 枚を、公開の置き場から持ち主の非公開の置き場へ移します。よろしいですか？')) return;
  var ok = 0, errs = [];
  for (var i = 0; i < list.length; i++) {
    var img = list[i];
    try {
      var dl = await sb.storage.from('gallery-images').download(img.storagePath);
      if (dl.error || !dl.data) throw new Error('読み込めません');
      var type = dl.data.type || 'image/jpeg';
      var ext = type === 'image/webp' ? 'webp' : type === 'image/png' ? 'png' : 'jpg';
      var rel = img.ownerId + '/seedling-parents/' + String(img.cultivarName || '').replace(/[^a-zA-Z0-9]/g, '_') + '/' + img.role + '_' + Date.now() + '.' + ext;
      var up = await sb.storage.from('private-images').upload(rel, dl.data, { contentType: type, upsert: false });
      if (up.error) throw new Error(up.error.message);
      var r = await sb.rpc('set_parent_photo_path', { p_cultivar_id: img.cultivarId, p_role: img.role, p_from: img.storagePath, p_to: 'pv:' + rel });
      if (r.error || !r.data || !r.data.success) {
        await sb.storage.from('private-images').remove([rel]);
        throw new Error((r.error && r.error.message) || (r.data && r.data.error) || '記録を変えられません');
      }
      await sb.storage.from('gallery-images').remove([img.storagePath]);
      ok++;
    } catch (err) {
      errs.push(img.cultivarName + '（' + (img.role === 'mother' ? '母' : '父') + '）: ' + (err.message || err));
    }
  }
  toast(ok + ' 枚を移しました' + (errs.length ? '。移せなかったもの: ' + errs.join(' / ') : ''));
  loadFormulaImages();
}

function renderFormulaImageGrid() {
  var grid = document.getElementById('formula-image-grid');
  var statsEl = document.getElementById('formula-image-stats');
  var search = (document.getElementById('formula-image-search').value || '').toLowerCase().trim();

  var filtered = allFormulaImages.filter(function(img) {
    if (search && !(img.cultivarName || '').toLowerCase().includes(search)) return false;
    return true;
  });

  statsEl.textContent = filtered.length + ' / ' + allFormulaImages.length + ' 交配式画像';
  var misplaced = misplacedFormulaImages().length;
  if (misplaced) {
    var mv = document.createElement('div');
    mv.className = 'mt-sm';
    mv.innerHTML = '<span style="color:#a8712e;">非公開の実生なのに公開の置き場にある親写真: ' + misplaced + ' 枚</span> '
      + '<button type="button" class="btn btn-sm btn-primary" id="btn-move-formula-private">非公開の置き場へ移す</button>';
    statsEl.appendChild(mv);
    mv.querySelector('button').addEventListener('click', function() { this.disabled = true; moveFormulaImagesPrivate(); });
  }
  grid.innerHTML = '';

  if (filtered.length === 0) {
    grid.innerHTML = '<div style="grid-column:1/-1;text-align:center;color:var(--color-gray);padding:var(--space-xl);">交配式画像がありません</div>';
    return;
  }

  filtered.forEach(function(img) {
    var card = document.createElement('div');
    card.style.cssText = 'background:var(--color-white);border-radius:var(--radius-md);overflow:hidden;border:1px solid var(--color-light);';
    var roleLabel = img.role === 'mother' ? 'Mother（母）' : 'Father（父）';
    var roleColor = img.role === 'mother' ? '#e91e63' : '#1976d2';
    card.innerHTML =
      '<div style="position:relative;">' +
        imgTag(img.storagePath, 'adm-img-cover') +
        '<span style="position:absolute;top:4px;right:4px;background:' + roleColor + ';color:#fff;font-size:0.7rem;padding:2px 6px;border-radius:4px;">' + roleLabel + '</span>' +
        (img.isPrivate ? '<span style="position:absolute;top:4px;left:4px;background:#1E2622;color:#fff;font-size:0.7rem;padding:2px 6px;border-radius:4px;">非公開' + (/^pv:/.test(img.storagePath) ? '' : '（公開の置き場）') + '</span>' : '') +
      '</div>' +
      '<div style="padding:8px;font-size:var(--font-size-sm);">' +
        '<div class="adm-text-truncate" title="' + escapeHtml(img.cultivarName || '') + '">' + escapeHtml(img.cultivarName || '不明') + '</div>' +
        '<div style="color:var(--color-gray);font-size:0.75rem;margin:4px 0;">Storage: ' + escapeHtml(img.storagePath.split('/').pop()) + '</div>' +
        '<button class="btn btn-sm btn-danger" data-delete-formula-image data-cultivar-id="' + img.cultivarId + '" data-role="' + img.role + '" data-storage-path="' + escapeHtml(img.storagePath) + '">削除</button>' +
      '</div>';
    grid.appendChild(card);
  });
  fillPrivateImages(grid);
}

document.getElementById('btn-refresh-formula-images').addEventListener('click', loadFormulaImages);
document.getElementById('formula-image-search').addEventListener('input', renderFormulaImageGrid);

// Delete formula image handler
document.getElementById('formula-image-grid').addEventListener('click', async function(e) {
  var btn = e.target.closest('[data-delete-formula-image]');
  if (!btn) return;
  var cultivarId = btn.getAttribute('data-cultivar-id');
  var role = btn.getAttribute('data-role');
  var storagePath = btn.getAttribute('data-storage-path');
  if (!confirm('この交配式画像（' + (role === 'mother' ? '母' : '父') + '）を削除しますか？')) return;

  btn.disabled = true;
  btn.textContent = '削除中...';
  try {
    // Delete from storage (a private seedling's photo, pv:, is in private-images)
    var fileErrs = window.removePhotoFiles ? await window.removePhotoFiles([storagePath]) : [];
    if (fileErrs.length) console.warn('Storage delete warning:', fileErrs.join(' / '));

    // Get current cultivar origins and update formula
    var getRes = await sb.from('cultivars').select('origins').eq('id', cultivarId).single();
    if (getRes.error) throw new Error('品種データ取得エラー: ' + getRes.error.message);
    var origins = getRes.data.origins || [];
    origins.forEach(function(o) {
      if (o && o._type === 'formula' && o.formula) {
        if (role === 'mother') o.formula.motherPhoto = null;
        if (role === 'father') o.formula.fatherPhoto = null;
      }
    });
    var upRes = await sb.from('cultivars').update({ origins: origins }).eq('id', cultivarId);
    if (upRes.error) throw new Error('DB更新エラー: ' + upRes.error.message);

    allFormulaImages = allFormulaImages.filter(function(img) {
      return !(String(img.cultivarId) === String(cultivarId) && img.role === role);
    });
    renderFormulaImageGrid();
    toast('交配式画像を削除しました');
  } catch (err) {
    console.error('Formula image delete error:', err);
    toast('削除エラー: ' + (err.message || err));
    btn.disabled = false;
    btn.textContent = '削除';
  }
});

// ========================================
// AI Re-research Requests (owner approves; approval runs the research)
// ========================================
async function loadGateList() {
  var listEl = document.getElementById('gate-list'), emptyEl = document.getElementById('gate-empty');
  var res = await sb.from('cultivars').select('id, cultivar_name, genus, type, origins, updated_at, parent_a_text, parent_b_text, formula_status, species_qualifier, selected_from_id, tags, locality, ai_status, is_private').order('genus').order('cultivar_name');
  if (res.error) { toast('取得エラー: ' + res.error.message); return; }
  var MISS = { record: '記録', author: '記載者', year: '年', place: '産地/分布', source: '出典', locality: '産地', context: '近縁種/導入者/補足', parents: '親', person: '作出者/命名者', evidence: '出典/補足', clone_facts: '事実2項目', sowing: '播種日', breeder: '作出者' };
  var rows = (res.data || []).filter(function(r) { return r.type !== 'seedling' || !r.is_private; }).map(function(r) {
    var st = RecordGate.state(r);
    var failed = (r.ai_status === 'pending' || r.ai_status === 'researching') && st === 'none';
    return { r: r, st: failed ? 'failed' : st, missing: st === 'unrecorded' ? RecordGate.gate(r).missing : [] };
  }).filter(function(x) { return x.st !== 'ok'; });
  emptyEl.style.display = rows.length ? 'none' : '';
  listEl.innerHTML = '';
  var LABEL = { unrecorded: '未収録', none: '記録なし', researching: '調査中', failed: '調査失敗' };
  rows.forEach(function(x) {
    var c = document.createElement('div');
    c.style.cssText = 'background:var(--color-white);border:1px solid var(--color-light);border-radius:var(--radius-md);padding:var(--space-md);display:flex;justify-content:space-between;gap:var(--space-md);flex-wrap:wrap;align-items:baseline;';
    var rest = String(x.r.cultivar_name).replace(x.r.genus + ' ', '').replace(' [Seedling]', '');
    c.innerHTML = '<div><a href="/' + x.r.genus.toLowerCase() + '/' + (window.EntryMeta ? EntryMeta.segment(rest) + '/' : encodeURIComponent(rest)) + '" target="_blank" style="font-weight:600;">' + escapeHtml(x.r.cultivar_name) + '</a> <span style="font-size:0.75rem;color:var(--color-gray);">#' + x.r.id + ' · ' + x.r.genus + ' · ' + x.r.type + '</span>'
      + (x.missing.length ? '<div style="font-size:var(--font-size-sm);margin-top:4px;">不足: ' + x.missing.map(function(k) { return MISS[k] || k; }).join(' · ') + '</div>' : '') + '</div>'
      + '<span style="font-size:0.75rem;padding:2px 8px;border:1px solid var(--color-light);border-radius:10px;">' + LABEL[x.st] + '</span>';
    listEl.appendChild(c);
  });
}

async function loadGenusRequests() {
  var listEl = document.getElementById('gr-list'), emptyEl = document.getElementById('gr-empty');
  var res = await sb.rpc('genus_request_summary');
  if (res.error) { toast('依頼取得エラー: ' + res.error.message); return; }
  var rows = res.data || [];
  emptyEl.style.display = rows.length ? 'none' : '';
  listEl.innerHTML = '';
  rows.forEach(function(r) {
    var c = document.createElement('div');
    c.style.cssText = 'background:var(--color-white);border:1px solid var(--color-light);border-radius:var(--radius-md);padding:var(--space-md);';
    var notes = (r.notes || []).map(function(n) { return '<li>' + escapeHtml(n) + '</li>'; }).join('');
    c.innerHTML = '<div style="display:flex;justify-content:space-between;gap:var(--space-md);flex-wrap:wrap;align-items:baseline;">'
      + '<div style="font-weight:600;font-size:1.05rem;"><span style="font-size:0.7rem;color:var(--color-gray);margin-right:6px;">' + (r.kind === 'name' ? '名前' : '属') + '</span>' + escapeHtml(r.genus) + ' <span style="font-size:0.8rem;color:var(--color-gray);">' + r.count + ' 件（ログイン ' + r.signed_in + '）</span></div>'
      + '<div style="font-size:var(--font-size-xs);color:var(--color-gray);">最新 ' + new Date(r.last_at).toLocaleString('ja-JP') + '</div></div>'
      + (notes ? '<ul style="margin:var(--space-sm) 0 0 var(--space-md);font-size:var(--font-size-sm);">' + notes + '</ul>' : '');
    listEl.appendChild(c);
  });
}

async function loadResearchRequests() {
  var listEl = document.getElementById('rr-list'), emptyEl = document.getElementById('rr-empty'), doneEl = document.getElementById('rr-done-list');
  var res = await sb.from('research_requests').select('*').order('created_at', { ascending: false }).limit(100);
  if (res.error) { toast('リクエスト取得エラー: ' + res.error.message); return; }
  var rows = res.data || [];
  var open = rows.filter(function(r) { return r.status === 'pending' || r.status === 'approved'; });
  var done = rows.filter(function(r) { return r.status !== 'pending' && r.status !== 'approved'; }).slice(0, 20);
  var badge = document.getElementById('rr-badge');
  if (badge) { badge.textContent = open.length; badge.classList.toggle('d-none', open.length === 0); }
  emptyEl.style.display = open.length ? 'none' : '';
  // requester names
  var ids = []; rows.forEach(function(r) { if (r.user_id && ids.indexOf(r.user_id) === -1) ids.push(r.user_id); });
  var names = {};
  if (ids.length) { var pr = await sb.from('profiles').select('id, display_name').in('id', ids); (pr.data || []).forEach(function(x) { names[x.id] = x.display_name || x.id.slice(0, 8); }); }
  function card(r, withActions) {
    var d = new Date(r.created_at).toLocaleString('ja-JP');
    var st = { pending: '承認待ち', approved: '実行中', done: '完了', failed: '失敗', rejected: '却下' }[r.status] || r.status;
    var html = '<div style="display:flex;justify-content:space-between;align-items:flex-start;gap:var(--space-md);flex-wrap:wrap;">';
    html += '<div style="min-width:0;flex:1;"><div style="font-weight:600;margin-bottom:4px;">' + escapeHtml(r.cultivar_name) + ' <span style="font-size:0.7rem;color:var(--color-gray);">#' + r.cultivar_id + '</span></div>';
    html += '<div style="font-size:var(--font-size-sm);margin-bottom:4px;white-space:pre-wrap;">' + (r.reason ? escapeHtml(r.reason) : '<span style="color:var(--color-gray)">（理由なし）</span>') + '</div>';
    html += '<div style="font-size:var(--font-size-xs);color:var(--color-gray);">' + escapeHtml(names[r.user_id] || r.user_id.slice(0, 8)) + ' · ' + d + ' · ' + st + (r.admin_note ? ' · ' + escapeHtml(r.admin_note) : '') + '</div></div>';
    if (withActions) {
      html += '<div style="display:flex;gap:var(--space-sm);flex-shrink:0;">';
      html += '<button class="btn btn-sm btn-primary" data-rr-approve="' + r.id + '" data-rr-cid="' + r.cultivar_id + '" id="rr-approve-' + r.id + '"' + (r.status === 'approved' ? ' disabled' : '') + '>' + (r.status === 'approved' ? '実行中…' : '承認して再調査') + '</button>';
      html += '<button class="btn btn-sm" style="background:var(--color-gray);color:#fff;border:none;" data-rr-reject="' + r.id + '">却下</button></div>';
    }
    return html + '</div>';
  }
  listEl.innerHTML = ''; doneEl.innerHTML = '';
  open.forEach(function(r) { var c = document.createElement('div'); c.style.cssText = 'background:var(--color-white);border:1px solid var(--color-light);border-radius:var(--radius-md);padding:var(--space-md);'; c.innerHTML = card(r, true); listEl.appendChild(c); });
  done.forEach(function(r) { var c = document.createElement('div'); c.style.cssText = 'background:var(--color-bg);border:1px solid var(--color-lighter);border-radius:var(--radius-md);padding:var(--space-sm) var(--space-md);opacity:0.8;'; c.innerHTML = card(r, false); doneEl.appendChild(c); });
}

document.getElementById('sec-research-requests').addEventListener('click', async function(e) {
  var ap = e.target.closest('[data-rr-approve]'), rj = e.target.closest('[data-rr-reject]');
  if (rj) {
    var rid = parseInt(rj.getAttribute('data-rr-reject'));
    var note = prompt('却下理由（任意・ユーザーには表示されません）', '') || null;
    await sb.from('research_requests').update({ status: 'rejected', admin_note: note, decided_at: new Date().toISOString(), decided_by: await adminUid() }).eq('id', rid);
    toast('却下しました'); loadResearchRequests(); return;
  }
  if (!ap) return;
  var reqId = parseInt(ap.getAttribute('data-rr-approve')), cid = parseInt(ap.getAttribute('data-rr-cid'));
  if (!confirm('承認して AI 再調査を実行しますか？（約15円・30〜90秒）')) return;
  ap.disabled = true; ap.textContent = '実行中…';
  await sb.from('research_requests').update({ status: 'approved', decided_at: new Date().toISOString(), decided_by: await adminUid() }).eq('id', reqId);
  if (!allCultivars || !allCultivars.length) await loadAllCultivars();
  var c = allCultivars.find(function(x) { return x.id === cid; });
  if (!c) { toast('品種が見つかりません'); await sb.from('research_requests').update({ status: 'failed', admin_note: 'cultivar not found' }).eq('id', reqId); loadResearchRequests(); return; }
  var ok = false, err = '';
  try {
    var payload = { cultivar_id: c.id, cultivar_name: c.cultivar_name, genus: c.genus, type: c.type };
    var session = (await sb.auth.getSession()).data.session;
    var r = await fetch(SUPABASE_URL + '/functions/v1/research-origin', { method: 'POST', headers: { 'Content-Type': 'application/json', 'Authorization': 'Bearer ' + (session ? session.access_token : SUPABASE_ANON_KEY) }, body: JSON.stringify(payload) });
    var data = await r.json(); ok = !!data.success; err = data.error || '';
  } catch (ex) { err = ex.message; }
  await sb.from('research_requests').update({ status: ok ? 'done' : 'failed', admin_note: ok ? null : ('error: ' + err).slice(0, 200) }).eq('id', reqId);
  toast(ok ? '✅ 再調査が完了しました' : '再調査に失敗: ' + err);
  await loadAllCultivars(); loadResearchRequests();
});
async function adminUid() { try { var s = (await sb.auth.getSession()).data.session; return s && s.user ? s.user.id : null; } catch (e) { return null; } }

// ========================================
// Users (a list of who signed up; membership is not open, so no plan controls)
// ========================================
var usersPage = 0;
var usersPerPage = 30;

var USER_MATCH_LABEL = { display_name: '表示名', username: 'ユーザー名', instagram: 'Instagram', x: 'X', email: 'メール', google_name: 'Google の氏名', id: 'ID' };

// a profile's SNS field holds a handle or a link; show it as @handle
function userSnsHandle(v) {
  v = String(v || '').trim();
  if (!v) return '';
  v = v.replace(/^https?:\/\/(www\.)?(instagram\.com|x\.com|twitter\.com)\//i, '').replace(/^[\s@＠]+/, '').replace(/[\/?#].*$/, '');
  return v ? '@' + v : '';
}

function loadUsers() {
  var search = document.getElementById('user-search').value.trim();
  var filter = document.getElementById('user-filter').value;
  var tbody = document.getElementById('users-tbody');
  tbody.innerHTML = '<tr><td colspan="7" class="adm-text-center-gray">読み込み中...</td></tr>';
  var asked = search + '|' + filter + '|' + usersPage;
  loadUsers._asked = asked;
  // which accounts are stopped (before the 利用停止 migration this answers an error, which is none)
  var stops = sb.rpc('admin_suspensions').then(function(r) {
    var m = {};
    ((r && !r.error && r.data) || []).forEach(function(x) { if (x.active) m[x.user_id] = x; });
    window._suspendedUsers = m;
  }, function() {});
  stops.then(function() { return sb.rpc('admin_list_users', {
    p_search: search || null,
    p_filter_status: filter || null,
    p_limit: usersPerPage,
    p_offset: usersPage * usersPerPage
  }); }).then(function(res) {
    if (loadUsers._asked !== asked) return; // a newer search is on its way
    if (res.error) { tbody.innerHTML = '<tr><td colspan="7" style="color:red;">' + escapeHtml(res.error.message) + '</td></tr>'; return; }
    var data = res.data || {};
    if (!data.success) { tbody.innerHTML = '<tr><td colspan="7" style="color:red;">' + escapeHtml(data.error || 'Error') + '</td></tr>'; return; }
    var users = data.users || [];
    var total = data.total || 0;
    var stopped = window._suspendedUsers || {};
    if (!users.length) {
      tbody.innerHTML = '<tr><td colspan="7" class="adm-text-center-gray">ユーザーが見つかりません</td></tr>';
      renderUsersPagination(total);
      return;
    }
    tbody.innerHTML = users.map(function(u) {
      var recs = allCultivars.filter(function(c) { return c.user_id === u.id; }).length;
      var pics = allImageRows.filter(function(r) { return r.user_id === u.id; }).length;
      var avatar = /^https:\/\//.test(u.avatar_url || '')
        ? '<img src="' + escapeHtml(u.avatar_url) + '" alt="" style="width:28px;height:28px;border-radius:50%;object-fit:cover;flex:none;">'
        : '<span style="width:28px;height:28px;border-radius:50%;background:var(--color-light);display:inline-block;flex:none;"></span>';
      var name = String(u.display_name || '').trim();
      var sns = [];
      if (u.username) sns.push('@' + escapeHtml(u.username));
      var ig = userSnsHandle(u.sns_instagram), xh = userSnsHandle(u.sns_twitter);
      if (ig) sns.push('Instagram ' + escapeHtml(ig));
      if (xh) sns.push('X ' + escapeHtml(xh));
      var matched = (search && u.matched && u.matched.length)
        ? '<div class="text-muted" style="font-size:var(--font-size-xs);">一致: ' + escapeHtml(u.matched.map(function(m) { return USER_MATCH_LABEL[m] || m; }).join('・')) + '</div>' : '';
      return '<tr>'
        + '<td><div style="display:flex;align-items:center;gap:8px;">' + avatar + '<div>'
        + '<div>' + (name ? escapeHtml(name) : '<span style="color:var(--color-danger,#c0392b);">（表示名なし）</span>') + (u.id === OWNER_ID ? ' <span class="text-muted">（運営）</span>' : '') + (stopped[u.id] ? ' <span class="nav-badge">停止中</span>' : '') + '</div>'
        + (u.google_name ? '<div class="text-muted" style="font-size:var(--font-size-xs);">Google: ' + escapeHtml(u.google_name) + '</div>' : '')
        + matched + '</div></div></td>'
        + '<td style="font-size:var(--font-size-sm);">' + (sns.length ? sns.join('<br>') : '<span class="text-muted">-</span>') + '</td>'
        + '<td style="font-size:var(--font-size-sm);word-break:break-all;">' + escapeHtml(u.email || '') + '</td>'
        + '<td style="font-size:var(--font-size-xs);">' + escapeHtml(fmtDate(u.created_at)) + '<br><span class="text-muted">' + (u.last_sign_in_at ? escapeHtml(fmtDate(u.last_sign_in_at)) : '-') + '</span></td>'
        + '<td>' + recs + '</td>'
        + '<td>' + pics + '</td>'
        + '<td><div style="display:flex;flex-direction:column;gap:4px;"><button class="btn btn-outline btn-sm" data-user-lookup="' + escapeHtml(u.id) + '">投稿を調べる</button>'
        + (u.id === OWNER_ID ? '' : stopped[u.id] ? '<button class="btn btn-outline btn-sm" data-suspend="off" data-user="' + escapeHtml(u.id) + '">停止を解く</button>'
          : '<button class="btn btn-outline btn-sm" data-suspend="on" data-user="' + escapeHtml(u.id) + '" data-name="' + escapeHtml(name || u.email || '') + '">利用を停止</button>')
        + '</div></td>'
        + '</tr>';
    }).join('');
    tbody.querySelectorAll('[data-user-lookup]').forEach(function(btn) {
      btn.addEventListener('click', function() { openPosterLookup(btn.getAttribute('data-user-lookup')); });
    });
    renderUsersPagination(total);
  });
}

// open 投稿者を調べる with this account already looked up
function openPosterLookup(q) {
  showSection('poster');
  var input = document.getElementById('ap-q'), form = document.getElementById('ap-form');
  if (!input || !form) return;
  input.value = q;
  form.requestSubmit ? form.requestSubmit() : form.dispatchEvent(new Event('submit', { cancelable: true }));
  window.scrollTo(0, 0);
}

function renderUsersPagination(total) {
  var el = document.getElementById('users-pagination');
  var totalPages = Math.ceil(total / usersPerPage);
  if (totalPages <= 1) { el.innerHTML = total ? '<span class="text-sm text-muted">' + total + '人</span>' : ''; return; }
  var html = '<span class="text-sm text-muted">' + total + '人中 ' + (usersPage * usersPerPage + 1) + '-' + Math.min((usersPage + 1) * usersPerPage, total) + '</span>';
  if (usersPage > 0) html += '<button class="btn btn-sm btn-outline" data-act="usersPrevPage">&lt; 前</button>';
  if (usersPage < totalPages - 1) html += '<button class="btn btn-sm btn-outline" data-act="usersNextPage">次 &gt;</button>';
  el.innerHTML = html;
}

document.getElementById('user-search').addEventListener('input', function() {
  usersPage = 0;
  clearTimeout(this._timer);
  this._timer = setTimeout(loadUsers, 300);
});
document.getElementById('user-filter').addEventListener('change', function() {
  usersPage = 0;
  loadUsers();
});
document.getElementById('btn-refresh-users').addEventListener('click', function() {
  usersPage = 0;
  loadUsers();
});

// Reports (誤りの報告・写真の報告・削除依頼) live in js/admin-reports.js.

// ========================================
// AFFILIATES MANAGEMENT
// ========================================
var allAffiliates = [];

var allToolGenres = [];

async function loadAffiliates() {
  var results = await Promise.all([
    sb.from('affiliates').select('*').order('sort_order'),
    sb.from('tool_genres').select('*').order('sort_order')
  ]);
  if (results[0].error) { toast('道具の取得エラー'); return; }
  allAffiliates = results[0].data || [];
  allToolGenres = (results[1] && results[1].data) || [];
  renderAffiliateList();
}

function toolGenreOf(slug) { return allToolGenres.filter(function(g) { return g.slug === slug; })[0] || null; }

function renderAffiliateList() {
  var container = document.getElementById('affiliate-list');
  if (!allAffiliates.length) {
    container.innerHTML = '<p style="color:var(--color-gray);padding:var(--space-lg);text-align:center;">道具がありません</p>';
    return;
  }
  var pub = allAffiliates.filter(function(a) { return a.is_published !== false; });
  var passCount = pub.filter(function(a) { return ToolGate.gate(a).pass; }).length;
  var genresUsed = {};
  pub.forEach(function(a) { if (a.genre) genresUsed[a.genre] = (genresUsed[a.genre] || 0) + 1; });
  var html = '<div class="stat-card" style="font-size:var(--font-size-sm);">'
    + '公開中 <strong>' + pub.length + '</strong> 点 · 検索に出す条件を満たす <strong>' + passCount + '</strong> 点 · 2点以上あるジャンル <strong>' + Object.keys(genresUsed).filter(function(k) { return genresUsed[k] >= 2; }).length + '</strong>'
    + '<br><span style="color:var(--color-gray);">目録の公開条件（ボード第5回）: 12点・6ジャンル以上。ジャンルの絞り込みは2点以上あるジャンルだけ並びます。検索窓は20点から出ます。</span></div>';
  allAffiliates.forEach(function(a) {
    var isPub = a.is_published !== false;
    var g = toolGenreOf(a.genre);
    var gate = ToolGate.gate(a);
    html += '<div class="stat-card" style="' + (isPub ? '' : 'opacity:0.6;') + '">';
    html += '<div style="display:flex;gap:var(--space-md);align-items:flex-start;">';
    var img = a.image_own || a.image;
    if (img) html += '<img src="' + escapeHtml(img) + '" style="width:64px;height:64px;object-fit:contain;background:#f5f5f5;flex-shrink:0;" alt="" referrerpolicy="no-referrer">';
    else html += '<div style="width:64px;height:64px;display:flex;align-items:center;justify-content:center;font-size:10px;color:#999;background:#f5f5f5;flex-shrink:0;">図版なし</div>';
    html += '<div style="flex:1;min-width:0;">';
    html += '<div style="font-size:var(--font-size-xs);color:var(--color-gray);font-family:monospace;">' + escapeHtml(g ? g.code + ' · ' + g.label : 'ジャンル未設定') + (a.slug ? ' · /tools/' + escapeHtml(a.slug) + '/' : '') + '</div>';
    html += '<div style="font-weight:700;font-size:var(--font-size-md);word-break:break-word;">' + escapeHtml(a.product_name) + '</div>';
    html += '<div style="font-size:var(--font-size-sm);color:var(--color-gray);margin-top:2px;">' + escapeHtml([a.maker, a.model, a.price_band].filter(Boolean).join(' · ') || '—') + ' ｜ 順序: ' + (a.sort_order || 0) + '</div>';
    html += '<div style="font-size:var(--font-size-xs);margin-top:2px;color:var(--color-gray);">'
      + (a.owner_used ? '<span style="color:#2d5016;font-weight:700;">使用中</span> · ' : '')
      + (a.source === 'rakuten' ? '楽天リサーチ' + (a.shop_name ? '（' + escapeHtml(a.shop_name) + '）' : '') : '手動登録')
      + (a.price ? ' · ¥' + Number(a.price).toLocaleString('ja-JP') + (a.price_checked_at ? '（' + escapeHtml(a.price_checked_at.slice(0, 10)) + '）' : '') : '')
      + (a.review_count ? ' · レビュー ' + a.review_count + '件 ★' + a.review_average : '') + '</div>';
    html += '<div style="font-size:var(--font-size-xs);margin-top:4px;color:' + (gate.pass ? '#2d5016' : '#a8712e') + ';">'
      + (gate.pass ? '検索に出します（index）' : '検索には出しません（noindex）: ' + escapeHtml(gate.missing.map(ToolGate.label).join('、'))) + '</div>';
    html += '</div></div>';
    html += '<div style="display:flex;gap:var(--space-sm);margin-top:var(--space-sm);flex-wrap:wrap;font-size:var(--font-size-xs);">';
    ['rakuten', 'yahoo', 'amazon'].forEach(function(shop) {
      var raw = (a[shop] || '').trim();
      if (!raw) return;
      var ok = ToolGate.shopUrl(a, shop);
      var name = { rakuten: '楽天', yahoo: 'Yahoo!', amazon: 'Amazon' }[shop];
      html += '<a href="' + escapeHtml(raw) + '" target="_blank" rel="noopener" style="padding:2px 8px;border:1px solid ' + (ok ? '#1e2622' : '#a8712e') + ';color:' + (ok ? '#1e2622' : '#a8712e') + ';text-decoration:none;">' + name + ' ↗' + (ok ? '' : '（表示されません' + (shop === 'amazon' ? ': もしものリンクに貼り替え' : '') + '）') + '</a>';
    });
    html += '<span style="color:var(--color-gray);">リンク点検: ' + (a.last_checked_at ? escapeHtml(a.last_checked_at.slice(0, 10)) : '未') + '</span>';
    html += '</div>';
    html += '<div style="display:flex;gap:var(--space-xs);margin-top:var(--space-md);flex-wrap:wrap;align-items:center;">';
    html += '<button class="btn btn-sm" style="background:' + (isPub ? '#2d5016' : '#999') + ';color:#fff;font-size:var(--font-size-xs);padding:4px 12px;" ' + admAct('toggleAffiliatePublish', [a.id, isPub]) + '>' + (isPub ? '公開中' : '非公開') + '</button>';
    html += '<button class="btn btn-outline btn-sm" ' + admAct('editAffiliate', [a.id]) + '>編集</button>';
    html += '<button class="btn btn-outline btn-sm" ' + admAct('markAffiliateChecked', [a.id]) + ' title="リンク先で商品が売られていることを確かめたら押す">点検済みにする</button>';
    html += '<button class="btn btn-danger btn-sm"' + admAct('deleteAffiliate', [a.id, a.product_name]) + '>削除</button>';
    html += '</div></div>';
  });
  container.innerHTML = html;
  if (window.renderToolsResearch) window.renderToolsResearch();
  if (window.renderToolCandidates) window.renderToolCandidates();
}

async function markAffiliateChecked(id) {
  var result = await sb.from('affiliates').update({ last_checked_at: new Date().toISOString() }).eq('id', id);
  if (result.error) { toast('更新エラー: ' + result.error.message); return; }
  toast('点検日を記録しました');
  loadAffiliates();
}

var PRICE_BANDS = ['〜1,000円', '1,000〜2,000円', '2,000〜3,000円', '3,000〜5,000円', '5,000〜10,000円', '10,000〜20,000円', '20,000円〜'];

function showAffiliateForm(data) {
  data = data || {};
  var isEdit = !!data.id;
  var html = '<h3 style="margin-bottom:var(--space-md);">' + (isEdit ? '道具を編集' : '道具を追加') + '</h3>';
  html += '<p style="font-size:var(--font-size-xs);color:var(--color-gray);margin-bottom:var(--space-md);">載せるのは実際に使っている物だけです。使用記録には「いつから・何に使っているか・粒の大きさや水の抜け・欠点」を書きます。用量・頻度・効能（＝育て方）と価格の数字は書きません。</p>';
  html += '<form id="affiliate-form" style="display:grid;gap:var(--space-sm);">';
  html += '<div class="adm-grid-2col-var">';
  html += '<div><label class="adm-label">ジャンル *</label><select class="form-input" name="genre" required><option value="">選択</option>'
    + allToolGenres.map(function(g) { return '<option value="' + escapeHtml(g.slug) + '"' + (data.genre === g.slug ? ' selected' : '') + '>' + escapeHtml(g.code + ' — ' + g.label) + '</option>'; }).join('') + '</select></div>';
  html += '<div><label class="adm-label">URL名（英小文字とハイフン） *</label><input class="form-input" name="slug" value="' + escapeHtml(data.slug || '') + '" placeholder="hyuga-soil-small-18l" pattern="[a-z0-9-]+"></div>';
  html += '</div>';
  html += '<div class="adm-grid-2col-var">';
  html += '<div><label class="adm-label">道具の名前（日本語） *</label><input class="form-input" name="product_name" value="' + escapeHtml(data.product_name || '') + '" required placeholder="日向土 小粒 18L（ストアの長い商品名は使わない）"></div>';
  html += '<div><label class="adm-label">道具の名前（英語）</label><input class="form-input" name="product_name_en" value="' + escapeHtml(data.product_name_en || '') + '"></div>';
  html += '</div>';
  html += '<div class="adm-grid-formula">';
  html += '<div><label class="adm-label">メーカー（書籍は著者・出版社）</label><input class="form-input" name="maker" value="' + escapeHtml(data.maker || '') + '"></div>';
  html += '<div><label class="adm-label">型番（書籍は ISBN・刊行年）</label><input class="form-input" name="model" value="' + escapeHtml(data.model || '') + '"></div>';
  html += '<div><label class="adm-label">規格・容量</label><input class="form-input" name="spec" value="' + escapeHtml(data.spec || '') + '" placeholder="小粒 3〜6mm · 18L"></div>';
  html += '</div>';
  html += '<div class="adm-grid-2col-var">';
  html += '<div><label class="adm-label">価格帯</label><select class="form-input" name="price_band"><option value="">—</option>'
    + PRICE_BANDS.map(function(b) { return '<option' + (data.price_band === b ? ' selected' : '') + '>' + b + '</option>'; }).join('') + '</select></div>';
  html += '<div><label class="adm-label">一言（一覧と検索結果の説明、60字まで）</label><input class="form-input" name="summary" maxlength="60" value="' + escapeHtml(data.summary || '') + '"></div>';
  html += '</div>';
  html += '<label style="font-size:var(--font-size-sm);"><input type="checkbox" name="owner_used"' + (data.owner_used ? ' checked' : '') + '> 実際に使っている（目録に「使用中」と出ます）</label>';
  html += '<div><label class="adm-label">商品の説明（事実だけ。効能・用量・価格は書かない）</label><textarea class="form-input" name="description" rows="3">' + escapeHtml(data.description || '') + '</textarea></div>';
  html += '<div><label class="adm-label">使用記録（使っている人だけ。' + ToolGate.MIN_RECORD + '字以上で検索に出ます）</label><textarea class="form-input" name="body" rows="5">' + escapeHtml(data.body || '') + '</textarea>'
    + '<div id="tool-gate-live" style="font-size:var(--font-size-xs);margin-top:4px;"></div></div>';
  html += '<div><label class="adm-label">対応する自生地の条件</label><div style="display:flex;gap:var(--space-md);flex-wrap:wrap;font-size:var(--font-size-sm);">'
    + ToolGate.HABITATS.map(function(h) { return '<label><input type="checkbox" name="habitat" value="' + h + '"' + ((data.habitat_tags || []).indexOf(h) !== -1 ? ' checked' : '') + '> ' + h + '</label>'; }).join('') + '</div></div>';
  html += '<div><label class="adm-label">この道具を使っている種（品種名を改行で。3件まで。例: Anthurium warocqueanum）</label><textarea class="form-input" name="species" rows="2">' + escapeHtml((data.species || []).join('\n')) + '</textarea></div>';
  html += '<div class="adm-grid-2col-var">';
  html += '<div><label class="adm-label">表示順</label><input class="form-input" name="sort_order" type="number" value="' + (data.sort_order || 0) + '"></div>';
  html += '<div><label class="adm-label">公開状態</label><select class="form-input" name="is_published"><option value="true"' + (data.is_published !== false ? ' selected' : '') + '>公開</option><option value="false"' + (data.is_published === false ? ' selected' : '') + '>非公開</option></select></div>';
  html += '</div>';

  html += '<hr style="border:none;border-top:1px solid var(--color-light);margin:var(--space-sm) 0;">';
  html += '<h4 style="font-size:var(--font-size-sm);color:var(--color-gray);">購入先リンク（発行されたものを1文字も変えずに使います）</h4>';
  html += '<div style="border:1px dashed var(--color-light);padding:var(--space-md);">';
  html += '<label style="font-size:var(--font-size-sm);font-weight:600;">楽天のHTMLを貼り付け（リンクと画像を取り出します）</label>';
  html += '<textarea class="form-input" id="rakuten-html-paste" rows="3" style="margin-top:var(--space-xs);font-size:var(--font-size-xs);"></textarea>';
  html += '<button type="button" class="btn btn-primary btn-sm" id="btn-parse-rakuten" style="margin-top:var(--space-xs);">取り出す</button>';
  html += '<span id="rakuten-parse-result" style="font-size:var(--font-size-xs);margin-left:var(--space-sm);"></span>';
  html += '</div>';
  html += '<div style="border:1px dashed var(--color-light);padding:var(--space-md);">';
  html += '<label style="font-size:var(--font-size-sm);font-weight:600;">もしもアフィリエイト（Amazon）のHTMLを貼り付け（リンクと計測画像を取り出します）</label>';
  html += '<textarea class="form-input" id="moshimo-html-paste" rows="3" style="margin-top:var(--space-xs);font-size:var(--font-size-xs);" placeholder="「テキストリンク」のHTMLを丸ごと貼る"></textarea>';
  html += '<button type="button" class="btn btn-primary btn-sm" id="btn-parse-moshimo" style="margin-top:var(--space-xs);">取り出す</button>';
  html += '<span id="moshimo-parse-result" style="font-size:var(--font-size-xs);margin-left:var(--space-sm);"></span>';
  html += '</div>';
  html += '<div><label class="adm-label">楽天 URL</label><textarea class="form-input" name="rakuten" rows="2">' + escapeHtml(data.rakuten || '') + '</textarea></div>';
  html += '<div><label class="adm-label">Yahoo! URL</label><input class="form-input" name="yahoo" value="' + escapeHtml(data.yahoo || '') + '"></div>';
  html += '<div><label class="adm-label">Amazon URL（もしも経由 af.moshimo.com のみ表示）</label><input class="form-input" name="amazon" value="' + escapeHtml(data.amazon || '') + '"></div>';
  html += '<div><label class="adm-label">Amazon 計測画像（i.moshimo.com）</label><input class="form-input" name="amazon_imp" value="' + escapeHtml(data.amazon_imp || '') + '"></div>';
  html += '<div class="adm-grid-2col-var">';
  html += '<div><label class="adm-label">楽天の商品画像URL</label><textarea class="form-input" name="image" rows="2">' + escapeHtml(data.image || '') + '</textarea></div>';
  html += '<div><label class="adm-label">自分で撮った写真のURL（あれば楽天画像より優先）</label><textarea class="form-input" name="image_own" rows="2">' + escapeHtml(data.image_own || '') + '</textarea></div>';
  html += '</div>';

  html += '<div style="display:flex;gap:var(--space-sm);justify-content:flex-end;margin-top:var(--space-md);">';
  html += '<button type="button" class="btn btn-outline" data-act="closeModal">キャンセル</button>';
  html += '<button type="submit" class="btn btn-primary">' + (isEdit ? '更新' : '追加') + '</button>';
  html += '</div></form>';

  showModal(html);
  var form = document.getElementById('affiliate-form');

  function collect() {
    var g = toolGenreOf(form.genre.value);
    return {
      name: g ? g.label : (data.name || '道具'),
      name_en: g ? (g.label_en || '') : (data.name_en || ''),
      genre: form.genre.value || null,
      slug: form.slug.value.trim() || null,
      product_name: form.product_name.value.trim(),
      product_name_en: form.product_name_en.value.trim(),
      maker: form.maker.value.trim() || null,
      model: form.model.value.trim() || null,
      spec: form.spec.value.trim() || null,
      price_band: form.price_band.value || null,
      summary: form.summary.value.trim() || null,
      description: form.description.value.trim() || null,
      owner_used: form.owner_used.checked,
      body: form.body.value.trim() || null,
      habitat_tags: Array.prototype.slice.call(form.querySelectorAll('input[name="habitat"]:checked')).map(function(c) { return c.value; }),
      species: form.species.value.split(/\n+/).map(function(x) { return x.trim(); }).filter(Boolean).slice(0, 3),
      sort_order: parseInt(form.sort_order.value) || 0,
      is_published: form.is_published.value === 'true',
      rakuten: form.rakuten.value.trim(),
      yahoo: form.yahoo.value.trim(),
      amazon: form.amazon.value.trim(),
      amazon_imp: form.amazon_imp.value.trim() || null,
      image: form.image.value.trim(),
      image_own: form.image_own.value.trim() || null
    };
  }
  function refreshGate() {
    var p = collect();
    var r = ToolGate.gate(p);
    var len = (p.body || '').length;
    var el = document.getElementById('tool-gate-live');
    el.style.color = r.pass ? '#2d5016' : '#a8712e';
    el.textContent = len + '字 · ' + (r.pass ? '検索に出します' : '検索には出しません: ' + r.missing.map(ToolGate.label).join('、'));
  }
  form.addEventListener('input', refreshGate);
  form.addEventListener('change', refreshGate);
  form.product_name_en.addEventListener('blur', function() {
    if (!form.slug.value.trim()) form.slug.value = ToolGate.slugify(form.product_name_en.value || form.model.value);
    refreshGate();
  });
  refreshGate();

  document.getElementById('btn-parse-rakuten').addEventListener('click', function() {
    var doc = new DOMParser().parseFromString(document.getElementById('rakuten-html-paste').value, 'text/html');
    var resultEl = document.getElementById('rakuten-parse-result');
    var a = doc.querySelector('a[href*="hb.afl.rakuten.co.jp"]');
    var img = doc.querySelector('img[src*="hbb.afl.rakuten.co.jp"]') || doc.querySelector('img[src*="rakuten"]');
    if (a) form.rakuten.value = a.getAttribute('href');
    if (img) form.image.value = img.getAttribute('src');
    resultEl.textContent = a && img ? 'リンクと画像を取り出しました' : a ? 'リンクだけ取り出しました' : img ? '画像だけ取り出しました' : '取り出せませんでした';
    resultEl.style.color = a ? '#2d5016' : '#a8712e';
    refreshGate();
  });
  document.getElementById('btn-parse-moshimo').addEventListener('click', function() {
    var doc = new DOMParser().parseFromString(document.getElementById('moshimo-html-paste').value, 'text/html');
    var resultEl = document.getElementById('moshimo-parse-result');
    var a = doc.querySelector('a[href*="af.moshimo.com"]');
    var imp = doc.querySelector('img[src*="i.moshimo.com"]');
    if (a) form.amazon.value = a.getAttribute('href');
    if (imp) form.amazon_imp.value = imp.getAttribute('src');
    resultEl.textContent = a && imp ? 'リンクと計測画像を取り出しました' : a ? 'リンクだけ取り出しました（計測画像が見つかりません）' : '取り出せませんでした（af.moshimo.com のリンクが含まれていません）';
    resultEl.style.color = a && imp ? '#2d5016' : '#a8712e';
    refreshGate();
  });

  form.addEventListener('submit', async function(e) {
    e.preventDefault();
    var payload = collect();
    if (!payload.genre || !payload.product_name) { toast('ジャンルと道具の名前は必須です'); return; }
    if (payload.slug && !/^[a-z0-9-]+$/.test(payload.slug)) { toast('URL名は英小文字・数字・ハイフンだけにしてください'); return; }
    if (payload.slug && allAffiliates.some(function(a) { return a.slug === payload.slug && a.id !== data.id; })) { toast('このURL名は使われています'); return; }

    // Shift sort_order of other items when order changes
    var oldOrder = isEdit ? (data.sort_order || 0) : null;
    var newOrder = payload.sort_order;
    var others = allAffiliates.filter(function(a) { return !isEdit || a.id !== data.id; });

    if (isEdit && oldOrder !== newOrder) {
      // Moving: shift items in between
      if (newOrder > oldOrder) {
        // Moved down (e.g. 3→6): items between old+1..new shift up by 1
        var toShift = others.filter(function(a) { return a.sort_order > oldOrder && a.sort_order <= newOrder; });
        for (var i = 0; i < toShift.length; i++) {
          await sb.from('affiliates').update({ sort_order: toShift[i].sort_order - 1 }).eq('id', toShift[i].id);
        }
      } else {
        // Moved up (e.g. 6→3): items between new..old-1 shift down by 1
        var toShift = others.filter(function(a) { return a.sort_order >= newOrder && a.sort_order < oldOrder; });
        for (var i = 0; i < toShift.length; i++) {
          await sb.from('affiliates').update({ sort_order: toShift[i].sort_order + 1 }).eq('id', toShift[i].id);
        }
      }
    } else if (!isEdit) {
      // New item: shift items at newOrder and above down by 1
      var toShift = others.filter(function(a) { return a.sort_order >= newOrder; });
      for (var i = 0; i < toShift.length; i++) {
        await sb.from('affiliates').update({ sort_order: toShift[i].sort_order + 1 }).eq('id', toShift[i].id);
      }
    }

    var result;
    if (isEdit) {
      result = await sb.from('affiliates').update(payload).eq('id', data.id);
    } else {
      result = await sb.from('affiliates').insert(payload);
    }

    if (result.error) {
      toast('保存エラー: ' + result.error.message);
      return;
    }

    toast(isEdit ? '更新しました' : '追加しました');
    closeModal();
    loadAffiliates();
  });
}

function editAffiliate(id) {
  var item = allAffiliates.find(function(a) { return a.id === id; });
  if (!item) { toast('データが見つかりません'); return; }
  showAffiliateForm(item);
}

async function deleteAffiliate(id, name) {
  if (!confirm('「' + name + '」を削除しますか？')) return;
  var result = await sb.from('affiliates').delete().eq('id', id);
  if (result.error) {
    toast('削除エラー: ' + result.error.message);
    return;
  }
  toast('削除しました');
  loadAffiliates();
}

document.getElementById('btn-add-affiliate').addEventListener('click', function() {
  var nextOrder = allAffiliates.length > 0 ? Math.max.apply(null, allAffiliates.map(function(a) { return a.sort_order || 0; })) + 1 : 1;
  showAffiliateForm({ sort_order: nextOrder });
});

document.getElementById('btn-refresh-affiliates').addEventListener('click', function() {
  loadAffiliates();
});

async function toggleAffiliatePublish(id, currentState) {
  var result = await sb.from('affiliates').update({ is_published: !currentState }).eq('id', id);
  if (result.error) { toast('更新エラー: ' + result.error.message); return; }
  toast(!currentState ? '公開しました' : '非公開にしました');
  loadAffiliates();
}

// ========================================
// Genera Management
// ========================================
window._adminGeneraData = [];

async function loadAdminGenera() {
  var result = await sb.from('genera').select('*').order('display_order');
  if (result.error) { toast('属データ取得エラー: ' + result.error.message); return; }
  window._adminGeneraData = result.data || [];
  renderGeneraTable();
  populateGenusFilter();
}

function populateGenusFilter() {
  var sel = document.getElementById('cultivar-genus-filter');
  if (!sel) return;
  var currentVal = sel.value;
  sel.innerHTML = '<option value="">全属</option>';
  (window._adminGeneraData || []).forEach(function(g) {
    sel.innerHTML += '<option value="' + escapeHtml(g.name) + '">' + escapeHtml(g.name) + '</option>';
  });
  sel.value = currentVal;
}

function renderGeneraTable() {
  var tbody = document.getElementById('genera-tbody');
  if (!tbody) return;
  var genera = window._adminGeneraData || [];

  // Count cultivars per genus
  var genusCounts = {};
  allCultivars.forEach(function(c) {
    var g = c.genus || 'Unknown';
    genusCounts[g] = (genusCounts[g] || 0) + 1;
  });

  var html = '';
  genera.forEach(function(g) {
    var count = genusCounts[g.name] || 0;
    var imgSrc = g.card_image_path ? 'images/' + g.card_image_path : '';
    html += '<tr>';
    html += '<td>' + g.id + '</td>';
    html += '<td><strong>' + escapeHtml(g.name) + '</strong></td>';
    html += '<td>' + escapeHtml(g.slug) + '</td>';
    html += '<td>' + g.display_order + '</td>';
    var vis = (g.is_visible !== false);
    html += '<td>' + (vis ? '<span style="color:#4CAF50;font-weight:600;">公開中</span>' : '<span style="color:var(--color-gray);">非表示</span>');
    html += ' <button class="btn btn-outline btn-sm" ' + admAct('toggleGenusVisibility', [g.id, vis]) + '>' + (vis ? '非表示にする' : '公開する') + '</button></td>';
    html += '<td>' + (g.has_seedlings ? '<span style="color:#4CAF50;font-weight:600;">ON</span>' : '<span style="color:var(--color-gray);">OFF</span>') + '</td>';
    html += '<td>';
    if (imgSrc) {
      html += '<img src="' + imgSrc + '" style="width:40px;height:40px;object-fit:cover;border-radius:6px;border:1px solid #ddd;">';
    } else {
      html += '<span style="color:var(--color-gray);font-size:0.8rem;">なし</span>';
    }
    html += '</td>';
    html += '<td>' + count + '</td>';
    html += '<td>';
    html += '<button class="btn btn-outline btn-sm" ' + admAct('openEditGenusModal', [g.id]) + '>編集</button> ';
    html += '<button class="btn btn-outline btn-sm" style="color:var(--color-danger);" ' + admAct('deleteGenus', [g.id, g.name, count]) + '>削除</button>';
    html += '</td>';
    html += '</tr>';
  });
  tbody.innerHTML = html;
}

// Genus card images are files in the site's images folder (images/anthurium.png …), not uploads:
// there is no storage bucket for them, so the field takes a file name. Returns null (no image),
// the name, or false when the name is not a plain image file name.
function readGenusImagePath() {
  var v = (document.getElementById('genus-image-path').value || '').trim().replace(/^images\//, '');
  if (!v) return null;
  if (!/^[A-Za-z0-9._-]+\.(png|jpe?g|webp)$/i.test(v)) { toast('ファイル名は「alocasia.png」のように書いてください'); return false; }
  return v;
}

function openAddGenusModal() {
  var html = '<h2>新しい属を追加</h2>';
  html += '<label>属名 <small style="color:var(--color-gray);">(例: Alocasia)</small></label>';
  html += '<input type="text" id="genus-name" placeholder="属名（先頭大文字）">';
  html += '<label>スラッグ <small style="color:var(--color-gray);">(URL用、自動生成)</small></label>';
  html += '<input type="text" id="genus-slug" placeholder="自動生成されます" style="background:#f5f5f5;">';
  html += '<label>表示順</label>';
  var nextOrder = (window._adminGeneraData || []).length + 1;
  html += '<input type="number" id="genus-order" value="' + nextOrder + '" min="1">';
  html += '<label style="display:flex;align-items:center;gap:8px;margin-top:var(--space-sm);cursor:pointer;">';
  html += '<input type="checkbox" id="genus-seedlings" style="width:auto;margin:0;"> My Seedlingsタブを有効にする（パターン1）';
  html += '</label>';
  html += '<label style="margin-top:var(--space-md);">カード画像のファイル名</label>';
  html += '<input type="text" id="genus-image-path" placeholder="例: alocasia.png" value="' + escapeHtml('') + '">';
  html += '<small style="color:var(--color-gray);">カード画像はサイトの images フォルダに置いたファイルです。ファイル名だけを書きます（空なら画像なし）。新しい画像はファイルをリポジトリに追加してから名前を書いてください。</small>';
  html += '<div class="modal-actions">';
  html += '<button class="btn btn-outline" data-act="closeModal">キャンセル</button>';
  html += '<button class="btn btn-primary" data-act="saveNewGenus">追加</button>';
  html += '</div>';
  showModal(html);

  // Auto-generate slug from name
  document.getElementById('genus-name').addEventListener('input', function() {
    document.getElementById('genus-slug').value = this.value.trim().toLowerCase().replace(/[^a-z0-9]/g, '');
  });
}

async function saveNewGenus() {
  var name = document.getElementById('genus-name').value.trim();
  var slug = document.getElementById('genus-slug').value.trim().toLowerCase();
  var order = parseInt(document.getElementById('genus-order').value) || 1;
  var hasSeedlings = document.getElementById('genus-seedlings').checked;
  var cardImagePath = readGenusImagePath();
  if (cardImagePath === false) return;

  if (!name) { toast('属名を入力してください'); return; }
  if (!slug) { toast('スラッグを入力してください'); return; }

  // Capitalize first letter of name
  name = name.charAt(0).toUpperCase() + name.slice(1);

  var insertData = {
    name: name,
    slug: slug,
    display_order: order,
    has_seedlings: hasSeedlings,
    card_image_path: cardImagePath
  };

  var result = await sb.from('genera').insert(insertData);
  if (result.error) {
    toast('追加エラー: ' + result.error.message);
    return;
  }

  toast('属「' + name + '」を追加しました');
  closeModal();
  loadAdminGenera();
}

function openEditGenusModal(id) {
  var g = (window._adminGeneraData || []).find(function(x) { return x.id === id; });
  if (!g) { toast('属が見つかりません'); return; }

  var html = '<h2>属を編集</h2>';
  html += '<label>属名</label>';
  html += '<input type="text" id="genus-name" value="' + escapeHtml(g.name) + '">';
  html += '<label>スラッグ</label>';
  html += '<input type="text" id="genus-slug" value="' + escapeHtml(g.slug) + '" style="background:#f5f5f5;" readonly>';
  html += '<label>表示順</label>';
  html += '<input type="number" id="genus-order" value="' + g.display_order + '" min="1">';
  html += '<label style="display:flex;align-items:center;gap:8px;margin-top:var(--space-sm);cursor:pointer;">';
  html += '<input type="checkbox" id="genus-seedlings" style="width:auto;margin:0;"' + (g.has_seedlings ? ' checked' : '') + '> My Seedlingsタブを有効にする（パターン1）';
  html += '</label>';
  html += '<label style="margin-top:var(--space-md);">カード画像のファイル名</label>';
  if (g.card_image_path) {
    html += '<div style="margin-bottom:var(--space-sm);"><img src="images/' + g.card_image_path + '" class="adm-img-thumb"></div>';
  }
  html += '<input type="text" id="genus-image-path" placeholder="例: alocasia.png" value="' + escapeHtml(g.card_image_path || '') + '">';
  html += '<small style="color:var(--color-gray);">カード画像はサイトの images フォルダに置いたファイルです。ファイル名だけを書きます（空なら画像なし）。新しい画像はファイルをリポジトリに追加してから名前を書いてください。</small>';
  html += '<div class="modal-actions">';
  html += '<button class="btn btn-outline" data-act="closeModal">キャンセル</button>';
  html += '<button class="btn btn-primary" ' + admAct('saveEditGenus', [id]) + '>保存</button>';
  html += '</div>';
  showModal(html);
}

async function saveEditGenus(id) {
  var name = document.getElementById('genus-name').value.trim();
  var order = parseInt(document.getElementById('genus-order').value) || 1;
  var hasSeedlings = document.getElementById('genus-seedlings').checked;
  var cardImagePath = readGenusImagePath();
  if (cardImagePath === false) return;

  if (!name) { toast('属名を入力してください'); return; }
  name = name.charAt(0).toUpperCase() + name.slice(1);

  var g = (window._adminGeneraData || []).find(function(x) { return x.id === id; });
  var updateData = {
    name: name,
    display_order: order,
    has_seedlings: hasSeedlings,
    card_image_path: cardImagePath,
    updated_at: new Date().toISOString()
  };

  var result = await sb.from('genera').update(updateData).eq('id', id);
  if (result.error) {
    toast('更新エラー: ' + result.error.message);
    return;
  }

  // If name changed, update cultivars too
  if (g && g.name !== name) {
    var updateCultivars = await sb.from('cultivars').update({ genus: name }).eq('genus', g.name);
    if (updateCultivars.error) {
      toast('品種の属名更新に失敗: ' + updateCultivars.error.message);
    }
  }

  toast('属「' + name + '」を更新しました');
  closeModal();
  loadAdminGenera();
  loadAllCultivars();
}

async function toggleGenusVisibility(id, currentState) {
  var result = await sb.from('genera').update({ is_visible: !currentState, updated_at: new Date().toISOString() }).eq('id', id);
  if (result.error) { toast('更新エラー: ' + result.error.message); return; }
  toast(!currentState ? '公開しました' : '非表示にしました');
  loadAdminGenera();
}

async function deleteGenus(id, name, cultivarCount) {
  if (cultivarCount > 0) {
    toast('品種が' + cultivarCount + '件存在するため削除できません。先に品種を移動または削除してください。');
    return;
  }
  if (!confirm('属「' + name + '」を削除しますか？')) return;

  var result = await sb.from('genera').delete().eq('id', id);
  if (result.error) {
    toast('削除エラー: ' + result.error.message);
    return;
  }
  toast('削除しました');
  loadAdminGenera();
}

document.getElementById('btn-add-genus').addEventListener('click', function() {
  openAddGenusModal();
});

document.getElementById('btn-refresh-genera').addEventListener('click', function() {
  loadAdminGenera();
});

// Load genera on initial data load (for genus filter)
(async function() {
  var result = await sb.from('genera').select('*').order('display_order');
  if (!result.error && result.data) {
    window._adminGeneraData = result.data;
    populateGenusFilter();
  }
})();

// ========================================
// Error Logs
// ========================================
document.getElementById('btn-load-errors').addEventListener('click', loadErrorLogs);
document.getElementById('btn-clear-errors').addEventListener('click', clearOldErrors);


// errors from the site, grouped: the same message from the same file is one row with a count.
// Errors from browser extensions or wallets, and the browser's opaque "Script error.", are not the site's.
var errorRowsCache = [];
var ERROR_NOISE = [/^Script error\.?$/i, /ethereum|metamask|web3|solana|tronweb/i, /(chrome|moz|safari(-web)?)-extension:\/\//i];
function isNoiseError(r) {
  var text = (r.message || '') + ' ' + (r.source || '') + ' ' + (r.stack || '');
  return ERROR_NOISE.some(function(re) { return re.test(text); });
}
document.getElementById('error-hide-noise').addEventListener('change', renderErrorLogs);

async function loadErrorLogs() {
  var tbody = document.getElementById('error-logs-body');
  tbody.innerHTML = '<tr><td colspan="4">読み込み中...</td></tr>';
  try {
    var res = await sb.from('error_logs').select('*').order('created_at', { ascending: false }).limit(500);
    if (res.error) throw res.error;
    errorRowsCache = res.data || [];
    renderErrorLogs();
  } catch (e) {
    tbody.innerHTML = '<tr><td colspan="4" class="text-muted">読み込みエラー: ' + escHtml(e.message || String(e)) + '</td></tr>';
  }
}

function renderErrorLogs() {
  var tbody = document.getElementById('error-logs-body');
  var hide = document.getElementById('error-hide-noise').checked;
  var rows = errorRowsCache.filter(function(r) { return !hide || !isNoiseError(r); });
  var groups = {}, order = [];
  rows.forEach(function(r) {
    var src = (r.source || '').replace(/[?#].*$/, '').replace(/.*\//, '');
    var key = (r.message || '') + '|' + src;
    if (!groups[key]) { groups[key] = { first: r, src: src, n: 0, line: r.lineno }; order.push(key); }
    groups[key].n++;
  });
  var hidden = errorRowsCache.length - rows.length;
  document.getElementById('error-count').textContent = order.length + '種類・' + rows.length + '件（直近' + errorRowsCache.length + '件のうち）' + (hidden ? ' · 隠した ' + hidden + '件' : '');
  if (!order.length) { tbody.innerHTML = '<tr><td colspan="4" class="text-muted">エラーはありません</td></tr>'; return; }
  tbody.innerHTML = order.map(function(k) {
    var g = groups[k], r = g.first, d = new Date(r.created_at);
    var ts = d.toLocaleDateString('ja-JP') + ' ' + d.toLocaleTimeString('ja-JP', { hour: '2-digit', minute: '2-digit' });
    return '<tr>' +
      '<td style="white-space:nowrap;font-size:var(--font-size-sm);">' + escHtml(ts) + '</td>' +
      '<td style="text-align:right;">' + g.n + '</td>' +
      '<td title="' + escHtml(r.stack || '') + '" style="max-width:420px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">' + escHtml((r.message || '').substring(0, 200)) + '</td>' +
      '<td style="font-size:var(--font-size-sm);">' + escHtml(g.src) + (g.line ? ':' + g.line : '') + '</td>' +
      '</tr>';
  }).join('');
}

async function clearOldErrors() {
  if (!confirm('30日以前のエラーログを削除しますか？')) return;
  try {
    var cutoff = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000).toISOString();
    var res = await sb.from('error_logs').delete().lt('created_at', cutoff);
    if (res.error) throw res.error;
    toast('古いエラーログを削除しました');
    loadErrorLogs();
  } catch (e) {
    toast('削除エラー: ' + (e.message || String(e)));
  }
}

function escHtml(s) {
  var d = document.createElement('div');
  d.textContent = s || '';
  return d.innerHTML;
}

// ========================================
// KEYWORD RESEARCH
// ========================================
var krPendingOrigins = null;
var krSelectedCultivar = null;

// YouTube channel presets + custom channels
var KR_YT_PRESETS = [
  { name: 'Kaylee Ellen', id: 'UCmPPqTOqKRnMEFGOq3OHirA' },
  { name: 'Harli G', id: 'UCmSv8gPtGFPlhBTantRGN-Q' },
  { name: 'Exotic Rainforest', id: 'UC1pEuxZa6TaFYqIzrfPli9Q' },
  { name: 'Sydney Plant Guy', id: 'UCxGGf_HRQDY0CfBRac2j6JA' },
  { name: 'Plant Arena', id: 'UCQBG5bN4JI0tx2x0e4WYYQ' },
  { name: 'Legends of Monstera', id: 'UCU4k0fGXAJbgqr8KlYD7JCw' },
];
var krYtSelected = {}; // { channelId: name }
var KR_YT_STORAGE_KEY = 'kr_yt_custom_channels';

function loadCustomYtChannels() {
  try { return JSON.parse(localStorage.getItem(KR_YT_STORAGE_KEY) || '[]'); }
  catch(e) { return []; }
}
function saveCustomYtChannels(list) {
  localStorage.setItem(KR_YT_STORAGE_KEY, JSON.stringify(list));
}

function renderYtChannelButtons() {
  var container = document.getElementById('kr-yt-channels');
  var all = KR_YT_PRESETS.concat(loadCustomYtChannels());
  var html = '';
  all.forEach(function(ch) {
    var selected = !!krYtSelected[ch.id];
    var bg = selected ? '#2e7d32' : '#e0e0e0';
    var color = selected ? '#fff' : '#333';
    html += '<button type="button" class="kr-yt-btn" data-chid="' + escapeHtml(ch.id) + '" data-chname="' + escapeHtml(ch.name) + '" style="font-size:0.8rem;padding:3px 10px;border-radius:14px;border:none;cursor:pointer;background:' + bg + ';color:' + color + ';">' + escapeHtml(ch.name) + '</button>';
  });
  container.innerHTML = html;
}

document.getElementById('kr-yt-channels').addEventListener('click', function(e) {
  var btn = e.target.closest('.kr-yt-btn');
  if (!btn) return;
  var chid = btn.getAttribute('data-chid');
  var chname = btn.getAttribute('data-chname');
  if (krYtSelected[chid]) {
    delete krYtSelected[chid];
  } else {
    krYtSelected[chid] = chname;
  }
  renderYtChannelButtons();
});

document.getElementById('btn-kr-yt-add').addEventListener('click', function() {
  var input = document.getElementById('kr-yt-custom');
  var val = (input.value || '').trim();
  if (!val) return;
  // If it looks like a channel ID (starts with UC), use as-is; otherwise use as name/search
  var chId = val.startsWith('UC') && val.length > 20 ? val : 'search:' + val;
  var chName = val.startsWith('UC') && val.length > 20 ? val.substring(0, 16) + '...' : val;
  var customs = loadCustomYtChannels();
  if (!customs.find(function(c) { return c.id === chId; })) {
    customs.push({ name: chName, id: chId });
    saveCustomYtChannels(customs);
  }
  krYtSelected[chId] = chName;
  input.value = '';
  renderYtChannelButtons();
});

renderYtChannelButtons();

function populateKRSelect() {
  var sel = document.getElementById('kr-cultivar-select');
  var html = '<option value="">品種を選択...</option>';
  allCultivars.filter(function(c) {
    return c.type === 'clone' || c.type === 'hybrid';
  }).sort(function(a, b) {
    return a.cultivar_name.localeCompare(b.cultivar_name);
  }).forEach(function(c) {
    var typeLbl = c.type === 'clone' ? 'Clone' : 'Hybrid';
    html += '<option value="' + c.id + '">' + escapeHtml(c.cultivar_name) + ' [' + typeLbl + '] (' + (c.genus || '') + ')</option>';
  });
  sel.innerHTML = html;
}

// Show existing origins when a cultivar is selected
document.getElementById('kr-cultivar-select').addEventListener('change', function() {
  var cultivarId = parseInt(this.value);
  var existingDiv = document.getElementById('kr-existing');
  var contentDiv = document.getElementById('kr-existing-content');
  document.getElementById('kr-results').classList.add('hidden');
  krPendingOrigins = null;
  krSelectedCultivar = null;

  if (!cultivarId) {
    existingDiv.classList.add('hidden');
    return;
  }

  var c = allCultivars.find(function(x) { return x.id === cultivarId; });
  if (!c) { existingDiv.classList.add('hidden'); return; }

  var origins = c.origins || [];
  if (origins.length === 0) {
    contentDiv.innerHTML = '<span style="color:#999;">由来データなし</span>';
    existingDiv.classList.remove('hidden');
    return;
  }

  var cType = c.type || 'species';
  var html = '';
  origins.forEach(function(o, idx) {
    var s = o.structured || {};
    var oType = s.origin_type || cType;
    html += '<div style="background:#fff;border:1px solid #e0e0e0;border-radius:6px;padding:var(--space-sm);margin-bottom:var(--space-sm);">';
    html += '<div style="display:flex;align-items:center;gap:var(--space-xs);margin-bottom:var(--space-xs);flex-wrap:wrap;">';
    html += '<span style="font-weight:700;">由来 #' + (idx + 1) + '</span>';
    if (o._type === 'formula') {
      html += ' <span style="font-size:0.75rem;background:#e8f5e9;color:#2e7d32;padding:1px 6px;border-radius:3px;">交配式</span>';
    } else {
      if (o.source_tier) html += ' ' + tierBadge(o.source_tier);
      if (o.trust != null) html += ' <span style="color:' + trustColor(o.trust) + ';font-weight:700;">' + o.trust + '%</span>';
    }
    // Author badge (same logic as loadOrigins)
    if (o.source_type === 'ipni_powo') {
      html += ' <span style="font-size:0.75rem;background:#e3f2fd;padding:1px 6px;border-radius:3px;">IPNI/Kew</span>';
    } else if (o.source_type === 'user_verified' || o.source_type === 'ai_verified') {
      html += ' <span style="font-size:0.75rem;background:#e8f5e9;padding:1px 6px;border-radius:3px;">旧AI検証</span>';
    } else if (o.author && o.author.isAI) {
      html += ' <span style="font-size:0.75rem;background:#fff3e0;padding:1px 6px;border-radius:3px;">AI</span>';
    } else if (o.author) {
      html += ' <span style="font-size:0.75rem;background:#eee;padding:1px 6px;border-radius:3px;">User</span>';
    }
    if (o.source_name) html += ' <span style="color:#666;font-size:0.8rem;">(' + escapeHtml(o.source_name) + ')</span>';
    html += '</div>';

    var structHtml = structuredSummaryHtml(s, oType, o);
    if (structHtml) html += '<div style="font-size:0.85rem;margin-bottom:var(--space-xs);">' + structHtml + '</div>';

    // Sources
    if (o.sources && o.sources.length) {
      html += '<div style="font-size:0.8rem;color:#888;">ソース: ';
      o.sources.forEach(function(src, si) {
        if (si > 0) html += ', ';
        if (src.url) {
          html += '<a href="' + escapeHtml(src.url) + '" target="_blank" rel="noopener">' + escapeHtml(src.label || src.name || src.url) + '</a>';
        } else {
          html += escapeHtml(src.label || src.name || '');
        }
      });
      html += '</div>';
    }
    html += '</div>';
  });
  contentDiv.innerHTML = html;
  existingDiv.classList.remove('hidden');
});

document.getElementById('btn-kr-search').addEventListener('click', async function() {
  var cultivarId = parseInt(document.getElementById('kr-cultivar-select').value);
  var keywords = document.getElementById('kr-keywords').value.trim();
  if (!cultivarId) { toast('品種を選択してください'); return; }

  var c = allCultivars.find(function(x) { return x.id === cultivarId; });
  if (!c) return;

  document.getElementById('kr-loading').classList.remove('hidden');
  document.getElementById('kr-results').classList.add('hidden');
  krPendingOrigins = null;
  krSelectedCultivar = null;

  try {
    var session = (await sb.auth.getSession()).data.session;
    var token = session ? session.access_token : SUPABASE_ANON_KEY;
    var res = await fetch(SUPABASE_URL + '/functions/v1/research-origin', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'Authorization': 'Bearer ' + token },
      body: JSON.stringify({
        cultivar_id: c.id,
        cultivar_name: c.cultivar_name,
        genus: c.genus,
        type: c.type,
        keywords: keywords,
        preview: true,
        youtube_channels: Object.keys(krYtSelected).length > 0 ? Object.keys(krYtSelected).map(function(id) { return { id: id, name: krYtSelected[id] }; }) : null
      })
    });
    var data = await res.json();
    document.getElementById('kr-loading').classList.add('hidden');

    if (!data.success || !data.origins || data.origins.length === 0) {
      toast('由来情報が見つかりませんでした');
      return;
    }

    krPendingOrigins = data.origins;
    krSelectedCultivar = c;
    renderKRResults(data.origins, c);
    document.getElementById('kr-results').classList.remove('hidden');
  } catch (e) {
    document.getElementById('kr-loading').classList.add('hidden');
    toast('エラー: ' + e.message);
  }
});

function renderKRResults(origins, cultivar) {
  var html = '<div style="margin-bottom:var(--space-sm);"><strong>' + escapeHtml(cultivar.cultivar_name) + '</strong> (' + cultivar.type + ' / ' + (cultivar.genus || '') + ')</div>';
  origins.forEach(function(o, idx) {
    html += '<div style="background:#fff;border:1px solid #e0e0e0;border-radius:6px;padding:var(--space-sm);margin-bottom:var(--space-sm);">';
    html += '<div style="display:flex;align-items:center;gap:var(--space-xs);margin-bottom:var(--space-xs);">';
    html += '<span style="font-weight:700;">由来 #' + (idx + 1) + '</span>';
    if (o.source_tier) html += ' ' + tierBadge(o.source_tier);
    if (o.trust != null) {
      html += ' <span style="color:' + trustColor(o.trust) + ';font-weight:700;">' + o.trust + '%</span>';
    }
    if (o.source_name) html += ' <span style="color:#666;font-size:0.8rem;">(' + escapeHtml(o.source_name) + ')</span>';
    html += '</div>';

    // Structured data summary
    var structHtml = structuredSummaryHtml(o.structured, cultivar.type, o);
    if (structHtml) html += '<div style="font-size:0.85rem;margin-bottom:var(--space-xs);">' + structHtml + '</div>';

    // Sources
    if (o.sources && o.sources.length) {
      html += '<div style="font-size:0.8rem;color:#888;">ソース: ';
      o.sources.forEach(function(s, si) {
        if (si > 0) html += ', ';
        if (s.url) {
          html += '<a href="' + escapeHtml(s.url) + '" target="_blank" rel="noopener">' + escapeHtml(s.label || s.name || s.url) + '</a>';
        } else {
          html += escapeHtml(s.label || s.name || '');
        }
      });
      html += '</div>';
    }
    html += '</div>';
  });
  document.getElementById('kr-result-content').innerHTML = html;
}

document.getElementById('btn-kr-accept').addEventListener('click', async function() {
  if (!krPendingOrigins || !krSelectedCultivar) return;
  if (!confirm('このリサーチ結果を「' + krSelectedCultivar.cultivar_name + '」の由来として採用しますか？')) return;

  try {
    // Get current origins and merge (keep existing manual/user origins, replace AI ones)
    var existing = (krSelectedCultivar.origins || []).filter(function(o) {
      return o.source_type === 'manual' || (o.author && o.author.isAI === false);
    });
    var merged = existing.concat(krPendingOrigins);
    merged.sort(function(a, b) { return (b.trust || 0) - (a.trust || 0); });

    var result = await sb.from('cultivars').update({
      origins: merged,
      ai_status: 'completed',
      ai_research_data: {
        research_source: 'keyword-research',
        origins_count: merged.length,
        best_trust: merged[0] ? merged[0].trust : 0,
        researched_at: new Date().toISOString()
      },
      updated_at: new Date().toISOString()
    }).eq('id', krSelectedCultivar.id);

    if (result.error) throw result.error;
    toast('由来を採用しました');
    document.getElementById('kr-results').classList.add('hidden');
    krPendingOrigins = null;
    krSelectedCultivar = null;
    loadAllCultivars();
  } catch (e) {
    toast('保存エラー: ' + e.message);
  }
});

document.getElementById('btn-kr-reject').addEventListener('click', function() {
  krPendingOrigins = null;
  krSelectedCultivar = null;
  document.getElementById('kr-results').classList.add('hidden');
  toast('リサーチ結果を破棄しました');
});
