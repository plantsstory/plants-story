/* Admin: 原種の「生え方」と「葉柄の断面」 on the entry page (2026-12-22).
   Owner: 「どのように生えているかと葉柄の断面の2つの項目がほしい。記載があれば書く、憶測では書かないような仕組みにして欲しい」
   Each field is saved only with the description's own words and a source: the box under the words says at once
   whether they say the values ticked (js/traits.js), and the database checks it again (admin_set_species_trait).
   「AI で…を調べる」 asks the species-traits function (AI) for the fields still empty; it saves only words it read
   on a page in that run. Uses admin.html globals: sb, toast, escapeHtml, SUPABASE_URL, SUPABASE_ANON_KEY. */
(function () {
  'use strict';
  var NAMES = { habit: '生え方', petiole: '葉柄の断面' };
  var KIND = { protologue: '原記載', redescription: '再記載', specimen: '標本の記録' };
  var cur = null;   // { c, rows }
  var running = {};   // entry id → true while the AI reads for it
  function esc(s) { return escapeHtml(String(s == null ? '' : s)); }
  function host() { return document.getElementById('entry-traits'); }
  function cta() { return document.getElementById('entry-traits-cta'); }   // the same button in the blue band at the top (Yuta 12-22: it was too deep to find)
  function rowOf(f) { return ((cur && cur.rows) || []).filter(function (r) { return r.field === f; })[0] || null; }

  function viewHtml(f) {
    var r = rowOf(f);
    var h = '<div class="stat-card" data-trait-box="' + f + '" style="margin-bottom:8px;font-size:var(--font-size-sm);">';
    h += '<div style="display:flex;justify-content:space-between;gap:8px;align-items:baseline;"><b>' + NAMES[f] + '</b><span>';
    h += '<button type="button" class="btn btn-outline btn-sm" data-trait-act="edit" data-field="' + f + '">' + (r ? '直す' : '書く') + '</button>';
    if (r) h += ' <button type="button" class="btn btn-outline btn-sm" data-trait-act="clear" data-field="' + f + '">消す</button>';
    h += '</span></div>';
    if (!r) h += '<p class="desc-text" style="margin:4px 0 0;">まだありません（公開ページには何も出ません）</p>';
    else {
      h += '<p style="margin:4px 0 0;">' + esc(window.AoTraits.valueText(r, 'jp')) + (window.AoTraits.showable(r) ? '' : ' <b style="color:#a8712e;">（記載文と合わないため公開ページには出ていません）</b>') + '</p>'
        + '<p style="margin:4px 0 0;font-style:italic;">“' + esc(r.quote) + '”</p>'
        + '<p class="desc-text" style="margin:4px 0 0;">' + (KIND[r.source_kind] ? KIND[r.source_kind] + ': ' : '') + esc(r.source)
        + (r.url ? ' · <a href="' + esc(r.url) + '" target="_blank" rel="noopener">開く ↗</a>' : '')
        + (r.label_counts ? ' · 標本 ' + window.AoTraits.countsTotal(r.label_counts) + '点: ' + esc(window.AoTraits.countsText(r.label_counts, 'jp')) : '')
        + ' · ' + (r.filled_by === 'ai' ? 'AI が記載文から（' + esc(r.model || '') + '）' : '管理者') + '</p>';
    }
    return h + '</div>';
  }
  function formHtml(f) {
    var r = rowOf(f) || {};
    var vals = r.vals || [];
    var h = '<div class="stat-card" data-trait-box="' + f + '" data-trait-form="' + f + '" style="margin-bottom:8px;font-size:var(--font-size-sm);">';
    h += '<b>' + NAMES[f] + '</b>';
    h += '<p class="desc-text" style="margin:4px 0;">記載文に書かれている言葉だけを選び、その言葉を含む一節を原文のまま貼ってください（大きさの数字は入れず、値を言う短い部分で）。書かれていない値は保存できません。</p>';
    h += '<div style="display:flex;flex-wrap:wrap;gap:6px 14px;margin:4px 0 8px;">' + Object.keys(window.AoTraits.PATTERNS[f]).map(function (v) {
      return '<label style="white-space:nowrap;"><input type="checkbox" data-trait-val="' + v + '"' + (vals.indexOf(v) !== -1 ? ' checked' : '') + '> '
        + esc(window.AoTraits.label(v, 'jp')) + ' <small style="color:var(--color-mid);">' + esc(window.AoTraits.label(v, 'en')) + '</small></label>';
    }).join('') + '</div>';
    h += '<label class="desc-text">記載文の一節（原文のまま、600字まで）</label><textarea class="form-input" rows="3" maxlength="600" data-trait-in="quote" placeholder="例: Terrestrial; stem short …">' + esc(r.quote || '') + '</textarea>';
    h += '<p data-trait-check style="margin:4px 0 8px;font-size:var(--font-size-xs);"></p>';
    h += '<label class="desc-text">出典（著者 年, 雑誌 巻: ページ）</label><input class="form-input" data-trait-in="source" maxlength="300" placeholder="例: Croat & Vannini 2010, Aroideana 33: 162" value="' + esc(r.source || '') + '">';
    h += '<label class="desc-text">読んだページのアドレス（任意）</label><input class="form-input" data-trait-in="url" placeholder="https://…" value="' + esc(r.url || '') + '">';
    h += '<label class="desc-text">記載の種類</label><select class="form-input" data-trait-in="kind"><option value="">—</option>'
      + '<option value="protologue"' + (r.source_kind === 'protologue' ? ' selected' : '') + '>原記載（その種を発表した記載）</option>'
      + '<option value="redescription"' + (r.source_kind === 'redescription' ? ' selected' : '') + '>再記載（後の分類学の論文・フローラ）</option>'
      + (f === 'habit' ? '<option value="specimen"' + (r.source_kind === 'specimen' ? ' selected' : '') + '>標本の記録（記載文に無いときだけ。野生の標本のラベル）</option>' : '') + '</select>';
    // 標本の記録: how many labels say each habit, the ones that disagree included
    if (f === 'habit') h += '<div data-trait-counts' + (r.source_kind === 'specimen' ? '' : ' hidden') + ' style="margin-top:8px;"><span class="desc-text">生え方が書かれた野生の標本の数（違うものも入れる。同じ採集番号は 1 点）</span>'
      + '<div style="display:flex;flex-wrap:wrap;gap:6px 14px;margin-top:4px;">' + Object.keys(window.AoTraits.PATTERNS.habit).map(function (v) {
        return '<label style="white-space:nowrap;">' + esc(window.AoTraits.label(v, 'jp')) + ' <input type="number" min="0" max="999" inputmode="numeric" class="form-input" style="width:76px;display:inline-block;" data-trait-count="' + v + '" value="' + esc((r.label_counts || {})[v] || '') + '"></label>';
      }).join('') + '</div></div>';
    h += '<div class="item-actions" style="margin-top:8px;"><button type="button" class="btn btn-primary btn-sm" data-trait-act="save" data-field="' + f + '">保存する</button>'
      + ' <button type="button" class="btn btn-outline btn-sm" data-trait-act="cancel">やめる</button></div>';
    return h + '</div>';
  }
  function formRead(box) {
    var f = box.getAttribute('data-trait-form');
    var vals = Array.prototype.slice.call(box.querySelectorAll('[data-trait-val]:checked')).map(function (x) { return x.getAttribute('data-trait-val'); });
    function v(k) { var el = box.querySelector('[data-trait-in="' + k + '"]'); return el ? el.value.trim() : ''; }
    var kind = v('kind'), counts = null;
    if (kind === 'specimen') {
      counts = {};
      Array.prototype.forEach.call(box.querySelectorAll('[data-trait-count]'), function (el) { if (Number(el.value) > 0) counts[el.getAttribute('data-trait-count')] = Number(el.value); });
    }
    return { field: f, vals: vals, quote: v('quote').replace(/\s+/g, ' '), source: v('source'), url: v('url'), kind: kind, counts: counts };
  }
  function check(box) {
    var x = formRead(box), out = box.querySelector('[data-trait-check]');
    if (!out) return false;
    var cb = box.querySelector('[data-trait-counts]');
    if (cb) cb.hidden = x.kind !== 'specimen';
    var miss = x.vals.filter(function (v) { return !window.AoTraits.supported(x.field, [v], x.quote); });
    var ok = x.vals.length > 0 && !miss.length && window.AoTraits.supported(x.field, x.vals, x.quote);
    out.style.color = ok ? 'var(--color-green, #2f7a3b)' : '#a8712e';
    out.textContent = !x.vals.length ? '値を 1 つ以上選んでください。'
      : ok ? '✓ 選んだ値は、どれもこの一節に書かれています。'
      : '× この一節に書かれていない値: ' + miss.map(function (v) { return window.AoTraits.label(v, 'jp'); }).join('・') + '（その値を外すか、書かれている一節を貼ってください）';
    return ok && x.source.length >= 3;
  }
  function draw(editField) {
    var el = host();
    if (!el || !cur) return;
    var h = '<h3>生え方・葉柄の断面 <small style="font-weight:normal;">記載文に書かれているときだけ公開ページに出ます</small></h3>';
    h += ['habit', 'petiole'].map(function (f) { return f === editField ? formHtml(f) : viewHtml(f); }).join('');
    var empty = ['habit', 'petiole'].filter(function (f) { return !rowOf(f); });
    var busy = !!running[cur.c.id], names = empty.map(function (f) { return NAMES[f]; }).join('・');
    var top = cta();
    if (top) {
      top.hidden = !empty.length;
      top.innerHTML = empty.length ? '<button type="button" class="adm-btn adm-btn--solid" data-trait-act="ai"' + (busy ? ' disabled>調べています…' : '>AI で' + names + 'を調べる') + '</button>' : '';
    }
    if (empty.length) h += '<div class="adm-acts"><button type="button" class="adm-btn adm-btn--solid" data-trait-act="ai"' + (busy ? ' disabled>調べています…' : '>AI で' + names + 'を調べる') + '</button></div>'
      + '<p class="desc-text" style="margin:6px 0 0;" data-trait-ai-note role="status">' + (busy ? '記載文を探して読んでいます（1 分ほどかかります）…' : '記載文の言葉がそのまま見つかったときだけ入ります。見つからなければ空のままです。') + '</p>';
    el.innerHTML = h;
    var form = el.querySelector('[data-trait-form]');
    if (form) check(form);
  }
  async function load(c) {
    cur = { c: c, rows: [] };
    var el = host();
    if (!el) return;
    if (!window.AoTraits) { el.innerHTML = ''; return; }
    var r = await sb.from('species_traits').select('*').eq('cultivar_id', c.id);
    if (!cur || cur.c.id !== c.id) return;
    if (r.error) {
      // the table is not there yet (before the SQL runs)
      el.innerHTML = '<h3>生え方・葉柄の断面</h3><p class="desc-text">まだ使えません（' + esc(r.error.message || '') + '）</p>';
      return;
    }
    cur.rows = r.data || [];
    draw(null);
  }
  window.loadEntryTraits = load;

  document.addEventListener('input', function (e) {
    var box = e.target.closest && e.target.closest('[data-trait-form]');
    if (box) check(box);
  });
  document.addEventListener('change', function (e) {
    var box = e.target.closest && e.target.closest('[data-trait-form]');
    if (box) check(box);
  });
  document.addEventListener('click', async function (e) {
    var b = e.target.closest && e.target.closest('[data-trait-act]');
    if (!b || !cur || !host() || !(host().contains(b) || (cta() && cta().contains(b)))) return;
    var act = b.getAttribute('data-trait-act'), f = b.getAttribute('data-field');
    if (act === 'edit') return draw(f);
    if (act === 'cancel') return draw(null);
    if (act === 'clear') {
      if (!confirm(NAMES[f] + 'を消しますか？公開ページからも消えます。')) return;
      var rc = await sb.rpc('admin_clear_species_trait', { p_cultivar_id: cur.c.id, p_field: f });
      if (rc.error || !(rc.data && rc.data.success)) { toast('消せませんでした: ' + ((rc.error && rc.error.message) || (rc.data && rc.data.error) || '')); return; }
      toast('消しました');
      return load(cur.c);
    }
    if (act === 'save') {
      var box = b.closest('[data-trait-form]');
      var x = formRead(box);
      if (!check(box)) { toast(x.source.length < 3 ? '出典を書いてください' : '一節に書かれている値だけを選んでください'); return; }
      if (x.url && !/^https?:\/\/\S+$/i.test(x.url)) { toast('アドレスは https:// で始めてください'); return; }
      if (x.kind === 'specimen' && !x.url) { toast('標本のページのアドレスを入れてください'); return; }
      if (x.kind === 'specimen' && !window.AoTraits.countsOk(x.vals, x.counts)) { toast('選んだ生え方の標本の数を入れてください'); return; }
      b.disabled = true;
      var args = { p_cultivar_id: cur.c.id, p_field: x.field, p_vals: x.vals, p_quote: x.quote, p_source: x.source, p_url: x.url || null, p_source_kind: x.kind || null };
      if (x.counts) args.p_label_counts = x.counts;
      var rs = await sb.rpc('admin_set_species_trait', args);
      b.disabled = false;
      if (rs.error || !(rs.data && rs.data.success)) {
        var err = (rs.error && rs.error.message) || (rs.data && rs.data.error) || '';
        toast('保存できませんでした: ' + (err === 'quote does not say it' ? '一節に書かれていない値があります' : err));
        return;
      }
      toast('保存しました');
      return load(cur.c);
    }
    if (act === 'ai') {
      var id = cur.c.id, fromTop = !host().contains(b);
      if (running[id]) return;
      running[id] = true;
      draw(null);
      if (fromTop) { host().style.scrollMarginTop = '72px'; host().scrollIntoView({ block: 'start' }); }   // where the answer appears
      try {
        var ses = (await sb.auth.getSession()).data.session;
        var res = await fetch(SUPABASE_URL + '/functions/v1/species-traits', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'Authorization': 'Bearer ' + (ses ? ses.access_token : SUPABASE_ANON_KEY) },
          body: JSON.stringify({ cultivar_id: id })
        });
        var j = await res.json().catch(function () { return {}; });
        if (!res.ok || !j.ok) {
          toast(res.status === 404 ? 'AI の調べる仕組みがまだ反映されていません' : j.error === 'budget' ? '今月の AI の上限に達しています' : '調べられませんでした: ' + (j.error || res.status));
        } else {
          var said = [];
          (j.saved || []).forEach(function (k) { said.push(NAMES[k] + 'を入れました'); });
          (j.dropped || []).forEach(function (k) { said.push(NAMES[k] + 'は記載文で確かめられず入れていません'); });
          (j.not_found || []).forEach(function (k) { said.push(NAMES[k] + 'は記載文に見つかりませんでした'); });
          toast(said.join('。') || '変わりませんでした');
        }
      } catch (err) {
        toast('調べられませんでした: ' + (err && err.message ? err.message : err));
      }
      delete running[id];
      if (cur && cur.c.id === id) return load(cur.c);   // another entry may be open by now
    }
  });
})();
