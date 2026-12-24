// ---- Profile page functions ----
(function() {
  // Default avatars: 27 fine pixel-art leaves made from Yuta's photos: 1-5 (11-29, options 2-6) and 6-27 (from the
  // photos the admin account posted). Each person without an uploaded icon always gets the same one, picked from
  // their user id. Going from 5 to 27 (11-30) re-picked everyone's leaf, as Yuta asked.
  var DEFAULT_AVATAR_COUNT = 27;
  function defaultAvatarUrl(userId) {
    var s = String(userId || ''), h = 0;
    for (var i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) >>> 0;
    var base = (typeof _rootPath === 'string') ? _rootPath : (typeof _basePath === 'string') ? _basePath : '/';
    return base + 'icons/default-avatar-' + (h % DEFAULT_AVATAR_COUNT + 1) + '.png';
  }
  psExport('defaultAvatarUrl', defaultAvatarUrl);

  // Only icons uploaded here (Supabase storage) or the site's own leaves are shown. Sign-up used to copy the
  // Google account photo (lh3.googleusercontent.com) into avatar_url; the page's image rules block that host, so
  // it showed an empty circle with the word "avatar" (11-29). Such a photo, or any icon that fails to load,
  // shows the person's default leaf instead.
  function usableAvatarUrl(url) {
    if (!url) return '';
    var s = String(url);
    if (/^https:\/\/jpgbehsrglsiwijglhjo\.supabase\.co\//.test(s)) return s;
    if (/^(\/|blob:|data:image\/)/.test(s) && s.indexOf('//') !== 0) return s;
    return '';
  }
  psExport('usableAvatarUrl', usableAvatarUrl);

  function renderAvatar(el, url, userId) {
    if (!el) return;
    var fallback = defaultAvatarUrl(userId);
    var img = document.createElement('img');
    img.alt = '';
    img.addEventListener('error', function () {
      if (img.getAttribute('src') !== fallback) img.src = fallback;
    });
    img.src = usableAvatarUrl(url) || fallback;
    el.innerHTML = '';
    el.appendChild(img);
  }

  function renderSnsLinks(el, profile) {
    if (!el) return;
    var html = '';
    // the handle as stored may carry @, ＠, spaces or a pasted URL; snsUrl makes one clean link (12-01)
    var igUrl = snsUrl(profile.sns_instagram, 'ig');
    if (igUrl) {
      html += '<a href="' + escHtml(igUrl) + '" target="_blank" rel="noopener" class="profile-sns__ig" title="Instagram @' + escHtml(snsHandle(profile.sns_instagram, 'ig')) + '"><svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="2" y="2" width="20" height="20" rx="5"/><circle cx="12" cy="12" r="5"/><circle cx="17.5" cy="6.5" r="1.5" fill="currentColor" stroke="none"/></svg></a>';
    }
    var twUrl = snsUrl(profile.sns_twitter, 'x');
    if (twUrl) {
      html += '<a href="' + escHtml(twUrl) + '" target="_blank" rel="noopener" class="profile-sns__x" title="X @' + escHtml(snsHandle(profile.sns_twitter, 'x')) + '"><svg viewBox="0 0 24 24" width="20" height="20" fill="currentColor"><path d="M18.244 2.25h3.308l-7.227 8.26 8.502 11.24H16.17l-5.214-6.817L4.99 21.75H1.68l7.73-8.835L1.254 2.25H8.08l4.713 6.231zm-1.161 17.52h1.833L7.084 4.126H5.117z"/></svg></a>';
    }
    // the page's own link, beside the SNS marks (owner, 11-28): a tap copies it and says so for a moment
    html += '<button type="button" class="profile-sns__share" id="profile-copy-link" title="このページのリンクをコピー" aria-label="このページのリンクをコピー"><svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 3v12"/><path d="M7 8l5-5 5 5"/><path d="M5 13v6a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-6"/></svg></button>';
    el.innerHTML = html;
  }

  // Store current profile userId for search
  var _currentProfileUserId = null;

  // the genera the site shows (genera.is_visible; Anthurium for now). Entries and photos of the others stay
  // off the profile until their genus opens (11-30). The data is kept, only not shown.
  function shownGenusName(genus) {
    var gs = window._generaData || [];
    if (!gs.length) return genus === 'Anthurium';
    return gs.some(function(g) { return g.name === genus; });
  }

  function loadProfilePosts(userId, searchQuery) {
    var sb = window._supabaseClient;
    var grid = document.getElementById('profile-posts-grid');
    var emptyMsg = document.getElementById('profile-posts-empty');
    if (!sb || !grid) return;

    grid.innerHTML = skeletonCards(3);

    // everything this person recorded (private rows are visible to their owner only, by RLS)
    var query = sb.from('cultivars')
      .select('id, genus, cultivar_name, type, created_at, origins, tags, is_private')
      .eq('user_id', userId)
      .order('created_at', { ascending: false });

    if (searchQuery) {
      query = query.ilike('cultivar_name', '%' + searchQuery + '%');
    }

    query.then(function(res) {
      grid.innerHTML = '';
      if (res.error) {
        grid.innerHTML = '<p class="error-text">エラー: ' + escHtml(res.error.message) + '</p>';
        return;
      }
      // a private entry is never on a public page, also not on the person's own (that is 自分の株, board 16 C3);
      // nor an entry of a genus the site does not show yet (only Anthurium for now, 11-30), nor (with the opening-day
      // switch on, record-gate.js) a name made from a plant page that still waits for its kind
      var rows = (res.data || []).filter(function(r) { return !r.is_private && (r.tags || []).indexOf('official_post') === -1 && shownGenusName(r.genus || String(r.cultivar_name || '').split(' ')[0]) && (!window.aoListed || window.aoListed(r)); });
      var countEl = document.getElementById('profile-post-count');
      if (countEl) countEl.textContent = rows.length;
      if (rows.length === 0) {
        if (emptyMsg) emptyMsg.style.display = '';
        return;
      }
      if (emptyMsg) emptyMsg.style.display = 'none';
      if (window.renderEntriesLedger) {
        // the same two-line rows as every other list (BOARD 10-07 T62), in three groups: 個体 · 実生 · 名前 (board 16 C3)
        var isInd = function(r) { return (r.tags || []).indexOf('individual') !== -1; };
        var groups = [
          { id: 'profile-grid-ind', title: '原種Clone（ネームド個体）', rows: rows.filter(isInd) },
          { id: 'profile-grid-seed', title: '実生', rows: rows.filter(function(r) { return r.type === 'seedling'; }) },
          { id: 'profile-grid-names', title: '名前', rows: rows.filter(function(r) { return r.type !== 'seedling' && !isInd(r); }) }
        ].filter(function(g) { return g.rows.length; });
        var one = groups.length === 1;
        grid.innerHTML = groups.map(function(g) {
          return (one ? '' : '<h3 class="profile-group">' + g.title + ' <span class="num">' + g.rows.length + '</span></h3>') + '<div id="' + g.id + '"></div>';
        }).join('');
        groups.forEach(function(g) {
          window.renderEntriesLedger(document.getElementById(g.id), g.rows.map(function(r) { return { cultivar_name: r.cultivar_name, origins: r.origins || [], type: r.type, id: r.id, created_at: r.created_at }; }), (typeof _thumbMap !== 'undefined' ? _thumbMap : {}), { noPerson: true });
        });
        return;
      }

      rows.forEach(function(row) {
        var card = document.createElement('div');
        card.className = 'card';
        card.style.cssText = 'cursor:pointer;padding:var(--space-md);';
        var displayName = row.cultivar_name.replace(' [Seedling]', '');
        var date = row.created_at ? new Date(row.created_at).toLocaleDateString('ja-JP') : '';
        card.innerHTML = '<div class="d-flex justify-between items-center">' +
          '<div><span class="badge badge--seedling badge--type-sm">seedling</span>' +
          '<strong>' + escHtml(displayName) + '</strong></div>' +
          '<span class="text-xs text-muted">' + escHtml(date) + '</span></div>';
        card.addEventListener('click', function() {
          window.navigateToCultivarById(row.id, row.genus, displayName.replace(row.genus + ' ', ''));
        });
        grid.appendChild(card);
      });
    });
  }

  // Search input debounce
  var profileSearchTimer;
  var searchInput = document.getElementById('profile-post-search');
  if (searchInput) {
    searchInput.addEventListener('input', function() {
      var q = this.value.trim();
      clearTimeout(profileSearchTimer);
      profileSearchTimer = setTimeout(function() {
        if (_currentProfileUserId) loadProfilePosts(_currentProfileUserId, q);
      }, 300);
    });
  }

  // Load profile view page
  window.loadProfilePage = function(userId) {
    var sb = window._supabaseClient;
    if (!sb) return;
    _currentProfileUserId = userId;
    window._aoProfileUid = userId;
    // ブロック (12-22): a person I blocked shows one line; a person who blocked me, the header only
    var _blk = window.aoBlocks && window.aoBlocks.hides(userId) && !(window._currentUser && window._currentUser.id === userId);   // plants-lazy.js draws 「株」 with it when plants.js comes in later
    // 個人の株ページ (12-19, plants.js): 「株」, admin only during the trial
    if (window.aoPlants) { try { window.aoPlants.drawProfileSection(userId); } catch (e) { console.warn(e); } }

    // Reset search input
    var searchEl = document.getElementById('profile-post-search');
    if (searchEl) searchEl.value = '';

    // Fetch profile (explicit columns: stripe_customer_id is not client-readable)
    sb.from('profiles').select('id, display_name, avatar_url, bio, sns_instagram, sns_twitter, username, created_at').eq('id', userId).single()
      .then(function(res) {
        if (res.error || !res.data) {
          document.getElementById('profile-display-name').textContent = '名前未設定';
          document.getElementById('profile-username').textContent = '';
          document.getElementById('profile-bio').textContent = '';
          renderSnsLinks(document.getElementById('profile-sns-links'), {});
          renderAvatar(document.getElementById('profile-avatar'), null, userId);
        } else {
          var p = res.data;
          document.getElementById('profile-display-name').textContent = p.display_name || '名前未設定';
          document.getElementById('profile-username').textContent = p.username ? '@' + p.username : '';
          document.getElementById('profile-bio').textContent = p.bio || '';
          renderAvatar(document.getElementById('profile-avatar'), p.avatar_url, userId);
          renderSnsLinks(document.getElementById('profile-sns-links'), p);
          // Store username for share URL
          window._currentProfileUsername = p.username || null;
        }
      });

    // Store profile userId on the page element for auth state change detection
    var profilePageEl = document.getElementById('page-profile');
    if (profilePageEl) profilePageEl.setAttribute('data-profile-uid', userId);

    // Show edit link and logout button only for own profile
    var isOwn = window._currentUser && window._currentUser.id === userId;
    var editLink = document.getElementById('profile-edit-link');
    if (editLink) {
      editLink.classList.toggle('d-none', !isOwn); // the class, not the style: d-none kept it hidden even on one's own page
    }
    var logoutBtn = document.getElementById('profile-logout-btn');
    if (logoutBtn) {
      logoutBtn.style.display = isOwn ? '' : 'none';
    }
    var reportLink = document.getElementById('profile-report-link');
    if (reportLink) reportLink.classList.toggle('d-none', !!isOwn);
    if (window.aoBlocks) window.aoBlocks.profileGate(userId);
    if (_blk) return;

    // Fetch subscription status for the profile
    var subBadge = document.getElementById('profile-sub-badge');
    var subSection = document.getElementById('profile-subscription-section');
    var subContent = document.getElementById('profile-subscription-content');
    var isOwnProfile = window._currentUser && window._currentUser.id === userId;

    // Fetch subscription status via public RPC
    sb.rpc('get_subscription_status', { p_user_id: userId })
      .then(function(subRes) {
        var sub = subRes.data;
        var isActive = sub && sub.active;
        var isTrial = sub && sub.status === 'trialing';

        // Badge next to name
        if (subBadge) {
          if (isActive) {
            var badgeLabel = 'Member';
            subBadge.innerHTML = '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><path d="M20 6L9 17l-5-5"/></svg> ' + badgeLabel;
            subBadge.className = 'profile-sub-badge profile-sub-badge--active';
            subBadge.style.display = '';
          } else {
            subBadge.className = 'profile-sub-badge profile-sub-badge--free';
            subBadge.innerHTML = 'Free';
            subBadge.style.display = '';
          }
        }

        // Subscription section below profile card
        if (subSection && subContent) {
          subSection.style.display = '';
          if (isActive) {
            var planLabel = sub.plan === 'granted' ? '無料付与' : (sub.plan === 'seedling_annual' ? '年額プラン' : '月額プラン');
            var badgeLabel2 = 'Member';
            var html = '<div class="flex-center-sm">';
            html += '<span class="profile-sub-badge profile-sub-badge--active sub-badge-static"><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><path d="M20 6L9 17l-5-5"/></svg> ' + badgeLabel2 + '</span>';
            html += '<span class="text-sm font-semibold">' + planLabel + '</span>';
            html += '</div>';
            if (sub.current_period_end && sub.plan !== 'granted') {
              var endDate = new Date(sub.current_period_end);
              var endStr = endDate.getFullYear() + '/' + String(endDate.getMonth() + 1).padStart(2, '0') + '/' + String(endDate.getDate()).padStart(2, '0');
              if (sub.cancel_at_period_end) {
                html += '<div class="text-xs mt-xs text-warning">解約予定 (' + endStr + ' まで)</div>';
              } else {
                html += '<div class="text-xs text-muted mt-xs">次回更新: ' + endStr + '</div>';
              }
            }
            if (isOwnProfile && sub.plan !== 'granted' && !sub.cancel_at_period_end) {
              html += '<div class="mt-sm"><button class="btn btn--secondary btn--sm" onclick="cancelSubscription()">サブスクリプションを解約</button></div>';
            }
            subContent.innerHTML = html;
          } else {
            // Free user
            var html = '<div class="flex-center-sm">';
            html += '<span class="profile-sub-badge profile-sub-badge--free sub-badge-static">Free</span>';
            html += '<span class="text-sm text-muted">実生の投稿は会員の受付を始めるまで20件（受付開始後は5件）まで無料（閲覧は無料・無制限）</span>';
            html += '</div>';
            if (isOwnProfile) {
              html += '<div class="mt-sm"><button class="btn btn--primary btn--sm" data-action="show-paywall">会員について</button></div>';
            }
            subContent.innerHTML = html;
          }
        }
      }).catch(function() {
        // No subscription record - show as Free
        if (subBadge) {
          subBadge.className = 'profile-sub-badge profile-sub-badge--free';
          subBadge.innerHTML = 'Free';
          subBadge.style.display = '';
        }
        if (subSection && subContent) {
          subSection.style.display = '';
          var html = '<div class="flex-center-sm">';
          html += '<span class="profile-sub-badge profile-sub-badge--free sub-badge-static">Free</span>';
          html += '<span class="text-sm text-muted">実生の投稿は会員の受付を始めるまで20件（受付開始後は5件）まで無料（閲覧は無料・無制限）</span>';
          html += '</div>';
          if (isOwnProfile) {
            html += '<div class="mt-sm"><button class="btn btn--primary btn--sm" data-action="show-paywall">会員について</button></div>';
          }
          subContent.innerHTML = html;
        }
      });

    // Load seedling posts
    loadProfilePosts(userId, '');
    loadProfilePhotos(userId);
  };

  // the person's public photos, newest first; a tap opens the plant (board 16 C3)
  function loadProfilePhotos(userId) {
    var sb = window._supabaseClient, sec = document.getElementById('profile-photos-section'), box = document.getElementById('profile-photos');
    var wrap = document.getElementById('profile-photo-count-wrap');
    if (!sb || !sec || !box) return;
    sec.hidden = true; box.innerHTML = ''; if (wrap) wrap.hidden = true;
    // '*': as_official is read too (the team's photos, put up for their photographers, are not this person's, 12-05)
    sb.from('cultivar_images').select('*').eq('user_id', userId).not('storage_path', 'like', 'pv:%')
      .order('created_at', { ascending: false }).limit(60).then(function(res) {
        if (_currentProfileUserId !== userId) return;
        var rows = ((res && res.data) || []).filter(function(r) {
          if (r.as_official === true) return false;
          if (!shownGenusName(String(r.cultivar_name || '').split(' ')[0])) return false;   // a genus not open yet (11-30)
          return typeof cultivarData === 'undefined' || !window._dataFullyLoaded || cultivarData[r.cultivar_name] || cultivarData[r.cultivar_name + ' [Seedling]'];
        });
        if (!rows.length) return;
        var cnt = document.getElementById('profile-photo-count');
        if (cnt) cnt.textContent = rows.length;
        if (wrap) wrap.hidden = false;
        box.innerHTML = rows.map(function(r) {
          var src = window.galleryImg ? window.galleryImg(r.storage_path, 240) : '';
          var key = (typeof cultivarData !== 'undefined' && !cultivarData[r.cultivar_name] && cultivarData[r.cultivar_name + ' [Seedling]']) ? r.cultivar_name + ' [Seedling]' : r.cultivar_name;
          // 12-16: its real address, so Ctrl/⌘-click and a long press open the plant in a new tab
          var href = (typeof window.entryPathOf === 'function') ? _basePath + window.entryPathOf(key) + '/' : '#';
          return '<a href="' + escHtml(href) + '" data-nav="cultivar" data-key="' + escHtml(key) + '" title="' + escHtml(r.cultivar_name) + '"><img src="' + escHtml(src) + '" alt="' + escHtml(r.cultivar_name) + '" loading="lazy" decoding="async"></a>';
        }).join('');
        sec.hidden = false;
      });
  }
  document.addEventListener('click', function(e) {
    var b = e.target.closest && e.target.closest('#profile-copy-link');
    if (!b) return;
    var url = 'https://aroidorigins.com' + location.pathname;
    aoCopyText(url, function() { showToast('このページのリンクをコピーしました'); });
  });

  // Load profile edit page
  window.loadProfileEditPage = function() {
    if (!window._currentUser) {
      showToast('ログインが必要です', true);
      navigateTo('top');
      return;
    }
    if (window.aoBlocks) window.aoBlocks.drawSettings();
    var sb = window._supabaseClient;
    var userId = window._currentUser.id;

    document.getElementById('edit-email').value = window._currentUser.email || '';

    // Bio character counter
    var bioEl = document.getElementById('edit-bio');
    var bioCountEl = document.getElementById('edit-bio-count');
    if (bioEl && bioCountEl) {
      bioEl.addEventListener('input', function() {
        bioCountEl.textContent = this.value.length;
      });
    }

    sb.from('profiles').select('id, display_name, avatar_url, bio, sns_instagram, sns_twitter, username, created_at').eq('id', userId).single()
      .then(function(res) {
        if (res.data) {
          document.getElementById('edit-display-name').value = res.data.display_name || '';
          document.getElementById('edit-username').value = res.data.username || '';
          document.getElementById('edit-bio').value = res.data.bio || '';
          // the box shows @ itself, so only the handle goes in (a value it can't read is shown as it is, to fix)
          document.getElementById('edit-sns-instagram').value = snsFieldValue(res.data.sns_instagram, 'ig');
          document.getElementById('edit-sns-twitter').value = snsFieldValue(res.data.sns_twitter, 'x');
          renderAvatar(document.getElementById('edit-avatar-preview'), res.data.avatar_url, userId);
          if (bioCountEl) bioCountEl.textContent = (res.data.bio || '').length;
          // Store current avatar URL for save (a Google account photo is not kept: it cannot be shown here)
          window._editAvatarUrl = usableAvatarUrl(res.data.avatar_url);
          window._editOriginalUsername = res.data.username || '';
        } else {
          // No profile yet - use Google defaults
          var meta = window._currentUser.user_metadata || {};
          document.getElementById('edit-display-name').value = '';   // not the Google account name: the person chooses (11-28)
          renderAvatar(document.getElementById('edit-avatar-preview'), null, userId);   // not the Google photo either
          window._editAvatarUrl = '';
          window._editOriginalUsername = '';
        }
      });

    // Username availability check with debounce
    var usernameInput = document.getElementById('edit-username');
    var usernameStatus = document.getElementById('edit-username-status');
    var usernameHint = document.getElementById('edit-username-hint');
    var _usernameTimer = null;
    if (usernameInput) {
      usernameInput.addEventListener('input', function() {
        var val = usernameInput.value.trim();
        clearTimeout(_usernameTimer);
        usernameStatus.textContent = '';
        usernameHint.textContent = '設定するとプロフィールURLが短くなります';
        usernameHint.style.color = '';

        if (!val) return;

        _usernameTimer = setTimeout(function() {
          sb.rpc('check_username_available', { p_username: val }).then(function(res) {
            if (res.error) return;
            var d = res.data;
            if (d.available) {
              usernameStatus.textContent = '\u2714';
              usernameStatus.style.color = '#2D6A4F';
              usernameHint.textContent = 'このユーザー名は使用できます';
              usernameHint.style.color = '#2D6A4F';
            } else {
              usernameStatus.textContent = '\u2718';
              usernameStatus.style.color = '#dc3545';
              usernameHint.textContent = d.reason || 'このユーザー名は使用できません';
              usernameHint.style.color = '#dc3545';
            }
          });
        }, 300);
      });
    }

    // Render subscription status
    var subStatusEl = document.getElementById('sub-status-text');
    var subActionsEl = document.getElementById('sub-actions');
    if (subStatusEl && subActionsEl) {
      checkSubscription().then(function() {
        var plan = window._subscriptionPlan || 'free';
        var status = window._subscriptionStatus || 'none';
        var cancelAtEnd = window._subscriptionCancelAtEnd || false;
        var endDate = window._subscriptionEnd ? new Date(window._subscriptionEnd) : null;

        if (window._isSubscribed) {
          var isTrial = status === 'trialing';
          var planLabel = plan === 'granted' ? '無料付与' : (plan === 'seedling_annual' ? '年額プラン' : '月額プラン');
          var badgeText = 'Member';
          var statusHtml = '<div class="flex-center-sm mb-sm">';
          statusHtml += '<span class="badge badge--seedling font-xs-btn">' + badgeText + '</span>';
          statusHtml += '<span class="font-semibold">' + planLabel + '</span>';
          statusHtml += '</div>';
          if (endDate && plan !== 'granted') {
            var endStr = endDate.getFullYear() + '/' + String(endDate.getMonth() + 1).padStart(2, '0') + '/' + String(endDate.getDate()).padStart(2, '0');
            if (cancelAtEnd) {
              statusHtml += '<div class="text-sm text-warning">解約予定: ' + endStr + ' まで利用可能</div>';
            } else {
              statusHtml += '<div class="text-sm text-muted">次回更新日: ' + endStr + '</div>';
            }
          }
          subStatusEl.innerHTML = statusHtml;
          if (plan !== 'granted' && !cancelAtEnd) {
            subActionsEl.innerHTML = '<button class="btn btn--secondary btn--sm" id="manage-subscription-btn">サブスクリプションを解約</button>';
            document.getElementById('manage-subscription-btn').addEventListener('click', cancelSubscription);
          } else {
            subActionsEl.innerHTML = '';
          }
        } else {
          subStatusEl.innerHTML = '<div class="text-sm text-muted">現在のプラン: <strong>Free</strong></div>' +
            '<div class="text-xs text-muted mt-xs">実生の投稿は会員の受付を始めるまで20件（受付開始後は5件）まで無料。会員の受付開始の30日前にお知らせします。</div>';
          subActionsEl.innerHTML = '<button class="btn btn--primary btn--sm mt-sm" id="start-subscription-btn">会員について</button>';
          document.getElementById('start-subscription-btn').addEventListener('click', showPaywallModal);
        }
      });
    }
  };

  // Avatar upload button: the picked photo opens a round frame first (drag to move, pinch or slider to zoom),
  // and only the part inside the circle is saved, as a 400px square (shown round everywhere).
  var AVATAR_OUT = 400;
  function avatarCropSheet() {
    var dlg = document.getElementById('avatar-crop-sheet');
    if (dlg) return dlg;
    dlg = document.createElement('dialog');
    dlg.id = 'avatar-crop-sheet';
    dlg.className = 'dialog-clean sheet-dialog avatar-crop';
    dlg.setAttribute('aria-labelledby', 'avatar-crop-title');
    dlg.innerHTML =
      '<h3 class="dialog-title" id="avatar-crop-title" tabindex="-1" autofocus>' + escHtml(t('avatar_crop_title')) + '</h3>' +
      '<p class="avatar-crop__hint">' + escHtml(t('avatar_crop_hint')) + '</p>' +
      '<div class="avatar-crop__stage" id="avatar-crop-stage"><img id="avatar-crop-img" alt="" draggable="false"><div class="avatar-crop__ring" aria-hidden="true"></div></div>' +
      '<div class="avatar-crop__zoom"><span aria-hidden="true">−</span><input type="range" id="avatar-crop-zoom" min="1" max="4" step="0.01" value="1" aria-label="' + escHtml(t('avatar_crop_zoom')) + '"><span aria-hidden="true">＋</span></div>' +
      '<div class="dialog-actions avatar-crop__actions"><button type="button" class="btn btn--secondary" id="avatar-crop-cancel">' + escHtml(t('avatar_crop_cancel')) + '</button><button type="button" class="btn btn--primary" id="avatar-crop-ok">' + escHtml(t('avatar_crop_ok')) + '</button></div>';
    document.body.appendChild(dlg);
    return dlg;
  }

  // Opens the frame on a picked file. Resolves with a Blob (the circle's square), or null when cancelled.
  function cropAvatar(file) {
    return new Promise(function(resolve, reject) {
      var url = URL.createObjectURL(file);
      var src = new Image();
      src.onerror = function() { URL.revokeObjectURL(url); reject(new Error(t('avatar_crop_load_failed'))); };
      src.onload = function() {
        var dlg = avatarCropSheet();
        var stage = dlg.querySelector('#avatar-crop-stage');
        var img = dlg.querySelector('#avatar-crop-img');
        var zoom = dlg.querySelector('#avatar-crop-zoom');
        var okBtn = dlg.querySelector('#avatar-crop-ok');
        var cancelBtn = dlg.querySelector('#avatar-crop-cancel');
        var W = src.naturalWidth, H = src.naturalHeight;
        var S = 0, base = 1, z = 1, cx = W / 2, cy = H / 2; // cx,cy = photo point under the circle's centre
        var pointers = {}, startDist = 0, startZ = 1, last = null, done = false;
        img.src = url;
        zoom.value = '1';

        function size() { S = stage.clientWidth || 280; base = S / Math.min(W, H); }
        function clamp() {
          var half = S / 2 / (base * z); // half the circle's width, in photo pixels
          cx = Math.min(Math.max(cx, half), W - half);
          cy = Math.min(Math.max(cy, half), H - half);
        }
        function draw() {
          clamp();
          var k = base * z;
          img.style.width = (W * k) + 'px';
          img.style.height = (H * k) + 'px';
          img.style.transform = 'translate(' + (S / 2 - cx * k) + 'px,' + (S / 2 - cy * k) + 'px)';
        }
        function setZoom(v) { z = Math.min(Math.max(v, 1), 4); zoom.value = String(z); draw(); }
        function dist() {
          var p = Object.keys(pointers).map(function(id) { return pointers[id]; });
          return p.length < 2 ? 0 : Math.hypot(p[0].x - p[1].x, p[0].y - p[1].y);
        }
        function onDown(e) {
          stage.setPointerCapture(e.pointerId);
          pointers[e.pointerId] = { x: e.clientX, y: e.clientY };
          last = { x: e.clientX, y: e.clientY };
          if (Object.keys(pointers).length === 2) { startDist = dist(); startZ = z; }
        }
        function onMove(e) {
          if (!pointers[e.pointerId]) return;
          pointers[e.pointerId] = { x: e.clientX, y: e.clientY };
          var n = Object.keys(pointers).length;
          if (n >= 2 && startDist) { setZoom(startZ * dist() / startDist); return; }
          if (n === 1 && last) {
            var k = base * z;
            cx -= (e.clientX - last.x) / k;
            cy -= (e.clientY - last.y) / k;
            last = { x: e.clientX, y: e.clientY };
            draw();
          }
        }
        function onUp(e) {
          delete pointers[e.pointerId];
          var ids = Object.keys(pointers);
          last = ids.length ? { x: pointers[ids[0]].x, y: pointers[ids[0]].y } : null;
          if (ids.length < 2) startDist = 0;
        }
        function onWheel(e) { e.preventDefault(); setZoom(z * (e.deltaY < 0 ? 1.08 : 1 / 1.08)); }
        function onZoom() { setZoom(parseFloat(zoom.value) || 1); }
        function onResize() { size(); draw(); }
        function finish(blob) {
          if (done) return;
          done = true;
          stage.removeEventListener('pointerdown', onDown);
          stage.removeEventListener('pointermove', onMove);
          stage.removeEventListener('pointerup', onUp);
          stage.removeEventListener('pointercancel', onUp);
          stage.removeEventListener('wheel', onWheel);
          zoom.removeEventListener('input', onZoom);
          window.removeEventListener('resize', onResize);
          okBtn.removeEventListener('click', onOk);
          cancelBtn.removeEventListener('click', onCancel);
          dlg.removeEventListener('cancel', onCancel);
          if (dlg.open) dlg.close();
          URL.revokeObjectURL(url);
          resolve(blob);
        }
        function onOk() {
          var side = S / (base * z);
          var out = document.createElement('canvas');
          out.width = AVATAR_OUT; out.height = AVATAR_OUT;
          var ctx = out.getContext('2d');
          ctx.fillStyle = '#ffffff';
          ctx.fillRect(0, 0, AVATAR_OUT, AVATAR_OUT);
          ctx.imageSmoothingQuality = 'high';
          ctx.drawImage(src, cx - side / 2, cy - side / 2, side, side, 0, 0, AVATAR_OUT, AVATAR_OUT);
          out.toBlob(function(b) {
            if (b && b.type === 'image/webp') { finish(b); return; }
            out.toBlob(function(j) { finish(j); }, 'image/jpeg', 0.9);
          }, 'image/webp', 0.9);
        }
        function onCancel(e) { if (e) e.preventDefault(); finish(null); }

        stage.addEventListener('pointerdown', onDown);
        stage.addEventListener('pointermove', onMove);
        stage.addEventListener('pointerup', onUp);
        stage.addEventListener('pointercancel', onUp);
        stage.addEventListener('wheel', onWheel, { passive: false });
        zoom.addEventListener('input', onZoom);
        window.addEventListener('resize', onResize);
        okBtn.addEventListener('click', onOk);
        cancelBtn.addEventListener('click', onCancel);
        dlg.addEventListener('cancel', onCancel);
        if (!dlg.open) dlg.showModal();
        size(); z = 1; draw();
      };
      src.src = url;
    });
  }
  psExport('cropAvatar', cropAvatar);

  var avatarBtn = document.getElementById('edit-avatar-btn');
  var avatarInput = document.getElementById('edit-avatar-input');
  if (avatarBtn && avatarInput) {
    avatarBtn.addEventListener('click', function() {
      avatarInput.click();
    });
    avatarInput.addEventListener('change', function() {
      var file = this.files[0];
      this.value = ''; // picking the same photo again still opens the frame
      if (!file) return;
      if (file.size > 20 * 1024 * 1024) {
        showToast(t('avatar_too_large'), true);
        return;
      }
      var sb = window._supabaseClient;
      if (!sb || !window._currentUser) return;

      cropAvatar(file).then(function(blob) {
        if (!blob) return null; // cancelled: keep the current icon
        avatarBtn.textContent = t('avatar_uploading');
        avatarBtn.disabled = true;
        var isWebp = blob.type === 'image/webp';
        var path = 'avatars/' + window._currentUser.id + '/' + Date.now() + (isWebp ? '.webp' : '.jpg');
        return sb.storage.from('gallery-images').upload(path, blob, {
          contentType: isWebp ? 'image/webp' : 'image/jpeg',
          upsert: true
        }).then(function(res) {
          if (res.error) throw res.error;
          var publicUrl = sb.storage.from('gallery-images').getPublicUrl(path).data.publicUrl;
          window._editAvatarUrl = publicUrl;
          renderAvatar(document.getElementById('edit-avatar-preview'), publicUrl);
          showToast(t('toast_avatar_uploaded'));
        });
      }).catch(function(err) {
        showToast(t('avatar_upload_failed') + ': ' + (err.message || err), true);
      }).finally(function() {
        avatarBtn.textContent = t('avatar_upload_btn');
        avatarBtn.disabled = false;
      });
    });
  }

  // Instagram / X boxes: "@" is fixed in front of the box (12-01), so an @ or ＠ typed or pasted at the start
  // is dropped at once and never shows twice; a pasted profile URL becomes its handle
  function snsFieldValue(v, kind) {
    var raw = String(v || '').trim();
    return snsHandle(raw, kind) || raw.replace(/^[\s@＠]+/, '');
  }
  [['edit-sns-instagram', 'ig'], ['edit-sns-twitter', 'x']].forEach(function(f) {
    var box = document.getElementById(f[0]);
    if (!box) return;
    box.addEventListener('input', function() {
      var v = box.value, nv = v.replace(/^[\s@＠]+/, '');
      if (/^(?:https?:|\/\/|(?:www\.|m\.|mobile\.)?(?:instagram\.com|instagr\.am|x\.com|twitter\.com)\/)/i.test(nv)) nv = snsHandle(nv, f[1]) || nv;
      if (nv !== v) box.value = nv;
    });
    box.addEventListener('blur', function() { box.value = snsFieldValue(box.value, f[1]); });
  });

  // Save profile
  var saveBtn = document.getElementById('edit-profile-save');
  if (saveBtn) {
    saveBtn.addEventListener('click', function() {
      var sb = window._supabaseClient;
      if (!sb || !window._currentUser) return;

      // saved as the bare handle; something that is not a handle is not saved (its link would not open)
      var igRaw = document.getElementById('edit-sns-instagram').value.trim();
      var xRaw = document.getElementById('edit-sns-twitter').value.trim();
      var igVal = snsHandle(igRaw, 'ig'), xVal = snsHandle(xRaw, 'x');
      if (igRaw && !igVal) { showToast('Instagram のユーザー名を確かめてください（英数字・ . ・ _ 、30文字まで）', true); return; }
      if (xRaw && !xVal) { showToast('X のユーザー名を確かめてください（英数字・ _ 、15文字まで）', true); return; }

      saveBtn.textContent = '保存中...';
      saveBtn.disabled = true;

      var usernameVal = document.getElementById('edit-username').value.trim() || null;
      sb.rpc('upsert_profile', {
        p_display_name: document.getElementById('edit-display-name').value.trim(),
        p_bio: document.getElementById('edit-bio').value.trim(),
        p_sns_instagram: igVal,
        p_sns_twitter: xVal,
        p_avatar_url: window._editAvatarUrl || '',
        p_username: usernameVal
      }).then(function(res) {
        if (res.error) {
          showToast('保存に失敗しました: ' + res.error.message, true);
        } else if (res.data && res.data.success === false) {
          showToast(res.data.error || '保存に失敗しました', true);
        } else {
          showToast(t('toast_profile_saved'));
          // a name saved here is a name chosen here: not asked again (11-28)
          if (window.aoNameChosen) window.aoNameChosen(document.getElementById('edit-display-name').value.trim());
          // Use @username URL if available
          if (usernameVal) {
            navigateTo('profile', { username: usernameVal });
          } else {
            navigateTo('profile', { userId: window._currentUser.id });
          }
        }
      }).finally(function() {
        saveBtn.textContent = '保存';
        saveBtn.disabled = false;
      });
    });
  }

  // Logout button on profile view page
  var profileLogoutBtn = document.getElementById('profile-logout-btn');
  if (profileLogoutBtn) {
    profileLogoutBtn.addEventListener('click', function() {
      if (typeof window.aoSignOut === 'function') { window.aoSignOut({ toTop: true }); return; }
      var sb = window._supabaseClient;
      if (sb) {
        sb.auth.signOut().then(function() {
          window._currentUser = null;
          if (typeof updateLoginUI === 'function') updateLoginUI();
          navigateTo('top');
          showToast('ログアウトしました');
        });
      }
    });
  }

  // Logout button on edit page
  var logoutEditBtn = document.getElementById('edit-profile-logout');
  if (logoutEditBtn) {
    logoutEditBtn.addEventListener('click', function() {
      if (typeof window.aoSignOut === 'function') { window.aoSignOut({ toTop: true }); return; }
      var sb = window._supabaseClient;
      if (sb) {
        sb.auth.signOut().then(function() {
          window._currentUser = null;
          if (typeof updateLoginUI === 'function') updateLoginUI();
          navigateTo('top');
          showToast('ログアウトしました');
        });
      }
    });
  }

  // Handle initial route if page loaded on a profile URL
  var initState = parseRoute();
  if (initState.page === 'profile' && initState.userId) {
    window.loadProfilePage(initState.userId);
  } else if (initState.page === 'profile-edit') {
    window.loadProfileEditPage();
  }
})();

// ---- Lazy image loading with Intersection Observer ----
var _lazyObserver = null;
if ('IntersectionObserver' in window) {
  _lazyObserver = new IntersectionObserver(function(entries) {
    entries.forEach(function(entry) {
      if (entry.isIntersecting) {
        var img = entry.target;
        img.addEventListener('load', function() { img.classList.add('lazy-loaded'); });
        img.addEventListener('error', function() { img.style.display = 'none'; });
        // Use srcset if available, otherwise fallback to data-src
        var srcset = img.getAttribute('data-srcset');
        if (srcset) { img.srcset = srcset; img.removeAttribute('data-srcset'); }
        img.src = img.getAttribute('data-src');
        img.removeAttribute('data-src');
        _lazyObserver.unobserve(img);
      }
    });
  }, { rootMargin: '400px 0px', threshold: 0 });
}

function observeLazyImages(container) {
  if (!container) return;
  var imgs = container.querySelectorAll('img[data-src]');
  for (var i = 0; i < imgs.length; i++) {
    var img = imgs[i];
    img.setAttribute('loading', 'lazy');
    if (_lazyObserver) {
      _lazyObserver.observe(img);
    } else {
      // Fallback: load immediately if IntersectionObserver not supported
      img.addEventListener('load', function() { this.classList.add('lazy-loaded'); });
      img.addEventListener('error', function() { this.style.display = 'none'; });
      img.src = img.getAttribute('data-src');
      img.removeAttribute('data-src');
    }
  }
}
psExport('observeLazyImages', observeLazyImages);

// ---- Load cultivar thumbnails from gallery images ----
// Cached thumbnail map: cultivar_name -> storage_path (used by buildRowHtml)
var _thumbMap = {};
psExport('_thumbMap', _thumbMap);

var _thumbMapLoaded = false, _thumbMapLoading = false;
function loadCultivarThumbnails() {
  var sb = window._supabaseClient;
  var baseUrl = window._SUPABASE_URL;
  if (!sb || !baseUrl) return;
  if (_thumbMapLoading) return;   // one list at a time (the photo picker may ask while the first is on its way)
  // Skip if already loaded (prevent redundant full-table fetches)
  if (_thumbMapLoaded && Object.keys(_thumbMap).length > 0) {
    (window._generaData || []).forEach(function(gObj) {
      var section = document.getElementById('genus-' + gObj.slug);
      if (section) paginateGenus(section);
    });
    // a photo added in this visit is already in the map: the pages that draw from it draw again
    document.dispatchEvent(new CustomEvent('ao:thumbs'));
    if (typeof window.refreshEntriesLedger === 'function') window.refreshEntriesLedger();
    return;
  }
  // each plant's first photo in its page's order: a photo added later goes first (12-02), so the lists change
  _thumbMapLoading = true;
  sb.from('cultivar_images')
    .select('cultivar_name, storage_path, created_at, user_id')
    .order('display_order', { ascending: true })
    .order('created_at', { ascending: false })
    .then(function(res) {
      _thumbMapLoaded = true; _thumbMapLoading = false;
      window._thumbsReady = true;   // read by the photo picker: from here on, no thumbnail means no photo
      if (res.error || !res.data) { document.dispatchEvent(new CustomEvent('ao:thumbs')); return; }
      // for 「前回から」 (T124); photos of a genus the site does not show yet are not counted (11-30)
      var shownG = (window._generaData || []).map(function(g) { return g.name; });
      window._photoTimes = res.data.filter(function(img) { return !shownG.length || shownG.indexOf(String(img.cultivar_name || '').split(' ')[0]) !== -1; }).map(function(img) { return img.created_at; });
      res.data.forEach(function(img) {
        if (!_thumbMap[img.cultivar_name] && !/^pv:/.test(img.storage_path || '') && !(window.aoBlocks && window.aoBlocks.hides(img.user_id))) {
          _thumbMap[img.cultivar_name] = img.storage_path;
        }
      });
      if (typeof window.renderStoryOfDay === 'function') window.renderStoryOfDay();
      document.dispatchEvent(new CustomEvent('ao:thumbs'));   // pages that sort by having a photo draw again
      if (typeof window.refreshEntriesLedger === 'function') window.refreshEntriesLedger(); // new entries / people / places
      // Re-render all genus pages to apply thumbnails
      (window._generaData || []).forEach(function(gObj) {
        var section = document.getElementById('genus-' + gObj.slug);
        if (section) paginateGenus(section);
      });
    }, function() { _thumbMapLoading = false; });
}
psExport('loadCultivarThumbnails', loadCultivarThumbnails);

// ---- Share button ----
// Share the page itself on aroidorigins.com: its static stub carries the OG tags and the share card.
// (The old Supabase share function returned HTML as text/plain; it now only redirects old links here.)
// Quotes are percent-encoded so X's auto-link keeps the closing ' of 'Ace of Spades'.
function getShareUrl(cultivarName) {
  var display = String(cultivarName || '').replace(' [Seedling]', '');
  var genus = display.split(' ')[0].toLowerCase();
  var rest = display.replace(/^\S+\s*/, '');
  var enc = function(s) { return encodeURIComponent(s).replace(/'/g, '%27'); };
  // the new address form has no quotes at all (item 8, 11-26); a name outside plain Latin keeps the encoded form
  var seg = window.EntryMeta && window.EntryMeta.slug ? window.EntryMeta.slug(rest) : null;
  return 'https://aroidorigins.com/' + enc(genus) + '/' + (seg || enc(rest)) + '/';
}
window.getShareUrl = getShareUrl;

document.addEventListener('click', function(e) {
  var btn = e.target.closest('#share-btn');
  if (!btn) {
    // Close share menu if clicking elsewhere
    var menu = document.getElementById('share-menu');
    if (menu && !e.target.closest('#share-menu')) {
      menu.classList.add('hidden');
      var sbEl = document.getElementById('share-btn');
      if (sbEl) sbEl.setAttribute('aria-expanded', 'false');
    }
    return;
  }
  var h1 = document.querySelector('#page-cultivar h1');
  if (!h1) return;
  var name = h1Key(h1);
  // Use the DB name (includes " [Seedling]" suffix) so the OGP function finds the record
  var detailPageEl = document.getElementById('page-cultivar');
  var dbName = (detailPageEl && detailPageEl.getAttribute('data-cultivar-dbname')) || name;
  var shareUrl = getShareUrl(dbName);
  // Share text = name + cite line (記載者 · 年 · 産地 / 作出者 · 年) when we have one
  var cite = '';
  try {
    var _entry = window.cultivarData && cultivarData[dbName];
    var _etype = _entry && (_entry._type || (_entry._meta && _entry._meta.type));
    if (_entry && window.entryCiteLine) { var _ta = document.createElement('textarea'); _ta.innerHTML = String(window.entryCiteLine(dbName, _entry, _etype || 'species') || '').replace(/<[^>]+>/g, ''); cite = _ta.value.trim(); }
  } catch (e) { cite = ''; }
  var text = cite ? name + ' — ' + cite + ' | Aroid Origins' : name + ' | Aroid Origins';
  function trackShare(channel) {
    if (typeof gtag === 'function') gtag('event', 'share_click', { cultivar: name, channel: channel });
  }

  // Mobile: the OS share sheet (LINE, Instagram, etc. live there)
  if (navigator.share) {
    trackShare('native');
    aoShareOrCopy({ title: text, text: text, url: shareUrl }, shareUrl, null, function() { showToast('URLをコピーしました'); });
    return;
  }

  // Desktop: show share menu
  var menu = document.getElementById('share-menu');
  if (!menu) return;
  var encodedUrl = encodeURIComponent(shareUrl);
  var encodedText = encodeURIComponent(text);
  // PC: one mono row — X · Facebook · URLコピー (Facebook = the groups where primary sources live)
  menu.innerHTML =
    '<a href="https://twitter.com/intent/tweet?text=' + encodedText + '&url=' + encodedUrl + '" target="_blank" rel="noopener" class="share-menu__link mono" data-channel="x">X</a>' +
    '<span class="share-menu__sep mono" aria-hidden="true">·</span>' +
    '<a href="https://www.facebook.com/sharer/sharer.php?u=' + encodedUrl + '" target="_blank" rel="noopener" class="share-menu__link mono" data-channel="facebook">Facebook</a>' +
    '<span class="share-menu__sep mono" aria-hidden="true">·</span>' +
    '<button type="button" class="share-menu__link mono share-copy-btn" data-channel="copy">URLコピー</button>';
  menu.querySelectorAll('[data-channel]').forEach(function(el) {
    el.addEventListener('click', function() { trackShare(el.getAttribute('data-channel')); });
  });
  menu.classList.toggle('hidden');
  btn.setAttribute('aria-expanded', menu.classList.contains('hidden') ? 'false' : 'true');

  // Copy URL handler
  menu.querySelector('.share-copy-btn').addEventListener('click', function() {
    aoCopyText(shareUrl, function() {
      showToast('URLをコピーしました');
      menu.classList.add('hidden');
    });
  });
});


// ---- Render origin cards from data ----
// Helper: extract formula from origins array and set on data object
function extractFormula(data) {
  if (!data || !data.origins) return;
  data.origins.forEach(function(o) {
    if (o && o._type === 'formula' && o.formula) data.formula = o.formula;
  });
}

// ---- Shared helpers (used by buildRowHtml, renderOrigins, detail page, etc.) ----
function getBadgeInfo(type, name) {
  var cls = type === 'species' ? 'badge--species' : (type === 'hybrid' ? 'badge--hybrid' : (type === 'seedling' ? 'badge--seedling' : 'badge--clone'));
  // one set of words everywhere: 原種 · Hybrid · Clone · 実生 (sp./aff. are part of the name, not the badge)
  var txt = type === 'species' ? (currentLang === 'en' ? 'Species' : '原種') : (type === 'hybrid' ? 'Hybrid' : (type === 'seedling' ? (currentLang === 'en' ? 'Seedling' : '実生') : 'Clone'));
  return { cls: cls, txt: txt };
}
psExport('getBadgeInfo', getBadgeInfo);

function getTrustClass(pct) {
  return pct >= 70 ? 'trust--high' : (pct >= 40 ? 'trust--mid' : 'trust--low');
}
// a record's head in words, not codes (owner, 12-04: 「出典 S · 95%」 read as a code). The source kind by its tier,
// the trust as 高 / 中 / 低 on the same lines as getTrustClass; the number stays in the tooltip
var TIER_WORDS = {
  S: { jp: 'IPNI・POWO', en: 'IPNI · POWO' },
  A: { jp: '学術論文', en: 'journal paper' },
  B: { jp: '園芸書・学会資料', en: 'books · societies' },
  C: { jp: 'コレクターの情報', en: 'collectors' },
  D: { jp: '未確認の情報', en: 'unconfirmed' }
};
function tierWords(tier) {
  var w = TIER_WORDS[String(tier || '').toUpperCase()];
  var en = typeof currentLang !== 'undefined' && currentLang === 'en';
  return w ? (en ? 'Source: ' + w.en : '出典：' + w.jp) : (en ? 'Source ' + tier : '出典 ' + tier);
}
function trustWords(pct) {
  var en = typeof currentLang !== 'undefined' && currentLang === 'en';
  var lv = pct >= 70 ? (en ? 'high' : '高') : pct >= 40 ? (en ? 'medium' : '中') : (en ? 'low' : '低');
  return en ? 'Trust: ' + lv : '信頼度 ' + lv;
}
window.trustWords = trustWords;

// Darkened so white text passes WCAG AA on every tier chip
var TIER_COLORS = { S: '#6d28d9', A: '#1d4ed8', B: '#047857', C: '#b45309', D: '#b91c1c' };
function renderTierBadge(tier, name, labelJp) {
  var color = TIER_COLORS[tier] || '#6b7280';
  var h = '<div class="origin-card__source-item mb-xs">';
  h += '<span class="tier-badge" style="background:' + color + '">Tier ' + tier + '</span> ';
  h += '<span class="font-semibold">' + name + '</span>';
  if (labelJp) h += ' <span class="text-gray font-xs-btn">(' + labelJp + ')</span>';
  h += '</div>';
  return h;
}

// a vote goes to the record by its id (由来モデル 11-30); data-origin-idx is the record's place in the stored list,
// kept only for a record that has no id yet. myVote: the signed-in person's own vote on it, marked as pressed
function renderVoteButtons(rawIdx, votes, originId, myVote) {
  var agreeCount = votes ? votes.agree : 0;
  var disagreeCount = votes ? votes.disagree : 0;
  var ref = (originId ? ' data-origin-id="' + escHtml(String(originId)) + '"' : '') + ' data-origin-idx="' + rawIdx + '"';
  var h = '<button class="vote-btn' + (myVote === 'agree' ? ' vote-btn--active' : '') + '"' + ref + ' data-vote="agree" aria-pressed="' + (myVote === 'agree') + '" aria-label="' + t('vote_agree') + ' (' + agreeCount + ')">' + escHtml(t('vote_word_agree')) + (agreeCount > 0 ? ' <span class="vote-btn__badge">' + agreeCount + '</span>' : '') + '</button>';
  h += '<button class="vote-btn vote-btn--down' + (myVote === 'disagree' ? ' vote-btn--active-down' : '') + '"' + ref + ' data-vote="disagree" aria-pressed="' + (myVote === 'disagree') + '" aria-label="' + t('vote_disagree') + ' (' + disagreeCount + ')">' + escHtml(t('vote_word_disagree')) + (disagreeCount > 0 ? ' <span class="vote-btn__badge">' + disagreeCount + '</span>' : '') + '</button>';
  return h;
}

// The signed-in person's own 正確 / 疑問 (12-13): read once per plant and person, so the pressed button stays
// marked when the page is opened again. Before, the mark went away on reload and a second tap (which takes a
// vote back) could remove a vote without the person knowing. Only their own rows are asked for.
var _myOriginVotes = {};      // '<user id>|<name>' -> { '<record id>' or 'idx:<n>': 'agree' | 'disagree' }
var _myOriginVotesBusy = {};
var _myOriginVotesTouched = {};   // records voted on in this visit (their state came from the vote's answer)
function myVotesKey(name) {
  var u = window._currentUser;
  return u && u.id ? u.id + '|' + String(name || '').replace(' [Seedling]', '') : '';
}
function myOriginVote(name, originId, rawIdx) {
  var m = _myOriginVotes[myVotesKey(name)];
  if (!m) return null;
  return m[originId ? String(originId) : 'idx:' + rawIdx] || null;
}
// the vote button answered: keep the person's vote as the server now has it
window.aoSetMyOriginVote = function(name, originId, rawIdx, vote) {
  var key = myVotesKey(name);
  if (!key) return;
  var m = _myOriginVotes[key] || (_myOriginVotes[key] = {});
  var k = originId ? String(originId) : 'idx:' + rawIdx;
  (_myOriginVotesTouched[key] || (_myOriginVotesTouched[key] = {}))[k] = true;
  if (vote === 'agree' || vote === 'disagree') m[k] = vote; else delete m[k];
};
function paintMyOriginVotes(container, name) {
  if (!container) return;
  container.querySelectorAll('.vote-group').forEach(function(g) {
    var a = g.querySelector('[data-vote="agree"]'), d = g.querySelector('[data-vote="disagree"]');
    if (!a) return;
    var v = myOriginVote(name, a.getAttribute('data-origin-id'), a.getAttribute('data-origin-idx'));
    a.classList.toggle('vote-btn--active', v === 'agree'); a.setAttribute('aria-pressed', String(v === 'agree'));
    if (d) { d.classList.toggle('vote-btn--active-down', v === 'disagree'); d.setAttribute('aria-pressed', String(v === 'disagree')); }
  });
}
function loadMyOriginVotes(name, container) {
  var sb = window._supabaseClient, u = window._currentUser, key = myVotesKey(name);
  if (!sb || !key || !container || !container.querySelector('.vote-group')) return;
  if (_myOriginVotes[key]) { paintMyOriginVotes(container, name); return; }
  if (_myOriginVotesBusy[key]) return;
  _myOriginVotesBusy[key] = true;
  var base = String(name).replace(' [Seedling]', '');
  var names = [base, base + ' [Seedling]']; if (names.indexOf(name) === -1) names.push(name);
  sb.from('origin_votes').select('origin_id, origin_idx, vote_type').eq('user_id', u.id).in('cultivar_name', names).limit(1000).then(function(res) {
    delete _myOriginVotesBusy[key];
    if (res.error || !res.data) return;
    // a vote pressed while this was on its way stays as the server answered it then
    var m = _myOriginVotes[key] || {}, touched = _myOriginVotesTouched[key] || {};
    res.data.forEach(function(r) {
      var k = r.origin_id ? String(r.origin_id) : (r.origin_idx != null ? 'idx:' + r.origin_idx : '');
      if (k && !touched[k]) m[k] = r.vote_type;
    });
    _myOriginVotes[key] = m;
    if (container.getAttribute('data-records-for') === name && myVotesKey(name) === key) paintMyOriginVotes(container, name);
  }, function() { delete _myOriginVotesBusy[key]; });
}
// signed in or out on the page: the marks follow (another person's votes are never shown)
document.addEventListener('ao:auth', function() {
  var c = document.getElementById('origins-container');
  var name = c && c.getAttribute('data-records-for');
  if (!name) return;
  paintMyOriginVotes(c, name);
  loadMyOriginVotes(name, c);
  // the records were drawn before the look was known (12-20 便1: 出典なし as a chip in the new look)
  setTimeout(function() {
    if (c.getAttribute('data-records-for') !== name || c._aoNew === !!(window.aoNewUi && window.aoNewUi()) || !cultivarData[name]) return;
    renderOriginsInner(name, c);
  }, 0);
});

function renderOrigins(cultivarName) {
  var container = document.getElementById('origins-container');
  if (!container) return;
  var displayName = cultivarName.replace(' [Seedling]', '');
  var _sb = window._supabaseClient;

  // Show loading state — only for another plant: the same plant drawn again keeps its text until the new one
  // arrives, so a page opened from a shared link does not blank when the full archive comes in (board 11 T164)
  if (container.getAttribute('data-for') !== displayName || !container.children.length) {
    container.innerHTML = '<div class="p-xl">' + skeletonLines(4) + '</div>';
  }
  container.setAttribute('data-for', displayName);

  if (!_sb) {
    // No Supabase: use local data only
    var localKey = cultivarData[cultivarName] ? cultivarName :
      (cultivarData[cultivarName + ' [Seedling]'] ? cultivarName + ' [Seedling]' : cultivarName);
    renderOriginsInner(localKey, container);
    return;
  }

  // Build query: try name variants
  var query;
  {
    var namesToTry = [displayName];
    if (displayName.indexOf('[Seedling]') === -1) namesToTry.push(displayName + ' [Seedling]');
    if (cultivarName !== displayName && namesToTry.indexOf(cultivarName) === -1) namesToTry.push(cultivarName);
    query = _sb.from('cultivars')
      .select('id, cultivar_name, origins, ai_status, type, user_id, created_at, is_private')
      .in('cultivar_name', namesToTry)
      .limit(1);
  }

  query.then(function(res) {
      var row = res.data && res.data[0];
      if (!row) {
        container.innerHTML = '<div class="text-center text-muted p-xl">この品種の由来情報はまだ登録されていません。</div>';
        return;
      }
      var dbKey = row.cultivar_name;
      // Populate cultivarData from DB
      if (!cultivarData[dbKey]) {
        cultivarData[dbKey] = { origins: row.origins || [], _type: row.type, _userId: row.user_id, _created_at: row.created_at, _id: row.id, _isPrivate: !!row.is_private };
      } else {
        cultivarData[dbKey].origins = row.origins || [];
        if (!cultivarData[dbKey]._type) cultivarData[dbKey]._type = row.type;
        if (!cultivarData[dbKey]._userId) cultivarData[dbKey]._userId = row.user_id;
        if (!cultivarData[dbKey]._id) cultivarData[dbKey]._id = row.id;
      }
      // Extract formula from origins
      extractFormula(cultivarData[dbKey]);
      // Set poster name
      if (row.user_id && window._profileCache && window._profileCache[row.user_id]) {
        cultivarData[dbKey]._posterName = window._profileCache[row.user_id];
      }
      renderOriginsInner(dbKey, container);
      // the owner's seedling: a parent photo still in the other bucket (public for a private seedling, from
      // before 12-13) is moved where it belongs; nothing happens for anyone else
      if (row.type === 'seedling' && window.aoSyncParentPhotos) {
        window.aoSyncParentPhotos(row).then(function(n) {
          if (n && container.getAttribute('data-records-for') === dbKey) renderOriginsInner(dbKey, container);
        });
      }
    })
    .catch(function(err) {
      console.warn('renderOrigins fetch error:', err);
      // Fallback to local data
      var localKey = cultivarData[cultivarName] ? cultivarName :
        (cultivarData[cultivarName + ' [Seedling]'] ? cultivarName + ' [Seedling]' : cultivarName);
      renderOriginsInner(localKey, container);
    });
}

// Only allow http(s) URLs in generated href attributes (blocks javascript: etc.)
function safeUrl(u) {
  u = String(u || '');
  return /^https?:\/\//i.test(u) ? u : '';
}

// Render structured origin fields as HTML
function renderStructuredOrigin(s) {
  var h = '';
  // (origin_type badge dropped: cultivars.type is the single source of truth — BOARD §3)
  if (s.origin_type === 'species') {
    // 分類詳細（サブカテゴリ）
    if (s.species_subcategory && s.species_subcategory !== 'species') {
      var subLabels = { sp: 'sp.', ssp: 'ssp.', cf: 'cf.', aff: 'aff.' };
      h += '<div class="structured-field"><span class="structured-field__label">分類</span><span class="structured-field__value" style="font-style:italic;">' + escHtml(subLabels[s.species_subcategory] || s.species_subcategory) + '</span></div>';
    }
    // 記載情報
    var hasPublication = s.species_name || s.author_name || s.publication_year;
    if (hasPublication) {
      h += '<div class="structured-section">';
      h += '<div class="structured-section__title">記載情報</div>';
      h += '<div class="structured-fields">';
      if (s.species_name) h += '<div class="structured-field"><span class="structured-field__label">種名</span><span class="structured-field__value">' + escHtml(s.species_name) + '</span></div>';
      if (s.author_name) h += '<div class="structured-field"><span class="structured-field__label">' + t('spec_author') + '</span><span class="structured-field__value">' + escHtml(s.author_name) + '</span></div>';
      if (s.publication_year) h += '<div class="structured-field"><span class="structured-field__label">発表年</span><span class="structured-field__value">' + escHtml(s.publication_year) + '</span></div>';
      h += '</div></div>';
    }
    // 採取情報
    var hasCollection = s.collector || s.collection_year || s.type_locality;
    if (hasCollection) {
      h += '<div class="structured-section">';
      h += '<div class="structured-section__title">採集情報</div>';
      h += '<div class="structured-fields">';
      if (s.collector) h += '<div class="structured-field"><span class="structured-field__label">' + t('spec_collector') + '</span><span class="structured-field__value">' + escHtml(s.collector) + '</span></div>';
      if (s.collection_year) h += '<div class="structured-field"><span class="structured-field__label">採集年</span><span class="structured-field__value">' + escHtml(s.collection_year) + '</span></div>';
      if (s.type_locality) h += '<div class="structured-field"><span class="structured-field__label">' + t('spec_locality') + '</span><span class="structured-field__value">' + escHtml(s.type_locality) + '</span></div>';
      h += '</div></div>';
    }
    if (s.known_habitats) h += '<div class="structured-section"><div class="structured-section__title">' + t('spec_habitat') + '</div><div class="structured-field__value">' + escHtml(s.known_habitats) + '</div></div>';
  } else if (s.origin_type === 'clone') {
    if (s.namer) h += '<div class="structured-field"><span class="structured-field__label">' + t('spec_namer') + '</span><span class="structured-field__value">' + escHtml(s.namer) + '</span></div>';
    if (s.naming_year) h += '<div class="structured-field"><span class="structured-field__label">名付けた年</span><span class="structured-field__value">' + escHtml(s.naming_year) + '</span></div>';
  } else if (s.origin_type === 'hybrid') {
    if (s.breeder) h += '<div class="structured-field"><span class="structured-field__label">作出者</span><span class="structured-field__value">' + (window.aoLinkPeople ? window.aoLinkPeople(s.breeder) : escHtml(s.breeder)) + '</span></div>';
    if (s.naming_year) h += '<div class="structured-field"><span class="structured-field__label">名付けた年</span><span class="structured-field__value">' + escHtml(s.naming_year) + '</span></div>';
  } else if (s.origin_type === 'seedling') {
    if (s.breeder) h += '<div class="structured-field"><span class="structured-field__label">作出者</span><span class="structured-field__value"><a href="#" class="text-primary no-decoration breeder-link" data-breeder="' + escHtml(s.breeder) + '">' + escHtml(s.breeder) + '</a></span></div>';
    if (s.sowing_date) h += '<div class="structured-field"><span class="structured-field__label">播種日</span><span class="structured-field__value">' + escHtml(s.sowing_date) + '</span></div>';
  }
  // 補足欄 (all types)
  if (s.notes) h += '<div class="structured-section"><div class="structured-section__title">補足</div><div class="structured-field__value">' + escHtml(s.notes) + '</div></div>';
  // 引用リンク (all types)
  if (s.citation_links && s.citation_links.length > 0) {
    h += '<div class="structured-section"><div class="structured-section__title">引用</div>';
    s.citation_links.forEach(function(link) {
      var url = safeUrl(typeof link === 'string' ? link : link.url);
      var label = (typeof link === 'object' && link.label) ? link.label : url;
      if (url) h += '<div class="structured-citation"><a href="' + escHtml(url) + '" target="_blank" rel="noopener">' + escHtml(label) + '</a></div>';
    });
    h += '</div>';
  }
  return h;
}

function buildFormulaHtml(data, isSeedling, _sb) {
  var en = typeof currentLang !== 'undefined' && currentLang === 'en';
  var noPhoto = '<div class="parent-photo-placeholder">No Photo</div>';

  // 12-15 (改善提案 2): the round photo loads a small copy (the deploy-time /p/ copy, 240px wide) and opens the
  // original as before on a tap; it is a button now, so Enter / Space open it too. The words follow the language
  // switch (they read 「Mother (母)」 in both languages).
  function parentBlock(role, name, photoPath) {
    var label = role === 'mother' ? (en ? 'Mother' : '母株') : (en ? 'Father' : '父株');
    var h = '<div class="flex-center-md min-w-0">';
    if (isSeedling) {
      if (photoPath && _sb) {
        // a private seedling's parent photo (pv:) gets a signed address after drawing (12-13)
        var pv = /^pv:/.test(photoPath);
        var full = window.aoParentPhotoUrl ? window.aoParentPhotoUrl(photoPath) : (pv ? '' : _sb.storage.from('gallery-images').getPublicUrl(photoPath).data.publicUrl);
        var small = (!pv && window.localPhotoUrl && window.localPhotoUrl(photoPath, 240)) || full;
        var open = en ? 'Enlarge the photo of the ' + label.toLowerCase() + ' plant' : label + 'の写真を拡大';
        var title = label + (name ? (en ? ': ' : '：') + name : '');
        h += '<div class="parent-photo-display flex-shrink-0"><button type="button" class="parent-photo-open" aria-label="' + escHtml(open) + '" data-title="' + escHtml(title) + '">'
          + '<img class="has-photo parent-photo"' + (pv ? ' data-pv-parent="' + escHtml(photoPath) + '"' : '') + ' src="' + escHtml(small) + '"' + (full ? ' data-full="' + escHtml(full) + '"' : '')
          + ' alt="' + escHtml(label) + '" width="60" height="60" decoding="async" loading="lazy"></button></div>';
      } else {
        h += '<div class="parent-photo-display flex-shrink-0">' + noPhoto + '</div>';
      }
    }
    h += '<div class="min-w-0">';
    h += '<div class="text-xs text-muted mb-xs">' + label + '</div>';
    h += '<span class="formula-parent formula-parent-display">' + escHtml(name || '') + '</span>';
    h += '</div></div>';
    return h;
  }

  var fHtml = '<div class="formula-box mb-lg" style="justify-content:center;align-items:center;flex-direction:column;gap:var(--space-md);padding:var(--space-lg)">';
  fHtml += parentBlock('mother', data.formula.parentA, data.formula.motherPhoto);
  fHtml += '<span class="formula-operator">&times;</span>';
  fHtml += parentBlock('father', data.formula.parentB, data.formula.fatherPhoto);
  fHtml += '</div>';
  return fHtml;
}

// Who wrote a person's record (11-28): the writer's current profile name, linked to their profile page.
// 記録を追加 keeps author.user_id; the registrant's own words saved with a new page carry author 'User' and no id,
// so those fall back to the page's poster (cultivars.user_id). AI and database records name no person.
function recordWriter(origin, data) {
  var a = origin && origin.author;
  if (!origin || origin.source_type === 'ipni_powo' || (a && (a.isAI || a.official))) return null;
  var saved = a && a.name && a.name !== 'User' ? String(a.name) : '';
  var uid = (a && a.user_id) || (!saved && data && data._userId) || null;
  var cache = window._profileCache || {};
  var name = (uid && cache[uid]) || saved;
  return { uid: uid, name: name };
}
function recordWriterHtml(w) {
  if (!w || !w.name) return escHtml(t('record_by_user'));
  var label = escHtml(t('record_by_name_label')) + ' ';
  if (!w.uid) return label + escHtml(w.name);
  return label + '<a class="record__by" href="' + _basePath + 'profile/' + encodeURIComponent(w.uid) + '" data-nav="profile" data-userid="' + escHtml(w.uid) + '">' + escHtml(w.name) + '</a>';
}
// a story the team (運営) put up for the person who told it (12-05): 「話してくれた人: 名前 @Instagram · 許可を得て掲載 運営」.
// The name is theirs, as written; 運営 opens the contact page, as under the team's photos
function officialTellerHtml(a) {
  // a post the team made for its provider (12-05): the provider stands where the poster's name stands, 「投稿 名前」
  var label = a && a.role === 'provider' ? t('record_by_name_label') : '話してくれた人:';
  return officialCreditHtml(label, (a && a.teller) || '', (a && a.teller_instagram) || '', 'record');
}
// 「<label> 名前 @Instagram · 許可を得て掲載 運営」: under a 運営 record, and at the foot of an entry the team posted
function officialCreditHtml(label, name, ig, cls) {
  var raw = String(ig || '');
  var h = window.igHandle ? window.igHandle(raw) : (/^[A-Za-z0-9._]{1,30}$/.test(raw) ? raw : '');
  cls = cls || 'record';
  return '<span class="' + cls + '__teller">' + (label ? '<span>' + escHtml(label) + '</span> ' : '') + (name ? '<span data-ui-keep>' + escHtml(name) + '</span>' : '')
    + (h ? ' <a class="record__ig" href="https://www.instagram.com/' + escHtml(h) + '/" target="_blank" rel="noopener noreferrer nofollow" data-ui-keep>'
      + '<svg viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><rect x="2.5" y="2.5" width="19" height="19" rx="5"/><circle cx="12" cy="12" r="4.5"/><circle cx="17.5" cy="6.5" r="1" fill="currentColor" stroke="none"/></svg>@' + escHtml(h) + '</a>' : '')
    + '</span>' + (name ? ' · ' : ' ') + '<span class="record__official">' + (name ? '<span>許可を得て掲載</span> ' : '') + '<a href="' + _basePath + 'contact/" class="record__official-mark" data-nav="contact">運営</a></span>';
}
// writers whose names are not loaded yet (someone who added a record to another person's page): fetched once, then the records are drawn again
var _writerLookups = {};
function loadRecordWriters(origins, data, redraw) {
  var sb = window._supabaseClient;
  if (!sb) return;
  var cache = window._profileCache || (window._profileCache = {});
  var ids = [];
  (origins || []).forEach(function(o) {
    var w = recordWriter(o, data);
    if (w && w.uid && !cache[w.uid] && !_writerLookups[w.uid] && ids.indexOf(w.uid) === -1) ids.push(w.uid);
  });
  if (!ids.length) return;
  ids.forEach(function(id) { _writerLookups[id] = true; });
  sb.from('profiles').select('id, display_name').in('id', ids).then(function(res) {
    var got = false;
    ((res && res.data) || []).forEach(function(p) { if (p && p.id) { cache[p.id] = p.display_name || '名前未設定'; got = true; } });
    if (got) redraw();
  }, function() {});
}

function renderOriginsInner(cultivarName, container) {
  var data = cultivarData[cultivarName];
  var isSeedling = data && data._type === 'seedling';
  var _sb = window._supabaseClient;
  var originsHead = container.parentNode && container.parentNode.querySelector('h2.section-title');
  if (originsHead) {
    originsHead.style.display = '';
    // a seedling's record is the grower's own notes: 栽培メモ, not 由来の記録 (12-01)
    var headKey = isSeedling ? 'seedling_memo_title' : 'origins';
    if (originsHead.getAttribute('data-i18n') !== headKey) { originsHead.setAttribute('data-i18n', headKey); originsHead.textContent = t(headKey); }
  }
  if (isSeedling) {
    // the cross and the sowing day are on the label; here only what the grower wrote, without votes
    var notes = (data.origins || []).filter(function(o) { return o && !o._type; }).map(function(o) {
      var rt = window.RecordText ? window.RecordText.recordText(o, currentLang) : { text: o.body, state: 'ok' };
      return String((rt.state === 'pending' ? rt.original : rt.text) || (o.structured && o.structured.notes) || '').trim();
    }).filter(Boolean);
    if (!notes.length) {
      container.innerHTML = '';
      if (originsHead) originsHead.style.display = 'none';
      return;
    }
    container.innerHTML = '<div class="seedling-memo">' + notes.map(function(n) {
      return String(n).split(/\n\s*\n/).map(function(p) { return p.trim(); }).filter(Boolean)
        .map(function(p) { return '<p>' + italicizeSciNames(escHtml(p)).replace(/\n/g, '<br>') + '</p>'; }).join('');
    }).join('') + '</div>';
    return;
  }
  if (isSeedling && !(data && data.formula) && !(data && (data.origins || []).some(function(o) { return o && !o._type && (String(o.body || '').trim() || o.structured); }))) {
    // a seedling with nothing written yet: the cross formula and photos above say what there is (board 11 T153)
    container.innerHTML = '';
    if (originsHead) originsHead.style.display = 'none';
    return;
  }
  // while the AI looks the name up (a Clone posted without words), the page says so under the records (11-30)
  var researchingHtml = '';
  if (data && (data._aiStatus === 'researching' || data._aiStatus === 'pending')) {
    var upd = data._updatedAt ? new Date(data._updatedAt).getTime() : 0;
    if (!upd || Date.now() - upd < 72 * 3600 * 1000) researchingHtml = '<p class="record__researching mono">' + escHtml(t('gate_title_researching')) + '</p>';
  }
  if (!data || !data.origins || data.origins.length === 0) {
    container.innerHTML = researchingHtml || '<div class="text-center text-muted p-xl">' + t('no_origin_data') + '</div>';
    if (data && data.formula) {
      container.innerHTML = buildFormulaHtml(data, isSeedling, _sb) + container.innerHTML;
      if (window.aoFillParentPhotos) window.aoFillParentPhotos(container);
    }
    return;
  }

  var origins = data.origins.slice().sort(function(a, b) { return b.trust - a.trust; });
  var html = '';
  if (data.formula) {
    html += buildFormulaHtml(data, isSeedling, _sb);
  }

  function recordParagraphs(text) {
    return String(text || '').split(/\n\s*\n/).map(function(p) { return p.trim(); }).filter(Boolean)
      .map(function(p) { return '<p>' + italicizeSciNames(escHtml(p)).replace(/\n/g, '<br>') + '</p>'; }).join('');
  }
  origins.forEach(function(origin, i) {
    // the cross formula is drawn above; a record with no words, fields or sources is not drawn (board 11)
    if (!origin || origin._type === 'formula') return;
    // ブロック (12-22): a record written by a person hidden from me is not drawn
    var _bw = recordWriter(origin, data);
    if (_bw && _bw.uid && window.aoBlocks && window.aoBlocks.hides(_bw.uid)) return;
    var rawIdx = data.origins.indexOf(origin);
    if (!String(origin.body || '').trim() && !String(origin.body_en || '').trim() && !origin.structured && !(origin.sources || []).length) return;
    var rh = '';
    var trustNum = Math.max(0, Math.min(100, parseInt(origin.trust, 10) || 0));
    var isDb = origin.source_type === 'ipni_powo';
    var isUser = origin.source_type === 'manual' || (origin.author && origin.author.isAI === false && !isDb);
    var srcList = (origin.sources || []).filter(function(s) { return s && (s.url || s.text || s.label); });
    var hasSources = isDb || srcList.some(function(s) { return !!safeUrl(s.url || String(s.text || '').trim()); }) || !!safeUrl(origin.source_url || '');
    rh += '<article class="record" data-record-idx="' + i + '">';
    if (!isSeedling) {
      // header: 出典：IPNI・POWO · 信頼度 高 · 2026.04.02 — the source names are in the 情報元 line below;
      // 記録 N only when there is more than one record
      var meta = [];
      if (hasSources && origin.source_tier) meta.push(tierWords(origin.source_tier));
      var metaHtml = [];
      if (!isDb) {
        if (origin.author && origin.author.isAI) meta.push('AI');
        else if (origin.author && origin.author.official) metaHtml.push(officialTellerHtml(origin.author));
        else metaHtml.push(recordWriterHtml(recordWriter(origin, data)));
      }
      // 12-20 (便1, SPEC §2.3 E-c): the new look shows 出典なし as an ochre chip, so it is seen rather than lost in the line
      var noSrcChip = !hasSources && !!(window.aoNewUi && window.aoNewUi());
      if (!hasSources && !noSrcChip) meta.push(t('record_no_sources'));
      var recDate = origin.author && origin.author.date ? String(origin.author.date).slice(0, 10).replace(/-/g, '.') : '';
      rh += '<header class="record__head">';
      if (origins.length > 1) rh += '<span class="record__rank">' + (currentLang === 'en' ? 'Record ' : '記録 ') + (i + 1) + '</span>';
      // the writer's name is a link, so it is built as HTML; the rest of the line is text
      var metaParts = meta.map(escHtml);
      if (metaHtml.length) metaParts.splice(meta[0] && /^(出典|Source)[ ：:]/.test(meta[0]) ? 1 : 0, 0, metaHtml[0]);
      rh += '<span class="record__meta">' + metaParts.join(' · ') + (noSrcChip ? (metaParts.length ? ' ' : '') + '<span class="ao-chip ao-chip--wait">' + escHtml(t('record_no_sources')) + '</span>' : '') + '</span>';
      if (hasSources) rh += '<span class="record__trust ' + getTrustClass(trustNum) + '" data-trust-idx="' + rawIdx + '" title="' + trustNum + '%">' + escHtml(trustWords(trustNum)) + '</span>';
      if (recDate) rh += '<span class="record__date num">' + escHtml(recDate) + '</span>';
      rh += '</header>';
    }
    // body: the prose is the record; the field table only stands in when there is no prose
    // a person's words in the other language wait for the owner's approval of the translation (11-27): until then
    // the record says so, and the original is one tap away; no half-translated text is drawn
    var rt = window.RecordText ? window.RecordText.recordText(origin, currentLang) : { text: (currentLang === 'en' && origin.body_en) ? origin.body_en : origin.body, state: 'ok' };
    var bodyText = rt.text;
    if (rt.state === 'pending') {
      rh += '<div class="record__body record__body--pending"><p class="record__pending">' + escHtml(t('translation_pending')) + '</p>'
        + '<details class="record__original"><summary>' + escHtml(t('translation_show_original')) + '</summary>' + recordParagraphs(rt.original) + '</details></div>';
    } else if (bodyText && String(bodyText).trim()) {
      rh += '<div class="record__body">' + (rt.state === 'original' ? '<p class="record__orig-label mono">' + escHtml(t('translation_original_label')) + '</p>' : '') + recordParagraphs(bodyText) + '</div>';
    } else if (origin.structured) {
      rh += '<div class="record__body record__body--fields">' + renderStructuredOrigin(origin.structured) + '</div>';
    }
    // Sources: one mono label, then the links
    var srcHtml = '';
    srcList.forEach(function(src) {
      var text = src.text || src.label || src.url || '';
      var href = safeUrl(src.url);
      // a source with no name shows its site, not the whole address (a long address pushed the page sideways, yetlense 12-22)
      var _host = /^https?:\/\/([^\/?#]+)/i.exec(String(text).trim());
      if (_host) { if (!href) href = safeUrl(String(text).trim()); text = _host[1].replace(/^www\./, ''); }
      if (!text) return;
      srcHtml += '<span class="record__source">' + (href ? '<a href="' + escHtml(href) + '" target="_blank" rel="noopener">' + escHtml(text) + '</a>' : escHtml(text)) + '</span>';
    });
    if (!srcList.length && origin.source_url && safeUrl(origin.source_url)) {
      srcHtml += '<span class="record__source"><a href="' + escHtml(safeUrl(origin.source_url)) + '" target="_blank" rel="noopener">' + escHtml(origin.source_name || origin.source_url) + '</a></span>';
    }
    if (srcHtml) rh += '<div class="record__sources"><span class="record__label mono">' + t('source_label') + '</span>' + srcHtml + '</div>';
    // Footer: who recorded it and when · votes (正確 / 疑問)
    var whoHtml = isDb ? 'IPNI / Kew' : (origin.author && origin.author.isAI ? escHtml(origin.author.name || 'AI') : recordWriterHtml(recordWriter(origin, data)));
    rh += '<footer class="record__foot mono"><span>' + (isSeedling ? whoHtml + (origin.author && origin.author.date ? ' · ' + escHtml(String(origin.author.date).slice(0, 10).replace(/-/g, '.')) : '') : '') + '</span>';
    rh += '<span class="vote-group">' + renderVoteButtons(rawIdx, origin.votes, origin.id, myOriginVote(cultivarName, origin.id, rawIdx)) + '</span></footer>';
    rh += '</article>';
    // AI text without a citable source and low trust is a draft: folded, not a record
    if (window.RecordGate && window.RecordGate.isDraft(origin) && !(data && data._verifiedAt)) {
      html += '<details class="record record--draft"><summary class="mono">' + t('draft_label').replace('{n}', trustNum) + '</summary>' + rh.replace('class="record"', 'class="record record__inner"') + '</details>';
    } else {
      html += rh;
    }
  });

  container.innerHTML = html + researchingHtml;
  container.setAttribute('data-records-for', cultivarName);
  container._aoNew = !!(window.aoNewUi && window.aoNewUi());
  if (window.aoFillParentPhotos) window.aoFillParentPhotos(container);
  loadMyOriginVotes(cultivarName, container);
  if (window.linkGlossaryTerms) window.linkGlossaryTerms(container);
  loadRecordWriters(origins, data, function() {
    // still the same page: draw the records again with the names
    if (container.getAttribute('data-records-for') === cultivarName && cultivarData[cultivarName] === data) renderOriginsInner(cultivarName, container);
  });
}

// ---- Update cultivar detail page dynamically ----
function updateCultivarDetail(cultivarName, rowEl) {
  var detailPage = document.getElementById('page-cultivar');
  if (!detailPage) return;
  if (window.aoRemember) window.aoRemember(cultivarName);

  // Determine genus from the name (dynamic, supports all genera)
  var genusName = '';
  var genusKey = '';
  var _lowerName = cultivarName.toLowerCase();
  (window._generaData || []).forEach(function(g) {
    if (_lowerName.startsWith(g.slug)) {
      genusName = g.name;
      genusKey = g.slug;
    }
  });
  if (!genusName) { genusName = 'Unknown'; genusKey = ''; }

  // Short name for breadcrumb
  var shortName = cultivarName.replace(' [Seedling]', '').replace(genusName + ' ', '');

  // Resolve the cultivar record up front — type detection, meta, JSON-LD and
  // the sections further down all read from it.
  // Try exact key, then seedling variant (with [Seedling] suffix)
  var cData = cultivarData[cultivarName] || cultivarData[cultivarName + ' [Seedling]'];
  if (!cData && cultivarName.indexOf(' [Seedling]') === -1) {
    // Also try matching by display name (without [Seedling])
    Object.keys(cultivarData).forEach(function(k) {
      if (!cData && k.replace(' [Seedling]', '') === cultivarName) cData = cultivarData[k];
    });
  }

  // Get badge info from row, or fallback to cultivarData._type
  var detectedType = 'species';
  var badgeEl = rowEl ? rowEl.querySelector('.badge') : null;
  // opened from a link before the records are in: say nothing about the category yet (it is redrawn on load)
  var _typeUnknown = !badgeEl && !(cData && cData._type);
  if (badgeEl) {
    if (badgeEl.classList.contains('badge--hybrid')) detectedType = 'hybrid';
    else if (badgeEl.classList.contains('badge--clone')) detectedType = 'clone';
    else if (badgeEl.classList.contains('badge--seedling')) detectedType = 'seedling';
  } else if (cData && cData._type) {
    detectedType = cData._type;
  }
  var bi = getBadgeInfo(detectedType, cultivarName);

  // Update title
  var displayName = cultivarName.replace(' [Seedling]', '');
  var shownName = (window.EntryMeta && cData) ? window.EntryMeta.name({ cultivar_name: displayName, type: detectedType, origins: cData.origins || [], species_qualifier: cData._qualifier }) : displayName;
  var h1 = detailPage.querySelector('h1');
  // the heading shows the reader-facing name; data-name keeps the stored name every handler looks up
  if (h1) { h1.innerHTML = sciNameHtml(shownName); h1.setAttribute('data-name', displayName); }

  // Update SEO meta tags
  var typeLabel = { species: '原種', hybrid: 'Hybrid', clone: 'Clone', seedling: 'Seedling' }[detectedType] || '';
  var _recState = (typeof window.recordStateOf === 'function' && cData) ? window.recordStateOf(cultivarName, cData, { type: detectedType }) : 'ok';
  // same formula as the static stub (entry-meta.js), so the page never downgrades the stub's title
  var _metaRec = cData ? { cultivar_name: cultivarName, type: detectedType, origins: cData.origins || [], aliases: cData._aliases || [], species_qualifier: cData._qualifier || null } : null;
  var metaDesc = (_recState === 'ok' || detectedType === 'seedling')
    ? (_metaRec && window.EntryMeta ? window.EntryMeta.description(_metaRec) : displayName + 'の由来 · Aroid Origins')
    : displayName + ' — 記録なし · 出典募集中 | Aroid Origins';
  var ogImageUrl = (detectedType !== 'seedling' && window.ogCardUrl) ? window.ogCardUrl(genusName, displayName) : _defaultOgImage;
  updateMeta({
    title: (_metaRec && window.EntryMeta) ? window.EntryMeta.title(_metaRec) : displayName + 'の由来 · Aroid Origins',
    description: metaDesc,
    // 12-19: the English page (/en/…), same formula as its static page (entry-meta.js titleEn / descriptionEn)
    titleEn: (_metaRec && window.EntryMeta && window.EntryMeta.titleEn) ? window.EntryMeta.titleEn(_metaRec) : displayName + ' — origin · Aroid Origins',
    descriptionEn: (_recState === 'ok' || detectedType === 'seedling')
      ? (_metaRec && window.EntryMeta && window.EntryMeta.descriptionEn ? window.EntryMeta.descriptionEn(_metaRec) : displayName + ' — origin · Aroid Origins')
      : displayName + ' — no record yet · sources wanted | Aroid Origins',
    path: window.entryPathOf ? window.entryPathOf(cultivarName) : genusKey + '/' + encodeURIComponent(displayName.replace(genusName + ' ', '')),
    image: ogImageUrl,
    noindex: detectedType === 'seedling' || (typeof window.recordStateOf === 'function' && cData && window.recordStateOf(cultivarName, cData, { type: detectedType }) !== 'ok')
  });
  // Pass extra structured data for rich JSON-LD
  // aliases that contradict the kind (sp./aff. on a non-species) stay out of the structured data too
  var jsonLdExtra = { image: ogImageUrl, alternateName: ((cData && cData._aliases) || []).filter(function(a) { return detectedType === 'species' || !/\b(sp|aff|cf)\./.test(a); }) };
  if (cData && cData.origins && cData.origins.length > 0) {
    var maxTrust = cData.origins.reduce(function(m, o) { return Math.max(m, o.trust || 0); }, 0);
    jsonLdExtra.trustPct = maxTrust;
    jsonLdExtra.voteCount = cData.origins.length;
  }
  updateCultivarJsonLd(displayName, genusName, detectedType, metaDesc, jsonLdExtra);
  trackEvent('view_cultivar', { cultivar_name: displayName, genus: genusName, type: detectedType });


  // Update badge
  var detailBadge = detailPage.querySelector('.badge');
  if (detailBadge) {
    detailBadge.className = 'badge ' + bi.cls;
    detailBadge.textContent = bi.txt;
  }

  // Update genus label next to badge
  var genusLabel = detailPage.querySelector('.flex.gap-sm .text-sm.text-muted:not(#detail-created-at)');
  if (genusLabel) genusLabel.textContent = genusName;

  // Update created_at date
  var createdAtEl = document.getElementById('detail-created-at');

  // Store cultivar ID and DB name on the page for edit/delete buttons
  var _cId = (cData && cData._id) ? cData._id : '';
  var _cDbName = '';
  if (cData) {
    // Find the actual DB key (with [Seedling] if applicable)
    Object.keys(cultivarData).forEach(function(k) {
      if (cultivarData[k] === cData) _cDbName = k;
    });
  }
  detailPage.setAttribute('data-cultivar-id', _cId);
  detailPage.setAttribute('data-cultivar-dbname', _cDbName || cultivarName);
  // the line above the title carries the kind only (BOARD 10-07: the genus is in the breadcrumb and the title;
  // NO. stays on the share card and the printed label)
  var stdEl = document.getElementById('detail-standard');
  if (stdEl) {
    var _isInd = cData && cData._tags && cData._tags.indexOf('individual') !== -1;
    var _kind = window.entryKind ? window.entryKind(cultivarName, cData, cData && cData._type) : '';
    stdEl.textContent = _typeUnknown ? '' : (_kind || (_isInd ? t('type_individual') : (bi ? bi.txt : '')));
  }
  if (createdAtEl && cData && cData._created_at) {
    var d = new Date(cData._created_at);
    createdAtEl.textContent = d.getFullYear() + '/' + String(d.getMonth() + 1).padStart(2, '0') + '/' + String(d.getDate()).padStart(2, '0');
  } else if (createdAtEl) {
    createdAtEl.textContent = '';
  }

  // Determine if this is a seedling (used by multiple sections below)
  var isSeedlingDetail = cData && cData._type === 'seedling';

  // Seedling viewing is free: remove any legacy paywall overlay and show all sections
  var paywallOverlay = document.getElementById('detail-paywall-overlay');
  if (paywallOverlay) paywallOverlay.remove();

  var originsContainer = document.getElementById('origins-container');
  var gallerySection = detailPage.querySelector('.gallery');
  if (originsContainer) originsContainer.style.display = '';
  if (gallerySection) gallerySection.style.display = '';

  // Hide creator name next to title (shown in origins section instead)
  var creatorNameEl = document.getElementById('detail-creator-name');
  if (creatorNameEl) {
    creatorNameEl.textContent = '';
  }

  // Update poster name with profile link (seedlings only)
  var posterNameEl = document.getElementById('detail-poster-name');
  if (posterNameEl) {
    if (isSeedlingDetail && cData && cData._userId && cData._posterName) {
      posterNameEl.innerHTML = '投稿者: <a href="' + _basePath + 'profile/' + escHtml(cData._userId) + '" class="text-primary no-decoration" data-nav="profile" data-userid="' + escHtml(cData._userId) + '">' + escHtml(cData._posterName) + '</a>';
    } else {
      posterNameEl.innerHTML = '';
    }
  }

  // Update breadcrumb
  var breadcrumb = detailPage.querySelector('.breadcrumb');
  if (breadcrumb) {
    var genusLink = breadcrumb.querySelector('[data-genus]');
    if (genusLink) {
      genusLink.textContent = genusName;
      genusLink.setAttribute('data-genus', genusKey);
      // 12-14: its real address, so Ctrl/⌘-click and a long press can open the list in a new tab
      genusLink.setAttribute('href', (typeof _basePath !== 'undefined' ? _basePath : '/') + String(genusKey || '').toLowerCase() + '/');
    }
    var lastSpan = breadcrumb.querySelectorAll('span');
    var crumbName = lastSpan[lastSpan.length - 1];
    if (crumbName && !crumbName.classList.contains('breadcrumb__sep')) {
      crumbName.textContent = shortName;
    }
  }

  // Hide "add origin" section and photo button for seedlings, reset form state on page change
  var addOriginSection = document.getElementById('add-origin-section');
  if (addOriginSection) {
    addOriginSection.style.display = isSeedlingDetail ? 'none' : '';
    var addOriginToggle = document.getElementById('add-origin-toggle');
    var addOriginForm = document.getElementById('add-origin-form');
    if (addOriginToggle) addOriginToggle.style.display = 'block';
    if (addOriginForm) addOriginForm.style.display = 'none';
  }
  var addPhotoBtn = document.getElementById('detail-add-photo-btn');
  // a public seedling takes photos from its owner (growth records); private ones wait for T125 (board 9)
  var ownSeedling = isSeedlingDetail && cData && window._currentUser && cData._userId === window._currentUser.id;
  if (addPhotoBtn) addPhotoBtn.style.display = (isSeedlingDetail && !ownSeedling) ? 'none' : '';
  // a seedling's photos are its growth: the buttons and the empty frame say so (owner, 12-01: 「経過を追加」のような言葉)
  var photoKey = isSeedlingDetail ? 'seedling_add_growth' : 'detail_add_photo';
  [addPhotoBtn, document.getElementById('plate-empty-cta')].forEach(function(b) { if (b) { b.setAttribute('data-i18n', photoKey); b.textContent = t(photoKey); } });
  var plateEmpty = detailPage.querySelector('.sheet--plate');
  if (plateEmpty) {
    var pt = plateEmpty.querySelector('.sheet__title'), pn = plateEmpty.querySelector('.sheet__note');
    if (pt) { pt.setAttribute('data-i18n', isSeedlingDetail ? 'seedling_plate_empty' : 'plate_empty'); pt.textContent = t(pt.getAttribute('data-i18n')); }
    if (pn) { pn.setAttribute('data-i18n', isSeedlingDetail ? 'seedling_plate_note' : 'plate_empty_note'); pn.textContent = t(pn.getAttribute('data-i18n')); }
    plateEmpty.classList.toggle('sheet--seedling', !!isSeedlingDetail);
    var cta = document.getElementById('plate-empty-cta');
    if (cta) cta.style.display = (isSeedlingDetail && !ownSeedling) ? 'none' : '';
  }
  detailPage.classList.toggle('is-seedling', !!isSeedlingDetail);
  // 12-24: a 原種 has no 記録を追加 from the first paint (it showed until plants.js took it away)
  detailPage.classList.toggle('is-species', !!(cData && cData._type === 'species'));
  detailPage.classList.toggle('is-known', !!cData);   // until the kind is known the button is not shown (ao-new.css)
  // a seedling has no record form, so its 「記録を追加」 would do nothing
  var addRecordBtn = document.getElementById('detail-add-record-btn');
  if (addRecordBtn) addRecordBtn.style.display = isSeedlingDetail ? 'none' : '';

  // Disable empty state glass card click for seedlings
  var emptyGlassEl = document.querySelector('.gallery__empty-glass');
  if (emptyGlassEl) {
    if (isSeedlingDetail) {
      emptyGlassEl.style.pointerEvents = 'none';
      emptyGlassEl.style.cursor = 'default';
      var emptyText = emptyGlassEl.querySelector('.gallery__empty-text');
      if (emptyText) emptyText.textContent = '画像はまだありません';
    } else {
      emptyGlassEl.style.pointerEvents = '';
      emptyGlassEl.style.cursor = '';
      var emptyText = emptyGlassEl.querySelector('.gallery__empty-text');
      if (emptyText) emptyText.textContent = '画像を投稿';
    }
  }

  // Show edit button only for logged-in owner
  var editKeySection = document.getElementById('edit-key-section');
  if (editKeySection) {
    if (window._currentUser && cData && cData._userId === window._currentUser.id) {
      editKeySection.style.display = '';
    } else {
      editKeySection.style.display = 'none';
    }
  }

  // Render origins dynamically
  renderOrigins(cultivarName);

  // Archive layer: specimen label + related entries
  if (window.onCultivarDetailRendered) {
    try { window.onCultivarDetailRendered(displayName, cData, detectedType, genusName, cultivarName); } catch (e) { console.warn('archive hook', e); }
  }
  // 教えてほしい株: the comment box on an sp. entry with a question (js/sp-ask.js)
  if (window.spAskDetail) {
    try { window.spAskDetail(cultivarName, cData); } catch (e) { console.warn('sp-ask hook', e); }
  }
}

// ---- Genus search (filter within genus) ----
// Get the active view container within a genus element
function getActiveView(genusEl) {
  var views = genusEl.querySelectorAll('[data-genus-view]');
  for (var i = 0; i < views.length; i++) {
    if (views[i].style.display !== 'none') return views[i];
  }
  return genusEl; // fallback: no views (e.g. Monstera/Philodendron)
}

// ---- Data-driven filtering: filters in-memory, returns matching items ----
function getFilteredItems(genusEl) {
  var scope = getActiveView(genusEl);
  var slug = genusEl.id.replace('genus-', '');
  var items = _genusItems[slug] || [];
  // Determine if seedlings or species-clones view
  var isSeedlingView = scope.getAttribute('data-genus-view') === 'seedlings';
  // Get search query
  var searchInput = scope.querySelector('.search-bar__input');
  var q = (searchInput ? searchInput.value : '').toLowerCase().trim();
  // Get type filter
  var activeFilterChip = scope.querySelector('.filter-chip.active');
  var filterType = activeFilterChip ? activeFilterChip.getAttribute('data-filter-type') : 'all';

  return items.filter(function(item) {
    var isSeedling = item.meta.type === 'seedling';
    if (isSeedlingView && !isSeedling) return false;
    if (!isSeedlingView && isSeedling) return false;
    // the kind in two parts (11-25): 原種 = the species themselves; Hybrid / 不明 by origin (with their Clones);
    // Clone = every Clone, the individuals (原種・Clone) included
    var t = item.meta.type;
    var par = window.EntryMeta ? window.EntryMeta.parentage({ type: t, tags: item.entry._tags || [] }) : (t === 'hybrid' ? 'hybrid' : t === 'species' ? 'species' : 'unknown');
    if (filterType === 'cultivar') { if (t !== 'clone' && t !== 'hybrid') return false; }
    else if (filterType === 'species') { if (t !== 'species') return false; }
    else if (filterType === 'clone') { if (t !== 'clone') return false; }
    else if (filterType === 'hybrid' || filterType === 'unknown') { if (t === 'species' || par !== filterType) return false; }
    else if (filterType !== 'all' && t !== filterType) return false;
    if (q) {
      var nameMatch = nameMatches(item, q);
      var fqName = foldName(q);
      var creatorMatch = !!fqName && !!item.entry._creatorName && foldName(item.entry._creatorName).indexOf(fqName) !== -1;
      var posterMatch = !!fqName && !!item.entry._posterName && foldName(item.entry._posterName).indexOf(fqName) !== -1;
      if (!nameMatch && !creatorMatch && !posterMatch) return false;
    }
    return true;
  });
}

// For backward compatibility — old code calls filterGenusRows then paginateGenus
function filterGenusRows(genusEl, query) {
  // No-op: filtering is now done in paginateGenus via getFilteredItems
}

// ---- Data-driven pagination: renders only current page from memory ----
var ITEMS_PER_PAGE = 50;   // 31 entries on one page; the list is short enough to read whole
var _dataFullyLoaded = false; // true after full Supabase fetch completes
psExport('_dataFullyLoaded', false);
var _paginationCursors = {}; // genus-slug -> { page -> lastCultivarName }

// Convert RPC row to _genusItems format
function rpcRowToItem(row) {
  var origins = (row.origins || []).filter(function(o) { return !o || o._type !== 'formula'; });
  var formula = null;
  (row.origins || []).forEach(function(o) { if (o && o._type === 'formula') formula = o.formula; });
  var entry = { origins: origins, formula: formula, _type: row.type, _created_at: row.created_at || '', _userId: row.user_id || null, _isPrivate: !!row.is_private };
  if (row.id) entry._id = row.id;
  if (formula && formula.creatorName) entry._creatorName = formula.creatorName;
  var meta = { genus: row.genus, type: row.type || 'Hybrid', created_at: row.created_at || '', user_id: row.user_id || null, id: row.id, is_private: !!row.is_private };
  return { fullName: row.cultivar_name, entry: entry, meta: meta };
}

// Yuta さん 12-22: opened before the page's data was in, the list was drawn from the names alone (a long list with no
// photos), then again and again until the photos were known (4 draws in 1 to 4 s). It is drawn once now, when both the
// archive and the photo list are in; until then its place holds blank cards in the cards' own shape. Never longer than
// LIST_WAIT_MS: after that it is drawn with what there is, as before.
var LIST_WAIT_MS = 10000, _listWaitTimer = null, _listWaitOver = false;
function listReady() { return _listWaitOver || !!(_dataFullyLoaded && window._thumbsReady); }
function listWaitHtml(cards) {
  if (!cards) return '<div class="p-md">' + skeletonRows(6) + '</div>';
  return '<div class="ao-listwait" aria-hidden="true">' + new Array(7).join('<span class="ao-listwait__card"><i class="skeleton ao-listwait__img"></i><i class="skeleton ao-listwait__l"></i><i class="skeleton ao-listwait__l ao-listwait__l--s"></i></span>') + '</div>';
}
function listWait(genusEl) {
  var genusPage = document.getElementById('page-genus');
  if (!genusPage || !genusPage.classList.contains('active')) return;   // a hidden list is drawn when it is opened (showGenus)
  var scope = getActiveView(genusEl), seedlings = scope.getAttribute('data-genus-view') === 'seedlings';
  var container = seedlings ? scope.querySelector('.seedling-list') : (scope.querySelector('.card.card--no-pad') || scope.querySelector('.card'));
  if (container && !container.querySelector('.skeleton')) {
    container._aoHtml = '';
    container.innerHTML = listWaitHtml(!seedlings && document.documentElement.classList.contains('ao-new'));
  }
  // the photo list is asked for now, beside the archive, not after it
  if (!window._thumbsReady) loadCultivarThumbnails();
  if (!_listWaitTimer) _listWaitTimer = setTimeout(function() {
    if (listReady()) return;
    _listWaitOver = true;
    (window._generaData || []).forEach(function(gObj) { var s = document.getElementById('genus-' + gObj.slug); if (s) paginateGenus(s); });
  }, LIST_WAIT_MS);
}
function paginateGenus(genusEl, page) {
  page = page || 1;
  if (!listReady()) { listWait(genusEl); return; }
  var scope = getActiveView(genusEl);
  var slug = genusEl.id.replace('genus-', '');
  var allItems = _genusItems[slug] || [];

  // If no data loaded yet for this genus, try server-side pagination
  if (allItems.length === 0 && !_dataFullyLoaded && window._supabaseClient) {
    // only a list on screen is read from the server: on the top page this read a hidden list (about 70 KB, 12-13).
    // Opening the list draws it then (showGenus), and the full list draws every genus once it is in.
    var genusPage = document.getElementById('page-genus');
    if (genusPage && !genusPage.classList.contains('active')) return;
    paginateGenusFromServer(genusEl, page);
    return;
  }

  // Use in-memory pagination (data is loaded)
  paginateGenusFromMemory(genusEl, page);
}

// Server-side paginated fetch via RPC
function paginateGenusFromServer(genusEl, page) {
  var scope = getActiveView(genusEl);
  var slug = genusEl.id.replace('genus-', '');
  var genusName = slug.charAt(0).toUpperCase() + slug.slice(1);

  // Determine sort/filter/search from UI (data-sort attr; text fallback for old cached markup)
  var sortChips = scope.querySelectorAll('.chip:not(.filter-chip)');
  var sortMode = 'name';
  sortChips.forEach(function(c) {
    if (c.classList.contains('active')) {
      var ds = c.getAttribute('data-sort');
      if (ds) { sortMode = ds; return; }
      var txt = c.textContent.trim();
      if (txt.indexOf('信頼') !== -1 || txt.indexOf('Trust') !== -1) sortMode = 'trust';
      else if (txt.indexOf('新着') !== -1 || txt.indexOf('Newest') !== -1) sortMode = 'newest';
    }
  });

  var isSeedlingView = scope.getAttribute('data-genus-view') === 'seedlings';
  var activeFilterChip = scope.querySelector('.filter-chip.active');
  var filterType = activeFilterChip ? activeFilterChip.getAttribute('data-filter-type') : 'all';
  // the server's filter knows the stored types only; 不明 waits for the full list (a moment later)
  var typeFilter = isSeedlingView ? 'seedling' : (filterType === 'unknown' ? 'all' : filterType);

  var searchInput = scope.querySelector('.search-bar__input');
  var searchQuery = (searchInput ? searchInput.value.trim() : '') || null;

  var offset = (page - 1) * ITEMS_PER_PAGE;

  // Cursor-based: use cursor from previous page when sorting by name
  var cursorKey = slug + '_' + typeFilter + '_' + (searchQuery || '');
  var cursors = _paginationCursors[cursorKey] || {};
  var cursor = (sortMode === 'name' && page > 1 && cursors[page - 1]) ? cursors[page - 1] : null;

  // Show loading state
  var container;
  if (isSeedlingView) {
    container = scope.querySelector('.seedling-list');
  } else {
    container = scope.querySelector('.card.card--no-pad') || scope.querySelector('.card');
  }
  if (container) { container._aoHtml = ''; container.innerHTML = '<div class="p-md">' + skeletonRows(6) + '</div>'; }

  window._supabaseClient.rpc('get_cultivars_paginated', {
    p_genus: genusName,
    p_type_filter: typeFilter,
    // the server knows the order the names came in, not their photos and origins: 更新順 starts from that and
    // is drawn in full once the whole list is in (12-08)
    p_sort: sortMode === 'updated' ? 'newest' : sortMode,
    p_search: searchQuery,
    p_limit: ITEMS_PER_PAGE,
    p_offset: cursor ? 0 : offset,
    p_cursor: cursor
  }).then(function(res) {
    if (res.error || !res.data || !res.data.success) {
      if (container) container.innerHTML = '<div class="text-muted empty-state">' + t('no_results') + '</div>';
      return;
    }

    var total = res.data.total || 0;
    var countEl = genusEl.querySelector('.text-muted.mb-lg');
    // no number until the full list is in: a partial count would disagree with the stats line
    if (countEl && !searchQuery) countEl.textContent = '';
    var items = (res.data.items || []).map(rpcRowToItem);
    var totalPages = Math.max(1, Math.ceil(total / ITEMS_PER_PAGE));
    if (page > totalPages) page = totalPages;

    // Store cursor for next-page keyset navigation
    if (items.length > 0 && sortMode === 'name') {
      if (!_paginationCursors[cursorKey]) _paginationCursors[cursorKey] = {};
      _paginationCursors[cursorKey][page] = items[items.length - 1].fullName;
    }

    // Render rows
    if (container) {
      var html = '';
      items.forEach(function(item) {
        html += buildRowHtml(item.fullName, item.entry, item.meta);
      });
      if (items.length === 0) {
        html = '<div class="text-muted empty-state">' + t(isSeedlingView && !searchQuery ? 'seedlings_none' : 'no_results') + '</div>';
      }
      container.innerHTML = html;
      if (window.aoListSplit) window.aoListSplit(container);
      observeLazyImages(container);

      // Attach click handlers for locked seedlings
      if (isSeedlingView) {
        container.querySelectorAll('.cultivar-row--locked').forEach(function(row) {
          row.addEventListener('click', function(e) {
            e.preventDefault();
            e.stopPropagation();
            showPaywallModal('seedling_locked');
          });
        });
      }
    }

    // Also populate cultivarData cache for detail page navigation
    items.forEach(function(item) {
      if (!cultivarData[item.fullName]) {
        cultivarData[item.fullName] = item.entry;
      }
    });

    // Render pagination UI
    renderPaginationUI(scope, page, totalPages, total, searchQuery);
  });
}

// In-memory pagination (original logic)
function paginateGenusFromMemory(genusEl, page) {
  var scope = getActiveView(genusEl);
  var slug = genusEl.id.replace('genus-', '');
  var allItems = _genusItems[slug] || [];
  var filtered = getFilteredItems(genusEl);

  // Sort based on active sort chip (data-sort attr; text fallback for old cached markup)
  var sortChips = scope.querySelectorAll('.chip:not(.filter-chip)');
  var sortMode = 'name';
  sortChips.forEach(function(c) {
    if (c.classList.contains('active')) {
      var ds = c.getAttribute('data-sort');
      if (ds) { sortMode = ds; return; }
      var txt = c.textContent.trim();
      if (txt.indexOf('信頼') !== -1 || txt.indexOf('Trust') !== -1) sortMode = 'trust';
      else if (txt.indexOf('新着') !== -1 || txt.indexOf('Newest') !== -1) sortMode = 'newest';
    }
  });
  // 更新順 (12-08): each plant at its latest move (a new name, a photo, an origin), by the same rule as the home's band
  var moveAt = null;
  if (sortMode === 'updated') {
    moveAt = window.aoMoveTimes ? window.aoMoveTimes() : {};
    // the photos' dates come once; the list is drawn again with them
    if (window.aoLoadPhotoTimes && !window._aoPhotoTimesIn) {
      window.aoLoadPhotoTimes().then(function() {
        if (!window._aoPhotoTimesIn) return;
        var chip = scope.querySelector('.chip[data-sort].active');
        if (chip && chip.getAttribute('data-sort') === 'updated' && document.body.contains(genusEl)) paginateGenus(genusEl, page);
      });
    }
  }
  filtered.sort(function(a, b) {
    if (sortMode === 'updated') {
      var ma = moveAt[a.fullName] || Date.parse(a.entry._created_at || '') || 0;
      var mb = moveAt[b.fullName] || Date.parse(b.entry._created_at || '') || 0;
      return (mb - ma) || ((b.entry._id || 0) - (a.entry._id || 0));
    }
    if (sortMode === 'trust') {
      var ta = a.entry.origins.length > 0 ? a.entry.origins[0].trust : 0;
      var tb = b.entry.origins.length > 0 ? b.entry.origins[0].trust : 0;
      return tb - ta;
    }
    if (sortMode === 'newest') {
      // names added together share one time (a batch of 10-02): the later id first, as in the home's band (12-02)
      return (b.entry._created_at || '').localeCompare(a.entry._created_at || '') || ((b.entry._id || 0) - (a.entry._id || 0));
    }
    // 名前順 = category first (原種 → Hybrid → Clone → 実生), then the name without quotes and sp./aff./cf.
    var rank = { species: 0, hybrid: 1, clone: 2, seedling: 3 };
    var key = function(n) { return String(n).replace(/^\S+\s+/, '').replace(/['"‘’“”]/g, '').replace(/^(sp|aff|cf)\.\s*/i, '').toLowerCase(); };
    return ((rank[a.meta.type] || 0) - (rank[b.meta.type] || 0)) || key(a.fullName).localeCompare(key(b.fullName));
  });

  // Names short of a record go to the end, folded under 「記録が足りない名前（n）」 (BOARD 10-07 T72)
  var isSeedlingView = scope.getAttribute('data-genus-view') === 'seedlings';
  var firstShort = -1, shortTotal = 0;
  if (!isSeedlingView && typeof window.recordStateOf === 'function') {
    var okRows = [], shortRows = [];
    filtered.forEach(function(it) { (window.recordStateOf(it.fullName, it.entry, it.meta) === 'ok' ? okRows : shortRows).push(it); });
    filtered = okRows.concat(shortRows);
    shortTotal = shortRows.length;
    if (shortTotal) firstShort = okRows.length;
  }
  var searching = !!((scope.querySelector('.search-bar__input') || {}).value || '').trim();

  var totalPages = Math.max(1, Math.ceil(filtered.length / ITEMS_PER_PAGE));
  if (page > totalPages) page = totalPages;

  // Render only current page's rows into the container
  var container;
  if (isSeedlingView) {
    container = scope.querySelector('.seedling-list');
  } else {
    container = scope.querySelector('.card.card--no-pad') || scope.querySelector('.card');
  }
  if (container) {
    var start = (page - 1) * ITEMS_PER_PAGE;
    var end = Math.min(start + ITEMS_PER_PAGE, filtered.length);
    var html = '', folded = false;
    for (var i = start; i < end; i++) {
      if (firstShort !== -1 && i >= firstShort && !folded) {
        folded = true;
        // the fold spans the whole width under the list, with its own tiles inside (owner, 11-28: it sat as a
        // second column beside the first tile). The kind chips filter it too: it is not a kind of its own.
        html += '<details class="genus-short"' + (searching || firstShort === 0 ? ' open' : '') + '><summary>' + escHtml(t('genus_short').replace('{n}', shortTotal)) + '</summary>'
          + '<p class="genus-short__note">' + escHtml(t('genus_short_note')) + '</p><div class="genus-short__list">';
      }
      if (isSeedlingView && window.entryLine && window._describeEntry) {
        // the same two-line rows as every other list (board 17 T223)
        var sk = filtered[i].fullName, sd = window._describeEntry(sk, filtered[i].entry, 'seedling');
        var stp = (typeof _thumbMap !== 'undefined' && _thumbMap[sk.replace(' [Seedling]', '')]) || '';
        // the owner's own private seedlings are listed for them only, marked 非公開 (12-01)
        html += window.entryLine(sd, { thumb: stp && window.galleryImg ? window.galleryImg(stp, 120) : '', isPrivate: !!filtered[i].entry._isPrivate });
        continue;
      }
      html += buildRowHtml(filtered[i].fullName, filtered[i].entry, filtered[i].meta);
    }
    if (isSeedlingView && window.entryLine && end > start) html = '<ol class="entries">' + html + '</ol>';
    if (folded) html += '</div></details>';
    if (filtered.length === 0) {
      // no seedling record at all is not a search that found nothing (12-24)
      html = '<div class="text-muted empty-state">' + t(isSeedlingView && !searching ? 'seedlings_none' : 'no_results') + '</div>';
    }
    // the same list again (the photo list calls for a redraw after every load): left as it is, so no photo blinks
    var same = container._aoHtml === html && !!container.firstElementChild && !container.querySelector('.skeleton');
    if (!same) {
      container.innerHTML = html;
      container._aoHtml = html;
      if (window.aoListSplit) window.aoListSplit(container);
      observeLazyImages(container);
    }

    // Attach click handlers for locked seedlings
    if (isSeedlingView && !same) {
      container.querySelectorAll('.cultivar-row--locked').forEach(function(row) {
        row.addEventListener('click', function(e) {
          e.preventDefault();
          e.stopPropagation();
          showPaywallModal('seedling_locked');
        });
      });
    }
  }

  // Render pagination UI
  var isSeedling = scope.getAttribute('data-genus-view') === 'seedlings';
  var totalCount = allItems.filter(function(it) { return isSeedling ? it.meta.type === 'seedling' : it.meta.type !== 'seedling'; }).length;
  var searchInput = scope.querySelector('.search-bar__input');
  var searchQuery = searchInput ? searchInput.value.trim() : '';
  renderPaginationUI(scope, page, totalPages, totalCount, searchQuery || null);
}

// Shared pagination UI renderer
function renderPaginationUI(scope, page, totalPages, totalCount, searchQuery) {
  var pagDiv = scope.querySelector('.pagination');
  if (!pagDiv) return;
  pagDiv.innerHTML = '';
  // one page: no page links at all
  pagDiv.classList.toggle('d-none', totalPages <= 1);

  var prev = document.createElement('a');
  prev.className = 'page-link' + (page <= 1 ? ' disabled' : '');
  prev.innerHTML = '&laquo;';
  prev.setAttribute('data-page', Math.max(1, page - 1));
  pagDiv.appendChild(prev);

  for (var p = 1; p <= totalPages; p++) {
    var link = document.createElement('a');
    link.className = 'page-link' + (p === page ? ' active' : '');
    link.textContent = p;
    link.setAttribute('data-page', p);
    pagDiv.appendChild(link);
  }

  var next = document.createElement('a');
  next.className = 'page-link' + (page >= totalPages ? ' disabled' : '');
  next.innerHTML = '&raquo;';
  next.setAttribute('data-page', Math.min(totalPages, page + 1));
  pagDiv.appendChild(next);

  // Update count text
  var countEl = scope.querySelector('.text-muted.mb-lg');
  if (countEl) {
    // the list count: 掲載 (rows shown, unrecorded ones included); 収録 is the chip above
    var en = typeof currentLang !== 'undefined' && currentLang === 'en';
    countEl.textContent = searchQuery ? (en ? totalCount + ' matches' : '該当 ' + totalCount + ' 件') : (en ? totalCount + ' listed' : '掲載 ' + totalCount + ' 件');
  }
}

// ---- User search (12-01): only the columns the profile page already shows publicly ----
function searchUsers(query, cb) {
  var sb = window._supabaseClient;
  var raw = String(query || '').trim().replace(/^[@\uFF20]+/, '').replace(/\*/g, '').slice(0, 40);
  if (!sb || raw.length < 2) return;
  // the search text is matched as typed: % _ and \ are not wildcards
  var pat = '%' + raw.replace(/[\\%_]/g, '\\$&') + '%';
  var cols = 'id, display_name, username, avatar_url';
  Promise.all([
    sb.from('profiles').select(cols).ilike('display_name', pat).limit(20),
    sb.from('profiles').select(cols).ilike('username', pat).limit(20)
  ]).then(function(res) {
    var seen = {}, rows = [], q = raw.toLowerCase();
    res.forEach(function(r) {
      (r && r.data || []).forEach(function(p) {
        if (!p || !p.id || seen[p.id]) return;
        if (!(p.display_name || '').trim() && !p.username) return;
        if (window.aoBlocks && window.aoBlocks.blocked(p.id)) return;   // a person I blocked is not found (12-22)
        seen[p.id] = true; rows.push(p);
      });
    });
    var rank = function(p) {
      var u = (p.username || '').toLowerCase(), d = (p.display_name || '').trim().toLowerCase();
      return u === q ? 0 : d === q ? 1 : u.indexOf(q) === 0 ? 2 : d.indexOf(q) === 0 ? 3 : 4;
    };
    rows.sort(function(a, b) { return rank(a) - rank(b) || String(a.display_name || a.username).localeCompare(String(b.display_name || b.username)); });
    cb(rows);
  }).catch(function() {});
}
function searchUsersHtml(users) {
  var base = (typeof _basePath === 'string') ? _basePath : '/';
  var rows = users.map(function(p) {
    var name = (p.display_name || '').trim() || '@' + p.username;
    var href = base + 'profile/' + (p.username ? '@' + encodeURIComponent(p.username) : encodeURIComponent(p.id));
    var src = (typeof usableAvatarUrl === 'function' && usableAvatarUrl(p.avatar_url)) || defaultAvatarUrl(p.id);
    return '<li><a href="' + escHtml(href) + '" data-nav="profile" data-userid="' + escHtml(p.id) + '">'
      + '<img class="search-user__av" src="' + escHtml(src) + '" alt="" loading="lazy" data-uid="' + escHtml(p.id) + '">'
      + '<span>' + escHtml(name) + '</span>'
      + '<span class="num">' + (p.username && (p.display_name || '').trim() ? '@' + escHtml(p.username) : '') + '</span></a></li>';
  });
  return '<h2 class="section-heading search-extra__h">' + (window.currentLang === 'en' ? 'Users' : 'ユーザー') + '</h2><ul class="explore__list search-extra search-users">' + rows.join('') + '</ul>';
}

// ---- Global search (top page + search page) ----
// request_name's answers in words (12-13): a lost connection is no longer shown as the raw error, or as nothing
var SEARCH_REQUEST_ERRORS = { duplicate: 'search_request_duplicate', invalid_name: 'search_request_invalid', rate_limited: 'search_request_busy', network: 'search_request_offline' };
// the sheet when no name matches (drawn again when the sign-in changes the look, 12-20 便2)
function searchNoneDraw(cultivarList, query) {
  // 12-20 便2 (the new look only, SPEC §3.3): a green 「＋ この名前で株を追加」 (the 自分の株 form, starting on this
  // name) and 「原種の一覧を見る」; 収録を依頼する stays as a line under them
  var aoNone = !!(window.aoNewUi && window.aoNewUi());
  var enNone = window.currentLang === 'en';
  var reqCta = '<a href="#" class="sheet__cta" id="search-request-name" data-name="' + escHtml(query.trim()) + '">' + t('search_request_name').replace('{q}', escHtml(query.trim())) + '</a>';
  cultivarList.innerHTML = '<div class="sheet sheet--search">'
    + '<p class="sheet__title">' + t('no_results') + '</p>'
    + '<p class="sheet__note mono">' + t('search_no_results_hint') + '</p>'
    + (aoNone
      ? '<p class="ao-none__acts"><button type="button" class="ao-cta" id="search-add-plant">' + escHtml(enNone ? '+ Add a plant with this name' : '＋ この名前で株を追加') + '</button>'
        + '<a href="/anthurium/?kind=species" class="ao-btn2" data-nav="genus" data-genus="anthurium" data-kind="species">' + escHtml(enNone ? 'See the species' : '原種の一覧を見る') + '</a></p>'
        + '<p class="ao-none__req">' + reqCta + '</p>'
      : '<p class="sheet__actions">'
        + reqCta
        + '<a href="#" class="sheet__cta" data-nav="contribute">' + t('add_this_name') + '</a>'
        + '<a href="/anthurium/" class="sheet__cta" data-nav="genus" data-genus="anthurium">' + escHtml(t('search_browse_list')) + '</a>'
        + '</p>')
    + '</div>';
  var addPlant = document.getElementById('search-add-plant');
  if (addPlant) addPlant.addEventListener('click', function() {
    var name = query.trim();
    var open = function() {
      if (!(window.aoOpenPhotoPick && window.aoPlantsOn && window.aoPlantsOn())) return false;
      window._aoRegPrefill = { q: name, at: Date.now() };
      window.aoOpenPhotoPick();
      return true;
    };
    if (open()) return;
    var lz = window.aoPlantsLazy, fallback = function() { if (!open() && typeof navigateTo === 'function') navigateTo('contribute', {}); };
    if (lz && !lz.ready()) lz.load().then(fallback, fallback); else fallback();
  });
  var reqLink = document.getElementById('search-request-name');
  if (reqLink) reqLink.addEventListener('click', function(e) {
    e.preventDefault();
    var self = this;
    if (self.classList.contains('sheet__cta--done') || self.getAttribute('aria-busy') === 'true') return;
    var sb = window._supabaseClient;
    // 12-13: no connection (or the page's database client not ready) says so; before, nothing happened
    if (!sb) { showToast(t('search_request_offline'), true); return; }
    var name = self.getAttribute('data-name');
    self.setAttribute('aria-busy', 'true');
    sb.rpc('request_name', { p_name: name, p_note: null }).then(function(res) {
      self.removeAttribute('aria-busy');
      var r = res.data;
      if (res.error || !r || !r.success) {
        var code = (r && r.error) || (res.error ? 'network' : 'error');
        showToast(t(SEARCH_REQUEST_ERRORS[code] || 'search_request_offline'), true);
        return;
      }
      self.textContent = t('search_request_sent').replace('{n}', r.count);
      self.classList.add('sheet__cta--done');
      trackEvent('name_request', { search_term: name });
    }, function() {
      self.removeAttribute('aria-busy');
      showToast(t('search_request_offline'), true);
    });
  });
}
// the look follows the sign-in: an open sheet of no results takes the look it now has, keeping its title (the
// people / places / users found under it may have changed it)
document.addEventListener('ao:auth', function() {
  setTimeout(function() {
    var list = document.getElementById('search-cultivar-list'), sheet = list && list.querySelector('.sheet--search');
    if (!sheet || !globalSearch._shown || !!sheet.querySelector('#search-add-plant') === !!(window.aoNewUi && window.aoNewUi())) return;
    var title = sheet.querySelector('.sheet__title'), text = title ? title.textContent : '';
    searchNoneDraw(list, globalSearch._shown);
    var t2 = list.querySelector('.sheet__title'); if (t2 && text) t2.textContent = text;
  }, 0);
});

function globalSearch(query) {
  var q = query.toLowerCase().trim();
  if (!q) return;
  // searched before the archive has loaded (a search link, or typing at once): wait for it, then search
  if (!window._dataFullyLoaded) {
    var summaryWait = document.getElementById('search-summary');
    if (summaryWait) summaryWait.textContent = '読み込み中…';
    clearTimeout(globalSearch._wait);
    globalSearch._tries = (globalSearch._q === q ? globalSearch._tries || 0 : 0) + 1;
    globalSearch._q = q;
    if (globalSearch._tries < 50) { globalSearch._wait = setTimeout(function() { globalSearch(query); }, 300); return; }
  }
  globalSearch._tries = 0;
  trackEvent('search', { search_term: q });

  // -- Cultivar search (data-driven from _genusItems, visible genera only) --
  var visibleSlugs = {};
  (window._generaData || []).forEach(function(g) { visibleSlugs[g.slug] = true; });
  var cultivarResults = [], searchable = [];
  Object.keys(_genusItems).forEach(function(slug) {
    if (!visibleSlugs[slug]) return;
    (_genusItems[slug] || []).forEach(function(item) {
      searchable.push(item);
      if (nameMatches(item, q)) cultivarResults.push(item);
    });
  });
  // nothing found: names spelled one letter differently (スペーズ / スペード, ビューム / ビウム)
  var fqExact = foldName(q);
  if (fqExact && cultivarResults.length > 1) cultivarResults.sort(function(a, b) { return (nameKeys(b).indexOf(fqExact) !== -1) - (nameKeys(a).indexOf(fqExact) !== -1); });
  var nearlyOnly = false;
  if (!cultivarResults.length) {
    cultivarResults = searchable.filter(function(item) { return nameNearly(item, q); });
    nearlyOnly = cultivarResults.length > 0;
  }

  // Update title
  var title = document.getElementById('search-title');
  if (title) title.textContent = t('search_title').replace('{q}', query);

  var summaryEl = document.getElementById('search-summary');
  if (summaryEl) summaryEl.textContent = t('results_count').replace('{n}', cultivarResults.length) + (nearlyOnly ? t('search_nearly_only') : '');

  // Render cultivar results from data (not DOM cloning)
  var cultivarList = document.getElementById('search-cultivar-list');
  if (cultivarList) {
    if (cultivarResults.length === 0) {
      trackEvent('search_zero', { search_term: q });
      searchNoneDraw(cultivarList, query);
    } else {
      var html = '';
      cultivarResults.forEach(function(item) {
        html += buildRowHtml(item.fullName, item.entry, item.meta);
      });
      cultivarList.innerHTML = html;
      observeLazyImages(cultivarList);
    }
  }

  // people and places under the plants (board 14 T179)
  var extrasEl = document.getElementById('search-extras');
  globalSearch._shown = query;
  if (extrasEl) {
    extrasEl.innerHTML = '';
    if (window.aoSearchExtras) window.aoSearchExtras(query, function(r) {
      if (globalSearch._shown !== query) return;
      extrasEl.innerHTML = window.aoExtrasHtml(r);
      var more = r.people.length + r.places.length;
      if (summaryEl && more) summaryEl.textContent += (window.currentLang === 'en' ? ' · people and places: ' + more : '・人物と産地 ' + more + '件');
      // no plant by that name, but a person or a place: the empty sheet should not read as 「nothing」
      var emptyTitle = cultivarList && !cultivarResults.length && cultivarList.querySelector('.sheet__title');
      if (emptyTitle && more) emptyTitle.textContent = t('search_none_see_extras');
    });
  }

  // users by display name or @username, as a small group under the plants (12-01, Yuta)
  var usersEl = document.getElementById('search-users');
  if (usersEl) {
    usersEl.innerHTML = '';
    searchUsers(query, function(users) {
      if (globalSearch._shown !== query || !users.length) return;
      usersEl.innerHTML = searchUsersHtml(users.slice(0, 8));
      usersEl.querySelectorAll('img.search-user__av').forEach(function(img) {
        img.addEventListener('error', function() {
          var fb = defaultAvatarUrl(img.getAttribute('data-uid'));
          if (img.getAttribute('src') !== fb) img.src = fb;
        });
      });
      if (summaryEl) summaryEl.textContent += (window.currentLang === 'en' ? ' · users: ' + users.length : '・ユーザー ' + users.length + '件');
      var emptyTitle = cultivarList && !cultivarResults.length && cultivarList.querySelector('.sheet__title');
      if (emptyTitle) emptyTitle.textContent = t('search_none_see_users');
    });
  }

  // Update pagination
  var searchPag = document.querySelector('#page-search .pagination');
  if (searchPag) {
    searchPag.innerHTML = '';
  }

  navigateTo('search', { q: query });
  if (window.aoSearchAgainFill) window.aoSearchAgainFill(query);
}

// Breeder link click handler — search by breeder name
document.addEventListener('click', function(e) {
  var breederLink = e.target.closest('.breeder-link');
  if (!breederLink) return;
  e.preventDefault();
  var breederName = breederLink.getAttribute('data-breeder');
  if (!breederName) return;
  // Set search input and trigger global search
  var searchInput = document.querySelector('#page-top .search-bar__input');
  if (searchInput) searchInput.value = breederName;
  globalSearch(breederName);
});

// a link that can open in a new tab: an <a> with a real address (not '#'), on the way to the data-nav element or it
function navNewTabOk(target, navEl) {
  var page = navEl.getAttribute('data-nav');
  if (page === 'contribute' || page === 'mypost') return false;
  var a = target.closest ? target.closest('a[href]') : null;
  if (!a || !(a === navEl || navEl.contains(a))) return false;
  var href = a.getAttribute('href') || '';
  return !!href && href.charAt(0) !== '#' && !/^javascript:/i.test(href);
}
window.navNewTabOk = navNewTabOk;

// Navigation click handler
document.addEventListener('click', function(e) {
  // Pagination clicks
  var pageLink = e.target.closest('.page-link');
  if (pageLink && !pageLink.classList.contains('disabled')) {
    e.preventDefault();
    var pageNum = parseInt(pageLink.getAttribute('data-page'), 10);
    if (!isNaN(pageNum)) {
      var genusEl = pageLink.closest('.genus-content');
      if (genusEl) {
        paginateGenus(genusEl, pageNum);
        genusEl.scrollIntoView();   // the next page of the list starts at its top at once (owner 12-19)
      }
    }
    return;
  }

  var navEl = e.target.closest('[data-nav]');
  if (navEl) {
    // 12-14: Ctrl/⌘/Shift-click (and a middle click) on a link with a real address is left to the browser, so it
    // opens in a new tab or window. The posting form and 自分の株 keep their login steps, so they stay here.
    if ((e.ctrlKey || e.metaKey || e.shiftKey || e.button > 0) && navNewTabOk(e.target, navEl)) return;
    e.preventDefault();
    var page = navEl.getAttribute('data-nav');
    // 「＋ 原種Clone（ネームド個体）を追加」 on a species page: its own page, with the species filled in (12-01)
    if (page === 'contribute' && navEl.getAttribute('data-contribute-type') === 'individual' && typeof window.aoOpenNamed === 'function') {
      window.aoOpenNamed({ id: navEl.getAttribute('data-species-id'), name: navEl.getAttribute('data-species-name'), genus: navEl.getAttribute('data-genus') });
      return;
    }
    // posting needs a login: ask first, before anything is typed, and come back to the same form
    if (page === 'contribute' && navEl.getAttribute('data-edit') !== 'true' && !window._currentUser && window._supabaseClient && typeof window.requireLogin === 'function') {
      var _ct = navEl.getAttribute('data-contribute-type');
      window.requireLogin({
        a: _ct === 'individual' ? 'individual' : 'contribute',
        path: (typeof _basePath !== 'undefined' ? _basePath : '/') + 'contribute',
        type: _ct || '', parent: navEl.getAttribute('data-prefill-parent') || '',
        target: _ct === 'individual' ? { id: navEl.getAttribute('data-species-id'), name: navEl.getAttribute('data-species-name'), genus: navEl.getAttribute('data-genus') } : null
      });
      return;
    }
    var genus = navEl.getAttribute('data-genus');
    var navOptions = {};

    // If clicking a cultivar row, get key and update detail page
    if (page === 'cultivar') {
      var nameEl = navEl.querySelector('.cultivar-row__name');
      var cultivarKey = navEl.getAttribute('data-key') || (nameEl && (nameEl.getAttribute('data-key') || nameEl.textContent));
      if (cultivarKey) {
        // Pass the row element so navigateTo can use badge info;
        // updateCultivarDetail is called inside navigateTo via popstate too
        updateCultivarDetail(cultivarKey, navEl);
        navOptions.cultivar = cultivarKey;
        navOptions._skipUpdate = true;
      }
    }

    if (page === 'genus' && genus) {
      navOptions.genus = genus.toLowerCase();
    }
    if (page === 'people') {
      var personSlug = navEl.getAttribute('data-person');
      if (personSlug) navOptions.person = personSlug;
    }
    if (page === 'locality') {
      var placeSlug = navEl.getAttribute('data-place');
      if (placeSlug) navOptions.place = placeSlug;
    }
    if (page === 'climate') { navOptions.country = navEl.getAttribute('data-country') || ''; var climSp = navEl.getAttribute('data-climate-sp'); if (climSp) navOptions.sp = climSp; }
    if (page === 'names') navOptions.nameSlug = navEl.getAttribute('data-name-slug') || '';
    if (page === 'tools') {
      var toolSlug = navEl.getAttribute('data-tool');
      var toolGenre = navEl.getAttribute('data-genre');
      if (toolSlug) navOptions.tool = toolSlug;
      else if (toolGenre) navOptions.genre = toolGenre;
    }

    if (page === 'profile') {
      var userid = navEl.getAttribute('data-userid');
      if (userid) navOptions.userId = userid;
    }

    // If navigating to contribute in edit mode, set _editFlow to prevent exitEditMode
    var isEditNav = page === 'contribute' && navEl.getAttribute('data-edit') === 'true';
    if (isEditNav) navOptions._editFlow = true;

    navigateTo(page, navOptions);
    var scrollTarget = navEl.getAttribute('data-scroll');
    if (scrollTarget) setTimeout(function () { var el = document.getElementById(scrollTarget); if (el) el.scrollIntoView({ block: 'start' }); }, 350);

    // Pre-select genus if coming from genus page, otherwise reset to placeholder
    if (page === 'contribute') {
      if (isEditNav) {
        // Get current cultivar name from the detail page h1
        var detailH1 = document.querySelector('#page-cultivar h1');
        var editCultivarName = detailH1 ? h1Key(detailH1) : '';
        if (editCultivarName && typeof window.enterEditMode === 'function') {
          window.enterEditMode(editCultivarName);
        }
      } else {
        // Reset to new registration mode
        if (typeof window.exitEditMode === 'function') window.exitEditMode();
        var genusSelect = document.querySelector('#page-contribute .form-select');
        if (genusSelect) {
          if (genus) { genusSelect.value = genus; }
          else if (genusSelect.options.length === 2) { genusSelect.selectedIndex = 1; } // placeholder + one genus: keep it chosen
          else { genusSelect.selectedIndex = 0; }
          genusSelect.dispatchEvent(new Event('change'));
        }
      }
    }
    if (page === 'contribute' && navEl.getAttribute('data-contribute-type') === 'seedling') {
      if (!window._currentUser) {
        showToast('実生の投稿にはログインが必要です', true);
      } else {
        // Quota (5 free posts) is checked by the radio change handler / server
        var seedlingRadio = document.querySelector('#page-contribute input[name="cultivar-type"][value="seedling"]');
        if (seedlingRadio) { seedlingRadio.checked = true; seedlingRadio.dispatchEvent(new Event('change')); }
        // from a plant page: that plant is the mother (T101)
        var _mother = navEl.getAttribute('data-prefill-parent');
        var _motherInput = document.querySelector('#seedling-formula-inputs input');
        if (_mother && _motherInput) { _motherInput.value = _mother; _motherInput.dispatchEvent(new Event('input', { bubbles: true })); }
      }
    }

    if (page === 'contribute' && typeof gtag === 'function') {
      var _src = navEl.getAttribute('data-contribute-type') || (navEl.classList.contains('header__nav-link') ? 'header' : navEl.closest('#mobileNav') ? 'mobile_nav' : navEl.classList.contains('lineage__add') ? 'lineage' : navEl.classList.contains('sheet__cta') ? 'sheet' : navEl.closest('.colophon') ? 'colophon' : navEl.closest('.sort-bar') ? 'genus_list' : 'other');
      gtag('event', 'contribute_start', { source: _src });
    }
    // "+ 個体を追加" from a species page: compact form with the species fixed
    if (page === 'contribute' && typeof window.setIndividualMode === 'function') {
      var indMode = navEl.getAttribute('data-contribute-type') === 'individual';
      window.setIndividualMode(indMode ? { id: navEl.getAttribute('data-species-id'), name: navEl.getAttribute('data-species-name'), genus: navEl.getAttribute('data-genus') } : null);
    }

    // Close mobile nav
    document.getElementById('mobileNav').classList.remove('open');
    var hamburgerEl = document.getElementById('hamburger');
    if (hamburgerEl) hamburgerEl.setAttribute('aria-expanded', 'false');
  }
});

// Keyboard activation for div-based link rows (role="link" + tabindex)
document.addEventListener('keydown', function(e) {
  if (e.key !== 'Enter' && e.key !== ' ') return;
  var el = e.target.closest ? e.target.closest('[data-nav][role="link"]') : null;
  if (!el || e.target.matches('a, button, input, select, textarea')) return;
  e.preventDefault();
  el.click();
});

// Edit button on cultivar detail page - require login
(function() {
  document.addEventListener('click', function(e) {
    var editBtn = e.target.closest('#detail-edit-btn');
    if (!editBtn) return;
    e.preventDefault();
    var detailH1 = document.querySelector('#page-cultivar h1');
    var cultivarName = detailH1 ? h1Key(detailH1) : '';
    if (!cultivarName) { showToast('品種が見つかりません', true); return; }
    // Check if this is a seedling (badge says Seedling) - DB stores with [Seedling] suffix
    var detailBadge = document.querySelector('#page-cultivar .badge');
    if (detailBadge && detailBadge.classList.contains('badge--seedling')) {
      cultivarName = cultivarName + ' [Seedling]';
    }

    if (!window._currentUser) {
      showToast('編集するにはログインが必要です', true);
      return;
    }

    var sbClient = window._supabaseClient;
    if (!sbClient) {
      showToast('データベース接続エラー', true);
      return;
    }

    editBtn.disabled = true;
    editBtn.style.opacity = '0.5';

    var storedId = document.getElementById('page-cultivar').getAttribute('data-cultivar-id');
    var query;
    if (storedId) {
      query = sbClient.from('cultivars').select('id, user_id').eq('id', storedId).limit(1);
    } else {
      query = sbClient.from('cultivars').select('id, user_id').eq('cultivar_name', cultivarName).limit(1);
    }
    query.then(function(res) {
      if (res.error) throw new Error(res.error.message);
      if (!res.data || res.data.length === 0) throw new Error('品種が見つかりません');
      var row = res.data[0];

      // Allow if owner (admin check is done server-side in RPC)
      if (row.user_id && window._currentUser.id === row.user_id) {
        return row.id;
      }
      throw new Error('この品種の編集権限がありません');
    }).then(function(cultivarId) {
      editBtn.disabled = false;
      editBtn.style.opacity = '';
      navigateTo('contribute', { _editFlow: true });
      if (typeof window.enterEditMode === 'function') {
        window.enterEditMode(cultivarName, null, cultivarId);
      }
    }).catch(function(err) {
      editBtn.disabled = false;
      editBtn.style.opacity = '';
      showToast(err.message || '確認できませんでした', true);
    });
  });
})();
