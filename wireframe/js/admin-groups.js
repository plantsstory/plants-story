/* Admin menu groups (2026-11-28, Yuta: 似た項目はまとめて、順番も整頓; regrouped 12-21, Yuta さん承認).
   Pages that belong together share one menu item and show tabs across their top; every page and every function
   is still there, only reached through the tab. The menu item's badge is the sum of its tabs' badges.
   The badge elements (dr-badge, contact-badge …) live in the tabs, so the code that sets them is unchanged.
   A group of one page (names: 検証) shows no tabs; its badges are kept out of sight and only summed onto the menu.
   Uses admin.html globals: showSection. */
(function () {
  'use strict';
  // [section, tab label, badge id or list of badge ids]
  var GROUPS = {
    posts: [['new-posts', '新しい投稿', 'new-badge'], ['post-checks', '投稿の点検', 'pc-badge']],
    incoming: [['delete-requests', '報告', 'dr-badge'], ['contact', 'お問い合わせ', 'contact-badge']],
    names: [['verify', '新しい名前と検証', ['vq-badge', 'needs-badge']]],
    ai: [['ai-suggest', 'AI の提案', 'ais-badge'], ['translations', '翻訳の確認', 'tr-badge']],
    requests: [['research-requests', '再調査の依頼', 'rr-badge'], ['genus-requests', '収録の依頼', 'gr-badge']],
    gatecheck: [['gate', '未収録', null], ['name-checks', 'データ点検', null]],
    official: [['official-post', '載せる', null], ['photo-permissions', '許可の記録', null]],
    photos: [['images', '写真', null]],   // 写真の持ち主 left the menu 12-22 (job finished; the page stays)
    people: [['users', 'ユーザー', null], ['poster', '投稿者を調べる', null]],
    cases: [['cases', '受付簿', 'cases-badge'], ['suspensions', '利用停止', null]],
    stores: [['nurseries', 'ナーセリー', null]],   // 取扱店 left the menu 12-22 (paid listing, paused)
    stats: [['dashboard', 'サイトの状況', null], ['visits', 'アクセス数', null]]
  };
  var groupOf = {}, strips = {};
  function badgesOf(t) { return t[2] ? [].concat(t[2]) : []; }
  function badgeEl(id) {
    var el = document.getElementById(id);
    if (el) return el;
    el = document.createElement('span');
    el.id = id;
    el.className = 'nav-badge d-none';
    return el;
  }
  // the badges of a one-page group: in the page (so getElementById finds them) but never shown
  var holder = document.createElement('span');
  holder.hidden = true;
  holder.className = 'd-none';
  document.body.appendChild(holder);

  Object.keys(GROUPS).forEach(function (g) {
    var single = GROUPS[g].length === 1;
    var bar = document.createElement('div');
    bar.className = 'group-tabs';
    bar.setAttribute('role', 'tablist');
    GROUPS[g].forEach(function (t) {
      groupOf[t[0]] = g;
      if (single) { badgesOf(t).forEach(function (id) { holder.appendChild(badgeEl(id)); }); return; }
      var b = document.createElement('button');
      b.type = 'button';
      b.className = 'group-tab';
      b.setAttribute('data-group-tab', t[0]);
      b.appendChild(document.createTextNode(t[1] + ' '));
      badgesOf(t).forEach(function (id) { b.appendChild(badgeEl(id)); });   // moves an existing badge out of the old menu item
      b.addEventListener('click', function () { showSection(t[0]); });
      bar.appendChild(b);
    });
    if (single) return;
    strips[g] = bar;
    place(g, GROUPS[g][0][0]);
  });

  function place(g, section) {
    if (!strips[g]) return;
    var sec = document.getElementById('sec-' + section);
    if (!sec) return;
    var title = sec.querySelector('.section-title');
    if (title) title.insertAdjacentElement('afterend', strips[g]);
    else sec.insertBefore(strips[g], sec.firstChild);
    strips[g].querySelectorAll('[data-group-tab]').forEach(function (b) {
      var on = b.getAttribute('data-group-tab') === section;
      b.classList.toggle('active', on);
      b.setAttribute('aria-selected', on ? 'true' : 'false');
    });
  }

  // the menu badge of a group: the sum of its tabs' badges
  function sum(g) {
    var n = 0;
    GROUPS[g].forEach(function (t) {
      badgesOf(t).forEach(function (id) {
        var b = document.getElementById(id);
        if (b && !b.classList.contains('d-none')) n += Number(b.textContent) || 0;
      });
    });
    var el = document.getElementById('grp-badge-' + g);
    if (!el) return;
    el.textContent = n ? String(n) : '';
    el.classList.toggle('d-none', !n);
  }
  var obs = new MutationObserver(function () { Object.keys(GROUPS).forEach(sum); });
  Object.keys(GROUPS).forEach(function (g) {
    GROUPS[g].forEach(function (t) {
      badgesOf(t).forEach(function (id) {
        var b = document.getElementById(id);
        if (b) obs.observe(b, { childList: true, characterData: true, subtree: true, attributes: true, attributeFilter: ['class'] });
      });
    });
  });

  // opening any page of a group puts the tabs on it and marks the group's menu item
  var base = window.showSection;
  window.showSection = function (section, navKey) {
    var g = groupOf[section];
    base(section, navKey || (g ? GROUPS[g][0][0] : section));
    if (g) place(g, section);
  };
  // admin.html's own handlers call showSection by its global name
  try { showSection = window.showSection; } catch (e) { /* not reassignable */ }
})();
