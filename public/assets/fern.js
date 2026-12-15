// Estate Landscapers: "Ask Fern", the AI landscaping guide (website side).
//
// What this file may do: show a help panel, show approved static answers, send a typed
// question to the separate Fern service, and OFFER a value for the estimator question that
// is on screen. What it may not do: read or change estimator state, press Next, see codes,
// or render anything from the service as HTML. The estimator applies a value itself, and
// only after the customer taps the "Use ..." button (window.EstateEstimator.apply).
//
// Everything the service returns is treated as untrusted: text goes in with textContent,
// links must be site-relative paths, photos must be this site's own project images.
//
// Off switch: the <script> tag carries data-enabled. When it is "0" this file assigns the
// visitor to the "off" variant and stops. Nothing else on the site depends on it.
(function () {
  'use strict';
  var tag = document.currentScript; if (!tag) return;
  var LIVE = /(^|\.)estatelandscapers\.com\.au$/.test(location.hostname);
  var ENDPOINT = (tag.getAttribute('data-endpoint') || '').replace(/\/+$/, '');
  // No cookies ever go to a Fern service on another origin. A same-site endpoint (the staff
  // test, where a Cloudflare Access cookie guards everything) gets the browser's normal same-origin rule.
  var CREDS = ENDPOINT.charAt(0) === '/' ? 'same-origin' : 'omit';
  var enabled = tag.getAttribute('data-enabled') === '1';
  var rollout = Math.max(0, Math.min(100, parseFloat(tag.getAttribute('data-rollout')) || 0));

  // ---- experiment variant: decided once per browser, before any help is offered ------------
  // A stored random number (not the variant) so raising the rollout only ever adds visitors.
  function store(kind, k, v) { try { var s = window[kind]; if (v === undefined) return s.getItem(k); s.setItem(k, v); } catch (e) {} return null; }
  var variant = 'off';
  if (enabled && ENDPOINT) {
    var r = parseFloat(store('localStorage', 'el_fern_r'));
    if (!(r >= 0 && r < 100)) { r = Math.random() * 100; store('localStorage', 'el_fern_r', String(r)); }
    variant = r < rollout ? 'fern' : 'control';
  }
  if (!LIVE) {                       // previews and local builds only: ?fern=1 / ?fern=0
    var q = new URLSearchParams(location.search).get('fern');
    if (q === '1' || q === '0') store('sessionStorage', 'el_fern_force', q);
    var f = store('sessionStorage', 'el_fern_force');
    if (f === '1' && ENDPOINT) variant = 'fern'; else if (f === '0') variant = 'off';
  }
  window.EstateFernVariant = variant;
  if (variant !== 'fern') return;
  document.documentElement.classList.add('has-fern');
  // Styles load only for visitors who get Fern. Entry points stay hidden until they arrive.
  var ready = new Promise(function (res) {
    var l = document.createElement('link'); l.rel = 'stylesheet'; l.href = '/assets/fern.css' + ((tag.getAttribute('src') || '').match(/\?v=\d+/) || [''])[0];
    l.onload = l.onerror = res; document.head.appendChild(l); setTimeout(res, 3000);
  });

  // ---- small helpers -------------------------------------------------------------------------
  function el(t, cls, text) { var n = document.createElement(t); if (cls) n.className = cls; if (text != null) n.textContent = text; return n; }
  // Analytics: identifiers only. Never typed text, answers, prices or codes.
  function ev(name, p) { p = p || {}; p.fern_variant = variant; p.fern_surface = SURFACE; try { if (window.gtag) window.gtag('event', name, p); } catch (e) {} }
  function okPath(h) { return typeof h === 'string' && /^\/(?!\/)[a-z0-9\-\/]*$/.test(h); }
  function okPhoto(p) { return p && typeof p.src === 'string' && /^\/assets\/img\/[A-Za-z0-9\-_\/.]+\.(webp|jpe?g|png)$/.test(p.src) && p.src.indexOf('..') < 0; }
  var MARK = '<svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"><path d="M12 22V5c0-1.2.4-2.2 1.2-3"/><path d="M12 8.5C10 8.3 8.4 7.1 7.6 5.3M12 8.5c2-.2 3.6-1.4 4.4-3.2M12 13c-2.6-.2-4.8-1.6-6-3.8M12 13c2.6-.2 4.8-1.6 6-3.8M12 17.5c-3-.2-5.6-1.8-7-4.2M12 17.5c3-.2 5.6-1.8 7-4.2"/></svg>';

  var est = document.getElementById('estimator'), app = document.getElementById('estApp');
  var path = location.pathname;
  // The staff test pages live under /fern-test/ and say which page they stand in for.
  var as = tag.getAttribute('data-surface'); if (['home', 'commercial', 'finishes', 'service', 'site'].indexOf(as) < 0) as = '';
  var SURFACE = est ? 'estimator' : as ? as : path === '/' ? 'home' : path.indexOf('/commercial') === 0 ? 'commercial'
    : path === '/residential/finishes/' ? 'finishes' : /^\/residential\/[^\/]+\/$/.test(path) ? 'service' : 'site';
  // The page being read, by its public path (the staff test pages say which page they stand in for).
  var PAGE = tag.getAttribute('data-page') || path; if (!okPath(PAGE)) PAGE = '';
  // Steps the service knows. Anything else (address, contact details, booking) gets no AI context.
  var STEPS = ['existing', 'plans', 'scope', 'area', 'sizes', 'access', 'steps', 'fall', 'vehicle', 'services', 'code', 'welcome', 'review', 'ballpark'];
  var SIZE_WORDS = { turf: /lawn|grass|turf/, aturf: /artificial|synthetic|fake/, beds: /garden|bed|mulch/, wall: /wall/, drive: /drive|concrete|slab/, rock: /pebble|rock|gravel|stone/, fence: /fenc/ };

  var S = { open: false, inline: false, opener: null, conv: [], busy: false, off: false, checked: false, data: null, ctx: null, step: null };
  var FALLBACK = 'Fern can\'t answer typed questions right now. The quick answers still work, and the estimate works as normal.';

  // ---- data: the published finishes and the static answers (one small same-site file) -------
  var dataP = null;
  function data() {
    if (!dataP) dataP = fetch('/assets/fern-finishes.json', { credentials: 'same-origin' }).then(function (r) { if (!r.ok) throw new Error('data'); return r.json(); })
      .then(function (d) { S.data = d; return d; }).catch(function () { S.data = { finishes: [], help: { steps: {}, surfaces: {} }, links: {} }; return S.data; });
    return dataP;
  }
  function help() {
    var h = S.data && S.data.help; if (!h) return null;
    if (SURFACE === 'estimator' && S.step && h.steps[S.step]) return h.steps[S.step];
    return h.surfaces[SURFACE === 'commercial' ? 'commercial' : 'site'] || null;
  }

  // ---- the panel -----------------------------------------------------------------------------
  // Top to bottom: a compact header with one visible way back, the conversation (the ONLY part
  // that scrolls up and down), one row of suggested questions (swiped or arrowed sideways), the
  // composer, and a short privacy line. Wide screens get a floating panel; phones, and an
  // estimator card with no room beside it, get a bottom sheet over a locked page.
  var INEST = SURFACE === 'estimator';
  var BACK = INEST ? 'Back to estimate' : 'Close';
  var ICON_BACK = '<svg viewBox="0 0 16 16" width="15" height="15" aria-hidden="true"><path d="M10 3L5 8l5 5" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"/></svg>';
  var ICON_X = '<svg viewBox="0 0 16 16" width="13" height="13" aria-hidden="true"><path d="M3 3l10 10M13 3L3 13" stroke="currentColor" stroke-width="1.9" stroke-linecap="round"/></svg>';
  var ICON_GO = '<svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true"><path d="M6 3l5 5-5 5" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"/></svg>';
  var ICON_DOWN = '<svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true"><path d="M8 3v10M3.5 8.5L8 13l4.5-4.5" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"/></svg>';
  function iconBtn(cls, html, text) { var b = el('button', cls); b.type = 'button'; b.innerHTML = html; if (text) b.appendChild(el('span', null, text)); return b; }

  var P = el('aside', 'fern'); P.id = 'fern'; P.hidden = true;
  P.setAttribute('role', 'dialog'); P.setAttribute('aria-modal', 'false'); P.setAttribute('aria-labelledby', 'fernT');
  var scrim = el('div', 'fern-scrim'); scrim.hidden = true;
  var grab = el('div', 'fern-grab'); grab.setAttribute('aria-hidden', 'true');
  var hd = el('div', 'fern-hd'), mark = el('span', 'fern-mark'); mark.innerHTML = MARK;
  var ttl = el('div', 'fern-ttl'), h2 = el('h2', null, 'Ask Fern'); h2.id = 'fernT'; h2.tabIndex = -1;
  ttl.appendChild(h2); ttl.appendChild(el('p', 'fern-ai', 'AI guide'));
  var x = iconBtn('fern-x', INEST ? ICON_BACK : ICON_X, BACK);
  hd.appendChild(mark); hd.appendChild(ttl); hd.appendChild(x);
  var body = el('div', 'fern-body');
  var log = el('div', 'fern-log'); log.setAttribute('role', 'log'); log.setAttribute('aria-live', 'polite'); log.setAttribute('aria-label', 'Conversation with Fern'); log.tabIndex = 0;
  var jump = iconBtn('fern-jump', ICON_DOWN, 'Jump to latest'); jump.hidden = true;
  body.appendChild(log); body.appendChild(jump);
  var row = el('div', 'fern-row');
  var prev = iconBtn('fern-arr fern-prev', '<svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true"><path d="M10 3L5 8l5 5" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"/></svg>');
  var next = iconBtn('fern-arr fern-next', ICON_GO);
  prev.setAttribute('aria-label', 'Scroll suggestions back'); next.setAttribute('aria-label', 'Scroll suggestions forward');
  prev.tabIndex = next.tabIndex = -1;                    // keyboard users move along the row with the arrow keys
  var quick = el('div', 'fern-quick'); quick.setAttribute('role', 'group'); quick.setAttribute('aria-label', 'Suggested questions');
  var more = el('button', 'fern-more', 'More questions'); more.type = 'button'; more.hidden = true;
  row.appendChild(prev); row.appendChild(quick); row.appendChild(next); row.appendChild(more);
  var form = el('form', 'fern-form'); form.noValidate = true;
  var lab = el('label', 'fern-sr', 'Your question for Fern'); lab.htmlFor = 'fernIn';
  var inp = el('textarea'); inp.id = 'fernIn'; inp.rows = 1; inp.maxLength = 500; inp.setAttribute('enterkeyhint', 'send'); inp.autocomplete = 'off';
  var send = el('button', 'fern-btn fern-send', 'Send'); send.type = 'submit';
  form.appendChild(lab); form.appendChild(inp); form.appendChild(send);
  var note = el('p', 'fern-note');
  note.appendChild(el('span', 'fern-note-l', 'Keep contact details and your estimate code in the form, not in this chat. '));
  note.appendChild(el('span', 'fern-note-s', 'Contact details and codes stay in the form. '));
  var pl = el('a', null, 'Privacy'); pl.href = '/privacy/'; note.appendChild(pl);
  P.appendChild(grab); P.appendChild(hd); P.appendChild(body); P.appendChild(row); P.appendChild(form); P.appendChild(note);

  // ---- following the conversation ----------------------------------------------------------------
  // Only the conversation moves, and only when the reader is already at the latest message (or has
  // just asked something). Someone reading an older reply stays put and gets "Jump to latest".
  // A reply taller than the view is shown from its start, not its end.
  var follow = true, pending = null, pendingMine = false, autoUntil = 0, autoTop = -1;   // the scroll position Fern itself just set
  function atEnd() { return log.scrollHeight - log.scrollTop - log.clientHeight < 72; }
  log.addEventListener('scroll', function () { if (Date.now() < autoUntil && Math.abs(log.scrollTop - autoTop) < 2) return; follow = atEnd(); if (follow) jump.hidden = true; }, { passive: true });
  function setTop(v) { log.scrollTop = v; autoTop = log.scrollTop; autoUntil = Date.now() + 250; }
  function reveal(node, mine) {
    if (!pending) pending = node; pendingMine = pendingMine || !!mine;
    if (reveal.t) return;
    reveal.t = requestAnimationFrame(function () {
      reveal.t = 0; var n = pending, m = pendingMine; pending = null; pendingMine = false;
      freshness();
      if (!S.open || !n || !log.contains(n)) return;
      if (!(m || follow)) { jump.hidden = false; return; }           // reading an older reply: stay put
      while (n.parentNode !== log && n.offsetParent !== log) n = n.parentNode;
      var view = log.clientHeight, end = log.scrollHeight - view, top;
      var last = log.lastElementChild, item = n;
      while (item.parentNode !== log) item = item.parentNode;
      if (n !== item) {                                             // something added inside a message: bring it fully into view
        var cur = log.scrollTop, t = n.offsetTop, btm = t + n.offsetHeight;
        top = n.offsetHeight + 28 > view || t < cur ? t - 14 : btm > cur + view ? btm - view + 14 : cur;
      }
      else {
        // New messages from `item` down. All of it fits: show the end. Otherwise start where it
        // starts (keeping the question just above a long reply in view when there is room).
        var from = item.offsetTop, q = item.previousElementSibling;
        if (!m && q && q.classList.contains('fern-user') && from - q.offsetTop < view / 3) from = q.offsetTop;
        top = log.scrollHeight - (from - 14) <= view + 4 ? end : from - 14;
      }
      setTop(Math.max(0, Math.min(end, top)));
      follow = true; jump.hidden = true;               // positioned on the newest content: still following
    });
  }
  // The keyboard (or a rotation) shrinks the conversation: what was at its bottom edge stays in view.
  var lastH = 0;
  if (window.ResizeObserver) new ResizeObserver(function () {
    var h = log.clientHeight, d = lastH - h; lastH = h;
    if (S.open && h && d > 0) setTop(log.scrollTop + d);
  }).observe(log);
  jump.addEventListener('click', function () { log.scrollTo({ top: log.scrollHeight, behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' }); follow = true; jump.hidden = true; });
  // Before anything is asked, the welcome holds the starter questions and the row stays out of the way.
  function freshness() { var l = log.lastElementChild; P.classList.toggle('is-fresh', !!l && l.classList.contains('fern-welcome')); rowState(); }

  function bubble(who, text, mine) {
    var b = el('div', 'fern-msg fern-' + who);
    if (who === 'bot') b.appendChild(el('span', 'fern-sr', 'Fern: '));
    String(text || '').split(/\n{2,}/).forEach(function (p) { if (p.trim()) b.appendChild(el('p', null, p.trim())); });
    log.appendChild(b); reveal(b, mine || who === 'user'); return b;
  }
  function addLinks(b, links) {
    var ok = (links || []).filter(function (l) { return l && okPath(l.href) && typeof l.label === 'string'; }).slice(0, 3);
    if (!ok.length) return;
    var w = el('p', 'fern-links');
    ok.forEach(function (l) { var a = el('a', null, l.label.slice(0, 80)); a.href = l.href; w.appendChild(a); });
    b.appendChild(w); reveal(b);
  }
  // Two or three published finishes side by side. Words are Estate's own, from the finishes guide.
  function addCompare(b, items) {
    var ok = (items || []).filter(function (c) { return c && typeof c.text === 'string' && typeof c.tier === 'string'; }).slice(0, 3);
    if (ok.length < 2) return;
    var w = el('div', 'fern-cmp');
    ok.forEach(function (c) {
      var card = el('div', 'fern-card');
      if (okPhoto(c.photo)) {
        var fig = el('figure'), im = el('img'); im.src = c.photo.src; im.alt = String(c.photo.alt || '').slice(0, 160); im.loading = 'lazy'; im.width = 480; im.height = 320;
        fig.appendChild(im); fig.appendChild(el('figcaption', null, 'Estate project photo')); card.appendChild(fig);
      }
      card.appendChild(el('p', 'fern-tier', c.tier));
      card.appendChild(el('p', 'fern-what', (c.service || '') + (c.aspect ? ' · ' + c.aspect : '')));
      card.appendChild(el('p', null, c.text.slice(0, 300)));
      w.appendChild(card);
    });
    b.appendChild(w);
    var src = el('p', 'fern-src'); src.appendChild(document.createTextNode('From Estate\'s published '));
    var a = el('a', null, 'finishes guide'); a.href = '/residential/finishes/'; src.appendChild(a); src.appendChild(document.createTextNode('.'));
    if (okPath(ok[0].page)) { src.appendChild(document.createTextNode(' ')); var a2 = el('a', null, 'More on ' + String(ok[0].service || 'this service').toLowerCase()); a2.href = ok[0].page; src.appendChild(a2); }
    b.appendChild(src); reveal(b);
  }
  // Moving focus off a control that is about to be disabled or removed, without scrolling anything.
  function park() { if (P.contains(document.activeElement)) log.focus({ preventScroll: true }); }

  // ---- suggestions for the question on screen ---------------------------------------------------
  // A suggestion is an offer. The customer taps it; the estimator checks it and applies it.
  function addSuggestion(b, s) {
    if (!s || !window.EstateEstimator || !S.ctx || s.stepId !== S.ctx.step) return;
    var isOpt = typeof s.value === 'string' || s.option;
    var shownVal = isOpt ? String(s.option || s.value) : (s.value + (s.unit ? ' ' + s.unit : ''));
    var w = el('div', 'fern-sug'); w.setAttribute('data-step', s.stepId);
    if (s.explain) w.appendChild(el('p', null, String(s.explain).slice(0, 300).replace(/\.+$/, '') + '.'));
    if (s.approx) w.appendChild(el('p', 'fern-approx', 'Approximate, from rough measurements. We measure properly on site.'));
    var btn = el('button', 'fern-btn fern-use', isOpt ? 'Choose "' + shownVal + '"' : 'Use ' + shownVal); btn.type = 'button';
    var forWhat = s['for'] ? String(s['for']).slice(0, 80) : '';
    var fine = el('p', 'fern-fine', (forWhat ? 'For: ' + forWhat + '. ' : '') + 'This only fills in the answer. You can still change it, and nothing moves on until you press Next.');
    btn.addEventListener('click', function () {
      var done = false;
      try { done = !!window.EstateEstimator.apply({ stepId: s.stepId, field: s.field, value: s.value }); } catch (e) {}
      if (done) {
        btn.hidden = true;
        fine.textContent = '';
        var ok = el('p', 'fern-ok'); ok.innerHTML = '<svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true"><path d="M3 8.5l3.2 3L13 4.5" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>';
        ok.appendChild(el('span', null, 'Done: ' + (forWhat ? forWhat + ' is' : 'the answer is') + ' now ' + shownVal + ' on the form.'));
        w.insertBefore(ok, fine);
        fine.textContent = 'Check it, then press Next when you are ready. You can still change it.';
        w.classList.add('is-done'); ev('fern_suggestion_applied', { step_id: s.stepId, field: String(s.field).slice(0, 40) });
        if (INEST) { var bk = iconBtn('fern-btn fern-back', ICON_BACK, 'Back to estimate'); bk.addEventListener('click', function () { close(); }); w.appendChild(bk); bk.focus({ preventScroll: true }); }
        else park();
      } else { park(); btn.disabled = true; fine.textContent = 'That question is no longer on screen, so the form was left as it is.'; w.classList.add('is-stale'); }
      reveal(w, true);
    });
    w.appendChild(btn); w.appendChild(fine); b.appendChild(w); reveal(b);
    ev('fern_suggestion_shown', { step_id: s.stepId, field: String(s.field).slice(0, 40) });
  }
  function staleSuggestions() {
    [].forEach.call(log.querySelectorAll('.fern-sug:not(.is-done):not(.is-stale)'), function (w) {
      w.classList.add('is-stale'); var b = w.querySelector('button'); if (b) b.disabled = true;
      var f = w.querySelector('.fern-fine'); if (f) f.textContent = 'This was for an earlier question, so it has been put away.';
    });
  }
  // Worked out in the browser by fern-measure.js when the AI service is not available.
  function localSuggestion(text) {
    var c = S.ctx, M = window.FernMeasure; if (!c || !c.step || !M || !app) return null;
    var spec = function (input) { return input ? { min: +input.min, max: +input.max, step: +input.step } : null; };
    if (c.type === 'sizes') {
      var boxes = [].filter.call(app.querySelectorAll('.est-size'), function (d) { return /m/.test((d.querySelector('.est-ends') || {}).textContent || '') && SIZE_WORDS[d.dataset.id]; });
      var t = text.toLowerCase(), box = boxes.length === 1 ? boxes[0] : boxes.filter(function (d) { return SIZE_WORDS[d.dataset.id].test(t); })[0];
      if (!box) return null;
      var input = box.querySelector('input[type=range]'), isArea = /m²/.test(box.querySelector('.est-ends').textContent);
      var p = M.parse(text, isArea ? 'area' : 'length'), tot = p && M.total(p.parts), sn = tot && M.snap(tot.value, spec(input));
      if (!sn) return null;
      return { stepId: c.step, field: 'sizes.' + box.dataset.id, value: sn.value, unit: isArea ? 'm²' : 'm', 'for': input.getAttribute('aria-label') || '', approx: sn.approx, explain: tot.explain };
    }
    if (c.step === 'access') {
      var m = M.parse(text, 'mm'), s2 = m && M.snap(m.mm, spec(app.querySelector('#qSlider input')));
      return s2 ? { stepId: c.step, field: 'accessMm', value: s2.value, unit: 'mm', 'for': 'Side access width', approx: s2.approx, explain: 'That is about ' + m.mm + ' mm' } : null;
    }
    return null;
  }

  // ---- talking to the Fern service --------------------------------------------------------------
  function stepFor(ctx) {
    if (!ctx) return null;
    if (ctx.step) return STEPS.indexOf(ctx.step) >= 0 ? ctx.step : null;
    if (app && app.querySelector('#gCode, #cCode')) return 'code';
    return ['welcome', 'review', 'ballpark'].indexOf(ctx.screen) >= 0 ? ctx.screen : null;
  }
  // The whole request. Built field by field: a surface name, a step id, the ids of the sizes on
  // screen, the mapped result summary the estimator offers, and the recent chat. Nothing else.
  function payload() {
    var c = S.ctx, body = { v: 1, surface: SURFACE, step: null, result: null, messages: S.conv.slice(-10) };
    if (!INEST && PAGE) body.page = PAGE;                       // a public path; the service looks up its title
    if (SURFACE === 'estimator' && S.step) {
      body.step = { id: S.step, sizes: S.step === 'sizes' && c ? c.sizes.slice(0, 12) : [] };
      if (S.step === 'ballpark' && c && c.result) body.result = c.result;
    }
    return body;
  }
  function call() {
    var ac = window.AbortController ? new AbortController() : null, timer = setTimeout(function () { if (ac) ac.abort(); }, 20000);
    return fetch(ENDPOINT + '/v1/chat', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload()),
      credentials: CREDS, referrerPolicy: 'no-referrer', signal: ac ? ac.signal : undefined })
      .then(function (r) { return r.json().catch(function () { return {}; }); })
      .then(function (j) { clearTimeout(timer); if (!j || j.ok !== true || typeof j.reply !== 'string') { var e = new Error('fern'); e.code = j && typeof j.code === 'string' ? j.code : 'unavailable'; e.text = j && typeof j.message === 'string' ? j.message : ''; throw e; } return j; },
        function () { clearTimeout(timer); var e = new Error('fern'); e.code = 'unavailable'; throw e; });
  }
  // One question, typed or tapped. `again` re-sends the last question after a failed attempt
  // (no second copy of the question in the conversation).
  function ask(text, again) {
    text = String(text || '').replace(/\s+/g, ' ').trim().slice(0, 500);
    if (!text || S.busy) return;
    if (!again) { bubble('user', text); inp.value = ''; grow(); }
    ev('fern_message', { step_id: S.step || '' });
    var fail = function (code, msg) {
      var b = bubble('bot', msg || FALLBACK), ls = localSuggestion(text);
      if (ls) { b.appendChild(el('p', null, 'I can still do the sum for you:')); addSuggestion(b, ls); }
      else if (code === 'unavailable' && !S.off) {
        var r = el('button', 'fern-btn fern-btn-o fern-retry', 'Try again'); r.type = 'button';
        r.addEventListener('click', function () { park(); r.remove(); ask(text, true); });
        b.appendChild(r);
      }
      if (!ls && S.data && S.data.links && S.data.links.contact) addLinks(b, [S.data.links.contact]);
      reveal(b);
      ev('fern_unavailable', { code: String(code).slice(0, 24) });
    };
    if (S.off) return fail('disabled');
    S.conv.push({ role: 'user', text: text });
    S.busy = true; send.disabled = true; P.setAttribute('aria-busy', 'true');
    var wait = el('div', 'fern-msg fern-bot fern-wait'); wait.appendChild(el('span', null, 'Fern is thinking')); wait.appendChild(el('i', 'fern-dots')); log.appendChild(wait); reveal(wait, true);
    var asked = S.step;
    call().then(function (j) {
      wait.remove();
      S.conv.push({ role: 'assistant', text: j.reply.slice(0, 1500) });
      var b = bubble('bot', j.reply.slice(0, 1500));
      if (j.redacted) b.appendChild(el('p', 'fern-approx', 'I removed what looked like personal details before reading your message.'));
      addCompare(b, j.compare); addLinks(b, j.links);
      if (j.suggestion && asked === S.step) addSuggestion(b, j.suggestion);
    }, function (e) {
      wait.remove(); S.conv.pop();
      if (e.code === 'disabled') S.off = true;
      fail(e.code, e.code === 'conversation_full' || e.code === 'too_long' || e.code === 'rate_limited' ? e.text : '');
      if (e.code === 'conversation_full') S.conv = [];
    }).then(function () { S.busy = false; send.disabled = false; P.removeAttribute('aria-busy'); });
  }
  function grow() { inp.style.height = 'auto'; inp.style.height = Math.min(inp.scrollHeight + 2, 120) + 'px'; }
  form.addEventListener('submit', function (e) { e.preventDefault(); ask(inp.value); });
  inp.addEventListener('keydown', function (e) { if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); ask(inp.value); } });
  inp.addEventListener('input', grow);

  // Suggested questions for the page being read: the group whose path prefix matches best.
  function pageGroup() {
    var gs = (S.data && S.data.help && S.data.help.pages) || [], best = null, bl = -1;
    if (INEST || !PAGE) return null;
    gs.forEach(function (g) { (g.match || []).forEach(function (m) { var ex = m.charAt(0) === '=', p = ex ? m.slice(1) : m;
      if ((ex ? PAGE === p : PAGE.indexOf(p) === 0) && p.length > bl) { best = g; bl = p.length; } }); });
    return best;
  }
  // ---- suggested questions ------------------------------------------------------------------------
  // The same list appears three ways: as starters in the welcome, as the sideways row once the
  // conversation has begun, and in full behind "More questions". Every one runs pick().
  function quickList() {
    var h = help(); if (!h) return [];
    var list = h.quick.filter(function (qa) { return !qa.notSure || (S.ctx && S.ctx.notSure); });   // only where the question itself offers "Not sure"
    var g = pageGroup(); if (g && g.quick && g.quick.length) list = g.quick.concat(list);
    if (SURFACE !== 'estimator' && SURFACE !== 'commercial') list = list.concat([{ id: 'compare', q: 'Compare finishes for my yard', act: 'compare' }]);
    return list;
  }
  function pick(qa) {
    if (S.busy) return;
    [].forEach.call(quick.children, function (c) { if (c.getAttribute('data-q') === qa.id) c.classList.add('is-asked'); });
    // A suggestion with no written answer goes to Fern like a typed question.
    if (!qa.a && !qa.act) { ev('fern_quick', { quick_id: qa.id, step_id: S.step || '' }); return ask(qa.q); }
    bubble('user', qa.q); ev('fern_quick', { quick_id: qa.id, step_id: S.step || '' });
    if (qa.act === 'drivers') return drivers();
    if (qa.act === 'reduce') return reduce();
    if (qa.act === 'compare') return compareStart();
    var b = bubble('bot', qa.a); if (qa.link) addLinks(b, [qa.link]);
  }
  function chip(label, fn, cls) { var c = el('button', cls || 'fern-chip', label); c.type = 'button'; c.addEventListener('click', fn); return c; }
  function starter(qa) { var b = chip('', function () { pick(qa); }, 'fern-start'); b.appendChild(el('span', null, qa.q)); var i = el('span', 'fern-go'); i.innerHTML = ICON_GO; b.appendChild(i); return b; }
  var quickFor = null;
  function renderQuick() {
    var h = help(), key = (S.step || SURFACE) + (S.ctx && S.ctx.notSure ? '+ns' : '');
    if (h) inp.placeholder = h.placeholder || 'Ask a question';
    if (key === quickFor) return rowState();                 // same question, same row: nothing is rebuilt
    if (quick.contains(document.activeElement)) park();
    quickFor = key; quick.textContent = ''; quick.scrollLeft = 0;
    quickList().forEach(function (qa) { var c = chip(qa.q, function () { pick(qa); }); c.setAttribute('data-q', qa.id); quick.appendChild(c); });
    rowState();
  }
  function rowState() {
    var over = quick.scrollWidth > quick.clientWidth + 2, maxL = quick.scrollWidth - quick.clientWidth;
    row.classList.toggle('is-over', over);
    row.classList.toggle('at-start', quick.scrollLeft < 4);
    row.classList.toggle('at-end', quick.scrollLeft >= maxL - 4);
    prev.disabled = quick.scrollLeft < 4; next.disabled = quick.scrollLeft >= maxL - 4;
    more.hidden = !over;
    row.style.setProperty('--fern-more-w', (over ? more.offsetWidth + 14 : 8) + 'px');
  }
  quick.addEventListener('scroll', rowState, { passive: true });
  if (window.ResizeObserver) new ResizeObserver(function () { rowState(); }).observe(quick);
  function slide(dir) { quick.scrollBy({ left: dir * Math.max(120, quick.clientWidth * 0.8), behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' }); }
  prev.addEventListener('click', function () { slide(-1); });
  next.addEventListener('click', function () { slide(1); });
  // Arrow keys along the row. Scrolls the row only, never the page.
  quick.addEventListener('keydown', function (e) {
    var items = [].slice.call(quick.children), i = items.indexOf(document.activeElement); if (i < 0) return;
    var j = e.key === 'ArrowRight' ? i + 1 : e.key === 'ArrowLeft' ? i - 1 : e.key === 'Home' ? 0 : e.key === 'End' ? items.length - 1 : -2;
    if (j === -2) return; e.preventDefault(); j = Math.max(0, Math.min(items.length - 1, j));
    var c = items[j]; c.focus({ preventScroll: true });
    if (c.offsetLeft < quick.scrollLeft + 8) quick.scrollLeft = c.offsetLeft - 16;
    else if (c.offsetLeft + c.offsetWidth > quick.scrollLeft + quick.clientWidth - 8) quick.scrollLeft = c.offsetLeft + c.offsetWidth - quick.clientWidth + 16;
  });
  more.addEventListener('click', showAll);
  function showAll() {
    var w = el('div', 'fern-menu'); w.appendChild(el('p', 'fern-try', 'Questions I can help with'));
    var list = el('div', 'fern-starts'); quickList().forEach(function (qa) { list.appendChild(starter(qa)); }); w.appendChild(list);
    log.appendChild(w); reveal(w, true); ev('fern_more', { step_id: S.step || '' });
  }

  // "What's driving my estimate?" Explained from what is printed on the result screen.
  function drivers() {
    var r = S.ctx && S.ctx.result, t;
    if (!r || r.state === 'unknown') t = 'There is no price range on screen yet because too many answers were "Not sure". Tap "Change answers", fill in what you can, and the estimator works it out again.';
    else if (r.state === 'decline') t = 'The estimator has flagged the site access, so it has not given a firm range. That needs a look on site. The note on this screen explains what to do next.';
    else t = 'Three things on this screen drive your range.\n\n1. The items marked "included" and their sizes. Bigger areas and longer walls or fences move it the most.\n\n2. Anything marked "allowed for", such as tight access or a slope.\n\n3. The finish level. The low end is Essential finishes and the high end is Luxe.\n\nItems marked as checked on site are not in the range yet.';
    var b = bubble('bot', t); if (S.data && S.data.links.finishes) addLinks(b, [S.data.links.finishes]);
  }
  // Reducing the price is the estimator's job: Fern points back to it and never recalculates.
  function reduce() {
    var b = bubble('bot', 'The range comes from your answers, so the way to change it is to change them. The biggest levers are usually the sizes and which items are included. Choosing Essential finishes later puts you at the low end of the range.\n\nTap "Change answers" and the estimator works the range out again. I can\'t change the price.');
    var edit = document.getElementById('bEdit'); if (!edit) return;
    var go = el('button', 'fern-btn fern-btn-o fern-use', 'Change answers'); go.type = 'button';
    go.addEventListener('click', function () { close(true); var e2 = document.getElementById('bEdit'); if (e2) e2.click(); });
    b.appendChild(go); reveal(b);
  }
  // Finish comparison straight from the published catalogue: pick a service, see its levels.
  function compareStart() {
    data().then(function (d) {
      var services = []; d.finishes.forEach(function (f) { if (services.indexOf(f.service) < 0) services.push(f.service); });
      if (!services.length) { var nb = bubble('bot', 'I can\'t load the finishes just now. The finishes guide has them all side by side.'); addLinks(nb, [{ href: '/residential/finishes/', label: 'Finishes guide' }]); return; }
      var b = bubble('bot', 'Which part of the yard are you weighing up? I\'ll show Estate\'s published options side by side.');
      var w = el('div', 'fern-pick');
      services.forEach(function (sv) { w.appendChild(chip(sv, function () { compareShow(sv, null); })); });
      b.appendChild(w); reveal(b);
    });
  }
  function compareShow(service, rowName) {
    var all = S.data.finishes.filter(function (f) { return f.service === service; }), rows = [];
    all.forEach(function (f) { if (rows.indexOf(f.row) < 0) rows.push(f.row); });
    rowName = rowName || rows[0];
    var items = all.filter(function (f) { return f.row === rowName; }).slice(0, 3);
    var b = bubble('bot', service + (items[0] && items[0].aspect ? ', ' + items[0].aspect.toLowerCase() : '') + ': Essential is the simplest finish and Luxe the most detailed. The right one depends on your yard and budget, and you choose it with us after the site visit, not in the online estimate.', true);
    addCompare(b, items);
    if (rows.length > 1) {
      var w = el('div', 'fern-pick');
      rows.forEach(function (rw) { if (rw === rowName) return; var f = all.filter(function (z) { return z.row === rw; })[0]; w.appendChild(chip('Compare ' + f.aspect.toLowerCase(), function () { compareShow(service, rw); })); });
      b.appendChild(w);
    }
    reveal(b); ev('fern_compare', {});
  }

  // ---- welcome ------------------------------------------------------------------------------------
  // What to ask, and (in the estimator) how to get back to the form. A new estimator question
  // adds a fresh welcome below the earlier conversation, which stays where it was.
  var welcomedFor = null;
  function welcome() {
    var key = S.step || SURFACE; if (welcomedFor === key) return;
    var first = !log.childNodes.length; welcomedFor = key;
    var h = help(), w = el('div', 'fern-welcome' + (first ? ' is-first' : ''));
    if (first) w.appendChild(el('p', 'fern-hello', 'Hi, I\'m Fern.'));
    if (h && h.intro) w.appendChild(el('p', 'fern-intro', h.intro));
    if (INEST) w.appendChild(el('p', 'fern-hint', first ? 'I can\'t see or change your estimate. Your answers stay as they are: tap "Back to estimate" to return to this question.' : 'New question on the form. Tap "Back to estimate" when you are ready to answer it.'));
    var list = quickList().slice(0, 4);
    if (list.length) {
      w.appendChild(el('p', 'fern-try', 'Try asking'));
      var s = el('div', 'fern-starts'); list.forEach(function (qa) { s.appendChild(starter(qa)); }); w.appendChild(s);
      if (quickList().length > list.length) { var mq = el('button', 'fern-allq', 'More questions'); mq.type = 'button'; mq.addEventListener('click', showAll); w.appendChild(mq); }
    }
    if (first) w.appendChild(el('p', 'fern-fineprint', 'Obvious personal details are removed before Fern reads a message, but that filter can miss things.'));
    log.appendChild(w); reveal(w, true);
  }

  // ---- open and close ---------------------------------------------------------------------------
  function checkService() {
    if (S.checked) return; S.checked = true;
    fetch(ENDPOINT + '/v1/health', { credentials: CREDS }).then(function (r) { return r.json(); }).then(function (j) { if (!j || j.enabled !== true) S.off = true; }).catch(function () { S.off = true; })
      .then(function () { if (S.off) P.classList.add('is-static'); });
  }
  var finePointer = function () { return matchMedia('(hover: hover) and (pointer: fine)').matches; };
  // Room for the floating panel beside the estimator card without covering it?
  function fitsBeside() { var c = app && app.querySelector('.est-card'); if (!c) return true; return window.innerWidth - c.getBoundingClientRect().right >= 444; }
  function sheetMode() { return !matchMedia('(min-width: 761px)').matches || (INEST && !fitsBeside()); }
  function isHelp(n) { return n && n.hasAttribute && (n.hasAttribute('data-fern-open') || n.hasAttribute('data-fern-dock') || n.classList.contains('fern-help')); }
  // o: { opener, q, act, entry }
  function open(o) {
    o = o || {};
    data().then(function () {
      if (!S.open) S.pageY = window.scrollY;
      if (S.opener && S.opener !== o.opener && isHelp(S.opener)) S.opener.setAttribute('aria-expanded', 'false');
      S.opener = o.opener || document.activeElement;
      S.sheet = sheetMode();
      if (!P.parentNode) { document.body.appendChild(scrim); document.body.appendChild(P); }
      P.classList.toggle('fern-sheet', S.sheet); P.setAttribute('aria-modal', S.sheet ? 'true' : 'false');
      scrim.hidden = !S.sheet; document.documentElement.classList.toggle('fern-lock', S.sheet);
      var was = S.open; S.open = true; P.hidden = false; P.style.transform = ''; document.documentElement.classList.add('fern-is-open');
      if (isHelp(S.opener)) S.opener.setAttribute('aria-expanded', 'true');
      viewport(); renderQuick(); welcome(); checkService();
      if (!was && S.logTop != null && !follow) log.scrollTop = S.logTop;                       // reopening: the same place in the same conversation
      else if (!was) { follow = true; reveal(log.lastElementChild); }
      ev('fern_open', { entry: String(o.entry || 'nav').slice(0, 24), step_id: S.step || '' });
      if (o.act === 'compare') { bubble('user', 'Compare finishes for my yard'); compareStart(); }
      else if (o.qa) pick(o.qa);
      else if (o.q) ask(o.q);
      // Focus goes into the panel without bringing up a phone keyboard.
      if (finePointer() && !S.sheet) inp.focus({ preventScroll: true }); else h2.focus({ preventScroll: true });
      if (Math.abs(window.scrollY - S.pageY) > 1) window.scrollTo(0, S.pageY);
    });
  }
  function close(quiet) {
    if (!S.open) return;
    S.logTop = log.scrollTop;
    var hadFocus = P.contains(document.activeElement);
    if (document.activeElement === inp) inp.blur();
    S.open = false; P.hidden = true; scrim.hidden = true; P.classList.remove('is-typing'); document.documentElement.classList.remove('fern-is-open');
    document.documentElement.classList.remove('fern-lock');
    if (S.pageY != null && Math.abs(window.scrollY - S.pageY) > 1) window.scrollTo(0, S.pageY);   // the page is where it was
    var op = S.opener;
    // The estimator redraws its question (and its help button) as answers change: use the current one.
    if (INEST && app && (!op || !document.contains(op))) op = app.querySelector('.fern-help');
    if (isHelp(op)) op.setAttribute('aria-expanded', 'false');
    if (!quiet && (hadFocus || S.sheet) && op && document.contains(op) && op.focus) op.focus({ preventScroll: true });
  }
  x.addEventListener('click', function () { close(); });
  scrim.addEventListener('click', function () { close(); });
  document.addEventListener('keydown', function (e) {
    if (!S.open) return;
    if (e.key === 'Escape' && (P.contains(document.activeElement) || S.sheet)) { e.stopPropagation(); close(); return; }
    // The sheet covers the page, so Tab stays inside it.
    if (e.key === 'Tab' && S.sheet) {
      var f = [].filter.call(P.querySelectorAll('button:not([disabled]),textarea,a[href],[tabindex="0"]'), function (n) { return n.offsetParent !== null && n.tabIndex >= 0; });
      if (!f.length) return; var a = f[0], z = f[f.length - 1];
      if (e.shiftKey && (document.activeElement === a || !P.contains(document.activeElement))) { e.preventDefault(); z.focus(); }
      else if (!e.shiftKey && (document.activeElement === z || !P.contains(document.activeElement))) { e.preventDefault(); a.focus(); }
    }
  });
  // Swipe the sheet down by its header to close it (the header button does the same).
  (function () {
    var y0 = null, dy = 0;
    function startDrag(e) { if (!S.sheet || e.target.closest('button')) return; y0 = e.touches[0].clientY; dy = 0; P.style.transition = 'none'; }
    function moveDrag(e) { if (y0 == null) return; dy = Math.max(0, e.touches[0].clientY - y0); P.style.transform = dy ? 'translateY(' + dy + 'px)' : ''; }
    function endDrag() { if (y0 == null) return; y0 = null; P.style.transition = ''; if (dy > 90) close(); else P.style.transform = ''; }
    [grab, hd].forEach(function (n) { n.addEventListener('touchstart', startDrag, { passive: true }); n.addEventListener('touchmove', moveDrag, { passive: true }); n.addEventListener('touchend', endDrag); n.addEventListener('touchcancel', endDrag); });
  })();
  // Phones: the sheet sits in the visible area, above the on-screen keyboard.
  function viewport() {
    var vv = window.visualViewport, h = vv ? vv.height : window.innerHeight, top = vv ? vv.offsetTop : 0;
    P.style.setProperty('--fern-vh', Math.round(h) + 'px'); P.style.setProperty('--fern-vt', Math.round(top) + 'px');
    if (document.activeElement !== inp) S.fullH = h;              // no keyboard without the input focused: this is the full height
    var kb = (vv ? window.innerHeight - h - top : 0) > 80 || (S.fullH && h < S.fullH - 120);
    P.classList.toggle('is-typing', S.sheet && document.activeElement === inp && !!kb);
    P.classList.toggle('is-tight', h < 520);
    rowState();
  }
  window.addEventListener('orientationchange', function () { setTimeout(viewport, 400); });
  if (window.visualViewport) { window.visualViewport.addEventListener('resize', viewport); window.visualViewport.addEventListener('scroll', viewport); }
  window.addEventListener('resize', viewport);
  inp.addEventListener('focus', function () { setTimeout(viewport, 300); setTimeout(viewport, 700); });
  inp.addEventListener('blur', function () { setTimeout(viewport, 100); });

  // ---- entry points on the page -------------------------------------------------------------------
  // <button data-fern-open hidden data-fern-q="starter question" data-fern-act="compare">
  [].forEach.call(document.querySelectorAll('[data-fern-open]'), function (b) {
    ready.then(function () { b.hidden = false; }); b.setAttribute('aria-haspopup', 'dialog'); b.setAttribute('aria-expanded', 'false');
    b.addEventListener('click', function (e) {
      e.preventDefault();
      var mc = document.getElementById('megaclose'); if (mc && b.closest && b.closest('#mega')) { mc.click(); b = document.getElementById('megabtn') || b; }
      if (S.open && S.opener === b && !b.getAttribute('data-fern-q') && !b.getAttribute('data-fern-act')) return close();
      open({ opener: b, q: b.getAttribute('data-fern-q') || '', act: b.getAttribute('data-fern-act') || '', entry: b.getAttribute('data-fern-entry') || 'page' });
    });
  });
  ready.then(function () { [].forEach.call(document.querySelectorAll('[data-fern-show]'), function (n) { n.hidden = false; }); });

  // ---- always-there entry: a bar bottom right on wide screens, a round button on phones -----------
  // Not on the contact, tender and legal pages. In the estimator it follows the question on screen,
  // and steps aside on screens that ask for name, phone, email, address or the estimate code, so
  // nobody is invited to type those into the chat. Suggestions tuck away once the visitor scrolls on,
  // and come back when the pointer or focus reaches the bar.
  var NO_DOCK = /^\/(contact|privacy|terms|commercial\/tender|404)/;
  var D = null;
  function personalScreen() { return !!(app && app.querySelector('input[type="email"], input[type="tel"], input[autocomplete*="address"], #qText, #cCode, #gCode')); }
  function dockUpdate() {
    if (!D) return;
    D.root.hidden = INEST && (!S.ctx || personalScreen());
    var g = pageGroup(), key = INEST ? 'est:' + (S.step || '') : 'page';
    D.ph.textContent = ' · ' + (INEST ? (S.step ? 'ask about this question' : 'ask about the estimate') : ((g && g.label) || 'ask about your project'));
    if (D.key === key) return; D.key = key;
    if (INEST && S.step && D.tip) D.tip.classList.add('is-gone');
    var list = quickList().filter(function (qa) { return !qa.act; }).slice(0, 3);
    D.sug.textContent = '';
    if (!list.length) return;
    D.sug.appendChild(el('span', 'fern-dock-lbl', INEST ? 'Suggested for this question' : 'Suggested for this page'));
    list.forEach(function (qa) { var c = el('button', 'fern-dock-q', qa.q); c.type = 'button';
      c.addEventListener('click', function () { open({ opener: D.bar, qa: qa, entry: 'dock_q' }); }); D.sug.appendChild(c); });
  }
  // In the estimator the dock must never cover a control: it shrinks to the round button when the
  // bar has no room beside the form, and lifts itself just above any button or field it would cover.
  var fitRaf = 0;
  function dockFit() {
    fitRaf = 0; if (!D || !INEST || D.root.hidden) return;
    var card = app && app.querySelector('.est-card'), w = window.innerWidth;
    D.root.classList.toggle('is-compact', w <= 760 || !!(card && card.getBoundingClientRect().right > w - 24 - 380 - 12));
    D.root.style.bottom = '';
    var ctl = [].slice.call(app.querySelectorAll('button, a[href], select, textarea, input:not([type=range]), .est-opt, .chip'));
    for (var k = 0; k < 3; k++) {
      var b = dockBox(), top = Infinity;
      ctl.forEach(function (e) { var r = e.getBoundingClientRect(); if (r.width && r.height && r.right > b.left - 8 && r.left < b.right + 8 && r.bottom > b.top - 8 && r.top < b.bottom + 8) top = Math.min(top, r.top); });
      if (top === Infinity) break;
      var lift = window.innerHeight - top + 10; if (lift > window.innerHeight * 0.6) break;
      D.root.style.bottom = lift + 'px';
    }
  }
  function dockBox() {
    var box = null;
    [].forEach.call(D.root.children, function (c) {
      if (c.classList.contains('is-gone')) return;
      var r = c.getBoundingClientRect(); if (!r.width || !r.height) return;
      box = box ? { left: Math.min(box.left, r.left), right: Math.max(box.right, r.right), top: Math.min(box.top, r.top), bottom: Math.max(box.bottom, r.bottom) } : { left: r.left, right: r.right, top: r.top, bottom: r.bottom };
    });
    return box || D.root.getBoundingClientRect();
  }
  function fitSoon() { if (!fitRaf) fitRaf = requestAnimationFrame(dockFit); }
  if (est) { window.addEventListener('scroll', fitSoon, { passive: true }); window.addEventListener('resize', fitSoon); document.addEventListener('click', function () { setTimeout(fitSoon, 60); }); }
  Promise.all([data(), ready]).then(function () {
    if (!PAGE || NO_DOCK.test(PAGE)) return;
    var g = pageGroup();
    var dock = el('div', 'fern-dock'); dock.setAttribute('role', 'region'); dock.setAttribute('aria-label', 'Ask Fern');
    var sug = el('div', 'fern-dock-sug');
    var bar = el('button', 'fern-dock-bar'); bar.type = 'button';
    var bm = el('span', 'fern-dock-mk'); bm.innerHTML = MARK; bar.appendChild(bm);
    var phw = el('span', 'fern-dock-ph'), ph = document.createTextNode(''); phw.appendChild(el('b', null, 'Ask Fern')); phw.appendChild(ph); bar.appendChild(phw);
    var go = el('span', 'fern-dock-go'); go.innerHTML = '<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 19V5M6 11l6-6 6 6"/></svg>'; bar.appendChild(go);
    var bub = el('button', 'fern-bub'); bub.type = 'button'; bub.innerHTML = MARK; bub.setAttribute('aria-label', 'Ask Fern, our AI guide');
    [bar, bub].forEach(function (b) {
      b.setAttribute('data-fern-dock', ''); b.setAttribute('aria-haspopup', 'dialog'); b.setAttribute('aria-controls', 'fern'); b.setAttribute('aria-expanded', 'false');
      b.addEventListener('click', function () { if (S.open && S.opener === b) return close(); open({ opener: b, entry: INEST ? 'dock_estimator' : 'dock' }); });
    });
    dock.appendChild(sug); dock.appendChild(bar);
    var tipText = INEST ? 'Stuck? Ask Fern' : g && g.tip;
    if (!store('sessionStorage', 'el_fern_tip') && tipText) {
      var tip = el('button', 'fern-bub-tip', tipText); tip.type = 'button'; tip.tabIndex = -1; tip.setAttribute('aria-hidden', 'true');
      tip.addEventListener('click', function () { bub.click(); }); dock.appendChild(tip);
      store('sessionStorage', 'el_fern_tip', '1');
      setTimeout(function () { tip.classList.add('is-gone'); fitSoon(); }, 9000);
    }
    dock.appendChild(bub);
    D = { root: dock, sug: sug, bar: bar, ph: ph, key: null, tip: tip || null };
    document.body.appendChild(dock); document.documentElement.classList.add('has-fern-dock');
    dockUpdate(); fitSoon();
    // The bar's suggestions replace the in-page "A common question" strip (strips with a tool, like compare, stay).
    [].forEach.call(document.querySelectorAll('.fern-strip'), function (n) { if (!n.querySelector('[data-fern-act]')) n.hidden = true; });
    var raf = 0;
    function quiet() { raf = 0; dock.classList.toggle('is-quiet', window.scrollY > window.innerHeight * 0.6); }
    window.addEventListener('scroll', function () { if (!raf) raf = requestAnimationFrame(quiet); }, { passive: true }); quiet();
    ev('fern_dock_shown', { page_group: INEST ? 'estimator' : (g && g.id) || 'none' });
  });

  // ---- inside the estimator -------------------------------------------------------------------------
  // The estimator announces each screen. Fern adds one help button under the question and puts
  // away any offer made for the previous question. The conversation itself is kept.
  function onScreen(ctx) {
    var was = S.step;
    S.ctx = ctx; S.step = stepFor(ctx);
    if (was !== S.step || (ctx && ctx.type === 'sizes')) staleSuggestions();
    if (S.open) { renderQuick(); if (was !== S.step && help()) welcome(); }
    dockUpdate(); setTimeout(fitSoon, 30);
    Promise.all([data(), ready]).then(function () {
      if (!app || app.querySelector('.fern-slot')) return;
      var h = S.step && S.data.help.steps[S.step], qb = app.querySelector('.est-body'); if (!h || !qb || S.ctx !== ctx) return;
      var slot = el('div', 'fern-slot'), b = el('button', 'fern-help'); b.type = 'button';
      var m = el('span', 'fern-mark'); m.innerHTML = MARK; b.appendChild(m); b.appendChild(el('span', null, h.label || 'Ask Fern'));
      b.appendChild(el('small', null, 'Ask Fern, our AI guide'));
      b.setAttribute('aria-haspopup', 'dialog'); b.setAttribute('aria-controls', 'fern');
      b.setAttribute('aria-expanded', S.open ? 'true' : 'false');
      if (S.open && S.opener && !document.contains(S.opener)) S.opener = b;   // the question was redrawn under an open panel
      b.addEventListener('click', function () { if (S.open && S.opener === b) return close(); open({ opener: b, entry: 'estimator' }); });
      slot.appendChild(b); qb.appendChild(slot);
      ev('fern_help_offered', { step_id: S.step || '' });
    });
  }
  if (est) {
    document.addEventListener('est:screen', function (e) { onScreen(e.detail); });
    if (window.EstateEstimator) { try { onScreen(window.EstateEstimator.ctx()); } catch (e) {} }
  }
})();
