/* Admin: 原種の「名前の意味」 on the entry page (2026-12-24, owner: 「進めて」).
   For a new species the AI (name-meaning function) leaves a draft here; visitors see it only after 「公開する」. The owner
   opens the sources, compares the words, corrects or publishes. One already on the site can be corrected or taken back.
   The site's file is written at the next deploy (within about 30 minutes, scripts/build-name-meanings.js).
   Uses admin.html globals: sb, toast, escapeHtml, SUPABASE_URL, SUPABASE_ANON_KEY. */
(function () {
  'use strict';
  var cur = null;       // { c, row }
  var running = {};     // entry id → true while the AI looks
  var MAX = 4;
  var goHere = false;   // the entry was opened from やること for this part
  function esc(s) { return escapeHtml(String(s == null ? '' : s)); }
  function host() { return document.getElementById('entry-meaning'); }

  function sourcesHtml(src) {
    return (src || []).map(function (s) {
      return '<p style="margin:6px 0 0;font-style:italic;">“' + esc(s.q) + '”</p><p class="desc-text" style="margin:2px 0 0;">' + esc(s.t)
        + (/^https?:\/\//i.test(s.u || '') ? ' · <a href="' + esc(s.u) + '" target="_blank" rel="noopener">原文を開く ↗</a>' : '') + '</p>';
    }).join('');
  }
  function viewHtml() {
    var r = cur.row, live = r.status === 'approved';
    return '<div class="stat-card" style="font-size:var(--font-size-sm);">'
      + '<p style="margin:0;"><b>' + (live ? '来た人に見えています' : '下書き（来た人には出ていません）') + '</b> <span class="desc-text">'
      + (r.filled_by === 'ai' ? 'AI が調べた文' : '管理者が書いた文') + (/理由(は(確かめられていません|書かれていません)|を書いていません)/.test(r.ja) ? '・名付けた理由は未確認' : '') + '</span></p>'
      + '<p style="margin:6px 0 0;">' + esc(r.ja) + '</p><p class="desc-text" style="margin:4px 0 0;">' + esc(r.en) + '</p>' + sourcesHtml(r.src)
      + (live ? '' : '<p class="desc-text" style="margin:8px 0 0;">公開する前に「原文を開く」で原文を読み、日本語の文が原文に書いてあることだけを言っているか確かめてください。</p>')
      + '<div class="adm-acts" style="margin-top:8px;">' + (live ? '' : '<button type="button" class="adm-btn adm-btn--solid" data-mean-act="publish">公開する</button>')
      + '<button type="button" class="adm-btn" data-mean-act="edit">直す</button>'
      + (live ? '<button type="button" class="adm-btn" data-mean-act="hide">下書きに戻す</button>' : '')
      + '<button type="button" class="adm-btn adm-btn--danger" data-mean-act="clear">消す</button></div></div>';
  }
  function emptyHtml() {
    var busy = !!running[cur.c.id];
    return '<div class="stat-card" style="font-size:var(--font-size-sm);"><p class="desc-text" style="margin:0;" role="status">'
      + (busy ? '辞書と記載文を探して読んでいます（1〜2 分ほどかかります）…' : 'まだありません（公開ページには何も出ません）。AI が見つけたものは下書きとして入り、「公開する」を押すまで出ません。') + '</p>'
      + '<div class="adm-acts" style="margin-top:8px;"><button type="button" class="adm-btn adm-btn--solid" data-mean-act="ai"' + (busy ? ' disabled>調べています…' : '>AI で名前の意味を調べる') + '</button>'
      + '<button type="button" class="adm-btn" data-mean-act="edit"' + (busy ? ' disabled' : '') + '>自分で書く</button></div></div>';
  }
  function formHtml() {
    var r = cur.row || { src: [] }, h = '<div class="stat-card" data-mean-form style="font-size:var(--font-size-sm);">';
    h += '<label class="desc-text">日本語（「。」で終わる文。理由を書いた原文がなければ「名付けた理由は確かめられていません。」と添える）</label><textarea class="form-input" rows="4" maxlength="500" data-mean-in="ja">' + esc(r.ja || '') + '</textarea>';
    h += '<label class="desc-text">英語（同じ内容）</label><textarea class="form-input" rows="4" maxlength="900" data-mean-in="en">' + esc(r.en || '') + '</textarea>';
    for (var i = 0; i < Math.min(MAX, Math.max(2, (r.src || []).length + 1)); i++) {
      var s = (r.src || [])[i] || {};
      h += '<fieldset data-mean-src style="border:0;padding:0;margin:10px 0 0;"><legend class="desc-text"><b>出典 ' + (i + 1) + '</b>' + (i ? '（任意）' : '') + '</legend>'
        + '<label class="desc-text">原文の一節（そのまま、短く）</label><textarea class="form-input" rows="2" maxlength="300" data-mean-in="q">' + esc(s.q || '') + '</textarea>'
        + '<label class="desc-text">文献（著者 年, 雑誌 巻: ページ）</label><input class="form-input" maxlength="300" data-mean-in="t" value="' + esc(s.t || '') + '">'
        + '<label class="desc-text">ページのアドレス</label><input class="form-input" data-mean-in="u" placeholder="https://…" value="' + esc(s.u || '') + '"></fieldset>';
    }
    return h + '<div class="adm-acts" style="margin-top:10px;"><button type="button" class="adm-btn adm-btn--solid" data-mean-act="save-live">保存して公開する</button>'
      + '<button type="button" class="adm-btn" data-mean-act="save-draft">下書きのまま保存</button><button type="button" class="adm-btn" data-mean-act="cancel">やめる</button></div></div>';
  }
  function draw(edit) {
    var el = host();
    if (!el || !cur) return;
    el.innerHTML = '<h3>名前の意味 <small style="font-weight:normal;">原種のページの名札のいちばん上に出ます</small></h3>' + (edit ? formHtml() : cur.row ? viewHtml() : emptyHtml());
  }
  // what is wrong with a text, in words; '' when it can be kept
  function problem(x) {
    if (x.ja.length < 5 || !/。$/.test(x.ja)) return '日本語の文を「。」で終わる形で書いてください';
    if (x.en.length < 5 || /[ぁ-んァ-ヶ一-龠]/.test(x.en)) return '英語の文を英語だけで書いてください';
    if (!x.src.length) return '出典を 1 つ以上書いてください';
    for (var i = 0; i < x.src.length; i++) {
      var s = x.src[i];
      if (s.q.length < 4 || s.t.length < 3) return '出典 ' + (i + 1) + ': 原文の一節と文献の両方を書いてください';
      if (!/^https?:\/\/\S+$/i.test(s.u)) return '出典 ' + (i + 1) + ': アドレスは https:// で始めてください';
    }
    return '';
  }
  function formRead(box) {
    function v(el, k) { var x = el.querySelector('[data-mean-in="' + k + '"]'); return x ? x.value.replace(/\s+/g, ' ').trim() : ''; }
    return { ja: v(box, 'ja'), en: v(box, 'en'), src: Array.prototype.map.call(box.querySelectorAll('[data-mean-src]'), function (f) { return { q: v(f, 'q'), t: v(f, 't'), u: v(f, 'u') }; })
      .filter(function (s) { return s.q || s.t || s.u; }) };
  }
  async function load(c) {
    cur = { c: c, row: null };
    var el = host();
    if (!el) return;
    var r = await sb.from('name_meanings').select('*').eq('cultivar_id', c.id).maybeSingle();
    if (!cur || cur.c.id !== c.id) return;
    if (r.error) { el.innerHTML = '<h3>名前の意味</h3><p class="desc-text">まだ使えません（' + esc(r.error.message || '') + '）</p>'; return; }
    cur.row = r.data || null;
    draw(false);
    if (goHere) { goHere = false; el.style.scrollMarginTop = '72px'; el.scrollIntoView({ block: 'start' }); }
  }
  window.loadEntryMeaning = load;
  document.addEventListener('click', function (e) { if (e.target.closest && e.target.closest('[data-entry-part="entry-meaning"]')) goHere = true; }, true);

  async function save(x, approve, done) {
    var c = cur.c;
    var r = await sb.rpc('admin_set_name_meaning', { p_cultivar_id: c.id, p_ja: x.ja, p_en: x.en, p_src: x.src, p_approve: approve });
    if (r.error || !(r.data && r.data.success)) { toast('保存できませんでした: ' + ((r.error && r.error.message) || (r.data && r.data.error) || '')); return false; }
    toast(done);
    if (window.refreshInbox) window.refreshInbox();
    if (cur && cur.c.id === c.id) await load(c);   // another entry may be open by now
    return true;
  }
  document.addEventListener('click', async function (e) {
    var b = e.target.closest && e.target.closest('[data-mean-act]');
    if (!b || !cur || !host() || !host().contains(b)) return;
    var act = b.getAttribute('data-mean-act'), r = cur.row, c = cur.c;
    var SOON = '公開しました（30 分ほどでサイトに出ます）';
    if (act === 'edit') return draw(true);
    if (act === 'cancel') return draw(false);
    if (act === 'publish') { b.disabled = true; if (!(await save(r, true, SOON))) b.disabled = false; return; }
    if (act === 'hide') { if (confirm('下書きに戻しますか？30 分ほどで公開ページから消えます。')) await save(r, false, '下書きに戻しました'); return; }
    if (act === 'clear') {
      if (!confirm('名前の意味を消しますか？元には戻せません。' + (r.status === 'approved' ? '公開ページからも消えます。' : ''))) return;
      var rc = await sb.rpc('admin_clear_name_meaning', { p_cultivar_id: c.id });
      if (rc.error || !(rc.data && rc.data.success)) { toast('消せませんでした: ' + ((rc.error && rc.error.message) || (rc.data && rc.data.error) || '')); return; }
      toast('消しました');
      if (window.refreshInbox) window.refreshInbox();
      if (cur && cur.c.id === c.id) return load(c);
      return;
    }
    if (act === 'save-live' || act === 'save-draft') {
      var x = formRead(b.closest('[data-mean-form]')), bad = problem(x);
      if (bad) { toast(bad); return; }
      b.disabled = true;
      if (!(await save(x, act === 'save-live', act === 'save-live' ? SOON : '下書きを保存しました'))) b.disabled = false;
      return;
    }
    if (act === 'ai') {
      if (running[c.id]) return;
      running[c.id] = true;
      draw(false);
      try {
        var ses = (await sb.auth.getSession()).data.session;
        var res = await fetch(SUPABASE_URL + '/functions/v1/name-meaning', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'Authorization': 'Bearer ' + (ses ? ses.access_token : SUPABASE_ANON_KEY) },
          body: JSON.stringify({ cultivar_id: c.id })
        });
        var j = await res.json().catch(function () { return {}; });
        if (!res.ok || !j.ok) toast(res.status === 404 ? 'AI の調べる仕組みがまだ反映されていません' : j.error === 'budget' ? '今月の AI の上限に達しています' : '調べられませんでした: ' + (j.error || res.status));
        else toast(j.saved ? '下書きが入りました。原文を確かめてから公開してください' : j.note === 'not confirmed' ? 'AI の答えは原文で確かめられず、入れていません' : j.note === 'there is one already' ? 'もう入っています' : '見つかりませんでした');
      } catch (err) {
        toast('調べられませんでした: ' + (err && err.message ? err.message : err));
      }
      delete running[c.id];
      if (window.refreshInbox) window.refreshInbox();
      if (cur && cur.c.id === c.id) return load(c);
    }
  });
})();
