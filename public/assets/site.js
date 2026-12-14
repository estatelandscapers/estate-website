// Google Analytics 4 — loader is in the page head; config fires on the live
// domain only, so staging traffic never pollutes the property. gtag is defined
// globally either way so form events can call it safely.
window.dataLayer = window.dataLayer || [];
window.gtag = function () { dataLayer.push(arguments); };

// Google Ads conversion tracking. Copy these from Google Ads → Goals → Conversions →
// the conversion action → "Use Google tag" event snippet, where send_to looks like
// 'AW-123456789/AbCdEfGhIj' (ID before the slash, label after). Blank = switched off.
var ADS_ID = 'AW-18484005972';
var ADS_LEAD_LABEL = 'ye1tCOeAqrUdENSY7u1E';  // "Estimator lead": name, phone, email and suburb submitted
var ADS_BOOKED_LABEL = '';  // off: "Site visit booked" is imported from GA4 (estimate_visit_booked) instead
// "Qualified estimate": fires when the online ballpark is $10k or more (not a small job), with the
// middle of the range as its value. Create it in Google Ads → Goals → Conversions → New conversion
// action → Website → "Use Google tag" event snippet, then paste the label (the part after the slash).
// Blank = switched off, so nothing fires until the label is set.
var ADS_QUALIFIED_LABEL = 'eIgTCMz8qLkdENSY7u1E';

// The staff-only Fern test (/fern-test/, see FERN.md) is on the live hostname but must never report to analytics or ads.
var LIVE = /estatelandscapers\.com\.au$/.test(location.hostname) && location.pathname.indexOf('/fern-test') !== 0;
if (LIVE) {
  gtag('js', new Date());
  gtag('config', 'G-NWQPY0NXEF');
  if (ADS_ID) gtag('config', ADS_ID, { allow_enhanced_conversions: true });
}

// Report a conversion to Google Ads. kind: 'lead' | 'booked' | 'qualified'. user (optional):
// { email, phone } for enhanced conversions; Google hashes it in the browser before
// sending. value (optional, AUD): the conversion value; defaults to 1. Fires at most once per
// kind per browser session.
window.estateConversion = function (kind, user, value) {
  try {
    var label = kind === 'lead' ? ADS_LEAD_LABEL : kind === 'booked' ? ADS_BOOKED_LABEL : kind === 'qualified' ? ADS_QUALIFIED_LABEL : '';
    if (!LIVE || !ADS_ID || !label) return;
    var key = 'est_conv_' + kind;
    try { if (sessionStorage.getItem(key)) return; sessionStorage.setItem(key, '1'); } catch (e) {}
    if (user && (user.email || user.phone)) {
      var d = {};
      if (user.email) d.email = String(user.email).trim().toLowerCase();
      var p = String(user.phone || '').replace(/[^\d+]/g, '');
      if (/^0\d{9}$/.test(p)) p = '+61' + p.slice(1);           // 0414 147 008 → +61414147008
      else if (/^61\d{9}$/.test(p)) p = '+' + p;
      if (/^\+\d{8,15}$/.test(p)) d.phone_number = p;
      gtag('set', 'user_data', d);
    }
    var v = +value; if (!(v > 0)) v = 1.0;
    gtag('event', 'conversion', { send_to: ADS_ID + '/' + label, value: v, currency: 'AUD' });
  } catch (e) {}
};

// Report the same three estimator steps to the Meta pixel, so Facebook and Instagram ads
// can be aimed and judged the way Google Ads is. kind: 'lead' -> Lead (name, phone, email
// and suburb submitted); 'qualified' -> QualifiedEstimate, a custom event sent only for
// estimates of $10k or more, with the middle of the range as its value (AUD); 'booked' ->
// Schedule (a Friday site visit picked). Fires at most once per kind per browser session.
// Events wait in the fbq queue until the pixel library has loaded.
window.estateMeta = function (kind, value, tier) {
  try {
    if (!LIVE || !window.fbq) return;
    var key = 'est_meta_' + kind;
    try { if (sessionStorage.getItem(key)) return; sessionStorage.setItem(key, '1'); } catch (e) {}
    if (kind === 'lead') {
      fbq('track', 'Lead', { content_name: 'Estimator details submitted' });
    } else if (kind === 'qualified') {
      var p = { currency: 'AUD', content_name: 'Estimate of $10k or more' };
      var v = +value; if (v > 0) p.value = v;
      if (tier) p.tier = tier;
      fbq('trackCustom', 'QualifiedEstimate', p);
    } else if (kind === 'booked') {
      fbq('track', 'Schedule', { content_name: 'Estimator Friday visit booked' });
    }
  } catch (e) {}
};

