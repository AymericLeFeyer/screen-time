// Applique le thème avant le premier rendu (évite un flash de la mauvaise couleur).
(function () {
  try {
    var p = localStorage.getItem('screen-time-theme') || 'system';
    var dark = p === 'dark' || (p !== 'light' && matchMedia('(prefers-color-scheme: dark)').matches);
    document.documentElement.dataset.theme = dark ? 'dark' : 'light';
    var m = document.querySelector('meta[name="theme-color"]');
    if (m) m.setAttribute('content', dark ? '#05080d' : '#eef3f7');
  } catch (e) { document.documentElement.dataset.theme = 'dark'; }
})();
