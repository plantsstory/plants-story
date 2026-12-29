/* Admin: まとめ (the first page after sign-in) and 新しい投稿. Admin reorganisation 2026-11-26, final adjustment 12-21
   (Yuta さん承認).
   At the top, one status line: whether the plant pages are open to everyone (plants_open) and the site's errors of
   the last 24 hours (the same noise filter as the エラー page). Then one card per kind of thing that waits on the
   owner, with its count, the first few items and a button to its page; cards with nothing waiting fold into one
   「待ちなし：…」 line under the others. The same counts show as badges on the menu. Counts come in after sign-in
   (RLS hides them before), and again whenever a page handles something (each page calls refreshInbox).
   「新しい」 for posts and 収録の依頼 means since the owner last opened that page (kept in this browser).
   新しい投稿 also lists the plant pages and the photos put only on a plant page by other people (12-21).
   Uses admin.html globals: sb, toast, escapeHtml, allCultivars, allImageRows, OWNER_ID, personName, fmtDate,
   loadPeopleNames, photoCardHtml, fillPrivateImages, imgTag, isNoiseError. */
(function () {
  'use strict';
  function esc(s) { return escapeHtml(String(s == null ? '' : s)); }
  var SEEN_KEY = { posts: 'admin_seen_new_posts', genus: 'admin_seen_genus_requests', parts: 'admin_seen_photo_parts' };
  var WEEK = 7 * 24 * 3600 * 1000;

  function seen(kind) {
    var v = null;
    try { v = localStorage.getItem(SEEN_KEY[kind]); } catch (e) { /* private mode */ }
    var t = v ? Date.parse(v) : NaN;
    return isNaN(t) ? new Date(Date.now() - WEEK) : new Date(t);
  }
  window.markInboxSeen = function (kind) {
    try { localStorage.setItem(SEEN_KEY[kind], new Date().toISOString()); } catch (e) { /* private mode */ }
    if (window.refreshInbox) window.refreshInbox();
  };

  function others(row) { return row.user_id && row.user_id !== OWNER_ID; }
  // the plant tables are not in (SQL not applied): nothing to count, not a failure
  function missing(err) {
    if (!err) return false;
    var c = String(err.code || ''), m = String(err.message || '');
    return c === '42P01' || c === 'PGRST202' || c === 'PGRST205' || c === '42703' || /does not exist|Could not find the (function|table)/i.test(m);
  }
  // a plant's name as its page shows it: the 図鑑 name it is linked to, else the name kept on the plant
  function plantLabel(p) {
    var c = p.cultivar_id ? allCultivars.filter(function (x) { return x.id === p.cultivar_id; })[0] : null;
    var name = (c ? String(c.cultivar_name || '').replace(' [Seedling]', '') : p.cultivar_name) || '名前なし';
    return name + (p.nickname ? '（' + p.nickname + '）' : '') + (p.seed_mark ? '・' + p.seed_mark : '');
  }
  function isNeeds(c) { return (c.tags || []).indexOf('needs_kind') !== -1 && !c.is_private && c.type !== 'seedling'; }

  function setBadge(id, n) {
    var b = document.getElementById(id);
    if (!b) return;
    b.textContent = n ? String(n) : '';
    b.classList.toggle('d-none', !n);
  }

  // one draw at a time; a call that comes in during a draw runs once more after it (the data may have changed)
  var busy = null, again = false;
  window.refreshInbox = function () {
    if (busy) { again = true; return busy; }
    busy = draw().catch(function (e) { toast('まとめを更新できませんでした: ' + (e && e.message || e)); }).then(function () {
      busy = null;
      if (again) { again = false; return window.refreshInbox(); }
    });
    return busy;
  };

  var GLYPH = {
    inbox: '<path d="M4 6h16v12H4z"/><path d="M4 13h5l1.5 2.5h3L15 13h5"/>',
    plant: '<path d="M7 14h10l-1 6H8z"/><path d="M12 14V8"/><path d="M12 9c0-3 2-5 5-5 0 3-2 5-5 5z"/>',
    flag: '<path d="M6 21V4"/><path d="M6 4h11l-2 4 2 4H6"/>',
    mail: '<path d="M4 6h16v12H4z"/><path d="M4 7l8 6 8-6"/>',
    tag: '<path d="M4 4h7l9 9-7 7-9-9z"/><circle cx="8.5" cy="8.5" r="1.3"/>',
    check: '<path d="M5 12.5l4.5 4.5L19 7.5"/>',
    spark: '<path d="M12 4v4M12 16v4M4 12h4M16 12h4M7 7l2.5 2.5M14.5 14.5L17 17M17 7l-2.5 2.5M9.5 14.5L7 17"/>',
    lang: '<path d="M4 6h9"/><path d="M8.5 4v2"/><path d="M6 6c.5 3 2.5 5.5 5 7"/><path d="M11 6c-.5 3-2.5 5.5-5.5 7"/><path d="M13 20l3.5-8 3.5 8"/><path d="M14.2 17.5h4.6"/>',
    up: '<path d="M12 19V5"/><path d="M6 11l6-6 6 6"/>',
    clock: '<circle cx="12" cy="12" r="8"/><path d="M12 8v4l3 2"/>'
  };
  function todoRow(attrs, icon, what, sub, n) {
    return '<li><a href="#" class="adm-todo__row"' + attrs + '><span class="adm-todo__glyph" aria-hidden="true"><svg viewBox="0 0 24 24">' + (GLYPH[icon] || GLYPH.inbox) + '</svg></span>'
      + '<span class="adm-todo__txt"><span class="adm-todo__what">' + esc(what) + '</span>' + (sub ? '<span class="adm-todo__sub">' + esc(sub) + '</span>' : '') + '</span>'
      + '<span class="adm-todo__go">' + (n === '' || n == null ? '' : '<span class="adm-n' + (n === '?' ? ' adm-n--quiet' : '') + '">' + esc(n) + '</span>') + '<span aria-hidden="true">›</span></span></a></li>';
  }
  // 時間のあるときに (unverified Anthurium names) and 最近あったこと (the last changes to records), under the list
  function drawLater(hist, partsLeft) {
    var box = document.getElementById('inbox-later');
    if (!box) {
      box = document.createElement('div');
      box.id = 'inbox-later';
      var anchor = document.getElementById('inbox-idle') || document.getElementById('inbox-grid');
      if (!anchor) return;
      anchor.insertAdjacentElement('afterend', box);
    }
    var KIND = { species: '原種', clone: 'Clone', hybrid: 'Hybrid' };
    var unv = allCultivars.filter(function (c) { return c.genus === 'Anthurium' && !c.is_private && c.type !== 'seedling' && !c.verified_at && !isNeeds(c); });
    var by = {};
    unv.forEach(function (c) { var k = KIND[c.type] || 'ほか'; by[k] = (by[k] || 0) + 1; });
    var later = unv.length || partsLeft ? '<h3 class="adm-h2">時間のあるときに</h3><ul class="adm-todo">'
      + (partsLeft ? todoRow(' data-goto="photo-parts"', 'tag', '写真に部位を付ける', '部位なしの写真。葉・葉柄・花などを押すだけで付きます', partsLeft) : '')
      + (unv.length ? todoRow(' data-goto="verify" data-verify-tab="list"', 'check', '出典を開いて検証する',
        '未検証の名前。' + Object.keys(by).map(function (k) { return k + ' ' + by[k]; }).join('・'), unv.length) : '') + '</ul>' : '';
    var rows = hist && !hist.error ? (hist.data || []) : [];
    var name = {};
    allCultivars.forEach(function (c) { name[c.id] = c.cultivar_name; });
    var log = rows.length ? '<h3 class="adm-h2">最近あったこと</h3><ul class="adm-log">' + rows.map(function (h) {
      var d = new Date(h.changed_at);
      var when = (d.getMonth() + 1) + '/' + d.getDate() + ' ' + ('0' + d.getHours()).slice(-2) + ':' + ('0' + d.getMinutes()).slice(-2);
      var who = !h.changed_by ? 'AI・自動' : h.changed_by === OWNER_ID ? 'はれ' : personName(h.changed_by);
      return '<li><span class="adm-log__t">' + esc(when) + '</span><a href="#" data-open-entry="' + esc(h.cultivar_id) + '">' + esc(name[h.cultivar_id] || ('No. ' + h.cultivar_id)) + '</a>'
        + '<span class="adm-log__w">の記録が変わりました（' + esc(who) + '）</span></li>';
    }).join('') + '</ul>' : '';
    box.innerHTML = later + log;
  }
  // 図鑑に上げるか決める opens the candidates on the 株 page
  document.addEventListener('click', function (e) {
    if (!e.target.closest || !e.target.closest('[data-open-cand]')) return;
    setTimeout(function () {
      var d = document.getElementById('pl-cand');
      if (d) { d.open = true; d.scrollIntoView({ block: 'start' }); }
    }, 900);
  });

  async function draw() {
    var postSeen = seen('posts');
    var res = await Promise.all([
      sb.from('deletion_requests').select('id, target_type, target_name, reason', { count: 'exact' }).eq('status', 'pending').order('created_at', { ascending: false }).limit(3),
      sb.rpc('admin_contact_messages', { p_limit: 500 }),
      sb.from('ai_suggestions').select('id, cultivar_name, field', { count: 'exact' }).eq('status', 'pending').order('created_at', { ascending: false }).limit(3),
      null,   // 再調査の依頼 (gone 12-22; the place in the list is kept)
      sb.rpc('genus_request_summary'),
      sb.from('origin_translations').select('id, cultivar_name, src_lang', { count: 'exact' }).eq('status', 'drafted').order('created_at').limit(3),
      sb.from('post_checks').select('id, cultivar_name', { count: 'exact' }).or('marked.eq.true,status.eq.failed').is('reviewed_at', null).order('created_at', { ascending: false }).limit(3),
      sb.rpc('admin_cases_list', { p_include_closed: false }),
      // 12-21: the status line, and the plant pages / plant-only photos other people made since 新しい投稿 was opened
      sb.rpc('plants_open'),
      sb.from('error_logs').select('message, source, stack').gte('created_at', new Date(Date.now() - 864e5).toISOString()).order('created_at', { ascending: false }).limit(500),
      sb.from('plants').select('id, cultivar_id, cultivar_name, nickname, seed_mark', { count: 'exact' }).neq('user_id', OWNER_ID).gt('created_at', postSeen.toISOString()).order('created_at', { ascending: false }).limit(3),
      sb.from('plant_photos').select('id', { count: 'exact', head: true }).neq('user_id', OWNER_ID).is('image_id', null).gt('created_at', postSeen.toISOString()),
      sb.from('visit_daily').select('day, visitors, views').gte('day', new Date(Date.now() - 7 * 864e5).toISOString().slice(0, 10)),
      sb.from('origin_history').select('cultivar_id, changed_at, changed_by').order('changed_at', { ascending: false }).limit(8),
      // 名前の意味 (12-24): the AI's drafts, on the site only after the owner publishes them
      sb.from('name_meanings').select('cultivar_id, name', { count: 'exact' }).eq('status', 'draft').order('created_at').limit(3)
    ]);
    function part(r) { return { n: r.error ? null : (r.count || 0), rows: r.error ? [] : (r.data || []), err: r.error }; }
    var reports = part(res[0]), ais = part(res[2]), trs = part(res[5]);
    // 投稿の点検 (11-27): before its migration the table is missing, which is 0 here, not a failure
    var pcs = res[6].error && /post_checks/.test(res[6].error.message || '') ? { n: 0, rows: [] } : part(res[6]);
    // 受付簿 (11-28): before its migration the function is missing, which is 0 here, not a failure
    var caseRows = res[7].error ? [] : (res[7].data || []);
    var soon = Date.now() + 3 * 24 * 3600 * 1000;
    function nextDue(c) { var d = [c.due_at, c.status === 'asked' && !c.ask_replied_at ? c.ask_due_at : null].filter(Boolean).map(Date.parse); return d.length ? Math.min.apply(null, d) : null; }
    var caseDue = caseRows.filter(function (c) { var d = nextDue(c); return d != null && d < soon; });
    var cases = { n: res[7].error && !/admin_cases_list/.test(res[7].error.message || '') ? null : caseRows.length, rows: caseDue, err: res[7].error && !/admin_cases_list/.test(res[7].error.message || '') ? res[7].error : null };
    var openMsgs = res[1].error ? [] : (res[1].data || []).filter(function (m) { return m.status !== 'done'; });
    var contact = { n: res[1].error ? null : openMsgs.length, rows: openMsgs.slice(0, 3), err: res[1].error };
    var genusSeen = seen('genus');
    var gRows = res[4].error ? [] : (res[4].data || []);
    var gNew = gRows.filter(function (r) { return new Date(r.last_at) > genusSeen; });
    var genus = { n: res[4].error ? null : gNew.length, rows: gNew.slice(0, 3), err: res[4].error };

    var verifyQ = allCultivars.filter(function (c) { return String(c.verification_note || '').indexOf('[要再確認]') === 0; });
    // 図鑑にまだない名前: the same names as 検証 → 写真と名前だけの投稿 lists at its top (tag needs_kind)
    var needs = allCultivars.filter(isNeeds).sort(function (a, b) { return String(b.created_at || '').localeCompare(String(a.created_at || '')); });
    var newEntries = allCultivars.filter(function (c) { return others(c) && new Date(c.created_at) > postSeen; });
    var newPhotos = allImageRows.filter(function (r) { return others(r) && new Date(r.created_at) > postSeen; });
    var plantsR = res[10], plantPhR = res[11];
    var newPlants = plantsR.error ? (missing(plantsR.error) ? { n: 0, rows: [] } : part(plantsR)) : part(plantsR);
    var newPlantPh = plantPhR.error ? (missing(plantPhR.error) ? 0 : null) : (plantPhR.count || 0);
    var plantCard = { n: newPlants.n == null || newPlantPh == null ? null : newPlants.n + newPlantPh, rows: [], err: newPlants.err || plantPhR.error };

    var REASON = { wrong_info: '誤った情報', duplicate: '重複', spam: 'スパム', irrelevant: '無関係な写真', inappropriate: '不適切な写真', copyright: '著作権', created_by_mistake: '作成ミス', uploaded_by_mistake: '投稿ミス', rights: '権利の侵害', impersonation: 'なりすまし', other: 'その他' };
    var CAT = { general: '一般', copyright: '著作権', deletion: '削除要請', account_deletion: 'アカウントの削除', bug: '不具合', shop: '取扱店の掲載' };
    var FIELD = { type_locality: 'タイプ産地', collector: '採集者', collection_year: '採集年', known_habitats: '分布', author_name: '記載者', publication_year: '発表年' };

    // in the menu's order (毎日見る), then 受付簿
    var cards = [
      { key: 'new-posts', badge: 'new-badge', act: '新しい投稿を見る', icon: 'inbox', title: '新しい投稿', p: { n: newEntries.length + newPhotos.length, rows: [] },
        sub: '前に開いてから、ほかの人が足した記録 ' + newEntries.length + ' 件・写真 ' + newPhotos.length + ' 枚',
        items: newEntries.slice(0, 2).map(function (c) { return '記録 · ' + c.cultivar_name; }).concat(newPhotos.slice(0, 1).map(function (r) { return '写真 · ' + (r.cultivar_name || ''); })) },
      { key: 'new-posts', badge: null, act: '新しい株ページを見る', icon: 'plant', title: '新しい株ページ', p: plantCard,
        sub: '前に開いてから、ほかの人が作った株ページ ' + (newPlants.n || 0) + ' 件・株ページだけの写真 ' + (newPlantPh || 0) + ' 枚',
        items: newPlants.rows.map(function (p) { return '株 · ' + plantLabel(p); }) },
      { key: 'post-checks', badge: 'pc-badge', act: '印のついた投稿を確かめる', icon: 'flag', title: '投稿の点検', p: pcs, sub: '区分や綴りに印のついた新しい投稿',
        items: pcs.rows.map(function (r) { return r.cultivar_name; }) },
      { key: 'delete-requests', badge: 'dr-badge', act: '報告に答える', icon: 'flag', title: '報告', p: reports, sub: '記録・写真・プロフィール・株ページについての報告',
        items: reports.rows.map(function (r) { return (r.target_type === 'image' ? '写真 · ' : r.target_type === 'profile' ? 'プロフィール · ' : r.target_type === 'plant' ? '株ページ · ' : '記録 · ') + (r.target_name || '') + '（' + (REASON[r.reason] || r.reason) + '）'; }) },
      { key: 'contact', badge: 'contact-badge', act: 'お問い合わせに返事する', icon: 'mail', title: 'お問い合わせ', p: contact, sub: '未対応のお問い合わせ',
        items: contact.rows.map(function (r) { return (CAT[r.category] || r.category) + ' · ' + r.name; }) },
      { key: 'verify', tab: 'quick', badge: 'needs-badge', act: '新しい名前の区分を決める', icon: 'tag', title: '新しい名前の確認', p: { n: needs.length, rows: [] }, sub: '株の登録で入った新しい名前。区分を決めるのを待っています',
        items: needs.slice(0, 3).map(function (c) { return c.cultivar_name; }) },
      { key: 'verify', tab: 'queue', badge: 'vq-badge', act: '検証をやり直す', icon: 'check', title: '検証のやり直し', p: { n: verifyQ.length, rows: [] }, sub: '検証済のあとで中身が変わった記録',
        items: verifyQ.slice(0, 3).map(function (c) { return c.cultivar_name; }) },
      { key: 'ai-suggest', badge: 'ais-badge', act: 'AI の提案を決める', icon: 'spark', title: 'AI の提案', p: ais, sub: '採用か見送りを待っている値',
        items: ais.rows.map(function (r) { return r.cultivar_name + ' · ' + (FIELD[r.field] || r.field); }) },
      { key: 'translations', badge: 'tr-badge', act: '英語の下書きを確かめる', icon: 'lang', title: '翻訳の確認', p: trs, sub: '反映を待っている英訳・和訳の下書き',
        items: trs.rows.map(function (r) { return r.cultivar_name + (r.src_lang === 'en' ? ' · 英語 → 日本語' : ' · 日本語 → 英語'); }) },
      { key: 'genus-requests', badge: 'gr-badge', act: '収録の依頼を見る', icon: 'inbox', title: '収録の依頼', p: genus, sub: '前に開いてから新しく届いた属・名前の依頼',
        items: genus.rows.map(function (r) { return r.genus + '（' + r.count + ' 件）'; }) },
      { key: 'cases', badge: 'cases-badge', act: '受付簿の期限を見る', icon: 'mail', title: '受付簿', p: cases, sub: '対応中の申出' + (caseDue.length ? '・3日以内に期限 ' + caseDue.length + ' 件' : ''),
        items: caseDue.slice(0, 3).map(function (c) { return '#' + c.id + ' ' + (c.item_label || c.requester || '') + ' · 期限 ' + new Date(nextDue(c)).toLocaleDateString('ja-JP'); }) }
    ];

    function go(c) { return ' data-goto="' + c.key + '"' + (c.tab ? ' data-verify-tab="' + c.tab + '"' : ''); }
    var total = 0;
    cards.forEach(function (c) {
      if (c.badge) setBadge(c.badge, c.p.n || 0);
      if (c.p.n) total += c.p.n;
    });
    // the 新しい投稿 tab and menu badge count the new plant pages too
    setBadge('new-badge', (cards[0].p.n || 0) + (plantCard.n || 0));
    // a card that could not be read stays a card (with its error), so it is not mistaken for 「待ちなし」
    var shown = cards.filter(function (c) { return c.p.n !== 0; });
    var idle = cards.filter(function (c) { return c.p.n === 0; });
    // one row per kind of thing waiting (redesign 12-22): what to do, the first few, the count
    var html = shown.map(function (c) {
      var n = c.p.n;
      var sub = n == null ? '読み込めませんでした' + (c.p.err ? '（' + c.p.err.message + '）' : '') : (c.items.length ? c.items.join('、') : c.sub);
      return todoRow(go(c), c.icon, c.act, sub, n == null ? '?' : n);
    }).join('');
    var mean = res[14].error ? { n: missing(res[14].error) ? 0 : null, rows: [] } : part(res[14]);
    if (mean.n !== 0) {
      html += todoRow(mean.rows.length ? ' data-open-entry="' + esc(mean.rows[0].cultivar_id) + '" data-entry-part="entry-meaning"' : '', 'check', '名前の意味の下書きを確かめる',
        mean.n == null ? '読み込めませんでした' : mean.rows.map(function (r) { return r.name; }).join('、') + (mean.n > 3 ? ' ほか' : ''), mean.n == null ? '?' : mean.n);
      total += mean.n || 0;
    }
    // 開けなくなった出典 (12-29): the monthly check's list (admin-checks.js shows it whole)
    var gone = await fetch('data/source-links.json?t=' + Date.now()).then(function (r) { return r.ok ? r.json() : null; }).then(function (j) { return (j && j.gone) || []; }).catch(function () { return []; });
    if (gone.length) {
      html += todoRow(' data-goto="name-checks"', 'check', '開けなくなった出典を直す', gone.map(function (x) { return x.where[0].name; }).filter(function (x, i, a) { return a.indexOf(x) === i; }).slice(0, 3).join('、') + (gone.length > 3 ? ' ほか' : ''), gone.length);
      total += gone.length;
    }
    // 図鑑に上げるか決める: 個体名のついた株 (admin-plants.js)
    var cand = window.aoCandSummary ? await window.aoCandSummary().catch(function () { return null; }) : null;
    if (cand && (cand.up.length || cand.move)) {
      html += todoRow(' data-goto="plants" data-open-cand="1"', 'up', '図鑑に上げるか決める',
        (cand.up.length ? '株についた個体名: ' + cand.up.slice(0, 3).join('、') + (cand.up.length > 3 ? ' ほか' : '') : '')
        + (cand.move ? (cand.up.length ? '・' : '') + '図鑑の個体名へ移す株 ' + cand.move : ''), cand.up.length + cand.move);
    }
    // 部位なしの写真 (12-26): how many came in since that page was last opened; the older ones wait under 時間のあるときに
    var partless = window.loadPartless ? await window.loadPartless().catch(function () { return null; }) : null;
    var partsSeen = seen('parts'), partsNew = (partless || []).filter(function (x) { return new Date(x.created_at) > partsSeen; });
    if (partsNew.length) {
      html += todoRow(' data-goto="photo-parts"', 'tag', '新しい写真に部位を付ける',
        partsNew.map(function (x) { return x.name; }).filter(function (x, i, a) { return a.indexOf(x) === i; }).slice(0, 3).join('、') + (partless.length > partsNew.length ? '・前からの分も入れて ' + partless.length + ' 枚' : ''), partsNew.length);
      total += partsNew.length;
    }
    html = html ? '<ul class="adm-todo">' + html + '</ul>' : '';
    var grid = document.getElementById('inbox-grid');
    if (grid) {
      grid.innerHTML = html;
      var line = document.getElementById('inbox-idle');
      if (!line) { line = document.createElement('p'); line.id = 'inbox-idle'; line.className = 'inbox-idle'; grid.insertAdjacentElement('afterend', line); }
      line.innerHTML = idle.length ? 'いま待ちなし: ' + idle.map(function (c) { return '<a href="#"' + go(c) + '>' + esc(c.title) + '</a>'; }).join('・') : '';
      line.classList.toggle('d-none', !idle.length);
    }
    drawLater(res[13], partsNew.length ? 0 : (partless || []).length);
    setBadge('inbox-badge', total);
    var up = document.getElementById('inbox-updated');
    if (up) up.textContent = new Date().toLocaleTimeString('ja-JP', { hour: '2-digit', minute: '2-digit' }) + ' 時点' + (total ? '' : '・待っているものはありません');

    // the status line
    var st = document.getElementById('inbox-status');
    if (st) {
      var op = res[8], er = res[9];
      var plantsTxt = op.error ? '<span class="inbox-status__warn">わかりません</span>'
        : op.data === true ? '<strong>公開中</strong>' : '<strong>準備中</strong>（はれだけに見えます）';
      var errRows = er.error ? null : (er.data || []).filter(function (r) { return typeof isNoiseError === 'function' ? !isNoiseError(r) : true; });
      var errTxt = errRows == null ? '<span class="inbox-status__warn">読めませんでした</span>'
        : '<strong' + (errRows.length ? ' class="inbox-status__warn"' : '') + '>' + errRows.length + (errRows.length >= 500 ? ' 件以上' : ' 件') + '</strong>';
      var vis = res[12] && !res[12].error ? (res[12].data || []) : null;
      var visTxt = vis ? '<span class="inbox-status__item">この 7 日 のべ <strong>' + vis.reduce(function (s, d) { return s + (d.visitors || 0); }, 0) + '</strong> 人・<strong>'
        + vis.reduce(function (s, d) { return s + (d.views || 0); }, 0) + '</strong> ページ</span>' : '';
      st.innerHTML = '<span class="inbox-status__item">株ページ：' + plantsTxt + '</span>' + visTxt
        + '<a href="#" class="inbox-status__item" data-goto="error-logs">エラー（24 時間）：' + errTxt + '</a>';
    }
  }

  var btn = document.getElementById('btn-refresh-inbox');
  if (btn) btn.addEventListener('click', async function () {
    btn.disabled = true;
    if (window.loadAllCultivars) await window.loadAllCultivars();
    await window.refreshInbox();
    btn.disabled = false;
  });

  // 新しい投稿: what other people added in the chosen range (the owner's own posts left out)
  window.loadNewPosts = async function () {
    var list = document.getElementById('new-posts-list');
    if (!list) return;
    var days = Number(document.getElementById('new-posts-range').value) || 7;
    var since = new Date(Date.now() - days * 24 * 3600 * 1000);
    var prevSeen = seen('posts');
    list.innerHTML = '<p class="desc-text">読み込み中...</p>';
    var entries = allCultivars.filter(function (c) { return others(c) && new Date(c.created_at) > since; });
    var ph = await sb.from('cultivar_images').select('*').not('user_id', 'is', null).neq('user_id', OWNER_ID).gte('created_at', since.toISOString()).order('created_at', { ascending: false }).limit(300);
    if (ph.error) { list.innerHTML = '<p class="desc-text">写真を読めませんでした（' + esc(ph.error.message) + '）</p>'; return; }
    var photos = ph.data || [];
    var plantsPart = await newPlantsHtml(since, prevSeen);
    await loadPeopleNames(photos.map(function (p) { return p.user_id; }).concat(plantsPart.people));
    function isNew(d) { return new Date(d) > prevSeen ? ' <span class="nav-badge">新</span>' : ''; }
    var html = '<h3 style="font-size:var(--font-size-md);">記録（' + entries.length + '）</h3>';
    html += entries.length ? entries.map(function (c) {
      return '<div class="item-card"><a href="#" data-open-entry="' + c.id + '" style="font-weight:600;">' + esc(c.cultivar_name) + '</a>' + isNew(c.created_at)
        + '<div class="item-meta">' + esc(c.genus) + ' · ' + esc(c.type) + ' · ' + esc(personName(c.user_id)) + ' · ' + esc(fmtDate(c.created_at)) + (c.is_private ? ' · 非公開' : '') + '</div></div>';
    }).join('') : '<p class="desc-text">この期間に足された記録はありません。</p>';
    html += '<h3 style="font-size:var(--font-size-md);" class="mt-lg">写真（' + photos.length + '）</h3>';
    html += photos.length ? '<div class="card-grid-sm">' + photos.map(function (p) { return photoCardHtml(p); }).join('') + '</div>' : '<p class="desc-text">この期間に足された写真はありません。</p>';
    html += plantsPart.html();
    list.innerHTML = html;
    fillPrivateImages(list);
    window.markInboxSeen('posts');
  };

  // the plant pages and the photos put only on a plant page (not also in the 図鑑: those are in 写真 above), each
  // with a thumbnail and a link to /plant/{id}/. Answers the people to name, and the html once their names are in.
  async function newPlantsHtml(since, prevSeen) {
    var iso = since.toISOString();
    var pl = await sb.from('plants').select('id, user_id, cultivar_id, cultivar_name, nickname, seed_mark, propagation, visibility, hidden_by_admin, cover_photo_id, created_at, acquired_ym, memo')
      .neq('user_id', OWNER_ID).gte('created_at', iso).order('created_at', { ascending: false }).limit(300);
    if (pl.error) {
      var msg = missing(pl.error) ? '' : '<p class="desc-text">株ページを読めませんでした（' + esc(pl.error.message) + '）</p>';
      return { people: [], html: function () { return msg ? '<h3 style="font-size:var(--font-size-md);" class="mt-lg">株ページ</h3>' + msg : ''; } };
    }
    var plants = pl.data || [];
    var pp = await sb.from('plant_photos').select('id, plant_id, user_id, storage_path, created_at')
      .neq('user_id', OWNER_ID).is('image_id', null).gte('created_at', iso).order('created_at', { ascending: false }).limit(300);
    var pphotos = (pp && !pp.error && pp.data) || [];
    // the plants named by those photos that are not among the new ones
    var byId = {};
    plants.forEach(function (p) { byId[p.id] = p; });
    var more = pphotos.map(function (x) { return x.plant_id; }).filter(function (id, i, a) { return !byId[id] && a.indexOf(id) === i; });
    if (more.length) {
      var mr = await sb.from('plants').select('id, user_id, cultivar_id, cultivar_name, nickname, seed_mark').in('id', more.slice(0, 300));
      ((mr && !mr.error && mr.data) || []).forEach(function (p) { byId[p.id] = p; });
    }
    // one thumbnail per new plant: its cover, else its first photo
    var thumb = {};
    if (plants.length) {
      var tr = await sb.from('plant_photos').select('id, plant_id, storage_path, cultivar_images(storage_path)')
        .in('plant_id', plants.map(function (p) { return p.id; })).order('sort_order').order('id');
      ((tr && !tr.error && tr.data) || []).forEach(function (x) {
        var path = x.storage_path || (x.cultivar_images && x.cultivar_images.storage_path) || '';
        if (!path) return;
        var p = byId[x.plant_id];
        if (!thumb[x.plant_id] || (p && p.cover_photo_id === x.id)) thumb[x.plant_id] = path;
      });
    }
    var people = plants.map(function (p) { return p.user_id; }).concat(pphotos.map(function (x) { return x.user_id; }));
    function isNew(d) { return new Date(d) > prevSeen ? ' <span class="nav-badge">新</span>' : ''; }
    function shownAs(p) {
      if (p.hidden_by_admin) return '運営が非表示';
      return p.visibility === 'public' ? '公開' : '自分だけ';
    }
    function link(id, inner, cls) { return '<a href="/plant/' + esc(id) + '/" target="_blank" rel="noopener"' + (cls ? ' class="' + cls + '"' : '') + '>' + inner + '</a>'; }
    return {
      people: people,
      html: function () {
        var h = '<h3 style="font-size:var(--font-size-md);" class="mt-lg">株ページ（' + plants.length + '）</h3>';
        h += plants.length ? plants.map(function (p) {
          return '<div class="item-card np-row">' + link(p.id, thumb[p.id] ? imgTag(thumb[p.id], 'np-thumb') : '<span class="np-thumb np-thumb--none">写真なし</span>', 'np-thumb-link')
            + '<div class="np-body">' + link(p.id, esc(plantLabel(p)), 'np-name') + isNew(p.created_at)
            + '<div class="item-meta">' + esc(personName(p.user_id)) + ' · ' + esc(shownAs(p)) + (p.propagation === 'seed' && !p.cultivar_id ? ' · 自分の実生' : '') + ' · ' + esc(fmtDate(p.created_at)) + '</div>'
            // the plant form's fields (12-21): 入手日／播種日 and the start of ルーツ
            + (p.acquired_ym ? '<div class="item-meta">' + (p.propagation === 'seed' && !p.cultivar_id ? '播種日 ' : '入手日 ') + esc(p.acquired_ym) + '</div>' : '')
            + (p.memo ? '<div class="item-meta">ルーツ ' + esc(String(p.memo).length > 60 ? String(p.memo).slice(0, 60) + '…' : p.memo) + '</div>' : '')
            + '</div></div>';
        }).join('') : '<p class="desc-text">この期間に作られた株ページはありません。</p>';
        h += '<h3 style="font-size:var(--font-size-md);" class="mt-lg">株ページだけの写真（' + pphotos.length + '）</h3>'
          + '<p class="desc-text">図鑑にも載せた写真は、上の「写真」に出ます。</p>';
        h += pphotos.length ? '<div class="np-photos">' + pphotos.map(function (x) {
          var p = byId[x.plant_id];
          return '<figure>' + link(x.plant_id, imgTag(x.storage_path, 'np-photo'))
            + '<figcaption>' + link(x.plant_id, esc(p ? plantLabel(p) : '株 No.' + x.plant_id)) + isNew(x.created_at)
            + '<div class="item-meta">' + esc(personName(x.user_id)) + ' · ' + esc(fmtDate(x.created_at)) + '</div></figcaption></figure>';
        }).join('') + '</div>' : '<p class="desc-text">この期間に株ページだけに載せた写真はありません。</p>';
        return h;
      }
    };
  }

  var range = document.getElementById('new-posts-range');
  if (range) range.addEventListener('change', window.loadNewPosts);
  var rb = document.getElementById('btn-refresh-new-posts');
  if (rb) rb.addEventListener('click', async function () { if (window.loadAllCultivars) await window.loadAllCultivars(); window.loadNewPosts(); });
})();
