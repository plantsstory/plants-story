
// Inline field error helpers
function showFieldError(input, message) {
  if (!input) return;
  input.classList.add('form-input--invalid');
  var err = input.parentNode.querySelector('.field-error');
  if (!err) {
    err = document.createElement('div');
    err.className = 'field-error';
    input.parentNode.appendChild(err);
  }
  err.textContent = message;
  err.classList.add('visible');
}
function clearFieldError(input) {
  if (!input) return;
  input.classList.remove('form-input--invalid');
  var err = input.parentNode.querySelector('.field-error');
  if (err) err.classList.remove('visible');
}
function clearAllFieldErrors(container) {
  if (!container) return;
  container.querySelectorAll('.form-input--invalid').forEach(function(el) { el.classList.remove('form-input--invalid'); });
  container.querySelectorAll('.field-error.visible').forEach(function(el) { el.classList.remove('visible'); });
}

// Tab switching for genus pages (Species/Clones vs My Seedlings)
document.addEventListener('click', function(e) {
  var tab = e.target.closest('.genus-tab');
  if (!tab) return;
  var tabBar = tab.parentElement;
  var genusContent = tabBar.closest('.genus-content');
  if (!genusContent) return;
  tabBar.querySelectorAll('.genus-tab').forEach(function(t) { t.classList.remove('active'); });
  tab.classList.add('active');
  var view = tab.getAttribute('data-tab');
  genusContent.querySelectorAll('[data-genus-view]').forEach(function(v) {
    v.style.display = v.getAttribute('data-genus-view') === view ? '' : 'none';
  });
  // Reset search, type filter, and re-paginate for the newly active view
  var activeView = typeof getActiveView === 'function' ? getActiveView(genusContent) : genusContent;
  var searchInput = activeView.querySelector('.search-bar__input');
  if (searchInput) searchInput.value = '';
  var filterChips = activeView.querySelectorAll('.filter-chip');
  filterChips.forEach(function(c) { c.classList.remove('active'); });
  var allChip = activeView.querySelector('.filter-chip[data-filter-type="all"]');
  if (allChip) allChip.classList.add('active');
  filterGenusRows(genusContent, '');
  paginateGenus(genusContent, 1);
});

// Hamburger menu (with ARIA state + Escape to close)
(function() {
  var hamburger = document.getElementById('hamburger');
  var mobileNav = document.getElementById('mobileNav');
  hamburger.setAttribute('aria-expanded', 'false');
  hamburger.setAttribute('aria-controls', 'mobileNav');
  hamburger.addEventListener('click', function() {
    var open = mobileNav.classList.toggle('open');
    hamburger.setAttribute('aria-expanded', open ? 'true' : 'false');
  });
  document.addEventListener('keydown', function(e) {
    if (e.key === 'Escape' && mobileNav.classList.contains('open')) {
      mobileNav.classList.remove('open');
      hamburger.setAttribute('aria-expanded', 'false');
      hamburger.focus();
    }
  });
})();

// ---- Genus search input listeners (event delegation, debounced for server-side) ----
var _genusSearchTimer = null;
document.addEventListener('input', function(e) {
  if (!e.target.matches('.genus-content .search-bar__input')) return;
  var genusEl = e.target.closest('.genus-content');
  if (!genusEl) return;
  clearTimeout(_genusSearchTimer);
  var slug = genusEl.id.replace('genus-', '');
  var hasData = (_genusItems[slug] || []).length > 0;
  if (hasData) {
    // In-memory: filter instantly
    filterGenusRows(genusEl, e.target.value);
    paginateGenus(genusEl, 1);
  } else {
    // Server-side: debounce 300ms to avoid excessive RPC calls
    _genusSearchTimer = setTimeout(function() {
      paginateGenus(genusEl, 1);
    }, 300);
  }
});

// ---- Top page global search ----
(function() {
  var heroSearch = document.querySelector('.masthead .search-bar__input');
  var heroBtn = document.querySelector('.masthead .search-bar__btn');
  if (heroSearch) {
    heroSearch.addEventListener('keydown', function(e) {
      if (e.key === 'Enter') {
        e.preventDefault();
        globalSearch(this.value);
      }
    });
  }
  if (heroBtn) {
    heroBtn.addEventListener('click', function(e) {
      e.preventDefault();
      e.stopPropagation();
      if (heroSearch) globalSearch(heroSearch.value);
    });
  }
})();

// ---- Genus search button click (event delegation for dynamic content) ----
document.addEventListener('click', function(e) {
  var btn = e.target.closest('.genus-content .search-bar__btn');
  if (!btn) return;
  e.preventDefault();
  e.stopPropagation();
  var genusEl = btn.closest('.genus-content');
  var input = genusEl ? genusEl.querySelector('.search-bar__input') : null;
  if (genusEl && input) {
    filterGenusRows(genusEl, input.value);
    paginateGenus(genusEl, 1);
  }
});

// ---- Initialize pagination on load (deferred for dynamic genus content) ----
// Pagination is initialized after genera load via refreshGenusUI()

// Chip toggle (event delegation for dynamic content)
document.addEventListener('click', function(e) {
  var chip = e.target.closest('.chip');
  if (!chip) return;
  var group = chip.closest('.chips');
  if (group) {
    group.querySelectorAll('.chip').forEach(function(c) {
      c.classList.remove('active');
      c.setAttribute('aria-pressed', 'false');
    });
  }
  chip.classList.add('active');
  chip.setAttribute('aria-pressed', 'true');
});

// Vote button handler (persists to Supabase with server-side duplicate prevention)
document.addEventListener('click', function(e) {
  var btn = e.target.closest('.vote-btn');
  if (!btn) return;
  if (!rateLimit('vote', 3000)) { showToast(t('rate_limit_wait'), true); return; }
  var sb = window._supabaseClient;
  if (!sb) return;

  // Require login to vote
  if (!window._currentUser) {
    showToast(t('login_required_vote') || '投票にはログインが必要です', true);
    return;
  }

  var originIdx = parseInt(btn.getAttribute('data-origin-idx'), 10);
  var originId = btn.getAttribute('data-origin-id') || '';
  if (isNaN(originIdx) && !originId) return;
  var h1 = document.querySelector('#page-cultivar h1');
  if (!h1) return;
  var cultivarName = h1Key(h1);
  var voteType = btn.getAttribute('data-vote') === 'agree' ? 'agree' : 'disagree';

  btn.disabled = true;
  // by the record's id, once per person (a second tap takes the vote back); a record without an id yet goes by its place
  var voteCall = originId
    ? sb.rpc('cast_origin_vote_by_id', { p_cultivar_name: cultivarName, p_origin_id: originId, p_vote_type: voteType })
    : sb.rpc('cast_origin_vote', { p_cultivar_name: cultivarName, p_origin_idx: originIdx, p_vote_type: voteType });
  voteCall.then(function(res) {
    if (res.error) { btn.disabled = false; showToast(t('toast_vote_failed'), true); return; }
    var result = res.data;
    if (!result || !result.success) { btn.disabled = false; showToast(result && result.error ? result.error : t('toast_vote_failed'), true); return; }

    trackEvent('origin_vote', { cultivar_name: cultivarName, vote_type: voteType });
    // Update vote button states based on server response
    var voteGroup = btn.closest('.vote-group');
    if (voteGroup) {
      var agreeBtn = voteGroup.querySelector('[data-vote="agree"]');
      var disagreeBtn = voteGroup.querySelector('[data-vote="disagree"]');
      // Clear all active states
      if (agreeBtn) { agreeBtn.classList.remove('vote-btn--active'); agreeBtn.setAttribute('aria-pressed', 'false'); }
      if (disagreeBtn) { disagreeBtn.classList.remove('vote-btn--active-down'); disagreeBtn.setAttribute('aria-pressed', 'false'); }
      // Set active state based on server's user_vote
      if (result.user_vote === 'agree' && agreeBtn) { agreeBtn.classList.add('vote-btn--active'); agreeBtn.setAttribute('aria-pressed', 'true'); }
      if (result.user_vote === 'disagree' && disagreeBtn) { disagreeBtn.classList.add('vote-btn--active-down'); disagreeBtn.setAttribute('aria-pressed', 'true'); }
      // Update counts from authoritative server values (a count of 0 shows no badge)
      function setBadge(b, n) {
        if (!b || typeof n !== 'number') return;
        var badge = b.querySelector('.vote-btn__badge');
        if (n > 0) { if (!badge) { badge = document.createElement('span'); badge.className = 'vote-btn__badge'; b.appendChild(document.createTextNode(' ')); b.appendChild(badge); } badge.textContent = n; }
        else if (badge) badge.remove();
      }
      setBadge(agreeBtn, result.new_agree);
      setBadge(disagreeBtn, result.new_disagree);
    }

    // Update in-memory data
    var _cd = cultivarData[cultivarName];
    var _rec = null;
    if (_cd && _cd.origins) {
      _rec = originId ? _cd.origins.filter(function(o) { return o && o.id === originId; })[0] : _cd.origins[originIdx];
      if (_rec && originId) originIdx = _cd.origins.indexOf(_rec);
    }
    if (_rec) {
      if (typeof result.new_agree === 'number') _rec.votes = { agree: result.new_agree, disagree: result.new_disagree };
      if (typeof result.new_trust === 'number') {
        _rec.trust = result.new_trust;
        if (typeof result.base_trust === 'number') _rec.base_trust = result.base_trust;
      }
    }
    // Animate trust bar update
    if (typeof result.new_trust === 'number') {
      var trustEl = document.querySelector('[data-trust-idx="' + originIdx + '"]');
      if (trustEl) {
        var fill = trustEl.querySelector('.trust__fill');
        var label = trustEl.querySelector('.trust__label');
        if (fill) {
          fill.style.transition = 'width 0.5s ease, background-color 0.5s ease';
          fill.style.width = result.new_trust + '%';
          fill.className = 'trust__fill ' + getTrustClass(result.new_trust);
        }
        if (label) label.textContent = result.new_trust + '%';
        else if (trustEl.classList.contains('record__trust')) { trustEl.textContent = window.trustWords ? window.trustWords(result.new_trust) : result.new_trust + '%'; trustEl.title = result.new_trust + '%'; trustEl.className = 'record__trust ' + getTrustClass(result.new_trust); }
      }
    }
    btn.disabled = false;
  }).catch(function() { btn.disabled = false; });
});

// Add origin form toggle
const btnAddOrigin = document.getElementById('btn-add-origin');
const btnCancelOrigin = document.getElementById('btn-cancel-origin');
const addOriginToggle = document.getElementById('add-origin-toggle');
const addOriginForm = document.getElementById('add-origin-form');
if (btnAddOrigin) {
  btnAddOrigin.addEventListener('click', function() {
    var _h = document.querySelector('#page-cultivar h1');
    if (window.requireLogin && !window.requireLogin({ a: 'record', k: _h ? h1Key(_h) : '' })) return;
    addOriginToggle.style.display = 'none';
    addOriginForm.style.display = 'block';
    // Show type-specific fields based on current cultivar type
    var h1 = document.querySelector('#page-cultivar h1');
    var cName = h1 ? h1Key(h1) : '';
    var cData = cultivarData[cName] || cultivarData[cName + ' [Seedling]'];
    var cType = cData ? (cData._type || 'species') : 'species';
    ['ao-species-fields','ao-clone-fields','ao-hybrid-fields','ao-seedling-fields'].forEach(function(id) {
      var el = document.getElementById(id);
      if (el) { el.style.display = 'none'; el.classList.add('d-none'); }
    });
    var showId = 'ao-' + cType + '-fields';
    var showEl = document.getElementById(showId);
    if (showEl) { showEl.style.display = ''; showEl.classList.remove('d-none'); }
  });
}
// "記録を追加" in the action row and the empty plate CTA delegate to the existing buttons
var btnAddRecord = document.getElementById('detail-add-record-btn');
// on a phone the form opens as a full-screen sheet: moved into #record-sheet and back on close (ids unchanged, T126)
function recordSheetWanted() { return window.matchMedia && window.matchMedia('(max-width: 640px)').matches && typeof HTMLDialogElement !== 'undefined'; }
var _recordFormHome = null, _recordScrollY = 0;
function openRecordSheet() {
  var dlg = document.getElementById('record-sheet'), body = document.getElementById('record-sheet-body');
  if (!dlg || !body || !addOriginForm || dlg.open) return;
  _recordFormHome = { parent: addOriginForm.parentNode, next: addOriginForm.nextSibling };
  _recordScrollY = window.scrollY;
  var h1 = document.querySelector('#page-cultivar h1');
  document.getElementById('record-sheet-name').innerHTML = h1 ? h1.innerHTML : '';
  body.appendChild(addOriginForm);
  dlg.showModal();
  var desc = document.getElementById('ao-description'); if (desc) setTimeout(function() { desc.focus(); }, 60);
}
// 「続ける」 after Back closed the sheet: the form was moved back with what was typed in it
window.aoReopenRecordSheet = function() { openRecordSheet(); };
window.closeRecordSheet = function() {
  var dlg = document.getElementById('record-sheet');
  if (!dlg || !_recordFormHome) return;
  _recordFormHome.parent.insertBefore(addOriginForm, _recordFormHome.next);
  _recordFormHome = null;
  if (dlg.open) dlg.close();
  window.scrollTo(0, _recordScrollY);
};
(function() {
  var dlg = document.getElementById('record-sheet');
  if (!dlg) return;
  document.getElementById('record-sheet-close').addEventListener('click', function() {
    var cancel = document.getElementById('btn-cancel-origin'); if (cancel) cancel.click(); else window.closeRecordSheet();
  });
  dlg.addEventListener('cancel', function(e) { e.preventDefault(); window.closeRecordSheet(); });
})();
if (btnAddRecord && btnAddOrigin) {
  btnAddRecord.addEventListener('click', function() {
    var _h = document.querySelector('#page-cultivar h1');
    if (window.requireLogin && !window.requireLogin({ a: 'record', k: _h ? h1Key(_h) : '' })) return;
    if (addOriginForm && addOriginForm.style.display !== 'block') btnAddOrigin.click();
    if (recordSheetWanted()) { openRecordSheet(); return; }
    var sec = document.getElementById('add-origin-section');
    if (sec) sec.scrollIntoView({ behavior: 'smooth', block: 'start' });
  });
}
// the preview label's link (T148) opens the photo sheet too
var plateLabelLink = document.querySelector('[data-pv-photo]');
if (plateLabelLink) plateLabelLink.addEventListener('click', function(e) { e.preventDefault(); var b = document.getElementById('detail-add-photo-btn'); if (b) b.click(); });
var plateEmptyCta = document.getElementById('plate-empty-cta');
if (plateEmptyCta) {
  plateEmptyCta.addEventListener('click', function(e) {
    e.preventDefault();
    var b = document.getElementById('detail-add-photo-btn');
    if (b) b.click();
  });
}
if (btnCancelOrigin) {
  btnCancelOrigin.addEventListener('click', function() {
    addOriginToggle.style.display = 'block';
    addOriginForm.style.display = 'none';
    if (window.closeRecordSheet) window.closeRecordSheet();
  });
}

// Formula unknown checkbox toggle
const formulaUnknown = document.getElementById('formula-unknown');
const formulaInputs = document.getElementById('formula-inputs');
if (formulaUnknown && formulaInputs) {
  formulaUnknown.addEventListener('change', function() {
    if (this.checked) {
      formulaInputs.style.opacity = '0.4';
      formulaInputs.style.pointerEvents = 'none';
    } else {
      formulaInputs.style.opacity = '1';
      formulaInputs.style.pointerEvents = 'auto';
    }
  });
}

// ========================================
// i18n TRANSLATION SYSTEM
// ========================================
var translations = {};
// Default language: Japanese only for ja* browsers; every other locale starts in English
// crawlers read the Japanese archive (the English version is frozen and has no URL of its own)
var _isCrawler = /bot|crawl|spider|slurp|Google-InspectionTool|Lighthouse/i.test(navigator.userAgent || '');
// a browser with site storage turned off has no localStorage (11-18: this line stopped the whole file)
var currentLang = (function() { try { return localStorage.getItem('plants-story-lang'); } catch (e) { return null; } })() || (_isCrawler || String(navigator.language || '').toLowerCase().indexOf('ja') === 0 ? 'jp' : 'en');

// Load translations asynchronously (non-blocking)
var _translationsReady = fetch('i18n/translations.json?v=20261204j')
  .then(function(res) { return res.json(); })
  .then(function(data) {
    translations = data;
    // Apply language once translations are loaded
    applyLanguage(currentLang);
    // the word list can arrive before the end of the page is read (dialogs sit after the scripts): once more then
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', function() { applyLanguage(currentLang); });
  })
  .catch(function() {});

function t(key) {
  var entry = translations[key];
  return entry ? (entry[currentLang] || entry.jp) : key;
}

// Get species badge text based on cultivar name (aff., sp., cf., etc.)
function getSpeciesBadgeText(name) {
  if (!name) return t('badge_species');
  var lower = name.toLowerCase();
  if (/\baff\b\.?/.test(lower)) return 'aff.';
  if (/\bsp\b\.?/.test(lower)) return 'sp.';
  if (/\bcf\b\.?/.test(lower)) return 'cf.';
  return t('badge_species');
}

function applyLanguage(lang) {
  currentLang = lang;
  try { localStorage.setItem('plants-story-lang', lang); } catch (e) {}
  document.documentElement.lang = (lang === 'en') ? 'en' : 'ja';

  // Static text elements
  document.querySelectorAll('[data-i18n]').forEach(function(el) {
    var key = el.getAttribute('data-i18n');
    var entry = translations[key];
    if (!entry) return;
    var text = entry[lang] || entry.jp;
    if (entry.html) {
      el.innerHTML = text;
    } else {
      el.textContent = text;
    }
  });

  // Lists (data-i18n-list: newline-separated items as <li>)
  document.querySelectorAll('[data-i18n-list]').forEach(function(el) {
    var key = el.getAttribute('data-i18n-list');
    var entry = translations[key];
    if (!entry) return;
    var text = entry[lang] || entry.jp;
    var items = text.split('\n');
    el.innerHTML = '';
    items.forEach(function(item) {
      var li = document.createElement('li');
      li.textContent = item;
      el.appendChild(li);
    });
  });

  // HTML blocks (data-i18n-html: newline-separated items as <p>)
  document.querySelectorAll('[data-i18n-html]').forEach(function(el) {
    var key = el.getAttribute('data-i18n-html');
    var entry = translations[key];
    if (!entry) return;
    var text = entry[lang] || entry.jp;
    var lines = text.split('\n');
    el.innerHTML = '';
    lines.forEach(function(line) {
      var p = document.createElement('p');
      p.textContent = line;
      el.appendChild(p);
    });
  });

  // Placeholders
  document.querySelectorAll('[data-i18n-placeholder]').forEach(function(el) {
    var key = el.getAttribute('data-i18n-placeholder');
    var entry = translations[key];
    if (entry) el.placeholder = entry[lang] || entry.jp;
  });

  // Every language button (the header one is hidden; the footer one is the one people see) names the language it
  // switches to
  document.querySelectorAll('.header__lang').forEach(function(b) {
    b.textContent = (lang === 'en') ? '日本語' : 'English';
    b.setAttribute('lang', lang === 'en' ? 'ja' : 'en');
  });

  // Text without a data-i18n key (js/ui-en.js)
  if (typeof window.aoUiLanguage === 'function') window.aoUiLanguage(lang);

  // Re-render dynamic content
  refreshDynamicText();
}

function refreshDynamicText() {
  // Re-paginate visible genus (updates count text)
  var visibleGenus = document.querySelector('.genus-content[style*="block"]') || document.getElementById('genus-anthurium');
  if (visibleGenus) paginateGenus(visibleGenus);

  // Re-render origins if on cultivar page
  var cultivarPage = document.getElementById('page-cultivar');
  if (cultivarPage && cultivarPage.classList.contains('active')) {
    var h1 = cultivarPage.querySelector('h1');
    if (h1 && cultivarData[h1Key(h1)]) {
      renderOrigins(h1Key(h1));
    }
  }

  if (typeof window.refreshToolsLang === 'function') window.refreshToolsLang();
}

// (count text is now handled inside paginateGenus directly)

// Wire up language toggle button
var _mastLang = document.getElementById('masthead-lang');
// One listener for every language button: only the first (hidden) one had a listener, so the footer button
// people press did nothing (site check 2026-11-26)
function _toggleLanguage(e) {
  if (e) e.preventDefault();
  var go = function() { applyLanguage(currentLang === 'jp' ? 'en' : 'jp'); };
  // before the word list arrives, wait for it so the switch shows at once
  if (_translationsReady && !Object.keys(translations).length) _translationsReady.then(go); else go();
}
if (_mastLang) _mastLang.addEventListener('click', _toggleLanguage);
document.addEventListener('click', function(e) {
  if (e.target.closest && e.target.closest('.header__lang')) _toggleLanguage(e);
});

// Language is applied after translations load (see _translationsReady above)

// ========================================
// SORT FUNCTIONALITY (event delegation for dynamic content)
// ========================================
document.addEventListener('click', function(e) {
  var chip = e.target.closest('.genus-content .chips .chip');
  if (!chip || chip.classList.contains('filter-chip')) return;
  var genusEl = chip.closest('.genus-content');
  if (!genusEl) return;
  // Sort is now handled inside paginateGenus based on active chip
  paginateGenus(genusEl, 1);
});

// ========================================
// TYPE FILTER FUNCTIONALITY
// ========================================
document.addEventListener('click', function(e) {
  var chip = e.target.closest('.genus-content .filter-chip');
  if (!chip) return;
  var genusEl = chip.closest('.genus-content');
  if (!genusEl) return;
  // Toggle active state within filter chips group
  var filterChips = chip.closest('.filter-chips');
  if (filterChips) {
    filterChips.querySelectorAll('.filter-chip').forEach(function(c) { c.classList.remove('active'); });
  }
  chip.classList.add('active');
  // Re-apply text search + type filter
  var searchInput = genusEl.querySelector('.search-bar__input');
  var query = searchInput ? searchInput.value : '';
  filterGenusRows(genusEl, query);
  paginateGenus(genusEl, 1);
});

// ========================================
// RECENTLY ADDED CARDS - Fix navigation
// ========================================
document.querySelectorAll('#page-top .grid--3 .card--clickable').forEach(function(card) {
  var nameEl = card.querySelector('.font-bold');
  if (nameEl && !card.closest('.genus-card')) {
    card.addEventListener('click', function(e) {
      e.preventDefault();
      e.stopPropagation();
      var name = nameEl.textContent.trim();
      if (cultivarData[name]) {
        // Determine badge type from data
        var data = cultivarData[name];
        var fakeRow = document.createElement('div');
        var badgeClass = 'badge--species';
        if (data.formula) badgeClass = 'badge--hybrid';
        fakeRow.innerHTML = '<span class="badge ' + badgeClass + '"></span>';
        updateCultivarDetail(name, fakeRow);
        navigateTo('cultivar', { cultivar: name, _skipUpdate: true }, true);
      }
    });
  }
});

// ========================================
// SEARCH PAGE GENUS FILTER CHIPS
// ========================================
document.addEventListener('click', function(e) {
  var chip = e.target.closest('#search-chips .chip');
  if (!chip) return;
  var genusFilter = chip.getAttribute('data-genus');
  var resultCard = document.getElementById('search-cultivar-list');
  if (!resultCard) return;
  // Update active state
  document.querySelectorAll('#search-chips .chip').forEach(function(c) { c.classList.remove('active'); });
  chip.classList.add('active');
  // Filter rows
  var rows = resultCard.querySelectorAll('.cultivar-row');
  rows.forEach(function(row) {
    if (!genusFilter || genusFilter === 'all') {
      row.style.display = '';
    } else {
      row.style.display = (row.getAttribute('data-genus') === genusFilter) ? '' : 'none';
    }
  });
});

