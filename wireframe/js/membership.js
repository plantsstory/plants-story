/* ============================================================
   有料会員 (paywall modal, PAY.JP / Stripe checkout, cancel, 受付開始のお知らせ)
   12-15 (改善提案 1, owner 「全部進めて」): moved out of app-core.js and index.html. Paid membership is paused
   (app-core.js: window._MEMBER_PAUSED = true), so this file is not loaded at all, the modal is not in the page and the
   CSP no longer lets in js.pay.jp / api.pay.jp. Nothing was deleted: the Supabase functions (stripe-webhook,
   payjp-webhook, create-checkout, payjp-subscribe, payjp-cancel …), the tables and the secrets stay as they were.

   To turn membership back on:
     1. app-core.js: window._MEMBER_PAUSED = false (and _MEMBER_OPEN = true once a payment company is ready).
        app-core.js then loads this file on every page, which puts the modal into <main> and wires its buttons.
     2. index.html CSP (the <meta http-equiv="Content-Security-Policy">), only for PAY.JP's in-page card form:
        script-src + https://js.pay.jp, connect-src + https://api.pay.jp, frame-src https://js.pay.jp.
        Stripe Checkout is a redirect to Stripe's own page and needs no CSP entry.
     3. sw.js: add './js/membership.js?v=' + ASSET_VERSION to STATIC_ASSETS if it should work offline.
   The functions other scripts call (showPaywallModal, hidePaywallModal, startCheckout, cancelSubscription,
   joinMemberNotify, resetPaywallSteps) stay defined in app-core.js; they load this file and call window.aoMember.
   ============================================================ */
