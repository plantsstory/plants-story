/* Admin: verification (T26). 検証済 = the admin opened the sources and the site stands behind the record
   as of today. Not an identification. Uses admin.html globals: sb, toast. */
(function () {
  'use strict';
  var rows = [], tab = 'list', filter = 'unverified';
  function esc(s) { return String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;'); }
  function top(o) { return ((o || []).filter(function (x) { return x && !x._type; }).sort(function (a, b) { return (b.trust || 0) - (a.trust || 0); }))[0] || null; }
  function sourcesOf(o) {
    if (!o) return [];
    var out = (o.sources || []).filter(function (s) { return s && s.url; }).map(function (s) { return { url: s.url, label: s.label || s.text || s.url }; });
    ((o.structured && o.structured.citation_links) || []).forEach(function (l) { if (l && l.url) out.push({ url: l.url, label: l.label || l.url }); });
    if (o.source_url) out.push({ url: o.source_url, label: o.source_name || o.source_url });
    var seen = {};
    return out.filter(function (s) { if (seen[s.url]) return false; seen[s.url] = 1; return true; });
  }
  function defaultNote(c, o) {
    if (o && o.source_type === 'ipni_powo') return 'IPNI・GBIF（WCVP）の記載者・発表年・出版物と照合';
    var tier = o && o.source_tier;
    return tier ? '出典（Tier ' + tier + '）を確認' : '';
  }

  window.loadVerify = async function () {
    var root = document.getElementById('verify-root');
    if (!root) return;
    root.innerHTML = '<p style="color:var(--color-gray);">読み込み中…</p>';
    var r = await sb.from('cultivars').select('id, cultivar_name, type, origins, verified_at, verification_note, user_id, is_private, tags, aliases, created_at, ai_research_data').eq('is_private', false).order('type').order('cultivar_name');
    if (r.error) { root.innerHTML = '<p style="color:#a8712e;">読み込みエラー: ' + esc(r.error.message) + '</p>'; return; }
    rows = (r.data || []).filter(function (c) { return c.type !== 'seedling'; });
    await loadNeeds();
    // opened from a notification (js/admin-push.js): the 写真と名前だけ list, at that name (12-20)
    var go = window._verifyOpen;
    window._verifyOpen = null;
    if (go && go.tab) tab = go.tab;
    render();
    if (go && go.focus) {
      var el = root.querySelector('[data-need="' + go.focus + '"]') || root.querySelector('tr[data-vid="' + go.focus + '"]');
      if (el) { el.scrollIntoView({ block: 'center' }); el.style.outline = '2px solid #a8712e'; el.style.outlineOffset = '4px'; }
    }
  };

  // ---------- 図鑑にまだない名前 (12-19, 自分の株を登録: js/plant-register.js) ----------
  // Names made from a plant page (tag needs_kind): name only, 原種 or それ以外 as the person said. Here the admin
  // decides the real kind, or folds the name into one already here (admin_merge_cultivar, SQL 20261219800000).
  var needsInfo = { plants: {}, plantsOk: false, mergeOk: false };
  function isNeeds(c) { return (c.tags || []).indexOf('needs_kind') !== -1; }
  function foldN(s) {
    s = String(s || '');
    try { s = s.normalize('NFKC'); } catch (e) { /* old browser */ }
    s = s.toLowerCase().replace(/^\s*(?:anthurium|anth\.|a\.)\s+/, '').replace(/×/g, ' ').replace(/(^|\s)x(?=\s|$)/g, ' ').replace(/(^|\s)(?:var|subsp|ssp|f)\.(?=\s)/g, ' ');
    return s.replace(/[\s'"‘’“”`.,()\-]/g, '');
  }
  function lev(a, b) {
    if (Math.abs(a.length - b.length) > 2) return 99;
    var prev = [], cur, i, j;
    for (j = 0; j <= b.length; j++) prev[j] = j;
    for (i = 1; i <= a.length; i++) { cur = [i]; for (j = 1; j <= b.length; j++) cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1)); prev = cur; }
    return prev[b.length];
  }
  // names already here that look like this one: the same when folded, one inside the other, or a letter or two off
  function nearOf(c) {
    var f = foldN(c.cultivar_name), out = [];
    rows.forEach(function (o) {
      if (o.id === c.id) return;
      var keys = [o.cultivar_name].concat(o.aliases || []).map(foldN);
      var hit = keys.some(function (k) {
        if (!k || !f) return false;
        if (k === f) return true;
        if (f.length >= 5 && k.length >= 5 && (k.indexOf(f) !== -1 || f.indexOf(k) !== -1)) return true;
        var allow = f.length >= 8 ? 2 : f.length >= 4 ? 1 : 0;
        return allow && lev(f, k) <= allow;
      });
      if (hit) out.push(o);
    });
    // a confirmed name first
    return out.sort(function (a, b) { return isNeeds(a) - isNeeds(b) || a.cultivar_name.length - b.cultivar_name.length; }).slice(0, 3);
  }
  async function loadNeeds() {
    var ids = rows.filter(isNeeds).map(function (c) { return c.id; });
    needsInfo = { plants: {}, plantsOk: false, mergeOk: false };
    if (!ids.length) return;
    try {
      // the plant tables (20261219100000) and the merge (20261219800000) may not be in yet: then their parts stay hidden
      var pr = await sb.from('plants').select('cultivar_id').in('cultivar_id', ids).limit(2000);
      if (!pr.error) { needsInfo.plantsOk = true; (pr.data || []).forEach(function (x) { needsInfo.plants[x.cultivar_id] = (needsInfo.plants[x.cultivar_id] || 0) + 1; }); }
      var mr = await sb.rpc('admin_merge_cultivar', { p_from: 0, p_into: 0 });
      needsInfo.mergeOk = !mr.error;
    } catch (e) { /* the list still shows */ }
  }
  // what the database check found when a species name was made (12-20, post-check → ai_research_data.db_check).
  // Only a pointer for the owner: the kind is never decided by it.
  function dbCheckHtml(c) {
    if (!c || c.type !== 'species') return '';
    var d = c.ai_research_data && c.ai_research_data.db_check;
    var ok = 'color:#2e6b3a;', warn = 'color:#a8712e;', grey = 'color:var(--color-gray);';
    var line = function (style, text) { return '<div style="margin-top:4px;font-size:var(--font-size-sm);' + style + '">' + esc(text) + '</div>'; };
    if (d && d.result === 'matched') return line(ok, 'GBIF で一致: ' + [d.name || d.asked, d.authors, d.year].filter(Boolean).join(' ') + '（記載者・発表年などの記録を足しました）');
    if (d && d.result === 'not_found') return line(warn, d.reason === 'qualifier' || d.reason === 'no_epithet'
      ? 'GBIF に見つからない（sp.・aff.・cf. の名前は照合しません）'
      : 'GBIF に見つからない（' + (d.asked || c.cultivar_name) + ': 綴りの違い・未記載・疑わしい名前など）');
    if (d && d.result === 'error') return line(warn, 'GBIF に問い合わせできませんでした（記録は足していません）');
    if ((c.origins || []).some(function (o) { return o && !o._type && o.source_type === 'ipni_powo'; })) return line(ok, 'GBIF・IPNI の記録があります');
    return line(grey, 'GBIF の照合はまだです');
  }
  // gap review 12-20 (12): what Kew's list (js/species-dict.js + data/anthurium-species.json, read only when this list
  // has names) says of each name. 株を追加 does not keep it with the name (no SQL), so it is looked up here again.
  var _dict = null;
  function dictLoad() {
    if (_dict) return _dict;
    _dict = new Promise(function (resolve) {
      if (window.aoSpeciesDict) { resolve(window.aoSpeciesDict.ready); return; }
      var me = document.querySelector('script[src*="admin-verify.js"]'), src = (me && me.src) || '';
      var el = document.createElement('script');
      el.src = src ? new URL('species-dict.js', src).href : 'js/species-dict.js';   // without admin-verify.js's own version
      el.onload = function () { resolve(window.aoSpeciesDict ? window.aoSpeciesDict.ready : false); };
      el.onerror = function () { resolve(false); };
      document.body.appendChild(el);
    }).then(function (ok) { if (!ok) _dict = null; return !!ok; });
    return _dict;
  }
  // → [style, text] or null (sp. / aff. / a name in ' ' / a cross: the list says nothing)
  function dictOf(c) {
    var d = window.aoSpeciesDict && window.aoSpeciesDict.find ? window.aoSpeciesDict.find(c.cultivar_name) : null;
    if (!d || d.kind === 'skip') return null;
    var ok = 'color:#2e6b3a;', warn = 'color:#a8712e;';
    if (d.kind === 'accepted' || d.kind === 'held') return [ok, 'Kew の一覧にある原種名'];
    if (d.kind === 'new') return [ok, 'IPNI に発表済みの原種名（Kew の一覧にはまだない）'];
    if (d.kind === 'synonym') return [warn, 'Kew の一覧では古い名前（異名）・今の名前 ' + (d.to || '')];
    if (d.kind === 'hybrid') return [ok, 'Kew の一覧にある名前の付いた交配種'];
    if (d.kind === 'maybe') return [warn, 'Kew の一覧にない（近い綴り: ' + d.suggest.join(', ') + '）'];
    return [warn, 'Kew の一覧にない'];
  }
  function fillDict(root) {
    var boxes = root.querySelectorAll('[data-vdict]');
    if (!boxes.length) return;
    dictLoad().then(function (ok) {
      boxes.forEach(function (b) {
        if (!b.isConnected) return;
        var c = rows.filter(function (x) { return x.id === +b.getAttribute('data-vdict'); })[0];
        var r = ok && c ? dictOf(c) : null;
        b.textContent = ok ? (r ? r[1] : '') : 'Kew の一覧を読めませんでした';
        b.setAttribute('style', 'margin-top:4px;font-size:var(--font-size-sm);' + (ok ? (r ? r[0] : '') : 'color:var(--color-gray);'));
        b.hidden = !b.textContent;
      });
    });
  }
  var KINDS = [['species', '原種'], ['hybrid', 'Hybrid'], ['unknown', '不明（Clone）'], ['hybrid_clone', 'Hybrid・Clone'], ['named', '原種Clone（ネームド個体）']];
  function kindNow(c) {
    var t = c.tags || [];
    if (t.indexOf('individual') !== -1) return '原種Clone（ネームド個体）';
    var p = (t.filter(function (x) { return /^parentage:/.test(x); })[0] || '').slice(10);
    if (c.type === 'species') return '原種';
    if (c.type === 'hybrid') return 'Hybrid';
    return p === 'hybrid' ? 'Hybrid・Clone' : p === 'species' ? '原種・Clone' : '不明（Clone）';
  }
  function needsHtml() {
    var list = rows.filter(isNeeds).sort(function (a, b) { return String(b.created_at || '').localeCompare(String(a.created_at || '')); });
    var species = rows.filter(function (c) { return c.type === 'species' && !isNeeds(c) && (c.tags || []).indexOf('individual') === -1 && (c.tags || []).indexOf('synonym') === -1; })
      .map(function (c) { return c.cultivar_name; }).sort();
    var h = '<div class="stat-card" id="v-needs" style="margin:var(--space-sm) 0;">'
      + '<h3 style="font-size:1rem;margin:0 0 4px;">図鑑にまだなかった名前（株の登録から）' + list.length + ' 件</h3>'
      + '<p style="color:var(--color-gray);font-size:var(--font-size-sm);margin:0 0 var(--space-sm);">登録した人は「原種 / それ以外」だけを選んでいます（それ以外は 不明・Clone で入っています）。原種は登録のときに GBIF で名前を照合しています（AI は使っていません。一致しても区分は自動では決まりません）。区分を決めると、この一覧から外れます。同じ植物の名前が既にあれば「まとめる」で 1 つにします（株と写真が移り、この綴りは別名として残ります）。由来は名前のページで記録してください。</p>';
    if (!list.length) return h + '<p style="font-size:var(--font-size-sm);margin:0;">いまはありません。</p></div>';
    h += '<datalist id="v-species-list">' + species.map(function (n) { return '<option value="' + esc(n) + '">'; }).join('') + '</datalist>';
    list.forEach(function (c) {
      var near = nearOf(c), n = needsInfo.plants[c.id] || 0;
      h += '<div class="v-need" data-need="' + c.id + '" style="border-top:1px solid var(--color-light,#ddd);padding:var(--space-sm) 0;">'
        + '<div style="display:flex;flex-wrap:wrap;gap:6px 12px;align-items:baseline;"><strong>' + esc(c.cultivar_name) + '</strong>'
        + '<span style="font-size:var(--font-size-xs);color:var(--color-gray);">いまの区分: ' + esc(kindNow(c)) + (needsInfo.plantsOk ? ' · 株 ' + n + ' 件' : '') + ' · ' + esc(String(c.created_at || '').slice(0, 10)) + '</span></div>'
        + dbCheckHtml(c)
        + '<div data-vdict="' + c.id + '" style="margin-top:4px;font-size:var(--font-size-sm);color:var(--color-gray);">Kew の一覧を引いています…</div>'
        + (near.length ? '<div style="margin-top:6px;font-size:var(--font-size-sm);">似た名前: ' + near.map(function (o) {
            return '<span style="display:inline-flex;gap:4px;align-items:center;margin:2px 8px 2px 0;">' + esc(o.cultivar_name) + (isNeeds(o) ? '（確認待ち）' : '')
              + (needsInfo.mergeOk && !isNeeds(o) ? ' <button class="btn btn-outline btn-sm" data-vmerge="' + o.id + '" style="min-height:36px;">この名前にまとめる</button>' : '') + '</span>';
          }).join('') + '</div>' : '')
        + '<div style="display:flex;flex-wrap:wrap;gap:6px;align-items:center;margin-top:6px;">'
        + '<select class="form-input" data-vkind style="max-width:220px;font-size:16px;min-height:40px;">' + KINDS.map(function (k) { return '<option value="' + k[0] + '"' + ((c.type === 'species' ? 'species' : 'unknown') === k[0] ? ' selected' : '') + '>' + k[1] + '</option>'; }).join('') + '</select>'
        + '<input class="form-input d-none" data-vfrom list="v-species-list" placeholder="どの原種の株か（例: Anthurium ○○）" style="max-width:260px;font-size:16px;min-height:40px;">'
        + '<button class="btn btn-primary btn-sm" data-vsetkind style="min-height:40px;">区分を決める</button>'
        + '<button class="btn btn-outline btn-sm" data-vopen style="min-height:40px;">名前のページで詳しく直す</button>'
        + '</div></div>';
    });
    return h + '</div>';
  }
  function wireNeeds(root) {
    fillDict(root);
    root.querySelectorAll('.v-need').forEach(function (box) {
      var id = +box.getAttribute('data-need'), c = rows.filter(function (x) { return x.id === id; })[0];
      var sel = box.querySelector('[data-vkind]'), from = box.querySelector('[data-vfrom]');
      sel.addEventListener('change', function () { from.classList.toggle('d-none', sel.value !== 'named'); });
      box.querySelector('[data-vopen]').addEventListener('click', function () { if (window.openEntry) window.openEntry(id); });
      box.querySelector('[data-vsetkind]').addEventListener('click', async function () {
        var k = sel.value, up = {}, tags = (c.tags || []).filter(function (t) { return t !== 'needs_kind' && t !== 'individual' && !/^parentage:/.test(t); });
        if (k === 'species') { up.type = 'species'; }
        else if (k === 'hybrid') { up.type = 'hybrid'; tags.push('parentage:hybrid'); }
        else if (k === 'unknown') { up.type = 'clone'; tags.push('parentage:unknown'); }
        else if (k === 'hybrid_clone') { up.type = 'clone'; tags.push('parentage:hybrid'); }
        else if (k === 'named') {
          var sp = rows.filter(function (x) { return x.type === 'species' && x.cultivar_name === from.value.trim(); })[0];
          if (!sp) { toast('どの原種の株かを、一覧の名前から選んでください'); from.focus(); return; }
          up.type = 'clone'; up.selected_from_id = sp.id; tags.push('individual');
        }
        up.tags = tags.length ? tags : null;
        up.updated_at = new Date().toISOString();
        this.disabled = true;
        var r = await sb.from('cultivars').update(up).eq('id', id);
        if (r.error) { toast('エラー: ' + r.error.message); this.disabled = false; return; }
        toast('「' + c.cultivar_name + '」を ' + KINDS.filter(function (x) { return x[0] === k; })[0][1] + ' にしました');
        window.loadVerify();
      });
      box.querySelectorAll('[data-vmerge]').forEach(function (b) {
        b.addEventListener('click', async function () {
          var into = rows.filter(function (x) { return x.id === +b.getAttribute('data-vmerge'); })[0];
          if (!into) return;
          var n = needsInfo.plants[id] || 0;
          if (!confirm('「' + c.cultivar_name + '」を「' + into.cultivar_name + '」にまとめます。\n株 ' + n + ' 件と写真、「育ててみたい」が「' + into.cultivar_name + '」に移り、「' + c.cultivar_name + '」は別名として残ります。取り消せません。')) return;
          b.disabled = true;
          var r = await sb.rpc('admin_merge_cultivar', { p_from: id, p_into: into.id });
          var stop = !r.error && mergeStopText(c.cultivar_name, r.data);
          if (stop) { b.disabled = false; alert(stop); return; }
          if (r.error || !r.data || r.data.success === false) { toast('まとめられませんでした: ' + ((r.error && r.error.message) || (r.data && r.data.error) || '')); b.disabled = false; return; }
          toast('「' + into.cultivar_name + '」にまとめました（株 ' + (r.data.plants || 0) + ' 件・写真 ' + (r.data.photos || 0) + ' 枚）');
          window.loadVerify();
        });
      });
    });
  }

  // 12-29: the database stops a merge that would delete what people wrote (SQL 20261229220000_merge_guard); '' = another answer
  function mergeStopText(name, d) {
    if (!d || d.error !== 'has_records') return '';
    var on = [];
    if (d.origins) on.push('人が書いた由来 ' + d.origins + ' 件');
    if (d.comments) on.push('コメント ' + d.comments + ' 件');
    if (d.linked) on.push('ほかの品種とのつながり ' + d.linked + ' 件');
    return 'まとめていません。「' + name + '」には ' + on.join('、') + ' があり、まとめると消えます。\n品種のページで残すものを移すか消してから、もう一度まとめてください。';
  }

  function render() {
    var root = document.getElementById('verify-root');
    var queue = rows.filter(function (c) { return String(c.verification_note || '').indexOf('[要再確認]') === 0; });
    // 写真と名前だけ (11-27): posts whose kind and origin are left for someone to check and fill in
    var quick = rows.filter(function (c) { return (c.tags || []).indexOf('quick_post') !== -1; });
    var species = rows.filter(function (c) { return c.type === 'species' && !/\b(sp|aff|cf)\./.test(c.cultivar_name); });
    var vSpecies = species.filter(function (c) { return c.verified_at; }).length;
    var html = '<div class="stat-card" style="font-size:var(--font-size-sm);">記載種 ' + species.length + ' 件のうち検証済 <strong>' + vSpecies + '</strong>（告知の条件 M4 は 100%）· 全体 ' + rows.filter(function (c) { return c.verified_at; }).length + ' / ' + rows.length
      + '<br><span style="color:var(--color-gray);">検証済にするのは、出典を開いて記載と照合できた記録だけです。未記載名は A/B の出典が無ければ検証済にしません。</span></div>'
      + '<div class="toolbar" style="flex-wrap:wrap;gap:6px;margin-top:var(--space-sm);">'
      + [['list', '一覧'], ['queue', '再確認キュー（' + queue.length + '）'], ['quick', '写真と名前だけの投稿（' + quick.length + '）']].map(function (x) { return '<button class="btn btn-sm ' + (tab === x[0] ? 'btn-primary' : 'btn-outline') + '" data-vtab="' + x[0] + '">' + x[1] + '</button>'; }).join('')
      + (tab === 'list' ? ' <span style="margin-left:8px;"></span>' + [['unverified', '未検証'], ['verified', '検証済'], ['all', 'すべて']].map(function (x) { return '<button class="btn btn-sm ' + (filter === x[0] ? 'btn-primary' : 'btn-outline') + '" data-vf="' + x[0] + '">' + x[1] + '</button>'; }).join('') : '')
      + '</div>';
    if (tab === 'quick') html += needsHtml() + '<p style="color:var(--color-gray);font-size:var(--font-size-sm);">名前と写真だけで投稿された名前です。区分（原種・Hybrid・不明・Clone）と由来を確かめて、名前のページから記録を足してください。</p>';
    var list = tab === 'queue' ? queue : tab === 'quick' ? quick : rows.filter(function (c) { return filter === 'all' || (filter === 'verified' ? !!c.verified_at : !c.verified_at); });
    if (tab === 'list' && filter === 'unverified') {
      var ipni = list.filter(function (c) { var o = top(c.origins); return o && o.source_type === 'ipni_powo'; });
      if (ipni.length) html += '<div style="margin:var(--space-sm) 0;"><button class="btn btn-outline btn-sm" id="v-bulk">IPNI 照合済みの記載種 ' + ipni.length + ' 件を、出典を確認して検証済にする</button></div>';
    }
    html += '<div style="overflow-x:auto;"><table class="data-table" style="min-width:760px;"><thead><tr><th>品種</th><th>区分</th><th>最上位の記録</th><th>出典</th><th>状態</th><th></th></tr></thead><tbody>';
    list.forEach(function (c) {
      var o = top(c.origins), src = sourcesOf(o);
      html += '<tr data-vid="' + c.id + '"><td>' + esc(c.cultivar_name) + (tab === 'quick' ? dbCheckHtml(c) : '') + '</td><td>' + esc(c.type) + '</td>'
        + '<td style="font-size:var(--font-size-xs);">' + (o ? esc((o.source_type || '') + (o.source_tier ? ' · Tier ' + o.source_tier : '') + ' · ' + (o.trust || 0) + '%') : '記録なし') + '</td>'
        + '<td style="font-size:var(--font-size-xs);">' + (src.length ? src.slice(0, 3).map(function (s) { return '<a href="' + esc(s.url) + '" target="_blank" rel="noopener">' + esc(String(s.label).slice(0, 28)) + '</a>'; }).join('<br>') : '<span style="color:#a8712e;">出典URLなし</span>') + '</td>'
        + '<td style="font-size:var(--font-size-xs);">' + (c.verified_at ? '✓ ' + esc(c.verified_at.slice(0, 10)) + '<br>' + esc(c.verification_note || '') : '未検証') + '</td>'
        + '<td style="white-space:nowrap;">' + (c.verified_at
          ? '<button class="btn btn-outline btn-sm" data-vact="off">外す</button>' + (String(c.verification_note || '').indexOf('[要再確認]') === 0 ? ' <button class="btn btn-primary btn-sm" data-vact="on">確認し直した</button>' : '')
          : '<input class="form-input" data-vnote value="' + esc(defaultNote(c, o)) + '" style="max-width:220px;font-size:var(--font-size-xs);"> <button class="btn btn-primary btn-sm" data-vact="on"' + (o ? '' : ' disabled') + '>検証済にする</button>')
        + '</td></tr>';
    });
    html += '</tbody></table></div>';
    root.innerHTML = html;
    if (tab === 'quick') wireNeeds(root);
    root.querySelectorAll('[data-vtab]').forEach(function (b) { b.addEventListener('click', function () { tab = b.getAttribute('data-vtab'); render(); }); });
    root.querySelectorAll('[data-vf]').forEach(function (b) { b.addEventListener('click', function () { filter = b.getAttribute('data-vf'); render(); }); });
    root.querySelectorAll('[data-vact]').forEach(function (b) {
      b.addEventListener('click', async function () {
        var tr = b.closest('tr'), id = +tr.getAttribute('data-vid'), on = b.getAttribute('data-vact') === 'on';
        var c = rows.filter(function (x) { return x.id === id; })[0];
        var noteEl = tr.querySelector('[data-vnote]');
        var note = noteEl ? noteEl.value.trim() : String(c.verification_note || '').replace(/^\[要再確認\]\s*/, '');
        b.disabled = true;
        var r = await sb.rpc('set_cultivar_verification', { p_id: id, p_verified: on, p_note: note || null });
        if (r.error || (r.data && r.data.success === false)) { toast('エラー: ' + ((r.error && r.error.message) || (r.data && r.data.error))); b.disabled = false; return; }
        toast(on ? '検証済にしました' : '外しました');
        window.loadVerify();
      });
    });
    var bulk = document.getElementById('v-bulk');
    if (bulk) bulk.addEventListener('click', async function () {
      var targets = list.filter(function (c) { var o = top(c.origins); return o && o.source_type === 'ipni_powo'; });
      if (!confirm(targets.length + ' 件を検証済にします。各記録の IPNI / POWO のリンクを開き、記載者・発表年・出版物が一致していることを確かめましたか？')) return;
      bulk.disabled = true;
      for (var i = 0; i < targets.length; i++) {
        await sb.rpc('set_cultivar_verification', { p_id: targets[i].id, p_verified: true, p_note: defaultNote(targets[i], top(targets[i].origins)) });
      }
      toast(targets.length + ' 件を検証済にしました');
      window.loadVerify();
    });
  }
})();
