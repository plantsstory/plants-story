/* Admin: five entrances (redesign 2026-12-22, Fable design, Yuta さん「全部おすすめで」).
   やること / 図鑑 / 株 / 人 / 設定 — a bar along the bottom on a phone, a band under the header on a PC.
   Each entrance shows a row of its pages above the content. Nothing is removed: every page and every function is
   still there, the old side menu is only hidden (its badges stay in the page so the code that sets them still works).
   Left out of the rows (Yuta さん 12-22): 写真の持ち主 (job finished) and 取扱店 (paid, paused).
   Docs: docs/board/screens-2026-12-22/admin-redesign/SPEC.md. Uses admin.html globals: showSection. */
(function () {
  'use strict';
  var ICON = {
    todo: '<path d="M4 6h16v12H4z"/><path d="M4 13h5l1.5 2.5h3L15 13h5"/>',
    zukan: '<path d="M12 6c-2-1.5-5-1.5-8-1v13c3-.5 6-.5 8 1 2-1.5 5-1.5 8-1V5c-3-.5-6-.5-8 1z"/><path d="M12 6v13"/>',
    kabu: '<path d="M7 14h10l-1 6H8z"/><path d="M12 14V8"/><path d="M12 9c0-3 2-5 5-5 0 3-2 5-5 5z"/><path d="M12 11c0-2-1.5-3.5-4-3.5 0 2 1.5 3.5 4 3.5z"/>',
    hito: '<circle cx="9" cy="9" r="3.2"/><path d="M3 19c.5-3.2 3-5 6-5s5.5 1.8 6 5"/><path d="M16 6.5a3 3 0 010 5.5"/><path d="M18 14.5c1.7.7 2.7 2.2 3 4.5"/>',
    settei: '<path d="M4 7h10"/><path d="M18 7h2"/><circle cx="16" cy="7" r="2"/><path d="M4 17h2"/><path d="M10 17h10"/><circle cx="8" cy="17" r="2"/>'
  };
  // [entrance, label, pages [section, label], other sections that belong here, badge ids summed onto the entrance]
  var TABS = [
    ['todo', 'やること', [['inbox', 'やること'], ['new-posts', '新しい投稿'], ['delete-requests', '報告・お問い合わせ'], ['verify', '新しい名前'],
      ['ai-suggest', 'AI の提案・翻訳'], ['genus-requests', '収録の依頼']],
      ['post-checks', 'contact', 'translations'], ['inbox-badge']],
    ['zukan', '図鑑', [['cultivars', '図鑑の一覧'], ['gate', '未収録・点検'], ['official-post', '運営として載せる']],
      ['entry', 'name-checks', 'photo-permissions'], []],
    ['kabu', '株', [['plants', '株ページ'], ['images', '写真'], ['photo-parts', '部位なしの写真']], ['photo-owners'], []],
    ['hito', '人', [['users', 'ユーザー'], ['cases', '受付簿・利用停止']], ['poster', 'suspensions', 'person'], ['grp-badge-cases']],
    ['settei', '設定', [['settings', '設定'], ['genera', '属の公開'], ['dashboard', 'サイトの状況'], ['ai-usage', 'AI'], ['error-logs', 'エラー'],
      ['affiliates', '道具'], ['articles', '読みもの'], ['nurseries', 'ナーセリー'], ['actions', '操作記録'], ['bulk', '書き出し'], ['external', 'リンク集']],
      ['visits', 'shops'], []]
  ];
  var tabOf = {};
  TABS.forEach(function (t) {
    t[2].forEach(function (p) { tabOf[p[0]] = t[0]; });
    t[3].forEach(function (s) { tabOf[s] = t[0]; });
  });

  var app = document.getElementById('admin-app');
  var content = document.querySelector('.admin-content');
  if (!app || !content) return;
  document.documentElement.classList.add('adm-shell');

  var bar = document.createElement('nav');
  bar.className = 'adm-tabs';
  bar.setAttribute('aria-label', '管理画面');
  bar.innerHTML = TABS.map(function (t) {
    return '<a href="#" data-adm-tab="' + t[0] + '"><svg viewBox="0 0 24 24" aria-hidden="true">' + ICON[t[0]] + '</svg>'
      + '<span>' + t[1] + '</span><span class="adm-n" hidden></span></a>';
  }).join('');
  var header = app.querySelector('.admin-header');
  header.insertAdjacentElement('afterend', bar);

  var row = document.createElement('div');
  row.className = 'adm-pages';
  content.insertBefore(row, content.firstChild);

  function drawRow(tab, section) {
    var t = TABS.filter(function (x) { return x[0] === tab; })[0];
    if (!t) { row.hidden = true; return; }
    row.hidden = t[2].length < 2 && tab !== 'settei';
    row.innerHTML = t[2].map(function (p) {
      var on = p[0] === section || (tabOf[section] === tab && t[3].indexOf(section) >= 0 && groupHead(section) === p[0]);
      return '<button type="button" class="adm-page' + (on ? ' is-on' : '') + '" data-adm-page="' + p[0] + '"'
        + (on ? ' aria-current="page"' : '') + '>' + p[1] + '</button>';
    }).join('') + (tab === 'settei' ? '<button type="button" class="adm-page adm-page--quiet" data-adm-logout>ログアウト</button>' : '');
  }
  // a page reached through another page's tabs (投稿の点検 under 新しい投稿 …) lights the page it sits under
  var HEAD = { 'post-checks': 'new-posts', contact: 'delete-requests', translations: 'ai-suggest',
    'name-checks': 'gate', 'photo-permissions': 'official-post', 'photo-owners': 'images', poster: 'users', suspensions: 'cases',
    visits: 'dashboard', shops: 'nurseries', entry: 'cultivars', person: 'users' };
  function groupHead(s) { return HEAD[s] || s; }

  var current = 'todo';
  function mark(section) {
    var tab = tabOf[section] || current;
    current = tab;
    bar.querySelectorAll('[data-adm-tab]').forEach(function (a) {
      var on = a.getAttribute('data-adm-tab') === tab;
      if (on) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current');
    });
    drawRow(tab, section);
  }

  // ---- 設定 (step 6): the settings in one page, each row opening the page that changes it ----
  var SET = [
    ['公開の切り替え', [
      ['plants', '株ページ', null, '全員への公開は、変えるときは Claude に頼みます（データベースの切り替え）'],
      ['genera', '属ごとの公開', 'genera', 'どの属を来た人に見せるか。スイッチは属の画面にあります']]],
    ['通知', [['push', 'この端末に通知を受け取る', null, '']]],
    ['AI', [['ai', 'AI の利用と費用', 'ai-usage', '今月の回数と費用（月の予算 12,000 円）。使う AI を変えるときは Claude に頼みます']]],
    ['図鑑のほかに載せているもの', [
      ['tools', '道具', 'affiliates', '公開している道具・候補・部門・自動リサーチ'],
      ['reading', '読みもの', 'articles', '有識者の記事'],
      ['nursery', 'ナーセリー', 'nurseries', 'まだ登録はありません'],
      ['official', '運営として載せる・許可の記録', 'official-post', 'お話を聞いて運営が載せる記録と、その許可']]],
    ['点検と控え', [
      ['status', 'サイトの状況・アクセス数', 'dashboard', ''],
      ['errors', 'エラー', 'error-logs', 'サイトで起きた不具合の記録'],
      ['checks', '名前と文の自動点検', 'name-checks', ''],
      ['bulk', '控えをダウンロード（書き出し）', 'bulk', ''],
      ['actions', '運営の操作の記録', 'actions', ''],
      ['external', 'リンク集（外のサービス）', 'external', '']]],
    ['止めているもの', [
      ['paid', '有料会員・取扱店', null, '休止中です（11-10 から すべて無料）']]]
  ];
  async function drawSettings() {
    var root = document.getElementById('settings-root');
    if (!root) return;
    if (!root.firstChild) {
      root.innerHTML = SET.map(function (g) {
        return '<h3 class="adm-h2">' + g[0] + '</h3><ul class="adm-set">' + g[1].map(function (r) {
          var inner = '<span class="adm-set__t"><span class="adm-set__k">' + r[1] + '</span>' + (r[3] ? '<span class="adm-set__s">' + r[3] + '</span>' : '') + '</span>'
            + (r[0] === 'plants' ? '<span class="adm-set__v" id="set-plants-open">…</span>' : r[2] ? '<span class="adm-set__go" aria-hidden="true">›</span>' : '');
          if (r[0] === 'push') return '<li class="adm-set__push" id="set-push"></li>';
          return '<li' + (r[0] === 'paid' ? ' class="adm-set--off"' : '') + '>' + (r[2] ? '<a href="#" class="adm-set__row" data-goto="' + r[2] + '">' + inner + '</a>' : '<div class="adm-set__row">' + inner + '</div>') + '</li>';
        }).join('') + '</ul>';
      }).join('');
    }
    // the push card lives here now (admin-push.js draws into #push-root wherever it is)
    var push = document.getElementById('push-root'), slot = document.getElementById('set-push');
    if (push && slot && push.parentNode !== slot) slot.appendChild(push);
    var v = document.getElementById('set-plants-open');
    if (v && window.sb) {
      var r = await sb.rpc('plants_open');
      v.textContent = r.error ? 'わかりません' : r.data === true ? '全員に公開中' : '準備中（運営だけ）';
    }
  }

  var base = window.showSection;
  window.showSection = function (section, navKey) {
    base(section, navKey);
    if (document.getElementById('sec-' + section)) mark(section);
    if (section === 'settings') drawSettings();
  };
  try { showSection = window.showSection; } catch (e) { /* not reassignable */ }

  bar.addEventListener('click', function (e) {
    var a = e.target.closest('[data-adm-tab]');
    if (!a) return;
    e.preventDefault();
    var t = TABS.filter(function (x) { return x[0] === a.getAttribute('data-adm-tab'); })[0];
    window.showSection(t[2][0][0]);
  });
  row.addEventListener('click', function (e) {
    if (e.target.closest('[data-adm-logout]')) { var lo = document.getElementById('btn-logout'); if (lo) lo.click(); return; }
    var b = e.target.closest('[data-adm-page]');
    if (b) window.showSection(b.getAttribute('data-adm-page'));
  });

  // the entrance's number: the sum of the old menu badges it stands for
  function sums() {
    TABS.forEach(function (t) {
      var n = 0;
      t[4].forEach(function (id) {
        var b = document.getElementById(id);
        if (b && !b.classList.contains('d-none')) n += Number(b.textContent) || 0;
      });
      var el = bar.querySelector('[data-adm-tab="' + t[0] + '"] .adm-n');
      el.textContent = n ? String(n) : '';
      el.hidden = !n;
    });
  }
  var obs = new MutationObserver(sums);
  TABS.forEach(function (t) {
    t[4].forEach(function (id) {
      var b = document.getElementById(id);
      if (b) obs.observe(b, { childList: true, characterData: true, subtree: true, attributes: true, attributeFilter: ['class'] });
    });
  });
  sums();

  // where the admin is now (the page that is showing when this script runs)
  var shown = content.querySelector(':scope > section:not(.hidden)');
  mark(shown ? shown.id.replace(/^sec-/, '') : 'inbox');
  if (window._adminUser && window.admBootDone) window.admBootDone();   // the new layout is complete (admin-boot.js)
})();
