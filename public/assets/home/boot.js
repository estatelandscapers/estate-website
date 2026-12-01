/* Runs before first paint (tiny, blocking, in <head>). Decides once whether this visitor gets the
   scroll-built hero: only when motion is allowed. Setting the class here means the hero is laid
   out for it from the first frame, so nothing jumps later. */
(function () {
  // wide screens: the scroll-built film (hp-live). Phones: a short film that plays by itself (hp-reel).
  try {
    if (!window.matchMedia('(prefers-reduced-motion: reduce)').matches)
      document.documentElement.className += window.matchMedia('(max-width: 860px)').matches ? ' hp-reel' : ' hp-live';
  } catch (e) {}
})();