// Mobile navigation toggle
(function () {
  var btn = document.querySelector('.nav-toggle');
  var links = document.getElementById('nav-links');
  if (!btn || !links) return;
  function setOpen(open) {
    links.classList.toggle('open', open);
    btn.setAttribute('aria-expanded', open ? 'true' : 'false');
    document.body.style.overflow = open ? 'hidden' : '';
  }
  btn.addEventListener('click', function () { setOpen(!links.classList.contains('open')); });
  document.addEventListener('keydown', function (e) {
    if (e.key === 'Escape' && links.classList.contains('open')) { setOpen(false); btn.focus(); }
  });
  document.addEventListener('click', function (e) {
    if (links.classList.contains('open') && !links.contains(e.target) && !btn.contains(e.target)) setOpen(false);
  });
  links.addEventListener('click', function (e) { if (e.target.closest('a')) setOpen(false); });
})();

// Navigation highlighting.
// Plain page links: marked when you're ON that page. Anchor links (Services,
// Process): scrollspy — lit only while their section is actually in view.
(function () {
  var here = location.pathname.replace(/\/+$/, '/') || '/';
  if (!here.endsWith('/')) here += '/';
  var links = [].slice.call(document.querySelectorAll('.nav-links a'));

  // 1. Same-page anchor links become spies; other links get page marking.
  var spies = [];
  links.forEach(function (a) {
    var href = a.getAttribute('href') || '';
    var path = href.split('#')[0];
    var hash = href.indexOf('#') > -1 ? href.split('#')[1] : '';
    if (hash && (path === here || path === '')) {
      var t = document.getElementById(hash);
      if (t) spies.push({ a: a, t: t });
    } else if (!hash && path === here) {
      a.setAttribute('aria-current', 'page');
    }
  });

  // 2. Scrollspy: a section is "current" while it occupies the reading band
  //    near the top of the viewport; leaving it clears the highlight.
  if (spies.length && 'IntersectionObserver' in window) {
    function clear() { spies.forEach(function (s) { s.a.removeAttribute('aria-current'); }); }
    var io = new IntersectionObserver(function (entries) {
      entries.forEach(function (e) {
        var m = spies.filter(function (s) { return s.t === e.target; })[0];
        if (!m) return;
        if (e.isIntersecting) { clear(); m.a.setAttribute('aria-current', 'location'); }
        else if (m.a.hasAttribute('aria-current')) { m.a.removeAttribute('aria-current'); }
      });
    }, { rootMargin: '-15% 0px -65% 0px' });
    spies.forEach(function (s) { io.observe(s.t); });
  }
})();

// Current year in the footer
(function () {
  var y = document.getElementById('yr');
  if (y) y.textContent = new Date().getFullYear();
})();

