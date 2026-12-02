/* Site-wide motion (inner pages), in the same GSAP language as the homepage.
   Rules: only content below the fold animates, so nothing that is already on screen hides or
   flashes (the hero has its own CSS opening, see site.css); everything ends in its normal state,
   so if this file never runs the page is simply static; Reduce Motion gets no motion at all. */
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
  var EASE = 'power4.out', SOFT = 'power3.out';
  var fine = window.matchMedia && matchMedia('(hover: hover) and (pointer: fine)').matches;
  var phone = window.innerWidth < 761;
  var vh = window.innerHeight;
  var skip = function (el) { return el.closest('.mega, .est, .est-app, .hd, form'); };
  var below = function (el) { return el.getBoundingClientRect().top > vh * 0.92; };
  var all = function (sel) { return [].filter.call(d.querySelectorAll(sel), function (el) { return !skip(el); }); };
  var once = function (trigger, start) { return { trigger: trigger, start: start || 'top 86%', once: true }; };

  // Words: wrap each word of a heading in its own masked line, keeping links, emphasis and spacing.
  function words(el) {
    if (el.dataset.split) return [].slice.call(el.querySelectorAll('.w > span'));
    el.dataset.split = '1';
    (function walk(node) {
      [].slice.call(node.childNodes).forEach(function (n) {
        if (n.nodeType === 3) {
          var parts = n.textContent.split(/(\s+)/), frag = d.createDocumentFragment();
          parts.forEach(function (p) {
            if (!p) return;
            if (/^\s+$/.test(p)) { frag.appendChild(d.createTextNode(p)); return; }
            var w = d.createElement('span'), i = d.createElement('span');
            w.className = 'w'; i.textContent = p; w.appendChild(i); frag.appendChild(w);
          });
          n.parentNode.replaceChild(frag, n);
        } else if (n.nodeType === 1 && n.tagName !== 'BR') walk(n);
      });
    })(el);
    return [].slice.call(el.querySelectorAll('.w > span'));
  }

  /* 1. Hero photo drifts slower than the page and zooms out a touch as you leave it. */
  var heroImg = d.querySelector('.hero .plate img, .hero .plate video');
  if (heroImg) g.fromTo(heroImg, { yPercent: 0, scale: 1 }, { yPercent: 10, scale: 1.06, ease: 'none',
    scrollTrigger: { trigger: '.hero', start: 'top top', end: 'bottom top', scrub: true } });
  var heroText = d.querySelector('.hero .shell > div:first-child');
  if (heroText && !phone) g.to(heroText, { yPercent: -12, opacity: 0.35, ease: 'none',
    scrollTrigger: { trigger: '.hero', start: 'top top', end: 'bottom top', scrub: true } });

  /* 2. Section headings: the label's rule draws, the heading rises word by word, the intro follows. */
  all('.band .shell, .cta .shell').forEach(function (sh) {
    var kids = [].filter.call(sh.children, function (c) { return c.matches('.eyebrow, h2, .sub, p'); }).slice(0, 3);
    var h2 = kids.filter(function (c) { return c.tagName === 'H2'; })[0];
    if (!h2 || !below(h2)) return;
    var tl = g.timeline({ scrollTrigger: once(h2, 'top 88%') });
    var eb = kids.filter(function (c) { return c.classList.contains('eyebrow'); })[0];
    if (eb) {
      g.set(eb, { opacity: 0, y: 14 }); if (eb.closest('.band')) g.set(eb, { '--ln': 0 });
      tl.to(eb, { opacity: 1, y: 0, duration: 0.6, ease: SOFT, clearProps: 'opacity,transform' }, 0)
        .to(eb, { '--ln': 1, duration: 0.8, ease: 'power2.inOut' }, 0.05);
    }
    var ws = words(h2);
    g.set(ws, { yPercent: 115 });
    tl.to(ws, { yPercent: 0, duration: 1.05, ease: EASE, stagger: { each: 0.035, from: 'start' }, clearProps: 'transform' }, 0.08);
    kids.filter(function (c) { return c !== eb && c !== h2; }).forEach(function (p, i) {
      g.set(p, { opacity: 0, y: 24 });
      tl.to(p, { opacity: 1, y: 0, duration: 0.9, ease: SOFT, clearProps: 'opacity,transform' }, 0.35 + i * 0.1);
    });
  });

  /* 3. Cards, steps, questions and rows arrive in a stagger, tipping up out of the page. */
  /* 3a. Numbered steps always arrive in number order, 1 to the last, as one sequence per list
     (row by row they could show step 7 before 4 to 6). On one-column phones each step comes in as it is reached. */
  all('.steps').forEach(function (list) {
    var lis = [].slice.call(list.children).filter(below); if (!lis.length) return;
    g.set(lis, { y: 48, opacity: 0, rotationX: phone ? 0 : 7, transformPerspective: 1100, transformOrigin: '50% 0%', '--ln': 0 });
    var oneCol = lis.length > 1 && Math.abs(lis[1].getBoundingClientRect().top - lis[0].getBoundingClientRect().top) > 4;
    function show(els, d) {
      g.to(els, { y: 0, opacity: 1, rotationX: 0, duration: 0.9, ease: EASE, stagger: 0.12, delay: d || 0, clearProps: 'transform,opacity' });
      g.to(els, { '--ln': 1, duration: 0.9, ease: 'power3.inOut', stagger: 0.12, delay: (d || 0) + 0.1 });
    }
    if (oneCol) lis.forEach(function (li) { ST.create({ trigger: li, start: 'top 92%', once: true, onEnter: function () { show([li]); } }); });
    else ST.create({ trigger: list, start: 'top 85%', once: true, onEnter: function () { show(lis); } });
  });
  var items = all('.card, .faq li, .bespoke, .tierwrap, .g2 > div:not(.plate), .chips .chip, .facts > div, .gate > div, .review, .cmpcard, .statstrip li').filter(below);
  if (items.length) {
    g.set(items, { y: 64, opacity: 0, rotationX: phone ? 0 : 7, transformPerspective: 1100, transformOrigin: '50% 0%' });
    items.forEach(function (el) { if (el.matches('.faq li')) g.set(el, { '--ln': 0 }); });
    ST.batch(items, { start: 'top 90%', once: true, interval: 0.1, batchMax: 6,
      onEnter: function (batch) {
        g.to(batch, { y: 0, opacity: 1, rotationX: 0, duration: 1.1, ease: EASE, stagger: 0.1, overwrite: true, clearProps: 'transform,opacity' });
        var lines = batch.filter(function (el) { return el.matches('.faq li'); });
        if (lines.length) g.to(lines, { '--ln': 1, duration: 1.1, ease: 'power3.inOut', stagger: 0.12, delay: 0.1 });
      } });
  }

  /* 4. Photos in cards and galleries: the frame opens upwards while the picture settles. */
  all('.card .plate, .tpgrid .plate, .gallery .plate').forEach(function (frame) {
    var img = frame.querySelector('img'); if (!img || !below(frame)) return;
    var tl = g.timeline({ scrollTrigger: once(frame, 'top 90%') });
    tl.fromTo(frame, { clipPath: 'inset(100% 0% 0% 0%)' }, { clipPath: 'inset(0% 0% 0% 0%)', duration: 1.15, ease: 'power3.inOut', clearProps: 'clipPath' }, 0.15)
      .fromTo(img, { scale: 1.3 }, { scale: 1, duration: 1.6, ease: 'power2.out', clearProps: 'transform' }, 0.15);
  });

  /* 5. Larger standalone photos open from the side, then drift with the scroll. */
  all('.g2 > .plate, .band .shell > .plate').forEach(function (frame, i) {
    var img = frame.querySelector('img'); if (!img) return;
    if (below(frame)) g.fromTo(frame, { clipPath: i % 2 ? 'inset(0% 0% 0% 100%)' : 'inset(0% 100% 0% 0%)' },
      { clipPath: 'inset(0% 0% 0% 0%)', duration: 1.4, ease: 'power4.inOut', clearProps: 'clipPath', scrollTrigger: once(frame, 'top 85%') });
    g.set(img, { scale: 1.12 });
    g.fromTo(img, { yPercent: -6 }, { yPercent: 6, ease: 'none', scrollTrigger: { trigger: frame, start: 'top bottom', end: 'bottom top', scrub: true } });
  });

  /* 6. Credentials and figures count up once ("300+", "20+ lm"). Licence numbers stay as they are. */
  all('.creds b, .statstrip b').forEach(function (b) {
    var m = b.textContent.trim().match(/^(\d{2,4})(\+.*)$/); if (!m) return;
    var end = +m[1], o = { n: Math.round(end * 0.3) };
    g.to(o, { n: end, duration: 1.8, ease: 'power3.out', scrollTrigger: { trigger: b, start: 'top 95%', once: true },
      onUpdate: function () { b.textContent = Math.round(o.n) + m[2]; } });
  });

  /* 7. Tier tables: rows fill in from the left, one after another. */
  all('.tierwrap').forEach(function (w) {
    var rows = [].filter.call(w.querySelectorAll('.tiers tbody tr'), below); if (!rows.length) return;
    g.set(rows, { opacity: 0, x: phone ? 0 : -24, y: phone ? 24 : 0 });
    g.to(rows, { opacity: 1, x: 0, y: 0, duration: 0.8, ease: SOFT, stagger: 0.08, clearProps: 'transform,opacity', scrollTrigger: once(rows[0], 'top 92%') });
  });
  // swipeable product cards on phones: each card slides in from the right
  all('.cmpcards').forEach(function (row) {
    if (!below(row)) return;
    g.from(row.children, { x: 80, opacity: 0, duration: 1, ease: EASE, stagger: 0.08, clearProps: 'transform,opacity', scrollTrigger: once(row, 'top 88%') });
  });

  /* 8. Header: soft shadow once the page moves, and a blue line that fills as you read. */
  var hd = d.querySelector('.hd');
  if (hd) {
    ST.create({ start: 8, end: 'max', onToggle: function (s) { hd.classList.toggle('hd-moved', s.isActive); } });
    var bar = d.createElement('i'); bar.className = 'hd-prog'; bar.setAttribute('aria-hidden', 'true'); hd.appendChild(bar);
    g.to(bar, { scaleX: 1, ease: 'none', scrollTrigger: { start: 0, end: 'max', scrub: 0.3 } });
  }

  /* 9. Closing call to action: the glow rises with the scroll and follows the pointer. */
  all('.cta').forEach(function (cta) {
    g.fromTo(cta, { '--gy': '130%' }, { '--gy': '40%', ease: 'none', scrollTrigger: { trigger: cta, start: 'top bottom', end: 'bottom 60%', scrub: true } });
    if (fine) {
      var gx = g.quickTo(cta, '--gx', { duration: 0.8, ease: 'power3' });
      cta.addEventListener('mousemove', function (e) { var r = cta.getBoundingClientRect(); gx(((e.clientX - r.left) / r.width * 100) + '%'); });
      cta.addEventListener('mouseleave', function () { gx('50%'); });
    }
    var btns = cta.querySelectorAll('.btn');
    if (btns.length && below(cta)) g.from(btns, { y: 30, opacity: 0, scale: 0.94, duration: 0.9, ease: 'back.out(1.6)', stagger: 0.1, clearProps: 'transform,opacity', scrollTrigger: once(cta, 'top 70%') });
  });

  /* 10. Footer columns rise in as it comes up. */
  var foot = d.querySelector('footer.foot .cols');
  if (foot && below(foot)) g.from(foot.children, { y: 40, opacity: 0, duration: 1, ease: EASE, stagger: 0.1, clearProps: 'transform,opacity', scrollTrigger: once(foot, 'top 92%') });

  /* 11. Mouse and trackpad: buttons lean towards the pointer; cards tilt and catch the light. */
  if (fine) {
    all('.btn').forEach(function (btn) {
      var x = g.quickTo(btn, 'x', { duration: 0.45, ease: 'power3' }), y = g.quickTo(btn, 'y', { duration: 0.45, ease: 'power3' });
      btn.addEventListener('mousemove', function (e) {
        var r = btn.getBoundingClientRect();
        x((e.clientX - r.left - r.width / 2) * 0.3); y((e.clientY - r.top - r.height / 2) * 0.4);
      });
      btn.addEventListener('mouseleave', function () { x(0); y(0); });
    });
    all('a.card').forEach(function (card) {
      var rx = g.quickTo(card, 'rotationX', { duration: 0.6, ease: 'power3' }), ry = g.quickTo(card, 'rotationY', { duration: 0.6, ease: 'power3' }),
          ty = g.quickTo(card, 'y', { duration: 0.6, ease: 'power3' });
      g.set(card, { transformPerspective: 900 });
      card.addEventListener('mouseenter', function () { ty(-8); });
      card.addEventListener('mousemove', function (e) {
        var r = card.getBoundingClientRect(), px = (e.clientX - r.left) / r.width, py = (e.clientY - r.top) / r.height;
        ry((px - 0.5) * 8); rx((0.5 - py) * 6);
        card.style.setProperty('--mx', (px * 100) + '%'); card.style.setProperty('--my', (py * 100) + '%');
      });
      card.addEventListener('mouseleave', function () { rx(0); ry(0); ty(0); });
    });
  }

  // Pages that change height after loading (the estimator, galleries) are re-measured, and
  // anything still waiting to animate once it is on screen is simply shown: nothing can stay hidden.
  if ('ResizeObserver' in window) {
    var t = 0, lastH = d.body.offsetHeight;
    new ResizeObserver(function () { var h = d.body.offsetHeight; if (Math.abs(h - lastH) < 40) return; lastH = h; clearTimeout(t); t = setTimeout(function () { ST.refresh(); }, 200); }).observe(d.body);
  }
  function rescue() {
    var h = window.innerHeight;
    [].forEach.call(d.querySelectorAll('main *, footer *'), function (el) {
      var hidden = (el.style.opacity !== '' && +el.style.opacity < 1) || (el.classList.contains('w') === false && el.parentNode && el.parentNode.classList && el.parentNode.classList.contains('w') && /translate/.test(el.style.transform) && !g.isTweening(el));
      if (!hidden || skip(el)) return;
      var r = el.getBoundingClientRect();
      if (r.top < h && r.bottom > 0 && !g.isTweening(el)) g.to(el, { opacity: 1, y: 0, x: 0, yPercent: 0, rotationX: 0, duration: 0.5, ease: SOFT, clearProps: 'transform,opacity' });
    });
    [].forEach.call(d.querySelectorAll('main [style*="--ln: 0"], main [style*="--ln:0"]'), function (el) {
      var r = el.getBoundingClientRect(); if (r.top < h && r.bottom > 0 && !g.isTweening(el)) g.to(el, { '--ln': 1, duration: 0.6 });
    });
  }
  ST.addEventListener('scrollEnd', rescue);
  ST.refresh();
}
})();
