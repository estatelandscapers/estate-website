/* Estate Landscapers — homepage behaviour (2026 redesign). Loaded only by "/".
   Everything here is an enhancement: without JavaScript the Menu link jumps to the
   footer's link list, and the build stages are a plain list of pictures and captions. Site search, analytics gating and attribution stay
   in the shared /assets/site.js. GSAP 3 (gsap.min.js + ScrollTrigger.min.js) is
   vendored beside this file and fetched by this script (low priority, after the hero
   photo has been requested). If it never arrives the page stays as plain content. */
(function () {
  'use strict';
  var reduce = window.matchMedia('(prefers-reduced-motion: reduce)');
  var me = document.currentScript, ver = me && me.src.indexOf('?') > -1 ? me.src.slice(me.src.indexOf('?')) : '';
  var gsapReady = [];
  function loadScript(name, done) {
    var s = document.createElement('script'); s.src = '/assets/home/' + name + ver; s.async = true;
    s.onload = done; document.head.appendChild(s);
  }
  function loadGsap() {
    loadScript('gsap.min.js', function () { loadScript('ScrollTrigger.min.js', function () {
      gsapReady.forEach(function (f) { try { f(); } catch (e) {} });
    }); });
  }
  setTimeout(loadGsap, 0);

  /* ---------------- menu: modal dialog with focus kept inside ---------------- */
  (function () {
    var btn = document.getElementById('hp-menubtn'), menu = document.getElementById('hp-menu'),
        close = document.getElementById('hp-menuclose');
    if (!btn || !menu || !close) return;
    var outside = [].slice.call(document.querySelectorAll('.hp-head, main, .hp-foot, .hp-skip'));
    btn.setAttribute('role', 'button');
    btn.setAttribute('aria-haspopup', 'dialog');
    btn.setAttribute('aria-expanded', 'false');
    btn.setAttribute('aria-controls', 'hp-menu');
    function focusables() {
      return [].filter.call(menu.querySelectorAll('a[href], button, input'), function (el) { return el.offsetParent !== null; });
    }
    function setOpen(open) {
      menu.hidden = !open;
      btn.setAttribute('aria-expanded', open ? 'true' : 'false');
      document.documentElement.style.overflow = open ? 'hidden' : '';
      outside.forEach(function (el) { if (open) el.setAttribute('inert', ''); else el.removeAttribute('inert'); });
      if (open) { menu.scrollTop = 0; close.focus(); } else { btn.focus(); }
    }
    btn.addEventListener('click', function (e) { e.preventDefault(); setOpen(true); });
    btn.addEventListener('keydown', function (e) { if (e.key === ' ') { e.preventDefault(); setOpen(true); } });
    close.addEventListener('click', function () { setOpen(false); });
    menu.addEventListener('keydown', function (e) {
      if (e.key === 'Escape') { e.preventDefault(); setOpen(false); return; }
      if (e.key !== 'Tab') return;
      var f = focusables(); if (!f.length) return;
      var first = f[0], last = f[f.length - 1];
      if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
      else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
    });
    // choosing a link closes the menu (matters for same-page and back/forward-cache returns)
    menu.addEventListener('click', function (e) {
      if (e.target.closest('a[href]')) { menu.hidden = true; btn.setAttribute('aria-expanded', 'false'); document.documentElement.style.overflow = ''; outside.forEach(function (el) { el.removeAttribute('inert'); }); }
    });
  })();

  /* ---------- hero: one yard, six frames from one fixed camera, blended by scroll ----------
     boot.js put .hp-live on <html> before first paint when motion is allowed, so the stage is
     already laid out. Scroll position is the only input (scrub): it runs at the visitor's pace
     and reverses when they scroll back. Native scrolling is never taken over; the stage is held
     by CSS position:sticky and the wrapper's height sets how long the build takes
     (about 3.6 screens on desktop, 1.5 on phones). */
  var root = document.documentElement;
  (function () {
    var imm = document.getElementById('immersive');
    if (!imm || !root.classList.contains('hp-live')) return;
    if (window.scrollY > 40) { root.classList.remove('hp-live'); return; }   // restored mid-page: keep the plain layout
    var figs = [].slice.call(imm.querySelectorAll('.hp-ch-fig')), chapters = [].slice.call(imm.querySelectorAll('.hp-ch')),
        texts = chapters.map(function (c) { return c.querySelector('.hp-ch-tx'); }), hero = imm.querySelector('.hp-hero'),
        bar = imm.querySelector('.hp-story-bar i'), hint = imm.querySelector('.hp-imm-hint'), N = figs.length;
    // the next frames are needed as soon as someone starts scrolling: fetch them once the first has painted
    function warm() { root.classList.add('hp-warm'); figs.concat([].slice.call(imm.querySelectorAll('.hp-imm-zero'))).forEach(function (f) { var i = f.querySelector('img'); if (i) i.loading = 'eager'; }); }
    if (document.readyState === 'complete') warm(); else window.addEventListener('load', warm);
    var bail = setTimeout(function () { if (!window.ScrollTrigger) { root.classList.remove('hp-live', 'hp-warm'); } }, 10000);
    gsapReady.push(function () {
      clearTimeout(bail);
      if (!root.classList.contains('hp-live')) return;
      var g = window.gsap, last = -1;
      g.registerPlugin(window.ScrollTrigger);
      var phone = window.innerWidth <= 860, phases = [].slice.call(imm.querySelectorAll('.hp-ph')), chips = [].slice.call(imm.querySelectorAll('.hp-ph-steps li')),
          stage = imm.querySelector('.hp-imm-stage'), base = imm.querySelector('.hp-imm-base'), way = imm.querySelector('.hp-imm-way');
      // The seven steps are told as three phases on every screen: before (steps 1-2), during (step 3) and
      // after (steps 4-7) the home build. data-steps gives the number of film clips played by the end of
      // each step, so a step can take more than one clip. frac[k] is how far through the film step k ends.
      var ends = (stage.getAttribute('data-steps') || '').split(',').map(Number).filter(function (x) { return x > 0; });
      if (ends.length !== N) ends = figs.map(function (_, i) { return i + 1; });
      var C = ends[N - 1], frac = ends.map(function (e) { return e / C; }), pEnd = [frac[1], frac[2], 1];
      // I is the opening, where the finished yard is on screen; then scroll distance follows the film
      // (wide screens) or each phase takes exactly one scroll (phones).
      var I = phone ? 0.2 : 0.5, cuts = phone ? [[I, 0], [1, pEnd[0]], [2, pEnd[1]], [3, 1]] : [[I, 0], [I + ends[1], pEnd[0]], [I + ends[2], pEnd[1]], [I + C, 1]];
      var END = cuts[3][0], T = END + (phone ? 0.1 : 0.3), clock = { p: 0 }, shown = -2, step = -2;
      function timeFor(f) { for (var c = 1; c < cuts.length; c++) if (f <= cuts[c][1]) { var a = cuts[c - 1], b2 = cuts[c]; return a[0] + (b2[0] - a[0]) * (f - a[1]) / (b2[1] - a[1]); } return END; }
      // text follows the picture: both are read from the same scrubbed clock
      function show() {
        var u = tl.time(), p = clock.p, ph = u < I * 0.75 ? -1 : p < pEnd[0] - 0.002 ? 0 : p < pEnd[1] - 0.002 ? 1 : 2, k = 0;
        while (k < N - 1 && p >= frac[k] - 0.002) k++;
        if (ph < 0) k = -1;
        stage.toggleAttribute('data-open', u < I * 0.12);                                // opening view: full-height picture, text over it
        if (ph !== shown) { shown = ph; phases.forEach(function (x, i) { x.classList.toggle('on', i === ph); }); hero.style.pointerEvents = ph < 0 ? '' : 'none'; }
        if (k !== step) { step = k; chips.forEach(function (x, i) { x.classList.toggle('on', i === k); x.classList.toggle('done', i < k); }); }
      }
      var tl = g.timeline({ defaults: { ease: 'none' }, onUpdate: function () { show(); },
        scrollTrigger: { trigger: imm, start: function () { return 'top ' + document.querySelector('.hp-head').offsetHeight; }, end: 'bottom bottom', scrub: 0.5, invalidateOnRefresh: true } });
      if (bar) tl.to(bar, { scaleX: 1, duration: T }, 0);
      if (hint) tl.to(hint, { opacity: 0, duration: I * 0.3 }, I * 0.1);
      tl.to(hero, { opacity: 0, y: -24, duration: I * 0.4, ease: 'power1.in' }, I * 0.2);
      // the page opens on the finished yard; scrolling takes it back to the bare block and the build starts
      if (base) tl.to(base, { opacity: 0, duration: I * 0.6, ease: 'power1.inOut' }, I * 0.2);
      if (way) tl.to(way, { opacity: 1, duration: I * 0.3 }, I * 0.5);
      // Optional video: if the stage names one (data-video, data-video-small), scrolling scrubs through
      // it instead of blending the stills. The stills stay underneath as the fallback.
      var src = stage.getAttribute(phone ? 'data-video-small' : 'data-video') || stage.getAttribute('data-video'), film = null, want = 0, seeking = false;
      // Wide screens show the whole frame. The spare width either side is a mirrored continuation of the picture
      // on screen, lightly blurred (drawn here into a small canvas), and the picture's own edges fade into it,
      // so there is no visible seam. --picw tells the CSS how wide the picture itself is.
      var ambC = document.createElement('canvas'), ambX = ambC.getContext && ambC.getContext('2d'), baseImg = base && base.querySelector('img');
      ambC.className = 'hp-amb'; ambC.setAttribute('aria-hidden', 'true'); stage.insertBefore(ambC, stage.firstChild);
      function fit() {
        var aw = ambC.clientWidth, ah = ambC.clientHeight; if (!aw || !ah) return null;
        var pw = Math.min(aw, ah * 16 / 9), ph = pw * 9 / 16;
        stage.style.setProperty('--picw', Math.round(pw) + 'px');
        stage.classList.toggle('hp-wide', aw - pw > 8);
        var cw = 240, ch = Math.max(1, Math.round(cw * ah / aw));
        if (ambC.width !== cw || ambC.height !== ch) { ambC.width = cw; ambC.height = ch; }
        return { cw: cw, ch: ch, w: cw * pw / aw, h: ch * ph / ah };
      }
      function amb() {
        if (!ambX) return;
        try {
          var g2 = fit(); if (!g2) return;
          var useBase = !film || !film.readyState || tl.time() < I * 0.5, el = useBase ? baseImg : film;
          if (!el || (useBase && !(el.complete && el.naturalWidth))) return;
          var x0 = (g2.cw - g2.w) / 2, y0 = (g2.ch - g2.h) / 2;
          ambX.drawImage(el, x0, y0, g2.w, g2.h);                                        // the picture itself
          ambX.save(); ambX.translate(x0, 0); ambX.scale(-1, 1); ambX.drawImage(el, 0, y0, g2.w, g2.h); ambX.restore();            // mirrored to the left
          ambX.save(); ambX.translate(x0 + 2 * g2.w, 0); ambX.scale(-1, 1); ambX.drawImage(el, 0, y0, g2.w, g2.h); ambX.restore(); // mirrored to the right
          if (y0 > 0.5) {                                                                // taller-than-16:9 windows: mirror above and below too
            ambX.save(); ambX.translate(0, y0); ambX.scale(1, -1); ambX.drawImage(el, x0, 0, g2.w, g2.h); ambX.restore();
            ambX.save(); ambX.translate(0, y0 + 2 * g2.h); ambX.scale(1, -1); ambX.drawImage(el, x0, 0, g2.w, g2.h); ambX.restore();
          }
        } catch (e) {}
      }
      window.addEventListener('resize', amb);
      if (baseImg) { if (baseImg.complete) amb(); else baseImg.addEventListener('load', amb); }
      if (src) {
        film = document.createElement('video');
        film.muted = true; film.playsInline = true; film.preload = 'auto'; film.setAttribute('aria-hidden', 'true'); film.className = 'hp-film'; film.src = src;
        stage.insertBefore(film, stage.firstChild);
        var seek = function () { if (seeking || !film || !film.duration || Math.abs(film.currentTime - want) < 0.02) return; seeking = true; film.currentTime = want; };
        film.addEventListener('seeked', function () { seeking = false; seek(); amb(); });
        film.addEventListener('loadeddata', function () { stage.classList.add('has-film'); put(); amb(); });
        film.addEventListener('error', function () { stage.classList.remove('has-film'); film = null; });
      }
      // the film is shown whole (no zoom), so nothing is cropped
      function put() {
        if (!film || !film.duration) return;
        want = clock.p * (film.duration - 0.05); seek();
      }
      for (var c = 1; c < cuts.length; c++) tl.to(clock, { p: cuts[c][1], duration: cuts[c][0] - cuts[c - 1][0], onUpdate: put }, cuts[c - 1][0]);
      figs.forEach(function (f, i) {                                                        // stills: used only when there is no film
        var k = timeFor(frac[i]), img = f.querySelector('img'), d = phone ? 0.16 : 0.42;
        tl.to(f, { opacity: 1, duration: d, ease: 'power1.inOut' }, k - d);
        tl.fromTo(img, { scale: 1.04 }, { scale: 1, duration: phone ? 0.3 : 1.0 }, k - d);
      });
      tl.to({}, { duration: 0.05 }, T - 0.05);
      show();
      window.ScrollTrigger.sort(); window.ScrollTrigger.refresh();
      // Autoplay: if the visitor is on the film and does nothing for 5 seconds, the page scrolls itself
      // gently through the build (so the film, steps and text stay in step). Any scroll, wheel, touch, click
      // or key press hands control straight back; after another 5 idle seconds inside the film it carries on.
      // It stops at the finished yard and never scrolls into the rest of the page.
      (function () {
        var IDLE = 5000, FULL = phone ? 18000 : 26000, idle = 0, raf = 0, running = false, lastY = -1,
            menu = document.getElementById('hp-menu');
        function st() { return tl.scrollTrigger; }
        function inFilm() { var t = st(); return t && window.scrollY >= t.start - 4 && window.scrollY < t.end - 4; }
        function stop() { if (!running) return; running = false; cancelAnimationFrame(raf); root.classList.remove('hp-autoplay'); root.style.scrollBehavior = ''; }
        function arm() { clearTimeout(idle); idle = setTimeout(go, IDLE); }
        function go() {
          var t = st();
          if (!t || document.hidden || (menu && !menu.hidden) || !inFilm()) return;
          var from = Math.max(window.scrollY, t.start), to = t.end, ms = FULL * (to - from) / (t.end - t.start), t0 = performance.now();
          if (ms < 300) return;
          running = true; root.classList.add('hp-autoplay'); root.style.scrollBehavior = 'auto';
          (function step(now) {
            if (!running) return;
            var p = Math.min(1, (now - t0) / ms);
            lastY = Math.round(from + (to - from) * p);
            window.scrollTo({ top: lastY, behavior: 'instant' });
            if (p < 1) raf = requestAnimationFrame(step); else stop();
          })(t0);
        }
        function user() { stop(); arm(); }
        ['wheel', 'touchstart', 'pointerdown', 'keydown'].forEach(function (ev) { window.addEventListener(ev, user, { passive: true }); });
        window.addEventListener('scroll', function () {
          if (running) { if (Math.abs(window.scrollY - lastY) > 6) user(); }   // scrollbar drag or other user scroll
          else arm();
        }, { passive: true });
        document.addEventListener('visibilitychange', function () { if (document.hidden) stop(); else arm(); });
        arm();
      })();
      var cta = imm.querySelector('.hp-ph .hp-ch-cta a');
      if (cta) cta.addEventListener('focus', function () { var st = tl.scrollTrigger; if (st && window.scrollY < st.end - 4) window.scrollTo(0, st.end); });
    });
  })();

  /* ---------- services: the picture moves to the part of the yard you are reading about ---------- */
  gsapReady.push(function () {
    var list = document.querySelector('.hp-rows'), img = document.querySelector('.hp-zoom img'), ring = document.querySelector('.hp-ring');
    if (!list || !img || reduce.matches) return;
    var g = window.gsap, rows = [].slice.call(list.querySelectorAll('[data-view]')), current = null, hovering = false;
    var v = { x: 50, y: 50, s: 1 };
    function apply() { img.style.setProperty('--x', v.x + '%'); img.style.setProperty('--y', v.y + '%'); img.style.setProperty('--s', v.s); }
    function look(row) {
      if (!row || row === current) return; current = row;
      rows.forEach(function (r) { r.classList.toggle('on', r === row); });
      if (ring) { ring.classList.remove('on'); ring.style.setProperty('--x', row.getAttribute('data-x') + '%'); ring.style.setProperty('--y', row.getAttribute('data-y') + '%'); void ring.offsetWidth; ring.classList.add('on'); }
      g.to(v, { x: +row.getAttribute('data-x'), y: +row.getAttribute('data-y'), s: +row.getAttribute('data-s'), duration: 1.1, ease: 'power2.inOut', overwrite: true, onUpdate: apply });
    }
    list.classList.add('is-tracking'); look(rows[0]);
    rows.forEach(function (row) {
      row.addEventListener('mouseenter', function () { hovering = true; look(row); });
      row.addEventListener('focusin', function () { look(row); });
    });
    list.addEventListener('mouseleave', function () { hovering = false; });
    window.addEventListener('scroll', function () {
      if (hovering) return;
      var lr = list.getBoundingClientRect(); if (lr.bottom < 0 || lr.top > window.innerHeight) return;
      var mid = window.innerHeight * 0.5, best = null, d = 1e9;
      rows.forEach(function (row) { var b = row.getBoundingClientRect(), dd = Math.abs((b.top + b.bottom) / 2 - mid); if (dd < d) { d = dd; best = row; } });
      look(best);
    }, { passive: true });
  });

  /* ---------- footer link groups: open on wide screens, tap to open on phones ---------- */
  (function () {
    var groups = [].slice.call(document.querySelectorAll('.hp-foot-d')), wide = window.matchMedia('(min-width: 861px)');
    function set() { groups.forEach(function (d) { d.open = wide.matches; }); }
    set(); if (wide.addEventListener) wide.addEventListener('change', set);
    groups.forEach(function (d) { d.querySelector('summary').addEventListener('click', function (e) { if (wide.matches) e.preventDefault(); }); });
  })();

  /* ---------- featured work: on wide screens the three projects travel sideways ---------- */
  gsapReady.push(function () {
    var sec = document.getElementById('work'); if (!sec || reduce.matches || !window.ScrollTrigger) return;
    var g = window.gsap, rail = sec.querySelector('.hp-work-grid'), mm = g.matchMedia();
    g.registerPlugin(window.ScrollTrigger);
    mm.add('(min-width: 1041px)', function () {
      sec.classList.add('is-rail');
      [].forEach.call(sec.querySelectorAll('img'), function (i) { i.loading = 'eager'; });
      var dist = function () { return Math.max(0, rail.scrollWidth - sec.querySelector('.hp-wrap').clientWidth); };
      var tw = g.to(rail, { x: function () { return -dist(); }, ease: 'none',
        scrollTrigger: { trigger: sec, start: function () { return 'top ' + document.querySelector('.hp-head').offsetHeight; }, end: function () { return '+=' + dist(); }, pin: true, scrub: 0.6, anticipatePin: 1, invalidateOnRefresh: true } });
      var rbar = sec.querySelector('.hp-rail-bar i');
      if (rbar) g.to(rbar, { scaleX: 1, ease: 'none', scrollTrigger: { trigger: sec, start: function () { return 'top ' + document.querySelector('.hp-head').offsetHeight; }, end: function () { return '+=' + dist(); }, scrub: 0.6 } });
      [].forEach.call(rail.querySelectorAll('.hp-frame img'), function (im) {
        g.fromTo(im, { xPercent: 7 }, { xPercent: -7, ease: 'none', scrollTrigger: { trigger: im.parentNode, containerAnimation: tw, start: 'left right', end: 'right left', scrub: true } });
      });
      var links = [].slice.call(rail.querySelectorAll('a'));
      function onFocus(e) { var st = tw.scrollTrigger, i = links.indexOf(e.currentTarget); window.scrollTo(0, st.start + (st.end - st.start) * (i / (links.length - 1))); }
      links.forEach(function (a) { a.addEventListener('focus', onFocus); });
      return function () { sec.classList.remove('is-rail'); links.forEach(function (a) { a.removeEventListener('focus', onFocus); }); g.set(rail, { clearProps: 'transform' }); };
    });
  });

  /* ---------- section headings rise out of a mask, once; the project count runs up ---------- */
  gsapReady.push(function () {
    if (reduce.matches || !window.ScrollTrigger) return;
    var g = window.gsap;
    [].forEach.call(document.querySelectorAll('.hp-sec-head h2, .hp-est h2, .hp-intro h2, .hp-yard h2, .hp-end h2'), function (h) {
      if (h.getBoundingClientRect().top < window.innerHeight) return;
      var inner = document.createElement('span'); while (h.firstChild) inner.appendChild(h.firstChild);
      var mask = document.createElement('span'); mask.className = 'hp-mask'; mask.appendChild(inner); h.appendChild(mask);
      g.from(inner, { yPercent: 108, duration: 0.9, ease: 'power3.out', scrollTrigger: { trigger: h, start: 'top 88%', once: true } });
    });
    var count = document.querySelector('.hp-facts-list li b');
    if (count && /^300\+$/.test(count.textContent.trim())) {
      var o = { n: 0 };
      g.to(o, { n: 300, duration: 1.4, ease: 'power2.out', scrollTrigger: { trigger: count, start: 'top 90%', once: true },
        onUpdate: function () { count.textContent = Math.round(o.n) + '+'; } });
    }
  });

  /* ---------- featured work: each photo is uncovered once as it scrolls in ---------- */
  gsapReady.push(function () {
    if (!window.gsap || !window.ScrollTrigger || reduce.matches || window.innerWidth > 1040) return;
    var g = window.gsap;
    g.registerPlugin(window.ScrollTrigger);
    [].forEach.call(document.querySelectorAll('[data-reveal]'), function (frame) {
      if (frame.getBoundingClientRect().top < window.innerHeight * 0.9) return;   // already on screen: leave it alone
      var img = frame.querySelector('img');
      g.set(frame, { clipPath: 'inset(0% 0% 100% 0%)' });
      g.set(img, { scale: 1.06 });
      window.ScrollTrigger.create({
        trigger: frame.parentNode, start: 'top 86%', once: true,
        onEnter: function () {
          g.to(frame, { clipPath: 'inset(0% 0% 0% 0%)', duration: 0.9, ease: 'power3.out', clearProps: 'clipPath' });
          g.to(img, { scale: 1, duration: 1.2, ease: 'power3.out', clearProps: 'transform' });
        }
      });
    });
  });
  /* ---------- below the film: each section gets one piece of motion tied to scroll ---------- */
  gsapReady.push(function () {
    if (reduce.matches || !window.gsap || !window.ScrollTrigger) return;
    var g = window.gsap, ST = window.ScrollTrigger, q = function (s2) { return document.querySelector(s2); }, qa = function (s2) { return [].slice.call(document.querySelectorAll(s2)); };
    g.registerPlugin(ST);
    // who we are: the paragraph is read in as you scroll through it
    var say = q('.hp-say');
    if (say) {
      var words = say.textContent.trim().split(/\s+/); say.setAttribute('aria-label', say.textContent.trim()); say.textContent = '';
      words.forEach(function (w, i) { var sp = document.createElement('span'); sp.className = 'w'; sp.setAttribute('aria-hidden', 'true'); sp.textContent = w; say.appendChild(sp); if (i < words.length - 1) say.appendChild(document.createTextNode(' ')); });
      g.to(say.querySelectorAll('.w'), { opacity: 1, ease: 'none', stagger: 0.5, scrollTrigger: { trigger: say, start: 'top 82%', end: 'bottom 48%', scrub: 0.4 } });
    }
    // two ways in: the pair opens from the middle, and each picture drifts inside its frame
    var doors = qa('.hp-door');
    if (doors.length === 2 && window.innerWidth > 860) {
      g.fromTo(doors[0], { clipPath: 'inset(0% 0% 0% 38%)' }, { clipPath: 'inset(0% 0% 0% 0%)', ease: 'none', scrollTrigger: { trigger: '.hp-doors', start: 'top 92%', end: 'top 38%', scrub: 0.5 } });
      g.fromTo(doors[1], { clipPath: 'inset(0% 38% 0% 0%)' }, { clipPath: 'inset(0% 0% 0% 0%)', ease: 'none', scrollTrigger: { trigger: '.hp-doors', start: 'top 92%', end: 'top 38%', scrub: 0.5 } });
    }
    qa('.hp-door-ph').forEach(function (ph) {
      g.fromTo(ph.querySelector('img'), { yPercent: -5 }, { yPercent: 5, ease: 'none', scrollTrigger: { trigger: ph, start: 'top bottom', end: 'bottom top', scrub: true } });
    });
    // the finished yard: the picture is uncovered once
    var yardF = q('.hp-yard-ph');
    if (yardF && yardF.getBoundingClientRect().top > window.innerHeight * 0.9) {
      g.from(yardF, { clipPath: 'inset(0% 100% 0% 0%)', duration: 1.2, ease: 'power3.inOut', scrollTrigger: { trigger: yardF, start: 'top 80%', once: true } });
    }
    // the estimator: scrolling runs the example through its three screens, in step with the three steps
    var est = q('.hp-est-demo');
    if (est) {
      var scr = qa('.hp-est-scr'), esteps = qa('.hp-est-steps li'), opts = qa('.hp-est-opts li'), days = qa('.hp-est-days li'),
          clock = q('.hp-est-clock'), prog = q('.hp-est-prog i'), range = q('.hp-est-range i'), e = { t: 0 }, cur = -1;
      q('.hp-est-steps').classList.add('is-tracking');
      var paint = function () {
        var t = e.t, k = t < 1 ? 0 : t < 2 ? 1 : 2, secs = Math.round(t / 3 * 520);
        if (k !== cur) { cur = k; scr.forEach(function (x, i) { x.classList.toggle('on', i === k); }); esteps.forEach(function (x, i) { x.classList.toggle('on', i === k); x.classList.toggle('done', i < k); }); }
        clock.textContent = Math.floor(secs / 60) + ':' + ('0' + secs % 60).slice(-2);
        prog.style.transform = 'scaleX(' + (0.12 + 0.88 * t / 3).toFixed(3) + ')';
        [0, 2, 5].forEach(function (o, i) { opts[o].classList.toggle('on', t > 0.2 + i * 0.25); });
        range.style.transform = 'scaleX(' + Math.max(0, Math.min(1, (t - 1.1) / 0.6)).toFixed(3) + ')';
        days[0].classList.toggle('on', t > 2.5);
      };
      paint();
      g.to(e, { t: 3, ease: 'none', onUpdate: paint, scrollTrigger: { trigger: '.hp-est', start: 'top 55%', end: function () { return '+=' + Math.round(window.innerHeight * 0.9); }, scrub: 0.4 } });
      g.from('.hp-est-card', { y: 60, rotate: 3, duration: 1, ease: 'power3.out', scrollTrigger: { trigger: '.hp-est', start: 'top 75%', once: true } });
    }
    // review: read in line by line; the six commitments count in
    var quote = q('.hp-quote blockquote');
    if (quote) g.from(quote, { clipPath: 'inset(0% 0% 100% 0%)', y: 30, duration: 1.1, ease: 'power3.out', scrollTrigger: { trigger: quote, start: 'top 84%', once: true } });
    var std = qa('.hp-std li');
    if (std.length) g.from(std, { opacity: 0, y: 16, duration: 0.55, ease: 'power2.out', stagger: 0.09, scrollTrigger: { trigger: '.hp-std ul', start: 'top 86%', once: true } });
    // facts: rules draw across, numbers settle
    var facts = qa('.hp-facts-list li');
    if (facts.length) g.from(facts, { opacity: 0, y: 22, duration: 0.6, ease: 'power2.out', stagger: 0.08, scrollTrigger: { trigger: '.hp-facts-list', start: 'top 88%', once: true } });
    var money = facts[3] && facts[3].querySelector('b');
    if (money && /^\$20M$/.test(money.textContent.trim())) { var m = { n: 0 }; g.to(m, { n: 20, duration: 1.2, ease: 'power2.out', scrollTrigger: { trigger: money, start: 'top 90%', once: true }, onUpdate: function () { money.textContent = '$' + Math.round(m.n) + 'M'; } }); }
    // the yard at dusk: the camera pulls back as the page ends
    var dusk = q('.hp-end-bg img');
    if (dusk) g.fromTo(dusk, { scale: 1.18 }, { scale: 1, ease: 'none', scrollTrigger: { trigger: '.hp-end', start: 'top bottom', end: 'bottom bottom', scrub: 0.4 } });
    ST.refresh();
  });
})();
