#!/usr/bin/env node
/* Builds the PRIVATE PREVIEW copy of the site into .preview-site/ (git-ignored).
     node tools/fern-preview-build.js
   public/ is left exactly as it is: the live site's files and its Fern switch (off) do not
   change. The copy differs in four ways, each checked at the end:
     1. Ask Fern is on for every visitor and talks to /__fern on the preview Worker.
     2. The estimator and enquiry forms talk to /__mock (synthetic), never the quote tool.
     3. Google Analytics, Google Ads and Meta Pixel code is cut out. (site.js already only
        configures them on the live hostname; the preview Worker's CSP blocks them as well.)
     4. The live site's _headers / _redirects are not copied: the preview Worker sets its own. */
const fs = require('fs'), path = require('path');
const ROOT = path.join(__dirname, '..'), SRC = path.join(ROOT, 'public'), OUT = path.join(ROOT, '.preview-site');
const PROD_API = 'https://quotes.estatelandscapers.com.au';
const SKIP = new Set(['_headers', '_redirects', '.assetsignore']);
const ignored = fs.existsSync(path.join(SRC, '.assetsignore')) ? new Set(fs.readFileSync(path.join(SRC, '.assetsignore'), 'utf8').split('\n').map(s => s.trim().replace(/^\//, '')).filter(Boolean)) : new Set();
fs.rmSync(OUT, { recursive: true, force: true });
let pages = 0, fernOn = 0;
(function walk(dir, rel) {
  fs.mkdirSync(path.join(OUT, rel), { recursive: true });
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const r = rel ? rel + '/' + e.name : e.name, from = path.join(dir, e.name), to = path.join(OUT, r);
    if (e.isDirectory()) { walk(from, r); continue; }
    if (!rel && SKIP.has(e.name) || ignored.has(r) || e.name === '.DS_Store') continue;
    if (!/\.(html|js)$/.test(e.name)) { fs.copyFileSync(from, to); continue; }
    let s = fs.readFileSync(from, 'utf8').split(PROD_API).join('/__mock');
    if (e.name.endsWith('.html')) {
      pages++;
      const before = s;
      s = s.replace(/data-enabled="[01]" data-rollout="[\d.]+" data-endpoint="[^"]*"/, 'data-enabled="1" data-rollout="100" data-endpoint="/__fern"');
      if (s !== before) fernOn++;
      s = s.replace(/<script[^>]*src="[^"]*(?:googletagmanager\.com|google-analytics\.com|\/assets\/meta-pixel\.js)[^"]*"[^>]*><\/script>\s*/g, '')
           .replace(/<noscript><img[^>]*facebook\.com\/tr[^>]*><\/noscript>\s*/g, '')
           .replace(/<link[^>]*(?:preconnect|dns-prefetch)[^>]*(?:google|facebook|doubleclick)[^>]*>\s*/g, '')
           .replace('</head>', '<meta name="robots" content="noindex,nofollow">\n</head>');
    }
    if (r === 'assets/site.js') s = '/* PREVIEW BUILD: analytics off */\n' + s.replace(/var LIVE = [^;]+;/, 'var LIVE = false;');
    fs.writeFileSync(to, s);
  }
})(SRC, '');
// Checks: fail the build rather than ship a preview that could reach production systems.
const bad = [];
(function scan(dir) { for (const e of fs.readdirSync(dir, { withFileTypes: true })) { const f = path.join(dir, e.name); if (e.isDirectory()) scan(f); else if (/\.(html|js)$/.test(e.name)) { const s = fs.readFileSync(f, 'utf8'); if (s.includes(PROD_API)) bad.push(f + ': production estimator address'); if (/<script[^>]*src="https?:\/\//.test(s)) bad.push(f + ': third-party script tag'); if (/data-enabled="0"/.test(s)) bad.push(f + ': Fern still off'); } } })(OUT);
if (!/var LIVE = false;/.test(fs.readFileSync(path.join(OUT, 'assets', 'site.js'), 'utf8'))) bad.push('assets/site.js: analytics gate not forced off');
if (fs.existsSync(path.join(OUT, '_headers'))) bad.push('_headers copied');
if (bad.length) { console.error('preview build REFUSED:\n  ' + bad.slice(0, 20).join('\n  ')); process.exit(1); }
console.log('preview site: ' + pages + ' pages (' + fernOn + ' with Ask Fern on) → .preview-site/  [synthetic estimator, analytics removed, public/ untouched]');