(function() {
  'use strict';
  if (window.aoMember) return;
  var supabase = window._supabaseClient || null;
  var aoStore = window.aoStore;

  // the modal, as it was in index.html (inside <main>)
  var MODAL_HTML = `
  <!-- ========================================
       PAYWALL MODAL
       ======================================== -->
  <div id="paywall-modal" class="paywall-modal d-none" role="dialog" aria-modal="true" aria-labelledby="paywall-modal-title">
    <div class="paywall-modal__backdrop" id="paywall-backdrop"></div>
    <div class="paywall-modal__content">
      <button class="paywall-modal__close" id="paywall-close-btn" aria-label="閉じる">&times;</button>
      <div class="paywall-modal__icon">
        <svg width="40" height="40" viewBox="0 0 24 24" fill="none" stroke="var(--color-primary)" stroke-width="1.5">
          <path d="M12 2C8 1 4 4 3 10C2 16 8 22 12 26C16 22 22 16 21 10C20 4 16 1 12 2Z"/>
          <path d="M12 8v4M12 14h0"/>
        </svg>
      </div>
      <h3 class="paywall-modal__title" id="paywall-modal-title">会員</h3>
      <p class="paywall-modal__desc">実生の投稿は<strong>会員の受付を始めるまで20件（受付開始後は5件）まで無料</strong>です。会員になると上限がなくなり、AI 再調査リクエストを優先して審査します。閲覧はどなたでも無料です。</p>
      <div class="paywall-closed d-none" id="paywall-closed">
        <p class="paywall-closed__title mono">会員受付は準備中です</p>
        <p class="paywall-closed__text">決済の準備が整いしだい受付を始めます。それまで有料のお申込みはできません。閲覧と、実生の投稿20件までは今まで通り無料です（受付開始後は5件。それまでの記録は残ります）。</p>
        <p class="paywall-closed__text" id="paywall-closed-done">受付を始めたとき、登録したメールアドレスに 1 回だけお知らせします（宣伝メールは送りません）。</p>
        <button class="btn btn--primary" type="button" id="paywall-notify-btn" style="width:100%;min-height:44px;">受付開始をメールで受け取る</button>
        <p class="paywall-closed__text d-none" id="paywall-notify-on">登録しました。受付開始のときに 1 回だけメールします。 <a href="#" id="paywall-notify-cancel">取り消す</a></p>
        <button class="btn btn--primary" type="button" id="paywall-closed-login" style="width:100%;min-height:44px;">ログインして受付開始のお知らせを受け取る</button>
      </div>
      <div class="paywall-modal__plans" id="paywall-plan-select">
        <button class="pricing-card" id="plan-monthly" type="button">
          <div class="pricing-card__name">月額プラン</div>
          <div class="pricing-card__price"><span class="pricing-card__amount">500</span><span class="pricing-card__unit">円/月</span></div>
          <div class="pricing-card__desc">投稿数無制限</div>
        </button>
        <button class="pricing-card pricing-card--recommended" id="plan-annual" type="button">
          <div class="pricing-card__name">年額プラン</div>
          <div class="pricing-card__price"><span class="pricing-card__amount">5,000</span><span class="pricing-card__unit">円/年</span></div>
          <div class="pricing-card__desc">月あたり約417円</div>
        </button>
      </div>
      <div id="paywall-card-section" class="d-none">
        <p class="text-sm mb-sm" id="paywall-selected-plan"></p>
        <div id="payjp-card-element" class="payjp-card-element"></div>
        <p id="payjp-card-error" class="text-sm" style="color:#c0392b;min-height:1.2em;margin:6px 0;"></p>
        <div class="paywall-modal__legal text-xs" id="paywall-legal">
          <p><strong>お申込み内容の確認</strong>（特定商取引法に基づく表示）</p>
          <ul class="terms-list">
            <li>料金: 月額 500円（税込）／年額 5,000円（税込）。カード払いのみ（決済代行会社: PAY.JP または Stripe）。</li>
            <li>契約期間: 月額は1か月、年額は1年。<strong>期間満了時に同じ条件で自動更新</strong>され、更新日に翌期間分が請求されます。</li>
            <li>解約: プロフィール編集ページの「サブスクリプションを解約」からいつでも解約できます。解約後も当期間の終了日まで利用でき、日割り返金はありません。</li>
            <li>提供内容: 実生の投稿 無制限（非公開の記録も含む）、AI 再調査リクエストの優先審査（48時間以内に可否）。閲覧はどなたでも無料です。</li>
            <li>詳細は <a href="/tokushoho/" data-nav="tokushoho">特定商取引法に基づく表記</a> と <a href="/terms/" data-nav="terms">利用規約</a> をご確認ください。</li>
          </ul>
        </div>
        <button class="btn btn--primary" id="paywall-pay-btn" type="button" style="width:100%;">上記に同意して登録・支払う</button>
        <button class="btn btn--outline mt-sm" id="paywall-back-btn" type="button" style="width:100%;">プラン選択に戻る</button>
      </div>
      <p class="paywall-modal__note">決済は決済代行会社（PAY.JP または Stripe）で処理されます。カード情報は当サイトのサーバーには保存されません。解約後も投稿済みの実生は閲覧・削除が可能です。<a href="/pricing/" data-nav="pricing">料金とサービス内容</a></p>
    </div>
  </div>
`;
  (function insertModal() {
    if (document.getElementById('paywall-modal')) return;
    var main = document.querySelector('main') || document.body;
    main.insertAdjacentHTML('beforeend', MODAL_HTML);
    // English: the modal's words follow the language like the rest of the page
    if (typeof currentLang !== 'undefined' && currentLang === 'en' && typeof window.aoUiLanguage === 'function') {
      try { window.aoUiLanguage('en'); } catch (e) {}
    }
  })();

  // ========================================
  // PAY.JP CHECKOUT (inline card form in the paywall modal)
  // ========================================
  var _payjpInstance = null;
  var _payjpCardElement = null;
  var _selectedPlan = null;
  var _checkoutInProgress = false;

  // Lazy-load payjp.js v2 only when the card form is first shown
  function loadPayjpJs() {
    if (window.Payjp) return Promise.resolve();
    return new Promise(function(resolve, reject) {
      var s = document.createElement('script');
      s.src = 'https://js.pay.jp/v2/pay.js';
      s.onload = function() { resolve(); };
      s.onerror = function() { reject(new Error('payjp.js load failed')); };
      document.head.appendChild(s);
    });
  }

  function mountPayjpCard() {
    if (_payjpCardElement) return;
    _payjpInstance = window.Payjp(window._PAYJP_PUBLIC_KEY);
    var elements = _payjpInstance.elements();
    _payjpCardElement = elements.create('card');
    _payjpCardElement.mount('#payjp-card-element');
  }

  function startCheckout(plan) {
    if (!window._MEMBER_OPEN) { showPaywallModal('closed'); return; }
    var sb = window._supabaseClient;
    if (!sb || !window._currentUser) {
      // Not logged in: remember the selected plan, send to Google OAuth,
      // and resume checkout automatically on return (SIGNED_IN handler)
      if (supabase) {
        aoStore.setItem('pending_checkout_plan', plan === 'annual' ? 'annual' : 'monthly');
        aoStore.setItem('login_return_path', window.location.pathname || _basePath);
        showToast('ログイン後、そのままカード入力へ進みます');
        supabase.auth.signInWithOAuth({
          provider: 'google',
          options: {
            redirectTo: window.location.origin + (typeof _rootPath === 'string' ? _rootPath : _basePath),
            queryParams: { prompt: 'select_account' }
          }
        });
      } else {
        showToast('ログインが必要です', true);
      }
      return;
    }
    showCardStep(plan);
  }

  // Stripe: confirmation step, then redirect to Stripe Checkout
  function startStripeCheckout() {
    if (_checkoutInProgress) return;
    var errEl = document.getElementById('payjp-card-error');
    var payBtn = document.getElementById('paywall-pay-btn');
    _checkoutInProgress = true;
    if (payBtn) { payBtn.disabled = true; payBtn.textContent = '決済ページへ移動中...'; }
    if (errEl) errEl.textContent = '';
    supabase.auth.getSession().then(function(res) {
      if (!res.data || !res.data.session) { showToast('セッションエラー', true); _checkoutInProgress = false; if (payBtn) { payBtn.disabled = false; } return; }
      return fetch(window._SUPABASE_URL + '/functions/v1/create-checkout', {
        method: 'POST',
        headers: { 'Authorization': 'Bearer ' + res.data.session.access_token, 'Content-Type': 'application/json' },
        body: JSON.stringify({ plan: _selectedPlan })
      }).then(function(r) { return r.json(); }).then(function(data) {
        if (data && data.url) {
          if (typeof gtag === 'function') gtag('event', 'begin_checkout', { method: 'stripe_checkout', plan: _selectedPlan });
          window.location.href = data.url;
          return;
        }
        if (errEl) errEl.textContent = (data && data.error) || '決済ページを開けませんでした。時間をおいてお試しください。';
        _checkoutInProgress = false;
        if (payBtn) { payBtn.disabled = false; payBtn.textContent = '上記に同意して決済ページへ進む'; }
      });
    }).catch(function(err) {
      if (errEl) errEl.textContent = 'エラー: ' + err.message;
      _checkoutInProgress = false;
      if (payBtn) { payBtn.disabled = false; payBtn.textContent = '上記に同意して決済ページへ進む'; }
    });
  }

  // After returning from Stripe Checkout: confirm the subscription (webhook may lag a few seconds)
  (function handleCheckoutReturn() {
    var params = new URLSearchParams(window.location.search);
    var result = params.get('subscription');
    if (!result) return;
    var clean = window.location.pathname + window.location.hash;
    try { history.replaceState(history.state, '', clean); } catch (e) {}
    if (result === 'canceled') { setTimeout(function() { showToast('決済はキャンセルされました'); }, 800); return; }
    if (result !== 'success') return;
    var tries = 0;
    (function poll() {
      if (!window._currentUser) { if (++tries < 40) return setTimeout(poll, 500); return; }
      checkSubscription().then(function(ok) {
        if (ok) {
          if (typeof gtag === 'function') gtag('event', 'subscription_checkout_success', { method: 'stripe_checkout' });
          showToast('サブスクリプションを開始しました。実生を無制限に投稿できます');
          if (typeof renderProfileEditPage === 'function') renderProfileEditPage();
          if (typeof refreshSeedlingPreview === 'function') refreshSeedlingPreview();
        } else if (++tries < 40) {
          setTimeout(poll, 1500);
        } else {
          showToast('決済の反映に時間がかかっています。数分後に再読み込みしてください', true);
        }
      });
    })();
  })();

  // Step 2 of the paywall modal: card input for the chosen plan
  function showCardStep(plan) {
    _selectedPlan = plan === 'annual' ? 'annual' : 'monthly';
    if (typeof gtag === 'function') {
      gtag('event', 'plan_select', { plan: _selectedPlan });
      gtag('event', 'checkout_card_step', { plan: _selectedPlan });
    }
    var planSelect = document.getElementById('paywall-plan-select');
    var cardSection = document.getElementById('paywall-card-section');
    var planLabel = document.getElementById('paywall-selected-plan');
    var errEl = document.getElementById('payjp-card-error');
    if (!cardSection) return;
    if (planLabel) {
      planLabel.textContent = _selectedPlan === 'annual'
        ? '年額: 5,000円/年'
        : '月額: 500円/月';
    }
    if (errEl) errEl.textContent = '';
    if (planSelect) planSelect.classList.add('d-none');
    cardSection.classList.remove('d-none');

    var cardEl = document.getElementById('payjp-card-element');
    var payBtnS = document.getElementById('paywall-pay-btn');
    if (window._PAYMENT_PROVIDER === 'stripe') {
      // Card details are entered on Stripe's hosted page, not here
      if (cardEl) cardEl.classList.add('d-none');
      if (payBtnS) { payBtnS.disabled = false; payBtnS.textContent = '上記に同意して決済ページへ進む'; }
      return;
    }
    if (cardEl) cardEl.classList.remove('d-none');
    if (payBtnS) payBtnS.textContent = '上記に同意して登録・支払う';

    if (!window._PAYJP_PUBLIC_KEY) {
      if (errEl) errEl.textContent = '決済システムは現在準備中です。今しばらくお待ちください。';
      var payBtn = document.getElementById('paywall-pay-btn');
      if (payBtn) payBtn.disabled = true;
      return;
    }
    var payBtn2 = document.getElementById('paywall-pay-btn');
    if (payBtn2) payBtn2.disabled = false;
    loadPayjpJs().then(function() {
      mountPayjpCard();
    }).catch(function() {
      if (errEl) errEl.textContent = '決済モジュールの読み込みに失敗しました。再読み込みしてお試しください。';
    });
  }

  // Back to plan selection
  function showPlanStep() {
    var planSelect = document.getElementById('paywall-plan-select');
    var cardSection = document.getElementById('paywall-card-section');
    if (planSelect) planSelect.classList.remove('d-none');
    if (cardSection) cardSection.classList.add('d-none');
    _selectedPlan = null;
  }

  // Tokenize the card and create the subscription server-side
  function submitPayment() {
    if (!window._MEMBER_OPEN) return;
    if (window._PAYMENT_PROVIDER === 'stripe') { startStripeCheckout(); return; }
    if (_checkoutInProgress || !_payjpInstance || !_payjpCardElement) return;
    var errEl = document.getElementById('payjp-card-error');
    var payBtn = document.getElementById('paywall-pay-btn');
    _checkoutInProgress = true;
    if (payBtn) { payBtn.disabled = true; payBtn.textContent = '処理中...'; }
    if (errEl) errEl.textContent = '';

    function resetBtn() {
      _checkoutInProgress = false;
      if (payBtn) { payBtn.disabled = false; payBtn.textContent = '登録して支払う'; }
    }

    _payjpInstance.createToken(_payjpCardElement).then(function(result) {
      if (result.error) {
        if (errEl) errEl.textContent = result.error.message || 'カード情報を確認してください';
        resetBtn();
        return;
      }
      var sb = window._supabaseClient;
      sb.auth.getSession().then(function(res) {
        if (!res.data || !res.data.session) { showToast('セッションエラー', true); resetBtn(); return; }
        var token = res.data.session.access_token;
        fetch(window._SUPABASE_URL + '/functions/v1/payjp-subscribe', {
          method: 'POST',
          headers: {
            'Authorization': 'Bearer ' + token,
            'Content-Type': 'application/json'
          },
          body: JSON.stringify({ card_token: result.id, plan: _selectedPlan })
        })
        .then(function(r) { return r.json(); })
        .then(function(data) {
          if (data.success) {
            if (typeof window.gtag === 'function') {
              window.gtag('event', 'subscription_checkout_success', { method: 'payjp_inline' });
            }
            hidePaywallModal();
            showPlanStep();
            checkSubscription().then(function() {
              showToast('🌱 サブスクリプションを開始しました！実生を無制限に投稿できます');
              if (typeof refreshSeedlingPreview === 'function') refreshSeedlingPreview();
            });
            resetBtn();
          } else {
            if (errEl) errEl.textContent = data.error || '決済に失敗しました';
            resetBtn();
          }
        })
        .catch(function(err) {
          if (errEl) errEl.textContent = 'エラー: ' + err.message;
          resetBtn();
        });
      });
    });
  }

  // Cancel subscription (stops renewal; access lasts until the period end)
  function cancelSubscription() {
    var sb = window._supabaseClient;
    if (!sb || !window._currentUser) return;
    if (window._PAYMENT_PROVIDER === 'stripe' && window._subscriptionPlan !== 'granted') {
      // Stripe: the hosted customer portal handles cancellation, card updates and invoices
      sb.auth.getSession().then(function(res) {
        if (!res.data || !res.data.session) return;
        return fetch(window._SUPABASE_URL + '/functions/v1/create-portal', {
          method: 'POST',
          headers: { 'Authorization': 'Bearer ' + res.data.session.access_token, 'Content-Type': 'application/json' },
          body: '{}'
        }).then(function(r) { return r.json(); }).then(function(data) {
          if (data && data.url) { window.location.href = data.url; return; }
          showToast('管理ページを開けませんでした: ' + ((data && data.error) || 'Unknown'), true);
        });
      }).catch(function(err) { showToast('エラー: ' + err.message, true); });
      return;
    }
    var endDate = window._subscriptionEnd ? new Date(window._subscriptionEnd) : null;
    var endStr = endDate ? (endDate.getFullYear() + '/' + (endDate.getMonth() + 1) + '/' + endDate.getDate()) : '期間終了日';
    if (!window.confirm('サブスクリプションを解約しますか？\n' + endStr + ' までは引き続きご利用いただけます。以降の更新・請求は停止されます。')) {
      return;
    }
    sb.auth.getSession().then(function(res) {
      if (!res.data || !res.data.session) return;
      var token = res.data.session.access_token;
      fetch(window._SUPABASE_URL + '/functions/v1/payjp-cancel', {
        method: 'POST',
        headers: {
          'Authorization': 'Bearer ' + token,
          'Content-Type': 'application/json'
        },
        body: '{}'
      })
      .then(function(r) { return r.json(); })
      .then(function(data) {
        if (data.success) {
          showToast('解約を受け付けました。期間終了までご利用いただけます');
          checkSubscription().then(function() {
            if (typeof renderProfileEditPage === 'function') renderProfileEditPage();
          });
        } else {
          showToast('解約エラー: ' + (data.error || 'Unknown'), true);
        }
      })
      .catch(function(err) { showToast('エラー: ' + err.message, true); });
    });
  }

  // Card form buttons
  (function() {
    var payBtn = document.getElementById('paywall-pay-btn');
    var backBtn = document.getElementById('paywall-back-btn');
    if (payBtn) payBtn.addEventListener('click', submitPayment);
    if (backBtn) backBtn.addEventListener('click', showPlanStep);
  })();

  // Show paywall modal with focus trap and keyboard support
  var _paywallPreviousFocus = null;
  // the list of people who asked to hear when membership opens (BOARD 10-07b T86)
  var _paywallSource = '';
  var _memberNotifyOn = null;
  function refreshMemberNotifyUI() {
    var btn = document.getElementById('paywall-notify-btn'), on = document.getElementById('paywall-notify-on');
    if (!btn || !on) return;
    var logged = !!window._currentUser;
    var show = function(isOn) { _memberNotifyOn = isOn; btn.classList.toggle('d-none', !logged || isOn); on.classList.toggle('d-none', !logged || !isOn); };
    if (!logged || !supabase) { show(false); return; }
    supabase.from('member_interest').select('user_id').eq('user_id', window._currentUser.id).maybeSingle().then(function(r) { show(!!(r && r.data)); }, function() { show(false); });
  }
  function joinMemberNotify(source) {
    if (!supabase || !window._currentUser) return;
    supabase.rpc('set_member_interest', { p_source: source }).then(function(r) {
      if (r.error || !r.data || !r.data.ok) { showToast('登録できませんでした。時間をおいてお試しください', true); return; }
      if (typeof gtag === 'function') gtag('event', 'member_notify', { source: source });
      showToast('受付開始のお知らせを登録しました');
      refreshMemberNotifyUI();
    });
  }
  function showPaywallModal(source) {
    if (window._MEMBER_PAUSED) return;   // nothing is on sale
    var modal = document.getElementById('paywall-modal');
    if (!modal) return;
    _paywallSource = source || 'unknown';
    refreshMemberNotifyUI();
    _paywallPreviousFocus = document.activeElement;
    // Always start from the plan selection step
    showPlanStep();
    // Sign-up closed: one notice in place of the plans, the card form and the payment note
    var closed = !window._MEMBER_OPEN;
    ['paywall-plan-select', 'paywall-card-section'].forEach(function(id) { var el = document.getElementById(id); if (el && closed) el.classList.add('d-none'); });
    var note = modal.querySelector('.paywall-modal__note');
    if (note) note.classList.toggle('d-none', closed);
    var notice = document.getElementById('paywall-closed');
    if (notice) {
      notice.classList.toggle('d-none', !closed);
      var loginBtn = document.getElementById('paywall-closed-login');
      if (loginBtn) loginBtn.classList.toggle('d-none', !!window._currentUser);
      var done = document.getElementById('paywall-closed-done');
      if (done) done.classList.toggle('d-none', !window._currentUser);
    }
    if (closed && typeof gtag === 'function') gtag('event', 'member_interest', { source: source || 'unknown' });
    modal.style.display = 'flex';
    document.body.style.overflow = 'hidden';
    if (typeof gtag === 'function') gtag('event', 'paywall_view', { source: source || 'unknown' });
    // Focus the close button for keyboard users
    var closeBtn = document.getElementById('paywall-close-btn');
    if (closeBtn) setTimeout(function() { closeBtn.focus(); }, 50);
  }
  function hidePaywallModal() {
    var modal = document.getElementById('paywall-modal');
    if (!modal) return;
    modal.style.display = 'none';
    document.body.style.overflow = '';
    // Restore focus to the element that opened the modal
    if (_paywallPreviousFocus && _paywallPreviousFocus.focus) {
      _paywallPreviousFocus.focus();
      _paywallPreviousFocus = null;
    }
  }

  // Paywall modal: backdrop click, close button, plan buttons (replacing inline onclick)
  (function() {
    var backdrop = document.getElementById('paywall-backdrop');
    var closeBtn = document.getElementById('paywall-close-btn');
    var planMonthly = document.getElementById('plan-monthly');
    var planAnnual = document.getElementById('plan-annual');
    if (backdrop) backdrop.addEventListener('click', hidePaywallModal);
    if (closeBtn) closeBtn.addEventListener('click', hidePaywallModal);
    if (planMonthly) planMonthly.addEventListener('click', function() { startCheckout('monthly'); });
    if (planAnnual) planAnnual.addEventListener('click', function() { startCheckout('annual'); });
    var closedLogin = document.getElementById('paywall-closed-login');
    // logged out: remember the wish, log in, and put the name on the list once the session is back (T86)
    if (closedLogin) closedLogin.addEventListener('click', function() {
      try { sessionStorage.setItem('member_notify_intent', _paywallSource || 'unknown'); } catch (e) {}
      hidePaywallModal(); startGoogleLogin(window.location.pathname, 'member_interest');
    });
    var notifyBtn = document.getElementById('paywall-notify-btn');
    if (notifyBtn) notifyBtn.addEventListener('click', function() { joinMemberNotify(_paywallSource || 'unknown'); });
    var notifyCancel = document.getElementById('paywall-notify-cancel');
    if (notifyCancel) notifyCancel.addEventListener('click', function(e) {
      e.preventDefault();
      if (!supabase || !window._currentUser) return;
      supabase.from('member_interest').delete().eq('user_id', window._currentUser.id).then(function(r) {
        if (r.error) { showToast('取り消せませんでした。時間をおいてお試しください', true); return; }
        showToast('お知らせの登録を取り消しました');
        if (typeof gtag === 'function') gtag('event', 'member_notify_cancel', { source: 'paywall' });
        refreshMemberNotifyUI();
      });
    });
  })();

  // Escape key closes paywall modal; focus trap keeps Tab inside
  document.addEventListener('keydown', function(e) {
    var modal = document.getElementById('paywall-modal');
    if (!modal || modal.style.display !== 'flex') return;
    if (e.key === 'Escape') {
      e.preventDefault();
      hidePaywallModal();
      return;
    }
    // Focus trap: Tab/Shift+Tab stays within modal content
    if (e.key === 'Tab') {
      var content = modal.querySelector('.paywall-modal__content');
      if (!content) return;
      var focusable = Array.prototype.filter.call(
        content.querySelectorAll('button, [href], input, select, textarea, [tabindex]:not([tabindex="-1"])'),
        function(el) { return el.offsetParent !== null && !el.disabled; }
      );
      if (focusable.length === 0) return;
      var first = focusable[0];
      var last = focusable[focusable.length - 1];
      if (e.shiftKey) {
        if (document.activeElement === first) { e.preventDefault(); last.focus(); }
      } else {
        if (document.activeElement === last) { e.preventDefault(); first.focus(); }
      }
    }
  });


  window.aoMember = {
    showPaywallModal: showPaywallModal,
    hidePaywallModal: hidePaywallModal,
    startCheckout: startCheckout,
    cancelSubscription: cancelSubscription,
    joinMemberNotify: joinMemberNotify,
    resetPaywallSteps: showPlanStep
  };
})();
