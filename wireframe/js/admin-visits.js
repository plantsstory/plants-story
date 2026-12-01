/* Admin: アクセス数 (owner 2026-12-01). How many people opened the site each Japan-time day, logged in or not.
   人数 = different visitors that day (a logged-in account counts once; a browser that is not logged in counts once),
   表示 = pages opened. Counted by record_visit() (migration 20261201120000_visit_counts.sql), read from visit_daily.
   No IP or account is kept. Admin visits are not counted. Uses admin.html globals: sb, escapeHtml. */
(function () {
  'use strict';
  function esc(s) { return escapeHtml(String(s == null ? '' : s)); }
  function jstDay(offset) { return new Date(Date.now() + 9 * 3600 * 1000 - (offset || 0) * 86400 * 1000).toISOString().slice(0, 10); }
  var WD = ['日', '月', '火', '水', '木', '金', '土'];
  function label(d) {
    var p = d.split('-');
    var w = new Date(Date.UTC(+p[0], +p[1] - 1, +p[2])).getUTCDay();
    return (+p[1]) + '/' + (+p[2]) + '（' + WD[w] + '）';
  }
  function n(x) { return Number(x || 0).toLocaleString('ja-JP'); }

  window.loadVisits = async function () {
    var root = document.getElementById('visits-root');
    if (!root) return;
    var days = Number((document.getElementById('visits-range') || {}).value || 30);
    root.innerHTML = '<p class="desc-text">読み込み中...</p>';
    var from = jstDay(days - 1);
    var r = await sb.from('visit_daily').select('day, logged_in, visitors, views').gte('day', from).order('day', { ascending: false });
    if (r.error) {
      root.innerHTML = '<p class="desc-text">読み込めませんでした（' + esc(r.error.message) + '）</p>';
      return;
    }
    var by = {};
    (r.data || []).forEach(function (x) {
      var o = by[x.day] || (by[x.day] = { inV: 0, inP: 0, outV: 0, outP: 0 });
      if (x.logged_in) { o.inV = x.visitors; o.inP = x.views; } else { o.outV = x.visitors; o.outP = x.views; }
    });
    var list = [];
    for (var i = 0; i < days; i++) {
      var d = jstDay(i);
      list.push({ day: d, v: by[d] || { inV: 0, inP: 0, outV: 0, outP: 0 } });
    }
    var first = (r.data || []).length ? (r.data || []).reduce(function (m, x) { return x.day < m ? x.day : m; }, '9999') : null;
    if (first) list = list.filter(function (x) { return x.day >= first; });

    var tot = { inV: 0, inP: 0, outV: 0, outP: 0 };
    list.forEach(function (x) { tot.inV += x.v.inV; tot.inP += x.v.inP; tot.outV += x.v.outV; tot.outP += x.v.outP; });
    var nd = list.length || 1;
    var today = list[0] && list[0].day === jstDay(0) ? list[0].v : { inV: 0, inP: 0, outV: 0, outP: 0 };

    var html = '<div class="stat-grid">'
      + '<div class="stat-card"><div class="stat-value">' + n(today.inV) + '</div><div class="stat-label">今日のログインした人</div></div>'
      + '<div class="stat-card"><div class="stat-value">' + n(today.outV) + '</div><div class="stat-label">今日のログインしていない人</div></div>'
      + '<div class="stat-card"><div class="stat-value">' + n(Math.round(tot.inV / nd)) + '</div><div class="stat-label">ログインした人（1日平均）</div></div>'
      + '<div class="stat-card"><div class="stat-value">' + n(Math.round(tot.outV / nd)) + '</div><div class="stat-label">ログインしていない人（1日平均）</div></div>'
      + '</div>';

    if (!first) {
      root.innerHTML = html + '<p class="desc-text mt-md">まだ記録がありません。数え始めた日から、ここに日ごとの数が出ます。</p>';
      return;
    }

    // bars: people per day, oldest on the left; logged in at the bottom
    var max = 1;
    list.forEach(function (x) { max = Math.max(max, x.v.inV + x.v.outV); });
    var bars = list.slice().reverse().map(function (x) {
      var hin = Math.round(x.v.inV / max * 100), hout = Math.round(x.v.outV / max * 100);
      var title = label(x.day) + ' ログイン ' + x.v.inV + '人・未ログイン ' + x.v.outV + '人';
      return '<div class="vis-col" title="' + esc(title) + '">'
        + '<div class="vis-stack"><div class="vis-out" style="height:' + hout + '%"></div><div class="vis-in" style="height:' + hin + '%"></div></div>'
        + '</div>';
    }).join('');
    var oldest = list[list.length - 1].day, newest = list[0].day;
    html += '<div class="stat-card mt-md">'
      + '<div class="vis-legend"><span><i class="vis-key vis-in"></i>ログインした人</span><span><i class="vis-key vis-out"></i>ログインしていない人</span><span class="vis-max">最大 ' + n(max) + ' 人</span></div>'
      + '<div class="vis-chart">' + bars + '</div>'
      + '<div class="vis-axis"><span>' + esc(label(oldest)) + '</span><span>' + esc(label(newest)) + '</span></div>'
      + '</div>';

    html += '<div class="no-m-cards mt-md" style="overflow-x:auto;"><table class="data-table vis-table">'
      + '<thead><tr><th>日付</th><th>ログイン</th><th>未ログイン</th><th>合計</th></tr></thead><tbody>'
      + list.map(function (x) {
        var v = x.v;
        return '<tr><td>' + esc(label(x.day)) + '</td>'
          + '<td>' + n(v.inV) + '人<span class="vis-sub">' + n(v.inP) + '回</span></td>'
          + '<td>' + n(v.outV) + '人<span class="vis-sub">' + n(v.outP) + '回</span></td>'
          + '<td><strong>' + n(v.inV + v.outV) + '人</strong><span class="vis-sub">' + n(v.inP + v.outP) + '回</span></td></tr>';
      }).join('')
      + '</tbody><tfoot><tr><td>期間の延べ</td>'
      + '<td>' + n(tot.inV) + '人<span class="vis-sub">' + n(tot.inP) + '回</span></td>'
      + '<td>' + n(tot.outV) + '人<span class="vis-sub">' + n(tot.outP) + '回</span></td>'
      + '<td><strong>' + n(tot.inV + tot.outV) + '人</strong><span class="vis-sub">' + n(tot.inP + tot.outP) + '回</span></td></tr></tfoot>'
      + '</table></div>';
    root.innerHTML = html;
  };

  document.addEventListener('change', function (e) {
    if (e.target && e.target.id === 'visits-range') window.loadVisits();
  });
  document.addEventListener('click', function (e) {
    if (e.target && e.target.id === 'btn-refresh-visits') window.loadVisits();
  });
})();
