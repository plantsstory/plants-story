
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

// Years (発表年・採集年・名付けた年): 1700 up to this year, the same in every form that records one (12-07). A year
// such as 98 or 2098 used to be saved as typed. Returns the first field that is out of range, with what to say.
var AO_YEAR_MIN = 1700;
var AO_YEAR_FIELDS = {
  'ao-species': ['ao-publication-year', 'ao-collection-year'], 'ao-clone': ['ao-clone-naming-year'], 'ao-hybrid': ['ao-hybrid-naming-year'],
  'sf-species': ['sf-publication-year', 'sf-collection-year'], 'sf-clone': ['sf-clone-naming-year'], 'sf-hybrid': ['sf-hybrid-naming-year'],
  'named': ['named-year'], 'ind': ['ind-year']
};
function aoYearProblem(ids) {
  var max = new Date().getFullYear();
  for (var i = 0; i < (ids || []).length; i++) {
    var el = document.getElementById(ids[i]);
    if (!el) continue;
    var raw = String(el.value || '').normalize('NFKC').trim();
    var bad = !!(el.validity && el.validity.badInput);
    if (!raw && !bad) continue;
    var y = Number(raw);
    if (bad || !/^\d+$/.test(raw) || y < AO_YEAR_MIN || y > max) {
      var en = typeof currentLang !== 'undefined' && currentLang === 'en';
      return { el: el, msg: en ? 'Enter the year as four digits, from ' + AO_YEAR_MIN + ' to ' + max + ' (e.g. 1898).'
                               : '年は ' + AO_YEAR_MIN + '〜' + max + ' の西暦 4 桁で入れてください（例: 1898）' };
    }
  }
  return null;
}
window.aoYearProblem = aoYearProblem;
window.aoYearFields = AO_YEAR_FIELDS;
// the number boxes themselves say the same range (their arrows stop there)
(function () {
  function mark() {
    var max = String(new Date().getFullYear());
    Object.keys(AO_YEAR_FIELDS).forEach(function (k) {
      AO_YEAR_FIELDS[k].forEach(function (id) { var el = document.getElementById(id); if (el) { el.min = String(AO_YEAR_MIN); el.max = max; } });
    });
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', mark); else mark();
  document.addEventListener('focusin', function (e) { if (e.target && e.target.type === 'number' && /year/.test(e.target.id || '')) mark(); });
})();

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
    // remembered for this page, so the mark is still there when the records are drawn again (12-13)
    if (typeof window.aoSetMyOriginVote === 'function') window.aoSetMyOriginVote(cultivarName, originId, btn.getAttribute('data-origin-idx'), result.user_vote || null);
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
// 12-24 (Yuta さん「原種はかけないようになっていますよね？」): a 原種's origin comes from the taxonomic sources, so its form opens for the
// admin only, whichever button, link or return from the login asks for it
function speciesRecordClosed() {
  var h = document.querySelector('#page-cultivar h1'), e = h ? cultivarData[h1Key(h)] : null, u = window._currentUser;
  if (!e || e._type !== 'species' || (u && u.app_metadata && u.app_metadata.role === 'admin')) return false;
  showToast(window.currentLang === 'en' ? 'The record of a species comes from the taxonomic sources, so it cannot be added here.' : '原種の由来は、分類の文献やデータベースから載せています。ここからは追加できません。');
  return true;
}
if (btnAddOrigin) {
  btnAddOrigin.addEventListener('click', function() {
    if (speciesRecordClosed()) return;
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
    if (speciesRecordClosed()) return;
    var _h = document.querySelector('#page-cultivar h1');
    if (window.requireLogin && !window.requireLogin({ a: 'record', k: _h ? h1Key(_h) : '' })) return;
    if (addOriginForm && addOriginForm.style.display !== 'block') btnAddOrigin.click();
    if (recordSheetWanted()) { openRecordSheet(); return; }
    var sec = document.getElementById('add-origin-section');
    if (sec) sec.scrollIntoView({ behavior: 'smooth', block: 'start' });
  });
}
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
// 12-19: app-core.js decides it (window._aoLang): an /en/ address is English, otherwise the saved choice, then as above
var currentLang = window._aoLang || (function() { try { return localStorage.getItem('plants-story-lang'); } catch (e) { return null; } })() || (_isCrawler || String(navigator.language || '').toLowerCase().indexOf('ja') === 0 ? 'jp' : 'en');

// Load translations asynchronously (non-blocking)
var _translationsReady = fetch(window.aoAsset('i18n/translations.json'))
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

function applyLanguage(lang) {
  currentLang = lang;
  // 12-19: only the language button saves the choice (an English page found by search does not change what a
  // Japanese address shows later)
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
  // the genus list's lead line and the sort menu's name are drawn by script: they follow the language too, and are
  // drawn again once the word list is in (they showed genus_lead / sort_label on a first visit after a release, 12-08)
  document.querySelectorAll('.genus-lead[data-genus-name]').forEach(function(el) {
    el.textContent = t('genus_lead').replace('{genus}', el.getAttribute('data-genus-name'));
  });
  document.querySelectorAll('.sort-select').forEach(function(el) { el.setAttribute('aria-label', t('sort_label')); });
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
  // pieces drawn by script (the top band, 「この 1 週間」) draw again in the new language
  try { document.dispatchEvent(new CustomEvent('ao:lang', { detail: currentLang })); } catch (e) {}
}

// (count text is now handled inside paginateGenus directly)

// Wire up language toggle button
var _mastLang = document.getElementById('masthead-lang');
// One listener for every language button: only the first (hidden) one had a listener, so the footer button
// people press did nothing (site check 2026-11-26)
function _toggleLanguage(e) {
  if (e) e.preventDefault();
  // 12-19: each language has its own address (/en/…), so the button opens the same page at the other address;
  // every link on that page then carries the language. The choice is saved for addresses without /en/.
  var want = currentLang === 'jp' ? 'en' : 'jp';
  if (typeof window.aoPathIn === 'function') {
    try { localStorage.setItem('plants-story-lang', want); } catch (e2) {}
    location.assign(window.aoPathIn(want, location.pathname) + location.search + location.hash);
    return;
  }
  var go = function() { applyLanguage(want); };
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

// The posting form (新しい種・品種の登録・編集・記録の追加) and its draft are in forms-post.js since 12-08:
// post-lazy.js loads it when posting starts; a reader who only looks never needs it.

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
  // 12-15 (改善提案 3): what the shrinking used is let go as soon as it is done: the address made for the picked
  // file, the decoded original (img) and the canvas's pixels. A phone posting many photos in a row kept every one of
  // them in memory until the page was closed, and could slow down or reload the page.
  function compressImage(file, maxLongSide, quality) {
    maxLongSide = maxLongSide || 2048;
    quality = quality || 0.9;
    return new Promise(function(resolve, reject) {
      var img = new Image();
      var url = URL.createObjectURL(file);
      var canvas = null;
      function release() {
        if (url) { try { URL.revokeObjectURL(url); } catch (e) {} url = null; }
        img.onload = img.onerror = null;
        try { img.removeAttribute('src'); } catch (e) {}
        if (canvas) { canvas.width = 0; canvas.height = 0; canvas = null; }
      }
      function done(result) { release(); resolve(result); }
      function fail(err) { release(); reject(err); }
      img.onload = function() {
        var w = img.naturalWidth || img.width;
        var h = img.naturalHeight || img.height;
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
        canvas = document.createElement('canvas');
        canvas.width = w;
        canvas.height = h;
        var ctx = canvas.getContext('2d');
        if (!ctx) { fail(new Error('Compression not supported')); return; }
        ctx.drawImage(img, 0, 0, w, h);
        // the original is drawn: its address and decoded pixels are no longer needed while the canvas encodes
        if (url) { try { URL.revokeObjectURL(url); } catch (e) {} url = null; }
        try { img.removeAttribute('src'); } catch (e) {}
        // Prefer WebP for smaller file sizes, fallback to JPEG
        var useWebP = typeof canvas.toBlob === 'function';
        if (useWebP) {
          canvas.toBlob(function(webpBlob) {
            if (webpBlob && webpBlob.type === 'image/webp') {
              done(new File([webpBlob], file.name.replace(/\.\w+$/, '.webp'), { type: 'image/webp' }));
            } else {
              // Browser doesn't support WebP encoding, fallback to JPEG
              canvas.toBlob(function(jpgBlob) {
                if (!jpgBlob) { fail(new Error('Compression failed')); return; }
                done(new File([jpgBlob], file.name.replace(/\.\w+$/, '.jpg'), { type: 'image/jpeg' }));
              }, 'image/jpeg', quality);
            }
          }, 'image/webp', quality);
        } else {
          fail(new Error('Compression not supported'));
        }
      };
      img.onerror = function() { fail(new Error('Failed to load image')); };
      img.src = url;
    });
  }
  psExport('compressImage', compressImage); // Expose for parent photo uploads
  // the file extension and content type a compressed photo is stored under: its own type (WebP, PNG or JPEG)
  function photoKind(file) {
    var type = file && file.type;
    if (type === 'image/webp') return { ext: 'webp', type: type };
    if (type === 'image/png') return { ext: 'png', type: type };
    return { ext: 'jpg', type: 'image/jpeg' };
  }
  psExport('photoKind', photoKind);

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
    // one's own photo: deleted at once (owner 12-20); the database lets the uploader delete it (policy
    // "Owner or admin delete images", storage "Gallery delete own")
    if (opts.ownerId && opts.ownerId === window._currentUser.id) return '<a class="gallery__mydel" role="button" tabindex="0">' + t('delete_my_photo') + '</a>';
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

  // the display_order of each of n photos sent together (photo-parts.js orders); the page then puts them by part (sort)
  function photoOrders(cultivarName, n) {
    return getSupabase().from('cultivar_images').select('display_order').eq('cultivar_name', String(cultivarName || '').replace(' [Seedling]', ''))
      .order('display_order', { ascending: true, nullsFirst: false }).limit(1).then(function(r) {
        var m = r && !r.error && r.data && r.data[0] && r.data[0].display_order != null ? Number(r.data[0].display_order) : NaN;
        return isFinite(m) ? m : null;
      }, function() { return null; }).then(function(lo) { return window.aoPhotoParts.orders(n, lo); });
  }
  // a photo just sent is the name's face in the lists when its part comes first (photo-parts.js); again: the face there now
  // was sent with it. Says whether it took the place
  function takeFace(cultivarName, row, again) {
    var tm = window._thumbMap, tp = window._thumbPart || {}, k = String(cultivarName).replace(' [Seedling]', '');
    if (!tm || !row || !row.storage_path || /^pv:/.test(row.storage_path)) return false;
    if (tm[k] && !window.aoPhotoParts.takesFace(row.part, tp[k], again)) return false;
    tm[k] = row.storage_path; tp[k] = row.part || '';
    return true;
  }
  window.aoPhotoOrders = photoOrders;
  function uploadToSupabase(file, cultivarName, caption, linkUrl, displayOrder, extra) {
    var part = (extra && extra.part) || '';   // 写真の部位 (photo-parts.js, 12-26)
    // photos are filed under the shown name: a seedling's ' [Seedling]' is not part of it (renderGalleryForCultivar reads it so)
    cultivarName = String(cultivarName || '').replace(' [Seedling]', '');
    // 運営として投稿 (admin only, official-post.js): the provider is the photographer and the photo is marked 運営
    if (window.aoOfficial && window.aoOfficial.on()) {
      extra = window.aoOfficial.photoExtra(extra, cultivarName);
      if (!extra) return Promise.reject(new Error('提供者の名前を入れてください'));
    }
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
      // the name and the type follow what compressImage made (WebP where the browser can, else JPEG), so the stored
      // file is served as what it is (12-07: WebP photos were saved as .jpg / image/jpeg)
      var kind = photoKind(compressed), ext = kind.ext;
      // a private seedling's photo is private too: its own bucket under the uploader's folder (T125)
      var entry = (typeof cultivarData !== 'undefined') && (cultivarData[cultivarName + ' [Seedling]'] || cultivarData[cultivarName]);
      var priv = !!(entry && entry._isPrivate && window._currentUser);
      var path = (priv ? window._currentUser.id + '/' : '') + safeName + '/' + Date.now() + '_' + Math.random().toString(36).slice(2, 8) + '.' + ext;
      return sb.storage.from(priv ? 'private-images' : BUCKET_NAME).upload(path, compressed, {
        contentType: kind.type,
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
        if (part) row.part = part;
        if (extra && extra.as_official) { row.as_official = true; if (extra.credit_instagram) row.credit_instagram = extra.credit_instagram; }
        return sb.from('cultivar_images').insert(row).select().then(function(dbRes) {
          if (dbRes.error) throw dbRes.error;
          if (extra && extra.as_official && window.aoOfficial) window.aoOfficial.photoSaved(dbRes.data[0]);
          // the photo list is read once a visit: a photo added now joins it, so the list, the new names and the
          // photo counts show it without a reload (11-15: a new entry with a photo read 「No image」)
          // the list shows a plant's first photo: a new one goes first among photos of its part (12-02, 12-29)
          if (toFront || !(window._thumbMap && window._thumbMap[cultivarName])) takeFace(cultivarName, row);
          if (window._photoTimes) window._photoTimes.push(new Date().toISOString());
          return dbRes.data[0];
        });
      });
    });
  }

  psExport('uploadGalleryImage', uploadToSupabase);

  // ---- Photo sheet (BOARD 10-08 §4-3): preview, 撮影日 from the photo, a note, a link; sent one by one ----
  // The 撮影日 comes from the photo's EXIF only; when the photo has none the field stays empty (no guessed date).
  // the photo's own date and time (EXIF DateTimeOriginal, else DateTime): { date: YYYY-MM-DD, time: HH:MM }, '' when absent
  var NO_STAMP = { date: '', time: '' };
  function exifStamp(file) {
    return new Promise(function(resolve) {
      if (!/jpe?g/i.test(file.type || '')) { resolve(NO_STAMP); return; }
      var r = new FileReader();
      r.onload = function() {
        try {
          var v = new DataView(r.result);
          if (v.getUint16(0) !== 0xFFD8) { resolve(NO_STAMP); return; }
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
              var m = (orig || plain).match(/^(\d{4}):(\d{2}):(\d{2})(?: (\d{2}):(\d{2}))?/);
              resolve(m && m[1] !== '0000' ? { date: m[1] + '-' + m[2] + '-' + m[3], time: m[4] ? m[4] + ':' + m[5] : '' } : NO_STAMP);
              return;
            }
            if ((marker & 0xFF00) !== 0xFF00) break;
            off += 2 + len;
          }
        } catch (e) {}
        resolve(NO_STAMP);
      };
      r.onerror = function() { resolve(NO_STAMP); };
      r.readAsArrayBuffer(file.slice(0, 256 * 1024));
    });
  }
  var _sheetFiles = [], _sheetName = '';
  window.openPhotoSheet = function(cultivarName, files, opts) {
    if (window.requireLogin && !window.requireLogin({ a: 'photo', k: cultivarName })) return;
    var dlg = document.getElementById('photo-sheet');
    if (!dlg || typeof dlg.showModal !== 'function') return;
    // 「自分の株を記録」 (plant-register.js, admin trial, 12-19 owner): one form — the name is chosen in it, photos are
    // added to it and taken off it, and nothing is sent before its button. Opens with no name and no photos.
    var reg = !!(opts && opts.register);
    files = (files || []).filter(function(f) { return validateFile(f); });
    if (!files.length && !reg) return;
    if (files.length > 3) { showToast('一度に載せられるのは 3 枚までです。最初の 3 枚にしました'); files = files.slice(0, 3); }
    // 編集 (plants.js, owner 12-21 「株を追加と編集は同じフォーム」): the same form, its name fixed and its photos optional
    _compose = reg; _edit = !!(reg && opts && opts.edit); _holds = {};
    composeMode(dlg, reg);
    _sheetFiles = files; _sheetName = cultivarName; _sheetDates = files.map(function() { return ''; });
    var shown = cultivarName.replace(/ \[Seedling\]$/, '');
    document.getElementById('photo-sheet-name').innerHTML = typeof italicizeSciNames === 'function' ? italicizeSciNames(escHtml(shown)) : escHtml(shown);
    var plates = document.getElementById('photo-sheet-plates');
    plates.innerHTML = '';
    var single = files.length === 1;
    var dateGroup = document.getElementById('photo-sheet-date').closest('.form-group');
    if (dateGroup) dateGroup.classList.toggle('d-none', !single);
    _sheetFrames = [];
    // opened by a button that names a part (the invitation, plants.js); with several photos each is chosen by hand,
    // since they may show different parts
    _partPre = (single && !reg && opts && opts.part) || '';
    files.forEach(function(f) { addPlate(f, !single); });
    var dateEl = document.getElementById('photo-sheet-date'), hint = document.getElementById('photo-sheet-date-hint');
    dateEl.value = ''; hint.textContent = '';
    document.getElementById('photo-sheet-caption').value = '';
    var linkIn0 = document.getElementById('photo-sheet-link'); if (linkIn0) linkIn0.value = '';
    // Instagram, asked once (owner, 11-28): only when the profile has none and it was not asked before. It goes to
    // the profile and shows beside the name under each of their photos
    var igRow = document.getElementById('photo-sheet-ig-row'), igIn = document.getElementById('photo-sheet-ig');
    // 運営として投稿: the photographer is the provider, so nothing is asked about the admin's own photos or Instagram
    var asOfficial = !!(window.aoOfficial && window.aoOfficial.on());
    if (igRow && (asOfficial || _edit)) { igRow.classList.add('d-none'); igIn.value = ''; }
    else if (igRow) {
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
    files.forEach(function(f) { readDate(f); });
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
      dlg._ownNeed = !(confirmed || asOfficial);
      ownBox.classList.toggle('d-none', !dlg._ownNeed || _edit);
      var nm = document.getElementById('photo-sheet-own-name'); if (nm) nm.textContent = myName || 'プロフィールの名前';
      if (own) own.checked = false;
    }
    // 運営として投稿: the sheet says whose name goes under the photos
    var offNote = document.getElementById('photo-sheet-official');
    if (asOfficial && ownBox) {
      if (!offNote) { offNote = document.createElement('p'); offNote.id = 'photo-sheet-official'; offNote.className = 'photo-sheet__own'; ownBox.parentNode.insertBefore(offNote, ownBox); }
      offNote.textContent = window.aoOfficial.creditText ? window.aoOfficial.creditText(shown) : '';
    } else if (offNote) offNote.remove();
    var ownNote = document.getElementById('photo-sheet-note'); if (ownNote) ownNote.classList.toggle('d-none', asOfficial);
    if (!dlg._wired) {
      dlg._wired = true;
      if (kindBox) kindBox.addEventListener('change', notePlaceholder);
      // "@" stands before the box, so one typed or pasted at the start is dropped and never shows twice (12-01)
      var igBox = document.getElementById('photo-sheet-ig');
      if (igBox) igBox.addEventListener('input', function() {
        var v = igBox.value, nv = v.replace(/^[\s@＠]+/, '');
        if (/^(?:https?:|\/\/|(?:www\.|m\.)?(?:instagram\.com|instagr\.am)\/)/i.test(nv)) nv = igHandle(nv) || nv;
        if (nv !== v) igBox.value = nv;
      });
      // the one form: closing it with a name or photos in it asks first (inside the form, not a second dialog)
      document.getElementById('photo-sheet-cancel').addEventListener('click', function() { if (_compose) askClose(); else dlg.close(); });
      dlg.addEventListener('click', function(ev) {
        if (ev.target !== dlg) return;
        if (!_compose) { dlg.close(); return; }
        // the one form fills the phone's screen: a tap on its own blank edge is not a tap outside it, and with a name
        // or photos in it a tap outside does nothing (やめる asks first)
        var r = dlg.getBoundingClientRect();
        var out = ev.clientX < r.left || ev.clientX > r.right || ev.clientY < r.top || ev.clientY > r.bottom;
        if (out && !composeDirty()) dlg.close();
      });
      // Esc: これですか？ / 原種・それ以外 go back to the name first (plant-register.js), then the same question
      dlg.addEventListener('cancel', function(ev) {
        if (!_compose) return;
        ev.preventDefault();
        if (window.aoPlantRegister && window.aoPlantRegister.stepBack && window.aoPlantRegister.stepBack()) return;
        askClose();
      });
      document.getElementById('photo-sheet-send').addEventListener('click', function() {
        var perPhoto = null;
        if (_compose && _edit) { sendEdit(); return; }
        if (_compose) {
          if (!_sheetName || !_sheetFiles.length) { syncCompose(); return; }
          // the plant could not be prepared (the list did not load): say so and keep everything; never send to the
          // 図鑑 alone from here
          var ch0 = window.aoPlants && window.aoPlants.sheetChoice && window.aoPlants.sheetChoice();
          if (ch0 && ch0.invalid) return;   // a field of the form is off: plants.js said which (12-21)
          if (!ch0) { showToast('株を追加できませんでした。もう一度お試しください', true); return; }
          // 〈名前〉の由来 written: the 図鑑 form's gates (display name, 15 s) before the plant is made, so nothing is left half done
          if (ch0.quick && ch0.quick.origin && window.aoPlants.originGate && !window.aoPlants.originGate()) return;
          // each photo's own date and 一言, in the photos' order
          perPhoto = { dates: [], notes: [] };
          var bad = null, today = todayStr();
          document.querySelectorAll('#photo-sheet-plates > figure').forEach(function(fg) {
            var dI = fg.querySelector('[data-ps="date"]'), cI = fg.querySelector('[data-ps="cap"]');
            var dv = dI ? dI.value : '';
            if (dv && dv > today && !bad) bad = { el: dI, msg: '撮影日が先の日付になっています' };
            perPhoto.dates.push(dv); perPhoto.notes.push(cI ? cI.value.trim() : '');
          });
          if (bad) { if (bad.el) bad.el.focus(); showToast(bad.msg, true); return; }
          var plk = document.getElementById('pl-quick-link');
          if (plk && plk.offsetParent !== null && plk.value.trim() && !photoLink(plk.value)) { showToast('関連リンクは https:// で始まるアドレスを入れてください', true); plk.focus(); return; }
        }
        var ownRow = document.getElementById('photo-sheet-own-row'), ownChk = document.getElementById('photo-sheet-own');
        if (ownRow && !ownRow.classList.contains('d-none') && ownChk && !ownChk.checked) { showToast('自分で撮った写真かどうか、確かめてください', true); return; }
        if (ownRow && !ownRow.classList.contains('d-none')) { try { localStorage.setItem('ao-photo-own-ok', '1'); } catch (er) {} }
        var note = perPhoto ? '' : document.getElementById('photo-sheet-caption').value.trim();
        // 関連リンク (owner, 12-02): where the same photo is posted elsewhere (Instagram etc.). A web address only;
        // one typed without https:// gets it. The table allows the same shape (cultivar_images_link_url_web)
        var linkEl = document.getElementById('photo-sheet-link');
        var link = perPhoto ? '' : linkEl ? photoLink(linkEl.value) : '';
        if (link === null) { showToast('関連リンクは https:// で始まるアドレスを入れてください', true); if (linkEl) linkEl.focus(); return; }
        var igRowS = document.getElementById('photo-sheet-ig-row');
        var igVal = '';
        if (igRowS && !igRowS.classList.contains('d-none')) {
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
        var dates = perPhoto ? perPhoto.dates : _sheetFiles.length === 1 ? [document.getElementById('photo-sheet-date').value] : _sheetDates.slice();
        var captions = dates.map(function(d, i) { return [d ? '撮影 ' + d.replace(/-/g, '.') : '', perPhoto ? perPhoto.notes[i] : note].filter(Boolean).join(' · '); });
        var parts = sheetParts();
        var kindIn = document.querySelector('#photo-sheet-kind:not(.d-none) input:checked');
        var u = window._currentUser || {};
        var extra = {
          credit: (window._profileCache && window._profileCache[u.id]) || '',
          specimen_kind: kindIn ? kindIn.value : 'unknown'
        };
        dlg.close();
        _compose = false;   // sent: Back's 「続ける」 has nothing to bring back
        if (typeof gtag === 'function') gtag('event', 'photo_sheet_send', { count: _sheetFiles.length, framed: _sheetFrames.filter(function(fr) { return fr && fr.touched; }).length });
        // every photo goes up in the frame's shape, as it was placed (a photo that could not be read goes up as it is)
        var name = _sheetName, originals = _sheetFiles.slice();
        // 個人の株ページ (12-19, plants.js; admin only during the trial): photos of one of their plants, or of a new one
        var plantChoice = window.aoPlants && window.aoPlants.sheetChoice();
        var send = function(list) {
          if (plantChoice) window.aoPlants.takeSheet(perPhoto ? { files: list, captions: captions, dates: dates, parts: parts, notes: perPhoto.notes, note: '', link: '', extra: extra, choice: plantChoice }
            : { files: list, captions: captions, dates: dates, parts: parts, note: note, link: link, extra: extra, choice: plantChoice });
          else sendPhotos(name, list, captions, link, extra, parts);
        };
        Promise.all(originals.map(function(f, i) { return exportFramed(_sheetFrames[i], f); }))
          .then(function(framed) { send(framed); }, function() { send(originals); });
      });
    }
    if (typeof gtag === 'function') gtag('event', 'photo_sheet_open', { count: files.length });
    // 個人の株ページ (12-19, plants.js): which plant these photos are of — drawn only for the admin during the trial
    // the one form starts with no name: nothing to prepare until plant-register.js chooses one (aoPhotoSheet.setName)
    if (window.aoPlants) {
      try { if (reg) { if (window.aoPlants.clearSheet) window.aoPlants.clearSheet(); } else window.aoPlants.prepareSheet(cultivarName, files, opts || null); } catch (e) { console.warn(e); }
    }
    calmOpen(dlg);
    if (reg) syncCompose();
    // 「続ける」 after Back closed the sheet: the same photos, frames and words, as they were left
    window.aoReopenPhotoSheet = function() { if (!dlg.open && (_compose || (_sheetFiles && _sheetFiles.length))) { calmOpen(dlg); if (dlg._aoTop) dlg.scrollTop = dlg._aoTop; } };
  };
  // showModal puts the focus on the first field (the name search), and a phone opens its keyboard: the title takes it
  // instead; the keyboard comes when the person taps a field (owner 12-21)
  // (the fields sit out of showModal's choice while it opens — iPhone may not take the title's autofocus)
  function calmOpen(dlg) {
    var ins = Array.prototype.filter.call(dlg.querySelectorAll('input, textarea, select'), function(x) { return !x.inert; });
    ins.forEach(function(x) { x.inert = true; });
    try { dlg.showModal(); } finally { ins.forEach(function(x) { x.inert = false; }); }
    calmFocus(dlg);
  }
  function calmFocus(dlg) {
    var a = document.activeElement, t = document.getElementById('photo-sheet-title');
    if (!t || !a || !dlg.contains(a) || !/^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName)) return;
    try { a.blur(); } catch (e) { /* nothing */ }
    t.setAttribute('tabindex', '-1');
    try { t.focus({ preventScroll: true }); } catch (e) { t.focus(); }
  }
  var _sheetDates = [], _sheetFrames = [], _partPre = '';
  // each photo's 部位 as chosen under it ('' = not said), in the photos' order
  function sheetParts() {
    return Array.prototype.map.call(document.querySelectorAll('#photo-sheet-plates > figure'), function(fg) { return window.aoPhotoParts ? window.aoPhotoParts.valueIn(fg) : ''; });
  }
  // the one form: ids for each photo's fields
  var _plateSeq = 0;
  // 自分の株を記録: photos per plant page at once (owner 12-19: 3 was too few). The usual 写真を追加 stays at 3
  var REG_MAX = 10;
  var _compose = false, _edit = false, _holds = {};
  function todayStr() { var d = new Date(); return d.getFullYear() + '-' + ('0' + (d.getMonth() + 1)).slice(-2) + '-' + ('0' + d.getDate()).slice(-2); }
  // one photo in the sheet: its frame (and, with two or more, its date under it). The one form also gives it ×.
  function addPlate(f, withCap) {
    var plates = document.getElementById('photo-sheet-plates');
    var fig = document.createElement('figure');
    _sheetFrames.push(makeFramer(fig, f));
    // the usual sheet: a date under each photo only with two or more (as before); the one form keeps it on every
    // photo and shows it when there are two or more (syncDates)
    if (withCap && !_compose) {
      var cap = document.createElement('figcaption'); cap.className = 'photo-sheet__date'; cap.textContent = '…';
      if (!withCap) cap.classList.add('d-none');
      fig.appendChild(cap);
    }
    if (!_compose && window.aoPhotoParts) fig.insertAdjacentHTML('beforeend', window.aoPhotoParts.chooser(_partPre));
    if (_compose) {
      var x = document.createElement('button');
      x.type = 'button'; x.className = 'photo-sheet__x'; x.setAttribute('aria-label', 'この写真を外す'); x.textContent = '×';
      fig.appendChild(x);
      // Fable 12-19: photos rest as small tiles (the sheet scrolls past them); 「位置を直す」 opens one to move and size it
      var tune = document.createElement('button');
      tune.type = 'button'; tune.className = 'photo-sheet__tune'; tune.setAttribute('aria-label', enUi() ? 'Edit the position and size' : '位置と大きさを編集'); tune.textContent = enUi() ? 'Edit' : '編集'; tune.setAttribute('aria-expanded', 'false');
      fig.appendChild(tune);
      // owner 12-19: 撮影日 (from the photo, changeable by hand) and 一言 belong to each photo (the date only, no time;
      // the link is the plant's own, in ③)
      var n = _plateSeq++;
      var meta = document.createElement('div'); meta.className = 'photo-sheet__meta';
      meta.innerHTML = (window.aoPhotoParts ? window.aoPhotoParts.hidden('') : '') + '<label class="form-label" for="ps-d-' + n + '">撮影日</label>'
        + '<input type="date" class="form-input" id="ps-d-' + n + '" data-ps="date" max="' + todayStr() + '">'
        + '<p class="form-hint" data-ps="datehint">写真の日付を読んでいます…</p>'
        + '<label class="form-label" for="ps-c-' + n + '">この写真に一言（任意）</label>'
        + '<input type="text" class="form-input" id="ps-c-' + n + '" data-ps="cap" maxlength="120" placeholder="例: 新しい葉が開いたところ">';
      fig.appendChild(meta);
      var shut = document.createElement('p'); shut.className = 'photo-sheet__shut';
      shut.innerHTML = '<button type="button" data-ps="shut">' + (enUi() ? 'Close' : '閉じる') + '</button>';
      fig.appendChild(shut);
      fig.classList.add('is-shut');
    }
    plates.appendChild(fig);
    return fig;
  }
  // a photo's own date from its own EXIF, written to that photo even if others were added or taken off meanwhile
  function readDate(f) {
    exifStamp(f).then(function(st) {
      var d = st.date;
      var i = _sheetFiles.indexOf(f);
      if (i < 0) return;
      _sheetDates[i] = d;
      if (_compose) {
        var fg = document.getElementById('photo-sheet-plates').children[i];
        var di = fg && fg.querySelector('[data-ps="date"]'), dh = fg && fg.querySelector('[data-ps="datehint"]');
        if (di && !di.dataset.touched) { di.value = d; di.dataset.exif = d; }
        if (dh && !(di && di.dataset.touched)) dh.textContent = d ? '写真に記録された日付です' : '写真に日付がありません。わかれば入れてください';
        return;
      }
      var fig = document.getElementById('photo-sheet-plates').children[i];
      var cap = fig && fig.querySelector('.photo-sheet__date');
      if (cap) cap.textContent = d ? '撮影 ' + d.replace(/-/g, '.') : '日付なし';
      if (_sheetFiles.length === 1) {
        document.getElementById('photo-sheet-date').value = d;
        document.getElementById('photo-sheet-date-hint').textContent = d ? '写真に記録された日付です' : '写真に日付がありません。わかれば入れてください';
      }
    });
  }
  // one photo: the date box (it can be typed); two or more: each photo's date under it. A date typed for the one
  // photo stays with it when a second is added, and the one left keeps its date when the other is taken off.
  function syncDates() {
    // the one form: each photo has its own date box; the shared one stays hidden
    if (_compose) { var dg = document.getElementById('photo-sheet-date').closest('.form-group'); if (dg) dg.classList.add('d-none'); return; }
    var dateEl = document.getElementById('photo-sheet-date'), hint = document.getElementById('photo-sheet-date-hint');
    var single = _sheetFiles.length === 1, was = !dateEl.closest('.form-group').classList.contains('d-none');
    if (was && !single && _sheetFiles.length) _sheetDates[0] = dateEl.value || _sheetDates[0] || '';
    dateEl.closest('.form-group').classList.toggle('d-none', !single);
    document.querySelectorAll('#photo-sheet-plates .photo-sheet__date').forEach(function(c, i) {
      c.classList.toggle('d-none', single);
      if (_sheetDates[i] !== undefined && _sheetDates[i] !== '') c.textContent = '撮影 ' + _sheetDates[i].replace(/-/g, '.');
    });
    if (single && !was) {
      dateEl.value = _sheetDates[0] || '';
      hint.textContent = _sheetDates[0] ? '写真に記録された日付です' : '写真に日付がありません。わかれば入れてください';
    }
  }
  function composeMode(dlg, on) {
    // what plants.js left on the sheet last time (its title and button words) goes first, so the title below is right
    if (window.aoPlants && window.aoPlants.clearSheet) { try { window.aoPlants.clearSheet(); } catch (e) { console.warn(e); } }
    // a button left waiting by the last sheet starts ready (plants.js or the one form sets it again as needed)
    var sendB = document.getElementById('photo-sheet-send'); if (sendB) sendB.disabled = false;
    dlg.classList.toggle('photo-sheet--reg', on);
    dlg.classList.toggle('photo-sheet--edit', !!(on && _edit));
    dlg.classList.toggle('sheet-dialog--full', on);
    dlg.classList.remove('is-named', 'is-asking', 'is-tuning-any');
    detailBtn(dlg, on && !_edit);
    setDetail(false);
    var reg = document.getElementById('plant-reg'); if (reg) reg.hidden = !on;
    // 個体名 and ルーツ (plants.js) belong to one form: empty when it opens, gone for the usual sheet
    ['pl-indiv', 'pl-roots', 'pl-quick-origin'].forEach(function(id) {
      var n = document.getElementById(id); if (!n) return;
      if (!on) { n.remove(); return; }
      n.querySelectorAll('input, textarea, select').forEach(function(x) { x.value = ''; });
    });
    var add = document.getElementById('photo-sheet-add');
    if (on && !add) {
      // ＋ 写真を追加 under the photos, and the reason the button waits, above the buttons
      add = document.createElement('div'); add.id = 'photo-sheet-add'; add.className = 'photo-sheet__add';
      // gap review 12-20 (11): the new look's words in English too
      var enA = (typeof currentLang !== 'undefined' && currentLang === 'en');
      add.innerHTML = '<button type="button" class="photo-sheet__addbtn" id="photo-sheet-addbtn">' + (enA ? '+ Add photos' : '＋ 写真を追加') + '</button><p class="form-hint photo-sheet__addhint" id="photo-sheet-addhint"></p>'
        + '<input type="file" id="photo-sheet-addin" accept="image/jpeg,image/png,image/webp" multiple class="d-none" aria-label="' + (enA ? 'Choose photos' : '写真を選ぶ') + '">';
      var plates = document.getElementById('photo-sheet-plates');
      plates.parentNode.insertBefore(add, plates.nextSibling);
      var strip = document.createElement('div'); strip.id = 'photo-sheet-strip'; strip.className = 'photo-sheet__strip'; strip.hidden = true;
      // the tiles and the part of the open photo stay at the top while its photo and its fields scroll under them, as far
      // as the end of the photos (12-26: the parts right under the small photos)
      var wrap = document.createElement('div'); wrap.id = 'photo-sheet-photos'; wrap.className = 'photo-sheet__photos';
      plates.parentNode.insertBefore(wrap, plates);
      wrap.innerHTML = '<div class="ph-pin" id="photo-sheet-pin">' + (window.aoPhotoParts ? window.aoPhotoParts.picker() : '') + '</div>' + (window.aoPhotoParts ? window.aoPhotoParts.hint() : '');
      wrap.firstChild.insertBefore(strip, wrap.firstChild.firstChild);
      wrap.appendChild(plates);
      if (window.aoPhotoParts) window.aoPhotoParts.bindPicker(wrap, { items: function() { return Array.prototype.slice.call(plates.children); }, open: openOne,
        go: function(fg) { openFig(fg, true); window.aoPhotoParts.centre(strip, strip.querySelector('.is-on')); } });
      plates.addEventListener('ao:part', function() { if (_compose) drawStrip(); });   // the part chosen shows on its tile
      strip.addEventListener('click', function(ev) {
        var t = ev.target.closest && ev.target.closest('[data-ps-tile]');
        if (!t) return;
        var fig = plates.children[+t.getAttribute('data-ps-tile')];
        if (fig && fig.classList.contains('is-shut')) openFig(fig);   // the open one tapped again stays open (owner 12-21)
      });
      if (typeof MutationObserver === 'function') new MutationObserver(function() { drawStrip(); }).observe(plates, { childList: true });
      // the chooser opens from the tap itself (iPhone opens it from a tap only)
      document.getElementById('photo-sheet-addbtn').addEventListener('click', function() { var inp = document.getElementById('photo-sheet-addin'); inp.value = ''; inp.click(); });
      document.getElementById('photo-sheet-addin').addEventListener('change', function() { var fs = Array.prototype.slice.call(this.files || []); this.value = ''; composeAdd(fs); });
      plates.addEventListener('click', function(ev) {
        var tb = ev.target.closest && ev.target.closest('.photo-sheet__tune');
        if (tb && _compose) { tuneFig(tb.closest('figure')); return; }
        var sh = ev.target.closest && ev.target.closest('[data-ps="shut"]');
        if (sh && _compose) { openFig(null); return; }
        var x = ev.target.closest && ev.target.closest('.photo-sheet__x');
        if (!x || !_compose) return;
        var fig = x.closest('figure');
        composeRemove(Array.prototype.indexOf.call(plates.children, fig));
      });
      // both live in the footer that stays on screen: why the button waits, and the question before closing
      var acts = dlg.querySelector('.dialog-actions');
      // each photo's own date: one typed by hand says so
      plates.addEventListener('input', function(ev) {
        var di = ev.target.closest && ev.target.closest('[data-ps="date"]');
        if (!di || !_compose) return;
        var fg = di.closest('figure'), i = Array.prototype.indexOf.call(plates.children, fg);
        di.dataset.touched = '1';
        if (i >= 0) _sheetDates[i] = di.value;
        var dh = fg.querySelector('[data-ps="datehint"]');
        if (dh) dh.textContent = di.value && di.value === di.dataset.exif ? '写真に記録された日付です' : di.value ? '手で入れた日付です' : '日付なし';
      });
      var why = document.createElement('p'); why.id = 'photo-sheet-why'; why.className = 'photo-sheet__why'; why.setAttribute('aria-live', 'polite');
      acts.insertBefore(why, acts.firstChild);
      var ask = document.createElement('div'); ask.id = 'photo-sheet-ask'; ask.className = 'photo-sheet__ask'; ask.hidden = true; ask.setAttribute('role', 'group'); ask.setAttribute('aria-labelledby', 'photo-sheet-ask-t');
      ask.innerHTML = '<p id="photo-sheet-ask-t">入力した内容と写真を消して閉じますか？</p><div class="photo-sheet__askrow"><button type="button" class="btn btn--primary btn--sm" id="photo-sheet-ask-no">続ける</button><button type="button" class="btn btn--secondary btn--sm" id="photo-sheet-ask-yes">閉じる</button></div>';
      acts.appendChild(ask);
      // the photos' own heading (the one form has the name above them)
      var sec = document.createElement('p'); sec.id = 'photo-sheet-sec'; sec.className = 'photo-sheet__sec'; sec.innerHTML = (typeof currentLang !== 'undefined' && currentLang === 'en') ? '2. Photos<small>1–' + REG_MAX + '</small>' : '② 写真<small>1〜' + REG_MAX + ' 枚</small>';
      var first = dlg.querySelector('.photo-sheet__hint-short') || plates;
      first.parentNode.insertBefore(sec, first);
      document.getElementById('photo-sheet-ask-no').addEventListener('click', function() { showAsk(false); var c0 = document.getElementById('photo-sheet-cancel'); if (c0) { try { c0.focus({ preventScroll: true }); } catch (e) { c0.focus(); } } });
      document.getElementById('photo-sheet-ask-yes').addEventListener('click', function() { var go = _askThen; showAsk(false); dlg.close(); if (go) go(); });
    }
    if (add) add.hidden = !on;
    drawStrip();
    var why2 = document.getElementById('photo-sheet-why'); if (why2) why2.hidden = !on;
    var sec2 = document.getElementById('photo-sheet-sec'); if (sec2) { sec2.hidden = !on; sec2.innerHTML = enUi() ? (_edit ? '2. Photos' : '2. Photos<small>1–' + REG_MAX + '</small>') : (_edit ? '② 写真' : '② 写真<small>1〜' + REG_MAX + ' 枚</small>'); }
    var askT = document.getElementById('photo-sheet-ask-t'); if (askT) askT.textContent = _edit ? (enUi() ? 'Close without saving the changes?' : '変えた内容を保存せずに閉じますか？') : '入力した内容と写真を消して閉じますか？';
    var more2 = document.getElementById('photo-sheet-more'); if (more2) { more2.hidden = !on; more2.setAttribute('aria-expanded', 'false'); }
    dlg.classList.remove('is-more');
    showAsk(false);
    var ttl = document.getElementById('photo-sheet-title');
    if (ttl) {
      if (on) { if (!ttl.dataset.regTitle) ttl.dataset.regTitle = ttl.textContent; ttl.textContent = _edit ? (enUi() ? 'Edit plant' : '株を編集') : '株を追加'; }
      else if (ttl.dataset.regTitle) { ttl.textContent = ttl.dataset.regTitle; delete ttl.dataset.regTitle; }
    }
    // the button before a name is chosen (plants.js then says この内容で追加 or 写真を追加する)
    if (sendB) {
      if (on) { if (!sendB.dataset.regLabel) sendB.dataset.regLabel = sendB.textContent; sendB.textContent = _edit ? (enUi() ? 'Save' : '保存する') : 'この内容で追加'; }
      else if (sendB.dataset.regLabel) { sendB.textContent = sendB.dataset.regLabel; delete sendB.dataset.regLabel; }
    }
  }
  // owner 12-27 「全てを的確にすると項目が増えて離脱が増える」: 株を追加 starts with the name and the photos; everything optional
  // (撮影日, 一言, ルーツ, links, 由来, Instagram) is under 「くわしく書く」, in its usual place
  function detailBtn(dlg, on) {
    var w = document.getElementById('photo-sheet-detail');
    if (!w && on) {
      w = document.createElement('p'); w.id = 'photo-sheet-detail'; w.className = 'photo-sheet__detail';
      w.innerHTML = '<button type="button" class="preg-link" aria-expanded="false"></button>';
      var note = document.getElementById('photo-sheet-note');
      note.parentNode.insertBefore(w, note.nextSibling);
      // opened: from the top, where the first of the added fields is
      w.firstChild.addEventListener('click', function() { var open = dlg.classList.contains('is-brief'); setDetail(open); if (open) dlg.scrollTop = 0; });
    }
    if (w) w.hidden = !on;
  }
  function setDetail(open) {
    var dlg = document.getElementById('photo-sheet'), w = document.getElementById('photo-sheet-detail'), brief = !!(w && !w.hidden && !open);
    dlg.classList.toggle('is-brief', brief);
    if (!w) return;
    var b = w.firstChild;
    b.textContent = brief ? (enUi() ? 'Write more (optional) ›' : 'くわしく書く（任意）›') : (enUi() ? 'Fewer fields' : '任意の項目を閉じる');
    b.setAttribute('aria-expanded', String(!brief));
  }
  var _askThen = null;
  function showAsk(on, then) {
    var ask = document.getElementById('photo-sheet-ask'), dlg = document.getElementById('photo-sheet');
    if (!ask) return;
    _askThen = on ? (then || null) : null;
    ask.hidden = !on;
    dlg.classList.toggle('is-asking', !!on);
    if (on) { var no = document.getElementById('photo-sheet-ask-no'); if (no) no.focus(); }
  }
  function composeDirty() {
    // 編集: photos added, or a field changed (plants.js)
    if (_edit) return !!(_sheetFiles.length || (window.aoPlants && window.aoPlants.editDirty && window.aoPlants.editDirty()));
    var v = function(id) { var el = document.getElementById(id); return !!(el && el.value.trim()); };
    return !!(_sheetName || _sheetFiles.length || v('photo-sheet-caption') || v('photo-sheet-link') || v('pl-quick-nick') || v('pl-quick-roots') || v('pl-quick-link') || v('pl-quick-year') || v('pl-quick-month') || v('pl-quick-origin-body') || v('pl-quick-origin-src'));
  }
  // close the form, or (with something in it) ask first; then: what to do after closing (a link out of the form)
  function askClose(then) {
    var dlg = document.getElementById('photo-sheet');
    if (!composeDirty()) { dlg.close(); if (then) then(); return; }
    showAsk(true, then);
  }
  function composeAdd(list) {
    list = (list || []).filter(function(f) { return validateFile(f); });
    if (!list.length) return;
    var room = REG_MAX - _sheetFiles.length;
    if (list.length > room) { showToast('一度に載せられるのは ' + REG_MAX + ' 枚までです'); list = list.slice(0, Math.max(0, room)); }
    var firstNew = null;
    list.forEach(function(f) { _sheetFiles.push(f); _sheetDates.push(''); var fg = addPlate(f, true); if (!firstNew) firstNew = fg; readDate(f); });
    syncDates();
    if (firstNew && !document.querySelector('#photo-sheet-plates figure.framer-fig:not(.is-shut)')) openFig(firstNew, true);
    if (window.aoPlants && window.aoPlants.sheetPhotos) window.aoPlants.sheetPhotos();
    syncCompose();
    if (typeof gtag === 'function') gtag('event', 'plant_register_photos', { count: _sheetFiles.length });
  }
  // the one form's photos (12-21, as 編集 shows its own): small tiles in a row to swipe; one tapped opens large under
  // them with its date, 一言, 位置を直す, 図鑑の写真にも使う and ×
  function thumbOf(f) {
    if (!f) return '';
    if (!f._aoThumb) { try { f._aoThumb = URL.createObjectURL(f); } catch (e) { f._aoThumb = ''; } }
    return f._aoThumb;
  }
  function openOne() { return document.querySelector('#photo-sheet-plates > figure.framer-fig:not(.is-shut)'); }
  function drawStrip() {
    var strip = document.getElementById('photo-sheet-strip'), plates = document.getElementById('photo-sheet-plates');
    if (!strip || !plates) return;
    var figs = Array.prototype.slice.call(plates.children), n = figs.length;
    strip.hidden = !_compose || !n;
    var pin = document.getElementById('photo-sheet-pin');
    if (pin) { pin.hidden = strip.hidden; pin.classList.toggle('is-one', n < 2); if (window.aoPhotoParts) window.aoPhotoParts.showPicker(pin.parentNode, strip.hidden ? null : openOne()); }
    if (strip.hidden) { strip.innerHTML = ''; return; }
    var en = enUi();
    strip.innerHTML = figs.map(function(fg, i) {
      var on = !fg.classList.contains('is-shut'), part = window.aoPhotoParts ? window.aoPhotoParts.valueIn(fg) : '';
      return '<button type="button" class="photo-sheet__tile' + (on ? ' is-on' : '') + '" data-ps-tile="' + i + '" aria-pressed="' + on + '" aria-label="' + (en ? 'Photo ' + (i + 1) + ' of ' + n : '写真 ' + (i + 1) + '／' + n) + (part ? ' ' + window.aoPhotoParts.text(part) : '') + '">'
        + '<span class="photo-sheet__tile-ph"><img alt="" src="' + thumbOf(_sheetFiles[i]) + '">' + (_edit ? '<span class="photo-sheet__tile-new">' + (en ? 'New' : '追加') + '</span>' : '') + '<span class="photo-sheet__tile-n">' + (i + 1) + '/' + n + '</span></span>' + (part ? window.aoPhotoParts.label(part, 'photo-sheet__tile-part') : '<span class="photo-sheet__tile-part"></span>') + '</button>';
    }).join('');
  }
  function openFig(fig, quiet) {
    var plates = document.getElementById('photo-sheet-plates');
    if (!plates) return;
    Array.prototype.forEach.call(plates.children, function(f) {
      var on = f === fig;
      if (!on && f.classList.contains('is-tuning')) tuneFig(f);
      f.classList.toggle('is-shut', !on);
    });
    drawStrip();
    if (!fig || quiet) return;
    var strip = document.getElementById('photo-sheet-strip'), i = Array.prototype.indexOf.call(plates.children, fig);
    var tile = strip && strip.querySelector('[data-ps-tile="' + i + '"]');
    if (strip && tile) { var l = tile.offsetLeft - strip.offsetLeft, w = strip.clientWidth; if (l < strip.scrollLeft || l + tile.offsetWidth > strip.scrollLeft + w) strip.scrollLeft = Math.max(0, l - (w - tile.offsetWidth) / 2); }
    try { fig.scrollIntoView({ block: 'nearest', behavior: 'smooth' }); } catch (e) { fig.scrollIntoView(false); }
  }
  // one photo open at a time to move and size it; the rest stay tiles
  function tuneFig(fig) {
    if (!fig) return;
    var open = !fig.classList.contains('is-tuning');
    document.querySelectorAll('#photo-sheet-plates figure.is-tuning').forEach(function(f) {
      f.classList.remove('is-tuning');
      var b = f.querySelector('.photo-sheet__tune'); if (b) { b.textContent = enUi() ? 'Edit' : '編集'; b.setAttribute('aria-expanded', 'false'); }
    });
    document.getElementById('photo-sheet').classList.toggle('is-tuning-any', open);
    if (!open) return;
    fig.classList.add('is-tuning');
    var t = fig.querySelector('.photo-sheet__tune'); if (t) { t.textContent = enUi() ? 'Done' : '完了'; t.setAttribute('aria-expanded', 'true'); }
    try { fig.scrollIntoView({ block: 'nearest' }); } catch (e) { /* old browsers */ }
  }
  function composeRemove(i) {
    if (i < 0 || i >= _sheetFiles.length) return;
    var plates = document.getElementById('photo-sheet-plates');
    var fig = plates.children[i];
    _sheetFiles.splice(i, 1); _sheetDates.splice(i, 1); _sheetFrames.splice(i, 1);
    if (fig) fig.remove();
    syncDates();
    if (window.aoPlants && window.aoPlants.sheetPhotos) window.aoPlants.sheetPhotos();
    syncCompose();
    var nx = plates.children[i] || plates.children[i - 1];
    var tgt = (nx && nx.querySelector('.photo-sheet__x')) || document.getElementById('photo-sheet-addbtn');
    if (tgt) { try { tgt.focus({ preventScroll: true }); } catch (e) { tgt.focus(); } }
  }
  // the button waits for a name and a photo (and for the plants list: hold 'plants'), and says why
  function syncCompose() {
    var dlg = document.getElementById('photo-sheet'), send = document.getElementById('photo-sheet-send');
    var held = Object.keys(_holds).some(function(k) { return _holds[k]; });
    if (!_compose) { if (send) send.disabled = held; return; }
    if (_edit) { syncEdit(dlg, send, held); return; }
    dlg.classList.toggle('is-named', !!_sheetName);
    dlg.classList.toggle('no-photos', !_sheetFiles.length);
    var add = document.getElementById('photo-sheet-addbtn'); if (add) add.hidden = _sheetFiles.length >= REG_MAX;
    var full = _sheetFiles.length >= REG_MAX, ah = document.getElementById('photo-sheet-addhint');
    dlg.classList.toggle('is-full', full);
    if (ah) ah.textContent = full ? '写真は ' + REG_MAX + ' 枚までです（いま ' + _sheetFiles.length + ' 枚）' : '';
    // what is still missing, said once and kindly (Fable 12-19)
    var noName = !_sheetName, noPhoto = !_sheetFiles.length;
    var w = document.getElementById('photo-sheet-why');
    // SPEC 3-10: one line in one place; once both are in, 「こう登録します」 (plants.js #pl-final) takes it
    var enW = (typeof currentLang !== 'undefined' && currentLang === 'en');
    if (w) w.textContent = noName && noPhoto ? (enW ? 'Still needed: a name and one photo' : 'あとは名前と写真 1 枚') : noPhoto ? (enW ? 'Still needed: one photo' : 'あとは写真 1 枚') : noName ? (enW ? 'Still needed: a name' : 'あとは名前') : '';
    if (send) send.disabled = held || noName || noPhoto;
  }
  function enUi() { return typeof currentLang !== 'undefined' && currentLang === 'en'; }
  // 編集: the name is the plant's and photos are not needed; 「自分で撮った写真です」 and its note only once photos are added
  function syncEdit(dlg, send, held) {
    var n = _sheetFiles.length, full = n >= REG_MAX;
    dlg.classList.add('is-named');
    dlg.classList.toggle('no-photos', !n);
    dlg.classList.toggle('is-full', full);
    var add = document.getElementById('photo-sheet-addbtn'); if (add) add.hidden = full;
    var ah = document.getElementById('photo-sheet-addhint'); if (ah) ah.textContent = full ? '写真は ' + REG_MAX + ' 枚までです（いま ' + n + ' 枚）' : '';
    var w = document.getElementById('photo-sheet-why'); if (w) w.textContent = '';
    var own = document.getElementById('photo-sheet-own-row'); if (own) own.classList.toggle('d-none', !(dlg._ownNeed && n));
    var note = document.getElementById('photo-sheet-note'); if (note) note.classList.toggle('d-none', !n);
    if (send) send.disabled = held;
  }
  // 保存する while the form edits a plant: the photos added in ② are checked here (as 株を追加 checks them) and handed
  // to plants.js, which saves the plant first and sends them after (framed as they were placed)
  function sendEdit() {
    var today = todayStr(), bad = null, dates = [], notes = [];
    document.querySelectorAll('#photo-sheet-plates > figure').forEach(function(fg) {
      var dI = fg.querySelector('[data-ps="date"]'), cI = fg.querySelector('[data-ps="cap"]');
      var dv = dI ? dI.value : '';
      if (dv && dv > today && !bad) bad = { el: dI, msg: '撮影日が先の日付になっています' };
      dates.push(dv); notes.push(cI ? cI.value.trim() : '');
    });
    if (bad) { if (bad.el) bad.el.focus(); showToast(bad.msg, true); return; }
    var files = _sheetFiles.slice(), frames = _sheetFrames.slice(), parts = sheetParts();
    var ownRow = document.getElementById('photo-sheet-own-row'), ownChk = document.getElementById('photo-sheet-own');
    var asking = !!(files.length && ownRow && !ownRow.classList.contains('d-none'));
    if (asking && ownChk && !ownChk.checked) { showToast('自分で撮った写真かどうか、確かめてください', true); return; }
    var u = window._currentUser || {};
    var photos = files.length ? function() {
      if (asking) { try { localStorage.setItem('ao-photo-own-ok', '1'); } catch (er) {} }
      return Promise.all(files.map(function(f, i) { return exportFramed(frames[i], f); })).then(function(l) { return l; }, function() { return files; }).then(function(list) {
        return { files: list, dates: dates, parts: parts, notes: notes, note: '', link: '',
          captions: dates.map(function(d, i) { return [d ? '撮影 ' + d.replace(/-/g, '.') : '', notes[i]].filter(Boolean).join(' · '); }),
          extra: { credit: (window._profileCache && window._profileCache[u.id]) || '', specimen_kind: 'unknown' } };
      });
    } : null;
    if (window.aoPlants && window.aoPlants.saveEdit) window.aoPlants.saveEdit(photos);
  }
  window.aoPhotoSheet = {
    composing: function() { return _compose; },
    // 編集 (plants.js prepareEdit): the same form; finish() closes it once saved (Back's 「続ける」 has nothing to bring back)
    editing: function() { return _compose && _edit; },
    finish: function() { var d = document.getElementById('photo-sheet'); _compose = false; _edit = false; if (d && d.open) d.close(); },
    count: function() { return _sheetFiles.length; },
    dirty: composeDirty,
    askClose: askClose,
    // a folded field that has to be put right opens the rest (plants.js bad)
    detail: function(open) { if (_compose && !_edit) setDetail(!!open); },
    hold: function(key, on) { _holds[key] = !!on; syncCompose(); },
    // the photos in the sheet now, and photos put into the one form (photos picked before the form opened, 12-21)
    files: function() { return _sheetFiles.slice(); },
    addFiles: function(list) { if (_compose) composeAdd(list); },
    // the name chosen in the one form ('' = none yet): plants.js prepares which plant, as the sheet did when it opened
    setName: function(name, opts) {
      if (!_compose || _edit) return;
      _sheetName = name || '';
      var shown = _sheetName.replace(/ \[Seedling\]$/, '');
      document.getElementById('photo-sheet-name').innerHTML = typeof italicizeSciNames === 'function' ? italicizeSciNames(escHtml(shown)) : escHtml(shown);
      var e = (typeof cultivarData !== 'undefined' && (cultivarData[_sheetName] || cultivarData[shown])) || {};
      var kindBox = document.getElementById('photo-sheet-kind');
      if (kindBox) kindBox.classList.toggle('d-none', !_sheetName || !(e._type === 'clone' || e._type === 'hybrid'));
      notePlaceholder();
      _holds = {};
      if (window.aoPlants) {
        try { if (_sheetName) window.aoPlants.prepareSheet(_sheetName, _sheetFiles, opts || null); else if (window.aoPlants.clearSheet) window.aoPlants.clearSheet(); } catch (er) { console.warn(er); }
      }
      syncCompose();
    }
  };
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
     frame is black, and that is what is uploaded.
     12-08 (owner): the photo is seen past the frame too, darkened, so what goes in and what is cut off shows while
     it is moved; 「左右に合わせる」「上下に合わせる」 fit the photo's width or height to the frame (black where it
     falls short). The photo is drawn at its shown size (no scale() on a photo thousands of pixels wide), and the
     frame is measured again whenever the stage changes size, so its edges are always where they are seen. ---- */
  var FRAME_W = 3, FRAME_H = 4, FRAME_OUT_W = 1500, FRAME_OUT_H = 2000, FRAME_MAX_W = 264, FRAME_PAD_Y = 36;
  function makeFramer(fig, file) {
    fig.className = 'framer-fig';
    var box = document.createElement('div'); box.className = 'framer';
    var under = document.createElement('div'); under.className = 'framer__under';   // black: what the frame saves where the photo is not
    var img = document.createElement('img'); img.alt = ''; img.draggable = false;
    var win = document.createElement('div'); win.className = 'framer__window'; win.setAttribute('aria-hidden', 'true');
    box.appendChild(under); box.appendChild(img); box.appendChild(win);
    // the dark around the frame: four plain boxes on their own layer. The window's wide box-shadow went light on iPhone
    // once the photo was zoomed past a size (owner 12-21 「拡大すると途中から明るくなり」)
    var shades = ['t', 'b', 'l', 'r'].map(function(k) { var s = document.createElement('div'); s.className = 'framer__shade'; s.setAttribute('aria-hidden', 'true'); box.appendChild(s); return s; });
    if (shades.length) box.classList.add('has-shade');
    var tools = document.createElement('div'); tools.className = 'framer__tools';
    tools.innerHTML = '<button type="button" data-fit="width" aria-pressed="false">左右に合わせる</button><button type="button" data-fit="height" aria-pressed="false">上下に合わせる</button>'
      + '<label class="framer__zoom"><span>大きさ</span><input type="range" min="0" max="100" step="1" value="0"></label>';
    fig.appendChild(box); fig.appendChild(tools);
    var range = tools.querySelector('input'), btns = tools.querySelectorAll('[data-fit]');
    // x, y: where the photo's top-left sits, from the frame's top-left. W, H: the frame. fx, fy: the frame in the stage
    var st = { img: img, s: 1, x: 0, y: 0, W: 0, H: 0, fx: 0, fy: 0, iw: 1, ih: 1, min: 1, cover: 1, max: 1, ready: false, touched: false };
    function nw() { return st.iw; } function nh() { return st.ih; }
    // the photo's size as it is drawn (after the camera's turn, EXIF); the browser's own figure when the two disagree
    function natural() {
      var w = img.naturalWidth || 1, h = img.naturalHeight || 1;
      var lw = img.offsetWidth, lh = img.offsetHeight;
      if (lw > 1 && lh > 1 && Math.abs(lw / lh - h / w) < 0.01 && Math.abs(lw / lh - w / h) > 0.01) { var t = w; w = h; h = t; }
      st.iw = w; st.ih = h;
    }
    function measure() {
      var bw = box.clientWidth;
      if (!bw) return false;
      var fw = Math.floor(Math.min(FRAME_MAX_W, bw * 0.74) / FRAME_W) * FRAME_W, fh = fw * FRAME_H / FRAME_W;
      var bh = fh + FRAME_PAD_Y * 2;
      if (Math.abs(box.clientHeight - bh) > 0.5) box.style.height = bh + 'px';
      var oldW = st.W;
      st.W = fw; st.H = fh; st.fx = Math.round((bw - fw) / 2); st.fy = FRAME_PAD_Y;
      under.style.cssText = win.style.cssText = 'left:' + st.fx + 'px;top:' + st.fy + 'px;width:' + fw + 'px;height:' + fh + 'px';
      var px = function(l, t, w, h) { return 'left:' + l + 'px;top:' + t + 'px;width:' + Math.max(0, w) + 'px;height:' + Math.max(0, h) + 'px'; };
      if (shades.length) {
        shades[0].style.cssText = px(0, 0, bw, st.fy);
        shades[1].style.cssText = px(0, st.fy + fh, bw, bh - st.fy - fh);
        shades[2].style.cssText = px(0, st.fy, st.fx, fh);
        shades[3].style.cssText = px(st.fx + fw, st.fy, bw - st.fx - fw, fh);
      }
      st.min = Math.min(st.W / nw(), st.H / nh()); st.cover = Math.max(st.W / nw(), st.H / nh()); st.max = st.cover * 4;
      if (oldW && oldW !== fw) { var k = fw / oldW; st.s *= k; st.x *= k; st.y *= k; }   // the same picture in a resized frame
      return true;
    }
    // along each side: a photo wider than the frame covers it; a narrower one stays inside it (black on the rest)
    function clampAxis(v, size, frame) {
      return size >= frame - 0.5 ? Math.min(0, Math.max(frame - size, v)) : Math.max(0, Math.min(frame - size, v));
    }
    function clamp() {
      st.s = Math.min(st.max, Math.max(st.min, st.s));
      st.x = clampAxis(st.x, nw() * st.s, st.W); st.y = clampAxis(st.y, nh() * st.s, st.H);
    }
    function near(a, b) { return Math.abs(a - b) <= Math.max(1e-4, b * 1e-3); }
    function draw() {
      clamp();
      img.style.width = (nw() * st.s) + 'px'; img.style.height = (nh() * st.s) + 'px';
      img.style.transform = 'translate(' + (st.fx + st.x) + 'px,' + (st.fy + st.y) + 'px)';
      range.value = String(st.max > st.min ? Math.round(100 * Math.log(st.s / st.min) / Math.log(st.max / st.min)) : 0);
      btns[0].setAttribute('aria-pressed', near(st.s, st.W / nw()) ? 'true' : 'false');
      btns[1].setAttribute('aria-pressed', near(st.s, st.H / nh()) ? 'true' : 'false');
    }
    function zoomTo(s, cx, cy) {   // the point (cx, cy) of the frame stays where it is
      s = Math.min(st.max, Math.max(st.min, s));
      var k = s / st.s;
      st.x = cx - (cx - st.x) * k; st.y = cy - (cy - st.y) * k; st.s = s;
      draw();
    }
    function fit(mode) {
      st.s = mode === 'width' ? st.W / nw() : mode === 'height' ? st.H / nh() : mode === 'contain' ? st.min : st.cover;
      st.x = (st.W - nw() * st.s) / 2; st.y = (st.H - nh() * st.s) / 2;
      draw();
    }
    function start() {
      if (st.ready || !img.naturalWidth) return;
      natural();
      if (!measure()) return;
      st.ready = true; fit('cover');
    }
    img.onload = function() { URL.revokeObjectURL(img.src); start(); if (!st.ready) setTimeout(start, 120); };
    img.onerror = function() { try { URL.revokeObjectURL(img.src); } catch (e) {} };   // 12-15: a photo that cannot be read lets its address go too
    img.src = URL.createObjectURL(file);
    st.start = start;
    st.draw = draw;   // 12-20: the parent photo's frame (plants.js) puts the frame back where it was left
    if (typeof ResizeObserver === 'function') new ResizeObserver(function() { if (st.ready && measure()) draw(); else start(); }).observe(box);
    btns.forEach(function(b) { b.addEventListener('click', function() { if (!st.ready) return; st.touched = true; fit(b.getAttribute('data-fit')); }); });
    range.addEventListener('input', function() {
      if (!st.ready) return;
      st.touched = true;
      zoomTo(st.min * Math.pow(st.max / st.min, range.value / 100), st.W / 2, st.H / 2);
    });
    // one finger moves, two fingers change the size (anywhere on the stage, inside the frame or out)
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
      e.preventDefault();
      var n = ids().length;
      if (n === 1) { st.x += e.clientX - p.x; st.y += e.clientY - p.y; st.touched = true; draw(); }
      pts[e.pointerId] = { x: e.clientX, y: e.clientY };
      if (n === 2) {
        var a = pts[ids()[0]], b = pts[ids()[1]], d = Math.hypot(a.x - b.x, a.y - b.y), r = box.getBoundingClientRect();
        if (lastDist > 0 && d > 0) { st.touched = true; zoomTo(st.s * d / lastDist, (a.x + b.x) / 2 - r.left - st.fx, (a.y + b.y) / 2 - r.top - st.fy); }
        lastDist = d;
      }
    });
    ['pointerup', 'pointercancel', 'lostpointercapture'].forEach(function(ev) { box.addEventListener(ev, function(e) { delete pts[e.pointerId]; lastDist = 0; }); });
    // iPhone: a finger on the stage never scrolls the sheet instead of moving the photo
    box.addEventListener('touchmove', function(e) { if (st.ready) e.preventDefault(); }, { passive: false });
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
        ctx.drawImage(st.img, st.x * k, st.y * k, st.iw * st.s * k, st.ih * st.s * k);
        c.toBlob(function(b) {
          c.width = 0; c.height = 0;   // 12-15: the canvas's pixels go once the JPEG is made
          if (!b) { resolve(file); return; }
          resolve(new File([b], String(file.name || 'photo').replace(/\.\w+$/, '') + '.jpg', { type: 'image/jpeg' }));
        }, 'image/jpeg', 0.92);
      } catch (e) { resolve(file); }
    });
  }
  window._aoFrame = { make: makeFramer, out: exportFramed, ratio: [FRAME_W, FRAME_H] };   // for the checks
  // 12-20 (owner): the seedling form's parent photos get the same frame, in a sheet of their own (plants.js, new look)
  window.aoMakeFramer = makeFramer;
  window.aoExportFramed = exportFramed;
  function sendPhotos(cultivarName, files, captions, link, extra, parts) {
    parts = (parts || []).slice();
    var faced = false;   // one of them already stands as the face in the lists
    var total = files.length, done = 0, places = null;
    captions = captions.slice();
    // the photos being sent show at once in the gallery, marked 送信中 (T128); the redraw after sending replaces them
    var gal = document.getElementById('gallery-upload'), pending = [];
    var onPage = (function() { var h = document.querySelector('#page-cultivar h1'); return h && h1Key(h).replace(' [Seedling]', '') === String(cultivarName).replace(' [Seedling]', ''); })();
    // shown in front, where they will be once sent (12-02)
    var firstShown = gal && gal.parentNode.querySelector('.gallery__item');
    var pendingUrls = [];
    if (gal && onPage) files.forEach(function(f) {
      var u = URL.createObjectURL(f); pendingUrls.push(u);
      var it = createGalleryItem(u, { caption: '送信中…', status: true });
      it.classList.add('gallery__item--sending'); it.removeAttribute('data-user-upload');
      gal.parentNode.insertBefore(it, firstShown || gal); pending.push(it);
    });
    // the 送信中 previews go, and so do the addresses made for them (12-15)
    var clearPending = function() {
      pending.forEach(function(it) { it.remove(); }); pending = [];
      pendingUrls.forEach(function(u) { try { URL.revokeObjectURL(u); } catch (e) {} }); pendingUrls = [];
    };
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
      // the photos go in front of the plant's photos of the same part, in the order they were picked (12-02, 12-29)
      while (parts.length < files.length) parts.push('');
      (places === null ? photoOrders(cultivarName, files.length).then(function(l) { places = l; return l; }) : Promise.resolve(places))
      .then(function(l) { return uploadToSupabase(files[0], cultivarName, captions[0] || '', link, l[done], Object.assign({}, extra || {}, { part: parts[0] || '' })); }).then(function(row) {
        // the lists show it at once when it now comes first on the plant's page (12-02)
        if (takeFace(cultivarName, row, faced)) faced = true;
        files.shift(); captions.shift(); parts.shift(); done++;
        trackEvent('gallery_upload', { cultivar_name: cultivarName, via: 'sheet' });
        next();
      }).catch(function(err) {
        if (sending) sending.remove();
        clearPending();
        console.warn('Photo upload failed:', err);
        if (done && typeof renderGalleryForCultivar === 'function') renderGalleryForCultivar(cultivarName);
        showToast((done ? done + ' 枚は載りました。残りの ' + files.length + ' 枚を' : '写真を') + '送れませんでした', true, { sticky: true, action: { label: 'もう一度', fn: function() { sendPhotos(cultivarName, files, captions, link, extra, parts); } } });
      });
    })();
  }

  // the uploaders of these photos: their names and Instagram
  function photoPeople(images) {
    var ids = images.map(function(i) { return i.user_id; }).filter(function(u, k, a) { return u && a.indexOf(u) === k; }).sort();
    if (!ids.length) return Promise.resolve({ data: [] });
    return window.aoShare('people:' + ids.join(), function() { return getSupabase().from('profiles').select('id, display_name, sns_instagram').in('id', ids).then(function(r) { return r; }); });
  }
  function fetchImagesFromSupabase(cultivarName) {
    var sb = getSupabase();
    if (!sb) return Promise.reject('No Supabase');
    return window.aoShare('photos:' + cultivarName, function() { return sb.from('cultivar_images')
      .select('*')
      .eq('cultivar_name', cultivarName)
      .is('off_archive_at', null)   // 「図鑑から外す」 (12-27): its owner and the admin can read it, the page leaves it out
      // a photo added later goes first (12-02): it gets a smaller display_order when it is sent, and among
      // photos with the same number the newer one comes first; the part comes before both (12-29, photo-parts.js sort)
      .order('display_order', { ascending: true })
      .order('created_at', { ascending: false }).then(function(r) { return r; }); })
      .then(function(res) {
        if (res.error) throw res.error;
        if (document.getElementById('static-entry')) photoPeople(res.data || []);   // asked now, used when the page is drawn
        // ブロック (12-22): photos by a person hidden from me are left out
        return window.aoPhotoParts.sort(res.data).filter(function(img) { return !(window.aoBlocks && window.aoBlocks.hides(img.user_id)); });
      });
  }

  // one's own 図鑑 photo: the row first (so a refusal leaves nothing half gone), then its file. A plant page that
  // carries the photo loses it with the row (plant_photos.image_id on delete cascade)
  window.aoDeleteMyPhoto = function(imageId, storagePath) {
    var sb = getSupabase();
    if (!sb) return Promise.reject(new Error('no client'));
    return sb.from('cultivar_images').delete().eq('id', imageId).select('id').then(function(r) {
      if (r.error) throw r.error;
      if (!r.data || !r.data.length) throw new Error('not allowed');
      if (!storagePath) return;
      var pv = /^pv:/.test(storagePath);
      return sb.storage.from(pv ? 'private-images' : BUCKET_NAME).remove([pv ? storagePath.slice(3) : storagePath]).then(function() {}, function() {});
    });
  };
  function onPlantPage(imageId) {
    var sb = getSupabase();
    if (!sb) return Promise.resolve(false);
    return sb.from('plant_photos').select('id', { count: 'exact', head: true }).eq('image_id', imageId)
      .then(function(r) { return !r.error && (r.count || 0) > 0; }, function() { return false; });
  }
  function myDelete(link) {
    var item = link.closest('.gallery__item');
    if (!item || link.getAttribute('aria-busy') === 'true') return;
    var id = item.getAttribute('data-image-id'), path = item.getAttribute('data-storage-path');
    if (!id) return;
    var gu = document.getElementById('gallery-upload');
    var name = (gu && gu.parentNode && gu.parentNode.getAttribute('data-for')) || '';
    onPlantPage(id).then(function(onPlant) {
      var en = enUi();
      return window.aoConfirm({ title: en ? 'Delete this photo?' : 'この写真を消しますか？',
        text: (onPlant ? (en ? 'It is on a plant page too, so it goes from there as well. ' : '株のページにも載っている写真なので、株のページからも消えます。') : '') + (en ? 'This cannot be undone.' : '元には戻せません。'),
        ok: en ? 'Delete' : '消す' });
    }).then(function(yes) {
      if (!yes || link.getAttribute('aria-busy') === 'true') return;
      link.setAttribute('aria-busy', 'true'); link.textContent = '消しています…';
      window.aoDeleteMyPhoto(id, path).then(function() {
        showToast('写真を消しました');
        if (name && typeof window.renderGalleryForCultivar === 'function') window.renderGalleryForCultivar(name); else item.remove();
      }, function() {
        link.removeAttribute('aria-busy'); link.textContent = t('delete_my_photo');
        showToast('消せませんでした。もう一度お試しください', true);
      });
    });
  }
  document.addEventListener('click', function(e) {
    var a = e.target.closest && e.target.closest('.gallery__mydel');
    if (!a) return;
    e.preventDefault(); e.stopPropagation();
    myDelete(a);
  });
  document.addEventListener('keydown', function(e) {
    if (e.key !== 'Enter' && e.key !== ' ') return;
    var a = e.target.closest && e.target.closest('.gallery__mydel');
    if (!a) return;
    e.preventDefault(); myDelete(a);
  });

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
    // a photo of a 実生 under a name says so in words below it, never on it (owner 12-26 「写真の中に埋め込む方法はやめて」).
    // A Clone's photo says nothing: a Clone is not always 「the original」, and it is what the name stands for (12-27)
    var kindHtml = opts.specimenKind === 'f_seedling' ? '<span class="gallery__kind">実生</span>' : '';
    // 部位 (12-26): only what was chosen for it, in words under the photo, before its credit (owner: 写真の中に重ねない)
    var partLabel = opts.part && window.aoPhotoParts ? window.aoPhotoParts.label(opts.part, 'gallery__part') : '';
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
      '<div class="gallery__img"><img' + (opts.reuseImg ? ' data-reuse-slot' : ' src="' + src + '"') + ' class="gallery__img-full" alt="' + escHtml(altText) + '"' + (opts.eager ? ' loading="eager" fetchpriority="high"' : ' loading="lazy"') + ' decoding="async" sizes="(max-width: 768px) 100vw, 600px">' + overlayHtml + '</div>' + partLabel + kindHtml + creditHtml +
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
  function creditSep() { return window.currentLang === 'en' ? ', ' : '、'; }
  function creditLine(name, uid, ym, ig) {
    var base = (typeof _basePath !== 'undefined' ? _basePath : '/');
    var who = uid
      ? '<a href="' + escHtml(base + 'profile/' + uid) + '" class="gallery__credit-name" data-nav="profile" data-userid="' + escHtml(uid) + '" data-ui-keep>' + escHtml(name) + '</a>'
      : '<span data-ui-keep>' + escHtml(name) + '</span>';
    var h = igHandle(ig);
    // the date after a comma in the page's language (12-22: an English page showed 「、2026.12」)
    return '<span>写真:</span> ' + who + (ym ? '<span data-ui-keep>' + creditSep() + escHtml(ym) + '</span>' : '')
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
      + (ym ? '<span data-ui-keep>' + creditSep() + escHtml(ym) + '</span>' : '')
      + ' <span class="gallery__official"><span>許可を得て掲載</span> <a href="' + escHtml(base + 'contact/') + '" class="gallery__official-mark" data-nav="contact">運営</a></span>';
  }
  window.officialCreditLine = officialCreditLine;

  // the words that describe a photo (entry-meta.js photoAlt, the same on the static pages); the bare name without a record
  function photoAltOf(name, index, caption) {
    var e = typeof cultivarData !== 'undefined' && (cultivarData[name] || cultivarData[name + ' [Seedling]']);
    if (!e || !window.EntryMeta || !window.EntryMeta.photoAlt) return name;
    return window.EntryMeta.photoAlt({ cultivar_name: name, type: e._type, origins: e.origins || [], aliases: e._aliases || [], species_qualifier: e._qualifier || null }, index, caption, typeof currentLang !== 'undefined' && currentLang === 'en');
  }

  // the record came in after the photos (its Japanese name was not known yet): the same words again (pages.js)
  window.aoPhotoAlts = function(name) {
    document.querySelectorAll('#gallery-carousel .gallery .gallery__item[data-user-upload]').forEach(function(item) {
      var g = item.parentNode, im = item.querySelector('img.gallery__img-full');
      if (im && item._aoAlt && g.getAttribute('data-for') === name) im.alt = photoAltOf(name, item._aoAlt.i, item._aoAlt.caption);
    });
  };

  // --- Render gallery for a specific cultivar ---
  window.renderGalleryForCultivar = function(cultivarName) {
    cultivarName = cultivarName.replace(' [Seedling]', '');
    var galleryUpload = document.getElementById('gallery-upload');
    if (!galleryUpload) return;
    var gallery = galleryUpload.parentNode;
    // the same plant drawn again keeps its photos until the new list is in (T164); another plant starts empty
    var samePlant = gallery.getAttribute('data-for') === cultivarName && !!gallery.querySelector('.gallery__item[data-user-upload]');
    gallery.setAttribute('data-for', cultivarName);
    // two draws of the same page can overlap (the page drawn on arrival, then again once the full data is in): only the
    // newest draw's answer is used, so the photos are not added twice (12-19, seen 「写真 6 枚」 for 3 photos)
    var drawNo = gallery._aoDrawNo = (gallery._aoDrawNo || 0) + 1;
    var clearOld = function() {
      gallery.querySelectorAll('.gallery__item[data-user-upload]').forEach(function(el) { el.remove(); });
    };
    if (!samePlant) clearOld();
    // 12-20 (Yuta: 写真募集中は廃止): a name with no photo has no empty frame. Once the photo list is in, a name
    // without a thumbnail is known to have none, so its page is drawn without the frame from the start;
    // otherwise the gallery's own answer decides (updateGalleryCarousel)
    var photoBox = gallery.closest('.detail-photo');
    if (photoBox && !samePlant) photoBox.classList.toggle('detail-photo--none', !!window._thumbsReady && !(window._thumbMap && window._thumbMap[cultivarName]));

    var sb = getSupabase();
    if (sb) {
      // the list's thumbnail stands in until the photos arrive (T128): no empty frame while they load
      var standIn = null, tp = !samePlant && window._thumbMap && window._thumbMap[cultivarName];
      // on a page opened from a shared link the list's thumbnails are not in yet: the stub's own photo stands in (T164b)
      var stubImg = !samePlant && document.querySelector('#static-entry .static-entry__plate img');
      var standSrc = tp && window.galleryImg ? window.galleryImg(tp, 1200)
        : (stubImg && stubImg.getAttribute('data-for') === cultivarName ? (stubImg.currentSrc || stubImg.src) : '');
      var settled = false;
      var addStandIn = function(src) {
        if (settled || standIn || !src) return;
        standIn = createGalleryItem(src, { alt: cultivarName, eager: true });
        standIn.classList.add('gallery__item--standin');
        gallery.insertBefore(standIn, galleryUpload);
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
        if (drawNo !== gallery._aoDrawNo) { if (standIn) standIn.remove(); return; }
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

        if (window.aoPhotosJsonLd) window.aoPhotosJsonLd(cultivarName, images.filter(function(im) { return im.storage_path && !/^pv:/.test(im.storage_path); }).slice(0, 12).map(function(im) {
          var u = window.galleryImg ? window.galleryImg(im.storage_path, 1200) : getPublicUrl(im.storage_path);
          try { return new URL(u, location.origin).href; } catch (e) { return u; }
        }));
        images.forEach(function(img, imgIdx) {
          var url = getPublicUrl(img.storage_path);
          var again = url && reuse[url];
          if (again) delete reuse[url];
          var item = createGalleryItem(url, {
            reuseImg: again || null,
            alt: photoAltOf(cultivarName, imgIdx, img.caption),
            eager: imgIdx === 0,
            imageId: img.id,
            storagePath: img.storage_path,
            realVotes: img.real_votes,
            fakeVotes: img.fake_votes,
            // who took it and which plant it shows (board 9): only what the uploader confirmed is shown. The date
            // is in the line under the photo, so the band carries the poster's own words only
            caption: String(img.caption || '').replace(/^撮影 \d{4}\.\d{2}\.\d{2}(\s*·\s*)?/, '').trim(),
            specimenKind: img.specimen_kind,
            part: img.part || '',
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
          item._aoAlt = { i: imgIdx, caption: img.caption };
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
        // this draw is finished when the photos are up and their names are in (app-core.js settleStaticEntry)
        var left = uids.length ? 2 : 1, done = function() { if (!--left && drawNo === gallery._aoDrawNo) gallery._aoDoneNo = drawNo; };
        if (uids.length) {
          photoPeople(images).then(function(pr) {
            setTimeout(done, 0);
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
          updateGalleryCarousel();
          done();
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
    updateGalleryCarousel();
  }

  // --- the photos of a 図鑑 page: with none, the frame says 写真なし. Moving between them is archive.js (.gallery--snap) ---
  function updateGalleryCarousel() {
    var gallery = document.querySelector('#gallery-carousel .gallery');
    if (!gallery) return;
    var total = gallery.querySelectorAll('.gallery__item[data-user-upload]').length;
    var photoBox = gallery.closest('.detail-photo');
    if (photoBox) photoBox.classList.toggle('detail-photo--none', total === 0);
    gallery.querySelectorAll('.gallery__empty').forEach(function(el) { el.style.display = total === 0 ? '' : 'none'; });
  }

  // --- Gallery Upload (cultivar detail page) ---
  var galleryUpload = document.getElementById('gallery-upload');
  var galleryInput = document.getElementById('gallery-file-input');

  // Hide the in-carousel upload area (replaced by external button)
  if (galleryUpload) galleryUpload.style.display = 'none';

  // External "画像追加" button triggers the same file input
  var detailAddPhotoBtn = document.getElementById('detail-add-photo-btn');
  function currentEntryName() { var h = document.querySelector('#page-cultivar h1'); return h ? h1Key(h) : ''; }
  function openPhotoPicker() {
    // the new look relabels this button 株を追加 (plants.js drawParts): it opens the plant form with this name, not the
    // photo picker (owner 12-21); 運営として投稿 (no plant pages) keeps the picker
    var off = window.aoOfficial && window.aoOfficial.on && window.aoOfficial.on();
    if (!off && detailAddPhotoBtn && detailAddPhotoBtn.hasAttribute('data-old-text') && window.aoPlantRegister && window.aoPlantRegister.wanted() && window.aoOpenPlantForm) { window.aoOpenPlantForm({ choose: true }); return; }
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
      var h = document.querySelector('#page-cultivar h1');
      var files = Array.prototype.slice.call(this.files || []);
      this.value = '';
      if (h && files.length && window.openPhotoSheet) window.openPhotoSheet(h1Key(h), files);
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
  // 12-14: the draft keeps the chosen photos on this device; it is told each time the photos change
  function photosChanged() {
    try { contributePreview.dispatchEvent(new Event('ao:photos', { bubbles: true })); } catch (e) {}
  }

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
          photosChanged();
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
      photosChanged();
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
              photosChanged();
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
          captionHtml = '<label class="upload-preview__field"><span class="upload-preview__label">補足</span>' +
            '<input type="text" placeholder="撮影日など" data-idx="' + i + '" data-field="caption" value="' + captionVal + '"></label>';
        }
        item.innerHTML =
          '<div class="upload-preview__img-wrap">' +
            '<img class="upload-preview__img" src="' + escHtml(src) + '" data-idx="' + i + '" alt="選んだ写真（タップで変更）" title="クリックで写真を変更">' +
            '<span class="photo-tap-hint" aria-hidden="true">タップで変更</span>' +
            '<button type="button" class="upload-preview__remove" data-idx="' + i + '" aria-label="この写真を外す">&times;</button>' +
          '</div>' +
          '<div class="upload-preview__meta">' +
            captionHtml +
            '<label class="upload-preview__field"><span class="upload-preview__label">リンク</span>' +
              '<input type="url" placeholder="https://" inputmode="url" data-idx="' + i + '" data-field="link" value="' + (contributeLinkUrls[i] || '').replace(/"/g, '&quot;') + '"></label>' +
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
          photosChanged();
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
          photosChanged();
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
    // 12-14: the photos of a draft, brought back from this device after a reload (forms-post.js draft). Only into a
    // form with no photos chosen; notes: [{ c: caption, l: link }] in the same order. Returns how many were put in.
    window.setContributeDraftImages = function(files, notes) {
      if (contributeFiles.length || !files || !files.length) return 0;
      var list = files.slice(0, 10), left = list.length;
      list.forEach(function(file, i) {
        var n = (notes && notes[i]) || {};
        contributeFiles.push(file);
        contributeCaptions.push(n.c || '');
        contributeLinkUrls.push(n.l || '');
        contributeImages.push('');
        var reader = new FileReader();
        var done = function() {
          if (--left) return;
          // a photo that could not be read is left out, with its note
          for (var k = contributeImages.length - 1; k >= 0; k--) {
            if (!contributeImages[k]) { contributeImages.splice(k, 1); contributeFiles.splice(k, 1); contributeCaptions.splice(k, 1); contributeLinkUrls.splice(k, 1); }
          }
          renderContributePreview();
        };
        reader.onload = function(e) { contributeImages[i] = e.target.result; done(); };
        reader.onerror = done;
        reader.readAsDataURL(file);
      });
      return list.length;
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
// /contact/?c=shop (or a link with data-contact-category) opens with the category chosen and, for shops and for
// account deletion (?c=account_deletion, 12-25), an outline of what to write
window.prefillContact = function(cat) {
  var sel = document.getElementById('contact-category');
  var msg = document.getElementById('contact-message');
  if (!sel || !cat || !sel.querySelector('option[value="' + cat + '"]')) return;
  sel.value = cat;
  var key = CONTACT_OUTLINE[cat];
  // opened by its address, this runs before the word list has arrived (it wrote the key itself into the box, 12-25)
  if (key && msg) _translationsReady.then(function() {
    if (sel.value === cat && !msg.value.trim() && translations[key]) msg.value = t(key);
  });
};
var CONTACT_OUTLINE = { shop: 'contact_shop_template', account_deletion: 'contact_account_template' };
// the outline still as it was put there, in either language
function contactOutlineUntouched(msg) {
  return Object.keys(CONTACT_OUTLINE).map(function(c) { return CONTACT_OUTLINE[c]; }).filter(function(k) {
    var e = translations[k];
    return !!e && !!msg.value && (msg.value === e.jp || msg.value === e.en);
  })[0] || '';
}
document.addEventListener('ao:lang', function() {
  var msg = document.getElementById('contact-message'), k = msg && contactOutlineUntouched(msg);
  if (k) msg.value = t(k);
});
document.addEventListener('change', function(e) {
  if (!e.target || e.target.id !== 'contact-category') return;
  var msg = document.getElementById('contact-message');
  // the untouched outline goes when another category is chosen
  if (msg && contactOutlineUntouched(msg)) msg.value = '';
  if (e.target.value === 'account_deletion') window.prefillContact('account_deletion');
});
document.addEventListener('click', function(e) {
  var a = e.target.closest && e.target.closest('[data-contact-category]');
  if (a) setTimeout(function() { window.prefillContact(a.getAttribute('data-contact-category')); }, 0);
});
(function() {
  try { var c = new URLSearchParams(location.search).get('c'); if (c) setTimeout(function() { window.prefillContact(c); }, 0); } catch (e) { /* ignore */ }
})();
// limits of submit_contact_message (supabase/migrations/20261127110000_abuse_limits.sql); tests/contact-form.test.js
var CONTACT_MAX = { name: 100, email: 255, message: 5000 };
var CONTACT_EMAIL_RE = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;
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
    // the same limits the server applies (submit_contact_message): say which field to fix, instead of a general
    // "try again later" after sending (proposal 12-12 #2). Lengths are counted in characters, as the server does.
    var len = function(s) { return Array.from(s).length; };
    var fieldErr = function(el, msg) { showFieldError(el, msg); if (!hasErr) { el.focus(); hasErr = true; } };
    if (!name) fieldErr(nameEl, 'お名前を入力してください');
    else if (len(name) > CONTACT_MAX.name) fieldErr(nameEl, 'お名前は' + CONTACT_MAX.name + '文字以内で入力してください');
    if (!email) fieldErr(emailEl, 'メールアドレスを入力してください');
    else if (!CONTACT_EMAIL_RE.test(email) || len(email) > CONTACT_MAX.email) fieldErr(emailEl, 'メールアドレスの形が正しくありません（例: name@example.com）');
    if (!message) fieldErr(messageEl, 'メッセージを入力してください');
    else if (len(message) > CONTACT_MAX.message) fieldErr(messageEl, 'メッセージは' + CONTACT_MAX.message + '文字以内にしてください（今 ' + len(message) + '文字）');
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
        } else if (err === 'Invalid email') {
          showFieldError(emailEl, 'メールアドレスの形が正しくありません（例: name@example.com）'); emailEl.focus();
        } else if (err === 'Invalid message') {
          showFieldError(messageEl, 'メッセージは' + CONTACT_MAX.message + '文字以内にしてください'); messageEl.focus();
        } else if (err === 'Invalid name') {
          showFieldError(nameEl, 'お名前は' + CONTACT_MAX.name + '文字以内で入力してください'); nameEl.focus();
        } else {
          showToast('送信に失敗しました。時間をおいてお試しください', true);
        }
        return;
      }
      showToast(t('contact_success'));
      // one notice to the operator (contact-notify sends to a fixed address only; failures are silent)
      // functions.invoke sends the site key (or the signed-in session) as Authorization + apikey, so the function's
      // gateway check accepts the call (a bare fetch had no token and was refused; proposal 12-12 #1). The function
      // itself only mails a message that is new (15 min), not yet notified, and to the fixed operator address.
      if (r.id && sb.functions && sb.functions.invoke) {
        sb.functions.invoke('contact-notify', { body: { id: r.id } }).catch(function() {});
      }
      if (typeof gtag === 'function') gtag('event', 'contact_submit', { category: category });
      nameEl.value = '';
      emailEl.value = '';
      messageEl.value = '';
    });
  });
})();

// ========================================
// A SEEDLING'S PARENT PHOTOS (daily proposal 12-13 #3)
// ========================================
// A private (非公開) seedling's mother and father photos are private too: they live in private-images under the
// owner's folder and are stored as pv:<owner id>/seedling-parents/..., read with a signed URL that lasts an hour.
// Before, they went to the public gallery-images bucket, where anyone with the address could open them.
// The owner's browser puts an existing photo where it belongs: when the seedling is switched between 公開 and
// 非公開, and when the owner opens it and a photo is still in the other bucket. The record's path is changed by
// set_parent_photo_path (only that path, only if it is still the one moved); the old file is removed after.
(function() {
  var signed = {};      // pv:<path> -> signed url
  var tried = {};       // '<record id>|<role>' already tried in this visit (no retry loop if the server says no)
  function client() { return window._supabaseClient || null; }
  function fileOf(stored) {
    return /^pv:/.test(stored || '') ? { bucket: 'private-images', path: stored.slice(3) } : { bucket: 'gallery-images', path: stored };
  }
  window.aoParentPhotoFile = fileOf;
  // where a new parent photo goes: the owner's private folder for a private seedling, else the public folder
  window.aoParentPhotoTarget = function(name, role, ext, isPrivate) {
    var u = window._currentUser;
    var path = 'seedling-parents/' + String(name || '').replace(/[^a-zA-Z0-9]/g, '_') + '/' + role + '_' + Date.now() + '.' + (ext || 'jpg');
    if (isPrivate && u && u.id) return { bucket: 'private-images', path: u.id + '/' + path, stored: 'pv:' + u.id + '/' + path };
    return { bucket: 'gallery-images', path: path, stored: path };
  };
  // the address to show now: a public photo's at once, a private one's once signed ('' until then)
  window.aoParentPhotoUrl = function(stored) {
    if (!stored) return '';
    if (/^pv:/.test(stored)) return signed[stored] || '';
    var c = client();
    return c ? c.storage.from('gallery-images').getPublicUrl(stored).data.publicUrl : '';
  };
  // <img data-pv-parent="pv:..."> under root get their signed address (only the owner and admins can get one)
  window.aoFillParentPhotos = function(root) {
    var c = client();
    if (!c || !root) return;
    root.querySelectorAll('img[data-pv-parent]').forEach(function(img) {
      var p = img.getAttribute('data-pv-parent');
      // data-full: the address the enlarged view opens (12-15)
      if (signed[p]) { img.src = signed[p]; img.setAttribute('data-full', signed[p]); return; }
      c.storage.from('private-images').createSignedUrl(p.slice(3), 3600).then(function(r) {
        if (r && r.data && r.data.signedUrl) { signed[p] = r.data.signedUrl; img.src = r.data.signedUrl; img.setAttribute('data-full', r.data.signedUrl); }
      }, function() {});
    });
  };
  // remove files by their stored paths (each bucket once); never rejects, a file that stays is only left over
  window.aoRemoveParentPhotos = function(paths) {
    var c = client();
    var by = {};
    (paths || []).forEach(function(p) { if (!p) return; var f = fileOf(p); (by[f.bucket] = by[f.bucket] || []).push(f.path); });
    if (!c) return Promise.resolve();
    return Promise.all(Object.keys(by).map(function(b) {
      return c.storage.from(b).remove(by[b]).then(function() {}, function() {});
    }));
  };
  function formulaOf(origins) {
    var f = null;
    (origins || []).forEach(function(o) { if (o && o._type === 'formula' && o.formula) f = o.formula; });
    return f;
  }
  // every copy of the record on the page follows the new path
  function setLocalPath(id, role, from, to) {
    var store = window.cultivarData || (typeof cultivarData !== 'undefined' ? cultivarData : {});
    Object.keys(store).forEach(function(k) {
      var e = store[k];
      if (!e || String(e._id) !== String(id)) return;
      var f = formulaOf(e.origins);
      if (f && f[role + 'Photo'] === from) f[role + 'Photo'] = to;
      if (e.formula && e.formula[role + 'Photo'] === from) e.formula[role + 'Photo'] = to;
    });
  }
  function moveOne(c, row, role, from, toPrivate) {
    var src = fileOf(from);
    return c.storage.from(src.bucket).download(src.path).then(function(r) {
      if (!r || r.error || !r.data) throw new Error('download');
      var blob = r.data, type = blob.type || 'image/jpeg';
      var ext = type === 'image/webp' ? 'webp' : type === 'image/png' ? 'png' : 'jpg';
      var to = window.aoParentPhotoTarget(row.cultivar_name, role, ext, toPrivate);
      return c.storage.from(to.bucket).upload(to.path, blob, { contentType: type, upsert: false }).then(function(up) {
        if (up.error) throw up.error;
        return c.rpc('set_parent_photo_path', { p_cultivar_id: row.id, p_role: role, p_from: from, p_to: to.stored }).then(function(res) {
          if (res.error || !res.data || !res.data.success) {
            c.storage.from(to.bucket).remove([to.path]).then(function() {}, function() {});
            throw new Error((res.error && res.error.message) || (res.data && res.data.error) || 'refused');
          }
          window.aoRemoveParentPhotos([from]);
          setLocalPath(row.id, role, from, to.stored);
          return to.stored;
        });
      });
    });
  }
  // row: { id, cultivar_name, type, user_id, is_private, origins } as the database has it. Resolves to the
  // number of photos moved (0 when nothing was in the wrong place, or this is not the owner's seedling).
  window.aoSyncParentPhotos = function(row) {
    var c = client(), u = window._currentUser;
    if (!c || !u || !row || !row.id || row.user_id !== u.id || (row.type && row.type !== 'seedling')) return Promise.resolve(0);
    var f = formulaOf(row.origins);
    if (!f) return Promise.resolve(0);
    var want = !!row.is_private, moved = 0;
    var roles = ['mother', 'father'].filter(function(role) {
      var p = f[role + 'Photo'];
      return p && /^pv:/.test(p) !== want && !tried[row.id + '|' + role + '|' + want];
    });
    return roles.reduce(function(chain, role) {
      return chain.then(function() {
        tried[row.id + '|' + role + '|' + want] = true;
        return moveOne(c, row, role, f[role + 'Photo'], want).then(function(p) { f[role + 'Photo'] = p; moved++; }, function(err) {
          console.warn('Parent photo move failed:', role, err && err.message);
        });
      });
    }, Promise.resolve()).then(function() {
      if (moved) try { document.dispatchEvent(new CustomEvent('ao:parent-photos', { detail: { id: String(row.id) } })); } catch (e) {}
      return moved;
    });
  };
})();
