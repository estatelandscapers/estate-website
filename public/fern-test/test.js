/* Staff test only (public/fern-test/). Keeps testers inside the test and shows what is answering. */
(function () {
  'use strict';
  var BASE = '/fern-test', MAP = {"/residential/quote/":"/fern-test/estimate/","/estimate/":"/fern-test/estimate/","/residential/finishes/":"/fern-test/finishes/","/residential/turf-soft-landscaping/":"/fern-test/turf/","/":"/fern-test/home/"};
  // A link to a page that has a test copy goes to the copy. Any other link would open the
  // live website (where Fern is off and forms are real), so ask first.
  document.addEventListener('click', function (e) {
    var a = e.target && e.target.closest ? e.target.closest('a[href]') : null; if (!a) return;
    var u; try { u = new URL(a.getAttribute('href'), location.href); } catch (x) { return; }
    if (u.protocol !== 'http:' && u.protocol !== 'https:') return;
    if (u.origin === location.origin && u.pathname.indexOf(BASE + '/') === 0) return;
    if (u.origin === location.origin && MAP[u.pathname]) { e.preventDefault(); location.href = MAP[u.pathname] + u.search + u.hash; return; }
    if (!window.confirm('This link leaves the staff test and opens the live website, where forms are real. Continue?')) e.preventDefault();
  }, true);
  var box = document.getElementById('ftStatus'); if (!box) return;
  function show(s, head, text) { box.setAttribute('data-s', s); box.innerHTML = ''; var b = document.createElement('b'); b.textContent = head; box.appendChild(b); box.appendChild(document.createTextNode(text)); }
  fetch(BASE + '/api/fern/v1/health', { credentials: 'same-origin', cache: 'no-store' }).then(function (r) { return r.json(); }).then(function (j) {
    if (j && j.notDeployed) show('off', 'Fern test service: not deployed', 'The pages and the sample estimator work. Ask Fern will show its built-in help only.');
    else if (j && j.enabled && j.claude === 'live') show('live', 'Fern is answering with Claude', 'Questions typed into Ask Fern are sent to the Claude API by the Fern test Worker.');
    else if (j && j.enabled) show('mock', 'Fern is answering from canned test answers', 'No Anthropic key is stored on the Fern test Worker yet, so nothing is sent to Claude.');
    else show('off', 'Fern test service: switched off', 'The estimator and the built-in help still work.');
  }).catch(function () { show('off', 'Fern test service: no answer', 'The estimator and the built-in help still work.'); });
})();
