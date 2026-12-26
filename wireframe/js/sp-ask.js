/* ============================================================
   教えてほしい株 (2026-11-29, Yuta)
   An sp. entry (a species whose name is "Genus sp. …") can ask for what its poster does not know: the name
   (trade name or species), the locality, where it came from, or something else in their own words.
   - The form: 「教えてほしい株に載せる」 with the choices, under the name (sp. only; 名前なし ticks it with 名前).
     Saved with set_cultivar_ask after the entry is posted or edited.
   - The entry's page: one comment box between the photos and 由来の記録. Anyone reads; a signed-in person writes
     (add_ask_comment); each comment has 報告 (the existing 報告 dialog, target 'comment'); the writer can delete
     their own; the admin can hide one. The poster sees how to rename it with 編集.
   - The top page: 「教えてほしい株」 above 最近加わった名前, newest first, with what is asked and the comment count.
   - After the poster renames an sp. to a real name, the box says the name is known and keeps the comments.
   The new columns and table come from supabase/migrations/20261129100000_sp_ask.sql. Until that is applied the
   reads fail quietly and none of this shows.
   ============================================================ */
(function () {
  'use strict';
  var $ = function (id) { return document.getElementById(id); };
  function en() { return typeof currentLang !== 'undefined' && currentLang === 'en'; }
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function sb() { return window._supabaseClient; }
  function toast(m, bad) { if (typeof showToast === 'function') showToast(m, bad); }
  function sci(n) { return window.sciNameHtml ? window.sciNameHtml(n) : esc(n); }
  function L(jp, e) { return en() ? e : jp; }
  var TOPIC = {
    name: ['名前（流通名・学名）', 'name (trade name or species)', '名前', 'name'],
    origin: ['産地', 'locality', '産地', 'locality'],
    source: ['入手元・流通の経緯', 'where it came from', '入手元', 'source'],
    other: ['その他', 'other', 'その他', 'other']
  };
  var ORDER = ['name', 'origin', 'source', 'other'];
  function topicsLong(t) { return ORDER.filter(function (k) { return (t || []).indexOf(k) !== -1 && k !== 'other'; }).map(function (k) { return TOPIC[k][en() ? 1 : 0]; }); }
  function topicsShort(t) { return ORDER.filter(function (k) { return (t || []).indexOf(k) !== -1; }).map(function (k) { return TOPIC[k][en() ? 3 : 2]; }).join(en() ? ', ' : '・'); }
  function isSpName(n) { return /^[A-Z][A-Za-z-]* sp\.( |$)/.test(String(n || '')); }
  function ymd(iso) { var d = new Date(iso); return isNaN(d) ? '' : d.getFullYear() + '.' + ('0' + (d.getMonth() + 1)).slice(-2) + '.' + ('0' + d.getDate()).slice(-2); }
  function me() { return window._currentUser || null; }
  function isAdmin() { var u = me(); return !!(u && u.app_metadata && u.app_metadata.role === 'admin'); }

  // ---------- data: every entry with a question (open or answered), and the comment counts ----------
  var asks = {}, loaded = false, loading = null, counts = {};
  function load(force) {
    if (loading && !force) return loading;
    var c = sb(); if (!c) return Promise.resolve();
    loading = c.from('cultivars').select('id, cultivar_name, genus, type, user_id, created_at, ask_topics, ask_other, ask_closed_at, ask_closed_from')
      .not('ask_topics', 'is', null).eq('is_private', false).order('created_at', { ascending: false }).limit(300)
      .then(function (r) {
        if (!r || r.error) { loaded = true; return; }   // the SQL is not applied yet: nothing shows
        asks = {};
        (r.data || []).forEach(function (x) { if (x.ask_topics && x.ask_topics.length) asks[x.id] = x; });
        var ids = Object.keys(asks).map(Number);
        if (!ids.length) { loaded = true; return; }
        return c.from('ask_comments').select('cultivar_id').in('cultivar_id', ids).then(function (q) {
          counts = {};
          ((q && q.data) || []).forEach(function (x) { counts[x.cultivar_id] = (counts[x.cultivar_id] || 0) + 1; });
          loaded = true;
        });
      }, function () { loaded = true; });
    return loading;
  }

  // ---------- the top page ----------
  var showAll = false;
  function drawStrip() {
    var host = $('front-new'); if (!host) return;
    var old = $('sp-ask-strip');
    var open = Object.keys(asks).map(function (k) { return asks[k]; }).filter(function (a) { return !a.ask_closed_at && isSpName(a.cultivar_name); })
      .sort(function (a, b) { return String(b.created_at).localeCompare(String(a.created_at)); });
    if (!open.length) { if (old) old.remove(); return; }
    var thumbs = window._thumbMap || {};
    var list = showAll ? open : open.slice(0, 8);
    var h = '<div class="spw__head"><h2 class="section-title">' + L('教えてほしい株', 'Plants we\'d like to know more about') + '</h2>'
      + (open.length > list.length || showAll ? '<button type="button" class="spw__all" data-spw-all>' + (showAll ? L('閉じる', 'Show fewer') : L(open.length + ' 株すべて →', 'See all ' + open.length + ' →')) + '</button>' : '') + '</div>'
      + '<p class="spw__lead">' + L('sp. の株です。流通名や学名、由来をご存じならコメントで。', 'sp. plants whose owners would like to know more. Know something? Leave a comment.') + '</p>'
      + '<div class="spw__row' + (showAll ? ' spw__row--all' : '') + '">';
    list.forEach(function (a) {
      var shortN = a.cultivar_name.replace(/^\S+\s/, '');
      var tp = thumbs[a.cultivar_name];
      var img = tp ? '<img class="spw__img" alt="" loading="lazy" decoding="async" src="' + esc(window.galleryImg ? window.galleryImg(tp, 480) : (window._SUPABASE_URL || '') + '/storage/v1/object/public/gallery-images/' + tp) + '">'
        : '<span class="spw__img spw__img--none" aria-hidden="true">sp.</span>';
      var n = counts[a.id] || 0;
      h += '<a class="spw__card" href="#" data-spw-open="' + a.id + '" data-genus="' + esc(a.genus) + '" data-short="' + esc(shortN) + '">' + img
        + '<span class="spw__want">' + L('知りたい: ', 'Wants: ') + esc(topicsShort(a.ask_topics)) + '</span>'
        + '<span class="spw__name">' + sci(a.cultivar_name) + '</span>'
        + '<span class="spw__meta">' + (n ? L('コメント ' + n, n + (n === 1 ? ' comment' : ' comments')) : L('コメントなし', 'no comments yet')) + '</span></a>';
    });
    h += '</div>';
    if (!old) { old = document.createElement('section'); old.className = 'spw'; old.id = 'sp-ask-strip'; host.insertAdjacentElement('afterbegin', old); }
    old.innerHTML = h;
  }
  document.addEventListener('click', function (e) {
    if (!e.target.closest) return;
    var all = e.target.closest('[data-spw-all]');
    if (all) { e.preventDefault(); showAll = !showAll; drawStrip(); return; }
    var card = e.target.closest('[data-spw-open]');
    if (card) {
      e.preventDefault();
      if (window.navigateToCultivarById) window.navigateToCultivarById(Number(card.getAttribute('data-spw-open')), card.getAttribute('data-genus'), card.getAttribute('data-short'));
    }
  });
  document.addEventListener('ao:thumbs', function () { if ($('sp-ask-strip')) drawStrip(); });

  // ---------- the entry's page ----------
  var cur = null;   // { id, name, owner }
  window.spAskDetail = function (cultivarName, cData) {
    var old = $('sp-ask-box'); if (old) old.remove();
    cur = null;
    if (!cData || !cData._id) return;
    var draw = function () {
      var a = asks[cData._id];
      if (!a || !$('page-cultivar')) return;
      cur = { id: cData._id, name: cultivarName, owner: cData._userId || a.user_id, ask: a };
      drawBox([]);
      loadComments();
    };
    if (loaded) draw(); else load().then(draw);
  };
  function anchor() {
    var h = document.querySelector('#page-cultivar h2[data-i18n="origins"]');
    return h ? h.parentElement : null;
  }
  function drawBox(comments) {
    if (!cur) return;
    var a = cur.ask, closed = !!a.ask_closed_at, u = me(), mine = !!(u && cur.owner && u.id === cur.owner);
    if (closed && !comments.length) { var o0 = $('sp-ask-box'); if (o0) o0.remove(); return; }
    var h = '';
    if (closed) {
      var from = String(a.ask_closed_from || '').replace(/^\S+\s/, '');
      var to = String(a.cultivar_name || cur.name).replace(/^\S+\s/, '');
      h += '<div class="spc__k">' + L('名前が分かりました', 'Name found') + '</div>'
        + '<div class="spc__title">' + L('名前を直しました', 'The name was changed') + '</div>'
        + '<p class="spc__lead">' + (en() ? esc(ymd(a.ask_closed_at)) + ': the owner changed it from ' + esc(from) + ' to ' + esc(to) + '. A search for the old name still finds this page.'
          : esc(ymd(a.ask_closed_at)) + '、投稿主が ' + esc(from) + ' から ' + esc(to) + ' に直しました。前の名前で探しても、このページが出ます。') + '</p>';
    } else {
      var lt = topicsLong(a.ask_topics);
      h += '<div class="spc__k">' + L('教えてほしい株', 'Help wanted') + '</div>'
        + '<div class="spc__title">' + L('流通名や学名、由来をご存じですか？', 'Know its trade name, species or history?') + '</div>'
        + '<p class="spc__q"><span class="spc__ql">' + L('投稿主の質問', 'The owner asks') + '</span>'
        + (lt.length ? '<span>' + esc(en() ? 'Would like to know: ' + lt.join(', ') : lt.join('・') + 'を知りたい') + '</span>' : '')
        + (a.ask_other ? '<span data-ui-keep>' + esc(a.ask_other) + '</span>' : '') + '</p>';
    }
    if (!comments.length) h += '<p class="spc__none">' + L('まだコメントはありません。', 'No comments yet.') + '</p>';
    comments.forEach(function (c) {
      var own = u && c.user_id === u.id;
      h += '<div class="spc__c" data-comment-id="' + c.id + '"><div class="spc__h"><b>' + esc(names[c.user_id] || L('名前未設定', 'No name')) + '</b>'
        + (c.user_id && c.user_id === cur.owner ? '<span class="spc__op">' + L('投稿主', 'owner') + '</span>' : '') + '<span>' + esc(ymd(c.created_at)) + '</span>'
        + '<span class="spc__acts">'
        + (own ? '<button type="button" class="spc__a" data-ask-del="' + c.id + '">' + L('削除', 'Delete') + '</button>'
          : '<button type="button" class="spc__a" data-ask-report="' + c.id + '">' + L('報告', 'Report') + '</button>')
        + (isAdmin() && !own ? '<button type="button" class="spc__a" data-ask-hide="' + c.id + '">' + L('隠す', 'Hide') + '</button>' : '')
        + '</span></div><div class="spc__b" data-ui-keep>' + esc(c.body) + '</div></div>';
    });
    if (!closed) {
      if (u) {
        var nm = (window._profileCache && window._profileCache[u.id]) || '';
        h += '<textarea class="spc__in" id="sp-ask-text" maxlength="1000" placeholder="' + esc(L('名前や由来と、そう思う理由・出どころ', 'The name or history, and why you think so (a source helps)')) + '"></textarea>'
          + '<div class="spc__row"><span class="spc__note">' + esc(nm ? L('「' + nm + '」の名前で公開されます。', 'Shown under your name, ' + nm + '.') : L('表示名で公開されます。', 'Shown under your display name.')) + '</span>'
          + '<button type="button" class="btn btn--primary btn--sm" id="sp-ask-send">' + L('コメントする', 'Comment') + '</button></div>';
      } else {
        h += '<div class="spc__login">' + L('コメントするにはログインが必要です。', 'Sign in to comment.') + '<br><button type="button" class="btn btn--primary btn--sm" id="sp-ask-login">' + L('Google でログイン', 'Sign in with Google') + '</button></div>';
      }
      if (mine) h += '<div class="spc__own">' + L('あなたの株です。トップの「教えてほしい株」に載っています。名前が分かったら「編集」から直してください。写真と前の名前も一緒に移ります。',
        'This is your plant, and it is on the top page under "Plants we\'d like to know more about". Once you know the name, change it with Edit. The photos and the old name move with it.')
        + '<br><button type="button" class="btn btn--secondary btn--sm" id="sp-ask-edit">' + L('名前を直す', 'Change the name') + '</button></div>';
    }
    var box = $('sp-ask-box');
    if (!box) {
      var at = anchor(); if (!at) return;
      box = document.createElement('section'); box.id = 'sp-ask-box'; at.parentElement.insertBefore(box, at);
    }
    box.className = 'spc' + (closed ? ' spc--done' : '');
    box.innerHTML = h;
  }
  var names = {};
  function loadComments() {
    var c = sb(), id = cur && cur.id; if (!c || !id) return;
    c.from('ask_comments').select('id, user_id, body, created_at').eq('cultivar_id', id).order('created_at', { ascending: true }).then(function (r) {
      if (!cur || cur.id !== id) return;
      // ブロック (12-22): comments by a person hidden from me are left out
      var list = ((r && !r.error && r.data) || []).filter(function (x) { return !(window.aoBlocks && window.aoBlocks.hides(x.user_id)); });
      counts[id] = list.length;
      var need = list.map(function (x) { return x.user_id; }).filter(function (u, i, arr) { return u && !names[u] && arr.indexOf(u) === i; });
      var done = function () { if (cur && cur.id === id) drawBox(list); };
      if (!need.length) return done();
      c.from('profiles').select('id, display_name').in('id', need).then(function (p) {
        ((p && p.data) || []).forEach(function (x) { names[x.id] = x.display_name || ''; });
        done();
      }, done);
    });
  }
  document.addEventListener('click', function (e) {
    if (!e.target.closest || !e.target.closest('#sp-ask-box')) return;
    var t = e.target;
    if (t.closest('#sp-ask-login')) { e.preventDefault(); if (window.requireLogin) window.requireLogin({ a: 'record', k: cur && cur.name }); return; }
    if (t.closest('#sp-ask-edit')) { e.preventDefault(); var b = $('detail-edit-btn'); if (b) b.click(); return; }
    if (t.closest('#sp-ask-send')) { e.preventDefault(); send(t.closest('#sp-ask-send')); return; }
    var del = t.closest('[data-ask-del]');
    if (del) {
      e.preventDefault();
      window.aoConfirm({ title: L('このコメントを消しますか？', 'Delete this comment?'), text: L('元には戻せません。', 'This cannot be undone.'), ok: L('消す', 'Delete') }).then(function (yes) {
        if (!yes) return;
        sb().from('ask_comments').delete().eq('id', Number(del.getAttribute('data-ask-del'))).then(function (r) {
          if (r && r.error) return toast(window.aoFailText(r.error, L('消せませんでした', 'Could not delete it')), true);
          toast(L('コメントを消しました', 'Comment deleted')); loadComments();
        });
      });
      return;
    }
    var hide = t.closest('[data-ask-hide]');
    if (hide) {
      e.preventDefault();
      sb().rpc('admin_hide_ask_comment', { p_id: Number(hide.getAttribute('data-ask-hide')), p_hidden: true }).then(function (r) {
        if (r && (r.error || (r.data && r.data.success === false))) return toast(window.aoFailText(r.error || r.data.error, L('隠せませんでした', 'Could not hide it')), true);
        toast(L('コメントを隠しました', 'Comment hidden')); loadComments();
      });
    }
    // 報告 opens the existing dialog (js/dialogs.js, data-ask-report)
  });
  function send(btn) {
    var ta = $('sp-ask-text'); if (!ta || !cur) return;
    var body = ta.value.trim();
    if (!body) { toast(L('コメントを書いてください', 'Write a comment first'), true); ta.focus(); return; }
    if (window.aoNameGate && window.aoNameGate()) return;
    btn.disabled = true;
    sb().rpc('add_ask_comment', { p_cultivar_id: cur.id, p_body: body }).then(function (r) {
      btn.disabled = false;
      if (r && (r.error || (r.data && r.data.success === false))) return toast(window.aoFailText(r.error || r.data.error, L('送れませんでした', 'Could not send it')), true);
      ta.value = '';
      toast(L('コメントしました', 'Comment posted'));
      loadComments();
      if ($('sp-ask-strip')) drawStrip();
    }, function () { btn.disabled = false; toast(L('送信できませんでした', 'Could not send'), true); });
  }

  // ---------- the form ----------
  var form = $('sp-ask-form'), on = $('sp-ask-on'), body = $('sp-ask-body'), other = $('sp-ask-other');
  function topicBoxes() { return document.querySelectorAll('#sp-ask-form input[name="sp-ask-topic"]'); }
  function spChosen() {
    var pg = $('page-contribute'); if (!pg || !form) return false;
    var type = (document.querySelector('#page-contribute input[name="cultivar-type"]:checked') || {}).value || 'species';
    var chip = document.querySelector('#species-subcategory .chip.active');
    var q = chip ? chip.getAttribute('data-subcategory') : 'species';
    var picking = $('name-builder') && $('name-builder').classList.contains('nb-picking');
    return type === 'species' && q === 'sp' && !picking;
  }
  function syncForm() {
    if (!form) return;
    form.hidden = !spChosen();
    if (body) body.hidden = !on.checked;
    var oth = document.querySelector('#sp-ask-form input[value="other"]');
    if (other) other.hidden = !(oth && oth.checked);
  }
  function setForm(a) {
    if (!form) return;
    on.checked = !!(a && a.ask_topics && a.ask_topics.length && !a.ask_closed_at);
    topicBoxes().forEach(function (b) { b.checked = !!(on.checked && a.ask_topics.indexOf(b.value) !== -1); });
    if (other) other.value = (on.checked && a.ask_other) || '';
    syncForm();
  }
  if (form) {
    document.addEventListener('change', function (e) {
      if (!e.target) return;
      if (e.target.id === 'nb-nameless' && e.target.checked) {
        // 名前なし: listed with 名前 already chosen (it can still be changed)
        on.checked = true;
        var nb = document.querySelector('#sp-ask-form input[value="name"]'); if (nb) nb.checked = true;
      }
      if (e.target.id === 'sp-ask-on' && on.checked && !Array.prototype.some.call(topicBoxes(), function (b) { return b.checked; })) {
        var first = document.querySelector('#sp-ask-form input[value="name"]'); if (first) first.checked = true;
      }
      if (e.target.name === 'sp-ask-topic' && e.target.value === 'other' && e.target.checked && other) setTimeout(function () { other.focus(); }, 0);
      setTimeout(syncForm, 0);
    });
    document.addEventListener('click', function (e) { if (e.target.closest && e.target.closest('#page-contribute')) setTimeout(syncForm, 0); });
    document.addEventListener('ao:page', function (e) { if (e.detail === 'contribute') setTimeout(syncForm, 50); });
  }
  // what to save: null = leave as it is (not an sp. now); { topics: null } = take the question off
  window.spAskFormValue = function () {
    if (!form || form.hidden || !spChosen()) return null;
    if (!on.checked) return { topics: null, other: null };
    var t = Array.prototype.filter.call(topicBoxes(), function (b) { return b.checked; }).map(function (b) { return b.value; });
    if (!t.length) return { error: L('知りたいことを 1 つ以上選んでください', 'Choose at least one thing you would like to know') };
    var o = other ? other.value.trim() : '';
    if (t.indexOf('other') !== -1 && !o) return { error: L('「その他」の内容を書いてください', 'Write what else you would like to know') };
    return { topics: t, other: t.indexOf('other') !== -1 ? o : null };
  };
  window.spAskSave = function (id, sel, fullName) {
    if (!id || !sel || sel.error) return Promise.resolve();
    var prev = asks[id];
    if (!sel.topics && !prev) return Promise.resolve();
    return sb().rpc('set_cultivar_ask', { p_cultivar_id: id, p_topics: sel.topics, p_other: sel.other }).then(function (r) {
      if (r && (r.error || (r.data && r.data.success === false))) { toast(window.aoFailText(r.error || r.data.error, L('質問を保存できませんでした', 'The question was not saved')), true); return; }
      if (sel.topics) {
        var c = (window.cultivarData && fullName && window.cultivarData[fullName]) || null;
        asks[id] = Object.assign({}, prev || {}, { id: id, cultivar_name: fullName || (prev && prev.cultivar_name) || '', genus: (fullName || '').split(' ')[0] || (prev && prev.genus),
          user_id: (prev && prev.user_id) || (me() && me().id), created_at: (prev && prev.created_at) || new Date().toISOString(),
          ask_topics: sel.topics, ask_other: sel.other, ask_closed_at: null, ask_closed_from: null });
      } else delete asks[id];
      drawStrip();
    }, function () {});
  };
  // a rename moves the page's copy too: the photos and the question follow the new name (the database did it already)
  window.spAskAfterRename = function (oldKey, newKey, entry) {
    var oldN = String(oldKey).replace(' [Seedling]', ''), newN = String(newKey).replace(' [Seedling]', '');
    var tm = window._thumbMap; if (tm && tm[oldN] && !tm[newN]) { tm[newN] = tm[oldN]; delete tm[oldN]; }
    if (entry) { entry._aliases = (entry._aliases || []).concat(entry._aliases && entry._aliases.indexOf(oldN) !== -1 ? [] : [oldN]); }
    var a = entry && asks[entry._id];
    if (a) {
      if (isSpName(oldN) && !isSpName(newN) && !a.ask_closed_at) { a.ask_closed_at = new Date().toISOString(); a.ask_closed_from = oldN; }
      a.cultivar_name = newN;
      drawStrip();
    }
  };
  window.spAskReset = function (alsoNameless) {
    if (!form) return;
    on.checked = false; topicBoxes().forEach(function (b) { b.checked = false; }); if (other) other.value = '';
    if (alsoNameless) { var nl = $('nb-nameless'); if (nl && nl.checked) { nl.checked = false; nl.dispatchEvent(new Event('change', { bubbles: true })); } }
    syncForm();
  };
  // edit: the form shows the question the entry has now
  var _enter = window.enterEditMode;
  if (typeof _enter === 'function') window.enterEditMode = function (name, x, id) {
    var r = _enter.apply(this, arguments);
    var data = window.cultivarData && (window.cultivarData[name] || window.cultivarData[name + ' [Seedling]']);
    var cid = (data && data._id) || id;
    // an sp. entry opens with the sp. chip, even when its old record has no subcategory saved
    var key = (data && data.cultivar_name) || name;
    if (isSpName(key)) {
      var spc = document.querySelector('#species-subcategory .chip[data-subcategory="sp"]');
      if (spc && !spc.classList.contains('active')) spc.click();
    }
    var fill = function () { setForm(cid ? asks[cid] : null); };
    if (loaded) setTimeout(fill, 0); else load().then(fill);
    return r;
  };
  var _exit = window.exitEditMode;
  if (typeof _exit === 'function') window.exitEditMode = function () { var r = _exit.apply(this, arguments); window.spAskReset(false); return r; };

  // ---------- language, first load ----------
  var _al = window.applyLanguage;
  if (typeof _al === 'function') window.applyLanguage = function () {
    var r = _al.apply(this, arguments);
    if ($('sp-ask-strip')) drawStrip();
    if (cur && $('sp-ask-box')) loadComments();
    return r;
  };
  function start() { load().then(function () { drawStrip(); }); }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start); else start();
  // a sign-in or sign-out changes what the box offers
  var lastUser = null;
  setInterval(function () { var u = me() && me().id; if (u !== lastUser) { lastUser = u; if (cur && $('sp-ask-box')) loadComments(); } }, 1500);
})();