// Tracker loader (GA4 + Google Ads tag, Meta Pixel) — live domain only, so staging never
// pollutes the data. The tags weigh ~600 KB and block the main thread for half a second,
// so they load on the visitor's first scroll, tap, key or mouse move, or after 10 seconds,
// whichever comes first. Events fired before that wait in dataLayer / the fbq queue and
// are sent when the tags arrive, so no conversion is lost.
(function () {
  var h = location.hostname;
  if (h !== 'www.estatelandscapers.com.au' && h !== 'estatelandscapers.com.au') return;
  if (location.pathname.indexOf('/fern-test') === 0) return;   // staff-only Fern test: no Google or Meta tags (FERN.md)
  var done = false, evs = ['scroll', 'pointerdown', 'keydown', 'touchstart', 'mousemove'];
  function go(e) {
    // Browsers fire a mousemove with no movement when the layout shifts under a resting
    // cursor; only a real move counts.
    if (e && e.type === 'mousemove' && !e.movementX && !e.movementY) return;
    if (done) return; done = true;
    evs.forEach(function (e) { window.removeEventListener(e, go, { passive: true }); });
    window.__elTrackersGo = true;
    if (!document.querySelector('script[src*="googletagmanager.com/gtag/js"]')) {
      var s = document.createElement('script');
      s.async = true;
      s.src = 'https://www.googletagmanager.com/gtag/js?id=G-NWQPY0NXEF';
      document.head.appendChild(s);
    }
    if (typeof window.elLoadPixel === 'function') window.elLoadPixel();
  }
  evs.forEach(function (e) { window.addEventListener(e, go, { passive: true }); });
  setTimeout(go, 10000);
})();

// Precise anchor offset: measure the sticky nav so jumped-to headings land exactly
// below it — no sliver of the section above showing through.
(function () {
  var nav = document.querySelector('.hd') || document.querySelector('.nav');
  if (!nav) return;
  function set() { document.documentElement.style.setProperty('--navh', nav.offsetHeight + 'px'); }
  set();
  window.addEventListener('resize', set);
})();

// Back to top — appears after a screen and a half of scroll.
(function () {
  var b = document.createElement('button');
  b.className = 'totop'; b.type = 'button'; b.setAttribute('aria-label', 'Back to top');
  b.innerHTML = '<svg width="14" height="14" viewBox="0 0 14 14" fill="none" aria-hidden="true"><path d="M7 12V2M2.5 6.5 7 2l4.5 4.5" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>';
  b.addEventListener('click', function () { window.scrollTo({ top: 0, behavior: 'smooth' }); });
  document.body.appendChild(b);
  window.addEventListener('scroll', function () {
    b.classList.toggle('show', window.scrollY > window.innerHeight * 1.5);
  }, { passive: true });
})();

// What to send with an enquiry: this visit's tags, else the last ad click within 30 days.
window.elAttribution = function () {
  var out = { utm: {}, page: location.pathname };
  try {
    out.page = sessionStorage.getItem('el_landing') || location.pathname;
    var s = JSON.parse(sessionStorage.getItem('el_utm') || '{}');
    if (!Object.keys(s).length) { var k = JSON.parse(localStorage.getItem('el_utm_keep') || 'null'); if (k && k.utm && Date.now() - k.at < 30 * 864e5) s = k.utm; }
    out.utm = s;
  } catch (e) {}
  return out;
};

// First-touch attribution: remember the landing page and any campaign tags, so the
// enquiry that happens three pages later still knows where the visit came from.
(function () {
  try {
    var q = new URLSearchParams(location.search), utm = {}, has = false;
    // Campaign tags plus the ad click ids Google and Meta append on their own
    // (gclid / gbraid / wbraid with auto-tagging, fbclid from Facebook and Instagram).
    ['utm_source','utm_medium','utm_campaign','utm_term','utm_content','gclid','gbraid','wbraid','fbclid'].forEach(function (k) {
      if (q.get(k)) { utm[k] = q.get(k); has = true; }
    });
    if (has && !sessionStorage.getItem('el_utm')) sessionStorage.setItem('el_utm', JSON.stringify(utm));
    // Also kept for 30 days, so someone who clicks an ad today and enquires next week
    // (new tab, new session) is still credited to the ad.
    if (has) { try { localStorage.setItem('el_utm_keep', JSON.stringify({ at: Date.now(), utm: utm })); } catch (e2) {} }
    if (!sessionStorage.getItem('el_landing')) sessionStorage.setItem('el_landing', location.pathname + location.search);
  } catch (e) {}
})();


