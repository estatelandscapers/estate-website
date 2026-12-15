// Estate Landscapers: email check for every email box on the site.
//
// Three checks, all free, no outside service:
//   1. Shape: one @, no spaces, a real-looking ending (.com, .com.au ...).
//   2. Typos: "gmial.com", "hotmail.con", "bigpond.net" -> "Did you mean ...?" (one tap fixes it).
//   3. Domain: our Worker asks DNS whether the part after the @ can receive email at all
//      (/api/email-check). If the lookup fails we say nothing: never block on our own outage.
// Forms ask window.elEmail.problem(value) before sending; the hint under the box is shown on blur.
(function () {
  'use strict';
  var KNOWN = ['gmail.com', 'hotmail.com', 'outlook.com', 'yahoo.com', 'icloud.com', 'bigpond.com',
    'bigpond.net.au', 'optusnet.com.au', 'hotmail.com.au', 'outlook.com.au', 'live.com.au', 'live.com',
    'yahoo.com.au', 'iinet.net.au', 'tpg.com.au', 'internode.on.net', 'westnet.com.au', 'dodo.com.au',
    'aapt.net.au', 'ozemail.com.au', 'me.com', 'mac.com', 'msn.com', 'aol.com', 'ymail.com',
    'googlemail.com', 'protonmail.com', 'proton.me', 'zoho.com', 'gmx.com', 'fastmail.com'];
  // Endings people mistype, and what they meant.
  var TLD = { con: 'com', cmo: 'com', ocm: 'com', vom: 'com', xom: 'com', comm: 'com', coom: 'com', cpm: 'com', om: 'com', cm: 'com',
    'com.a': 'com.au', 'com.u': 'com.au', comau: 'com.au', 'com.aus': 'com.au', 'con.au': 'com.au', 'cm.au': 'com.au',
    'net.a': 'net.au', netau: 'net.au', nte: 'net', ent: 'net', 'ne': 'net', orgg: 'org', ogr: 'org' };
  var domainState = {};   // domain -> 'ok' | 'bad' | 'wait'

  // Damerau-Levenshtein distance (a swapped pair of letters counts as one slip).
  function dist(a, b) {
    var d = [], i, j;
    for (i = 0; i <= a.length; i++) { d[i] = [i]; }
    for (j = 0; j <= b.length; j++) d[0][j] = j;
    for (i = 1; i <= a.length; i++) for (j = 1; j <= b.length; j++) {
      var c = a[i - 1] === b[j - 1] ? 0 : 1;
      d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + c);
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) d[i][j] = Math.min(d[i][j], d[i - 2][j - 2] + 1);
    }
    return d[a.length][b.length];
  }
  function split(v) {
    v = String(v || '').trim();
    var at = v.lastIndexOf('@');
    return at < 0 ? null : { local: v.slice(0, at), domain: v.slice(at + 1).toLowerCase() };
  }
  function shapeOk(v) {
    return /^[^\s@]+@[^\s@]+$/.test(v) && /^[a-z0-9.!#$%&'*+\/=?^_`{|}~-]+$/i.test(split(v).local) &&
      !/^\.|\.\.|\.@|@\./.test(v) && /^([a-z0-9]([a-z0-9-]*[a-z0-9])?\.)+[a-z]{2,}$/.test(split(v).domain);
  }
  // The address we think they meant, or '' if it looks fine as typed.
  function suggest(v) {
    var p = split(v); if (!p || !p.local) return '';
    var d = p.domain.replace(/[,\s]+/g, '.').replace(/\.+$/, '');
    if (KNOWN.indexOf(d) >= 0) return d === p.domain ? '' : p.local + '@' + d;
    if (KNOWN.indexOf(d + '.au') >= 0) return p.local + '@' + d + '.au';   // "bigpond.net", "optusnet.com"

    if (d.indexOf('.') < 0) {                                   // "john@gmail"
      var bare = KNOWN.filter(function (k) { return k.split('.')[0] === d; })[0];
      return bare ? p.local + '@' + bare : '';
    }
    var best = '', bd = 99;
    KNOWN.forEach(function (k) {
      var n = dist(d, k), lim = k.length <= 8 ? 1 : 2;
      if (n <= lim && n < bd) { bd = n; best = k; }
    });
    if (best) return p.local + '@' + best;
    for (var bad in TLD) {                                       // "smithbuilders.con"
      if (d.slice(-(bad.length + 1)) === '.' + bad) return p.local + '@' + d.slice(0, -bad.length) + TLD[bad];
    }
    return '';
  }
  // The message to show, or '' when nothing is wrong. Typo suggestions are not errors.
  function problem(v) {
    v = String(v || '').trim();
    if (!v) return '';
    if (!shapeOk(v)) {
      if (v.indexOf('@') < 0) return 'This email address is missing the @.';
      if (/\s/.test(v)) return 'This email address has a space in it.';
      return 'This email address doesn’t look right. Check it for typos.';
    }
    if (domainState[split(v).domain] === 'bad') return 'We can’t find any email at “' + split(v).domain + '”. Check the spelling after the @.';
    return '';
  }
  // Ask the Worker once per domain. Calls back with 'ok' | 'bad' | '' (unknown).
  function checkDomain(domain, done) {
    if (KNOWN.indexOf(domain) >= 0) { domainState[domain] = 'ok'; return done('ok'); }
    if (domainState[domain] && domainState[domain] !== 'wait') return done(domainState[domain]);
    if (!window.fetch) return done('');
    domainState[domain] = 'wait';
    fetch('/api/email-check?d=' + encodeURIComponent(domain))
      .then(function (r) { return r.ok ? r.json() : null; })
      .then(function (j) { domainState[domain] = j && j.mail === false ? 'bad' : (j && j.mail ? 'ok' : ''); done(domainState[domain]); })
      .catch(function () { domainState[domain] = ''; done(''); });
  }

  // ---- the hint under each email box --------------------------------------------------------
  function hintFor(inp) {
    var f = inp.closest('.field') || inp.parentNode, h = f.querySelector('.em-hint');
    if (!h) {
      h = document.createElement('p'); h.className = 'em-hint'; h.id = (inp.id || 'em') + 'Hint'; h.setAttribute('aria-live', 'polite');
      inp.insertAdjacentElement('afterend', h);
      inp.setAttribute('aria-describedby', ((inp.getAttribute('aria-describedby') || '') + ' ' + h.id).trim());
    }
    return h;
  }
  function show(inp, kind, html) {
    var h = hintFor(inp);
    h.className = 'em-hint' + (kind ? ' em-' + kind : '');
    h.innerHTML = html || '';
    if (kind === 'bad') inp.setAttribute('aria-invalid', 'true'); else inp.removeAttribute('aria-invalid');
  }
  function esc(s) { return String(s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
  function run(inp) {
    var v = inp.value.trim();
    if (!v) return show(inp, '', '');
    var msg = problem(v), sug = suggest(v);
    if (msg && !sug) return show(inp, 'bad', esc(msg));
    if (sug) return show(inp, 'tip', 'Did you mean <button type="button" class="em-fix" data-v="' + esc(sug) + '">' + esc(sug) + '</button>?');
    show(inp, '', '');
    var dom = split(v).domain;
    checkDomain(dom, function (st) {
      if (inp.value.trim() !== v) return;                        // they kept typing
      if (st === 'bad') show(inp, 'bad', esc(problem(v)));
    });
  }
  document.addEventListener('focusout', function (e) {
    var t = e.target;
    if (t && t.matches && t.matches('input[type="email"]')) run(t);
  });
  document.addEventListener('input', function (e) {
    var t = e.target;
    if (t && t.matches && t.matches('input[type="email"]')) { var h = (t.closest('.field') || t.parentNode).querySelector('.em-hint'); if (h && h.innerHTML) show(t, '', ''); }
  });
  document.addEventListener('mousedown', function (e) { if (e.target.closest && e.target.closest('.em-fix')) e.preventDefault(); });
  document.addEventListener('click', function (e) {
    var b = e.target.closest ? e.target.closest('.em-fix') : null; if (!b) return;
    var f = b.closest('.field') || b.parentNode.parentNode, inp = f.querySelector('input[type="email"]');
    if (!inp) return;
    inp.value = b.getAttribute('data-v');
    inp.dispatchEvent(new Event('input', { bubbles: true }));
    inp.focus();
    run(inp);
  });

  window.elEmail = { problem: problem, suggest: suggest, shapeOk: shapeOk };
})();
