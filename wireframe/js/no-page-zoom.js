/* 12-22 (Yuta 「画像を押した後に拡大できるようにして欲しいが、ページ自体は拡大しないようにして欲しい。全てのページです」):
   the page itself does not zoom on any page. Android and other browsers keep to the viewport (user-scalable=no) and
   to touch-action on html (the CSS); Safari on iPhone and iPad ignores both for two fingers, so its own pinch event
   is stopped here. A photo opened by a press zooms in its own view (app-core.js aoPinch, archive.js), which works
   from the touch events and is not stopped by this. A text field does not zoom the page when it is tapped either
   (maximum-scale=1 in the viewport). */
(function () {
  var stop = function (e) { e.preventDefault(); };
  ['gesturestart', 'gesturechange', 'gestureend'].forEach(function (n) { document.addEventListener(n, stop, { passive: false }); });
})();
