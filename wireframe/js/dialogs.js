  (function() {
    var dialog = document.getElementById('parentPhotoDialog');
    var dlgImg = dialog.querySelector('img');
    var dlgLabel = dialog.querySelector('.dialog-label');
    var dlgClose = dialog.querySelector('.dialog-close');

    // Close on × button
    dlgClose.addEventListener('click', function() {
      dialog.close();
    });

    // Close on backdrop click (click outside the dialog-inner)
    dialog.addEventListener('click', function(e) {
      if (e.target === dialog) {
        dialog.close();
      }
    });

    // 12-22 (Yuta: the page does not zoom, the photo does): a tap on the photo no longer closes it; two fingers or a
    // double tap zoom it (app-core.js aoPinch, in the frame round the photo). × , a tap outside it, Esc and Back close it
    var dlgFrame = dlgImg.parentNode;
    var pinch = window.aoPinch && dlgFrame && dlgFrame.classList.contains('dialog-photo') ? window.aoPinch(dlgFrame, function() { return dlgImg; }) : null;

    // Clean up on close
    dialog.addEventListener('close', function() {
      dlgImg.src = '';
      if (pinch) pinch.reset();
    });

    // Open on parent photo click/tap, or Enter / Space on its button (12-15). The enlarged view shows the original
    // photo (data-full) even though the round one is a small copy, and its words follow the language.
    document.addEventListener('click', function(e) {
      var btn = e.target.closest && e.target.closest('.parent-photo-display .parent-photo-open');
      var el = btn ? btn.querySelector('img.has-photo') : e.target;
      if (!el || el.tagName !== 'IMG' || !el.classList.contains('has-photo') || !el.closest('.parent-photo-display')) return;
      e.preventDefault();
      e.stopPropagation();
      var src = el.getAttribute('data-full') || el.currentSrc || el.src;
      if (!src) return;   // a private photo whose address has not come yet
      var en = typeof currentLang !== 'undefined' && currentLang === 'en';
      dlgImg.src = src;
      dlgImg.alt = el.alt || '';
      dlgLabel.textContent = (btn && btn.getAttribute('data-title')) || el.alt || '';
      dialog.setAttribute('aria-label', en ? 'Parent plant photo' : '親株写真');
      dlgClose.setAttribute('aria-label', en ? 'Close' : '閉じる');
      dialog.showModal();
      dlgClose.focus();
    });
  })();

  // ---- 確認の窓と、保存できなかったときの文 (12-26, Yuta さん「全部進めて」) ----
  (function() {
    function L(ja, en) { return typeof currentLang !== 'undefined' && currentLang === 'en' ? en : ja; }
    var dlg = null, answer = null;
    function settle(v) { var a = answer; answer = null; if (a) a(v); }
    function build() {
      dlg = document.createElement('dialog');
      dlg.id = 'ao-confirm'; dlg.className = 'dialog-clean ao-confirm';
      dlg.setAttribute('role', 'alertdialog'); dlg.setAttribute('aria-modal', 'true');
      dlg.setAttribute('aria-labelledby', 'ao-confirm-title'); dlg.setAttribute('aria-describedby', 'ao-confirm-text');
      dlg.setAttribute('data-ui-keep', '');   // written in the page's language already
      dlg.innerHTML = '<h3 class="dialog-title" id="ao-confirm-title"></h3><div class="ao-confirm__text" id="ao-confirm-text"></div>'
        + '<div class="dialog-actions"><button type="button" class="btn btn--secondary" data-ao-no></button><button type="button" class="btn" data-ao-yes></button></div>';
      document.body.appendChild(dlg);
      dlg.addEventListener('click', function(e) {
        e.stopPropagation();   // the page under it does not take this tap as a tap of its own
        if (e.target.closest('[data-ao-yes]')) { var a = answer; answer = null; dlg.close(); if (a) a(true); return; }
        if (e.target.closest('[data-ao-no]')) { dlg.close(); return; }
        if (e.target !== dlg) return;
        var r = dlg.getBoundingClientRect();   // the card's own blank edge is not a tap outside it
        if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) dlg.close();
      });
      // やめる, Esc, Back and a tap outside all end here: the answer is no
      dlg.addEventListener('close', function() { settle(false); });
    }
    // o: { title, text (a new line = a new paragraph), ok, cancel, danger (true unless false) } → a promise of true / false.
    // Used in place of window.confirm, which shows the browser's own grey window.
    window.aoConfirm = function(o) {
      var lines = String(o.text || '').split(/\n+/).filter(Boolean);
      if (typeof HTMLDialogElement !== 'function' || !HTMLDialogElement.prototype.showModal) {
        return Promise.resolve(window.confirm([o.title].concat(lines).join('\n')));
      }
      if (!dlg) build();
      if (dlg.open) dlg.close();
      settle(false);
      dlg.querySelector('#ao-confirm-title').textContent = o.title;
      var box = dlg.querySelector('#ao-confirm-text');
      box.textContent = ''; box.hidden = !lines.length;
      lines.forEach(function(x) { var p = document.createElement('p'); p.textContent = x; box.appendChild(p); });
      var yes = dlg.querySelector('[data-ao-yes]'), no = dlg.querySelector('[data-ao-no]');
      yes.textContent = o.ok; no.textContent = o.cancel || L('やめる', 'Cancel');
      yes.className = 'btn ' + (o.danger === false ? 'btn--primary' : 'text-danger-border');
      return new Promise(function(done) {
        answer = done;
        dlg.showModal();
        no.focus({ preventScroll: true });   // Enter by mistake deletes nothing
      });
    };
    // Back (app-core.js popstate): closes this window first, whatever is open under it
    window.aoConfirmPop = function() { if (!dlg || !dlg.open) return false; dlg.close(); return true; };

    // What to say when something could not be saved, sent or deleted: what to do next, never the system's own words
    // ("Failed to fetch"). what: the first sentence in the page's language. A reason the database wrote in Japanese
    // for the reader is kept. The system's words go to the console.
    window.aoFailText = function(err, what) {
      if (err && err.aoSay) return err.message;
      var raw = String((err && (err.message || err.error_description)) || (typeof err === 'string' ? err : '') || '');
      if (raw) console.warn('[ao]', what || '', raw);
      var head = what ? what + L('。', '. ') : '';
      if ((typeof navigator !== 'undefined' && navigator.onLine === false) || /failed to fetch|networkerror|load failed|network ?(request|connection|error)|connection was lost|err_(network|internet|connection)|aborterror|fetch failed/i.test(raw)) {
        return head + L('通信を確かめて、もう一度お試しください', 'Check your connection and try again.');
      }
      if (/jwt|authentication required|not authenticated|not_signed_in|invalid (refresh )?token|session.*(missing|expired)/i.test(raw)) {
        return head + L('ログインが切れています。ログインし直してから、もう一度お試しください', 'You are signed out. Sign in again and retry.');
      }
      if (/permission denied|row-level security|not the owner|not_owner|not allowed|no edit key|invalid edit key/i.test(raw)) {
        return head + L('この記録を変えられるのは、載せた人だけです', 'Only the person who posted it can change it.');
      }
      if (/not[ _]found/i.test(raw)) {
        return head + L('記録が見つかりません。ページを開き直してください', 'The record was not found. Open the page again.');
      }
      if (/rate.?limit|too many|too_many/i.test(raw)) {
        return head + L('短い時間に続けて送られました。少し時間をおいてお試しください', 'Too many tries in a short time. Please wait a little and try again.');
      }
      if (/duplicate key|already exists|unique constraint/i.test(raw)) {
        return head + L('同じ名前がもうあります', 'That name is already there.');
      }
      // a reason the database wrote for the reader, in Japanese (the English page swaps it by js/ui-en.js)
      if (/[\u3040-\u30ff\u4e00-\u9fff]/.test(raw)) return raw;
      return head + L('時間をおいて、もう一度お試しください', 'Please try again in a little while.');
    };
  })();

  // ---- Deletion Request System ----
  (function() {
    var currentRequest = null; // { targetType, targetId, targetName }
    var _dialog, _targetEl, _optionsEl, _detailEl, _submitBtn, _cancelBtn, _titleEl;
    var _bound = false;

    function getEls() {
      _dialog = document.getElementById('delete-request-dialog');
      _targetEl = document.getElementById('delete-request-target');
      _optionsEl = document.getElementById('delete-reason-options');
      _detailEl = document.getElementById('delete-reason-detail');
      _submitBtn = document.getElementById('delete-request-submit');
      _cancelBtn = document.getElementById('delete-request-cancel');
      _titleEl = document.getElementById('delete-dialog-title');
      return !!_dialog;
    }

    function bindOnce() {
      if (_bound) return;
      _bound = true;

      _optionsEl.addEventListener('change', function(e) {
        if (e.target.name === 'delete-reason') {
          // the textarea starts with the d-none class; style.display alone could never show it.
          // 11-27: 誤った情報 and 重複 ask what is wrong too, or the report cannot be acted on
          var ask = DETAIL_ASK[e.target.value];
          _detailEl.classList.toggle('d-none', !ask);
          if (_detailNote) _detailNote.classList.toggle('d-none', !ask);
          if (_rightsNote) _rightsNote.classList.toggle('d-none', e.target.value !== 'rights');
          if (ask) { _detailEl.placeholder = askPh(ask); _detailEl.focus(); }
        }
      });

      _cancelBtn.addEventListener('click', function() {
        _dialog.close();
        currentRequest = null;
      });

      _dialog.addEventListener('click', function(e) {
        if (e.target === _dialog) { _dialog.close(); currentRequest = null; }
      });

      _submitBtn.addEventListener('click', function() {
        if (!currentRequest) return;
        var selected = _dialog.querySelector('input[name="delete-reason"]:checked');
        if (!selected) { showToast('理由を選択してください', true); return; }
        var reason = selected.value;
        var ask = DETAIL_ASK[reason];
        var reasonDetail = ask ? (_detailEl.value.trim() || null) : null;
        if (ask && ask.required && !reasonDetail) { showToast(askNeed(ask), true); _detailEl.focus(); return; }

        var sbClient = window._supabaseClient;
        if (!sbClient) { showToast('データベース接続エラー', true); return; }

        _submitBtn.disabled = true;
        _submitBtn.textContent = '送信中...';
        sbClient.rpc('submit_deletion_request', {
          p_target_type: currentRequest.targetType,
          p_target_id: currentRequest.targetId,
          p_target_name: currentRequest.targetName,
          p_reason: reason,
          p_reason_detail: reasonDetail
        }).then(function(res) {
          _submitBtn.disabled = false;
          _submitBtn.textContent = '送信';
          if (res.error) throw new Error(res.error.message);
          var result = res.data;
          if (result && !result.success) throw new Error(result.error || 'Failed');
          var wasMine = currentRequest && currentRequest.mine;
          _dialog.close();
          currentRequest = null;
          showToast(wasMine ? '削除依頼を送信しました' : '報告を送信しました');
        }).catch(function(err) {
          _submitBtn.disabled = false;
          _submitBtn.textContent = '送信';
          showToast(window.aoFailText(err, currentLang === 'en' ? 'Could not send it' : '送れませんでした'), true);
        });
      });
    }

    // reasons that open the box: what it asks, and whether it may be left empty
    var DETAIL_ASK = {
      wrong_info: { required: true, ph: 'どこが違いますか？（例: 交配式が逆。作出者の Instagram では A × B と書いています）。正しい情報や出典のリンクがあれば添えてください', need: 'どこが違うかを、ひとことでも書いてください',
        phEn: 'What is wrong? (e.g. The cross is the wrong way round. The breeder\'s Instagram says A × B.) Add the right information or a link to the source if you have one', needEn: 'Please say what is wrong, even in a few words' },
      duplicate: { required: false, ph: 'どの名前と同じですか？（任意）', need: '', phEn: 'Which name is it the same as? (optional)', needEn: '' },
      irrelevant: { required: false, ph: 'どこが違いますか？（任意）', need: '', phEn: 'What is wrong with it? (optional)', needEn: '' },
      copyright: { required: false, ph: 'もとの写真の場所（リンク）や、撮った人がわかれば書いてください（任意）', need: '', phEn: 'Where the original photo is (a link), or who took it, if you know (optional)', needEn: '' },
      // 11-28: 名誉・プライバシー・著作権など. A formal 削除の申出 from the person or rights holder goes through お問い合わせ
      rights: { required: true, ph: 'どの部分が、どの権利（名誉・プライバシー・著作権・肖像など）を侵害していますか？', need: 'どの部分が、どう侵害しているかを書いてください',
        phEn: 'Which part infringes which right (reputation, privacy, copyright, likeness, and so on)?', needEn: 'Please say which part infringes and how' },
      impersonation: { required: false, ph: '本来の人やお店の名前、その方のページのリンクなど（任意）', need: '', phEn: 'The real person\'s or shop\'s name, a link to their page, and so on (optional)', needEn: '' },
      other: { required: true, ph: '詳細を入力...', need: '詳細を入力してください', phEn: 'Add details...', needEn: 'Please add some details' }
    };
    // 12-17: the box's hint and the "please write" message follow the page's language (a textarea's placeholder is
    // never swapped by js/ui-en.js)
    function _askEn() { return typeof currentLang !== 'undefined' && currentLang === 'en'; }
    function askPh(ask) { return _askEn() ? ask.phEn : ask.ph; }
    function askNeed(ask) { return _askEn() ? ask.needEn : ask.need; }
    var _detailNote = null, _rightsNote = null;

    var cultivarReasons = [
      { value: 'duplicate', label: '重複している品種' },
      { value: 'wrong_info', label: '誤った情報' },
      { value: 'created_by_mistake', label: '間違えて作成した' },
      { value: 'spam', label: 'スパム・不適切な内容' },
      { value: 'rights', label: '権利の侵害（名誉・プライバシー・著作権など）' },
      { value: 'other', label: 'その他' }
    ];

    var imageReasons = [
      { value: 'irrelevant', label: '無関係な画像' },
      { value: 'inappropriate', label: '不適切な画像' },
      { value: 'copyright', label: '著作権侵害の可能性' },
      { value: 'rights', label: 'ほかの権利の侵害（肖像・プライバシーなど）' },
      { value: 'uploaded_by_mistake', label: '間違えてアップロードした' },
      { value: 'other', label: 'その他' }
    ];

    var profileReasons = [
      { value: 'impersonation', label: 'なりすまし' },
      { value: 'spam', label: 'スパム・宣伝' },
      { value: 'inappropriate', label: '不適切な内容' },
      { value: 'rights', label: '権利の侵害（名誉・プライバシー・著作権など）' },
      { value: 'other', label: 'その他' }
    ];

    // 教えてほしい株 (11-29): a comment on an sp. entry
    var commentReasons = [
      { value: 'spam', label: 'スパム・宣伝' },
      { value: 'inappropriate', label: '不適切な内容' },
      { value: 'wrong_info', label: '誤った情報' },
      { value: 'rights', label: '権利の侵害（名誉・プライバシー・著作権など）' },
      { value: 'other', label: 'その他' }
    ];

    // mine: the photo is the visitor's own (or they are an admin), so 間違えてアップロードした and the 削除依頼 wording apply
    function openDialog(targetType, targetId, targetName, mine) {
      if (!getEls()) return;
      bindOnce();
      currentRequest = { targetType: targetType, targetId: targetId, targetName: targetName, mine: !!mine };
      _targetEl.textContent = targetName || '';
      if (_titleEl) _titleEl.textContent = targetType === 'cultivar' ? '誤りを報告' : targetType === 'profile' ? 'プロフィールを報告' : targetType === 'comment' ? 'コメントを報告' : (mine ? '写真の削除依頼' : '写真を報告');
      var reasons = targetType === 'cultivar' ? cultivarReasons : targetType === 'profile' ? profileReasons : targetType === 'comment' ? commentReasons
        : imageReasons.filter(function(r) { return mine || r.value !== 'uploaded_by_mistake'; });
      _optionsEl.innerHTML = '';
      reasons.forEach(function(r) {
        var label = document.createElement('label');
        label.style.cssText = 'display:flex;align-items:center;gap:8px;cursor:pointer;font-size:0.9rem;';
        var radio = document.createElement('input');
        radio.type = 'radio';
        radio.name = 'delete-reason';
        radio.value = r.value;
        label.appendChild(radio);
        label.appendChild(document.createTextNode(r.label));
        _optionsEl.appendChild(label);
      });
      _detailEl.classList.add('d-none');
      _detailEl.style.display = '';
      _detailEl.value = '';
      if (!_detailNote) {
        _detailNote = document.createElement('p');
        _detailNote.className = 'dialog-detail-note text-xs text-muted d-none';
        _detailNote.textContent = '書いた内容は管理者だけが読みます。直すときの手がかりにします。';
        _detailEl.insertAdjacentElement('afterend', _detailNote);
      }
      _detailNote.classList.add('d-none');
      if (!_rightsNote) {
        _rightsNote = document.createElement('p');
        _rightsNote.className = 'dialog-detail-note text-xs text-muted d-none';
        _rightsNote.appendChild(document.createTextNode('ご本人や権利をお持ちの方は、'));
        var cl = document.createElement('a');
        cl.href = '/contact/';
        cl.setAttribute('data-nav', 'contact');
        cl.textContent = 'お問い合わせ';
        cl.addEventListener('click', function () { _dialog.close(); currentRequest = null; });
        _rightsNote.appendChild(cl);
        _rightsNote.appendChild(document.createTextNode('（区分「コンテンツ削除要請」）から、お名前と連絡先をそえて正式に削除を申し出ることもできます。'));
        _detailNote.insertAdjacentElement('afterend', _rightsNote);
      }
      _rightsNote.classList.add('d-none');
      _dialog.showModal();
    }

    // 11-29: report a comment in the 教えてほしい株 box (js/sp-ask.js)
    document.addEventListener('click', function(e) {
      var btn = e.target.closest && e.target.closest('[data-ask-report]');
      if (!btn) return;
      e.preventDefault();
      if (!window._currentUser) { if (window.requireLogin) window.requireLogin(null); return; }
      var row = btn.closest('[data-comment-id]');
      var who = row ? (row.querySelector('.spc__h b') || {}).textContent || '' : '';
      var text = row ? ((row.querySelector('.spc__b') || {}).textContent || '').slice(0, 60) : '';
      var h1 = document.querySelector('#page-cultivar h1');
      openDialog('comment', btn.getAttribute('data-ask-report'), (h1 ? h1.textContent.trim() + ' / ' : '') + who + '「' + text + '」', false);
    });

    // 11-28: report someone else's profile (the button shows on profiles that are not one's own, js/pages.js)
    document.addEventListener('click', function(e) {
      var btn = e.target.closest('#profile-report-btn');
      if (!btn) return;
      e.preventDefault();
      var page = document.getElementById('page-profile');
      var uid = page && page.getAttribute('data-profile-uid');
      if (!uid) return;
      var nameEl = document.getElementById('profile-display-name');
      openDialog('profile', uid, nameEl ? nameEl.textContent.trim() : '', false);
    });

    // Cultivar delete request button (event delegation)
    document.addEventListener('click', function(e) {
      var btn = e.target.closest('#detail-delete-request-btn');
      if (!btn) return;
      e.preventDefault();
      var h1 = document.querySelector('#page-cultivar h1');
      var cultivarName = h1 ? h1Key(h1) : '';
      if (!cultivarName) return;

      // Get cultivar ID - use stored ID first, fallback to name search
      var sbClient = window._supabaseClient;
      if (!sbClient) { showToast('データベース接続エラー', true); return; }
      var storedId = document.getElementById('page-cultivar').getAttribute('data-cultivar-id');
      var query;
      if (storedId) {
        query = sbClient.from('cultivars').select('id').eq('id', storedId).limit(1);
      } else {
        query = sbClient.from('cultivars').select('id').eq('cultivar_name', cultivarName).limit(1);
      }
      query.then(function(res) {
        if (res.error || !res.data || res.data.length === 0) {
          showToast('品種が見つかりません', true);
          return;
        }
        openDialog('cultivar', res.data[0].id, cultivarName);
      });
    });

    // Image delete request (modify existing gallery__delete behavior)
    document.addEventListener('click', function(e) {
      var deleteLink = e.target.closest('.gallery__delete');
      if (!deleteLink) return;
      e.preventDefault();
      e.stopPropagation();

      var item = deleteLink.closest('.gallery__item');
      if (!item) return;

      var imageId = item.getAttribute('data-image-id');
      if (!imageId) return; // no image ID, can't submit request

      var h1 = document.querySelector('#page-cultivar h1');
      var cultivarName = h1 ? h1Key(h1) : '';
      openDialog('image', imageId, cultivarName, deleteLink.getAttribute('data-mine') === '1');
    });
  })();