// ========================================
// CONTRIBUTE FORM - Full functionality
// ========================================
(function() {
  var contributeGenus = document.querySelector('#page-contribute .form-select');
  var contributeName = document.getElementById('cultivar-name-input');
  // Set aria-required on required fields
  if (contributeGenus) contributeGenus.setAttribute('aria-required', 'true');
  if (contributeName) contributeName.setAttribute('aria-required', 'true');
  var duplicateAlert = document.getElementById('duplicate-alert');
  var contributeDesc = document.getElementById('sf-notes'); // 補足欄
  var contributeSourceInput = document.querySelector('#page-contribute input[type="url"]');
  var contributeSourceBtn = contributeSourceInput ? contributeSourceInput.parentElement.querySelector('.btn--secondary') : null;
  var contributeSourceList = document.querySelector('#page-contribute .source-list');
  var submitBtn = document.querySelector('#page-contribute .btn--primary.btn--block');
  // Type-specific field containers
  var speciesFields = document.getElementById('species-fields');
  var cloneFields = document.getElementById('clone-fields');
  var hybridFields = document.getElementById('hybrid-fields');
  var seedlingFields = document.getElementById('seedling-fields');
  // Formula inputs per type (clone uses #formula-inputs, hybrid uses #hybrid-formula-inputs, seedling uses #seedling-formula-inputs)
  var formulaSection = document.querySelector('#page-contribute #formula-inputs');
  var formulaParentA, formulaParentB;
  if (formulaSection) {
    var inputs = formulaSection.querySelectorAll('.form-input');
    formulaParentA = inputs[0];
    formulaParentB = inputs[1];
  }
  // Hybrid formula
  var hybridFormulaSection = document.getElementById('hybrid-formula-inputs');
  var hybridFormulaA, hybridFormulaB;
  if (hybridFormulaSection) {
    var hInputs = hybridFormulaSection.querySelectorAll('.form-input');
    hybridFormulaA = hInputs[0];
    hybridFormulaB = hInputs[1];
  }
  // Seedling formula
  var seedlingFormulaSection = document.getElementById('seedling-formula-inputs');
  var seedlingFormulaA, seedlingFormulaB;
  if (seedlingFormulaSection) {
    var sInputs = seedlingFormulaSection.querySelectorAll('.form-input');
    seedlingFormulaA = sInputs[0];
    seedlingFormulaB = sInputs[1];
  }
  // Helper to get active formula inputs based on type
  function getActiveFormula(type) {
    if (type === 'hybrid') return { a: hybridFormulaA, b: hybridFormulaB };
    if (type === 'seedling') return { a: seedlingFormulaA, b: seedlingFormulaB };
    if (type === 'clone') return { a: formulaParentA, b: formulaParentB };
    return { a: null, b: null };
  }

  // Sources management
  var contributeSources = [];

  // ---- Edit mode state ----
  var editMode = false;
  var editCultivarKey = null; // original full name (key in cultivarData)
  var editCultivarId = null;  // DB id for delete
  var contributePageTitle = document.getElementById('contribute-page-title');
  var contributePageDesc = document.getElementById('contribute-page-desc');
  var contributeSubmitBtn = document.getElementById('contribute-submit-btn');

  window.enterEditMode = function(cultivarName, _unused, cultivarIdFromDetail) {
    // Find the cultivar in data - try exact match first, then with [Seedling] suffix
    var data = cultivarData[cultivarName] || cultivarData[cultivarName + ' [Seedling]'];
    var key = cultivarData[cultivarName] ? cultivarName : (cultivarData[cultivarName + ' [Seedling]'] ? cultivarName + ' [Seedling]' : null);
    if (!data || !key) {
      // Fallback: search case-insensitively
      Object.keys(cultivarData).forEach(function(k) {
        if (k.replace(' [Seedling]', '') === cultivarName) {
          data = cultivarData[k];
          key = k;
        }
      });
    }
    if (!data || !key) return;
    // If this is a seedling, ensure key includes [Seedling] suffix (DB stores it that way)
    if (data._type === 'seedling' && key.indexOf('[Seedling]') === -1) {
      var seedlingKey = key + ' [Seedling]';
      if (cultivarData[seedlingKey]) {
        key = seedlingKey;
      } else {
        // Also register under the [Seedling] key for consistency
        cultivarData[seedlingKey] = data;
        key = seedlingKey;
      }
    }

    editMode = true;
    editCultivarKey = key;
    editCultivarId = cultivarIdFromDetail || null;

    // Update page title and button
    if (contributePageTitle) contributePageTitle.textContent = t('edit_title');
    if (contributePageDesc) contributePageDesc.textContent = t('edit_desc');
    if (contributeSubmitBtn) contributeSubmitBtn.textContent = t('btn_update');

    // Determine genus and short name
    var genus = '';
    var shortName = '';
    var type = data._type || 'species';
    (window._generaData || []).forEach(function(gObj) {
      if (key.toLowerCase().startsWith(gObj.name.toLowerCase())) {
        genus = gObj.name;
        shortName = key.replace(gObj.name + ' ', '').replace(' [Seedling]', '').replace(/^'|'$/g, '');
      }
    });

    // Pre-fill genus
    if (contributeGenus && genus) {
      contributeGenus.value = genus;
      contributeGenus.dispatchEvent(new Event('change'));
    }

    // Pre-fill name (and the split name builder)
    if (contributeName) contributeName.value = shortName;
    if (window.nameBuilderParse) window.nameBuilderParse(shortName, type);

    // Pre-fill type
    var typeRadio = document.querySelector('#page-contribute input[name="cultivar-type"][value="' + type + '"]');
    if (typeRadio) {
      typeRadio.checked = true;
      typeRadio.dispatchEvent(new Event('change'));
    }
    if (window.aoSetKind && window.EntryMeta) window.aoSetKind(window.EntryMeta.parentage({ type: type, tags: (data && data._tags) || [] }), type === 'clone');

    // Pre-fill structured fields from first non-formula origin
    var editStructured = null;
    if (data.origins) {
      for (var i = 0; i < data.origins.length; i++) {
        if (data.origins[i]._type !== 'formula' && data.origins[i].structured) {
          editStructured = data.origins[i].structured;
          break;
        }
      }
    }

    // Pre-fill 補足欄 (shared textarea)
    if (contributeDesc) {
      contributeDesc.value = '';
      // only the notes themselves: copying the body here made notes repeat the text on save (BOARD 10-08)
      if (editStructured && editStructured.notes) contributeDesc.value = editStructured.notes;
    }

    // Pre-fill type-specific structured fields
    if (editStructured) {
      if (type === 'species') {
        var v;
        if (editStructured.species_subcategory) setSubcategory(editStructured.species_subcategory);
        v = document.getElementById('sf-author-name'); if (v) v.value = editStructured.author_name || '';
        v = document.getElementById('sf-publication-year'); if (v) v.value = editStructured.publication_year || '';
        v = document.getElementById('sf-collector'); if (v) v.value = editStructured.collector || '';
        v = document.getElementById('sf-collection-year'); if (v) v.value = editStructured.collection_year || '';
        v = document.getElementById('sf-type-locality'); if (v) v.value = editStructured.type_locality || '';
        v = document.getElementById('sf-known-habitats'); if (v) v.value = editStructured.known_habitats || '';
      } else if (type === 'clone') {
        var v;
        v = document.getElementById('sf-clone-namer'); if (v) v.value = editStructured.namer || '';
        v = document.getElementById('sf-clone-naming-year'); if (v) v.value = editStructured.naming_year || '';
      } else if (type === 'hybrid') {
        var v;
        v = document.getElementById('sf-hybrid-breeder'); if (v) v.value = editStructured.breeder || '';
        v = document.getElementById('sf-hybrid-naming-year'); if (v) v.value = editStructured.naming_year || '';
      } else if (type === 'seedling') {
        var v;
        v = document.getElementById('sf-sowing-date'); if (v) v.value = editStructured.sowing_date || '';
      }
    }

    // Pre-fill formula from structured or legacy data.formula
    var editFormula = (editStructured && editStructured.formula) || data.formula;
    if (editFormula) {
      var f = getActiveFormula(type);
      if (f.a) f.a.value = editFormula.parentA || '';
      if (f.b) f.b.value = editFormula.parentB || '';
    }

    // Pre-fill creator name
    var creatorInput = document.getElementById('creator-name-input');
    if (creatorInput) {
      creatorInput.value = (editStructured && editStructured.breeder) || (data.formula && data.formula.creatorName) || data._creatorName || '';
    }

    // Pre-fill citation links into source list
    if (editStructured && editStructured.citation_links && editStructured.citation_links.length > 0) {
      contributeSources = editStructured.citation_links.map(function(l) { return typeof l === 'string' ? l : l.url; });
      renderContributeSources();
    }

    // Pre-fill parent photos (show existing images in preview with × to remove)
    if (data.formula && type === 'seedling') {
      var _sb = window._supabaseClient;
      ['mother', 'father'].forEach(function(role) {
        var photoPath = role === 'mother' ? data.formula.motherPhoto : data.formula.fatherPhoto;
        var preview = document.getElementById(role + '-preview');
        var uploadArea = document.getElementById(role + '-upload');
        var fileInput = document.getElementById(role + '-photo-input');
        if (photoPath && _sb && preview) {
          var url = _sb.storage.from('gallery-images').getPublicUrl(photoPath).data.publicUrl;
          preview.innerHTML = '<div class="photo-preview">' +
            '<img src="' + url + '" class="photo-preview__img" alt="選んだ写真（タップで変更）" title="クリックで写真を変更">' +
            '<span class="photo-tap-hint" aria-hidden="true">タップで変更</span>' +
            '<button type="button" class="parent-photo-remove photo-preview__remove" aria-label="この写真を外す">&times;</button>' +
            '</div>';
          if (uploadArea) uploadArea.style.display = 'none';
          // Click image to replace
          preview.querySelector('img').addEventListener('click', function() {
            if (fileInput) fileInput.click();
          });
          // Click × to remove
          preview.querySelector('.parent-photo-remove').addEventListener('click', function(e) {
            e.stopPropagation();
            preview.innerHTML = '';
            if (uploadArea) uploadArea.style.display = '';
            if (role === 'mother') { motherPhotoFile = null; data.formula.motherPhoto = null; }
            else { fatherPhotoFile = null; data.formula.fatherPhoto = null; }
          });
        }
      });
    }

    // Pre-fill sources from first non-formula origin
    contributeSources = [];
    if (data.origins) {
      for (var i = 0; i < data.origins.length; i++) {
        if (data.origins[i]._type !== 'formula' && data.origins[i].sources) {
          data.origins[i].sources.forEach(function(s) {
            if (s.text) contributeSources.push(s.text);
          });
          break;
        }
      }
    }
    renderContributeSources();

    // Pre-load existing gallery images as previews with × to delete
    var editDisplayName = key.replace(' [Seedling]', '');
    var _sbForGallery = window._supabaseClient;
    if (_sbForGallery) {
      _sbForGallery.from('cultivar_images')
        .select('id, storage_path, caption, link_url, display_order')
        .eq('cultivar_name', editDisplayName)
        .order('display_order', { ascending: true })
        .order('created_at', { ascending: false })
        .then(function(res) {
          if (res.error || !res.data || res.data.length === 0) return;
          var editImages = res.data;

          function renderEditImagePreviews() {
            var previewEl = document.getElementById('contribute-preview');
            if (!previewEl) return;
            previewEl.innerHTML = '';
            editImages.forEach(function(img, idx) {
              var url = _sbForGallery.storage.from('gallery-images').getPublicUrl(img.storage_path).data.publicUrl;
              var item = document.createElement('div');
              item.className = 'upload-preview__item';
              item.setAttribute('data-image-id', img.id);
              item.setAttribute('data-storage-path', img.storage_path);
              item.innerHTML =
                '<div class="upload-preview__img-wrap">' +
                  '<img class="upload-preview__img" src="' + url + '" title="登録済み画像">' +
                  '<button type="button" class="upload-preview__remove" data-image-id="' + img.id + '" data-storage-path="' + img.storage_path + '" data-idx="' + idx + '" aria-label="この写真を削除">&times;</button>' +
                '</div>' +
                '<div class="upload-preview__meta">' +
                  '<input type="text" placeholder="補足（日付等）" data-image-id="' + img.id + '" data-field="caption" value="' + escHtml(img.caption || '') + '">' +
                  '<input type="url" placeholder="リンクURL" data-image-id="' + img.id + '" data-field="link_url" value="' + escHtml(img.link_url || '') + '">' +
                '</div>';
              previewEl.appendChild(item);
            });
            // Attach × handlers to delete from DB
            previewEl.querySelectorAll('.upload-preview__remove').forEach(function(btn) {
              btn.addEventListener('click', function(e) {
                e.stopPropagation();
                var imageId = this.getAttribute('data-image-id');
                var storagePath = this.getAttribute('data-storage-path');
                var idx = parseInt(this.getAttribute('data-idx'), 10);
                if (!confirm('この画像を削除しますか？')) return;
                _sbForGallery.storage.from('gallery-images').remove([storagePath]).then(function() {
                  return _sbForGallery.from('cultivar_images').delete().eq('id', imageId);
                }).then(function() {
                  editImages.splice(idx, 1);
                  renderEditImagePreviews();
                  showToast(t('toast_image_deleted'));
                }).catch(function(err) {
                  showToast('画像削除エラー: ' + (err.message || err), true);
                });
              });
            });
            // Attach caption/link save handlers (save on blur)
            previewEl.querySelectorAll('.upload-preview__meta input').forEach(function(inp) {
              inp.addEventListener('blur', function() {
                var imageId = this.getAttribute('data-image-id');
                var field = this.getAttribute('data-field');
                var val = this.value.trim();
                if (field === 'link_url' && val && !(/^https?:\/\/[^\s<>"]+$/i.test(val) && val.length <= 500)) {
                  showToast('リンクは http:// か https:// で始まるURLを入れてください', true);
                  return;
                }
                var updates = {};
                updates[field] = val || null;
                _sbForGallery.from('cultivar_images').update(updates).eq('id', imageId).then(function(res) {
                  if (res.error) console.warn('Failed to update image ' + field + ':', res.error);
                });
              });
            });
            // Attach unified move buttons (function defined in gallery IIFE, exposed on window)
            if (typeof window.attachUnifiedMoveButtons === 'function') {
              window.attachUnifiedMoveButtons(previewEl);
            }
          }

          renderEditImagePreviews();
        });
    }

    // Hide duplicate alert
    if (duplicateAlert) duplicateAlert.style.display = 'none';

    // Disable genus and name fields (can't change the identity without edit key)
    if (contributeGenus) contributeGenus.disabled = true;
    if (contributeName) contributeName.disabled = true;
    // Disable type radios
    document.querySelectorAll('#page-contribute input[name="cultivar-type"], #page-contribute input[name="cultivar-parentage"], #kind-clone, #page-contribute input[name="kind-clone-yn"]').forEach(function(r) { r.disabled = true; });

    // Unlock genus, name, type fields
    if (contributeGenus) contributeGenus.disabled = false;
    if (contributeName) contributeName.disabled = false;
    document.querySelectorAll('#page-contribute input[name="cultivar-type"], #page-contribute input[name="cultivar-parentage"], #kind-clone, #page-contribute input[name="kind-clone-yn"]').forEach(function(r) { r.disabled = false; });

    // Show delete button in edit mode
    var editDeleteBtn = document.getElementById('edit-delete-btn');
    if (editDeleteBtn) editDeleteBtn.style.display = '';
  };

  window.isContributeEditMode = function() { return editMode; };
  window.exitEditMode = function() {
    editMode = false;
    editCultivarKey = null;
    editCultivarId = null;

    // Restore page title and button
    if (contributePageTitle) contributePageTitle.textContent = t('contribute_title');
    if (contributePageDesc) contributePageDesc.textContent = t('contribute_desc');
    if (contributeSubmitBtn) contributeSubmitBtn.textContent = t('btn_submit');

    // Re-enable fields
    if (contributeGenus) contributeGenus.disabled = false;
    if (contributeName) contributeName.disabled = false;
    document.querySelectorAll('#page-contribute input[name="cultivar-type"], #page-contribute input[name="cultivar-parentage"], #kind-clone, #page-contribute input[name="kind-clone-yn"]').forEach(function(r) { r.disabled = false; });

    // Reset form
    if (contributeName) contributeName.value = '';
    if (window.nameBuilderReset) window.nameBuilderReset();
    if (contributeDesc) contributeDesc.value = '';
    if (contributeGenus) contributeGenus.selectedIndex = 0;
    var speciesRadio = document.querySelector('#page-contribute input[name="cultivar-type"][value="species"]');
    if (speciesRadio) { speciesRadio.checked = true; speciesRadio.dispatchEvent(new Event('change')); }
    // Clear all formula inputs
    if (formulaParentA) formulaParentA.value = '';
    if (formulaParentB) formulaParentB.value = '';
    if (hybridFormulaA) hybridFormulaA.value = '';
    if (hybridFormulaB) hybridFormulaB.value = '';
    if (seedlingFormulaA) seedlingFormulaA.value = '';
    if (seedlingFormulaB) seedlingFormulaB.value = '';
    // Clear structured fields
    ['sf-author-name','sf-publication-year','sf-collector','sf-collection-year','sf-type-locality','sf-known-habitats',
     'sf-clone-namer','sf-clone-naming-year','sf-hybrid-breeder','sf-hybrid-naming-year','sf-sowing-date'].forEach(function(id) {
      var el = document.getElementById(id); if (el) el.value = '';
    });
    contributeSources = [];
    renderContributeSources();
    if (duplicateAlert) duplicateAlert.style.display = 'none';

    // Reset parent photo previews
    ['mother', 'father'].forEach(function(role) {
      var preview = document.getElementById(role + '-preview');
      var uploadArea = document.getElementById(role + '-upload');
      if (preview) preview.innerHTML = '';
      if (uploadArea) uploadArea.style.display = '';
    });

    // Reset gallery preview
    var contributePreviewEl = document.getElementById('contribute-preview');
    if (contributePreviewEl) contributePreviewEl.innerHTML = '';
    if (typeof window.resetContributeImages === 'function') window.resetContributeImages();

    // Reset creator name
    var creatorInput = document.getElementById('creator-name-input');
    if (creatorInput) creatorInput.value = '';

    // Hide and reset delete button
    var editDeleteBtn = document.getElementById('edit-delete-btn');
    if (editDeleteBtn) {
      editDeleteBtn.style.display = 'none';
      editDeleteBtn.disabled = false;
      editDeleteBtn.textContent = '\uD83D\uDDD1 この品種を削除';
    }
  };

  // Edit-mode delete handler
  document.addEventListener('click', function(e) {
    var btn = e.target.closest('#edit-delete-btn');
    if (!btn || !editMode || !editCultivarKey) return;
    if (!confirm('「' + editCultivarKey + '」を削除しますか？この操作は取り消せません。')) return;

    var sbClient = window._supabaseClient;
    if (!sbClient) { showToast('データベース接続エラー', true); return; }
    if (!window._currentUser) { showToast('削除するにはログインが必要です', true); return; }
    if (!editCultivarId) { showToast('品種IDが不明です', true); return; }

    btn.disabled = true;
    btn.textContent = '削除中...';

    var deletePromise = sbClient.rpc('delete_with_edit_key_hash', {
      p_cultivar_id: editCultivarId
    });
    deletePromise.then(function(res) {
      if (res.error) throw new Error(res.error.message);
      var result = res.data;
      if (result && !result.success) throw new Error(result.error || 'Failed');

      // Remove DOM row
      var rows = document.querySelectorAll('.cultivar-row');
      rows.forEach(function(row) {
        var nameEl = row.querySelector('.cultivar-row__name');
        if (nameEl && nameEl.getAttribute('data-key') === editCultivarKey) row.remove();
      });
      window.exitEditMode();
      navigateTo('top');
      showToast(t('toast_cultivar_deleted'));
    }).catch(function(err) {
      btn.disabled = false;
      btn.textContent = '\uD83D\uDDD1 この品種を削除';
      showToast('削除エラー: ' + err.message, true);
    });
  });

  // Clear example sources on load
  if (contributeSourceList) contributeSourceList.innerHTML = '';

  function renderContributeSources() {
    if (!contributeSourceList) return;
    contributeSourceList.innerHTML = '';
    contributeSources.forEach(function(url, i) {
      var div = document.createElement('div');
      div.className = 'source-list__item';
      div.innerHTML = '<a href="#">' + escHtml(url) + '</a><span class="source-list__remove" data-source-idx="' + i + '">&times;</span>';
      contributeSourceList.appendChild(div);
    });
  }

  // Add source button
  if (contributeSourceBtn) {
    contributeSourceBtn.addEventListener('click', function(e) {
      e.preventDefault();
      if (!contributeSourceInput) return;
      var url = contributeSourceInput.value.trim();
      if (!url) return;
      if (!/^https?:\/\/.+/i.test(url)) { showToast(t('toast_url_invalid'), true); return; }
      contributeSources.push(url);
      contributeSourceInput.value = '';
      renderContributeSources();
    });
  }

  // Remove source click
  if (contributeSourceList) {
    contributeSourceList.addEventListener('click', function(e) {
      var removeBtn = e.target.closest('.source-list__remove');
      if (removeBtn) {
        var idx = parseInt(removeBtn.getAttribute('data-source-idx'), 10);
        if (!isNaN(idx)) {
          contributeSources.splice(idx, 1);
          renderContributeSources();
        }
      }
    });
  }

  // Show/hide seedling radio based on genus
  var seedlingRadioLabel = document.querySelector('#page-contribute input[name="cultivar-type"][value="seedling"]');
  if (seedlingRadioLabel) seedlingRadioLabel = seedlingRadioLabel.closest('label');
  function updateSeedlingVisibility() {
    var genus = contributeGenus ? contributeGenus.value.toLowerCase() : '';
    var list = window.SEEDLING_GENERA || SEEDLING_GENERA || [];
    // The option stays visible. It is only disabled when a genus is chosen that keeps no seedling notes
    // (before the genera table has loaded, or with no genus chosen yet, leave it enabled).
    var hasSeedlings = !genus || list.length === 0 || list.indexOf(genus) !== -1;
    if (seedlingRadioLabel) {
      seedlingRadioLabel.style.display = '';
      seedlingRadioLabel.classList.toggle('form-radio--disabled', !hasSeedlings);
      var input = seedlingRadioLabel.querySelector('input');
      if (input) input.disabled = !hasSeedlings;
      seedlingRadioLabel.title = hasSeedlings ? '' : 'この属では実生ノートを受け付けていません';
    }
    // If seedling is selected but genus doesn't support it, switch to species
    var checked = document.querySelector('#page-contribute input[name="cultivar-type"]:checked');
    if (checked && checked.value === 'seedling' && !hasSeedlings) {
      var speciesRadio = document.querySelector('#page-contribute input[name="cultivar-type"][value="species"]');
      if (speciesRadio) { speciesRadio.checked = true; speciesRadio.dispatchEvent(new Event('change')); }
    }
  }
  if (contributeGenus) {
    contributeGenus.addEventListener('change', updateSeedlingVisibility);
  }
  window.updateSeedlingVisibility = updateSeedlingVisibility;
  updateSeedlingVisibility();

  // Show/hide structured fields based on type
  var originAiHint = document.getElementById('origin-ai-hint');
  function updateAiAutofillVisibility() {
    var aiContainer = document.getElementById('ai-autofill-container');
    if (!aiContainer) return;
    var checkedRadio = document.querySelector('#page-contribute input[name="cultivar-type"]:checked');
    var currentType = checkedRadio ? checkedRadio.value : 'species';
    aiContainer.classList.toggle('d-none', currentType !== 'species');
  }

  function showTypeFields(type) {
    if (speciesFields) speciesFields.classList.toggle('d-none', type !== 'species');
    if (cloneFields) cloneFields.classList.toggle('d-none', type !== 'clone');
    if (hybridFields) hybridFields.classList.toggle('d-none', type !== 'hybrid');
    if (seedlingFields) seedlingFields.classList.toggle('d-none', type !== 'seedling');
    // Show/hide clone image hint
    var cloneImageHint = document.getElementById('clone-image-hint');
    if (cloneImageHint) cloneImageHint.classList.toggle('d-none', type !== 'clone');
    // Re-render image preview to switch between clone select UI and normal text input
    if (typeof renderContributePreview === 'function' && document.getElementById('contribute-preview') && document.getElementById('contribute-preview').children.length > 0) {
      renderContributePreview();
    }
    // Show/hide species subcategory chips and reset to default when switching back
    var subcatContainer = document.getElementById('species-subcategory');
    if (subcatContainer) {
      subcatContainer.classList.toggle('d-none', type !== 'species');
      if (type === 'species') setSubcategory('species');
    }
    if (originAiHint) {
      // AI research covers species (auto-fill button) and clones (on registration).
      // Hybrids are researched only on request; seedlings never are.
      if (type === 'species') { originAiHint.textContent = '「AI自動記入」で学名データベースから記載者・発表年・産地を取得できます'; originAiHint.classList.remove('d-none'); }
      else if (type === 'clone') { originAiHint.textContent = t('clone_ai_hint'); originAiHint.classList.remove('d-none'); }
      else if (type === 'hybrid') { originAiHint.textContent = 'Hybrid は書いた内容のまま載ります。AI の調査が要るときは、登録のあと名前のページの「その他」から「再調査を依頼」できます'; originAiHint.classList.remove('d-none'); }
      else { originAiHint.classList.add('d-none'); }
    }
    // Show/hide parent photos section for seedlings
    var parentPhotosSection = document.getElementById('parent-photos-section');
    if (parentPhotosSection) parentPhotosSection.style.display = type === 'seedling' ? '' : 'none';
    updateAiAutofillVisibility();
  }
  // Revert the type selection back to species (used when seedling is not allowed)
  function revertToSpecies(radio) {
    radio.checked = false;
    var speciesRadio = document.querySelector('#page-contribute input[name="cultivar-type"][value="species"]');
    if (speciesRadio) { speciesRadio.checked = true; }
    if (window.aoSetKind) window.aoSetKind('species', false); // the two kind controls follow (11-25)
    showTypeFields('species');
  }


  // Saves one 原種Clone（ネームド個体） under its species (target: { id, name, genus }); resolves with the stored name.
  // Shared by the compact form and the page for it (named.js, 12-01).
  window.aoSaveIndividual = function(target, f) {
    var code = f.code, namer = String(f.namer || '').trim(), year = f.year || null, note = f.note || '';
    var acq = f.acq || '', from = f.from || '', region = acq === 'wild' ? (f.region || '') : '';
    // a number is someone's number: the same 'RA1' from another person is another plant, kept under its own name (11-03)
    var fullName = target.name + " '" + code + "'";
    var sameKeeper = function(e) {
      var o = (e && e.origins && e.origins[0]) || {}, s = o.structured || {};
      return String(s.namer || s.introduced_by || o.discoverer_or_breeder || '').trim().toLowerCase() === namer.toLowerCase();
    };
    if (cultivarData[fullName]) {
      if (sameKeeper(cultivarData[fullName])) return Promise.reject(new Error(t('individual_dup')));
      // a namer may be unknown (12-01): then the poster's own name tells the two apart
      var keeper = namer || (window._currentUser && window._profileCache && window._profileCache[window._currentUser.id]) || '';
      if (!keeper) return Promise.reject(new Error(t('individual_dup')));
      fullName = target.name + " '" + code + "' (" + keeper + ")";
      if (cultivarData[fullName]) return Promise.reject(new Error(t('individual_dup')));
    }
    var today = new Date().toISOString().split('T')[0];
    // a number is given, not bred or published: 「〜がつけた番号・名前」 (board 15 T1)
    var bodyJp = namer
      ? "'" + code + "' は、" + namer + ' が' + (year ? ' ' + year + ' 年に' : '') + ' ' + target.name + ' の 1 株につけた番号・名前。' + (note ? note : '')
      : "'" + code + "' は、" + (year ? year + ' 年に ' : '') + target.name + ' の 1 株につけられた番号・名前（つけた人はわかっていない）。' + (note ? note : '');
    // the site's own sentence has an English twin; a note is the person's words and is translated with the owner's
    // approval like any other record (11-27), so the English twin is kept only when there is no note
    var bodyEn = note ? '' : namer
      ? "'" + code + "' is the number or name " + namer + ' gave to one plant of ' + target.name + (year ? ' in ' + year : '') + '.'
      : "'" + code + "' is the number or name given to one plant of " + target.name + (year ? ' in ' + year : '') + '; who gave it is not known.';
    var origin = { body: bodyJp, body_en: bodyEn, trust: 30, trustClass: 'trust--low', source_type: 'manual', source_tier: null, source_name: '', source_url: '', source_language: 'ja',
      parentage: null, discovery_year: year, discoverer_or_breeder: null, native_region: null, first_description: null,
      structured: { origin_type: 'clone', namer: namer || null, naming_year: year, notes: note || '', citation_links: [],
        individual_code: code, acquisition: acq || null, acquired_from: from || null, origin_region: region || null },
      author: { isAI: false, name: 'User', date: today }, sources: [], votes: { agree: 0, disagree: 0 }, verified: false };
    var spId = parseInt(target.id, 10) || null;
    var entry = { origins: [origin], _tags: ['individual'], _selectedFrom: spId, _type: 'clone', _created_at: new Date().toISOString() };
    return addUserCultivar(fullName, entry, { genus: target.genus, type: 'clone', meta: { selected_from_id: spId, tags: ['individual'] } })
      .then(function(rpc) {
        entry._id = rpc && rpc.id ? rpc.id : null;
        entry._userId = window._currentUser.id;
        entry._posterName = (window._profileCache && window._profileCache[window._currentUser.id]) || '';
        cultivarData[fullName] = entry;
        var slug = String(target.genus).toLowerCase();
        if (!_genusItems[slug]) _genusItems[slug] = [];
        _genusItems[slug].push({ fullName: fullName, entry: entry, meta: { genus: target.genus, type: 'clone', created_at: entry._created_at, user_id: entry._userId, id: entry._id } });
        return fullName;
      }, function(err) {
        var msg = (err && err.message) || String(err);
        throw new Error(/duplicate|unique/i.test(msg) ? t('individual_dup') : msg);
      });
  };
  // ---- Individuals: "+ 個体を追加" on a species page opens this compact form (species fixed) ----
  (function individualForm() {
    var page = document.getElementById('page-contribute'), form = document.getElementById('individual-form');
    if (!page || !form) return;
    var target = null;
    var $ = function(id) { return document.getElementById(id); };
    window.setIndividualMode = function(tgt) {
      target = tgt;
      page.classList.toggle('contribute--individual', !!tgt);
      var title = $('contribute-page-title'), desc = $('contribute-page-desc');
      if (tgt) {
        $('ind-species').textContent = tgt.name;
        $('ind-code').value = ''; $('ind-year').value = ''; $('ind-note').value = ''; $('ind-acq').value = ''; $('ind-from').value = ''; $('ind-region').value = '';
        $('ind-region-group').classList.add('d-none');
        $('ind-namer').value = (window._currentUser && window._profileCache && window._profileCache[window._currentUser.id]) || '';
        if (title) title.textContent = t('individual_form_title');
        if (desc) desc.textContent = t('individual_form_desc');
        setTimeout(function() { $('ind-code').focus(); }, 60);
      } else {
        if (title) title.textContent = t('contribute_title');
        if (desc) desc.textContent = t('contribute_desc');
      }
    };
    $('ind-code').addEventListener('input', function() {
      var code = this.value.replace(/^['‘’"“”]+|['‘’"“”]+$/g, '').trim();
      $('ind-preview').textContent = target && code ? target.name + " '" + code + "'" : '';
    });
    // a collecting locality belongs to a wild-collected plant only (board 15 T5)
    $('ind-acq').addEventListener('change', function() { $('ind-region-group').classList.toggle('d-none', this.value !== 'wild'); });
    $('ind-cancel').addEventListener('click', function(e) {
      e.preventDefault();
      if (target && target.name) navigateTo('cultivar', { cultivar: target.name }); else navigateTo('top');
    });
    $('ind-submit').addEventListener('click', function(e) {
      e.preventDefault();
      if (!target) return;
      if (!window._currentUser) { if (window.requireLogin) window.requireLogin({ a: 'individual', target: target, path: (typeof _basePath !== 'undefined' ? _basePath : '/') + 'contribute' }); else showToast(t('individual_login'), true); return; }
      if (window.aoNameGate && window.aoNameGate()) return;
      var code = $('ind-code').value.replace(/^['‘’"“”]+|['‘’"“”]+$/g, '').trim();
      if (!code) { showToast(t('individual_code_required'), true); $('ind-code').focus(); return; }
      var namer = $('ind-namer').value.trim(), year = parseInt($('ind-year').value, 10) || null, note = $('ind-note').value.trim();
      if (!namer) { showToast(t('individual_namer_required'), true); $('ind-namer').focus(); return; }
      var acq = $('ind-acq').value, from = $('ind-from').value.trim(), region = acq === 'wild' ? $('ind-region').value.trim() : '';
      var btn = this; btn.disabled = true;
      window.aoSaveIndividual(target, { code: code, namer: namer, year: year, note: note, acq: acq, from: from, region: region })
        .then(function(fullName) {
          btn.disabled = false;
          showToast(t('individual_saved'));
          window.setIndividualMode(null);
          navigateTo('cultivar', { cultivar: fullName });
        })
        .catch(function(err) {
          btn.disabled = false;
          var msg = (err && err.message) || String(err);
          showToast(/duplicate|unique/i.test(msg) ? t('individual_dup') : msg, true);
        });
    });
  })();

  document.querySelectorAll('#page-contribute input[name="cultivar-type"]').forEach(function(radio) {
    radio.addEventListener('change', function() {
      // Seedling posting: login required; free up to the server's free_limit (20 until members can join, board 9)
      if (this.value === 'seedling') {
        if (!window._currentUser) {
          revertToSpecies(this);
          if (window.requireLogin) window.requireLogin({ a: 'contribute', type: 'seedling', path: (typeof _basePath !== 'undefined' ? _basePath : '/') + 'contribute' });
          else showToast('実生の投稿にはログインが必要です', true);
          return;
        }
        if (!window._MEMBER_PAUSED && !window._isSubscribed && window._supabaseClient) {
          var self = this;
          showTypeFields('seedling');
          window._supabaseClient.rpc('get_seedling_quota').then(function(res) {
            var q = res.data;
            if (!q || !q.success) return; // On error, server-side check still enforces the quota
            if (!q.can_post) {
              revertToSpecies(self);
              showToast('無料投稿枠（' + q.free_limit + '件）を使い切りました', true);
              showPaywallModal('seedling_radio');
            } else {
              var remaining = q.free_limit - q.used;
              showToast('無料投稿枠: あと' + remaining + '件投稿できます');
            }
          });
          return;
        }
      }
      showTypeFields(this.value);
    });
  });
  // Initialize: show species fields by default
  var activeType = document.querySelector('#page-contribute input[name="cultivar-type"]:checked');
  showTypeFields(activeType ? activeType.value : 'species');

  // ---- the kind in two parts (owner, 11-25): 原種 / Hybrid / 不明, and Clone as a tick. The hidden type radios stay
  //      the form's state (species / hybrid / clone / seedling) for every other part of the form; these two set them,
  //      and follow them when something else sets them (the post sheet, an edit, a reset) ----
  (function kindAxes() {
    var page = document.getElementById('page-contribute');
    var cloneBox = document.getElementById('kind-clone');
    if (!page || !cloneBox) return;
    var syncing = false;
    var radio = function (name, v) { return page.querySelector('input[name="' + name + '"][value="' + v + '"]'); };
    function choice() { return { parentage: (page.querySelector('input[name="cultivar-parentage"]:checked') || {}).value || 'species', clone: !!cloneBox.checked }; }
    function typeFor(c) { return c.clone ? 'clone' : (c.parentage === 'species' ? 'species' : 'hybrid'); }
    function setParentage(p) { var r = radio('cultivar-parentage', p); if (r) r.checked = true; page.setAttribute('data-parentage', p); }
    function apply() {
      if (syncing) return;
      var c = choice(), r = radio('cultivar-type', typeFor(c));
      page.setAttribute('data-parentage', c.parentage);
      if (r && !r.checked) { syncing = true; r.checked = true; r.dispatchEvent(new Event('change', { bubbles: true })); syncing = false; }
    }
    // 不明 is always a Clone (owner, 12-02: 「不明は必ず clone の中にあります」): choosing 不明 sets question 2 to
    // はい and takes いいえ away; leaving 不明 puts back the answer that was there before
    var cloneBeforeUnknown = null;
    function lockForUnknown() {
      var unk = choice().parentage === 'unknown';
      if (unk && cloneBeforeUnknown === null) {
        cloneBeforeUnknown = !!cloneBox.checked;
        if (!cloneBox.checked) { cloneBox.checked = true; apply(); }
      } else if (!unk && cloneBeforeUnknown !== null) {
        var was = cloneBeforeUnknown; cloneBeforeUnknown = null;
        if (cloneBox.checked !== was) { cloneBox.checked = was; apply(); }
      }
      yn.forEach(function (r) {
        if (r.value !== 'no') return;
        r.disabled = unk;
        // hide the いいえ row itself too: a stylesheet rule alone was not redrawn in Chrome when 1 changed (12-02)
        var row = r.closest('.form-radio');
        if (row) { if (unk) row.style.setProperty('display', 'none', 'important'); else row.style.removeProperty('display'); }
      });
      showYn();
    }
    // question 2 (はい / いいえ) is the box's face: a choice there sets the box; the box set from elsewhere shows there
    var yn = page.querySelectorAll('input[name="kind-clone-yn"]');
    function showYn() { yn.forEach(function (r) { r.checked = (r.value === 'yes') === !!cloneBox.checked; }); }
    yn.forEach(function (r) {
      r.addEventListener('change', function () {
        if (!r.checked) return;
        cloneBox.checked = r.value === 'yes';
        cloneBox.dispatchEvent(new Event('change', { bubbles: true }));
      });
    });
    page.querySelectorAll('input[name="cultivar-parentage"]').forEach(function (r) { r.addEventListener('change', function () { apply(); lockForUnknown(); }); });
    cloneBox.addEventListener('change', apply);
    cloneBox.addEventListener('change', showYn);
    page.querySelectorAll('input[name="cultivar-type"]').forEach(function (r) {
      r.addEventListener('change', function () {
        if (syncing || !r.checked) return;
        if (r.value === 'species') { setParentage('species'); cloneBox.checked = false; }
        else if (r.value === 'hybrid') { if (choice().parentage !== 'hybrid') setParentage('hybrid'); cloneBox.checked = false; }  // a Clone-less name is never 不明
        else if (r.value === 'clone') cloneBox.checked = true;
        cloneBeforeUnknown = null;
        lockForUnknown();
      });
    });
    // what the review shows, and the tag the record keeps
    window.aoKindChoice = function () {
      var c = choice(), t = typeFor(c);
      c.type = t;
      c.label = window.EntryMeta ? window.EntryMeta.kind({ type: t, tags: t === 'species' ? [] : ['parentage:' + c.parentage] }) : t;
      return c;
    };
    window.aoKindTags = function (type) { return type === 'clone' || type === 'hybrid' ? ['parentage:' + choice().parentage] : []; };
    // an edit shows the stored kind (the controls are locked then, like the type radios)
    window.aoSetKind = function (parentage, clone) { setParentage(parentage || 'species'); cloneBox.checked = !!clone; cloneBeforeUnknown = null; showYn(); };
    setParentage(choice().parentage);
    lockForUnknown();
  })();

  // Helper: get selected species subcategory
  function getSelectedSubcategory() {
    var active = document.querySelector('#species-subcategory .chip.active');
    return active ? active.getAttribute('data-subcategory') : 'species';
  }

  // Helper: set species subcategory chip
  function setSubcategory(value) {
    document.querySelectorAll('#species-subcategory .chip').forEach(function(c) {
      c.classList.remove('active');
      if (c.getAttribute('data-subcategory') === value) c.classList.add('active');
    });
  }

  // Type-hint tooltips: mobile tap support & prevent radio toggle
  document.querySelectorAll('.type-hint').forEach(function(hint) {
    hint.addEventListener('click', function(e) {
      e.preventDefault();
      e.stopPropagation();
      // Close other open hints
      document.querySelectorAll('.type-hint.active').forEach(function(h) {
        if (h !== hint) h.classList.remove('active');
      });
      hint.classList.toggle('active');
    });
  });
  // Close hints when tapping elsewhere
  document.addEventListener('click', function(e) {
    if (!e.target.closest('.type-hint')) {
      document.querySelectorAll('.type-hint.active').forEach(function(h) { h.classList.remove('active'); });
    }
  });

  // AI auto-fill: show/hide button when name changes
  if (contributeName) {
    contributeName.addEventListener('input', updateAiAutofillVisibility);
  }

  // AI auto-fill click handler
  var aiAutofillBtn = document.getElementById('ai-autofill-btn');
  var aiAutofillStatus = document.getElementById('ai-autofill-status');
  if (aiAutofillBtn) {
    aiAutofillBtn.addEventListener('click', function() {
      var genus = contributeGenus ? contributeGenus.value : '';
      var nameVal = contributeName ? contributeName.value.trim() : '';
      if (!nameVal) { showToast('品種名を入力してください', true); return; }
      if (!genus) { showToast('属を選択してください', true); return; }
      var fullName = genus + ' ' + nameVal;

      aiAutofillBtn.disabled = true;
      aiAutofillBtn.textContent = '調査中...';
      if (aiAutofillStatus) aiAutofillStatus.textContent = 'IPNI/POWOデータベースを検索中...';

      var edgeFnUrl = 'https://jpgbehsrglsiwijglhjo.supabase.co/functions/v1/research-origin';
      // Get auth token (user JWT if logged in, fallback to anon key)
      var tokenPromise;
      try {
        tokenPromise = window._supabaseClient.auth.getSession().then(function(r) {
          return (r.data.session && r.data.session.access_token) ? r.data.session.access_token : 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImpwZ2JlaHNyZ2xzaXdpamdsaGpvIiwicm9sZSI6ImFub24iLCJpYXQiOjE3NzMzMzQwNzAsImV4cCI6MjA4ODkxMDA3MH0.Up-z0b60_81GoLBpzoXZI01mPBSbvUS7t5MbrEWXkXA';
        });
      } catch(e) {
        tokenPromise = Promise.resolve('eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImpwZ2JlaHNyZ2xzaXdpamdsaGpvIiwicm9sZSI6ImFub24iLCJpYXQiOjE3NzMzMzQwNzAsImV4cCI6MjA4ODkxMDA3MH0.Up-z0b60_81GoLBpzoXZI01mPBSbvUS7t5MbrEWXkXA');
      }
      tokenPromise.then(function(authToken) {
      return fetch(edgeFnUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'Authorization': 'Bearer ' + authToken },
        body: JSON.stringify({ cultivar_name: fullName, genus: genus, type: 'species', preview: true })
      });
      })
      .then(function(res) { return res.json(); })
      .then(function(data) {
        if (data.success && data.structured) {
          var s = data.structured;
          var el;
          el = document.getElementById('sf-author-name');
          if (el && s.author_name && s.author_name !== '不明') el.value = s.author_name;
          el = document.getElementById('sf-publication-year');
          if (el && s.publication_year) el.value = s.publication_year;
          el = document.getElementById('sf-collector');
          if (el && s.collector && s.collector !== '不明') el.value = s.collector;
          el = document.getElementById('sf-collection-year');
          if (el && s.collection_year) el.value = s.collection_year;
          el = document.getElementById('sf-type-locality');
          if (el && s.type_locality && s.type_locality !== '不明') el.value = s.type_locality;
          el = document.getElementById('sf-known-habitats');
          if (el && s.known_habitats) el.value = s.known_habitats;
          // Notes: skip auto-fill for species (user should write manually)
          // Fill citation links
          if (s.citation_links && s.citation_links.length > 0) {
            s.citation_links.forEach(function(link) {
              var url = typeof link === 'string' ? link : link.url;
              if (url && contributeSources.indexOf(url) === -1) contributeSources.push(url);
            });
            renderContributeSources();
          }
          window._aiAutofillUsed = true;
          // remember what the AI wrote, field by field, to mark it on the record (BOARD 10-08)
          window._aiAutofillValues = {};
          ['author_name', 'publication_year', 'collector', 'collection_year', 'type_locality', 'known_habitats'].forEach(function(f) {
            var v = s[f]; if (v != null && v !== '' && v !== '不明') window._aiAutofillValues[f] = String(v);
          });
          if (aiAutofillStatus) aiAutofillStatus.textContent = '記入完了 — 内容を確認してください';
        } else {
          if (aiAutofillStatus) aiAutofillStatus.textContent = 'データが見つかりませんでした';
        }
      })
      .catch(function(err) {
        console.error('AI autofill error:', err);
        if (aiAutofillStatus) aiAutofillStatus.textContent = 'エラーが発生しました';
      })
      .finally(function() {
        aiAutofillBtn.disabled = false;
        aiAutofillBtn.textContent = 'AI自動記入';
      });
    });
  }

  // Parent photo upload handlers
  var motherPhotoFile = null, fatherPhotoFile = null;
  ['mother', 'father'].forEach(function(parent) {
    var uploadArea = document.getElementById(parent + '-upload');
    var fileInput = document.getElementById(parent + '-photo-input');
    var preview = document.getElementById(parent + '-preview');
    if (!uploadArea || !fileInput) return;
    uploadArea.addEventListener('click', function() { fileInput.click(); });
    fileInput.addEventListener('change', function() {
      var file = this.files[0];
      if (!file) return;
      if (!file.type || !file.type.startsWith('image/')) { showToast('画像ファイルのみアップロードできます', true); this.value = ''; return; }
      if (file.size > 20 * 1024 * 1024) { showToast('ファイルサイズは20MB以下にしてください', true); this.value = ''; return; }
      if (parent === 'mother') motherPhotoFile = file; else fatherPhotoFile = file;
      var reader = new FileReader();
      reader.onload = function(e) {
        preview.innerHTML = '<div class="photo-preview">' +
          '<img src="' + e.target.result + '" class="photo-preview__img" alt="選んだ写真（タップで変更）" title="クリックで写真を変更">' +
          '<span class="photo-tap-hint" aria-hidden="true">タップで変更</span>' +
          '<button type="button" class="parent-photo-remove photo-preview__remove" aria-label="この写真を外す">&times;</button>' +
          '</div>';
        uploadArea.style.display = 'none';
        // Click image to re-select
        preview.querySelector('img').addEventListener('click', function() {
          fileInput.click();
        });
        // Click × to remove
        preview.querySelector('.parent-photo-remove').addEventListener('click', function(ev) {
          ev.stopPropagation();
          preview.innerHTML = '';
          uploadArea.style.display = '';
          if (parent === 'mother') motherPhotoFile = null; else fatherPhotoFile = null;
        });
      };
      reader.readAsDataURL(file);
    });
  });

  // ---- One name builder for the duplicate check, the review step and the submit (board 9, T111) ----
  // A Clone/Hybrid name that already carries quotes (an epithet and a cultivar: crystallinum 'Test') keeps them;
  // a bare cultivar name is quoted; a seedling is its cross plus ' [Seedling]'.
  window.buildContributeFullName = function(genus, type, name) {
    name = String(name || '').replace(/[‘’]/g, "'").replace(/\s+/g, ' ').trim();
    if (type === 'species') return genus + ' ' + name.replace(/^'+|'+$/g, '');
    if (type === 'seedling') return genus + ' ' + name.replace(/^'+|'+$/g, '').replace(/\s*[x×X]\s*(?=[A-Za-z'"])/g, ' × ').replace(/\s+/g, ' ').trim() + ' [Seedling]';
    if (type === 'hybrid' && / × /.test(name)) return genus + ' ' + name;   // a cross written as the name (11-27): crystallinum × magnificum
    if (/'[^']+'/.test(name)) return genus + ' ' + name;            // epithet + 'Cultivar' as built by the name fields
    return genus + " '" + name.replace(/^'+|'+$/g, '') + "'";
  };
  // the same entry, however it is written: case, quote marks, spaces, × and the genus prefix of an alias
  function nameKey(s, genus) {
    s = String(s || '').normalize('NFKC').toLowerCase().replace(/[‘’"“”]/g, "'").replace(/\s*[x×]\s*(?=['a-z])/g, ' × ').replace(/\s+/g, ' ').trim();
    if (genus && s.indexOf(genus.toLowerCase() + ' ') !== 0) s = genus.toLowerCase() + ' ' + s;
    return s;
  }
  // exact: stop. Look-alike (folded name or one letter apart): mention it, never link the entries.
  window.findContributeDuplicate = function(fullName, genus) {
    var key = nameKey(fullName, genus), exact = null, near = [];
    var fq = window.foldName ? window.foldName(fullName) : '';
    Object.keys(cultivarData).forEach(function(name) {
      if (exact) return;
      var e = cultivarData[name] || {};
      var keys = [name].concat(e._aliases || []);
      if (keys.some(function(k) { return nameKey(k, genus) === key; })) { exact = name; return; }
      if (fq && window.foldName && keys.some(function(k) { var fk = window.foldName(k); return fk && (fk === fq || (fq.length >= 5 && window.nameNearly && window.nameNearly({ fullName: k, entry: {} }, fullName))); })) {
        if (near.indexOf(name) === -1 && name.replace(' [Seedling]', '') !== fullName.replace(' [Seedling]', '')) near.push(name);
      }
    });
    // 名前なし (sp. #12): each number is its own plant, so the other numbers are not look-alikes
    if (/ sp\. #\d+$/.test(fullName)) near = [];
    return { exact: exact, near: exact ? [] : near.slice(0, 3) };
  };

  // The species page a numbered individual hangs off (owner, 12-01): the one already here (by its name or one of its
  // other names), else a new species row made in the same step with the name only. It carries nothing from the
  // individual's form, so it sits under 「記録が足りない名前」 until someone writes its record, and the quick_post tag
  // lets the people who check new names find it.
  window.aoSpeciesFor = function(genus, epithet) {
    var name = genus + ' ' + String(epithet || '').trim().toLowerCase();
    var hit = cultivarData[name] ? name : window.findContributeDuplicate(name, genus).exact;
    var notSpecies = function(n) { return new Error(currentLang === 'en' ? '"' + n + '" is recorded here, but not as a species. Please check the name.' : '「' + n + '」は原種ではない区分で登録されています。名前を確かめてください'); };
    if (hit && cultivarData[hit]) {
      if (cultivarData[hit]._type !== 'species') return Promise.reject(notSpecies(hit));
      if (cultivarData[hit]._id) return Promise.resolve({ id: cultivarData[hit]._id, name: hit, created: false });
    }
    var sb = window._supabaseClient;
    var look = sb ? sb.from('cultivars').select('id, cultivar_name, type').eq('genus', genus)
      .ilike('cultivar_name', name.replace(/[\\%_]/g, '\\$&')).limit(1) : Promise.resolve({ data: [] });
    return Promise.resolve(look).then(function(res) {
      var row = res && res.data && res.data[0];
      if (row) {
        if (row.type !== 'species') throw notSpecies(row.cultivar_name);
        return { id: row.id, name: row.cultivar_name, created: false };
      }
      var entry = { origins: [], _type: 'species', _tags: ['quick_post'], _created_at: new Date().toISOString() };
      return addUserCultivar(name, entry, { genus: genus, type: 'species', meta: { tags: ['quick_post'] } }).then(function(rpc) {
        entry._id = rpc && rpc.id ? rpc.id : null;
        if (!entry._id) throw new Error(currentLang === 'en' ? 'The species page could not be made.' : '原種のページを作れませんでした');
        entry._userId = window._currentUser ? window._currentUser.id : null;
        entry._posterName = (window._profileCache && entry._userId && window._profileCache[entry._userId]) || '';
        cultivarData[name] = entry;
        var slug = String(genus).toLowerCase();
        if (!_genusItems[slug]) _genusItems[slug] = [];
        _genusItems[slug].push({ fullName: name, entry: entry, meta: { genus: genus, type: 'species', created_at: entry._created_at, user_id: entry._userId, id: entry._id } });
        return { id: entry._id, name: name, created: true };
      });
    });
  };

  // Duplicate detection (skip in edit mode): exact → stop, look-alike → a note only
  if (contributeName && duplicateAlert) {
    contributeName.addEventListener('input', function() {
      if (editMode) { duplicateAlert.style.display = 'none'; return; }
      var inputVal = this.value.trim().toLowerCase();
      if (inputVal.length < 1) { duplicateAlert.style.display = 'none'; return; }
      var genus = contributeGenus ? contributeGenus.value : ((window._generaData && window._generaData[0]) ? window._generaData[0].name : '');
      var currentType = document.querySelector('#page-contribute input[name="cultivar-type"]:checked');
      currentType = currentType ? currentType.value : 'species';
      var dup = window.findContributeDuplicate(window.buildContributeFullName(genus, currentType, this.value.trim()), genus);
      var msgEl = duplicateAlert.querySelector('.text-sm.text-muted');
      // the heading and the link follow what was found: 「もう登録」 only for the same name, and the link opens that page
      var headEl = duplicateAlert.querySelector('[data-i18n="duplicate_found"]');
      var linkEl = duplicateAlert.querySelector('a[data-nav="cultivar"]');
      if (headEl) headEl.textContent = dup.exact ? (t('duplicate_found') || 'この品種は既に登録されています') : '似た名前があります';
      if (linkEl) {
        var target = dup.exact || (dup.near && dup.near[0]) || '';
        if (target) linkEl.setAttribute('data-key', target); else linkEl.removeAttribute('data-key');
        linkEl.textContent = dup.exact ? (t('go_to_page') || '品種ページへ移動 →') : '「' + target.replace(' [Seedling]', '') + '」のページを見る →';
      }
      if (dup.exact) {
        duplicateAlert.style.display = 'block';
        duplicateAlert.setAttribute('data-kind', 'exact');
        if (msgEl) msgEl.textContent = '「' + dup.exact.replace(' [Seedling]', '') + '」は既に登録済みです。写真や記録はその品種のページから足せます。';
      } else if (dup.near.length) {
        duplicateAlert.style.display = 'block';
        duplicateAlert.setAttribute('data-kind', 'near');
        if (msgEl) msgEl.textContent = dup.near.map(function(n) { return '「' + n.replace(' [Seedling]', '') + '」'; }).join('') + ' が収録されています。打ち間違いでなければ、このまま続けられます。';
      } else {
        duplicateAlert.style.display = 'none';
        duplicateAlert.removeAttribute('data-kind');
      }
    });
  }

  // Submit handler
  if (submitBtn) {
    submitBtn.addEventListener('click', function(e) {
      e.preventDefault();
      var genus = contributeGenus ? contributeGenus.value : '';
      var name = contributeName ? contributeName.value.trim() : '';
      var type = document.querySelector('#page-contribute input[name="cultivar-type"]:checked');
      type = type ? type.value : 'species';
      var desc = contributeDesc ? contributeDesc.value.trim() : '';

      // Clear previous validation states
      clearAllFieldErrors(document.getElementById('page-contribute'));
      // Validation
      var hasError = false;
      if (!genus) {
        showFieldError(contributeGenus, t('error_genus_required'));
        if (!hasError && contributeGenus) { contributeGenus.focus(); hasError = true; }
      }
      if (!name) {
        var nbTarget = (window.nameBuilderPrimaryField && window.nameBuilderPrimaryField(type)) || contributeName;
        showFieldError(nbTarget, t('error_name_required'));
        if (!hasError && nbTarget) { nbTarget.focus(); hasError = true; }
      }
      // 原種 + Clone is a numbered individual of its species (owner, 12-01): the species epithet says which species
      // page it hangs off, so it is needed here (a plant whose species is not known is 不明 + Clone)
      var spClone = !editMode && type === 'clone' && !!(window.aoKindChoice && window.aoKindChoice().parentage === 'species');
      var spEpEl = document.getElementById('nb-epithet');
      var spEpithet = spEpEl ? String(spEpEl.value || '').normalize('NFKC').toLowerCase().replace(/\s+/g, '') : '';
      if (spClone && name && !spEpithet) {
        showFieldError(spEpEl || contributeName, currentLang === 'en' ? 'Enter the species epithet. If the species is not known, choose 「Unknown」 in question 1.' : '種小名を入れてください。種がわからない株は、1 の質問で「不明」を選んでください');
        if (!hasError && spEpEl) { spEpEl.focus(); hasError = true; }
      }
      if (hasError) return;

      // Login required — the sheet saves the draft first, so nothing typed is lost
      if (!window._currentUser) {
        if (window.requireLogin) window.requireLogin({ a: 'contribute', path: (typeof _basePath !== 'undefined' ? _basePath : '/') + 'contribute' });
        else showToast('投稿するにはログインが必要です', true);
        return;
      }
      if (window.aoNameGate && window.aoNameGate()) return;   // the name the site shows, chosen first (11-28)
      // 名前なし: the number comes from the database first (11-29)
      var _nl = window.spNamelessState ? window.spNamelessState() : null;
      if (_nl && _nl.on && !_nl.num) {
        if (window.spNamelessClaim) window.spNamelessClaim();
        showToast(currentLang === 'en' ? 'Getting the number. Press again in a moment.' : '番号を取っています。少し待ってから、もう一度押してください', true);
        return;
      }
      // 教えてほしい株: what is asked, read before the form is reset
      var _askSel = window.spAskFormValue ? window.spAskFormValue() : null;
      if (_askSel && _askSel.error) { showToast(_askSel.error, true); return; }

      // Build the full name with the shared builder (the review step shows exactly this)
      var fullName = window.buildContributeFullName(genus, type, name);
      name = name.replace(/^'+|'+$/g, '');

      // Check duplicate (skip in edit mode unless name changed to a *different* existing one): names and aliases, normalized
      if (!editMode && (cultivarData[fullName] || window.findContributeDuplicate(fullName, genus).exact)) { showToast(t('error_duplicate'), true); return; }
      if (editMode) {
        // Normalize both names for comparison (strip quotes/whitespace differences)
        var normFull = fullName.replace(/'+/g, "'").trim();
        var normKey = (editCultivarKey || '').replace(/'+/g, "'").trim();
        if (normFull !== normKey && cultivarData[fullName]) { showToast(t('error_duplicate'), true); return; }
      }

      // ---- Build structured data from form fields ----
      function buildStructuredFromForm(type) {
        var s = { origin_type: type };
        var f = getActiveFormula(type);
        if (type === 'species') {
          var v;
          s.species_subcategory = getSelectedSubcategory();
          v = document.getElementById('sf-author-name'); if (v) s.author_name = v.value.trim();
          v = document.getElementById('sf-publication-year'); if (v && v.value) s.publication_year = parseInt(v.value, 10) || null;
          v = document.getElementById('sf-collector'); if (v) s.collector = v.value.trim();
          v = document.getElementById('sf-collection-year'); if (v && v.value) s.collection_year = parseInt(v.value, 10) || null;
          v = document.getElementById('sf-type-locality'); if (v) s.type_locality = v.value.trim();
          v = document.getElementById('sf-known-habitats'); if (v) s.known_habitats = v.value.trim();
        } else if (type === 'clone') {
          var v;
          v = document.getElementById('sf-clone-namer'); if (v) s.namer = v.value.trim();
          v = document.getElementById('sf-clone-naming-year'); if (v && v.value) s.naming_year = parseInt(v.value, 10) || null;
          if (f.a && f.b) {
            var pA = f.a.value.trim(), pB = f.b.value.trim();
            if (pA && pB) s.formula = { parentA: pA, parentB: pB };
          }
        } else if (type === 'hybrid') {
          var v;
          v = document.getElementById('sf-hybrid-breeder'); if (v) s.breeder = v.value.trim();
          v = document.getElementById('sf-hybrid-naming-year'); if (v && v.value) s.naming_year = parseInt(v.value, 10) || null;
          if (f.a && f.b) {
            var pA = f.a.value.trim(), pB = f.b.value.trim();
            if (pA && pB) s.formula = { parentA: pA, parentB: pB };
          }
          // no blank cross: the parents, or what the person knows about them (board 17 T215)
          var fu = document.getElementById('hybrid-formula-unknown'), fc = document.getElementById('hybrid-formula-complex');
          if (!s.formula && fc && fc.checked) s.formula_status = 'complex';
          else if (!s.formula && fu && fu.checked) s.formula_status = 'unknown';
        } else if (type === 'seedling') {
          var v;
          v = document.getElementById('creator-name-input'); if (v) s.breeder = v.value.trim();
          v = document.getElementById('sf-sowing-date'); if (v) s.sowing_date = v.value;
          if (f.a && f.b) {
            var pA = f.a.value.trim(), pB = f.b.value.trim();
            if (pA && pB) s.formula = { parentA: pA, parentB: pB };
          }
        }
        // 補足欄 (shared)
        s.notes = desc;
        // 引用リンク (shared)
        if (contributeSources.length > 0) {
          s.citation_links = contributeSources.map(function(url) { return { url: url }; });
        }
        return s;
      }

      // Generate auto body text from structured fields (for backward compat)
      function generateBodyFromStructured(s) {
        var parts = [];
        if (s.origin_type === 'species') {
          if (s.species_subcategory && s.species_subcategory !== 'species') {
            var subLabels = { sp: 'sp.', ssp: 'ssp.', cf: 'cf.', aff: 'aff.' };
            parts.push('分類: ' + (subLabels[s.species_subcategory] || s.species_subcategory));
          }
          // Origin sentence (same shape as the database-generated species records)
          var sent = [];
          if (s.author_name) sent.push((s.publication_year ? s.publication_year + ' 年、' : '') + s.author_name + ' が記載した');
          if (s.type_locality) sent.push('タイプ産地は ' + s.type_locality);
          if (s.collector) sent.push('採集者は ' + s.collector + (s.collection_year ? '（' + s.collection_year + ' 年採集）' : ''));
          if (s.known_habitats) sent.push('分布は ' + s.known_habitats);
          if (sent.length) parts.push(sent.join('。') + '。');
        } else if (s.origin_type === 'clone') {
          if (s.namer) parts.push('名付けた人物: ' + s.namer + (s.naming_year ? ' (' + s.naming_year + ')' : ''));
        } else if (s.origin_type === 'hybrid') {
          if (s.breeder) parts.push('作出者: ' + s.breeder + (s.naming_year ? ' (' + s.naming_year + ')' : ''));
        } else if (s.origin_type === 'seedling') {
          if (s.breeder) parts.push('作出者: ' + s.breeder);
          if (s.sowing_date) parts.push('播種日: ' + s.sowing_date);
        }
        if (s.formula) parts.push('交配式: ' + s.formula.parentA + ' × ' + s.formula.parentB);
        if (s.notes) parts.push(s.notes);
        return parts.join('. ') || '';
      }

      // Hybrid parents: both parents, or what the person knows about them (親が不明 / 複合交配). 不明 ticks 親が不明
      // by itself, so it must pass here too (11-27: it stopped at this last button)
      var structured = buildStructuredFromForm(type);
      if (type === 'hybrid' && !structured.formula && !structured.formula_status && !(window.aoQuickPost && window.aoQuickPost())) {
        var hf = getActiveFormula('hybrid');
        showFieldError(hf.a, '親を 2 つ入れるか、「親が不明」「複合交配」のどちらかを選んでください');
        if (hf.a) hf.a.focus();
        return;
      }

      // ---- EDIT MODE: update existing record ----
      if (editMode && editCultivarKey) {
        var existingData = cultivarData[editCultivarKey];
        if (!existingData) { showToast('品種データが見つかりません', true); return; }

        // Update structured data in first non-formula origin
        var updatedSources = contributeSources.map(function(url) { return { icon: '\u{1F310}', text: url }; });
        var autoBody = generateBodyFromStructured(structured);
        var foundOrigin = false;
        var updatedOrigins = (existingData.origins || []).map(function(o) {
          if (o._type === 'formula') return o;
          if (!foundOrigin) {
            foundOrigin = true;
            // the body is someone's words (BOARD 10-08): editing changes the fields, never the text or who wrote it.
            // Only a body the site generated from the fields (body_generated), or an empty one, follows the new fields.
            var regen = o.body_generated || !String(o.body || '').trim();
            var updatedOrigin = Object.assign({}, o, {
              body: regen ? (autoBody || o.body || '') : o.body,
              structured: structured,
              sources: updatedSources.length > 0 ? updatedSources : o.sources
            });
            return updatedOrigin;
          }
          return o;
        });
        // If no non-formula origin existed, add one
        if (!foundOrigin) {
          updatedOrigins.unshift({
            trust: type === 'seedling' ? 50 : 30, trustClass: type === 'seedling' ? 'trust--mid' : 'trust--low',
            body: autoBody,
            structured: structured,
            source_type: 'manual',
            sources: updatedSources,
            author: { isAI: false, name: 'User', date: new Date().toISOString().slice(0, 10) },
            votes: { agree: 0, disagree: 0 }
          });
        }

        // Update formula (backward compat: keep data.formula for buildFormulaHtml)
        var updatedFormula = existingData.formula || null;
        if (structured.formula) {
          updatedFormula = Object.assign({}, updatedFormula || {}, structured.formula);
        }
        // Update creator name for seedlings
        if (type === 'seedling' && structured.breeder) {
          if (!updatedFormula) updatedFormula = {};
          updatedFormula.creatorName = structured.breeder || null;
        }

        // Disable submit button
        submitBtn.disabled = true;
        submitBtn.style.opacity = '0.5';

        var sbClient = window._supabaseClient;
        var nameChanged = fullName !== editCultivarKey;
        var isSeedlingEdit = type === 'seedling';

        // --- Upload parent photos if changed (seedlings) ---
        var editParentPhotoPromise;
        if (isSeedlingEdit && sbClient && (motherPhotoFile || fatherPhotoFile)) {
          var uploadParentPhoto = function(file, role) {
            if (!file) return Promise.resolve(null);
            return window.compressImage(file).then(function(compressed) {
              var path = 'seedling-parents/' + fullName.replace(/[^a-zA-Z0-9]/g, '_') + '/' + role + '_' + Date.now() + '.jpg';
              return sbClient.storage.from('gallery-images').upload(path, compressed, { contentType: 'image/jpeg', upsert: true }).then(function(res) {
                if (res.error) { console.warn('Parent photo upload error:', res.error); return null; }
                return path;
              });
            });
          };
          editParentPhotoPromise = Promise.all([
            uploadParentPhoto(motherPhotoFile, 'mother'),
            uploadParentPhoto(fatherPhotoFile, 'father')
          ]).then(function(paths) {
            if (!updatedFormula) updatedFormula = {};
            if (paths[0]) updatedFormula.motherPhoto = paths[0];
            if (paths[1]) updatedFormula.fatherPhoto = paths[1];
          }).catch(function(err) {
            console.warn('Parent photo upload failed:', err);
            showToast(t('toast_parent_photo_failed'), true);
          });
        } else {
          editParentPhotoPromise = Promise.resolve();
        }

        // --- Upload gallery images if added ---
        var editGalleryFiles = typeof window.getContributeFiles === 'function' ? window.getContributeFiles() : [];
        var editGalleryCaptions = typeof window.getContributeCaptions === 'function' ? window.getContributeCaptions() : [];
        var editGalleryLinkUrls = typeof window.getContributeLinkUrls === 'function' ? window.getContributeLinkUrls() : [];
        var editGalleryName = fullName.replace(' [Seedling]', '');

        editParentPhotoPromise.then(function() {
          // Build DB origins (include formula entry)
          var dbOrigins = updatedOrigins.filter(function(o) { return o._type !== 'formula'; });
          if (updatedFormula) {
            dbOrigins.push({ _type: 'formula', formula: updatedFormula });
          }

          // Update in Supabase
          var updatePromise;

          if (sbClient && window._currentUser) {
            var rpcParams = {
              p_cultivar_name: editCultivarKey,
              p_new_cultivar_name: nameChanged ? fullName : null,
              p_new_genus: nameChanged ? genus : null,
              p_new_type: type,
              p_origins: dbOrigins
            };
            updatePromise = sbClient.rpc('update_with_edit_key_hash', rpcParams).then(function(res) {
              if (res.error) throw new Error(res.error.message);
              var result = res.data;
              if (result && !result.success) throw new Error(result.error || 'Update failed');
              // the photos, individuals and the old name moved with it in the database (11-29); the page's copy follows
              if (nameChanged && window.spAskAfterRename) window.spAskAfterRename(editCultivarKey, fullName, existingData);
              if (_askSel && window.spAskSave) return window.spAskSave(existingData._id, _askSel);
            });
          } else if (sbClient) {
            submitBtn.disabled = false;
            submitBtn.style.opacity = '';
            showToast('編集するにはログインが必要です', true);
            return;
          } else {
            updatePromise = Promise.resolve();
          }

          return updatePromise.then(function() {
            // Upload gallery images if any (use same uploadGalleryImage as new registration)
            if (editGalleryFiles.length > 0 && typeof window.uploadGalleryImage === 'function') {
              var existingDbCount = document.querySelectorAll('#contribute-preview .upload-preview__item[data-image-id]').length;
              return Promise.all(editGalleryFiles.map(function(file, fi) {
                return window.uploadGalleryImage(file, editGalleryName, editGalleryCaptions[fi] || '', editGalleryLinkUrls[fi] || '', existingDbCount + fi).catch(function(err) {
                  console.warn('Gallery image upload failed:', file.name, err);
                  return null;
                });
              }));
            }
            return Promise.resolve([]);
          });
        }).then(function() {
          // Update local data
          if (nameChanged) {
            // Move data to new key
            cultivarData[fullName] = existingData;
            delete cultivarData[editCultivarKey];
            existingData._type = type;
            // Update the cultivar row in the genus list
            var oldRow = findByDataKey('.cultivar-row__name', editCultivarKey);
            if (oldRow) {
              oldRow.setAttribute('data-key', fullName);
              var displayName = fullName.replace(' [Seedling]', '');
              oldRow.textContent = displayName;
            }
          }
          existingData.origins = updatedOrigins;
          if (updatedFormula) existingData.formula = updatedFormula;
          // Update derived local fields
          if (updatedFormula && updatedFormula.creatorName) {
            existingData._creatorName = updatedFormula.creatorName;
          } else {
            existingData._creatorName = null;
          }

          // Navigate back to cultivar detail
          var navKey = nameChanged ? fullName : editCultivarKey;
          var fakeRow = document.createElement('div');
          fakeRow.innerHTML = '<span class="badge badge--' + type + '"></span>';
          if (type === 'species') fakeRow.innerHTML = '<span class="badge badge--species"></span>';
          updateCultivarDetail(navKey, fakeRow);
          navigateTo('cultivar', { cultivar: navKey, _skipUpdate: true }, true);

          // Exit edit mode and reset
          window.exitEditMode();
          submitBtn.disabled = false;
          submitBtn.style.opacity = '';
          motherPhotoFile = null; fatherPhotoFile = null;
          showToast(t('toast_updated'));
        }).catch(function(err) {
          submitBtn.disabled = false;
          submitBtn.style.opacity = '';
          showToast('更新エラー: ' + (err.message || err), true);
        });
        return; // Don't continue to new registration logic
      }

      // Build data entry with structured fields
      var newEntry = { origins: [] };
      var isSeedling = type === 'seedling';
      newEntry._type = type;
      // 原種 / Hybrid / 不明 is kept as a tag on Hybrid and Clone rows (11-25)
      var kindTags = window.aoKindTags ? window.aoKindTags(type) : [];
      if (kindTags.length) newEntry._tags = kindTags;
      // 写真と名前だけ (11-27): kept as a tag so the people who check new names can find it
      if (window.aoQuickPost && window.aoQuickPost()) newEntry._tags = (newEntry._tags || []).concat(['quick_post']);
      // 親が不明 / 複合交配 is a fact about the row (the record gate reads formula_status), not only a word in the origin
      if (type === 'hybrid' && structured.formula_status) newEntry._formulaStatus = structured.formula_status;
      var autoBody = generateBodyFromStructured(structured);
      // Check if structured has any meaningful content
      var hasStructuredContent = autoBody || structured.notes || (structured.formula && structured.formula.parentA);
      // the person's own words are the body, as written; the fields stay in structured (BOARD 10-08)
      var ownWords = String(structured.notes || '').trim();

      if (hasStructuredContent) {
        // User provided structured origin
        var origin = {
          trust: isSeedling ? 50 : 30, trustClass: isSeedling ? 'trust--mid' : 'trust--low',
          body: ownWords || autoBody,
          body_generated: !ownWords,
          provenance: ownWords ? 'contributor' : 'generated',
          // the words are the body; notes would only repeat them
          structured: ownWords ? Object.assign({}, structured, { notes: null }) : structured,
          source_type: 'manual',
          sources: contributeSources.map(function(url) { return { icon: '\u{1F310}', text: url }; }),
          author: { isAI: false, name: 'User', date: new Date().toISOString().slice(0, 10) },
          votes: { agree: 0, disagree: 0 }
        };
        // D: values the AI auto-fill put in, still unchanged at submit, are marked as an AI draft
        if (window._aiAutofillValues) {
          var aiFields = Object.keys(window._aiAutofillValues).filter(function(f) { return String(structured[f] == null ? '' : structured[f]) === String(window._aiAutofillValues[f]); });
          if (aiFields.length) origin.structured = Object.assign({}, origin.structured, { ai_draft_fields: aiFields });
        }
      } else if (!isSeedling && type !== 'species') {
        // nothing written: no record. A Clone gets the AI's own record after posting (由来モデル 11-30);
        // the page shows 「AI 調査中」 meanwhile, not a placeholder record
        var origin = null;
      } else if (type === 'species') {
        // Species with no structured content: create empty manual origin
        var origin = {
          trust: 30, trustClass: 'trust--low',
          body: '',
          structured: structured,
          source_type: 'manual',
          sources: [],
          author: { isAI: false, name: 'User', date: new Date().toISOString().slice(0, 10) },
          votes: { agree: 0, disagree: 0 }
        };
      } else {
        // Seedling with minimal data
        var origin = hasStructuredContent ? null : {
          trust: 50, trustClass: 'trust--mid',
          body: '',
          structured: structured,
          source_type: 'manual',
          sources: [],
          author: { isAI: false, name: 'User', date: new Date().toISOString().slice(0, 10) },
          votes: { agree: 0, disagree: 0 }
        };
      }

      // Formula for backward compat (keep data.formula for buildFormulaHtml)
      if (structured.formula) {
        newEntry.formula = Object.assign({}, structured.formula);
      }
      // Creator name for seedlings (backward compat)
      if (type === 'seedling' && structured.breeder) {
        if (!newEntry.formula) newEntry.formula = {};
        newEntry.formula.creatorName = structured.breeder;
      }
      if (origin) newEntry.origins.push(origin);

      // Disable submit button to prevent double-click
      if (!rateLimit('contribute', 30000)) { showToast(t('rate_limit_submit'), true); return; }
      submitBtn.disabled = true;
      submitBtn.style.opacity = '0.5';

      // --- Helper: finish submit (add to UI, navigate, reset form) ---
      function finishSubmit() {
        if (typeof window.clearContributeDraft === 'function') window.clearContributeDraft();
        try { localStorage.setItem('ao-posted', '1'); } catch (e) {}
        if (typeof window.offerInstall === 'function') setTimeout(window.offerInstall, 4000);
        // Store user info for poster name display
        if (window._currentUser) {
          newEntry._userId = window._currentUser.id;
          newEntry._posterName = (window._profileCache && window._profileCache[window._currentUser.id]) || '名前未設定';
          newEntry._type = type;
        }
        cultivarData[fullName] = newEntry;

        // Add to data store and re-render genus page
        var slug = genus.toLowerCase();
        if (!_genusItems[slug]) _genusItems[slug] = [];
        _genusItems[slug].push({ fullName: fullName, entry: newEntry, meta: { genus: genus, type: type, created_at: new Date().toISOString(), user_id: newEntry._userId || null, id: newEntry._id || null } });
        var genusEl = document.getElementById('genus-' + slug);
        if (genusEl) {
          paginateGenus(genusEl, 1);
          // Update genus card count
          var genusCards = document.querySelectorAll('.genus-card');
          genusCards.forEach(function(card) {
            var g = card.getAttribute('data-genus');
            if (g === slug) {
              var countEl = card.querySelector('.genus-card__count');
              if (countEl) {
                var total = (_genusItems[slug] || []).filter(function(it) { return it.meta.type !== 'seedling'; }).length;
                countEl.textContent = total + (currentLang === 'en' ? ' Cultivars' : ' 品種');
              }
            }
          });
        }

        // Navigate to new cultivar detail
        var fakeRow = document.createElement('div');
        fakeRow.innerHTML = '<span class="badge badge--' + type + '"></span>';
        if (type === 'species') fakeRow.innerHTML = '<span class="badge badge--species"></span>';
        // The entry's page shows a one-time share band for what was just recorded
        try { sessionStorage.setItem('just_recorded', fullName); } catch (e) {}
        updateCultivarDetail(fullName, fakeRow);
        navigateTo('cultivar', { cultivar: fullName, _skipUpdate: true }, true);

        // Reset form
        if (window.spAskReset) window.spAskReset(true);
        if (contributeName) contributeName.value = '';
        if (contributeDesc) contributeDesc.value = '';
        if (contributeGenus) contributeGenus.selectedIndex = 0;
        var speciesRadio = document.querySelector('#page-contribute input[name="cultivar-type"][value="species"]');
        if (speciesRadio) { speciesRadio.checked = true; speciesRadio.dispatchEvent(new Event('change')); }
        if (formulaParentA) formulaParentA.value = '';
        if (formulaParentB) formulaParentB.value = '';
        if (hybridFormulaA) hybridFormulaA.value = '';
        if (hybridFormulaB) hybridFormulaB.value = '';
        if (seedlingFormulaA) seedlingFormulaA.value = '';
        if (seedlingFormulaB) seedlingFormulaB.value = '';
        ['sf-author-name','sf-publication-year','sf-collector','sf-collection-year','sf-type-locality','sf-known-habitats',
         'sf-clone-namer','sf-clone-naming-year','sf-hybrid-breeder','sf-hybrid-naming-year','sf-sowing-date'].forEach(function(id) {
          var el = document.getElementById(id); if (el) el.value = '';
        });
        if (contributeSourceInput) contributeSourceInput.value = '';
        contributeSources = [];
        renderContributeSources();
        if (duplicateAlert) duplicateAlert.style.display = 'none';
        window._aiAutofillUsed = false;
        if (typeof window.resetContributeImages === 'function') window.resetContributeImages();
        motherPhotoFile = null; fatherPhotoFile = null;
        ['mother', 'father'].forEach(function(p) {
          var inp = document.getElementById(p + '-photo-input');
          var prev = document.getElementById(p + '-preview');
          var area = document.getElementById(p + '-upload');
          if (inp) inp.value = '';
          if (prev) prev.innerHTML = '';
          if (area) area.style.display = '';
        });
        var parentPhotosSection = document.getElementById('parent-photos-section');
        if (parentPhotosSection) parentPhotosSection.style.display = 'none';
        submitBtn.disabled = false;
        submitBtn.style.opacity = '';
        showToast(t('submit_success'));
        trackEvent('contribute_cultivar', { cultivar_name: fullName, type: type });
      }

      function handleSubmitError(msg) {
        submitBtn.disabled = false;
        submitBtn.style.opacity = '';
        showToast(msg, true);
      }

      // --- Upload parent photos first (seedlings), then save to DB ---
      var photoUploadPromise;
      var sbClient = window._supabaseClient;
      if (isSeedling && sbClient && (motherPhotoFile || fatherPhotoFile)) {
        var uploadParentPhoto = function(file, role) {
          if (!file) return Promise.resolve(null);
          return window.compressImage(file).then(function(compressed) {
            var path = 'seedling-parents/' + fullName.replace(/[^a-zA-Z0-9]/g, '_') + '/' + role + '_' + Date.now() + '.jpg';
            return sbClient.storage.from('gallery-images').upload(path, compressed, { contentType: 'image/jpeg', upsert: true }).then(function(res) {
              if (res.error) { console.warn('Parent photo upload error:', res.error); return null; }
              return path;
            });
          });
        };
        photoUploadPromise = Promise.all([
          uploadParentPhoto(motherPhotoFile, 'mother'),
          uploadParentPhoto(fatherPhotoFile, 'father')
        ]).then(function(paths) {
          if (paths[0] || paths[1]) {
            if (!newEntry.formula) newEntry.formula = {};
            if (paths[0]) newEntry.formula.motherPhoto = paths[0];
            if (paths[1]) newEntry.formula.fatherPhoto = paths[1];
          }
        }).catch(function(err) {
          console.warn('Parent photo upload failed:', err);
          showToast(t('toast_parent_photo_failed'), true);
        });
      } else {
        photoUploadPromise = Promise.resolve();
      }

      // Grab gallery files before any async operations
      var galleryFiles = typeof window.getContributeFiles === 'function' ? window.getContributeFiles() : [];
      var galleryCaptions = typeof window.getContributeCaptions === 'function' ? window.getContributeCaptions() : [];
      var galleryLinkUrls = typeof window.getContributeLinkUrls === 'function' ? window.getContributeLinkUrls() : [];
      // Gallery uses display name (without [Seedling]) to match h1 and detail page
      var galleryName = fullName.replace(' [Seedling]', '');
      // the step form (phones): the photos go up through the photo sheet once the name is recorded, so they get its
      // frame, date and own-photo check like every other photo (owner, 12-01). Its 一言 starts with what was written
      var _cp = document.getElementById('page-contribute');
      var photosViaSheet = galleryFiles.length > 0 && typeof window.openPhotoSheet === 'function' && !!_cp && _cp.classList.contains('contribute--stepped');

      // After parent photos are ready, save to DB, upload gallery images, then update UI
      photoUploadPromise.then(function() {
        var _privEl = document.getElementById('seedling-private');
        var baseMeta = (newEntry._tags || newEntry._formulaStatus) ? Object.assign({}, newEntry._tags ? { tags: newEntry._tags } : {}, newEntry._formulaStatus ? { formula_status: newEntry._formulaStatus } : {}) : null;
        if (!spClone) return addUserCultivar(fullName, newEntry, { genus: genus, type: type, is_private: type === 'seedling' && _privEl ? !!_privEl.checked : false, meta: baseMeta });
        // 原種 + Clone: saved as a numbered individual linked to its species (owner, 12-01). The species page is found,
        // or made first with the name only; everything the person wrote stays on the individual's own entry
        return window.aoSpeciesFor(genus, spEpithet).then(function(sp) {
          var code = (fullName.match(/'([^']+)'$/) || [])[1];
          var renamed = code ? sp.name + " '" + code + "'" : fullName;
          if (renamed !== fullName && sp.name.toLowerCase() !== (genus + ' ' + spEpithet).toLowerCase()) {
            // the epithet was another name of a species already here: the individual goes under the species' own name
            if (cultivarData[renamed]) throw new Error(t('error_duplicate'));
            fullName = renamed; galleryName = renamed;
          }
          newEntry._selectedFrom = sp.id;
          newEntry._tags = (newEntry._tags || []).filter(function(x) { return x !== 'individual'; }).concat(['individual']);
          return addUserCultivar(fullName, newEntry, { genus: genus, type: 'clone', is_private: false,
            meta: Object.assign({}, baseMeta || {}, { selected_from_id: sp.id, tags: newEntry._tags }) });
        });
      }).then(function(rpcResult) {
        // 名前なし: the number is used now; 教えてほしい株: the question goes on the new row (11-29)
        if (window.spNamelessUsed) window.spNamelessUsed(fullName);
        var newId = rpcResult && rpcResult.id;
        if (newId) newEntry._id = newEntry._id || newId;
        if (newId && _askSel && _askSel.topics && window.spAskSave) return window.spAskSave(newId, _askSel, fullName);
      }).then(function() {
        // Upload gallery images after DB record exists
        if (galleryFiles.length > 0 && !photosViaSheet && typeof window.uploadGalleryImage === 'function') {
          return Promise.all(galleryFiles.map(function(file, fi) {
            return window.uploadGalleryImage(file, galleryName, galleryCaptions[fi] || '', galleryLinkUrls[fi] || '', fi).catch(function(err) {
              console.warn('Gallery image upload failed:', file.name, err);
              return null;
            });
          }));
        }
      }).then(function() {
        try {
          finishSubmit();
        } catch (finishErr) {
          console.error('finishSubmit error:', finishErr);
          showToast(t('toast_submit_error'), true);
        }
        if (photosViaSheet) {
          var note = galleryCaptions.filter(function(c) { return c && c !== 'Clone'; }).join(' · ');
          setTimeout(function() {
            window.openPhotoSheet(galleryName, galleryFiles);
            var capEl = document.getElementById('photo-sheet-caption');
            if (capEl && note && !capEl.value) capEl.value = note.slice(0, 200);
          }, 700);
        }
        if (typeof window.loadCultivarThumbnails === 'function') {
          setTimeout(window.loadCultivarThumbnails, 500);
        }
      }).catch(function(err) {
        console.error('Submit error details:', err);
        var msg = err.message || String(err);
        if (msg.indexOf('Seedling quota exceeded') !== -1) {
          handleSubmitError('無料の実生の記録枠を使い切りました。会員の受付を始めたらお知らせします');
          showPaywallModal('contribute_quota');
        } else {
          handleSubmitError('エラー: ' + msg);
        }
      });
    });
  }
})();

// ========================================
// ADD ORIGIN INLINE FORM (Cultivar detail page)
// ========================================
(function() {
  var originForm = document.getElementById('add-origin-form');
  var submitOriginBtn = originForm ? originForm.querySelector('.btn--primary') : null;
  var cancelOriginBtn = document.getElementById('btn-cancel-origin');
  var originSources = [];

  // Source add button in origin form
  var sourceAddBtn = originForm ? originForm.querySelector('.btn--secondary') : null;
  var sourceInput = originForm ? originForm.querySelector('input[type="url"]') : null;

  if (sourceAddBtn && sourceInput) {
    sourceAddBtn.addEventListener('click', function(e) {
      e.preventDefault();
      var url = sourceInput.value.trim();
      if (!url) return;
      if (!/^https?:\/\/.+/i.test(url)) { showToast(t('toast_url_invalid'), true); return; }
      originSources.push(url);
      sourceInput.value = '';
      // Visual feedback - show added sources
      var hint = sourceAddBtn.parentElement.nextElementSibling;
      if (!hint || !hint.classList.contains('origin-source-list')) {
        hint = document.createElement('div');
        hint.className = 'origin-source-list';
        sourceAddBtn.parentElement.after(hint);
      }
      hint.innerHTML = '';
      originSources.forEach(function(u, i) {
        hint.innerHTML += '<div class="text-sm mt-xs">' + escHtml(u) + ' <span class="cursor-pointer text-dark" data-remove-origin-src="' + i + '">&times;</span></div>';
      });
    });
  }

  // Remove source in origin form
  if (originForm) {
    originForm.addEventListener('click', function(e) {
      var rm = e.target.getAttribute('data-remove-origin-src');
      if (rm !== null) {
        originSources.splice(parseInt(rm, 10), 1);
        var list = originForm.querySelector('.origin-source-list');
        if (list) {
          list.innerHTML = '';
          originSources.forEach(function(u, i) {
            list.innerHTML += '<div class="text-sm mt-xs">' + escHtml(u) + ' <span class="cursor-pointer text-dark" data-remove-origin-src="' + i + '">&times;</span></div>';
          });
        }
      }
    });
  }

  // Submit origin
  if (submitOriginBtn) {
    submitOriginBtn.addEventListener('click', function(e) {
      e.preventDefault();
      if (!rateLimit('add_origin', 15000)) { showToast(t('rate_limit_wait'), true); return; }
      var desc = document.getElementById('ao-description');
      var descText = desc ? desc.value.trim() : '';

      // Get current cultivar
      var cultivarPage = document.getElementById('page-cultivar');
      var h1 = cultivarPage ? cultivarPage.querySelector('h1') : null;
      var cultivarName = h1 ? h1Key(h1) : '';
      var cData = cultivarData[cultivarName] || cultivarData[cultivarName + ' [Seedling]'];
      if (!cultivarName || !cData) return;
      var cType = cData._type || 'species';

      // Build structured data from inline form
      var aoStructured = { origin_type: cType, notes: descText };
      if (cType === 'species') {
        var v;
        v = document.getElementById('ao-author-name'); if (v && v.value.trim()) aoStructured.author_name = v.value.trim();
        v = document.getElementById('ao-publication-year'); if (v && v.value) aoStructured.publication_year = parseInt(v.value, 10) || null;
        v = document.getElementById('ao-collector'); if (v && v.value.trim()) aoStructured.collector = v.value.trim();
        v = document.getElementById('ao-collection-year'); if (v && v.value) aoStructured.collection_year = parseInt(v.value, 10) || null;
        v = document.getElementById('ao-type-locality'); if (v && v.value.trim()) aoStructured.type_locality = v.value.trim();
        v = document.getElementById('ao-known-habitats'); if (v && v.value.trim()) aoStructured.known_habitats = v.value.trim();
      } else if (cType === 'clone') {
        var v;
        v = document.getElementById('ao-clone-namer'); if (v && v.value.trim()) aoStructured.namer = v.value.trim();
        v = document.getElementById('ao-clone-naming-year'); if (v && v.value) aoStructured.naming_year = parseInt(v.value, 10) || null;
        var pA = document.getElementById('ao-clone-parentA'), pB = document.getElementById('ao-clone-parentB');
        if (pA && pB && pA.value.trim() && pB.value.trim()) aoStructured.formula = { parentA: pA.value.trim(), parentB: pB.value.trim() };
      } else if (cType === 'hybrid') {
        var v;
        v = document.getElementById('ao-hybrid-breeder'); if (v && v.value.trim()) aoStructured.breeder = v.value.trim();
        v = document.getElementById('ao-hybrid-naming-year'); if (v && v.value) aoStructured.naming_year = parseInt(v.value, 10) || null;
        var pA = document.getElementById('ao-hybrid-parentA'), pB = document.getElementById('ao-hybrid-parentB');
        if (pA && pB && pA.value.trim() && pB.value.trim()) aoStructured.formula = { parentA: pA.value.trim(), parentB: pB.value.trim() };
      } else if (cType === 'seedling') {
        var v;
        v = document.getElementById('ao-seedling-breeder'); if (v && v.value.trim()) aoStructured.breeder = v.value.trim();
        v = document.getElementById('ao-sowing-date'); if (v && v.value) aoStructured.sowing_date = v.value;
        var pA = document.getElementById('ao-seedling-parentA'), pB = document.getElementById('ao-seedling-parentB');
        if (pA && pB && pA.value.trim() && pB.value.trim()) aoStructured.formula = { parentA: pA.value.trim(), parentB: pB.value.trim() };
      }
      if (originSources.length > 0) {
        aoStructured.citation_links = originSources.map(function(url) { return { url: url }; });
      }

      // Auto-generate body for backward compat
      // the person's words are the body as written; without words, one line from the fields (T66 names)
      var bodyParts = [];
      if (aoStructured.author_name) bodyParts.push('記載者: ' + aoStructured.author_name);
      if (aoStructured.collector) bodyParts.push('採集者: ' + aoStructured.collector);
      if (aoStructured.type_locality) bodyParts.push('タイプ産地: ' + aoStructured.type_locality);
      if (aoStructured.breeder || aoStructured.namer) bodyParts.push((aoStructured.breeder ? '作出者: ' : '命名者: ') + (aoStructured.breeder || aoStructured.namer));
      if (aoStructured.formula) bodyParts.push('交配式: ' + aoStructured.formula.parentA + ' × ' + aoStructured.formula.parentB);
      var autoBody = descText || bodyParts.join('. ');
      var aoBodyGenerated = !descText;

      // Require at least some content
      if (!autoBody && !descText) { showToast(t('origin_desc_required'), true); return; }

      var pA = aoStructured.formula ? aoStructured.formula.parentA : '';
      var pB = aoStructured.formula ? aoStructured.formula.parentB : '';

      if (!window._currentUser) { if (window.requireLogin) window.requireLogin({ a: 'record', k: cultivarName }); return; }
      if (window.aoNameGate && window.aoNameGate()) return;
      var _sb = window._supabaseClient;
      if (!_sb) { showToast(t('toast_db_save_failed'), true); return; }
      var _me = window._currentUser;
      var newOrigin = {
        trust: 25, trustClass: 'trust--low',
        body: autoBody,
        body_generated: aoBodyGenerated,
        structured: aoStructured,
        source_type: 'manual',
        sources: originSources.map(function(url) { return { icon: '\u{1F310}', text: url }; }),
        author: { isAI: false, name: (window._profileCache && window._profileCache[_me.id]) || 'User', user_id: _me.id, date: new Date().toISOString().slice(0, 10) },
        votes: { agree: 0, disagree: 0 }
      };

      // Disable submit to prevent double submission
      var _btnText = submitOriginBtn.textContent;
      submitOriginBtn.disabled = true; submitOriginBtn.style.opacity = '0.5'; submitOriginBtn.textContent = '送信中…';
      function done() { submitOriginBtn.disabled = false; submitOriginBtn.style.opacity = ''; submitOriginBtn.textContent = _btnText; }
      function failed(err) {
        done();
        console.error('Failed to save origin to DB:', err);
        _rateLimits.add_origin = 0;   // let 「もう一度」 through at once
        showToast('保存できませんでした。入力は残っています', true, { sticky: true, action: { label: 'もう一度', fn: function() { submitOriginBtn.click(); } } });
      }

      // Persist via RPC first; the page shows the record only once the database has it
      var originToSave = JSON.parse(JSON.stringify(newOrigin));
      getUserIp().then(function(userIp) {
        return _sb.rpc('append_origin', { p_cultivar_name: cultivarName, p_origin: originToSave, p_ip: userIp }).then(function(r) {
          if (r.error || (r.data && r.data.success === false)) throw (r.error || new Error(r.data.error || 'append_origin failed'));
          if (r.data && r.data.origin_id) newOrigin.id = r.data.origin_id;
          // the formula is a second, optional row; a failure there does not undo the record
          if (pA && pB) {
            return _sb.rpc('append_origin', { p_cultivar_name: cultivarName, p_origin: { _type: 'formula', formula: { parentA: pA, parentB: pB } }, p_ip: userIp }).then(function(r2) {
              if (r2.error || (r2.data && r2.data.success === false)) console.warn('formula append failed', r2.error || r2.data);
            });
          }
        });
      }).then(function() {
        done();
        cData.origins.push(newOrigin);
        if (pA && pB && !cData.formula) cData.formula = { parentA: pA, parentB: pB };
        renderOrigins(cultivarName);

        // a record added by a person is shown as written; the AI does not check it (由来モデル 11-30)

        // Reset form
        if (desc) desc.value = '';
        originSources = [];
        var list = originForm.querySelector('.origin-source-list');
        if (list) list.innerHTML = '';
        ['ao-description','ao-author-name','ao-publication-year','ao-collector','ao-collection-year','ao-type-locality','ao-known-habitats',
         'ao-clone-namer','ao-clone-naming-year','ao-clone-parentA','ao-clone-parentB',
         'ao-hybrid-breeder','ao-hybrid-naming-year','ao-hybrid-parentA','ao-hybrid-parentB',
         'ao-seedling-breeder','ao-sowing-date','ao-seedling-parentA','ao-seedling-parentB'].forEach(function(id) {
          var el = document.getElementById(id); if (el) el.value = '';
        });
        originForm.style.display = 'none';
        var toggle = document.getElementById('add-origin-toggle');
        if (toggle) toggle.style.display = 'block';
        if (window.closeRecordSheet) window.closeRecordSheet();
        var recs = document.getElementById('origins-container') || document.getElementById('add-origin-section');
        if (recs && recs.scrollIntoView) recs.scrollIntoView({ behavior: 'smooth', block: 'start' });
        showToast(t('origin_added'));
        if (typeof gtag === 'function') gtag('event', 'origin_added', { type: cType, with_text: descText ? 1 : 0 });
      }).catch(failed);
    });
  }
})();

// ========================================
// UPDATE paginateGenus to use t()
// Override paginateGenus count text to use t()
var _origPaginate = paginateGenus;
paginateGenus = function(genusEl, page) {
  _origPaginate(genusEl, page);
  var countEl = genusEl.querySelector('.text-muted.mb-lg');
  if (countEl) {
    var slug = genusEl.id.replace('genus-', '');
    var allItems = _genusItems[slug] || [];
    if (allItems.length === 0 && !window._dataFullyLoaded) return; // server path writes its own count
    // pages.js may not have run (a crawler that skipped it): the genus section itself is the view
    var scope = typeof getActiveView === 'function' ? getActiveView(genusEl) : genusEl;
    var isSeedling = scope.getAttribute('data-genus-view') === 'seedlings';
    var totalCount = allItems.filter(function(it) { return isSeedling ? it.meta.type === 'seedling' : it.meta.type !== 'seedling'; }).length;
    var filtered = typeof getFilteredItems === 'function' ? getFilteredItems(genusEl) : allItems;
    var input = scope.querySelector('.search-bar__input');
    if (input && input.value.trim()) {
      countEl.textContent = t('search_hit').replace('{n}', filtered.length).replace('{total}', totalCount);
    } else {
      countEl.textContent = ''; // the count lives in the stats line (収録 n 品種)
    }
  }
};

// Override globalSearch to use t() — delegates to _origGlobalSearch for full logic
var _origGlobalSearch = typeof globalSearch === 'function' ? globalSearch : function() {};   // pages.js did not arrive (a crawler that skips a script): the rest of this file still runs
globalSearch = function(query) {
  _origGlobalSearch(query);
  // Apply translated title after original function sets it
  var title = document.getElementById('search-title');
  if (title) title.textContent = t('search_title_tpl').replace('{q}', query);
};

// Re-initialize pagination with translated text
document.querySelectorAll('.genus-content').forEach(function(g) {
  paginateGenus(g, 1);
});

// Hook into updateCultivarDetail
var _origUpdateDetail = updateCultivarDetail;
updateCultivarDetail = function(cultivarName, rowEl) {
  _origUpdateDetail(cultivarName, rowEl);
  // Restore gallery images for this cultivar
  if (typeof window.renderGalleryForCultivar === 'function') {
    window.renderGalleryForCultivar(cultivarName);
  }
};

// ========================================
// IMAGE UPLOAD
// ========================================
(function() {
  var MAX_SIZE = 20 * 1024 * 1024; // 20MB
  var ALLOWED_TYPES = ['image/jpeg', 'image/png', 'image/webp'];
  var GALLERY_STORAGE_KEY = 'plants-story-gallery-images';
  var VOTE_STORAGE_KEY = 'plants-story-image-votes';
  var BUCKET_NAME = 'gallery-images';

  function getSupabase() { return window._supabaseClient || null; }
  function getSupabaseUrl() { return window._SUPABASE_URL || ''; }

  // Compress image using Canvas API (preserves aspect ratio)
  function compressImage(file, maxLongSide, quality) {
    maxLongSide = maxLongSide || 2048;
    quality = quality || 0.9;
    return new Promise(function(resolve, reject) {
      var img = new Image();
      img.onload = function() {
        var w = img.width;
        var h = img.height;
        // Resize if longer side exceeds maxLongSide
        if (Math.max(w, h) > maxLongSide) {
          if (w > h) {
            h = Math.round(h * maxLongSide / w);
            w = maxLongSide;
          } else {
            w = Math.round(w * maxLongSide / h);
            h = maxLongSide;
          }
        }
        var canvas = document.createElement('canvas');
        canvas.width = w;
        canvas.height = h;
        var ctx = canvas.getContext('2d');
        ctx.drawImage(img, 0, 0, w, h);
        // Prefer WebP for smaller file sizes, fallback to JPEG
        var useWebP = typeof canvas.toBlob === 'function';
        if (useWebP) {
          canvas.toBlob(function(webpBlob) {
            if (webpBlob && webpBlob.type === 'image/webp') {
              resolve(new File([webpBlob], file.name.replace(/\.\w+$/, '.webp'), { type: 'image/webp' }));
            } else {
              // Browser doesn't support WebP encoding, fallback to JPEG
              canvas.toBlob(function(jpgBlob) {
                if (!jpgBlob) { reject(new Error('Compression failed')); return; }
                resolve(new File([jpgBlob], file.name.replace(/\.\w+$/, '.jpg'), { type: 'image/jpeg' }));
              }, 'image/jpeg', quality);
            }
          }, 'image/webp', quality);
        } else {
          reject(new Error('Compression not supported'));
        }
      };
      img.onerror = function() { reject(new Error('Failed to load image')); };
      img.src = URL.createObjectURL(file);
    });
  }
  psExport('compressImage', compressImage); // Expose for parent photo uploads

  function validateFile(file) {
    if (ALLOWED_TYPES.indexOf(file.type) === -1) {
      showToast(t('upload_error_type'), true);
      return false;
    }
    if (file.size > MAX_SIZE) {
      showToast(t('upload_error_size'), true);
      return false;
    }
    return true;
  }

  // --- localStorage fallback ---
  function getGalleryStore() {
    try { return JSON.parse(localStorage.getItem(GALLERY_STORAGE_KEY) || '{}'); } catch(e) { return {}; }
  }
  function saveGalleryImageLocal(cultivarName, dataUrl) {
    var store = getGalleryStore();
    if (!store[cultivarName]) store[cultivarName] = [];
    store[cultivarName].push(dataUrl);
    safeLSSet(GALLERY_STORAGE_KEY, JSON.stringify(store));
  }
  function removeGalleryImageLocal(cultivarName, index) {
    var store = getGalleryStore();
    if (store[cultivarName]) {
      store[cultivarName].splice(index, 1);
      if (store[cultivarName].length === 0) delete store[cultivarName];
      safeLSSet(GALLERY_STORAGE_KEY, JSON.stringify(store));
    }
  }
  function getGalleryImagesLocal(cultivarName) {
    var store = getGalleryStore();
    return store[cultivarName] || [];
  }

  // --- Vote tracking (prevent duplicate votes) ---
  function getVotedImages() {
    try { return JSON.parse(localStorage.getItem(VOTE_STORAGE_KEY) || '{}'); } catch(e) { return {}; }
  }
  function markVoted(imageId, voteType) {
    var voted = getVotedImages();
    voted[imageId] = voteType;
    localStorage.setItem(VOTE_STORAGE_KEY, JSON.stringify(voted));
  }
  function getVote(imageId) {
    return getVotedImages()[imageId] || null;
  }

  // a photo's delete request is offered to the person who uploaded it and to admins; every other signed-in
  // visitor gets 報告 (the same form, without 間違えてアップロードした), so a wrong or unfit photo can reach the admin
  function canRequestImageDelete(opts) {
    var u = window._currentUser;
    if (!u) return false;
    if (u.app_metadata && u.app_metadata.role === 'admin') return true;
    return !!(opts && opts.ownerId && opts.ownerId === u.id);
  }
  function imageReportLink(opts) {
    if (!(opts && opts.imageId) || !window._currentUser) return '';
    return canRequestImageDelete(opts)
      ? '<a class="gallery__delete" data-mine="1">' + t('request_delete') + '</a>'
      : '<a class="gallery__delete">' + t('report_photo') + '</a>';
  }

  // --- Supabase Storage helpers ---
  function getPublicUrl(storagePath) {
    if (/^pv:/.test(storagePath || '')) return '';   // private: a signed URL is set after the item is drawn
    // the detail gallery shows photos at most ~600px wide; 1200 keeps them sharp on phones
    if (BUCKET_NAME === 'gallery-images' && window.galleryImg) return window.galleryImg(storagePath, 1200);
    return getSupabaseUrl() + '/storage/v1/object/public/' + BUCKET_NAME + '/' + storagePath;
  }

  // the display_order that puts photos in front of the plant's photos: one less than the smallest there (12-02,
  // 追加した写真を先頭に). Resolves to 0 for a plant without photos, or when the list can't be read.
  function frontOrder(cultivarName) {
    var sb = getSupabase();
    if (!sb) return Promise.resolve(0);
    return sb.from('cultivar_images').select('display_order')
      .eq('cultivar_name', String(cultivarName || '').replace(' [Seedling]', ''))
      .order('display_order', { ascending: true }).limit(1)
      .then(function(r) {
        var m = r && !r.error && r.data && r.data[0] ? Number(r.data[0].display_order) : NaN;
        return isFinite(m) ? m - 1 : 0;
      }, function() { return 0; });
  }

  function uploadToSupabase(file, cultivarName, caption, linkUrl, displayOrder, extra) {
    // photos are filed under the shown name: a seedling's ' [Seedling]' is not part of it (renderGalleryForCultivar reads it so)
    cultivarName = String(cultivarName || '').replace(' [Seedling]', '');
    var sb = getSupabase();
    if (!sb) return Promise.reject('No Supabase');
    var safeName = cultivarName.replace(/[^a-zA-Z0-9_' -]/g, '_');
    // no order given: the new photo goes first
    var toFront = typeof displayOrder !== 'number';
    var orderReady = typeof displayOrder === 'number' ? Promise.resolve(displayOrder) : frontOrder(cultivarName);
    return Promise.all([compressImage(file), getUserIp(), orderReady]).then(function(results) {
      displayOrder = results[2];
      var compressed = results[0];
      var userIp = results[1];
      var ext = 'jpg';
      // a private seedling's photo is private too: its own bucket under the uploader's folder (T125)
      var entry = (typeof cultivarData !== 'undefined') && (cultivarData[cultivarName + ' [Seedling]'] || cultivarData[cultivarName]);
      var priv = !!(entry && entry._isPrivate && window._currentUser);
      var path = (priv ? window._currentUser.id + '/' : '') + safeName + '/' + Date.now() + '_' + Math.random().toString(36).slice(2, 8) + '.' + ext;
      return sb.storage.from(priv ? 'private-images' : BUCKET_NAME).upload(path, compressed, {
        contentType: 'image/jpeg',
        upsert: false
      }).then(function(res) {
        if (res.error) throw res.error;
        var row = {
          cultivar_name: cultivarName,
          storage_path: (priv ? 'pv:' : '') + path
        };
        if (caption) row.caption = caption;
        if (linkUrl && /^https?:\/\/[^\s<>"]+$/i.test(linkUrl) && linkUrl.length <= 500) row.link_url = linkUrl;
        if (userIp) row.created_ip = userIp;
        if (window._currentUser) row.user_id = window._currentUser.id;
        if (typeof displayOrder === 'number') row.display_order = displayOrder;
        // who took it (after the uploader confirmed it is their own photo) and which plant it shows (board 9)
        if (extra && extra.credit) row.credit = String(extra.credit).slice(0, 80);
        if (extra && extra.specimen_kind && extra.specimen_kind !== 'unknown') row.specimen_kind = extra.specimen_kind;
        // 運営として載せる (admins, 12-05): the photographer's Instagram goes with the mark; the table lets only an admin set them
        if (extra && extra.as_official) {
          row.as_official = true;
          if (extra.credit_instagram) row.credit_instagram = extra.credit_instagram;
        }
        return sb.from('cultivar_images').insert(row).select().then(function(dbRes) {
          if (dbRes.error) throw dbRes.error;
          // the permission behind it, kept for the admin (photo_permissions): a failure here leaves the photo up and says so
          if (extra && extra.as_official && extra.permission && dbRes.data && dbRes.data[0]) {
            var pm = extra.permission, im = dbRes.data[0];
            sb.from('photo_permissions').insert({
              image_id: im.id, cultivar_name: im.cultivar_name, storage_path: im.storage_path,
              photographer: row.credit || '', photographer_instagram: row.credit_instagram || null,
              granted_on: pm.granted_on || null, granted_via: pm.granted_via || null, scope: pm.scope || null,
              evidence_path: pm.evidence_path || null
            }).then(function(r) {
              if (r.error) showToast('写真は載りましたが、許可の記録を残せませんでした。管理画面の「掲載許可」から足してください', true, { sticky: true });
            });
          }
          // the photo list is read once a visit: a photo added now joins it, so the list, the new names and the
          // photo counts show it without a reload (11-15: a new entry with a photo read 「No image」)
          // the list shows a plant's first photo, and a new photo goes first (12-02)
          var tm = window._thumbMap;
          if (tm && !priv && (!tm[cultivarName] || toFront)) tm[cultivarName] = row.storage_path;
          if (window._photoTimes) window._photoTimes.push(new Date().toISOString());
          return dbRes.data[0];
        });
      });
    });
  }

  psExport('uploadGalleryImage', uploadToSupabase);

  // ---- Photo sheet (BOARD 10-08 §4-3): preview, 撮影日 from the photo, a note, a link; sent one by one ----
  // The 撮影日 comes from the photo's EXIF only; when the photo has none the field stays empty (no guessed date).
  function exifDate(file) {
    return new Promise(function(resolve) {
      if (!/jpe?g/i.test(file.type || '')) { resolve(''); return; }
      var r = new FileReader();
      r.onload = function() {
        try {
          var v = new DataView(r.result);
          if (v.getUint16(0) !== 0xFFD8) { resolve(''); return; }
          var off = 2;
          while (off + 4 < v.byteLength) {
            var marker = v.getUint16(off), len = v.getUint16(off + 2);
            if (marker === 0xFFE1 && v.getUint32(off + 4) === 0x45786966) {
              var tiff = off + 10, le = v.getUint16(tiff) === 0x4949;
              var g16 = function(o) { return v.getUint16(o, le); }, g32 = function(o) { return v.getUint32(o, le); };
              var orig = '', plain = '';
              var str = function(p) { var s = ''; for (var k = 0; k < 19; k++) s += String.fromCharCode(v.getUint8(p + k)); return s; };
              var scan = function(ifd, depth) {
                if (depth > 2 || ifd + 2 > v.byteLength) return;
                var n = g16(ifd);
                for (var i = 0; i < n; i++) {
                  var e = ifd + 2 + i * 12, tag = g16(e);
                  if (tag === 0x8769) scan(tiff + g32(e + 8), depth + 1);
                  else if (tag === 0x9003) orig = str(tiff + g32(e + 8));
                  else if (tag === 0x0132) plain = str(tiff + g32(e + 8));
                }
              };
              scan(tiff + g32(tiff + 4), 0);
              var m = (orig || plain).match(/^(\d{4}):(\d{2}):(\d{2})/);
              resolve(m && m[1] !== '0000' ? m[1] + '-' + m[2] + '-' + m[3] : '');
              return;
            }
            if ((marker & 0xFF00) !== 0xFF00) break;
            off += 2 + len;
          }
        } catch (e) {}
        resolve('');
      };
      r.onerror = function() { resolve(''); };
      r.readAsArrayBuffer(file.slice(0, 256 * 1024));
    });
  }
  // the sheet as 運営 (admins): the own-photo check and the profile's Instagram question are hidden by the class
  function officialMode(dlg, on) {
    dlg.classList.toggle('photo-sheet--official', !!on);
    var f = document.getElementById('photo-sheet-official-fields'); if (f) f.classList.toggle('d-none', !on);
    var n = document.getElementById('photo-sheet-note');
    if (n) n.textContent = on ? '撮影した人から掲載の許可をもらった写真だけを載せてください。外してほしいと言われたら、管理画面の「掲載許可」から外せます。'
      : '自分で撮った写真だけを載せてください。載せた写真はあとから自分で消せます。';
    if (on) { var g = document.getElementById('photo-sheet-granted-on'); if (g && !g.value) { var d = new Date(Date.now() + 9 * 3600 * 1000); g.value = d.toISOString().slice(0, 10); } }
  }
  var _sheetFiles = [], _sheetName = '';
  window.openPhotoSheet = function(cultivarName, files) {
    if (window.requireLogin && !window.requireLogin({ a: 'photo', k: cultivarName })) return;
    var dlg = document.getElementById('photo-sheet');
    if (!dlg || typeof dlg.showModal !== 'function') return;
    files = (files || []).filter(function(f) { return validateFile(f); });
    if (!files.length) return;
    if (files.length > 3) { showToast('一度に載せられるのは 3 枚までです。最初の 3 枚にしました'); files = files.slice(0, 3); }
    _sheetFiles = files; _sheetName = cultivarName; _sheetDates = files.map(function() { return ''; });
    var shown = cultivarName.replace(/ \[Seedling\]$/, '');
    document.getElementById('photo-sheet-name').innerHTML = typeof italicizeSciNames === 'function' ? italicizeSciNames(escHtml(shown)) : escHtml(shown);
    var plates = document.getElementById('photo-sheet-plates');
    plates.innerHTML = '';
    var single = files.length === 1;
    var dateGroup = document.getElementById('photo-sheet-date').closest('.form-group');
    if (dateGroup) dateGroup.classList.toggle('d-none', !single);
    _sheetFrames = [];
    files.forEach(function(f, i) {
      var fig = document.createElement('figure');
      _sheetFrames[i] = makeFramer(fig, f);
      if (!single) { var cap = document.createElement('figcaption'); cap.className = 'photo-sheet__date'; cap.textContent = '…'; fig.appendChild(cap); }
      plates.appendChild(fig);
    });
    var dateEl = document.getElementById('photo-sheet-date'), hint = document.getElementById('photo-sheet-date-hint');
    dateEl.value = ''; hint.textContent = '';
    document.getElementById('photo-sheet-caption').value = '';
    var linkIn0 = document.getElementById('photo-sheet-link'); if (linkIn0) linkIn0.value = '';
    // Instagram, asked once (owner, 11-28): only when the profile has none and it was not asked before. It goes to
    // the profile and shows beside the name under each of their photos
    var igRow = document.getElementById('photo-sheet-ig-row'), igIn = document.getElementById('photo-sheet-ig');
    if (igRow) {
      igRow.classList.add('d-none'); igIn.value = '';
      var asked = false;
      try { asked = localStorage.getItem('ao-ig-asked') === '1'; } catch (er) {}
      var meIg = window._currentUser;
      if (!asked && meIg && typeof getSupabase === 'function' && getSupabase()) {
        getSupabase().from('profiles').select('sns_instagram').eq('id', meIg.id).maybeSingle().then(function(r) {
          if (r && !r.error && !(r.data && igHandle(r.data.sns_instagram))) igRow.classList.remove('d-none');
        });
      }
    }
    // each photo its own date, from its own EXIF; a photo without one has none (never the date of another)
    files.forEach(function(f, i) {
      exifDate(f).then(function(d) {
        _sheetDates[i] = d;
        if (single) {
          dateEl.value = d;
          hint.textContent = d ? '写真に記録された日付です' : '写真に日付がありません。わかれば入れてください';
        } else {
          var caps = plates.querySelectorAll('.photo-sheet__date');
          if (caps[i]) caps[i].textContent = d ? '撮影 ' + d.replace(/-/g, '.') : '日付なし';
        }
      });
    });
    // which plant a Clone/Hybrid photo shows (default: not known → nothing is written)
    var e = (typeof cultivarData !== 'undefined' && (cultivarData[cultivarName] || cultivarData[shown])) || {};
    var kindBox = document.getElementById('photo-sheet-kind');
    if (kindBox) {
      kindBox.classList.toggle('d-none', !(e._type === 'clone' || e._type === 'hybrid'));
      var def = kindBox.querySelector('input[value="unknown"]'); if (def) def.checked = true;
    }
    notePlaceholder();
    // the first photo from this account: confirm it is their own; their profile name is shown as the photographer
    var ownBox = document.getElementById('photo-sheet-own-row'), own = document.getElementById('photo-sheet-own');
    var confirmed = false;
    try { confirmed = localStorage.getItem('ao-photo-own-ok') === '1'; } catch (er) {}
    var me = window._currentUser || {};
    var myName = (window._profileCache && window._profileCache[me.id]) || '';   // never the Google account name (11-28)
    if (ownBox) {
      ownBox.classList.toggle('d-none', confirmed);
      var nm = document.getElementById('photo-sheet-own-name'); if (nm) nm.textContent = myName || 'プロフィールの名前';
      if (own) own.checked = false;
    }
    // 運営として載せる (Yuta, 12-05): admins only. Off each time the sheet opens; on, it asks who took the photo and how
    // the permission was given, and the own-photo check and the profile's Instagram question step aside
    var offBox = document.getElementById('photo-sheet-official'), offChk = document.getElementById('photo-sheet-as-official');
    if (offBox) {
      offBox.classList.toggle('d-none', !(me.app_metadata && me.app_metadata.role === 'admin'));
      if (offChk) offChk.checked = false;
      ['photo-sheet-credit', 'photo-sheet-credit-ig', 'photo-sheet-scope', 'photo-sheet-evidence'].forEach(function(id) { var el = document.getElementById(id); if (el) el.value = ''; });
      var gOn = document.getElementById('photo-sheet-granted-on'); if (gOn) gOn.value = '';
      officialMode(dlg, false);
    }
    if (!dlg._wired) {
      dlg._wired = true;
      if (kindBox) kindBox.addEventListener('change', notePlaceholder);
      if (offChk) offChk.addEventListener('change', function() { officialMode(dlg, offChk.checked); });
      var credIg = document.getElementById('photo-sheet-credit-ig');
      if (credIg) credIg.addEventListener('input', function() {
        var v = credIg.value, nv = v.replace(/^[\s@＠]+/, '');
        if (/^(?:https?:|\/\/|(?:www\.|m\.)?(?:instagram\.com|instagr\.am)\/)/i.test(nv)) nv = igHandle(nv) || nv;
        if (nv !== v) credIg.value = nv;
      });
      // "@" stands before the box, so one typed or pasted at the start is dropped and never shows twice (12-01)
      var igBox = document.getElementById('photo-sheet-ig');
      if (igBox) igBox.addEventListener('input', function() {
        var v = igBox.value, nv = v.replace(/^[\s@＠]+/, '');
        if (/^(?:https?:|\/\/|(?:www\.|m\.)?(?:instagram\.com|instagr\.am)\/)/i.test(nv)) nv = igHandle(nv) || nv;
        if (nv !== v) igBox.value = nv;
      });
      document.getElementById('photo-sheet-cancel').addEventListener('click', function() { dlg.close(); });
      dlg.addEventListener('click', function(ev) { if (ev.target === dlg) dlg.close(); });
      document.getElementById('photo-sheet-send').addEventListener('click', function() {
        var asOfficial = dlg.classList.contains('photo-sheet--official');
        var official = null;
        if (asOfficial) {
          // who took it, and the permission (12-05): the name is needed, the Instagram must be a real handle
          var credName = document.getElementById('photo-sheet-credit').value.trim().slice(0, 80);
          if (!credName) { showToast('撮影した人の名前を入れてください', true); document.getElementById('photo-sheet-credit').focus(); return; }
          var credIgRaw = document.getElementById('photo-sheet-credit-ig').value.trim();
          var credIgVal = credIgRaw ? igHandle(credIgRaw) : '';
          if (credIgRaw && !credIgVal) { showToast('撮影した人の Instagram のユーザー名を確かめてください（英数字・ . ・ _ ）', true); return; }
          var evIn = document.getElementById('photo-sheet-evidence');
          var evFile = evIn && evIn.files && evIn.files[0] && /^image\//.test(evIn.files[0].type) ? evIn.files[0] : null;
          official = {
            credit: credName, credit_instagram: credIgVal || null,
            granted_on: document.getElementById('photo-sheet-granted-on').value || null,
            granted_via: document.getElementById('photo-sheet-granted-via').value || null,
            scope: document.getElementById('photo-sheet-scope').value.trim().slice(0, 500) || null,
            evidenceFile: evFile
          };
        }
        var ownRow = document.getElementById('photo-sheet-own-row'), ownChk = document.getElementById('photo-sheet-own');
        if (!asOfficial && ownRow && !ownRow.classList.contains('d-none') && ownChk && !ownChk.checked) { showToast('自分で撮った写真かどうか、確かめてください', true); return; }
        if (!asOfficial && ownRow && !ownRow.classList.contains('d-none')) { try { localStorage.setItem('ao-photo-own-ok', '1'); } catch (er) {} }
        var note = document.getElementById('photo-sheet-caption').value.trim();
        // 関連リンク (owner, 12-02): where the same photo is posted elsewhere (Instagram etc.). A web address only;
        // one typed without https:// gets it. The table allows the same shape (cultivar_images_link_url_web)
        var linkEl = document.getElementById('photo-sheet-link');
        var link = linkEl ? photoLink(linkEl.value) : '';
        if (link === null) { showToast('関連リンクは https:// で始まるアドレスを入れてください', true); if (linkEl) linkEl.focus(); return; }
        var igRowS = document.getElementById('photo-sheet-ig-row');
        var igVal = '';
        if (!asOfficial && igRowS && !igRowS.classList.contains('d-none')) {
          var igRaw = document.getElementById('photo-sheet-ig').value.trim();
          igVal = igHandle(igRaw);
          if (igRaw && !igVal) { showToast('Instagram のユーザー名を確かめてください（英数字・ . ・ _ ）', true); return; }
          try { localStorage.setItem('ao-ig-asked', '1'); } catch (er) {}
        }
        if (igVal && typeof getSupabase === 'function' && getSupabase()) {
          // p_username null: the profile's own name is kept as it is
          getSupabase().rpc('upsert_profile', { p_sns_instagram: igVal, p_username: null }).then(function(r) {
            if (r.error || (r.data && r.data.success === false)) showToast('Instagram をプロフィールに保存できませんでした。プロフィールの編集から入れられます', true);
          });
        }
        var dates = _sheetFiles.length === 1 ? [document.getElementById('photo-sheet-date').value] : _sheetDates.slice();
        var captions = dates.map(function(d) { return [d ? '撮影 ' + d.replace(/-/g, '.') : '', note].filter(Boolean).join(' · '); });
        var kindIn = document.querySelector('#photo-sheet-kind:not(.d-none) input:checked');
        var u = window._currentUser || {};
        var extra = {
          credit: (window._profileCache && window._profileCache[u.id]) || '',
          specimen_kind: kindIn ? kindIn.value : 'unknown'
        };
        if (official) {
          extra.credit = official.credit;
          extra.as_official = true;
          extra.credit_instagram = official.credit_instagram;
          extra.permission = { granted_on: official.granted_on, granted_via: official.granted_via, scope: official.scope, evidenceFile: official.evidenceFile };
        }
        dlg.close();
        if (typeof gtag === 'function') gtag('event', 'photo_sheet_send', { count: _sheetFiles.length, framed: _sheetFrames.filter(function(fr) { return fr && fr.touched; }).length });
        // every photo goes up in the frame's shape, as it was placed (a photo that could not be read goes up as it is)
        var name = _sheetName, originals = _sheetFiles.slice();
        Promise.all(originals.map(function(f, i) { return exportFramed(_sheetFrames[i], f); }))
          .then(function(framed) { sendPhotos(name, framed, captions, link, extra); }, function() { sendPhotos(name, originals, captions, link, extra); });
      });
    }
    if (typeof gtag === 'function') gtag('event', 'photo_sheet_open', { count: files.length });
    dlg.showModal();
    // 「続ける」 after Back closed the sheet: the same photos, frames and words, as they were left
    window.aoReopenPhotoSheet = function() { if (!dlg.open && _sheetFiles && _sheetFiles.length) dlg.showModal(); };
  };
  var _sheetDates = [], _sheetFrames = [];
  // '' when empty, the address when it is a web address, null when it is not one
  function photoLink(v) {
    v = String(v || '').trim();
    if (!v) return '';
    if (!/^[a-z][a-z0-9+.-]*:/i.test(v) && /^(?:www\.)?[a-z0-9-]+(?:\.[a-z0-9-]+)+(?:[\/?#]|$)/i.test(v)) v = 'https://' + v.replace(/^\/+/, '');
    return v.length <= 500 && /^https?:\/\/[^\s<>"]+$/i.test(v) ? v : null;
  }
  // the example in the 一言 box follows the kind of plant chosen
  function notePlaceholder() {
    var inp = document.getElementById('photo-sheet-caption'); if (!inp) return;
    var k = document.querySelector('#photo-sheet-kind:not(.d-none) input:checked');
    var v = k ? k.value : '';
    inp.placeholder = v === 'f_seedling' ? '例: F2。親は自家の株。葉の筋が太め'
      : v === 'original' ? '例: 正規タグつきで入手した、茎からの組織培養の株'
      : '例: 温室で 2 年目。新しい葉が開いたところ';
  }
  /* ---- the frame (owner, 11-13): every photo is shown 3 wide to 4 tall. In the sheet the photo sits in that
     frame; a finger moves it, two fingers or the slider change its size. Where the photo does not reach, the
     frame is black, and that is what is uploaded. ---- */
  var FRAME_W = 3, FRAME_H = 4, FRAME_OUT_W = 1500, FRAME_OUT_H = 2000;
  function makeFramer(fig, file) {
    fig.className = 'framer-fig';
    var box = document.createElement('div'); box.className = 'framer';
    var img = document.createElement('img'); img.alt = ''; img.draggable = false;
    box.appendChild(img);
    var tools = document.createElement('div'); tools.className = 'framer__tools';
    tools.innerHTML = '<button type="button" data-fit="cover" aria-pressed="true">枠いっぱい</button><button type="button" data-fit="contain" aria-pressed="false">全体を入れる</button>'
      + '<label class="framer__zoom"><span>大きさ</span><input type="range" min="0" max="100" step="1" value="0"></label>';
    fig.appendChild(box); fig.appendChild(tools);
    var range = tools.querySelector('input'), btns = tools.querySelectorAll('[data-fit]');
    var st = { img: img, s: 1, x: 0, y: 0, W: 0, H: 0, min: 1, cover: 1, max: 1, ready: false, touched: false };
    function nw() { return img.naturalWidth || 1; } function nh() { return img.naturalHeight || 1; }
    function measure() {
      st.W = box.clientWidth; st.H = box.clientHeight;
      if (!st.W || !st.H) return false;
      st.min = Math.min(st.W / nw(), st.H / nh()); st.cover = Math.max(st.W / nw(), st.H / nh()); st.max = st.cover * 4;
      return true;
    }
    function clamp() {
      var w = nw() * st.s, h = nh() * st.s;
      st.x = w <= st.W + 0.5 ? (st.W - w) / 2 : Math.min(0, Math.max(st.W - w, st.x));
      st.y = h <= st.H + 0.5 ? (st.H - h) / 2 : Math.min(0, Math.max(st.H - h, st.y));
    }
    function draw() {
      clamp();
      img.style.width = nw() + 'px'; img.style.height = nh() + 'px';
      img.style.transform = 'translate(' + st.x + 'px,' + st.y + 'px) scale(' + st.s + ')';
      range.value = String(Math.round(100 * Math.log(st.s / st.min) / Math.log(st.max / st.min)));
      btns[0].setAttribute('aria-pressed', Math.abs(st.s - st.cover) < 1e-4 ? 'true' : 'false');
      btns[1].setAttribute('aria-pressed', Math.abs(st.s - st.min) < 1e-4 ? 'true' : 'false');
    }
    function zoomTo(s, cx, cy) {   // the point (cx, cy) of the frame stays where it is
      s = Math.min(st.max, Math.max(st.min, s));
      var k = s / st.s;
      st.x = cx - (cx - st.x) * k; st.y = cy - (cy - st.y) * k; st.s = s;
      draw();
    }
    function fit(mode) { st.s = mode === 'contain' ? st.min : st.cover; st.x = (st.W - nw() * st.s) / 2; st.y = (st.H - nh() * st.s) / 2; draw(); }
    function start() { if (st.ready || !img.naturalWidth || !measure()) return; st.ready = true; fit('cover'); }
    img.onload = function() { URL.revokeObjectURL(img.src); start(); if (!st.ready) setTimeout(start, 120); };
    img.src = URL.createObjectURL(file);
    st.start = start;
    btns.forEach(function(b) { b.addEventListener('click', function() { if (!st.ready) return; st.touched = true; fit(b.getAttribute('data-fit')); }); });
    range.addEventListener('input', function() {
      if (!st.ready) return;
      st.touched = true;
      zoomTo(st.min * Math.pow(st.max / st.min, range.value / 100), st.W / 2, st.H / 2);
    });
    // one finger moves, two fingers change the size
    var pts = {}, lastDist = 0;
    function ids() { return Object.keys(pts); }
    box.addEventListener('pointerdown', function(e) {
      if (!st.ready) return;
      pts[e.pointerId] = { x: e.clientX, y: e.clientY };
      try { box.setPointerCapture(e.pointerId); } catch (er) {}
      if (ids().length === 2) { var a = pts[ids()[0]], b = pts[ids()[1]]; lastDist = Math.hypot(a.x - b.x, a.y - b.y); }
      e.preventDefault();
    });
    box.addEventListener('pointermove', function(e) {
      var p = pts[e.pointerId];
      if (!p || !st.ready) return;
      var n = ids().length;
      if (n === 1) { st.x += e.clientX - p.x; st.y += e.clientY - p.y; st.touched = true; draw(); }
      pts[e.pointerId] = { x: e.clientX, y: e.clientY };
      if (n === 2) {
        var a = pts[ids()[0]], b = pts[ids()[1]], d = Math.hypot(a.x - b.x, a.y - b.y), r = box.getBoundingClientRect();
        if (lastDist > 0 && d > 0) { st.touched = true; zoomTo(st.s * d / lastDist, (a.x + b.x) / 2 - r.left, (a.y + b.y) / 2 - r.top); }
        lastDist = d;
      }
    });
    ['pointerup', 'pointercancel'].forEach(function(ev) { box.addEventListener(ev, function(e) { delete pts[e.pointerId]; lastDist = 0; }); });
    return st;
  }
  // the photo as it sits in its frame → a 3:4 JPEG, black where the photo does not reach
  function exportFramed(st, file) {
    return new Promise(function(resolve) {
      try {
        if (st && !st.ready && st.start) st.start();
        if (!st || !st.ready || !st.W) { resolve(file); return; }
        var c = document.createElement('canvas');
        c.width = FRAME_OUT_W; c.height = FRAME_OUT_H;
        var ctx = c.getContext('2d'), k = FRAME_OUT_W / st.W;
        ctx.fillStyle = '#000'; ctx.fillRect(0, 0, c.width, c.height);
        ctx.imageSmoothingQuality = 'high';
        ctx.drawImage(st.img, st.x * k, st.y * k, st.img.naturalWidth * st.s * k, st.img.naturalHeight * st.s * k);
        c.toBlob(function(b) {
          if (!b) { resolve(file); return; }
          resolve(new File([b], String(file.name || 'photo').replace(/\.\w+$/, '') + '.jpg', { type: 'image/jpeg' }));
        }, 'image/jpeg', 0.92);
      } catch (e) { resolve(file); }
    });
  }
  window._aoFrame = { make: makeFramer, out: exportFramed, ratio: [FRAME_W, FRAME_H] };   // for the checks
  function sendPhotos(cultivarName, files, captions, link, extra) {
    // a picture of the permission (運営として載せる): it goes first, to the admin's own private folder, once for every photo
    var pm = extra && extra.permission;
    if (pm && pm.evidenceFile && !pm.evidence_path && window._currentUser && getSupabase()) {
      var evFile = pm.evidenceFile; pm.evidenceFile = null;
      var evPath = window._currentUser.id + '/permissions/' + Date.now() + '_' + Math.random().toString(36).slice(2, 8) + '.jpg';
      compressImage(evFile).then(function(c) {
        return getSupabase().storage.from('private-images').upload(evPath, c, { contentType: 'image/jpeg', upsert: false });
      }).then(function(r) {
        if (r && !r.error) pm.evidence_path = 'pv:' + evPath;
        else showToast('やり取りの画像を保存できませんでした。写真は続けて送ります', true);
      }, function() { showToast('やり取りの画像を保存できませんでした。写真は続けて送ります', true); })
        .then(function() { sendPhotos(cultivarName, files, captions, link, extra); });
      return;
    }
    var total = files.length, done = 0, base = null;
    captions = captions.slice();
    // the photos being sent show at once in the gallery, marked 送信中 (T128); the redraw after sending replaces them
    var gal = document.getElementById('gallery-upload'), pending = [];
    var onPage = (function() { var h = document.querySelector('#page-cultivar h1'); return h && h1Key(h).replace(' [Seedling]', '') === String(cultivarName).replace(' [Seedling]', ''); })();
    // shown in front, where they will be once sent (12-02)
    var firstShown = gal && gal.parentNode.querySelector('.gallery__item');
    if (gal && onPage) files.forEach(function(f) {
      var it = createGalleryItem(URL.createObjectURL(f), { caption: '送信中…', status: true });
      it.classList.add('gallery__item--sending'); it.removeAttribute('data-user-upload');
      gal.parentNode.insertBefore(it, firstShown || gal); pending.push(it);
    });
    var clearPending = function() { pending.forEach(function(it) { it.remove(); }); pending = []; };
    var sending = showToast('写真を送っています… 0 / ' + total, false, { sticky: true });
    var msg = sending && sending.querySelector('.toast__msg');
    (function next() {
      if (!files.length) {
        if (sending) sending.remove();
        clearPending();
        if (typeof renderGalleryForCultivar === 'function') renderGalleryForCultivar(cultivarName);
        if (typeof loadCultivarThumbnails === 'function') loadCultivarThumbnails();
        showToast(total > 1 ? '写真を ' + total + ' 枚載せました' : '写真を載せました');
        try { localStorage.setItem('ao-posted', '1'); } catch (e) {}
        if (typeof window.offerInstall === 'function') setTimeout(window.offerInstall, 4000);
        document.dispatchEvent(new CustomEvent('ao:photo-sent', { detail: cultivarName }));
        return;
      }
      if (msg) msg.textContent = '写真を送っています… ' + (done + 1) + ' / ' + total;
      // the photos go in front of the plant's photos, in the order they were picked (12-02)
      (base === null ? frontOrder(cultivarName).then(function(o) { base = o - (total - 1); return base; }) : Promise.resolve(base))
      .then(function(b) { return uploadToSupabase(files[0], cultivarName, captions[0] || '', link, b + done, extra); }).then(function(row) {
        // the first of them is now the plant's first photo, so the lists show it (12-02)
        var tm = window._thumbMap;
        if (done === 0 && tm && row && row.storage_path && !/^pv:/.test(row.storage_path)) tm[String(cultivarName).replace(' [Seedling]', '')] = row.storage_path;
        files.shift(); captions.shift(); done++;
        trackEvent('gallery_upload', { cultivar_name: cultivarName, via: 'sheet' });
        next();
      }).catch(function(err) {
        if (sending) sending.remove();
        clearPending();
        console.warn('Photo upload failed:', err);
        if (done && typeof renderGalleryForCultivar === 'function') renderGalleryForCultivar(cultivarName);
        showToast((done ? done + ' 枚は載りました。残りの ' + files.length + ' 枚を' : '写真を') + '送れませんでした', true, { sticky: true, action: { label: 'もう一度', fn: function() { sendPhotos(cultivarName, files, captions, link, extra); } } });
      });
    })();
  }

  function fetchImagesFromSupabase(cultivarName) {
    var sb = getSupabase();
    if (!sb) return Promise.reject('No Supabase');
    return sb.from('cultivar_images')
      .select('*')
      .eq('cultivar_name', cultivarName)
      // a photo added later goes first (12-02): it gets a smaller display_order when it is sent, and among
      // photos with the same number the newer one comes first
      .order('display_order', { ascending: true })
      .order('created_at', { ascending: false })
      .then(function(res) {
        if (res.error) throw res.error;
        return res.data || [];
      });
  }

  function deleteImageFromSupabase(imageId, storagePath) {
    var sb = getSupabase();
    if (!sb) return Promise.reject('No Supabase');
    var pv = /^pv:/.test(storagePath || '');
    return sb.storage.from(pv ? 'private-images' : BUCKET_NAME).remove([pv ? storagePath.slice(3) : storagePath]).then(function() {
      return sb.from('cultivar_images').delete().eq('id', imageId);
    });
  }

  function voteImage(imageId, voteType) {
    var sb = getSupabase();
    if (!sb) return Promise.reject('No Supabase');
    // Server handles toggle (same vote = remove), auth check, and rate limit
    return sb.rpc('vote_on_image', {
      p_image_id: imageId,
      p_vote_type: voteType,
      p_prev_vote: getVote(imageId) || null
    }).then(function(res) {
      if (res.error) throw res.error;
      if (res.data && !res.data.ok) throw new Error(res.data.error);
      // user_vote is null if toggled off, otherwise the vote type
      if (res.data.user_vote) {
        markVoted(imageId, res.data.user_vote);
      } else {
        // Vote was toggled off — remove from local tracking
        var voted = getVotedImages();
        delete voted[imageId];
        localStorage.setItem(VOTE_STORAGE_KEY, JSON.stringify(voted));
      }
    });
  }

  // --- Create gallery item DOM ---
  function createGalleryItem(src, opts) {
    // opts: { imageId, storagePath, realVotes, fakeVotes, isLocal, localIdx, caption, linkUrl }
    var item = document.createElement('div');
    item.className = 'gallery__item';
    item.setAttribute('data-user-upload', 'true');
    if (opts.imageId) item.setAttribute('data-image-id', opts.imageId);
    if (opts.storagePath) item.setAttribute('data-storage-path', opts.storagePath);
    if (opts.day) item.setAttribute('data-day', opts.day);
    if (opts.isLocal) item.setAttribute('data-gallery-idx', opts.localIdx);
    var realVotes = opts.realVotes || 0;
    var fakeVotes = opts.fakeVotes || 0;
    var votedAs = opts.imageId ? getVote(opts.imageId) : null;
    var caption = opts.caption || '';
    // only a web address is shown as a link (an old row may hold anything)
    var linkUrl = /^https?:\/\//i.test(opts.linkUrl || '') ? opts.linkUrl : '';
    var hasOverlay = caption || linkUrl;
    var overlayHtml = '';
    if (hasOverlay && opts.status) {
      // a state, not a note (送信中…): always shown, nothing to put away
      overlayHtml = '<div class="gallery__overlay gallery__overlay--visible"><div class="gallery__overlay-caption">' + escHtml(caption) + '</div></div>';
    } else if (hasOverlay) {
      // the poster's word on this photo (owner, 11-28): shown over the photo's foot from the start; × puts every
      // photo's word away at once (and the browser remembers), 「メモ」 brings them back
      overlayHtml = '<div class="gallery__overlay photo-note">';
      if (caption) overlayHtml += '<div class="gallery__overlay-caption" data-ui-keep>' + escHtml(caption) + '</div>';
      if (linkUrl && /^https?:\/\//i.test(linkUrl)) {
        // 関連リンク and the site's name (owner, 12-02), not the whole address
        var linkHost = (linkUrl.replace(/^https?:\/\//i, '').split(/[\/?#]/)[0] || '').replace(/^www\./i, '').replace(/:\d+$/, '').substring(0, 40);
        overlayHtml += '<div class="gallery__overlay-link"><a href="' + escHtml(linkUrl) + '" target="_blank" rel="noopener nofollow ugc">関連リンク' + (linkHost ? '（' + escHtml(linkHost) + '）' : '') + '</a></div>';
      }
      overlayHtml += '<button type="button" class="photo-note__close" aria-label="メモを隠す">×</button></div>'
        + '<button type="button" class="photo-note__open">メモ</button>';
    }
    // which plant the photo shows, when the poster said (board 9): a small mark on the photo, always in sight
    var kindLabel = opts.specimenKind === 'original' ? 'オリジナル由来' : opts.specimenKind === 'f_seedling' ? '実生' : '';
    var badgeHtml = kindLabel ? '<span class="photo-badge">' + kindLabel + '</span>' : '';
    // who put the photo here and when (board 16 G2): a photo without a name gets no line. The name opens their
    // page; their Instagram (from their profile) follows it, filled in below
    var creditHtml = '';
    if (opts.asOfficial && opts.creditName) {
      // 運営が載せた写真 (12-05): the photographer and their Instagram, then 「許可を得て掲載」 and the team's mark.
      // No data-uid, so the uploader's own name and Instagram never fill this line
      creditHtml = '<p class="gallery__credit gallery__credit--official" data-ym="' + escHtml(opts.creditYm || '') + '">'
        + officialCreditLine(opts.creditName, opts.creditIg, opts.creditYm) + '</p>';
    } else if (opts.creditName || opts.ownerId) {
      creditHtml = '<p class="gallery__credit" data-uid="' + escHtml(opts.ownerId || '') + '" data-ym="' + escHtml(opts.creditYm || '') + '"' + (opts.creditName ? '' : ' hidden') + '>'
        + (opts.creditName ? creditLine(opts.creditName, opts.ownerId, opts.creditYm) : '') + '</p>';
    }
    // the plant's name as the alt text, and the first photo loads at once: it is the page's largest picture
    // (site check 2026-11-25: no alt, and loading=lazy on the LCP image)
    var _gu = document.getElementById('gallery-upload');
    var altText = opts.alt || (_gu && _gu.parentNode && _gu.parentNode.getAttribute('data-for')) || '';
    item.innerHTML =
      '<div class="gallery__img"><img' + (opts.reuseImg ? ' data-reuse-slot' : ' src="' + src + '"') + ' class="gallery__img-full" alt="' + escHtml(altText) + '"' + (opts.eager ? ' loading="eager" fetchpriority="high"' : ' loading="lazy"') + ' decoding="async" sizes="(max-width: 768px) 100vw, 600px">' + badgeHtml + overlayHtml + '</div>' + creditHtml +
      '<div class="gallery__actions">' +
        imageReportLink(opts) +
      '</div>';
    // the same photo already on the page (the stand-in, or this plant's earlier list): that very <img> moves in,
    // so the photo is not asked for again (PSI 11-26: the 1200 photo was downloaded twice)
    if (opts.reuseImg) {
      var slot = item.querySelector('img[data-reuse-slot]'), r = opts.reuseImg;
      ['class', 'alt', 'loading', 'fetchpriority', 'decoding', 'sizes'].forEach(function(n) {
        var v = slot.getAttribute(n);
        if (v == null) r.removeAttribute(n); else r.setAttribute(n, v);
      });
      slot.parentNode.replaceChild(r, slot);
    }
    // × and 「メモ」: one switch for every photo on the page; a tap on the words opens a long one in full
    var note = item.querySelector('.photo-note');
    if (note) {
      note.querySelector('.photo-note__close').addEventListener('click', function(e) { e.stopPropagation(); setPhotoNotes(false); });
      item.querySelector('.photo-note__open').addEventListener('click', function(e) { e.stopPropagation(); setPhotoNotes(true); });
      note.addEventListener('click', function(e) {
        if (e.target.closest('a')) { e.stopPropagation(); return; }   // the link opens; the photo does not
        if (e.target.closest('button')) return;
        e.stopPropagation();
        note.classList.toggle('is-open');
      });
    }
    return item;
  }
  function setPhotoNotes(show) {
    document.documentElement.classList.toggle('photo-notes-off', !show);
    try { if (show) localStorage.removeItem('ao-photo-notes-off'); else localStorage.setItem('ao-photo-notes-off', '1'); } catch (er) {}
    if (typeof gtag === 'function') gtag('event', show ? 'photo_note_show' : 'photo_note_hide', {});
  }
  try { if (localStorage.getItem('ao-photo-notes-off') === '1') document.documentElement.classList.add('photo-notes-off'); } catch (er) {}
  // an Instagram name as written in a profile (name, @name or an instagram.com address) → the bare name, or ''
  function igHandle(v) { return snsHandle(v, 'ig'); }   // ＠, spaces and pasted URLs too (12-01)
  window.igHandle = igHandle;
  function creditLine(name, uid, ym, ig) {
    var base = (typeof _basePath !== 'undefined' ? _basePath : '/');
    var who = uid
      ? '<a href="' + escHtml(base + 'profile/' + uid) + '" class="gallery__credit-name" data-nav="profile" data-userid="' + escHtml(uid) + '" data-ui-keep>' + escHtml(name) + '</a>'
      : '<span data-ui-keep>' + escHtml(name) + '</span>';
    var h = igHandle(ig);
    return '<span>写真:</span> ' + who + (ym ? '<span data-ui-keep>、' + escHtml(ym) + '</span>' : '')
      + (h ? ' <a class="gallery__ig" href="https://www.instagram.com/' + escHtml(h) + '/" target="_blank" rel="noopener noreferrer nofollow" data-ui-keep>'
        + '<svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><rect x="2.5" y="2.5" width="19" height="19" rx="5"/><circle cx="12" cy="12" r="4.5"/><circle cx="17.5" cy="6.5" r="1" fill="currentColor" stroke="none"/></svg>@' + escHtml(h) + '</a>' : '');
  }

  // 「写真: 撮影者 @instagram、2026.11 · 許可を得て掲載 運営」: the photographer's name is theirs (kept as written);
  // 運営 opens the contact page, where the site and its Instagram are
  function officialCreditLine(name, ig, ym) {
    var base = (typeof _basePath !== 'undefined' ? _basePath : '/');
    var h = igHandle(ig);
    return '<span>写真:</span> <span data-ui-keep>' + escHtml(name) + '</span>'
      + (h ? ' <a class="gallery__ig" href="https://www.instagram.com/' + escHtml(h) + '/" target="_blank" rel="noopener noreferrer nofollow" data-ui-keep>'
        + '<svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><rect x="2.5" y="2.5" width="19" height="19" rx="5"/><circle cx="12" cy="12" r="4.5"/><circle cx="17.5" cy="6.5" r="1" fill="currentColor" stroke="none"/></svg>@' + escHtml(h) + '</a>' : '')
      + (ym ? '<span data-ui-keep>、' + escHtml(ym) + '</span>' : '')
      + ' <span class="gallery__official"><span>許可を得て掲載</span> <a href="' + escHtml(base + 'contact/') + '" class="gallery__official-mark" data-nav="contact">運営</a></span>';
  }
  window.officialCreditLine = officialCreditLine;

  // --- Render gallery for a specific cultivar ---
  window.renderGalleryForCultivar = function(cultivarName) {
    cultivarName = cultivarName.replace(' [Seedling]', '');
    var galleryUpload = document.getElementById('gallery-upload');
    if (!galleryUpload) return;
    var gallery = galleryUpload.parentNode;
    // the same plant drawn again keeps its photos until the new list is in (T164); another plant starts empty
    var samePlant = gallery.getAttribute('data-for') === cultivarName && !!gallery.querySelector('.gallery__item[data-user-upload]');
    gallery.setAttribute('data-for', cultivarName);
    var clearOld = function() {
      gallery.querySelectorAll('.gallery__item[data-user-upload]').forEach(function(el) { el.remove(); });
    };
    if (!samePlant) clearOld();

    var sb = getSupabase();
    if (sb) {
      // the list's thumbnail stands in until the photos arrive (T128): no empty frame while they load
      var standIn = null, tp = !samePlant && window._thumbMap && window._thumbMap[cultivarName];
      // on a page opened from a shared link the list's thumbnails are not in yet: the stub's own photo stands in (T164b)
      var stubImg = !samePlant && document.querySelector('#static-entry .static-entry__plate img');
      var standSrc = tp && window.galleryImg ? window.galleryImg(tp, 1200)
        : (stubImg && stubImg.getAttribute('alt') === cultivarName ? (stubImg.currentSrc || stubImg.src) : '');
      var settled = false;
      var addStandIn = function(src) {
        if (settled || standIn || !src) return;
        standIn = createGalleryItem(src, { alt: cultivarName, eager: true });
        standIn.classList.add('gallery__item--standin');
        gallery.insertBefore(standIn, galleryUpload);
        galleryCarouselIdx = 0;
        updateGalleryCarousel();
      };
      // the stub's photo still on its way: the stand-in waits for that same download, so the photo is not
      // asked for a second time while the first is still coming (PSI 11-26: the stub photo was fetched twice)
      if (standSrc && !tp && stubImg && !(stubImg.complete && stubImg.naturalWidth)) {
        stubImg.addEventListener('load', function() { addStandIn(stubImg.currentSrc || stubImg.src); }, { once: true });
      } else addStandIn(standSrc);
      // Fetch from Supabase
      fetchImagesFromSupabase(cultivarName).then(function(images) {
        settled = true;
        // Check cultivar hasn't changed while loading
        var detailPage = document.getElementById('page-cultivar');
        var h1 = detailPage ? detailPage.querySelector('h1') : null;
        if (!h1 || h1Key(h1) !== cultivarName) { if (standIn) standIn.remove(); return; }
        // photos already drawn here, by their address: a new item takes the drawn <img> instead of a new one
        var reuse = {};
        var keep = function(el) { var u = el && el.getAttribute('src'); if (u && !reuse[u]) reuse[u] = el; };
        if (samePlant) {
          gallery.querySelectorAll('.gallery__item[data-user-upload] img.gallery__img-full').forEach(keep);
          clearOld();
        }
        // the stand-in shows the first photo already: it hands its <img> over and leaves at once
        var standImg = standIn && standIn.querySelector('img.gallery__img-full');
        if (standImg && images[0] && getPublicUrl(images[0].storage_path) === standImg.getAttribute('src')) {
          keep(standImg);
          standIn.remove();
          standIn = null;
        }
        var fresh = [];

        images.forEach(function(img, imgIdx) {
          var url = getPublicUrl(img.storage_path);
          var again = url && reuse[url];
          if (again) delete reuse[url];
          var item = createGalleryItem(url, {
            reuseImg: again || null,
            alt: cultivarName,
            eager: imgIdx === 0,
            imageId: img.id,
            storagePath: img.storage_path,
            realVotes: img.real_votes,
            fakeVotes: img.fake_votes,
            // who took it and which plant it shows (board 9): only what the uploader confirmed is shown. The date
            // is in the line under the photo, so the band carries the poster's own words only
            caption: String(img.caption || '').replace(/^撮影 \d{4}\.\d{2}\.\d{2}(\s*·\s*)?/, '').trim(),
            specimenKind: img.specimen_kind,
            linkUrl: img.link_url,
            ownerId: img.user_id,
            // the photographer the uploader named, else the uploader's display name (filled in below)
            creditName: img.credit || '',
            // put up by the team with the photographer's permission (12-05): their Instagram, not the uploader's page
            asOfficial: img.as_official === true,
            creditIg: img.credit_instagram || '',
            creditYm: String(img.taken_on || img.created_at || '').slice(0, 7).replace('-', '.'),
            day: String(img.taken_on || img.created_at || '').slice(0, 10)
          });
          if (standIn) item.style.display = 'none';
          fresh.push(url);
          gallery.insertBefore(item, galleryUpload);
          // a private photo: a signed URL for an hour, only its owner can get one (T125)
          if (/^pv:/.test(img.storage_path || '')) {
            getSupabase().storage.from('private-images').createSignedUrl(img.storage_path.slice(3), 3600).then(function(r) {
              var el = item.querySelector('img');
              if (el && r && r.data && r.data.signedUrl) { el.src = r.data.signedUrl; el.removeAttribute('data-src'); }
            });
          }
        });
        // the uploaders' display names (for the photos whose line has no name yet) and their Instagram
        var uids = images.filter(function(i) { return i.user_id; }).map(function(i) { return i.user_id; })
          .filter(function(u, k, a) { return a.indexOf(u) === k; });
        if (uids.length) {
          getSupabase().from('profiles').select('id, display_name, sns_instagram').in('id', uids).then(function(pr) {
            ((pr && pr.data) || []).forEach(function(p) {
              gallery.querySelectorAll('.gallery__credit[data-uid="' + p.id + '"]').forEach(function(el) {
                var ym = el.getAttribute('data-ym');
                var nameEl = el.querySelector('.gallery__credit-name');
                var name = el.hidden ? p.display_name : (nameEl ? nameEl.textContent : '');
                if (!name) return;
                if (el.hidden || igHandle(p.sns_instagram)) el.innerHTML = creditLine(name, p.id, ym, p.sns_instagram);
                el.hidden = false;
              });
            });
          });
        }
        // the stand-in leaves only once the first new photo can be shown (4 s at most): no empty plate between them
        var swapped = false;
        var swap = function() {
          if (swapped) return; swapped = true;
          if (standIn) standIn.remove();
          galleryCarouselIdx = 0;
          updateGalleryCarousel();
        };
        if (standIn && fresh[0] && !/^pv:/.test(fresh[0])) {
          var pre = new Image();
          pre.src = fresh[0];
          (pre.decode ? pre.decode() : Promise.reject()).then(swap, swap);
          setTimeout(swap, 4000);
        } else swap();
      }).catch(function(err) {
        settled = true;
        if (standIn) standIn.remove();
        console.warn('Failed to load gallery from Supabase, falling back to localStorage:', err);
        renderLocalGallery(cultivarName, gallery, galleryUpload);
      });
    } else {
      renderLocalGallery(cultivarName, gallery, galleryUpload);
    }
  };

  function renderLocalGallery(cultivarName, gallery, galleryUpload) {
    var images = getGalleryImagesLocal(cultivarName);
    images.forEach(function(src, i) {
      var item = createGalleryItem(src, { isLocal: true, localIdx: i });
      gallery.insertBefore(item, galleryUpload);
    });
    galleryCarouselIdx = 0;
    updateGalleryCarousel();
  }

  // --- Gallery Carousel ---
  var galleryCarouselIdx = 0;
  function updateGalleryCarousel() {
    var gallery = document.querySelector('#gallery-carousel .gallery');
    if (!gallery) return;
    var items = gallery.querySelectorAll('.gallery__item[data-user-upload]');
    var prevBtn = document.getElementById('gallery-prev');
    var nextBtn = document.getElementById('gallery-next');
    var counter = document.getElementById('gallery-counter');
    var total = items.length;

    if (total <= 1) {
      // Hide arrows and counter for 0-1 images
      if (prevBtn) prevBtn.classList.add('d-none');
      if (nextBtn) nextBtn.classList.add('d-none');
      if (counter) counter.classList.add('d-none');
      // Show the single image or placeholder
      items.forEach(function(item) { item.style.display = ''; });
      gallery.querySelectorAll('.gallery__empty').forEach(function(el) {
        el.style.display = total === 0 ? '' : 'none';
      });
      return;
    }

    // Clamp index
    if (galleryCarouselIdx >= total) galleryCarouselIdx = 0;
    if (galleryCarouselIdx < 0) galleryCarouselIdx = total - 1;

    // Hide all, show current
    items.forEach(function(item, i) {
      item.style.display = i === galleryCarouselIdx ? '' : 'none';
    });
    // Hide empty state
    gallery.querySelectorAll('.gallery__empty').forEach(function(el) {
      el.style.display = 'none';
    });

    // Show arrows and counter
    if (prevBtn) prevBtn.classList.remove('d-none');
    if (nextBtn) nextBtn.classList.remove('d-none');
    if (counter) { counter.classList.remove('d-none'); counter.textContent = (currentLang === 'en' ? 'Plate ' : '図 ') + (galleryCarouselIdx + 1) + ' / ' + total; }
  }

  document.getElementById('gallery-prev').addEventListener('click', function() {
    galleryCarouselIdx--;
    updateGalleryCarousel();
  });
  document.getElementById('gallery-next').addEventListener('click', function() {
    galleryCarouselIdx++;
    updateGalleryCarousel();
  });

  // Touch swipe support for gallery carousel
  (function() {
    var viewport = document.querySelector('#gallery-carousel .gallery-carousel__viewport');
    if (!viewport) return;
    var startX = 0, startY = 0, tracking = false;
    viewport.addEventListener('touchstart', function(e) {
      if (e.touches.length === 1) {
        startX = e.touches[0].clientX;
        startY = e.touches[0].clientY;
        tracking = true;
      }
    }, { passive: true });
    viewport.addEventListener('touchend', function(e) {
      if (!tracking) return;
      tracking = false;
      var endX = e.changedTouches[0].clientX;
      var endY = e.changedTouches[0].clientY;
      var dx = endX - startX;
      var dy = endY - startY;
      // Only trigger if horizontal swipe > 50px and more horizontal than vertical
      if (Math.abs(dx) > 50 && Math.abs(dx) > Math.abs(dy)) {
        if (dx < 0) { galleryCarouselIdx++; } // swipe left = next
        else { galleryCarouselIdx--; } // swipe right = prev
        updateGalleryCarousel();
      }
    }, { passive: true });
  })();

  // Keyboard navigation for gallery carousel
  document.getElementById('gallery-carousel').addEventListener('keydown', function(e) {
    if (e.key === 'ArrowLeft') { galleryCarouselIdx--; updateGalleryCarousel(); e.preventDefault(); }
    if (e.key === 'ArrowRight') { galleryCarouselIdx++; updateGalleryCarousel(); e.preventDefault(); }
  });

  // --- Gallery Upload (cultivar detail page) ---
  var galleryUpload = document.getElementById('gallery-upload');
  var galleryInput = document.getElementById('gallery-file-input');

  // Hide the in-carousel upload area (replaced by external button)
  if (galleryUpload) galleryUpload.style.display = 'none';

  // External "画像追加" button triggers the same file input
  var detailAddPhotoBtn = document.getElementById('detail-add-photo-btn');
  function currentEntryName() { var h = document.querySelector('#page-cultivar h1'); return h ? h1Key(h) : ''; }
  function openPhotoPicker() {
    if (window.requireLogin && !window.requireLogin({ a: 'photo', k: currentEntryName() })) return;
    galleryInput.click();
  }
  if (detailAddPhotoBtn && galleryInput) {
    detailAddPhotoBtn.addEventListener('click', openPhotoPicker);
  }

  // Empty state glass card click → trigger file upload (non-seedling only)
  var emptyGlass = document.querySelector('.gallery__empty-glass');
  if (emptyGlass && galleryInput) {
    emptyGlass.addEventListener('click', openPhotoPicker);
  }

  if (galleryUpload && galleryInput) {
    galleryUpload.addEventListener('click', function(e) {
      if (e.target === galleryInput) return;
      galleryInput.click();
    });

    galleryInput.addEventListener('change', function() {
      // preview (html.app-ui): the photo sheet instead of two prompt() questions
      if (document.documentElement.classList.contains('app-ui') && window.openPhotoSheet) {
        var _h = document.querySelector('#page-cultivar h1');
        var _files = Array.prototype.slice.call(this.files || []);
        this.value = '';
        if (_h && _files.length) window.openPhotoSheet(h1Key(_h), _files);
        return;
      }
      var file = this.files[0];
      if (!file || !validateFile(file)) { this.value = ''; return; }

      var detailPage = document.getElementById('page-cultivar');
      var h1 = detailPage ? detailPage.querySelector('h1') : null;
      var cultivarName = h1 ? h1Key(h1) : '';
      if (!cultivarName) return;

      // Prompt for caption and link
      var caption = prompt('画像の補足（日付等）を入力してください（任意）：') || '';
      var linkUrl = prompt('リンクURL（Instagram等）を入力してください（任意）：') || '';

      // Sent to the server or reported as not sent — never kept only on this phone (2026-10-08 app-ux)
      function send() {
        if (!getSupabase() || !window._currentUser) { showToast('写真を送るにはログインが必要です', true); return; }
        var sending = showToast('写真を送っています…', false, { sticky: true });
        uploadToSupabase(file, cultivarName, caption.trim(), linkUrl.trim()).then(function() {
          if (sending) sending.remove();
          renderGalleryForCultivar(cultivarName);
          trackEvent('gallery_upload', { cultivar_name: cultivarName });
          if (typeof loadCultivarThumbnails === 'function') loadCultivarThumbnails();
          showToast('写真を載せました');
          try { localStorage.setItem('ao-posted', '1'); } catch (e) {}
          if (typeof window.offerInstall === 'function') setTimeout(window.offerInstall, 4000);
        }).catch(function(err) {
          if (sending) sending.remove();
          console.warn('Photo upload failed:', err);
          showToast('写真を送れませんでした', true, { sticky: true, action: { label: 'もう一度', fn: send } });
        });
      }
      send();
      this.value = '';
    });

    // Handle vote and delete clicks
    galleryUpload.parentNode.addEventListener('click', function(e) {
      // --- Vote handling ---
      var voteBtn = e.target.closest('.vote-btn[data-vote]');
      if (voteBtn) {
        if (!rateLimit('image_vote', 3000)) { showToast(t('rate_limit_wait'), true); return; }
        var item = voteBtn.closest('.gallery__item[data-user-upload]');
        if (!item) return;
        var imageId = item.getAttribute('data-image-id');
        if (!imageId) return; // local images can't be voted on
        var voteType = voteBtn.getAttribute('data-vote');
        voteImage(imageId, voteType).then(function() {
          var detailPage = document.getElementById('page-cultivar');
          var h1 = detailPage ? detailPage.querySelector('h1') : null;
          if (h1) renderGalleryForCultivar(h1Key(h1));
        }).catch(function(err) {
          console.warn('Vote failed:', err);
          showToast(t('toast_vote_failed'), true);
        });
        return;
      }

      // Delete handling is now in the Deletion Request System IIFE
    });
  }

  // --- Contribute Form Upload ---
  var contributeArea = document.getElementById('contribute-upload-area');
  var contributeInput = document.getElementById('contribute-file-input');
  var contributePreview = document.getElementById('contribute-preview');
  var contributeImages = [];
  var contributeFiles = []; // Store original File objects for upload
  var contributeCaptions = []; // Caption text per image
  var contributeLinkUrls = []; // Link URL per image
  var contributeReplaceIdx = null; // Track which image is being replaced

  if (contributeArea && contributeInput && contributePreview) {
    // Click to upload
    contributeArea.addEventListener('click', function(e) {
      if (e.target === contributeInput) return;
      contributeReplaceIdx = null;
      contributeInput.click();
    });

    // Drag and drop
    contributeArea.addEventListener('dragover', function(e) {
      e.preventDefault();
      this.classList.add('upload-area--dragover');
    });
    contributeArea.addEventListener('dragleave', function() {
      this.classList.remove('upload-area--dragover');
    });
    contributeArea.addEventListener('drop', function(e) {
      e.preventDefault();
      this.classList.remove('upload-area--dragover');
      var files = e.dataTransfer.files;
      for (var i = 0; i < files.length; i++) {
        addContributeImage(files[i]);
      }
    });

    // File input change
    contributeInput.addEventListener('change', function() {
      if (contributeReplaceIdx !== null) {
        // Replace mode: swap the image at replaceIdx
        var file = this.files[0];
        if (file && validateFile(file)) {
          var idx = contributeReplaceIdx;
          contributeFiles[idx] = file;
          var reader = new FileReader();
          reader.onload = function(e) {
            contributeImages[idx] = e.target.result;
            renderContributePreview();
          };
          reader.readAsDataURL(file);
        }
        contributeReplaceIdx = null;
      } else {
        // Add mode
        for (var i = 0; i < this.files.length; i++) {
          addContributeImage(this.files[i]);
        }
      }
      this.value = '';
    });

    function addContributeImage(file) {
      var existingDbCount = contributePreview.querySelectorAll('.upload-preview__item[data-image-id]').length;
      if (contributeImages.length + existingDbCount >= 10) {
        showToast(t('upload_error_max'), true);
        return;
      }
      if (!validateFile(file)) return;

      contributeFiles.push(file);
      contributeCaptions.push('');
      contributeLinkUrls.push('');
      var reader = new FileReader();
      reader.onload = function(e) {
        contributeImages.push(e.target.result);
        renderContributePreview();
      };
      reader.readAsDataURL(file);
    }

    // Unified move buttons: works across both DB images and new images
    // Exposed on window so renderEditImagePreviews (defined earlier) can also call it
    window.attachUnifiedMoveButtons = attachUnifiedMoveButtons;
    function attachUnifiedMoveButtons(container) {
      var allItems = Array.from(container.querySelectorAll('.upload-preview__item'));
      if (allItems.length < 2) return;
      allItems.forEach(function(item, pos) {
        // Remove any existing move div
        var oldMove = item.querySelector('.upload-preview__move');
        if (oldMove) oldMove.remove();
        var moveDiv = document.createElement('div');
        moveDiv.className = 'upload-preview__move';
        if (pos > 0) {
          var leftBtn = document.createElement('button');
          leftBtn.className = 'upload-preview__move-btn';
          leftBtn.setAttribute('data-pos', pos);
          leftBtn.setAttribute('data-dir', 'left');
          leftBtn.type = 'button';
          leftBtn.title = '左へ移動';
          leftBtn.setAttribute('aria-label', '左へ移動');
          leftBtn.innerHTML = '&#9664;';
          moveDiv.appendChild(leftBtn);
        }
        if (pos < allItems.length - 1) {
          var rightBtn = document.createElement('button');
          rightBtn.className = 'upload-preview__move-btn';
          rightBtn.setAttribute('data-pos', pos);
          rightBtn.setAttribute('data-dir', 'right');
          rightBtn.type = 'button';
          rightBtn.title = '右へ移動';
          rightBtn.setAttribute('aria-label', '右へ移動');
          rightBtn.innerHTML = '&#9654;';
          moveDiv.appendChild(rightBtn);
        }
        var imgWrap = item.querySelector('.upload-preview__img-wrap');
        if (imgWrap) imgWrap.appendChild(moveDiv);
      });
      // Attach click handlers
      container.querySelectorAll('.upload-preview__move-btn').forEach(function(btn) {
        btn.addEventListener('click', function(e) {
          e.stopPropagation();
          var pos = parseInt(this.getAttribute('data-pos'), 10);
          var dir = this.getAttribute('data-dir');
          var targetPos = dir === 'left' ? pos - 1 : pos + 1;
          var items = Array.from(container.querySelectorAll('.upload-preview__item'));
          if (targetPos < 0 || targetPos >= items.length) return;
          var itemA = items[pos];
          var itemB = items[targetPos];
          var isDbA = itemA.hasAttribute('data-image-id');
          var isDbB = itemB.hasAttribute('data-image-id');

          // Swap DOM positions
          if (dir === 'left') {
            container.insertBefore(itemA, itemB);
          } else {
            container.insertBefore(itemB, itemA);
          }

          // Sync underlying data
          var sb = window._supabaseClient;

          // Update display_order for ALL DB images to match current DOM order
          if (sb) {
            var allAfterSwap = Array.from(container.querySelectorAll('.upload-preview__item'));
            allAfterSwap.forEach(function(el, i) {
              if (el.hasAttribute('data-image-id')) {
                sb.from('cultivar_images').update({ display_order: i }).eq('id', el.getAttribute('data-image-id'))
                  .then(function(res) { if (res.error) console.warn('display_order update failed:', res.error); });
              }
            });
          }

          // For new images: swap in contribute arrays
          if (!isDbA && !isDbB) {
            var dbCount = container.querySelectorAll('.upload-preview__item[data-image-id]').length;
            var idxA = pos - dbCount;
            var idxB = targetPos - dbCount;
            if (idxA >= 0 && idxB >= 0 && idxA < contributeImages.length && idxB < contributeImages.length) {
              [contributeImages[idxA], contributeImages[idxB]] = [contributeImages[idxB], contributeImages[idxA]];
              [contributeFiles[idxA], contributeFiles[idxB]] = [contributeFiles[idxB], contributeFiles[idxA]];
              [contributeCaptions[idxA], contributeCaptions[idxB]] = [contributeCaptions[idxB], contributeCaptions[idxA]];
              [contributeLinkUrls[idxA], contributeLinkUrls[idxB]] = [contributeLinkUrls[idxB], contributeLinkUrls[idxA]];
            }
          }
          // Re-attach move buttons with updated positions
          attachUnifiedMoveButtons(container);
        });
      });
    }

    function renderContributePreview() {
      // Preserve existing DB images (rendered by renderEditImagePreviews) before clearing
      var existingDbItems = Array.from(contributePreview.querySelectorAll('.upload-preview__item[data-image-id]'));
      contributePreview.innerHTML = '';
      // Re-append existing DB images first
      existingDbItems.forEach(function(el) { contributePreview.appendChild(el); });
      var checkedType = document.querySelector('#page-contribute input[name="cultivar-type"]:checked');
      var isClone = checkedType && checkedType.value === 'clone';
      contributeImages.forEach(function(src, i) {
        var item = document.createElement('div');
        item.className = 'upload-preview__item';
        var captionVal = (contributeCaptions[i] || '').replace(/"/g, '&quot;');
        var captionHtml;
        if (isClone) {
          var selVal = 'Clone';
          var otherVal = '';
          // Parse existing caption: if it matches a preset, select it; otherwise "その他"
          if (captionVal === 'Clone' || captionVal === 'self' || captionVal === 'sib') {
            selVal = captionVal;
          } else if (captionVal) {
            selVal = 'other';
            otherVal = captionVal;
          }
          captionHtml =
            '<div class="clone-caption-group" data-idx="' + i + '">' +
              '<select class="form-input clone-caption-select" data-idx="' + i + '" data-field="caption-select">' +
                '<option value="Clone"' + (selVal === 'Clone' ? ' selected' : '') + '>Clone</option>' +
                '<option value="self"' + (selVal === 'self' ? ' selected' : '') + '>self</option>' +
                '<option value="sib"' + (selVal === 'sib' ? ' selected' : '') + '>sib</option>' +
                '<option value="other"' + (selVal === 'other' ? ' selected' : '') + '>その他</option>' +
              '</select>' +
              '<input type="text" class="form-input clone-caption-other" placeholder="例) F2" data-idx="' + i + '" data-field="caption-other" value="' + otherVal + '" style="' + (selVal === 'other' ? '' : 'display:none;') + '">' +
            '</div>';
        } else {
          captionHtml = '<input type="text" placeholder="補足（日付等）" data-idx="' + i + '" data-field="caption" value="' + captionVal + '">';
        }
        item.innerHTML =
          '<div class="upload-preview__img-wrap">' +
            '<img class="upload-preview__img" src="' + src + '" data-idx="' + i + '" alt="選んだ写真（タップで変更）" title="クリックで写真を変更">' +
            '<span class="photo-tap-hint" aria-hidden="true">タップで変更</span>' +
            '<button type="button" class="upload-preview__remove" data-idx="' + i + '" aria-label="この写真を外す">&times;</button>' +
          '</div>' +
          '<div class="upload-preview__meta">' +
            captionHtml +
            '<input type="url" placeholder="リンクURL" data-idx="' + i + '" data-field="link" value="' + (contributeLinkUrls[i] || '').replace(/"/g, '&quot;') + '">' +
          '</div>';
        contributePreview.appendChild(item);
      });
      // Attach remove handlers
      contributePreview.querySelectorAll('.upload-preview__remove').forEach(function(btn) {
        btn.addEventListener('click', function(e) {
          e.stopPropagation();
          var idx = parseInt(this.getAttribute('data-idx'), 10);
          contributeImages.splice(idx, 1);
          contributeFiles.splice(idx, 1);
          contributeCaptions.splice(idx, 1);
          contributeLinkUrls.splice(idx, 1);
          renderContributePreview();
        });
      });
      // Attach click-to-replace handlers on preview images
      contributePreview.querySelectorAll('.upload-preview__img').forEach(function(img) {
        img.addEventListener('click', function(e) {
          e.stopPropagation();
          contributeReplaceIdx = parseInt(this.getAttribute('data-idx'), 10);
          contributeInput.click();
        });
      });
      // Attach caption/link input handlers
      contributePreview.querySelectorAll('.upload-preview__meta input').forEach(function(inp) {
        inp.addEventListener('input', function() {
          var idx = parseInt(this.getAttribute('data-idx'), 10);
          var field = this.getAttribute('data-field');
          if (field === 'caption') contributeCaptions[idx] = this.value;
          else if (field === 'caption-other') contributeCaptions[idx] = this.value;
          else if (field === 'link') contributeLinkUrls[idx] = this.value;
        });
      });
      // Attach clone caption select handlers
      contributePreview.querySelectorAll('.clone-caption-select').forEach(function(sel) {
        sel.addEventListener('change', function() {
          var idx = parseInt(this.getAttribute('data-idx'), 10);
          var otherInput = this.parentNode.querySelector('.clone-caption-other');
          if (this.value === 'other') {
            otherInput.style.display = '';
            contributeCaptions[idx] = otherInput.value || '';
          } else {
            otherInput.style.display = 'none';
            contributeCaptions[idx] = this.value;
          }
        });
      });
      // Attach unified move buttons across all images (DB + new)
      attachUnifiedMoveButtons(contributePreview);
    }

    // Expose for form reset
    window.resetContributeImages = function() {
      contributeImages = [];
      contributeFiles = [];
      contributeCaptions = [];
      contributeLinkUrls = [];
      contributePreview.innerHTML = '';
    };
    window.getContributeFiles = function() {
      return contributeFiles.slice();
    };
    window.getContributeCaptions = function() {
      return contributeCaptions.slice();
    };
    window.getContributeLinkUrls = function() {
      return contributeLinkUrls.slice();
    };
  }
})();

// Register cultivar page cleanup: remove gallery items to free memory on navigation
if (window._pageCleanups) {
  window._pageCleanups['cultivar'] = function() {
    var gallery = document.querySelector('#gallery-carousel .gallery');
    if (gallery) {
      gallery.querySelectorAll('.gallery__item[data-user-upload]').forEach(function(el) { el.remove(); });
    }
    var originsContainer = document.getElementById('origins-container');
    if (originsContainer) originsContainer.innerHTML = '';
  };
}

// ========================================
// CONTACT FORM - real submission (contact_messages table via RPC)
// ========================================
// /contact/?c=shop (or a link with data-contact-category) opens with the category chosen and, for shops, an outline
window.prefillContact = function(cat) {
  var sel = document.getElementById('contact-category');
  var msg = document.getElementById('contact-message');
  if (!sel || !cat || !sel.querySelector('option[value="' + cat + '"]')) return;
  sel.value = cat;
  if (cat === 'shop' && msg && !msg.value.trim()) msg.value = t('contact_shop_template');
};
document.addEventListener('click', function(e) {
  var a = e.target.closest && e.target.closest('[data-contact-category]');
  if (a) setTimeout(function() { window.prefillContact(a.getAttribute('data-contact-category')); }, 0);
});
(function() {
  try { var c = new URLSearchParams(location.search).get('c'); if (c) setTimeout(function() { window.prefillContact(c); }, 0); } catch (e) { /* ignore */ }
})();
(function() {
  var submitBtn = document.getElementById('contact-submit');
  if (!submitBtn) return;
  submitBtn.addEventListener('click', function(e) {
    e.preventDefault();
    var nameEl = document.getElementById('contact-name');
    var emailEl = document.getElementById('contact-email');
    var categoryEl = document.getElementById('contact-category');
    var messageEl = document.getElementById('contact-message');
    var name = nameEl.value.trim();
    var email = emailEl.value.trim();
    var message = messageEl.value.trim();
    var category = categoryEl ? categoryEl.value : 'general';
    // Clear previous validation
    clearAllFieldErrors(document.querySelector('.contact-form') || submitBtn.parentNode);
    var hasErr = false;
    if (!name) { showFieldError(nameEl, 'お名前を入力してください'); if (!hasErr) { nameEl.focus(); hasErr = true; } }
    if (!email) { showFieldError(emailEl, 'メールアドレスを入力してください'); if (!hasErr) { emailEl.focus(); hasErr = true; } }
    if (!message) { showFieldError(messageEl, 'メッセージを入力してください'); if (!hasErr) { messageEl.focus(); hasErr = true; } }
    if (hasErr) return;

    var sb = window._supabaseClient;
    if (!sb) {
      // Offline fallback: open the user's mail app with the message prefilled
      var subject = encodeURIComponent('[Aroid Origins] お問い合わせ (' + category + ')');
      var body = encodeURIComponent('お名前: ' + name + '\n\n' + message);
      window.location.href = 'mailto:plantsstory2026@gmail.com?subject=' + subject + '&body=' + body;
      return;
    }

    submitBtn.disabled = true;
    sb.rpc('submit_contact_message', {
      p_name: name,
      p_email: email,
      p_category: category,
      p_message: message
    }).then(function(res) {
      submitBtn.disabled = false;
      var r = res.data;
      if (res.error || !r || !r.success) {
        var err = (r && r.error) || (res.error && res.error.message) || '';
        if (err === 'Rate limited') {
          showToast('送信回数の上限に達しました。しばらくしてからお試しください', true);
        } else {
          showToast('送信に失敗しました。時間をおいてお試しください', true);
        }
        return;
      }
      showToast(t('contact_success'));
      // one notice to the operator (contact-notify sends to a fixed address only; failures are silent)
      if (r.id && window._SUPABASE_URL) {
        fetch(window._SUPABASE_URL + '/functions/v1/contact-notify', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id: r.id }) }).catch(function() {});
      }
      if (typeof gtag === 'function') gtag('event', 'contact_submit', { category: category });
      nameEl.value = '';
      emailEl.value = '';
      messageEl.value = '';
    });
  });
})();


// ========================================
// Contribute draft: what was typed survives a login round trip, a reload or a mistap (2026-10-08 app-ux)
// ========================================
(function() {
  var KEY = 'ao-draft:contribute';
  var page = document.getElementById('page-contribute');
  if (!page) return;
  function editing() {
    return page.classList.contains('contribute--individual') || page.classList.contains('contribute--edit') ||
      !!document.querySelector('#page-contribute [data-edit-mode="true"]') || (typeof window.isContributeEditMode === 'function' && window.isContributeEditMode());
  }
  // inputs without an id (the two parents of a cross) are keyed by their container and position
  function keyOf(el) {
    if (el.id) return el.id;
    var box = el.parentElement && el.parentElement.closest('[id]');
    if (!box || !page.contains(box)) return '';
    var all = Array.prototype.filter.call(box.querySelectorAll('input, textarea'), function(x) { return !x.id; });
    return '@' + box.id + ':' + all.indexOf(el);
  }
  function byKey(k) {
    if (k.charAt(0) !== '@') return document.getElementById(k);
    var m = k.match(/^@(.+):(\d+)$/); if (!m) return null;
    var box = document.getElementById(m[1]); if (!box) return null;
    return Array.prototype.filter.call(box.querySelectorAll('input, textarea'), function(x) { return !x.id; })[+m[2]] || null;
  }
  function fields() {
    return Array.prototype.filter.call(page.querySelectorAll('input, textarea, select'), function(el) {
      return (el.id || keyOf(el)) && el.type !== 'file' && el.type !== 'hidden' && el.type !== 'password' && el.type !== 'radio' && el.type !== 'checkbox' && el.closest('.contribute-individual') === null && !/^ind-/.test(el.id);
    });
  }
  window.saveContributeDraft = function(force) {
    if (editing()) return;
    var data = { v: 1, savedAt: Date.now(), fields: {}, radios: {} };
    var any = false;
    fields().forEach(function(el) { if (el.value && el.tagName !== 'SELECT') any = true; data.fields[keyOf(el)] = el.value; });
    // photos cannot be kept across a reload; their number is, so the form can ask for them again (11-28)
    data.photos = typeof window.getContributeFiles === 'function' ? window.getContributeFiles().length : 0;
    if (data.photos) any = true;
    page.querySelectorAll('input[type="radio"]:checked').forEach(function(r) { if (r.name) data.radios[r.name] = r.value; });
    page.querySelectorAll('input[type="checkbox"][id]').forEach(function(c) { data.fields[c.id] = c.checked ? '1' : ''; });
    // the rank chip (aff. / cf. / sp. / var. / ssp.) is a button, not a field: kept on its own so it comes back too (11-27)
    var chip = page.querySelector('#species-subcategory .chip.active');
    if (chip && chip.getAttribute('data-subcategory') !== 'species') data.subcat = chip.getAttribute('data-subcategory');
    var ep = document.getElementById('nb-epithet');
    if (ep && ep.getAttribute('data-unpub')) data.unpub = ep.getAttribute('data-unpub');
    try { if (any) localStorage.setItem(KEY, JSON.stringify(data)); else if (force !== true) localStorage.removeItem(KEY); } catch (e) {}
  };
  window.clearContributeDraft = function() { try { localStorage.removeItem(KEY); } catch (e) {} var n = document.getElementById('draft-note'); if (n) n.remove(); };
  window.restoreContributeDraft = function() {
    if (editing()) return false;
    // every fresh visit to the form brings the draft back (11-27: it used to be once per page load, so leaving the
    // form and coming back left it empty). Stepping back no longer empties the form, and an empty form is the only
    // one a draft is put into
    var data = null;
    try { data = JSON.parse(localStorage.getItem(KEY) || 'null'); } catch (e) {}
    if (!data || !data.fields || Date.now() - (data.savedAt || 0) > 30 * 24 * 3600 * 1000) return false;
    // only into an empty form, so a draft never overwrites what is on screen
    if (fields().some(function(el) { return el.tagName !== 'SELECT' && el.value; })) return false;
    Object.keys(data.radios || {}).forEach(function(name) {
      var r = page.querySelector('input[type="radio"][name="' + name + '"][value="' + String(data.radios[name]).replace(/"/g, '') + '"]');
      if (r && !r.checked) { r.checked = true; r.dispatchEvent(new Event('change', { bubbles: true })); }
    });
    if (data.subcat) {
      var chip = page.querySelector('#species-subcategory .chip[data-subcategory="' + String(data.subcat).replace(/"/g, '') + '"]');
      if (chip && !chip.classList.contains('active')) chip.click();
    }
    var epu = document.getElementById('nb-epithet');
    if (epu && data.unpub) epu.setAttribute('data-unpub', data.unpub);
    Object.keys(data.fields).forEach(function(id) {
      var el = byKey(id);
      if (!el || !page.contains(el)) return;
      if (el.type === 'checkbox') el.checked = data.fields[id] === '1';
      else if (data.fields[id] !== undefined && data.fields[id] !== '') el.value = data.fields[id];
      el.dispatchEvent(new Event(el.tagName === 'SELECT' ? 'change' : 'input', { bubbles: true }));
    });
    // a draft with 名前なし ticked gets its number now, so the form shows it (sp. #13), not a blank
    var nlBox = document.getElementById('nb-nameless');
    if (nlBox && nlBox.checked && window.spNamelessClaim) window.spNamelessClaim();
    var d = new Date(data.savedAt), pad = function(n) { return (n < 10 ? '0' : '') + n; };
    var note = document.getElementById('draft-note');
    if (!note) {
      note = document.createElement('p');
      note.id = 'draft-note'; note.className = 'draft-note';
      var form = page.querySelector('form') || page.querySelector('.container') || page;
      form.insertBefore(note, form.firstChild);
    }
    note.innerHTML = '';
    note.appendChild(document.createTextNode('下書きを戻しました · ' + d.getFullYear() + '.' + pad(d.getMonth() + 1) + '.' + pad(d.getDate()) + ' ' + pad(d.getHours()) + ':' + pad(d.getMinutes()) + ' · '));
    var nowPhotos = typeof window.getContributeFiles === 'function' ? window.getContributeFiles().length : 0;
    if (data.photos && !nowPhotos) {
      var ph = document.createElement('strong');
      ph.className = 'draft-note__photos';
      ph.textContent = '写真' + (data.photos > 1 ? ' ' + data.photos + ' 枚' : '') + 'はもう一度選んでください · ';
      note.appendChild(ph);
    }
    var clr = document.createElement('button');
    clr.type = 'button'; clr.className = 'draft-note__clear'; clr.textContent = '消す';
    clr.addEventListener('click', function() {
      window.clearContributeDraft();
      fields().forEach(function(el) { if (el.tagName !== 'SELECT') { el.value = ''; el.dispatchEvent(new Event('input', { bubbles: true })); } });
    });
    note.appendChild(clr);
    return true;
  };
  var timer = null;
  page.addEventListener('input', function() { clearTimeout(timer); timer = setTimeout(window.saveContributeDraft, 400); });
  page.addEventListener('change', function() { clearTimeout(timer); timer = setTimeout(window.saveContributeDraft, 400); });
  page.addEventListener('click', function(e) { if (e.target.closest && e.target.closest('#species-subcategory .chip')) { clearTimeout(timer); timer = setTimeout(window.saveContributeDraft, 400); } });
  window.addEventListener('pagehide', function() { if (page.style.display !== 'none') window.saveContributeDraft(); });
})();
