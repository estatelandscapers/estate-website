/* Builds the STAFF-ONLY Fern test pages into public/fern-test/ (see FERN.md).
   Called by build.js after the site is built; can also be run alone: node tools/fern-test-build.js

   The pages are copies of real pages of this site (same layout, same estimator component,
   same scripts) changed in exactly these ways, each checked at the end:
     1. Ask Fern is on for every visitor and talks to /fern-test/api/fern (the Fern test Worker).
     2. The estimator talks to /fern-test/api/estimate (synthetic, in the website Worker),
        never the quote tool. Enquiry forms post to /fern-test/api/enquiry (swallowed).
     3. The Meta Pixel tag is cut out; site.js does not start Google Analytics or Ads on
        /fern-test/ paths; and the Worker's Content-Security-Policy for these pages allows
        connections to this site only.
     4. noindex, no canonical, and a "Staff test" banner on every page.
   The public pages are not touched: Fern stays off there (data/fern.json).
   Nothing under /fern-test/ is served without a valid Cloudflare Access token (worker.js). */
const fs = require('fs'), path = require('path');
const ROOT = path.join(__dirname, '..'), PUB = path.join(ROOT, 'public'), OUT = path.join(PUB, 'fern-test');
const PROD_API = 'https://quotes.estatelandscapers.com.au';
const BASE = '/fern-test';
// test page  <-  the public page it is a copy of, and what Fern should treat it as
const PAGES = [
  { to: 'estimate', from: '/residential/quote/', surface: '' },
  { to: 'finishes', from: '/residential/finishes/', surface: 'finishes' },
  { to: 'turf', from: '/residential/turf-soft-landscaping/', surface: 'service' },
  { to: 'home', from: '/', surface: 'home' },
];
const MAP = { '/residential/quote/': BASE + '/estimate/', '/estimate/': BASE + '/estimate/', '/residential/finishes/': BASE + '/finishes/', '/residential/turf-soft-landscaping/': BASE + '/turf/', '/': BASE + '/home/' };
const BANNER = '<div class="ft-bar" role="note"><strong>Staff test</strong><span>Sample data only</span><a href="' + BASE + '/">Test menu</a></div>';