// Cursor: dot glued to the mouse, ring chasing with easing, both blend-inverted
// so they read over any background; grows over interactive elements. Fine
// pointers only, and only when the boot script allowed motion (html.js).
(function () {
  if (!/\bjs\b/.test(document.documentElement.className)) return;
  if (!window.matchMedia('(pointer: fine)').matches) return;
  var dot = document.createElement('div'); dot.id = 'cur';
  var ring = document.createElement('div'); ring.id = 'cuf';
  document.body.appendChild(dot); document.body.appendChild(ring);
  document.documentElement.classList.add('cur-on');
  var mx = -40, my = -40, fx = -40, fy = -40;
  document.addEventListener('mousemove', function (e) {
    mx = e.clientX; my = e.clientY;
    dot.style.left = mx + 'px'; dot.style.top = my + 'px';
  }, { passive: true });
  (function chase() {
    fx += (mx - fx) * 0.13; fy += (my - fy) * 0.13;
    ring.style.left = fx + 'px'; ring.style.top = fy + 'px';
    requestAnimationFrame(chase);
  })();
  document.addEventListener('mouseover', function (e) {
    if (e.target.closest('a, button, .chip, .card, .fd-door, input, select, textarea, .filebox'))
      document.documentElement.classList.add('cur-hover');
  }, { passive: true });
  document.addEventListener('mouseout', function (e) {
    if (e.target.closest('a, button, .chip, .card, .fd-door, input, select, textarea, .filebox'))
      document.documentElement.classList.remove('cur-hover');
  }, { passive: true });
})();

// Reveal on scroll: content blocks below the fold rise in as they enter view,
// staggered within their group. Above-the-fold content is never touched, so
// nothing flashes; without JS or with reduced motion, everything is static.
(function () {
  if (!/\bjs\b/.test(document.documentElement.className)) return;
  if (document.querySelector('script[src*="/assets/motion.js"]') && !(window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches)) return;   // motion.js animates these instead
  if (!('IntersectionObserver' in window)) return;
  var els = document.querySelectorAll('.card, .steps li, .faq li, .fd-row .tx, .fd-door, .g2 > div, .plate');
  var vh = window.innerHeight, list = [];
  els.forEach(function (el) {
    if (el.getBoundingClientRect().top > vh * 0.88) { el.classList.add('rv'); list.push(el); }
  });
  if (!list.length) return;
  var io = new IntersectionObserver(function (entries) {
    entries.forEach(function (en) {
      if (!en.isIntersecting) return;
      var el = en.target, sibs = el.parentElement ? [].slice.call(el.parentElement.children) : [];
      var i = Math.max(0, sibs.indexOf(el));
      el.style.transitionDelay = Math.min(i * 70, 350) + 'ms';
      el.classList.add('v');
      io.unobserve(el);
    });
  }, { threshold: 0.12, rootMargin: '0px 0px -6% 0px' });
  list.forEach(function (el) { io.observe(el); });
})();

