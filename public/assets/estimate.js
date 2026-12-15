// Estate Landscapers: the online estimator.
//
// The questions, the number and the booking all come from the quote tool. This file is
// the screens: one question at a time, big targets, answers saved as they go, and a
// heartbeat so the tool knows how long the client spent where. No framework, no build.
(function () {
  'use strict';
  var root = document.getElementById('estimator'); if (!root) return;
  var app = document.getElementById('estApp');
  var API = root.dataset.endpoint;
  // 'start' = the quote page: details first, then straight into the questions, no code needed.
  // 'code' = /estimate/: the code from the email, for coming back.
  var MODE = root.dataset.mode === 'start' ? 'start' : 'code';
  var qs = new URLSearchParams(location.search);

  // ---- state --------------------------------------------------------------------------
  var S = { token: null, vk: null, first: '', steps: [], sizes: [], answers: {}, reactions: [], expires: null,
    completed: false, booked: false, i: 0, screen: 'gate', result: null, slots: null, email: qs.get('e') || '', uploaded: 0 };
  try { S.vk = localStorage.getItem('el_vk'); if (!S.vk) { S.vk = 'v' + Date.now().toString(36) + Math.random().toString(36).slice(2, 10); localStorage.setItem('el_vk', S.vk); } } catch (e) { S.vk = 'v' + Date.now().toString(36); }
  try { S.token = sessionStorage.getItem('el_est_token'); } catch (e) {}

  // Where this visitor came from (ad click id, campaign tags, landing page) goes with the
  // request that creates the enquiry, so the quote tool can tell an ad lead from a direct one.
  function attrib(b) {
    try {
      var at = window.elAttribution ? window.elAttribution() : null;
      if (!at) { var q = new URLSearchParams(location.search), u = {}; ['utm_source','utm_medium','utm_campaign','utm_term','utm_content','gclid','gbraid','wbraid','fbclid'].forEach(function (k) { if (q.get(k)) u[k] = q.get(k); });
        try { var s = JSON.parse(sessionStorage.getItem('el_utm') || '{}'); if (Object.keys(s).length) u = s; } catch (e1) {}
        at = { utm: u, page: location.pathname }; }
      b.utm = at.utm; b.page = at.page;
      if (at.utm.gclid) b.gclid = at.utm.gclid;
      if (at.utm.fbclid) b.fbclid = at.utm.fbclid;
    } catch (e) {}
    return b;
  }
  function api(path, body, method) {
    if (body && (path === '/start' || path === '/start-now')) attrib(body);
    var h = { 'Content-Type': 'application/json', 'X-Est-Visitor': S.vk };
    if (S.token) h['X-Est-Token'] = S.token;
    return fetch(API + path, { method: method || (body ? 'POST' : 'GET'), headers: h, body: body ? JSON.stringify(body) : undefined })
      .then(function (r) { return r.json().then(function (j) { if (!r.ok) { var e = new Error(j.error || 'Something went wrong'); e.status = r.status; e.paused = !!j.paused; if (e.paused) paused(j.error); throw e; } return j; }); });
  }
  // The tool can switch the estimator off from Settings. Every call then answers 503 with
  // paused:true; the page shows one honest screen and points at the quote form.
  function paused(msg) {
    setScreen('paused');
    h(frame({ body: '<p class="eyebrow">Free online estimate</p><h1>The estimator is taking a short break.</h1>' +
      '<p class="est-hint">' + esc(msg || 'It will be back shortly.') + '</p>' +
      '<p class="est-hint">Call us on <a href="tel:0414147008">0414 147 008</a> or email enquiry@estatelandscapers.com.au and we will take it from there.</p>' +
      '<div class="btn-row"><a class="btn" href="tel:0414147008">Call 0414 147 008</a><a class="btn btn-o" href="/contact/">Contact us</a></div>' }));
  }
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
  function ga(name, p) { try { if (window.gtag) window.gtag('event', name, p || {}); } catch (e) {} }
  // Google Ads conversion (no-op until the Ads IDs are set in site.js).
  function conv(kind, b, value) { try { if (window.estateConversion) window.estateConversion(kind, b ? { email: b.email, phone: b.phone } : null, value); } catch (e) {} }
  // The same step reported to the Meta pixel (Lead / QualifiedEstimate / Schedule; see site.js).
  function meta(kind, value, tier) { try { if (window.estateMeta) window.estateMeta(kind, value, tier); } catch (e) {} }

  // ---- heartbeat: seconds on each screen, every 15 s while the page is in front of them ----
  var hb = { screen: 'gate', since: Date.now(), acc: {} };
  function tick() {
    if (document.visibilityState !== 'visible') { hb.since = Date.now(); return; }
    var now = Date.now(), sec = Math.round((now - hb.since) / 1000); hb.since = now;
    if (sec > 0) hb.acc[hb.screen] = (hb.acc[hb.screen] || 0) + sec;
  }
  function flush() {
    tick();
    var keys = Object.keys(hb.acc); if (!keys.length || !S.token) return;
    var total = 0; keys.forEach(function (k) { total += hb.acc[k]; });
    var payload = { seconds: total, screens: hb.acc }; hb.acc = {};
    api('/event', { type: 'heartbeat', payload: payload }).catch(function () {});
  }
  setInterval(flush, 15000);
  document.addEventListener('visibilitychange', function () { if (document.visibilityState === 'hidden') flush(); else hb.since = Date.now(); });
  window.addEventListener('pagehide', flush);
  function setScreen(name) { tick(); hb.screen = name; S.screen = name; shown = null; focus(name); }

  // ---- focus mode (quote page only) ------------------------------------------------------
  // Once someone starts, the page becomes just the estimator: the sections below, the menu and the
  // full footer are hidden (CSS: body.est-focus). The start screen brings them all back.
  var FOCUS = MODE === 'start', focusOn = false;
  if (FOCUS) {
    root.querySelector('.est-shell').insertAdjacentHTML('beforeend', '<p class="est-trust"><span class="est-star">★</span> 5.0 on Google · Licensed · $20M insured</p>');
    root.insertAdjacentHTML('afterend', '<div class="est-minifoot"><div class="shell">© Estate Landscapers · ABN 94 636 443 108 · LIC 487076C · <a href="/privacy/">Privacy</a> · <a href="/terms/">Terms</a></div></div>');
    // Logo during the estimator: ask before leaving. Wording depends on whether answers are saved yet
    // (they are once the emailed code has been entered, so S.token is set).
    var logo = document.querySelector('.hd a[href="/"]');
    if (logo) logo.addEventListener('click', function (e) {
      if (!focusOn) return;
      e.preventDefault();
      var saved = !!S.token || S.screen === 'code';
      var m = document.createElement('div'); m.className = 'est-leave'; m.setAttribute('role', 'dialog'); m.setAttribute('aria-modal', 'true');
      m.innerHTML = '<div class="est-leave-box"><h2>' + (saved ? 'Leave your estimate?' : 'Leave now? Your details will be lost.') + '</h2><p>' +
        (S.token ? 'Your answers so far are saved. To pick up where you left off, use the 4-digit code we sent you. You will not see your price range until you finish.'
               : saved ? 'Your 4-digit code is in your email and your texts. Use it any time to come back and answer the questions. You will not see your price range until you finish.'
               : 'Nothing is saved until you enter the code we send you, so what you have typed will be cleared. It takes under 10 minutes to see your price range.') +
        '</p><div class="est-leave-row"><button type="button" class="btn" id="lStay">Keep going</button><button type="button" class="btn btn-o" id="lGo">Leave anyway</button></div></div>';
      document.body.appendChild(m);
      var close = function () { m.remove(); };
      m.querySelector('#lStay').addEventListener('click', close);
      m.querySelector('#lGo').addEventListener('click', function () { ga('estimate_left_via_logo', { saved: saved }); location.href = '/'; });
      m.addEventListener('click', function (ev) { if (ev.target === m) close(); });
      document.addEventListener('keydown', function esc(ev) { if (ev.key === 'Escape') { close(); document.removeEventListener('keydown', esc); } });
      m.querySelector('#lStay').focus();
    });
    // Phone back button: step back inside the estimator instead of leaving the site.
    window.addEventListener('popstate', function () {
      if (!focusOn) return;
      var b = app.querySelector('.est-foot .btn-o, #dBack, #cBack, #qBack, #rBack, #gBack, #kBack, #xBack, #bEdit');
      if (b) b.click();
    });
  }
  function focus(name) {
    if (!FOCUS) return;
    focusOn = name !== 'intro';
    document.body.classList.toggle('est-focus', focusOn);
  }
  function remember() { if (focusOn) { try { history.pushState({ est: S.screen }, ''); } catch (e) {} } }

  // ---- which questions apply ------------------------------------------------------------
  function applicable() {
    return S.steps.filter(function (s) {
      if (!s.showIf) return true;
      return Object.keys(s.showIf).every(function (k) { return s.showIf[k].indexOf(S.answers[k]) >= 0; });
    });
  }
  function answered(s) {
    var v = S.answers[s.key];
    if (s.type === 'sizes') return Object.keys(S.answers.sizes || {}).length > 0;
    if (s.type === 'multi') return Array.isArray(v) && v.length > 0;
    return v !== undefined && v !== null && v !== '';
  }

  // ---- render ---------------------------------------------------------------------------
  function h(html) { app.innerHTML = html; remember(); setTimeout(announce, 0); app.classList.toggle('is-intro', !!app.querySelector('.est-intro')); window.scrollTo({ top: Math.max(0, app.getBoundingClientRect().top + window.scrollY - 90), behavior: 'smooth' }); }
  function frame(opts) {
    var pct = opts.pct == null ? null : Math.round(opts.pct);
    return '<div class="est-card">' +
      '<div class="est-top"><span class="est-brand">ESTATE <em>·</em></span><span class="est-count">' + esc(opts.count || '') + '</span></div>' +
      (pct == null ? '' : '<div class="est-prog"><i style="width:' + pct + '%"></i></div>') +
      '<div class="est-body">' + opts.body + '</div>' +
      (opts.foot ? '<div class="est-foot">' + opts.foot + '</div>' : '') + '</div>';
  }
  var BTN = function (id, label, outline) { return '<button type="button" class="btn' + (outline ? ' btn-o' : '') + '" id="' + id + '">' + label + '</button>'; };

  // ---- the gate -------------------------------------------------------------------------
  function gate(msg, mode) {
    setScreen('gate');
    mode = mode || (S.email ? 'code' : 'code');
    if (mode === 'code' && !msg) funnel('est_code_view');
    var codeForm = '<p class="eyebrow">Free online estimate</p><h1>Enter your 4-digit code</h1>' +
      '<p class="est-hint">It is in the email and the text we sent you. Your answers are saved, so you can come back any time.</p>' +
      (msg ? '<p class="est-err">' + esc(msg) + '</p>' : '') +
      '<div class="field"><label for="gEmail">Email the code was sent to</label><input id="gEmail" type="email" inputmode="email" autocomplete="email" value="' + esc(S.email) + '" placeholder="you@example.com"></div>' +
      '<div class="field"><label for="gCode">Access code</label><input id="gCode" type="text" inputmode="numeric" pattern="[0-9]*" maxlength="4" autocomplete="one-time-code" class="est-code" placeholder="0000"></div>' +
      '<div class="btn-row"><button type="button" class="btn" id="gGo">Continue</button></div>' +
      '<p class="est-links"><a href="#" id="gNo">I don\'t have a code yet</a> · <a href="#" id="gResend">Resend my code</a></p>';
    var getForm = '<p class="eyebrow">Free online estimate</p><h1>Get your code</h1>' +
      '<p class="est-hint">We send you a 4-digit code straight away, by email and by text if you give your mobile. It opens the estimator, and your answers are saved as you go.</p>' +
      (msg ? '<p class="est-err">' + esc(msg) + '</p>' : '') +
      '<div class="field"><label for="sName">Your name</label><input id="sName" autocomplete="name"></div>' +
      '<div class="field"><label for="sEmail">Email</label><input id="sEmail" type="email" inputmode="email" autocomplete="email" value="' + esc(S.email) + '"></div>' +
      '<div class="field"><label for="sPhone">Mobile <span class="opt">optional</span></label><input id="sPhone" type="tel" inputmode="tel" autocomplete="tel"></div>' +
      '<div class="field"><label for="sSuburb">Suburb</label><input id="sSuburb" autocomplete="address-level2"></div>' +
      '<input type="text" name="website" id="sWeb" tabindex="-1" autocomplete="off" style="position:absolute;left:-9999px" aria-hidden="true">' +
      '<div class="btn-row"><button type="button" class="btn" id="sGo">Send me the code</button></div>' +
      '<p class="est-links"><a href="#" id="sHave">I already have a code</a></p>';
    h(frame({ body: mode === 'get' ? getForm : codeForm }));
    if (mode === 'get') {
      document.getElementById('sHave').addEventListener('click', function (e) { e.preventDefault(); gate(null, 'code'); });
      document.getElementById('sGo').addEventListener('click', function () {
        var b = { name: document.getElementById('sName').value.trim(), email: document.getElementById('sEmail').value.trim(), phone: document.getElementById('sPhone').value.trim(), suburb: document.getElementById('sSuburb').value.trim(), website: document.getElementById('sWeb').value };
        if (!b.name || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(b.email)) return gate('Your name and a valid email are needed: the code is sent to you.', 'get');
        var ep = window.elEmail && elEmail.problem(b.email); if (ep) return gate(ep, 'get');
        if (b.phone && !mobile(b.phone)) return gate(MOBILE_MSG, 'get');
        if (b.phone) b.phone = mobile(b.phone);
        this.disabled = true; this.textContent = 'Sending…';
        api('/start', b).then(function (r) { S.email = b.email; ga('estimate_code_requested'); conv('lead', b); meta('lead'); sent(r.email); })
          .catch(function (e) { if (!e.paused) gate(e.message, 'get'); });
      });
    } else {
      document.getElementById('gNo').addEventListener('click', function (e) { e.preventDefault(); location.href = root.dataset.self || '/residential/quote/'; });
      document.getElementById('gResend').addEventListener('click', function (e) {
        e.preventDefault(); var em = document.getElementById('gEmail').value.trim();
        if (!em) return gate('Enter your email first, then tap Resend.');
        api('/resend', { email: em }).then(function () { S.email = em; sent(em); }).catch(function () { sent(em); });
      });
      var go = function () {
        var em = document.getElementById('gEmail').value.trim(), code = document.getElementById('gCode').value.replace(/\D/g, '');
        if (!em || code.length !== 4) return gate('Enter your email and the 4-digit code we sent you.');
        document.getElementById('gGo').disabled = true;
        api('/auth', { code: code, email: em, vk: S.vk, touch: 'ontouchstart' in window }).then(function (r) {
          S.token = r.token; try { sessionStorage.setItem('el_est_token', r.token); } catch (x) {}
          S.email = em; S.first = r.first || ''; S.steps = r.steps; S.sizes = r.sizes; S.answers = r.answers || {}; S.reactions = r.reactions; S.small = !!r.small; S.expires = r.expires;
          S.completed = !!r.completed; S.booked = !!r.booked; S.saved = r.saved || 0;
          ga('estimate_opened'); funnel('est_code_ok'); began(S.saved > 0 || S.completed ? 'return' : 'code');
          welcome();
        }).catch(function (e) { if (!e.paused) gate(e.message); });
      };
      document.getElementById('gGo').addEventListener('click', go);
      document.getElementById('gCode').addEventListener('keydown', function (e) { if (e.key === 'Enter') go(); });
      (S.email ? document.getElementById('gCode') : document.getElementById('gEmail')).focus();
    }
  }
  function sent(masked) {
    setScreen('gate');
    h(frame({ body: '<p class="eyebrow">Check your email and phone</p><h1>Your code is on its way</h1>' +
      '<p class="est-hint">We sent a 4-digit code to <b>' + esc(masked || S.email) + '</b>, and by text if you gave your mobile. It can take a minute. Check junk if the email is not there.</p>' +
      '<div class="btn-row"><button type="button" class="btn" id="sBack">I have the code</button></div>' }));
    document.getElementById('sBack').addEventListener('click', function () { gate(null, 'code'); });
  }

  // ---- start mode: the quote page ----------------------------------------------------------
  // Thank-you note and the accuracy line, then details, then the questions on the same visit.
  // The first view is written into the page HTML (src/pages/residential/quote.html) so it paints at
  // once and nothing moves when this script arrives. We keep a copy to bring back on "Back".
  var introSeen = false, introCopy = '';
  function intro() {
    setScreen('intro');
    var pre = app.querySelector('.est-intro');
    if (!introSeen && pre) { introCopy = pre.outerHTML; }
    else if (introCopy) { h(introCopy); }
    introSeen = true;
    document.getElementById('iGo').addEventListener('click', function () { details(); });
    document.getElementById('iGuide').addEventListener('click', function (e) { e.preventDefault(); guide(function () { intro(); }); });
  }
  // An Australian phone number, 10 digits: a mobile (04) or a landline with its area code
  // (02, 03, 07, 08). Spaces, dashes and a +61 / 61 prefix are accepted and tidied to
  // 0XXXXXXXXX. Returns '' when it is not one.
  function mobile(v) {
    var d = String(v || '').replace(/\D/g, '');
    if (/^61[23478]\d{8}$/.test(d)) d = '0' + d.slice(2);
    else if (/^610[23478]\d{8}$/.test(d)) d = d.slice(2);
    return /^0[23478]\d{8}$/.test(d) ? d : '';
  }
  var MOBILE_MSG = 'Please enter a valid Australian phone number: 10 digits, a mobile starting with 04 (for example 0412 345 678) or a landline with its area code (for example 02 9876 5432).';
  function details(msg, keep) {
    setScreen('details');
    keep = keep || {};
    var body = '<p class="est-sec">Your details</p><h2 class="est-q">Who are we quoting for?</h2>' +
      (msg ? '<p class="est-err">' + esc(msg) + '</p>' : '') +
      '<div class="field"><label for="dName">Your name</label><input id="dName" autocomplete="name" value="' + esc(keep.name || '') + '"></div>' +
      '<div class="field"><label for="dPhone">Phone</label><input id="dPhone" type="tel" inputmode="numeric" autocomplete="tel" maxlength="16" placeholder="04XX XXX XXX" value="' + esc(keep.phone || '') + '"></div>' +
      '<div class="field"><label for="dEmail">Email</label><input id="dEmail" type="email" inputmode="email" autocomplete="email" value="' + esc(keep.email || S.email) + '"><span class="est-fine">Your ballpark and your quote go here.</span></div>' +
      '<div class="field est-ac"><label for="dAddr">Site address <span class="opt">optional</span></label><input id="dAddr" autocomplete="street-address" value="' + esc(keep.address || '') + '" placeholder="If you have it"></div>' +
      '<div class="field"><label for="dSuburb">Suburb</label><input id="dSuburb" autocomplete="address-level2" value="' + esc(keep.suburb || '') + '"></div>' +
      '<input type="text" name="website" id="dWeb" tabindex="-1" autocomplete="off" style="position:absolute;left:-9999px" aria-hidden="true">' +
      '<p class="est-fine">By continuing you agree to be contacted about your enquiry. Details go to our team only, see the <a href="/privacy/">privacy policy</a>.</p>';
    h(frame({ count: 'Your details', pct: 4, body: body, foot: BTN('dBack', 'Back', true) + BTN('dGo', 'Send me the code') }));
    document.getElementById('dBack').addEventListener('click', function () { intro(); });
    document.getElementById('dName').focus();
    addrSuggest(document.getElementById('dAddr'), document.getElementById('dSuburb'));
    document.getElementById('dGo').addEventListener('click', function () {
      var b = { name: document.getElementById('dName').value.trim(), phone: document.getElementById('dPhone').value.trim(), email: document.getElementById('dEmail').value.trim(),
        suburb: document.getElementById('dSuburb').value.trim(), address: document.getElementById('dAddr').value.trim(), website: document.getElementById('dWeb').value, vk: S.vk, touch: 'ontouchstart' in window };
      if (!b.name || !b.phone || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(b.email) || !b.suburb) return details('Your name, phone, a valid email and your suburb are needed so we can save your answers and call you back.', b);
      var ep = window.elEmail && elEmail.problem(b.email); if (ep) return details(ep, b);
      if (!mobile(b.phone)) return details(MOBILE_MSG, b);
      b.phone = mobile(b.phone);
      var btn = this; btn.disabled = true; btn.textContent = 'One moment…';
      api('/start-now', b).then(function (r) {
        S.email = b.email; S.detail = b; ga('estimate_code_requested', { via: 'quote_page' }); conv('lead', b); meta('lead');
        codeScreen(r.email);
      }).catch(function (e) { if (!e.paused) details(e.message, b); });
    });
  }
  // ---- address suggestions -------------------------------------------------------------------
  // Type 3+ letters, real addresses drop down (Google, through our Worker at /api/places/*).
  // Picking one fills the address and the suburb. Typing your own still works: nothing is
  // forced, and if the lookup is off or fails the box is just a text box again.
  function addrSuggest(inp, sub) {
    if (!inp || !window.fetch) return;
    var wrap = inp.parentNode, lid = inp.id + 'List', list = document.createElement('ul');
    var items = [], act = -1, timer = 0, seq = 0, off = false, last = '';
    var tok = function () { return (window.crypto && crypto.randomUUID) ? crypto.randomUUID() : 's' + Date.now().toString(36) + Math.random().toString(36).slice(2); };
    var session = tok();
    list.id = lid; list.className = 'est-ac-list'; list.setAttribute('role', 'listbox'); list.setAttribute('aria-label', 'Suggested addresses'); list.hidden = true;
    wrap.appendChild(list);
    var live = document.createElement('span'); live.className = 'est-sr'; live.setAttribute('aria-live', 'polite'); wrap.appendChild(live);
    inp.setAttribute('role', 'combobox'); inp.setAttribute('aria-autocomplete', 'list'); inp.setAttribute('aria-expanded', 'false');
    inp.setAttribute('aria-controls', lid); inp.setAttribute('autocomplete', 'off'); inp.setAttribute('spellcheck', 'false');
    inp.placeholder = 'Start typing, then pick from the list';
    function close() { list.hidden = true; inp.setAttribute('aria-expanded', 'false'); inp.removeAttribute('aria-activedescendant'); act = -1; }
    function mark(i) {
      act = i;
      Array.prototype.forEach.call(list.querySelectorAll('[role=option]'), function (li, k) { li.setAttribute('aria-selected', k === i ? 'true' : 'false'); });
      if (i >= 0) { inp.setAttribute('aria-activedescendant', lid + '-' + i); var el = document.getElementById(lid + '-' + i); if (el && el.scrollIntoView) el.scrollIntoView({ block: 'nearest' }); }
      else inp.removeAttribute('aria-activedescendant');
    }
    function show(arr) {
      items = arr; act = -1;
      if (!arr.length) { close(); live.textContent = ''; return; }
      list.innerHTML = arr.map(function (x, i) {
        return '<li role="option" id="' + lid + '-' + i + '" aria-selected="false"><b>' + esc(x.main) + '</b>' + (x.sub ? '<span>' + esc(x.sub) + '</span>' : '') + '</li>';
      }).join('') + '<li class="est-ac-by" aria-hidden="true">Powered by Google</li>';
      list.hidden = false; inp.setAttribute('aria-expanded', 'true');
      live.textContent = arr.length + (arr.length === 1 ? ' address' : ' addresses') + ' found. Use the arrow keys to choose.';
    }
    function pick(i) {
      var x = items[i]; if (!x) return;
      inp.value = x.main + (x.sub ? ', ' + x.sub : ''); last = inp.value; close();
      var mine = ++seq;
      fetch('/api/places/detail?id=' + encodeURIComponent(x.id) + '&s=' + encodeURIComponent(session))
        .then(function (r) { return r.ok ? r.json() : null; })
        .then(function (d) {
          if (!d || mine !== seq) return;
          if (d.address) { inp.value = d.address; last = d.address; }
          if (d.suburb && sub) sub.value = d.suburb;
        }).catch(function () {})
        .then(function () { session = tok(); });   // a pick ends the billing session
    }
    function ask() {
      var q = inp.value.trim();
      if (off || q.length < 3 || q === last) { if (q.length < 3) show([]); return; }
      var mine = ++seq;
      fetch('/api/places/suggest?q=' + encodeURIComponent(q) + '&s=' + encodeURIComponent(session))
        .then(function (r) { if (r.status === 503 || r.status === 403) off = true; return r.ok ? r.json() : { list: [] }; })
        .then(function (d) { if (mine === seq && document.activeElement === inp) show(d.list || []); })
        .catch(function () {});
    }
    inp.addEventListener('input', function () { last = ''; clearTimeout(timer); timer = setTimeout(ask, 220); });
    inp.addEventListener('keydown', function (e) {
      if (list.hidden) { if (e.key === 'ArrowDown' && items.length) { list.hidden = false; inp.setAttribute('aria-expanded', 'true'); mark(0); e.preventDefault(); } return; }
      if (e.key === 'ArrowDown') { mark((act + 1) % items.length); e.preventDefault(); }
      else if (e.key === 'ArrowUp') { mark(act <= 0 ? items.length - 1 : act - 1); e.preventDefault(); }
      else if (e.key === 'Enter') { if (act >= 0) { pick(act); e.preventDefault(); } }
      else if (e.key === 'Escape') { close(); e.preventDefault(); }
      else if (e.key === 'Tab') { close(); }
    });
    list.addEventListener('mousedown', function (e) { e.preventDefault(); });   // keep focus in the box
    list.addEventListener('click', function (e) {
      var li = e.target.closest ? e.target.closest('[role=option]') : null;
      if (li) { pick(+li.id.slice(lid.length + 1)); inp.focus(); }
    });
    list.addEventListener('mousemove', function (e) { var li = e.target.closest ? e.target.closest('[role=option]') : null; if (li) mark(+li.id.slice(lid.length + 1)); });
    inp.addEventListener('blur', function () { setTimeout(close, 120); });
  }
  // The code we just emailed is the gate: it proves the email is real before the questions start.
  function codeScreen(masked, msg) {
    setScreen('code'); if (!msg) funnel('est_code_view');
    var body = '<p class="est-sec">Check your email and phone</p><h2 class="est-q">Enter the 4-digit code we just sent you.</h2>' +
      '<p class="est-hint">It went to <b>' + esc(masked || S.email) + '</b>, and by text if you gave a mobile. It can take a minute; check junk if the email is not there. The code also lets you come back later to change your answers.</p>' +
      (msg ? '<p class="est-err">' + esc(msg) + '</p>' : '') +
      '<div class="field"><label for="cCode">Access code</label><input id="cCode" type="text" inputmode="numeric" pattern="[0-9]*" maxlength="4" autocomplete="one-time-code" class="est-code" placeholder="0000"></div>' +
      '<p class="est-links"><a href="#" id="cResend">Resend the code</a> · <a href="#" id="cEdit">Wrong email? Change it</a></p>';
    h(frame({ count: 'Your code', pct: 6, body: body, foot: BTN('cBack', 'Back', true) + BTN('cGo', 'Start the questions') }));
    var inp = document.getElementById('cCode'); inp.focus();
    document.getElementById('cBack').addEventListener('click', function () { details(null, S.detail); });
    document.getElementById('cEdit').addEventListener('click', function (e) { e.preventDefault(); details(null, S.detail); });
    document.getElementById('cResend').addEventListener('click', function (e) {
      e.preventDefault(); api('/resend', { email: S.email }).catch(function () {}).then(function () { codeScreen(masked, 'Sent again. Give it a minute.'); });
    });
    var go = function () {
      var code = inp.value.replace(/\D/g, '');
      if (code.length !== 4) return codeScreen(masked, 'Enter the 4 digits from the email or text.');
      document.getElementById('cGo').disabled = true;
      api('/auth', { code: code, email: S.email, vk: S.vk, touch: 'ontouchstart' in window }).then(function (r) {
        S.token = r.token; try { sessionStorage.setItem('el_est_token', r.token); } catch (x) {}
        S.first = r.first || ''; S.steps = r.steps; S.sizes = r.sizes; S.answers = r.answers || {}; S.reactions = r.reactions; S.small = !!r.small; S.expires = r.expires;
        S.completed = !!r.completed; S.booked = !!r.booked; S.saved = r.saved || 0;
        ga('estimate_opened', { via: 'quote_page' }); funnel('est_code_ok'); began('new');
        if (S.completed || S.saved > 1) return welcome();
        S.i = 0; preUpload();
      }).catch(function (e) { if (!e.paused) codeScreen(masked, e.message); });
    };
    document.getElementById('cGo').addEventListener('click', go);
    inp.addEventListener('keydown', function (e) { if (e.key === 'Enter') go(); });
  }
  // Optional, straight after the details: plans and photos while they are handy.
  function preUpload() {
    setScreen('preupload');
    var body = '<p class="est-sec">Before the questions</p><h2 class="est-q">Have plans or photos handy?</h2><p class="est-hint">Optional. Builder drawings, a landscape plan, or photos of the front, back and side access. You can also add them at the end.</p>' +
      '<label class="est-drop"><input type="file" id="fIn" multiple accept=".pdf,.jpg,.jpeg,.png,.heic,.heif,.webp,.dwg,.doc,.docx,.xls,.xlsx,.zip"><span>+ Choose files</span></label><div id="fList" class="est-flist"></div><div id="fMsg" class="est-hint"></div>';
    h(frame({ count: 'Files', pct: 8, body: body, foot: BTN('fSkip', 'Skip for now', true) + BTN('fUp', 'Upload and continue') }));
    wireUpload(function () { question(); });
  }
  // ---- the "not sure" guide ----------------------------------------------------------------------
  function guide(back) {
    setScreen('guide');
    var body = '<p class="est-sec">Quick guide · 1 minute</p><h2 class="est-q">Not sure what you need? Walk the yard with your phone.</h2>' +
      '<p class="est-hint">You do not need the right words. Tell us what you see and we turn it into the scope.</p>' +
      '<div class="est-guide">' +
      '<div><b>Bare dirt or dead grass</b>That is turf. Pace it out: one big step is about a metre, so 10 steps by 8 steps is roughly 80 m².</div>' +
      '<div><b>A drop or slope between two levels</b>That is a retaining wall. Count the steps along it for the length.</div>' +
      '<div><b>Cars park on dirt or old concrete</b>Concrete / driveway. Steps across and along.</div>' +
      '<div><b>Gaps in the boundary, or no fence</b>Fencing and gates. Count the gates.</div>' +
      '<div><b>Beds you want planted or mulched</b>Garden beds and mulch, or planting. Pace the bed.</div>' +
      '<div><b>Water pooling after rain</b>Drainage. Just tick it, we size it on site.</div>' +
      '</div>' +
      '<div class="est-note">A rough guess is far more useful than "not sure". We measure everything properly on the site visit before your quote.</div>';
    h(frame({ count: 'Guide', body: body, foot: BTN('gBack', 'Got it, back to the list') }));
    document.getElementById('gBack').addEventListener('click', function () { back(); });
  }
  var NUDGE = 'Even a guess gets you a ballpark. "Not sure" leaves this out of the range, and we would need to call you before we can give a figure.';

  // ---- welcome / resume -----------------------------------------------------------------
  function welcome() {
    setScreen('welcome');
    var list = applicable(), done = list.filter(answered).length;
    var resume = S.saved > 0 && done > 0 && !S.completed;
    var body = '<p class="eyebrow">' + (S.first ? 'Hi ' + esc(S.first) : 'Welcome') + '</p>' +
      (S.booked ? '<h1>Your site visit is booked.</h1><p class="est-hint">You can still change your answers or look at your ballpark again. We will confirm the visit the day before, with an ETA.</p>'
        : S.completed ? '<h1>Welcome back.</h1><p class="est-hint">You have already seen your ballpark. Change any answer and it updates, or pick a Friday for the site visit.</p>'
        : resume ? '<h1>Pick up where you left off.</h1><p class="est-hint">You have answered ' + done + ' of ' + list.length + ' questions. The rest takes a few minutes.</p>'
        : '<h1>About 8 minutes, one question at a time.</h1><p class="est-hint">Rough answers are fine, and "Not sure" is always an option: anything you are not sure of, we measure on the site visit. You get a ballpark range at the end.</p>') +
      '<div class="btn-row">' +
      (S.completed ? BTN('wBall', 'See my ballpark') + BTN('wReview', 'Change my answers', true) + (S.booked || !isFit() ? '' : BTN('wBook', 'Pick a Friday', true))
        : BTN('wStart', resume ? 'Continue' : 'Start')) + '</div>';
    h(frame({ body: body }));
    var on = function (id, fn) { var el = document.getElementById(id); if (el) el.addEventListener('click', fn); };
    on('wStart', function () { S.i = resume ? firstUnanswered() : 0; question(); });
    on('wBall', function () { complete(); });
    on('wReview', function () { review(); });
    on('wBook', function () { book(); });
  }
  function firstUnanswered() { var list = applicable(); for (var i = 0; i < list.length; i++) if (!answered(list[i]) && !list[i].optional) return i; return 0; }

  // ---- questions --------------------------------------------------------------------------
  // ---- funnel measurement and the Fern guide ---------------------------------------------
  // Funnel events carry a step id and the Fern variant, never an answer, a price, a code or
  // anything typed. The Fern script (assets/fern.js) is optional: this file only announces
  // which screen is showing and offers one narrow way to set a value on the question that is
  // on screen. Nothing here depends on Fern being loaded, enabled or reachable.
  var shown = null, begun = false;
  function funnel(name, p) { p = p || {}; p.fern_variant = window.EstateFernVariant || 'off'; p.est_mode = MODE; ga(name, p); }
  function began(how) { if (begun) return; begun = true; funnel('est_start', { how: how }); }
  function fernCtx() {
    var out = { screen: S.screen, mode: MODE, step: null, type: null, sizes: [], notSure: false, result: null };
    var s = shown && shown.step;
    if (s && s.id === S.screen) {
      out.step = s.id; out.type = s.type;
      if (s.type === 'sizes') out.sizes = (S.answers.scope || []).filter(function (id) { return S.sizes.some(function (z) { return z.id === id; }); });
      out.notSure = !!app.querySelector('.est-unk');
    }
    if (shown && shown.result && S.screen === 'ballpark') out.result = resultSummary(shown.result);
    return out;
  }
  // The only part of a result that may leave this file: what is printed on the screen, mapped
  // field by field to fixed identifiers. Never the raw response.
  function resultSummary(r) {
    var ok = !r.decline && !r.tooUnknown && r.lo > 0 && r.hi > 0;
    var sz = S.answers.sizes || {}, inc = [], exc = [];
    (S.answers.scope || []).forEach(function (id) {
      if (!S.sizes.some(function (z) { return z.id === id; })) return;
      if (typeof sz[id] === 'number' && sz[id] > 0) inc.push({ id: id, qty: sz[id] }); else if (sz[id] === 'unknown') exc.push('size:' + id);
    });
    var pick = function (list, table) { var hit = []; (list || []).forEach(function (n) { n = String(n && n.name || n || ''); Object.keys(table).forEach(function (k) { if (table[k].test(n) && hit.indexOf(k) < 0) hit.push(k); }); }); return hit; };
    return { state: r.decline ? 'decline' : r.tooUnknown ? 'unknown' : S.small ? 'small' : 'range',
      lo: ok ? Math.round(r.lo) : null, hi: ok ? Math.round(r.hi) : null, included: inc,
      allowed: pick(r.allowed, { narrow: /narrow/i, steep: /steep|slope/i, novehicle: /vehicle/i, difficult: /difficult/i }),
      excluded: exc.concat(pick(r.excluded, { planting: /plant/i, drainage: /drain/i, sewer: /sewer|stormwater/i, engineering: /engineer/i })) };
  }
  function announce() { try { document.dispatchEvent(new CustomEvent('est:screen', { detail: fernCtx() })); } catch (e) {} }
  // Set one value on the question that is on screen, after the customer tapped "Use …".
  // Checked here against the live step, not trusted from the caller: right step, a field that
  // step owns, a value the control itself could produce. It never presses Next.
  function fernApply(x) {
    var s = shown && shown.step;
    if (!x || !s || s.id !== S.screen || x.stepId !== s.id) return false;
    var f = String(x.field || ''), v = x.value;
    var slide = function (input, min, max, step) {
      if (!input || typeof v !== 'number' || !isFinite(v) || v < min || v > max || Math.abs((v - min) / step - Math.round((v - min) / step)) > 1e-9) return false;
      input.value = v; input.dispatchEvent(new Event('input', { bubbles: true })); return +input.value === v;
    };
    if (s.type === 'sizes' && f.indexOf('sizes.') === 0) {
      var z = S.sizes.filter(function (q) { return q.id === f.slice(6); })[0]; if (!z) return false;
      var box = [].filter.call(app.querySelectorAll('.est-size'), function (d) { return d.dataset.id === z.id; })[0];
      return !!box && slide(box.querySelector('input[type=range]'), z.step, z.max, z.step);
    }
    if (s.type === 'slider' && f === s.key) return slide(document.querySelector('#qSlider input'), s.min, s.max, s.step);
    if (s.type === 'scale' && f === s.key) {
      var b = [].filter.call(app.querySelectorAll('.est-scale .est-opt'), function (q) { return typeof v === 'number' && +q.dataset.v === v; })[0]; if (!b) return false;
      app.querySelectorAll('.est-scale .est-opt').forEach(function (q) { q.setAttribute('aria-pressed', 'false'); });
      b.setAttribute('aria-pressed', 'true'); document.getElementById('qUnk').setAttribute('aria-pressed', 'false');
      var nd = app.querySelector('.est-nudge'); if (nd) nd.hidden = true;
      S.answers.fallMm = v; if (v === 0) S.answers.fallDir = '';
      document.getElementById('qDir').style.display = v > 0 ? '' : 'none';
      return true;
    }
    if (s.type === 'single' && f === s.key) {
      var o = [].filter.call(app.querySelectorAll('.est-opt'), function (q) { return !q.dataset.other && q.dataset.v === v && v !== 'unknown'; })[0]; if (!o) return false;
      app.querySelectorAll('.est-opt').forEach(function (q) { q.setAttribute('aria-pressed', 'false'); });
      o.setAttribute('aria-pressed', 'true'); var ow = document.getElementById('qOtherWrap'); if (ow) ow.style.display = 'none';
      S.answers[s.key] = v;
      return true;
    }
    return false;
  }
  window.EstateEstimator = { ctx: fernCtx, apply: fernApply };

  function question() {
    var list = applicable();
    if (S.i >= list.length) return review();
    if (S.i < 0) S.i = 0;
    var s = list[S.i]; setScreen(s.id);
    var body = '<p class="est-sec">' + esc(s.section) + '</p><h2 class="est-q">' + esc(s.title) + '</h2>' + (s.hint ? '<p class="est-hint">' + esc(s.hint) + '</p>' : '');
    var v = S.answers[s.key];
    if (s.type === 'text') {
      body += '<div class="field"><input id="qText" value="' + esc(v || '') + '" placeholder="e.g. 23 Frederick Street, Miranda"></div>';
    } else if (s.type === 'single') {
      body += '<div class="est-opts">' + s.options.map(function (o) { return '<button type="button" class="est-opt" data-v="' + esc(o.v) + '" aria-pressed="' + (v === o.v) + '">' + esc(o.label) + '</button>'; }).join('') +
        (s.other ? '<button type="button" class="est-opt" data-other="1" aria-pressed="' + (v && !s.options.some(function (o) { return o.v === v; })) + '">Someone else…</button><div class="field" id="qOtherWrap" style="' + (v && !s.options.some(function (o) { return o.v === v; }) ? '' : 'display:none') + '"><input id="qOther" value="' + esc(v && !s.options.some(function (o) { return o.v === v; }) ? v : '') + '" placeholder="Type the name"></div>' : '') + '</div>';
    } else if (s.type === 'multi') {
      var arr = Array.isArray(v) ? v : [];
      var isScope = s.id === 'scope';
      body += '<div class="chips est-chips">' + s.options.filter(function (o) { return !(isScope && o.v === 'unsure'); }).map(function (o) { return '<button type="button" class="chip" data-v="' + esc(o.v) + '" aria-pressed="' + (arr.indexOf(o.v) >= 0 && o.v !== 'unsure') + '">' + esc(o.label) + '</button>'; }).join('') + '</div>' +
        (isScope ? '<button type="button" class="est-opt est-opt-grey est-guide-btn" id="qGuide">I\'m not sure what I need → show me how to tell</button>' : '');
    } else if (s.type === 'sizes') {
      var scope = (S.answers.scope || []).filter(function (id) { return S.sizes.some(function (z) { return z.id === id; }); });
      if (!scope.length) { S.answers.sizes = S.answers.sizes || {}; S.i++; return question(); }
      var sz = S.answers.sizes || {};
      body += scope.map(function (id) {
        var z = S.sizes.find(function (x) { return x.id === id; });
        var cur = sz[id], unk = cur === 'unknown', val = unk || cur == null ? Math.round(z.max / 4 / z.step) * z.step : cur;
        var pace = /m/.test(z.unit) ? ' Pace it: one big step is about a metre.' : '';
        return '<div class="est-size" data-id="' + id + '"><h3>' + esc(z.ask) + '</h3>' + ((z.typical || pace) ? '<p class="est-hint">' + esc((z.typical || '') + pace) + '</p>' : '') +
          '<div class="est-slider' + (unk ? ' is-unk' : '') + '"><div class="est-val"><b>' + val + '</b> ' + esc(z.unit) + '</div>' +
          '<input type="range" min="' + z.step + '" max="' + z.max + '" step="' + z.step + '" value="' + val + '" aria-label="' + esc(z.label) + '">' +
          '<div class="est-ends"><span>' + z.step + '</span><span>' + z.max + ' ' + esc(z.unit) + '</span></div></div>' +
          '<button type="button" class="est-unk" aria-pressed="' + unk + '">Not sure</button><div class="est-nudge"' + (unk ? '' : ' hidden') + '>' + NUDGE + '</div></div>';
      }).join('');
    } else if (s.type === 'slider') {
      var unk2 = v === 'unknown', val2 = unk2 || v == null ? s.def : v;
      body += '<div class="est-slider' + (unk2 ? ' is-unk' : '') + '" id="qSlider"><div class="est-val"><b>' + val2 + '</b> ' + esc(s.unit) + (s.id === 'access' ? ' <span class="est-bin">' + binHint(val2) + '</span>' : '') + '</div>' +
        '<input type="range" min="' + s.min + '" max="' + s.max + '" step="' + s.step + '" value="' + val2 + '"><div class="est-ends"><span>' + s.min + '</span><span>' + s.max + ' ' + esc(s.unit) + '</span></div></div>' +
        (s.unknown ? '<button type="button" class="est-unk" id="qUnk" aria-pressed="' + unk2 + '">Not sure</button><div class="est-nudge"' + (unk2 ? '' : ' hidden') + '>' + NUDGE + '</div>' : '');
    } else if (s.type === 'scale') {
      var dir = S.answers.fallDir || '';
      body += '<div class="est-scale">' + s.scale.map(function (o) { return '<button type="button" class="est-opt est-opt-sm" data-v="' + o.v + '" aria-pressed="' + (v === o.v) + '">' + esc(o.label) + '</button>'; }).join('') + '</div>' +
        '<div class="est-dir" id="qDir" style="' + (v > 0 ? '' : 'display:none') + '"><p class="est-hint">And is the back boundary higher or lower than the front?</p>' +
        '<div class="est-opts est-two"><button type="button" class="est-opt" data-dir="higher" aria-pressed="' + (dir === 'higher') + '">Higher</button><button type="button" class="est-opt" data-dir="lower" aria-pressed="' + (dir === 'lower') + '">Lower</button></div></div>' +
        '<button type="button" class="est-unk" id="qUnk" aria-pressed="' + (v === 'unknown') + '">Not sure</button><div class="est-nudge"' + (v === 'unknown' ? '' : ' hidden') + '>' + NUDGE + '</div>';
    }
    var foot = BTN('qBack', 'Back', true) + BTN('qNext', s.optional && !answered(s) ? 'Skip' : 'Next');
    h(frame({ count: (S.i + 1) + ' of ' + list.length, pct: 100 * S.i / list.length, body: body, foot: foot }));
    shown = { step: s };
    funnel('est_step_view', { step_id: s.id, step_index: S.i + 1 });
    wire(s);
  }
  function binHint(mm) { mm = +mm; return mm < 600 ? 'narrower than a wheelie bin' : mm < 700 ? 'about a wheelie bin' : mm < 1000 ? 'a bin and a bit' : mm < 1500 ? 'a wheelbarrow passes easily' : 'a small machine fits'; }
  function wire(s) {
    var next = document.getElementById('qNext'), unknownTapped = false;
    document.getElementById('qBack').addEventListener('click', function () { if (S.i === 0) return MODE === 'start' && !S.completed ? preUpload() : welcome(); S.i--; question(); });
    if (s.type === 'text') {
      var t = document.getElementById('qText'); t.focus();
      t.addEventListener('keydown', function (e) { if (e.key === 'Enter') next.click(); });
    }
    if (s.type === 'single') {
      app.querySelectorAll('.est-opt').forEach(function (b) {
        b.addEventListener('click', function () {
          app.querySelectorAll('.est-opt').forEach(function (x) { x.setAttribute('aria-pressed', 'false'); });
          b.setAttribute('aria-pressed', 'true');
          var ow = document.getElementById('qOtherWrap');
          if (b.dataset.other) { if (ow) { ow.style.display = ''; document.getElementById('qOther').focus(); } }
          else { if (ow) ow.style.display = 'none'; S.answers[s.key] = b.dataset.v; setTimeout(function () { next.click(); }, 180); }
        });
      });
    }
    if (s.type === 'multi') {
      var gb = document.getElementById('qGuide');
      if (gb) gb.addEventListener('click', function () { ga('estimate_guide'); guide(function () { question(); }); });
      app.querySelectorAll('.chip').forEach(function (b) {
        b.addEventListener('click', function () {
          var on = b.getAttribute('aria-pressed') === 'true';
          var exclusive = ['none', 'nothing', 'unknown', 'unsure'];
          if (!on && exclusive.indexOf(b.dataset.v) >= 0) app.querySelectorAll('.chip').forEach(function (x) { x.setAttribute('aria-pressed', 'false'); });
          if (!on && exclusive.indexOf(b.dataset.v) < 0) app.querySelectorAll('.chip').forEach(function (x) { if (exclusive.indexOf(x.dataset.v) >= 0) x.setAttribute('aria-pressed', 'false'); });
          b.setAttribute('aria-pressed', on ? 'false' : 'true');
        });
      });
    }
    if (s.type === 'sizes' || s.type === 'slider') {
      app.querySelectorAll('input[type=range]').forEach(function (r) {
        r.addEventListener('input', function () {
          var wrap = r.closest('.est-slider'); wrap.classList.remove('is-unk');
          wrap.querySelector('.est-val b').textContent = r.value;
          var bin = wrap.querySelector('.est-bin'); if (bin) bin.textContent = binHint(r.value);
          var u = wrap.parentElement.querySelector('.est-unk'); if (u) u.setAttribute('aria-pressed', 'false');
          var nd = wrap.parentElement.querySelector('.est-nudge'); if (nd) nd.hidden = true;
        });
      });
      app.querySelectorAll('.est-unk').forEach(function (u) {
        u.addEventListener('click', function () {
          var on = u.getAttribute('aria-pressed') === 'true';
          u.setAttribute('aria-pressed', on ? 'false' : 'true');
          var wrap = u.parentElement.querySelector('.est-slider'); if (wrap) wrap.classList.toggle('is-unk', !on);
          var nd = u.parentElement.querySelector('.est-nudge'); if (nd) nd.hidden = on;
          unknownTapped = !on;
        });
      });
    }
    if (s.type === 'scale') {
      app.querySelectorAll('.est-scale .est-opt').forEach(function (b) {
        b.addEventListener('click', function () {
          app.querySelectorAll('.est-scale .est-opt').forEach(function (x) { x.setAttribute('aria-pressed', 'false'); });
          b.setAttribute('aria-pressed', 'true'); document.getElementById('qUnk').setAttribute('aria-pressed', 'false');
          var nd0 = app.querySelector('.est-nudge'); if (nd0) nd0.hidden = true;
          S.answers.fallMm = +b.dataset.v;
          var d = document.getElementById('qDir'); d.style.display = S.answers.fallMm > 0 ? '' : 'none';
          if (S.answers.fallMm === 0) { S.answers.fallDir = ''; setTimeout(function () { next.click(); }, 180); }
        });
      });
      app.querySelectorAll('[data-dir]').forEach(function (b) {
        b.addEventListener('click', function () {
          app.querySelectorAll('[data-dir]').forEach(function (x) { x.setAttribute('aria-pressed', 'false'); });
          b.setAttribute('aria-pressed', 'true'); S.answers.fallDir = b.dataset.dir; setTimeout(function () { next.click(); }, 180);
        });
      });
      document.getElementById('qUnk').addEventListener('click', function () {
        app.querySelectorAll('.est-scale .est-opt').forEach(function (x) { x.setAttribute('aria-pressed', 'false'); });
        this.setAttribute('aria-pressed', 'true'); S.answers.fallMm = 'unknown'; S.answers.fallDir = ''; unknownTapped = true;
        document.getElementById('qDir').style.display = 'none';
        var nd1 = app.querySelector('.est-nudge'); if (nd1) nd1.hidden = false;
      });
    }
    next.addEventListener('click', function () {
      // Collect the answer from the screen.
      var patch = {};
      if (s.type === 'text') { var tv = document.getElementById('qText').value.trim(); if (!tv) return shake(); patch[s.key] = tv; }
      if (s.type === 'single') {
        var o = document.getElementById('qOther');
        if (o && o.closest('#qOtherWrap').style.display !== 'none') { if (!o.value.trim()) return shake(); patch[s.key] = o.value.trim(); }
        else if (S.answers[s.key] == null) { if (s.optional) { S.i++; return question(); } return shake(); }
        else patch[s.key] = S.answers[s.key];
      }
      if (s.type === 'multi') {
        var sel = [].map.call(app.querySelectorAll('.chip[aria-pressed="true"]'), function (b) { return b.dataset.v; });
        if (!sel.length) { if (s.optional) { S.i++; return question(); } if (s.id === 'scope') { var gb2 = document.getElementById('qGuide'); if (gb2) gb2.classList.add('est-pulse'); } return shake(); }
        patch[s.key] = sel;
      }
      if (s.type === 'sizes') {
        var sz = {};
        app.querySelectorAll('.est-size').forEach(function (d) { var unk = d.querySelector('.est-unk').getAttribute('aria-pressed') === 'true'; sz[d.dataset.id] = unk ? 'unknown' : +d.querySelector('input[type=range]').value; });
        patch.sizes = sz;
      }
      if (s.type === 'slider') { var unk3 = document.getElementById('qUnk') && document.getElementById('qUnk').getAttribute('aria-pressed') === 'true'; patch[s.key] = unk3 ? 'unknown' : +document.querySelector('#qSlider input').value; }
      if (s.type === 'scale') {
        if (S.answers.fallMm == null) return shake();
        if (S.answers.fallMm > 0 && !S.answers.fallDir) { document.getElementById('qDir').style.display = ''; return shake(); }
        patch.fallMm = S.answers.fallMm; patch.fallDir = S.answers.fallDir || '';
      }
      Object.keys(patch).forEach(function (k) { S.answers[k] = patch[k]; });
      api('/answers', { step: s.id, answers: patch, unknown: unknownTapped || Object.keys(patch).some(function (k) { return patch[k] === 'unknown'; }) }).catch(function (e) { if (e.status === 401) return expired(); });
      funnel('est_step_complete', { step_id: s.id, step_index: S.i + 1 });
      S.i++; question();
    });
  }
  function shake() { var c = app.querySelector('.est-card'); c.classList.remove('est-shake'); void c.offsetWidth; c.classList.add('est-shake'); }
  function expired() { S.token = null; try { sessionStorage.removeItem('el_est_token'); } catch (e) {} gate('Your session timed out. Enter your code again and your answers will be there.'); }

  // ---- review: everything editable ----------------------------------------------------------
  var LABEL = {};
  function labelFor(s, v) {
    if (v == null || v === '') return '';
    if (v === 'unknown') return 'Not sure';
    if (s.type === 'sizes') { var sz = S.answers.sizes || {}; return Object.keys(sz).map(function (id) { var z = S.sizes.find(function (x) { return x.id === id; }) || { label: id, unit: '' }; return z.label + ': ' + (sz[id] === 'unknown' ? 'not sure' : sz[id] + ' ' + z.unit); }).join(', '); }
    if (s.type === 'scale') { var o = s.scale.find(function (x) { return x.v === v; }); return (o ? o.label : v + ' mm') + (S.answers.fallDir ? ', ' + S.answers.fallDir : ''); }
    if (s.type === 'slider') return v + ' ' + s.unit;
    var opts = s.options || [];
    if (Array.isArray(v)) return v.map(function (x) { var o2 = opts.find(function (y) { return y.v === x; }); return o2 ? o2.label : x; }).join(', ');
    var o3 = opts.find(function (y) { return y.v === v; }); return o3 ? o3.label : String(v);
  }
  function review() {
    setScreen('review');
    var list = applicable();
    var rows = list.map(function (s, i) {
      var val = s.type === 'sizes' ? labelFor(s, S.answers.sizes) : labelFor(s, S.answers[s.key]);
      return '<div class="est-row"><div><div class="est-rk">' + esc(s.title) + '</div><div class="est-rv">' + (val ? esc(val) : '<span class="est-miss">' + (s.optional ? 'Skipped' : 'Not answered') + '</span>') + '</div></div><button type="button" class="est-edit" data-i="' + i + '">Change</button></div>';
    }).join('');
    var body = '<p class="est-sec">Check your answers</p><h2 class="est-q">Everything we will price from.</h2><p class="est-hint">Tap Change on anything, or add detail below. More detail means a tighter number.</p>' +
      '<div class="est-rows">' + rows + '</div>' +
      '<div class="field"><label for="rNotes">Anything else we should know? <span class="opt">optional</span></label><textarea id="rNotes" rows="3" placeholder="Finishes you like, a plan you have, a deadline, what the neighbours did…">' + esc(S.answers.notes || '') + '</textarea></div>';
    h(frame({ count: 'Review', pct: 100, body: body, foot: BTN('rBack', 'Back', true) + BTN('rGo', 'See my ballpark') }));
    app.querySelectorAll('.est-edit').forEach(function (b) { b.addEventListener('click', function () { S.i = +b.dataset.i; question(); }); });
    document.getElementById('rBack').addEventListener('click', function () { S.i = list.length - 1; question(); });
    document.getElementById('rGo').addEventListener('click', function () {
      var notes = document.getElementById('rNotes').value.trim(); S.answers.notes = notes;
      api('/answers', { step: 'review', answers: { notes: notes } }).catch(function () {});
      complete();
    });
  }

  // ---- the ballpark -------------------------------------------------------------------------
  function complete() {
    setScreen('ballpark');
    h(frame({ count: 'Your ballpark', body: '<p class="est-hint">Working it out…</p>' }));
    api('/complete', {}).then(function (r) {
      S.result = r; S.completed = true;
      // Size tier: the server decides (the $10k line is a Settings value); the fallback only
      // covers a server that has not been updated yet.
      var tier = r.tier || tierOf(r), val = r.value || (r.lo && r.hi ? Math.round((r.lo + r.hi) / 2) : 0);
      S.small = tier === 'small';
      ga('estimate_ballpark', { lo: r.lo, hi: r.hi, tier: tier });
      if (S.small) ga('estimate_small_job', { lo: r.lo, hi: r.hi });
      else if (tier === 'standard' || tier === 'priority') {
        // A real project with a real number. This is the conversion Google Ads should learn from.
        ga('estimate_qualified', { value: val, currency: 'AUD', tier: tier });
        conv('qualified', S.detail || { email: S.email }, val);
        meta('qualified', val, tier);
      }
      var range = rangeBox(r);
      var inc = r.included.map(function (i) { return '<li class="i"><span>' + esc(i.name) + ', ' + esc(i.qty) + '</span><span>included</span></li>'; }).join('') +
        r.allowed.map(function (a) { return '<li class="i"><span>' + esc(a) + '</span><span>allowed for</span></li>'; }).join('') +
        r.excluded.map(function (x) { return '<li class="x"><span>' + esc(x.name) + '</span><span>' + esc(x.why) + '</span></li>'; }).join('');
      var body = '<p class="est-sec">' + (r.decline ? 'A note on access' : r.tooUnknown ? 'Nearly there' : 'Your ballpark') + '</p>' + range +
        '<h2 class="est-q" style="font-size:1.05rem">' + esc(r.headline) + '</h2>' + r.body.split('\n\n').map(function (p) { return '<p class="est-hint">' + esc(p) + '</p>'; }).join('') +
        (inc ? '<ul class="est-inc">' + inc + '</ul>' : '') +
        (r.askReaction ? '' : '<p class="est-fine">A copy of this is on its way to ' + esc(S.email) + '.</p>');
      // A small job is told plainly and politely: no "Next", no Friday. The range stays visible
      // and the answers stay editable, so a bigger scope simply gives a bigger number.
      var foot = S.small
        ? BTN('bEdit', 'Change answers', true) + '<a class="btn" href="mailto:enquiry@estatelandscapers.com.au?subject=Advice%20on%20my%20project">Email us</a>'
        : BTN('bEdit', 'Change answers', true) + BTN('bNext', r.decline ? 'Book a visit anyway' : 'Next');
      h(frame({ count: 'Your ballpark', body: body, foot: foot }));
      shown = { result: r };
      if (range && r.lo > 0 && r.hi > 0) funnel('est_price_range', { size_tier: tier });
      else funnel('est_no_range', { reason: r.decline ? 'access' : 'unknowns' });
      document.getElementById('bEdit').addEventListener('click', review);
      var bn = document.getElementById('bNext');
      if (bn) bn.addEventListener('click', function () { if (!r.askReaction) return book(); reaction(); });
    }).catch(function (e) { if (e.paused) return; if (e.status === 401) return expired(); h(frame({ body: '<p class="est-err">' + esc(e.message) + '</p><div class="btn-row">' + BTN('bRetry', 'Try again') + '</div>' })); document.getElementById('bRetry').addEventListener('click', complete); });
  }
  function fmt(n) { return (n || 0).toLocaleString('en-AU'); }
  function isFit() { if (S.small) return false; var r = S.answers.priceReaction; return !r || r === 'works' || r === 'low'; }
  // Only used when the server does not send a tier: the HIGH end under $10k is a small job.
  function tierOf(r) { if (!r || r.decline || r.tooUnknown || !r.hi) return 'unknown'; if (r.hi < 10000) return 'small'; return (r.lo + r.hi) / 2 >= 25000 ? 'priority' : 'standard'; }
  function rangeBox(r) { return (r && !r.decline && !r.tooUnknown) ? '<div class="est-range"><div class="l">Based on your answers</div><div class="n">$' + fmt(r.lo) + ' <em>to</em> $' + fmt(r.hi) + '</div><p>' + (S.small ? 'Including GST. A ballpark from your answers, with Essential finishes on the low side and Luxe on the high side.' : 'Including GST. Essential finishes on the low side, Luxe on the high side. Subject to the site visit, final measurements and the finishes you choose.') + '</p></div>' : ''; }
  function reaction() {
    setScreen('reaction');
    var body = '<p class="est-sec">Your ballpark</p>' + rangeBox(S.result) +
      '<h2 class="est-q">Does that sound about right for you?</h2><p class="est-hint">One tap. It decides what happens next.</p>' +
      '<div class="est-opts est-opts-sm">' + S.reactions.map(function (o) { return '<button type="button" class="est-opt" data-v="' + esc(o.v) + '" aria-pressed="' + (S.answers.priceReaction === o.v) + '">' + esc(o.label) + '</button>'; }).join('') + '</div>';
    h(frame({ count: 'Your ballpark', body: body, foot: BTN('xBack', 'Back', true) }));
    app.querySelectorAll('.est-opt').forEach(function (b) {
      b.addEventListener('click', function () {
        app.querySelectorAll('.est-opt').forEach(function (x) { x.disabled = true; });
        S.answers.priceReaction = b.dataset.v; ga('estimate_reaction', { v: b.dataset.v });
        api('/reaction', { v: b.dataset.v }).then(function (r) { if (r.fit) return book(); notFit(r.text, r.help); })
          .catch(function (e) { if (e.paused) return; if (e.status === 401) return expired(); if (isFit()) book(); else notFit(); });
      });
    });
    document.getElementById('xBack').addEventListener('click', complete);
  }
  function notFit(text, help) {
    setScreen('notfit'); flush();
    var body = '<p class="est-sec">Thank you</p><h2 class="est-q">Thanks for taking the time' + (S.first ? ', ' + esc(S.first) : '') + '.</h2>' +
      '<p class="est-hint">' + esc(text || 'Thank you for reaching out and taking the time to fill in the estimator. From what you have told us, we are not the right fit for your project at the moment.') + '</p>' +
      '<p class="est-hint">' + esc(help || 'We can still help if you need expert advice on your project: just drop us an email and we will take it from there.') + '</p>' +
      '<p class="est-fine">A copy of your ballpark is on its way to ' + esc(S.email) + '.</p>' +
      '<div class="btn-row"><a class="btn" href="mailto:enquiry@estatelandscapers.com.au?subject=Advice%20on%20my%20project">Email us</a><a class="btn btn-o" href="/insights/">Read our guides</a></div>';
    h(frame({ count: 'Done', body: body }));
  }

  // ---- Friday booking -------------------------------------------------------------------------
  function book() {
    setScreen('book');
    h(frame({ count: 'Site visit', body: '<p class="est-hint">Checking Fridays…</p>' }));
    api('/slots').then(function (r) {
      var opts = r.slots.map(function (s) {
        return '<div class="est-day"><div class="est-dayl">' + esc(s.label) + '</div><div class="est-two">' +
          '<button type="button" class="est-opt" data-date="' + s.date + '" data-half="AM"' + (s.am ? '' : ' disabled') + '>Morning' + (s.am ? '' : ' <small>full</small>') + '</button>' +
          '<button type="button" class="est-opt" data-date="' + s.date + '" data-half="PM"' + (s.pm ? '' : ' disabled') + '>Afternoon' + (s.pm ? '' : ' <small>full</small>') + '</button></div></div>';
      }).join('');
      var body = '<p class="est-sec">Site visit</p><h2 class="est-q">Pick a Friday</h2><p class="est-hint">We measure, check the access and falls, and photograph the site. Your itemised quote follows within 48 hours. We have a high number of enquiries at the moment and will do our best to accommodate your pick; we confirm the day before, with an ETA.</p>' +
        opts + '<div class="est-opts" style="margin-top:14px"><button type="button" class="est-opt est-opt-grey" id="kNoFri">Fridays don\'t work for me</button><button type="button" class="est-opt est-opt-grey" id="kLater">Not ready yet, I\'ll come back</button></div>';
      h(frame({ count: 'Site visit', body: body, foot: BTN('kBack', 'Back', true) }));
      document.getElementById('kBack').addEventListener('click', complete);
      app.querySelectorAll('[data-date]').forEach(function (b) {
        b.addEventListener('click', function () {
          b.disabled = true; b.textContent = 'Booking…';
          api('/book', { date: b.dataset.date, half: b.dataset.half }).then(function (res) { S.booked = true; ga('estimate_visit_booked'); conv('booked'); meta('booked'); files(res); })
            .catch(function (e) { if (e.paused) return; if (e.status === 401) return expired(); alert(e.message); book(); });
        });
      });
      document.getElementById('kNoFri').addEventListener('click', function () { api('/not-ready', { reason: 'fridays' }).catch(function () {}); files(null, 'nofri'); });
      document.getElementById('kLater').addEventListener('click', function () { api('/not-ready', { reason: 'later' }).catch(function () {}); files(null, 'later'); });
    }).catch(function (e) { if (e.paused) return; if (e.status === 401) return expired(); files(null, 'error'); });
  }

  // ---- photos and drawings (optional) ----------------------------------------------------------
  var CHUNK = 5 * 1024 * 1024;
  function putFile(f, url, onBytes) {
    var pos = 0;
    function chunk(retried) {
      var end = Math.min(pos + CHUNK, f.size);
      return fetch(url, { method: 'PUT', headers: { 'Content-Range': 'bytes ' + pos + '-' + (end - 1) + '/' + f.size }, body: f.slice(pos, end) })
        .then(function (r) { if (!r.ok && r.status !== 202) throw new Error('upload ' + r.status); onBytes(end - pos); pos = end; return step(); },
          function (err) { if (retried) throw err; return new Promise(function (res) { setTimeout(res, 800); }).then(function () { return chunk(true); }); });
    }
    function step() { return pos >= f.size ? Promise.resolve() : chunk(false); }
    return step();
  }
  function files(booking, why) {
    setScreen('files');
    var lead = booking ? '<p class="est-sec">Booked</p><h2 class="est-q">' + esc(booking.label) + ', ' + (booking.half === 'AM' ? 'morning' : 'afternoon') + '.</h2><p class="est-hint">We will confirm the day before with an ETA. A confirmation is on its way to your email.</p>'
      : why === 'nofri' ? '<p class="est-sec">No problem</p><h2 class="est-q">We will call to find a day that works.</h2>'
      : '<p class="est-sec">Whenever you are ready</p><h2 class="est-q">Your code keeps working, so come back any time.</h2>';
    var body = lead + '<h3 class="est-h3">' + (S.uploaded ? 'Add more photos or drawings' : 'You have not added any photos yet') + ' <span class="opt">optional</span></h3><p class="est-hint">Front, back and the side access help most. Builder drawings or a landscape plan mean a tighter number on the day.</p>' +
      '<label class="est-drop"><input type="file" id="fIn" multiple accept=".pdf,.jpg,.jpeg,.png,.heic,.heif,.webp,.dwg,.doc,.docx,.xls,.xlsx,.zip"><span>+ Choose files</span></label><div id="fList" class="est-flist"></div><div id="fMsg" class="est-hint"></div>';
    h(frame({ count: 'Last step', body: body, foot: BTN('fSkip', 'Finish', true) + BTN('fUp', 'Upload and finish') }));
    wireUpload(function (ok, bad) { done(booking, ok, bad); });
  }
  // The file picker, the chunked upload and the "done" callback, shared by both upload screens.
  function wireUpload(then) {
    var picked = [];
    document.getElementById('fIn').addEventListener('change', function () { picked = [].slice.call(this.files, 0, 20); document.getElementById('fList').innerHTML = picked.map(function (f) { return '<div>' + esc(f.name) + ' <span class="est-fine">' + (f.size / 1e6).toFixed(1) + ' MB</span></div>'; }).join(''); });
    document.getElementById('fSkip').addEventListener('click', function () { then(); });
    document.getElementById('fUp').addEventListener('click', function () {
      if (!picked.length) return then();
      var btn = this; btn.disabled = true; btn.textContent = 'Uploading…'; var msg = document.getElementById('fMsg');
      api('/files', { files: picked.map(function (f) { return { name: f.name, size: f.size }; }) }).then(function (r) {
        var ok = [], bad = [], total = picked.reduce(function (a, f) { return a + f.size; }, 0), sent = 0;
        return picked.reduce(function (p, f, i) {
          return p.then(function () {
            var u = r.uploads[i]; if (!u || !u.uploadUrl) { bad.push(f.name); return; }
            return putFile(f, u.uploadUrl, function (n) { sent += n; msg.textContent = 'Uploading… ' + Math.round(100 * sent / total) + '%'; }).then(function () { ok.push(u.name || f.name); }, function () { bad.push(f.name); });
          });
        }, Promise.resolve()).then(function () {
          return api('/files/complete', { uploaded: ok }).catch(function () {}).then(function () { S.uploaded += ok.length; ga('estimate_files', { n: ok.length }); then(ok, bad); });
        });
      }).catch(function (e) { msg.innerHTML = '<span class="est-err">' + esc(e.message) + '</span>'; btn.disabled = false; btn.textContent = 'Try again'; });
    });
  }
  function done(booking, ok, bad) {
    setScreen('done'); flush();
    var body = '<p class="est-sec">All done</p><h2 class="est-q">Thanks' + (S.first ? ', ' + esc(S.first) : '') + '.</h2>' +
      (booking ? '<p class="est-hint">Your site visit is pencilled in for <b>' + esc(booking.label) + ', ' + (booking.half === 'AM' ? 'morning' : 'afternoon') + '</b>. We confirm the day before with an ETA.</p>' : '<p class="est-hint">Your answers and your ballpark are saved. We will give you a call to confirm the details.</p>') +
      (ok && ok.length ? '<p class="est-hint">Files received: ' + esc(ok.join(', ')) + '.</p>' : '') +
      (bad && bad.length ? '<p class="est-err">These did not upload: ' + esc(bad.join(', ')) + '. Email them to enquiry@estatelandscapers.com.au.</p>' : '') +
      '<p class="est-hint">Your code keeps working until ' + esc(String(S.expires || '').slice(0, 10)) + ', so you can change answers any time.</p>' +
      '<div class="btn-row">' + BTN('dBall', 'See my ballpark again', true) + '<a class="btn" href="/projects/">See our projects</a></div>';
    h(frame({ count: 'Done', body: body }));
    document.getElementById('dBall').addEventListener('click', complete);
  }

  // ---- boot ----------------------------------------------------------------------------------
  function holdTop() {
    if (location.hash) return;
    try { if ('scrollRestoration' in history) history.scrollRestoration = 'manual'; } catch (e) {}
    var moved = false;
    ['touchstart', 'wheel', 'keydown', 'mousedown'].forEach(function (t) { window.addEventListener(t, function () { moved = true; }, { once: true, passive: true }); });
    [0, 250, 700, 1500, 3000].forEach(function (ms) { setTimeout(function () { if (!moved && window.scrollY > 2) window.scrollTo({ top: 0, behavior: 'auto' }); }, ms); });
  }
  function first() { if (MODE === 'start') { holdTop(); return intro(); } gate(null, qs.get('get') ? 'get' : 'code'); }
  if (S.token) {
    // A token from this browser session: try to resume without the code screen.
    api('/auth-resume', {}).then(function (r) { S.first = r.first || ''; S.steps = r.steps; S.sizes = r.sizes; S.answers = r.answers || {}; S.reactions = r.reactions; S.small = !!r.small; S.expires = r.expires; S.completed = !!r.completed; S.booked = !!r.booked; S.saved = r.saved || 0; S.email = r.email || S.email; began('return'); welcome(); })
      .catch(function (e) { S.token = null; if (!e.paused) first(); });
  } else first();
})();
