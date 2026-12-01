/* Runs before first paint (tiny, blocking, in <head>). Every visitor gets the same hero: the build
   as a short film with captions (hp-reel). With Reduce Motion on, the film waits for a tap instead of
   playing by itself (hp-calm). Set here so the hero is laid out right from the first frame. */
(function () {
  try {
    var c = ' hp-reel';
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) c += ' hp-calm';
    document.documentElement.className += c;
  } catch (e) { document.documentElement.className += ' hp-reel'; }
})();
