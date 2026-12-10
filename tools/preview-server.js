#!/usr/bin/env node
/* Local, read-only preview of public/ — zero dependencies.
     node tools/preview-server.js            → http://localhost:4321/
   Not a deployment tool. It exists so a redesign can be reviewed at "/" without
   touching Cloudflare. Three safety properties:
     1. Every response carries X-Robots-Tag: noindex, nofollow (preview only;
        nothing in public/ is changed, so production indexing is unaffected).
     2. The enquiry / estimate scripts are served with the production quote-tool
        origin swapped for a local mock, so a form submitted in preview can never
        create a real lead. Mocked calls are logged to the terminal.
     3. GA and the Meta Pixel are already hostname-gated in site.js; the server
        does nothing to un-gate them. */
const http = require('http'), fs = require('fs'), path = require('path');
const ROOT = process.env.PREVIEW_ROOT ? path.resolve(process.env.PREVIEW_ROOT) : path.join(__dirname, '..', 'public');
const PORT = +process.env.PORT || 4321;
const PROD_API = 'https://quotes.estatelandscapers.com.au';
const FERN = require('./fern-preview');
const TYPES = { html: 'text/html; charset=utf-8', css: 'text/css; charset=utf-8', js: 'text/javascript; charset=utf-8',
  json: 'application/json', xml: 'application/xml', txt: 'text/plain; charset=utf-8', webmanifest: 'application/manifest+json',
  png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', webp: 'image/webp', svg: 'image/svg+xml', woff2: 'font/woff2',
  mp4: 'video/mp4', webm: 'video/webm', ico: 'image/x-icon', pdf: 'application/pdf' };
const redirects = fs.existsSync(path.join(ROOT, '_redirects'))
  ? fs.readFileSync(path.join(ROOT, '_redirects'), 'utf8').split('\n').map(l => l.trim().split(/\s+/))
      .filter(p => p.length >= 2 && !p[0].startsWith('#') && !p[0].includes('*')).reduce((m, p) => (m[p[0]] = p[1], m), {})
  : {};
function send(res, code, type, body, extra) {
  res.writeHead(code, Object.assign({ 'Content-Type': type, 'X-Robots-Tag': 'noindex, nofollow', 'Cache-Control': 'no-store' }, extra || {}));
  res.end(body);
}
http.createServer((req, res) => {
  const url = new URL(req.url, 'http://localhost');
  let p = decodeURIComponent(url.pathname);
  // Ask Fern in preview: the real service handler with a mocked Claude, and a synthetic
  // estimator back end so the estimate can be walked end to end. See tools/fern-preview.js.
  if (p.startsWith('/__fern/')) {
    const chunks = []; req.on('data', c => chunks.push(c)); req.on('end', () => {
      FERN.fern(req, Buffer.concat(chunks), PORT).then(r => { res.writeHead(r.status, Object.assign(r.headers, { 'X-Robots-Tag': 'noindex, nofollow' })); res.end(r.body); },
        () => send(res, 500, 'application/json', JSON.stringify({ ok: false, code: 'unavailable' })));
    });
    return;
  }
  if (p.startsWith('/__mock/api/public/estimate/') && req.method === 'POST' || p === '/__mock/api/public/estimate/slots') {
    const chunks = []; req.on('data', c => chunks.push(c)); req.on('end', () => {
      let body = {}; try { body = JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}'); } catch (e) {}
      const out = FERN.estimator(p.slice('/__mock/api/public/estimate'.length), body, req.headers['x-est-token']);
      const status = out.__status || 200; delete out.__status;
      console.log('[mock estimator] ' + p + ' (synthetic, not sent anywhere)');
      send(res, status, 'application/json', JSON.stringify(out));
    });
    return;
  }
  if (p.startsWith('/__mock/') || req.method !== 'GET' && req.method !== 'HEAD') {
    let n = 0; req.on('data', c => { n += c.length; }); req.on('end', () => {
      console.log('[mock] ' + req.method + ' ' + p + ' (' + n + ' bytes) — not sent anywhere');
      send(res, 200, 'application/json', JSON.stringify({ ok: true, mock: true, endpoint: 'ok', posts: [] }),
        { 'Access-Control-Allow-Origin': '*' });
    });
    return;
  }
  if (redirects[p]) return send(res, 301, 'text/plain', '', { Location: redirects[p] });
  let file = path.normalize(path.join(ROOT, p));
  if (!file.startsWith(ROOT)) return send(res, 403, 'text/plain', 'Forbidden');
  if (fs.existsSync(file) && fs.statSync(file).isDirectory()) {
    if (!p.endsWith('/')) return send(res, 301, 'text/plain', '', { Location: p + '/' + url.search });
    file = path.join(file, 'index.html');
  }
  if (!fs.existsSync(file)) {
    const nf = path.join(ROOT, '404.html');
    return send(res, 404, TYPES.html, fs.existsSync(nf) ? fs.readFileSync(nf) : 'Not found');
  }
  const ext = path.extname(file).slice(1).toLowerCase();
  let body = fs.readFileSync(file);
  if (ext === 'js' || ext === 'html') {
    const s = body.toString('utf8');
    body = Buffer.from((ext === 'html' ? FERN.page(s) : s).split(PROD_API).join('/__mock'));
  }
  // Cloudflare compresses text in production; do the same so preview timings are comparable
  if (/^(html|css|js|json|xml|txt|svg)$/.test(ext) && /\bgzip\b/.test(req.headers['accept-encoding'] || ''))
    return send(res, 200, TYPES[ext], require('zlib').gzipSync(body), { 'Content-Encoding': 'gzip' });
  // byte ranges, so video can be seeked the way it can on the real host
  const range = /^bytes=(\d*)-(\d*)$/.exec(req.headers.range || '');
  if (range) {
    const size = body.length, start = range[1] ? +range[1] : Math.max(0, size - +range[2]), end = range[1] && range[2] ? Math.min(+range[2], size - 1) : size - 1;
    return send(res, 206, TYPES[ext] || 'application/octet-stream', body.subarray(start, end + 1), { 'Content-Range': 'bytes ' + start + '-' + end + '/' + size, 'Accept-Ranges': 'bytes' });
  }
  send(res, 200, TYPES[ext] || 'application/octet-stream', body, { 'Accept-Ranges': 'bytes' });
}).listen(PORT, () => console.log('Estate preview (noindex, forms mocked): http://localhost:' + PORT + '/'));