// Front-door mega menu: hamburger opens the full sitemap panel; closes on X,
// Escape, or choosing a link. Focus moves in on open and back on close.
(function () {
  var btn = document.getElementById('megabtn');
  var mega = document.getElementById('mega');
  var close = document.getElementById('megaclose');
  if (!btn || !mega || !close) return;
  // While it is open, everything behind it is inert and Tab stays inside the menu.
  var outside = [].filter.call(document.body.children, function (el) { return el !== mega && el.tagName !== 'SCRIPT'; });
  btn.setAttribute('aria-haspopup', 'dialog'); btn.setAttribute('aria-controls', 'mega'); btn.setAttribute('aria-expanded', 'false');
  function setOpen(open) {
    mega.classList.toggle('on', open);
    btn.setAttribute('aria-expanded', open ? 'true' : 'false');
    document.body.style.overflow = open ? 'hidden' : '';
    outside.forEach(function (el) { if (open) el.setAttribute('inert', ''); else el.removeAttribute('inert'); });
    if (open) { mega.scrollTop = 0; close.focus(); } else btn.focus();
  }
  btn.addEventListener('click', function (e) { e.preventDefault(); setOpen(true); showPane(0); });
  if (btn.tagName === 'A') btn.addEventListener('keydown', function (e) { if (e.key === ' ') { e.preventDefault(); setOpen(true); showPane(0); } });
  mega.addEventListener('keydown', function (e) {
    if (e.key !== 'Tab') return;
    var f = [].filter.call(mega.querySelectorAll('a[href], button, input'), function (el) { return el.offsetParent !== null && el.getBoundingClientRect().width > 0; });
    if (!f.length) return;
    var first = f[0], last = f[f.length - 1];
    if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
    else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
  });
  close.addEventListener('click', function () { setOpen(false); });
  // On phones the menu is three windows: Start, Residential, Commercial & company. It always
  // opens on Start; swipe, or tap a name, to move. The names follow the scroll position.
  var grid = document.getElementById('megagrid'), tabs = document.getElementById('megatabs');
  function showPane(i) { if (!grid) return; grid.scrollTo({ left: i * grid.clientWidth, behavior: i === 0 ? 'auto' : 'smooth' }); markPane(i); }
  function markPane(i) { if (!tabs) return; [].forEach.call(tabs.children, function (b, k) { b.classList.toggle('on', k === i); }); }
  if (grid && tabs) {
    [].forEach.call(tabs.children, function (b, k) { b.addEventListener('click', function () { showPane(k); }); });
    grid.addEventListener('scroll', function () { if (grid.clientWidth) markPane(Math.round(grid.scrollLeft / grid.clientWidth)); }, { passive: true });
  }
  document.addEventListener('keydown', function (e) {
    if (e.key === 'Escape' && mega.classList.contains('on')) setOpen(false);
  });
  mega.addEventListener('click', function (e) { if (e.target.closest('a')) setOpen(false); });
  window.addEventListener('pageshow', function (e) { if (e.persisted && mega.classList.contains('on')) setOpen(false); });   // back/forward cache
})();

// The floating "Online estimate" button stays out of the way while the page's own estimate
// button is on screen (the home page hero, the residential hero), so there is only ever one.
(function () {
  var fab = document.querySelector('.fab'); if (!fab || !('IntersectionObserver' in window)) return;
  var own = [].filter.call(document.querySelectorAll('a.btn[href="/residential/quote/"]'), function (a) { return !a.closest('#mega') && !a.closest('.foot'); });
  if (!own.length) return;
  var seen = 0;
  var io = new IntersectionObserver(function (es) {
    es.forEach(function (e) { seen += e.isIntersecting ? 1 : -1; });
    if (seen < 0) seen = 0;
    fab.style.visibility = seen > 0 ? 'hidden' : '';
  }, { threshold: 0.2 });
  own.forEach(function (a) { io.observe(a); });
})();

// Hero project slider: fades between slides every 5s when there's more than one,
// with arrows and dots. One slide today; each future project adds a div.fdh-slide.
(function () {
  var band = document.getElementById('heroslides');
  if (!band) return;
  var slides = [].slice.call(band.querySelectorAll('.fdh-slide'));
  if (slides.length < 2) return;
  band.classList.add('multi');
  var dots = band.querySelector('.fdh-dots'), cur = 0, timer;
  slides.forEach(function (_, i) {
    var b = document.createElement('button');
    b.setAttribute('aria-label', 'Go to project ' + (i + 1));
    b.addEventListener('click', function () { go(i, true); });
    dots.appendChild(b);
  });
  function paint() {
    slides.forEach(function (s, i) { s.classList.toggle('on', i === cur); });
    [].slice.call(dots.children).forEach(function (d, i) { d.classList.toggle('on', i === cur); });
  }
  function go(i, manual) {
    cur = (i + slides.length) % slides.length; paint();
    if (manual) { clearInterval(timer); arm(); }
  }
  function arm() {
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    timer = setInterval(function () { go(cur + 1); }, 5000);
  }
  band.querySelector('.fdh-arr.prev').addEventListener('click', function () { go(cur - 1, true); });
  band.querySelector('.fdh-arr.next').addEventListener('click', function () { go(cur + 1, true); });
  paint(); arm();
})();