function transform(html, pg) {
  let s = html.split(PROD_API + '/api/public/estimate').join(BASE + '/api/estimate').split(PROD_API).join(BASE + '/api/blocked');
  s = s.replace(/data-enabled="[01]" data-rollout="[\d.]+" data-endpoint="[^"]*"/, 'data-enabled="1" data-rollout="100" data-endpoint="' + BASE + '/api/fern"' + (pg.surface ? ' data-surface="' + pg.surface + '"' : ''));
  s = s.replace('id="estimator" ', 'id="estimator" data-self="' + BASE + '/estimate/" ');
  s = s.replace(/<form([^>]*)>/g, (m, a) => /data-endpoint=/.test(a) ? m : '<form' + a + ' data-endpoint="' + BASE + '/api/enquiry">');
  s = s.replace(/<script[^>]*src="[^"]*\/assets\/meta-pixel\.js[^"]*"[^>]*><\/script>\s*/g, '')
       .replace(/<noscript><img[^>]*facebook\.com\/tr[^>]*><\/noscript>\s*/g, '')
       .replace(/<link rel="canonical"[^>]*>\s*/g, '')
       .replace(/<meta name="robots"[^>]*>\s*/g, '')
       .replace(/<script type="application\/ld\+json">[\s\S]*?<\/script>\s*/g, '')
       .replace(/<title>/, '<title>STAFF TEST · ')
       .replace('</head>', '<meta name="robots" content="noindex,nofollow,noarchive">\n<link rel="stylesheet" href="' + BASE + '/test.css">\n</head>')
       .replace(/<body([^>]*)>/, (m) => m + '\n' + BANNER)
       .replace('</body>', '<script src="' + BASE + '/test.js" defer></script>\n</body>');
  // Code (scripts and styles) comes from this build via /fern-test/assets/, so a separate
  // staff-preview Worker on /fern-test/* can test unmerged code. Images and fonts stay shared.
  s = s.replace(/(src|href)="\/assets\/([\w.-]+\.(?:js|css))(\?v=\d+)?"/g, (m, a, f, v) => a + '="' + BASE + '/assets/' + f + (v || '') + '"');
  // Links between the pages that have a test copy stay inside the test.
  s = s.replace(/href="([^"#?]*)([#?][^"]*)?"/g, (m, p, rest) => MAP[p] ? 'href="' + MAP[p] + (rest || '') + '"' : m);
  return s;
}

const TEST_CSS = `/* Staff test only (public/fern-test/). */
.ft-bar{position:sticky;top:0;z-index:2147483000;display:flex;flex-wrap:nowrap;gap:4px 12px;align-items:center;justify-content:center;padding:8px 14px;background:#1F2328;color:#fff;font:600 13px/1.35 system-ui,-apple-system,"Segoe UI",sans-serif;text-align:center}
.ft-bar strong{background:#F2C14E;color:#1F2328;border-radius:4px;padding:2px 8px;letter-spacing:.04em;text-transform:uppercase;font-size:11px}
.ft-bar span{font-weight:400}
.ft-bar a{color:#fff;text-decoration:underline}
.ft-wrap{max-width:46rem;margin:0 auto;padding:28px 20px 72px;font:16px/1.55 system-ui,-apple-system,"Segoe UI",sans-serif;color:#1F2328}
.ft-wrap h1{font-size:1.7rem;line-height:1.2;margin:18px 0 8px}
.ft-wrap h2{font-size:1.1rem;margin:30px 0 8px}
.ft-wrap ol{padding-left:1.25rem}.ft-wrap li{margin:10px 0}
.ft-wrap a.ft-go{display:inline-block;margin:6px 0;padding:12px 18px;border-radius:8px;background:#1E5BFF;color:#fff;font-weight:600;text-decoration:none}
.ft-wrap code,.ft-wrap kbd{background:#EFEAE0;border-radius:4px;padding:1px 6px;font:inherit;font-weight:600}
.ft-status{border:1px solid #DCD5C9;border-radius:10px;padding:14px 16px;background:#fff}
.ft-status b{display:block}
.ft-status[data-s="live"]{border-color:#1E7B4B}.ft-status[data-s="off"]{border-color:#B42318}
.ft-note{color:#5B6169;font-size:.92rem}
body.ft-page{margin:0;background:#F6F3EE}
`;
const TEST_JS = `/* Staff test only (public/fern-test/). Keeps testers inside the test and shows what is answering. */
(function () {
  'use strict';
  var BASE = '${BASE}', MAP = ${JSON.stringify(MAP)};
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
`;
const LANDING = `<!doctype html>
<html lang="en-AU">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="robots" content="noindex,nofollow,noarchive">
<title>STAFF TEST · Ask Fern</title>
<link rel="icon" href="/favicon.ico">
<link rel="stylesheet" href="${BASE}/test.css">
</head>
<body class="ft-page">
${BANNER}
<main class="ft-wrap">
<h1>Ask Fern: staff test</h1>
<p>This is a private copy of parts of the Estate Landscapers website with Ask Fern, our AI guide, switched on. Only signed-in staff can open it. The public website and the real estimator do not show Fern.</p>
<div class="ft-status" id="ftStatus" aria-live="polite"><b>Checking the Fern test service…</b></div>

<h2>1. Ask Fern a question</h2>
<p><a class="ft-go" href="${BASE}/turf/">Open the turf page</a></p>
<p>Tap <strong>Ask Fern</strong> in the header, or the question under the photo. Try a landscaping question, then something off-topic, then ask it for someone's phone number or an estimate code.</p>

<h2>2. Compare finishes</h2>
<p><a class="ft-go" href="${BASE}/finishes/">Open the finishes page</a></p>
<p>Tap <strong>Compare finishes for my yard</strong> and compare Essential, Premium and Luxe for a driveway or paving.</p>

<h2>3. The estimate, with &ldquo;Use 40 m²&rdquo;</h2>
<p><a class="ft-go" href="${BASE}/estimate/">Open the estimator</a></p>
<ol>
<li>Enter made-up details (for example Test Tester, 0400 000 000, tester@example.com). They go nowhere. If asked for a code, type any 4 digits.</li>
<li>Choose <strong>Turf</strong> among the things you want done and continue to the sizes question.</li>
<li>Open Ask Fern and type <kbd>my lawn is about 8 by 5</kbd>. Fern offers <strong>Use 40 m²</strong>. Tap it: the turf size fills in. You still press Continue yourself.</li>
<li>Finish the questions. The last screen shows a <strong>sample price range</strong> (a made-up sum of $100 per unit, labelled as a staff test).</li>
</ol>

<h2>Also worth a look</h2>
<p><a href="${BASE}/home/">Homepage copy</a> (Ask Fern in the header and under the estimate button).</p>
<p class="ft-note">No lead, email, text, customer record or booking is created from these pages, and they do not report to Google Analytics, Google Ads or Meta. Links that leave the test ask first: the live site's forms are real. Please do not type real customer details into Ask Fern.</p>
</main>
<script src="${BASE}/test.js" defer></script>
</body>
</html>
`;

function build() {
  fs.rmSync(OUT, { recursive: true, force: true });
  fs.mkdirSync(OUT, { recursive: true });
  fs.writeFileSync(path.join(OUT, 'index.html'), LANDING);
  fs.writeFileSync(path.join(OUT, 'test.css'), TEST_CSS);
  fs.writeFileSync(path.join(OUT, 'test.js'), TEST_JS);
  const bad = [];
  for (const pg of PAGES) {
    const src = path.join(PUB, pg.from === '/' ? '' : pg.from, 'index.html');
    if (!fs.existsSync(src)) { bad.push(pg.from + ': source page missing'); continue; }
    const s = transform(fs.readFileSync(src, 'utf8'), pg);
    // Checks: fail the build rather than publish a test page that could reach production systems.
    if (s.includes(PROD_API)) bad.push(pg.to + ': production estimator address');
    if (!s.includes('data-enabled="1" data-rollout="100" data-endpoint="' + BASE + '/api/fern"')) bad.push(pg.to + ': Fern not switched on');
    if (/meta-pixel|facebook\.com\/tr|googletagmanager|<script[^>]*src="https?:\/\//.test(s)) bad.push(pg.to + ': tracking or third-party script tag');
    if (!s.includes('noindex,nofollow,noarchive') || /rel="canonical"/.test(s)) bad.push(pg.to + ': must be noindex with no canonical');
    if (!s.includes('class="ft-bar"')) bad.push(pg.to + ': banner missing');
    if (pg.to === 'estimate' && !s.includes('data-endpoint="' + BASE + '/api/estimate"')) bad.push('estimate: synthetic estimator not wired');
    fs.mkdirSync(path.join(OUT, pg.to), { recursive: true });
    fs.writeFileSync(path.join(OUT, pg.to, 'index.html'), s);
  }
  const sitejs = fs.readFileSync(path.join(PUB, 'assets', 'site.js'), 'utf8');
  if (!/location\.pathname\.indexOf\('\/fern-test'\) !== 0/.test(sitejs)) bad.push('assets/site.js: analytics must be off under /fern-test/');
  if (!/if \(location\.pathname\.indexOf\('\/fern-test'\) === 0\) return;/.test(sitejs)) bad.push('assets/site.js: the Google and Meta tag loader must not run under /fern-test/');
  if (bad.length) { console.error('fern-test build REFUSED:\n  ' + bad.join('\n  ')); process.exit(1); }
  console.log('fern-test: ' + (PAGES.length + 1) + ' staff test pages → public/fern-test/  [Access-gated by worker.js, synthetic estimator, tracking removed]');
}
module.exports = { build, PAGES, BASE };
if (require.main === module) build();
