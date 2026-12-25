/* Admin: what shows while the page loads (Yuta 12-22 「adminの読み込み中に前のデザインが表示される」).
   admin-main.js, the first of the page's scripts, used to show the panel, and admin-shell.js, the last, turned it
   into the new layout, so the old side menu (and before it the code and login boxes) were seen in between.
   Now 「読み込み中…」 stands until the new layout is there (the rules are in the <style> of admin.html):
   - adm-boot: this browser passed the code before; the code and login boxes stay away until the session is known.
   - #admin-app is not visible before adm-shell (admin-shell.js ran). adm-late, once every file has loaded or failed,
     shows it anyway: if admin-shell.js did not arrive, the old menu still works. */
(function () {
  'use strict';
  var root = document.documentElement;
  // inside another site's frame the page stays hidden, so nobody can lay it under their own buttons (12-26)
  if (window.top !== window.self) { root.style.setProperty('display', 'none', 'important'); return; }
  var passed = false;
  try { passed = sessionStorage.getItem('admin_gate_passed') === 'true'; } catch (e) { /* storage off: the code box shows */ }
  if (passed) root.classList.add('adm-boot');
  window.admBootDone = function () { root.classList.remove('adm-boot'); };
  window.addEventListener('load', function () {
    root.classList.add('adm-late');
    if (window._adminUser) window.admBootDone();
    else setTimeout(window.admBootDone, 8000);   // the session check got no answer: the login box
  });
})();