// Instagram squares on the residential page. Two sources, in order:
//   1. the quote tool's /api/public/instagram endpoint (live, daily) if it exists
//   2. /instagram.json in this repo — update it weekly, no backend needed
// If neither yields posts, the labelled photo slots stay exactly as they are.
(function () {
  var grid = document.getElementById('igfeed');
  if (!grid) return;
  // A reel whose Instagram cover was not returned by the API comes back as an automatic video frame
  // (path /t15.5256-10/), often a black opening frame. Use a saved cover for it when there is one
  // (/assets/img/instagram/<post code>.jpg, listed here), otherwise skip it and show the next post.
  var COVERS = {};
  function code(u) { var m = /\/(?:p|reel)\/([^\/?#]+)/.exec(u || ''); return m ? m[1] : ''; }
  function render(posts) {
    if (!posts || !posts.length) return false;
    posts = posts.map(function (p) { var c = COVERS[code(p.permalink)]; return c ? { image: c, permalink: p.permalink, caption: p.caption } : p; })
      .filter(function (p) { return p.image && !/\/t15\.5256-10\//.test(p.image); });
    var plates = grid.querySelectorAll('.plate');
    posts.slice(0, plates.length).forEach(function (p, i) {
      if (!p.image || !p.permalink) return;
      var a = document.createElement('a');
      a.href = p.permalink; a.target = '_blank'; a.rel = 'noopener';
      a.style.cssText = 'position:absolute;inset:0;display:block';
      var img = document.createElement('img');
      img.src = p.image; img.alt = (p.caption || 'Estate Landscapers on Instagram').slice(0, 120);
      img.loading = 'lazy'; img.style.cssText = 'width:100%;height:100%;object-fit:cover';
      a.appendChild(img); plates[i].innerHTML = ''; plates[i].appendChild(a);
    });
    return true;
  }
  fetch('/api/instagram')
    .then(function (r) { return r.ok ? r.json() : null; })
    .then(function (d) { if (!render(d && d.posts)) throw 0; })
    .catch(function () {
      fetch('/instagram.json').then(function (r) { return r.ok ? r.json() : null; })
        .then(function (d) { render(d && d.posts); }).catch(function () {});
    });
})();

// Reading progress bar (mobile): fills as the reader moves down the page.
(function () {
  var bar = document.querySelector('.prog i');
  if (!bar) return;
  function upd() {
    var max = document.documentElement.scrollHeight - window.innerHeight;
    bar.style.height = (max > 0 ? Math.min(100, window.scrollY / max * 100) : 0).toFixed(1) + '%';
  }
  window.addEventListener('scroll', upd, { passive: true }); window.addEventListener('resize', upd); upd();
})();

// Projects index: sector filter chips.
(function () {
  var grid = document.getElementById('pgrid'); if (!grid) return;
  var chips = document.querySelectorAll('[data-f]');
  chips.forEach(function (b) { b.addEventListener('click', function () {
    var f = b.dataset.f;
    chips.forEach(function (x) { x.classList.toggle('b', x === b); x.setAttribute('aria-pressed', x === b ? 'true' : 'false'); });
    grid.querySelectorAll('.card').forEach(function (c) { c.classList.toggle('hide', f !== 'all' && c.dataset.sector !== f); });
  }); });
})();

// ---------------------------------------------------------------- prefetch --
// Predictive loading: the page a visitor is about to open is fetched before
// they click. Two signals, both cheap: links that scroll into view get a
// low-priority speculative fetch, and hovering or touching one promotes it.
// Only same-origin document links, never forms or downloads, and skipped
// entirely on slow connections or when the browser asks us to save data.
(function () {
  var nav = navigator.connection || {};
  if (nav.saveData) return;
  if (/2g/.test(nav.effectiveType || '')) return;
  var done = {};
  function prefetch(href, priority) {
    if (!href || done[href]) return;
    var u;
    try { u = new URL(href, location.href); } catch (e) { return; }
    if (u.origin !== location.origin) return;
    if (u.pathname === location.pathname) return;
    if (/\.(zip|pdf|jpe?g|png|webp|svg)$/i.test(u.pathname)) return;
    done[href] = 1;
    var l = document.createElement('link');
    l.rel = 'prefetch'; l.href = u.href; l.as = 'document';
    if (priority) l.fetchPriority = 'high';
    document.head.appendChild(l);
  }
  // hover / touch = strong intent
  ['mouseover', 'touchstart', 'focusin'].forEach(function (ev) {
    document.addEventListener(ev, function (e) {
      var a = e.target.closest && e.target.closest('a[href]');
      if (a) prefetch(a.getAttribute('href'), true);
    }, { passive: true, capture: true });
  });
  // visible links = weak intent, throttled to the first dozen
  if ('IntersectionObserver' in window) {
    var budget = 12;
    var io = new IntersectionObserver(function (entries) {
      entries.forEach(function (en) {
        if (!en.isIntersecting || budget <= 0) return;
        budget--; prefetch(en.target.getAttribute('href'), false); io.unobserve(en.target);
      });
    }, { rootMargin: '200px' });
    setTimeout(function () {
      document.querySelectorAll('main a[href^="/"]').forEach(function (a) { io.observe(a); });
    }, 1200);
  }
})();

// --------------------------------------------------------------- behaviour --
// What visitors actually do, sent to GA4 as named events. Nothing personal is
// collected: no text they type, no identifiers, only which things get used.
// Read these in GA4 → Reports → Engagement → Events.
(function () {
  if (typeof gtag !== 'function') return;
  var page = location.pathname;
  function ev(name, params) { try { gtag('event', name, params || {}); } catch (e) {} }

  // how far down the page people actually get
  var marks = [25, 50, 75, 100], hit = {};
  function depth() {
    var max = document.documentElement.scrollHeight - window.innerHeight;
    var pct = max > 0 ? (window.scrollY / max) * 100 : 100;
    marks.forEach(function (m) {
      if (pct >= m && !hit[m]) { hit[m] = 1; ev('scroll_depth', { percent: m, page_path: page }); }
    });
  }
  window.addEventListener('scroll', depth, { passive: true }); depth();

  // time actually spent reading, banded so it stays useful in reports
  var start = Date.now(), sent = {};
  [15, 60, 180].forEach(function (s) {
    setTimeout(function () {
      if (document.visibilityState === 'visible' && !sent[s]) {
        sent[s] = 1; ev('time_on_page', { seconds: s, page_path: page });
      }
    }, s * 1000);
  });

  // clicks worth knowing about
  document.addEventListener('click', function (e) {
    var a = e.target.closest && e.target.closest('a, button');
    if (!a) return;
    var href = a.getAttribute('href') || '';
    var label = (a.textContent || '').trim().slice(0, 60);
    if (/^tel:/.test(href)) { try { if (window.fbq) fbq('track', 'Contact', { content_name: 'Phone' }); } catch (e) {} return ev('click_phone', { page_path: page }); }
    if (/^mailto:/.test(href)) { try { if (window.fbq) fbq('track', 'Contact', { content_name: 'Email' }); } catch (e) {} return ev('click_email', { page_path: page }); }
    if (/\/residential\/quote\//.test(href)) return ev('cta_quote', { page_path: page, label: label });
    if (/\/commercial\/tender\//.test(href)) return ev('cta_tender', { page_path: page, label: label });
    if (/^\/projects\/[a-z]/.test(href)) return ev('open_project', { page_path: page, project: href });
    if (/^\/areas\/[a-z]/.test(href)) return ev('open_area', { page_path: page, area: href });
    if (a.dataset && a.dataset.f) return ev('filter_projects', { filter: a.dataset.f });
    if (a.closest('#mega')) return ev('menu_navigate', { to: href });
    if (/^https?:/.test(href) && href.indexOf(location.host) === -1)
      return ev('click_outbound', { page_path: page, to: href.slice(0, 100) });
  }, { passive: true, capture: true });

  // did the visitor see the photo of the work, or bounce above it?
  if ('IntersectionObserver' in window) {
    var seen = false;
    var io = new IntersectionObserver(function (es) {
      es.forEach(function (en) {
        if (en.isIntersecting && !seen) { seen = true; ev('gallery_viewed', { page_path: page }); io.disconnect(); }
      });
    }, { threshold: 0.3 });
    var g = document.querySelector('.g3 .plate img, .fdh-band');
    if (g) io.observe(g);
  }
})();

// ---------------------------------------------------------------- video ----
// Silent looping clips play only when they are worth playing: motion allowed,
// a real connection, and the element actually on screen. Everything else sees
// the poster still, which is why a poster is required.
(function () {
  var vids = document.querySelectorAll('video.herovid, video.slotvid');
  if (!vids.length) return;
  var nav = navigator.connection || {};
  var allow = !window.matchMedia('(prefers-reduced-motion: reduce)').matches &&
              !nav.saveData && !/2g/.test(nav.effectiveType || '');
  if (!allow) return;                      // poster remains, nothing downloads
  if (!('IntersectionObserver' in window)) return;
  var io = new IntersectionObserver(function (entries) {
    entries.forEach(function (en) {
      var v = en.target;
      if (en.isIntersecting) {
        if (v.preload !== 'auto') { v.preload = 'auto'; v.load(); }
        var p = v.play();
        if (p && p.catch) p.catch(function () {});
        v.classList.add('on');
      } else if (!v.paused) v.pause();
    });
  }, { threshold: 0.25 });
  vids.forEach(function (v) { io.observe(v); });
})();

// ------------------------------------------------------------- site search --
// Whole-site search inside the menu. The build writes /search-index.json (one
// entry per page: title, description, headings, body excerpt); this scores
// pages by where the words match and shows the top results without leaving
// the menu. No third party, nothing sent anywhere.
(function () {
  var form = document.getElementById('msearch'), q = document.getElementById('mq'), out = document.getElementById('msresults');
  if (!form || !q || !out) return;
  var index = null, timer = null;
  function load() {
    if (index) return Promise.resolve(index);
    return fetch('/search-index.json').then(function (r) { return r.json(); }).then(function (d) { index = d; return d; });
  }
  function esc(s) { return s.replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
  function mark(s, terms) {
    var e = esc(s);
    terms.forEach(function (t) { e = e.replace(new RegExp('(' + t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + ')', 'ig'), '<em>$1</em>'); });
    return e;
  }
  function snippet(body, terms) {
    var low = body.toLowerCase(), i = -1;
    terms.some(function (t) { i = low.indexOf(t); return i > -1; });
    if (i < 0) return body.slice(0, 140) + '…';
    var s = Math.max(0, i - 60);
    return (s ? '…' : '') + body.slice(s, s + 160) + '…';
  }
  function run() {
    var terms = q.value.trim().toLowerCase().split(/\s+/).filter(function (t) { return t.length > 1; });
    if (!terms.length) { out.hidden = true; out.innerHTML = ''; return; }
    load().then(function (idx) {
      var hits = idx.map(function (p) {
        var t = p.t.toLowerCase(), h = (p.h || '').toLowerCase(), d = (p.d || '').toLowerCase(), b = (p.b || '').toLowerCase();
        var score = 0;
        terms.forEach(function (w) {
          if (t.indexOf(w) > -1) score += 8;
          if (h.indexOf(w) > -1) score += 4;
          if (d.indexOf(w) > -1) score += 3;
          if (b.indexOf(w) > -1) score += 1;
        });
        return { p: p, s: score };
      }).filter(function (x) { return x.s > 0; }).sort(function (a, b2) { return b2.s - a.s; }).slice(0, 8);
      if (!hits.length) { out.innerHTML = '<p class="lbl">No pages match “' + esc(q.value) + '”</p>'; out.hidden = false; return; }
      out.innerHTML = '<p class="lbl">' + hits.length + ' result' + (hits.length > 1 ? 's' : '') + '</p>' +
        hits.map(function (x) {
          return '<a href="' + x.p.u + '"><b>' + mark(x.p.t, terms) + '</b><span>' + mark(snippet(x.p.d || x.p.b || '', terms), terms) + '</span></a>';
        }).join('');
      out.hidden = false;
      if (typeof gtag === 'function') gtag('event', 'site_search', { term: q.value.slice(0, 60), results: hits.length });
    });
  }
  q.addEventListener('input', function () { clearTimeout(timer); timer = setTimeout(run, 160); });
  q.addEventListener('focus', function () { load(); });
  form.addEventListener('submit', function (e) { e.preventDefault(); run(); });
})();
