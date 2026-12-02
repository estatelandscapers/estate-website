/* Site-wide motion (inner pages), in the same GSAP language as the homepage.
   Rules: only content below the fold animates, so nothing that is already on screen hides or
   flashes; everything ends in its normal state (clearProps), so if this file never runs the page
   is simply static; Reduce Motion gets no motion at all. */
(function () {
  if (window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  // GSAP is fetched after the page has loaded (as on the homepage), so it never slows the first paint.
  function load(src, cb) { var s = document.createElement('script'); s.src = src; s.async = true; s.onload = cb; document.head.appendChild(s); }
  function start() { load('/assets/home/gsap.min.js', function () { load('/assets/home/ScrollTrigger.min.js', run); }); }
  if (document.readyState === 'complete') start(); else window.addEventListener('load', start);
function run() {
  var d = document, root = d.documentElement;
  if (!window.gsap || !window.ScrollTrigger) return;
  var g = window.gsap, ST = window.ScrollTrigger;
  g.registerPlugin(ST);
  root.classList.add('gs');
  var EASE = 'power3.out';
  var fine = window.matchMedia && matchMedia('(pointer: fine)').matches;
  var vh = window.innerHeight;
  var skip = function (el) { return el.closest('.mega, .est, .est-app, .hd, form'); };
  var below = function (el) { return el.getBoundingClientRect().top > vh * 0.92; };
  var all = function (sel) { return [].filter.call(d.querySelectorAll(sel), function (el) { return !skip(el); }); };

  /* 1. Hero photo drifts slightly slower than the page. */
  var heroImg = d.querySelector('.hero .plate img, .hero .plate video');
  if (heroImg) {
    g.to(heroImg, { yPercent: 6, ease: 'none', scrollTrigger: { trigger: '.hero', start: 'top top', end: 'bottom top', scrub: true } });
  }

  /* 2. Section headings: label, heading and intro rise in together. */
  all('.band .shell, .cta .shell').forEach(function (sh) {
    var head = [].filter.call(sh.children, function (c) { return c.matches('.eyebrow, h2, .sub'); });
    if (!head.length || !below(head[0])) return;
    g.from(head, { y: 28, opacity: 0, duration: 0.9, ease: EASE, stagger: 0.08, clearProps: 'transform,opacity',
      scrollTrigger: { trigger: head[0], start: 'top 88%', once: true } });
  });

  /* 3. Cards, steps, questions and rows arrive in a short stagger, a group at a time. */
  var items = all('.card, .steps li, .faq li, .bespoke, .tierwrap, .g2 > div:not(.plate), .chips .chip, .facts > div').filter(below);
  if (items.length) {
    g.set(items, { y: 36, opacity: 0 });
    ST.batch(items, { start: 'top 90%', once: true, interval: 0.12, batchMax: 6,
      onEnter: function (batch) { g.to(batch, { y: 0, opacity: 1, duration: 0.85, ease: EASE, stagger: 0.09, overwrite: true, clearProps: 'transform,opacity' }); } });
  }

  /* 4. Photos inside cards and galleries: the frame opens and the picture settles. */
  all('.card .plate img, .g2 > .plate img, .tpgrid img, .gallery img').forEach(function (img) {
    var frame = img.closest('.plate') || img.parentElement;
    if (!below(frame)) return;
    g.fromTo(img, { scale: 1.14 }, { scale: 1, duration: 1.3, ease: 'power2.out', clearProps: 'transform',
      scrollTrigger: { trigger: frame, start: 'top 90%', once: true } });
  });

  /* 5. Larger standalone photos drift gently with the scroll. */
  all('.g2 > .plate, .band .shell > .plate').forEach(function (frame) {
    var img = frame.querySelector('img'); if (!img) return;
    g.set(img, { scale: 1.08 });
    g.fromTo(img, { yPercent: -4 }, { yPercent: 4, ease: 'none', scrollTrigger: { trigger: frame, start: 'top bottom', end: 'bottom top', scrub: true } });
  });

  /* 6. Credentials strip: figures count up once ("300+", "20+ lm"). Licence numbers stay as they are. */
  all('.creds b').forEach(function (b) {
    var m = b.textContent.trim().match(/^(\d{2,4})(\+.*)$/); if (!m) return;
    var end = +m[1], o = { n: Math.round(end * 0.4) };
    g.to(o, { n: end, duration: 1.4, ease: 'power2.out', scrollTrigger: { trigger: b, start: 'top 95%', once: true },
      onUpdate: function () { b.textContent = Math.round(o.n) + m[2]; } });
  });

  /* 7. Tier tables: rows fill in from the top. */
  all('.tiers tbody tr').forEach(function (tr) {
    if (!below(tr)) return;
    g.from(tr, { opacity: 0, x: -12, duration: 0.6, ease: EASE, clearProps: 'transform,opacity',
      scrollTrigger: { trigger: tr, start: 'top 94%', once: true } });
  });

  /* 8. Header gains a soft shadow once the page moves. */
  var hd = d.querySelector('.hd');
  if (hd) ST.create({ start: 8, end: 'max', onToggle: function (s) { hd.classList.toggle('hd-moved', s.isActive); } });

  /* 9. Buttons lean towards the pointer (mouse and trackpad only). */
  if (fine) all('.btn').forEach(function (btn) {
    var x = g.quickTo(btn, 'x', { duration: 0.4, ease: 'power3' }), y = g.quickTo(btn, 'y', { duration: 0.4, ease: 'power3' });
    btn.addEventListener('mousemove', function (e) {
      var r = btn.getBoundingClientRect();
      x((e.clientX - r.left - r.width / 2) * 0.18); y((e.clientY - r.top - r.height / 2) * 0.28);
    });
    btn.addEventListener('mouseleave', function () { x(0); y(0); });
  });

  // Pages that change height after loading (the estimator, galleries) are re-measured, and
  // anything still waiting to animate once it is on screen is simply shown: nothing can stay hidden.
  if ('ResizeObserver' in window) {
    var t = 0, lastH = d.body.offsetHeight;
    new ResizeObserver(function () { var h = d.body.offsetHeight; if (Math.abs(h - lastH) < 40) return; lastH = h; clearTimeout(t); t = setTimeout(function () { ST.refresh(); }, 200); }).observe(d.body);
  }
  function rescue() {
    var h = window.innerHeight;
    [].forEach.call(d.querySelectorAll('main *'), function (el) {
      if (el.style.opacity === '' || +el.style.opacity >= 1 || skip(el)) return;
      var r = el.getBoundingClientRect(); if (r.top < h && r.bottom > 0 && !g.isTweening(el)) g.to(el, { opacity: 1, y: 0, x: 0, duration: 0.5, ease: EASE, clearProps: 'transform,opacity' });
    });
  }
  ST.addEventListener('scrollEnd', rescue);
  ST.refresh();
}
})();
