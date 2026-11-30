/* Runs before first paint (tiny, blocking, in <head>). Decides once whether this visitor gets the
   scroll-built hero: only when motion is allowed. Setting the class here means the hero is laid
   out for it from the first frame, so nothing jumps later. */
(function () {
  try { if (!window.matchMedia('(prefers-reduced-motion: reduce)').matches) document.documentElement.className += ' hp-live'; } catch (e) {}
})();
