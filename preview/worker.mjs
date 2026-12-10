// Private preview of the Estate website with Ask Fern switched on. Never the live site.
//
// What it does, in order:
//   1. ACCESS GATE. Nothing is served without the tester passphrase (secret PREVIEW_PASS).
//      No secret set = locked for everyone.
//   2. /__fern/*  → the Fern preview Worker, over a service binding (Fern has no public URL).
//      A tester can simulate trouble: /?fernsim=off (service says "disabled"),
//      /?fernsim=timeout (no answer), /?fernsim=ok (back to normal).
//   3. /__mock/*  → a SYNTHETIC estimator back end. The real quote tool is never called, so
//      no lead, email, text or booking can be created. Its "price" is a made-up sum.
//      Any other form post is swallowed the same way.
//   4. Everything else → the preview copy of the site, marked noindex, under a Content
//      Security Policy that only allows this origin: the browser itself refuses to talk to
//      Google Analytics, Google Ads, Meta or the production estimator from a preview page.
import snap from '../fern/content/estimator-snapshot.json';

const enc = new TextEncoder();
const CSP = "default-src 'self'; script-src 'self' 'sha256-2+cibmYkbCWokMAdDyloIObzMFpCIkpLX5k9QBlBcic='; style-src 'self' 'unsafe-inline'; font-src 'self'; img-src 'self' data:; media-src 'self'; connect-src 'self'; frame-src 'none'; frame-ancestors 'none'; base-uri 'self'; form-action 'self'";
const SAFE = { 'X-Robots-Tag': 'noindex, nofollow, noarchive', 'Cache-Control': 'private, no-store', 'Referrer-Policy': 'no-referrer', 'X-Content-Type-Options': 'nosniff', 'Content-Security-Policy': CSP };
const json = (o, status = 200, extra = {}) => new Response(JSON.stringify(o), { status, headers: { 'Content-Type': 'application/json; charset=utf-8', ...SAFE, ...extra } });
const cookies = req => Object.fromEntries((req.headers.get('Cookie') || '').split(/;\s*/).filter(Boolean).map(c => { const i = c.indexOf('='); return [c.slice(0, i), c.slice(i + 1)]; }));
async function hmac(key, msg) {
  const k = await crypto.subtle.importKey('raw', enc.encode(key), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return [...new Uint8Array(await crypto.subtle.sign('HMAC', k, enc.encode(msg)))].map(b => b.toString(16).padStart(2, '0')).join('');
}
function same(a, b) { if (a.length !== b.length) return false; let d = 0; for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i); return d === 0; }

// ---- 1. gate ---------------------------------------------------------------------------------
const DAY = 86400;
async function pass(req, env) {
  if (!env.PREVIEW_PASS || env.PREVIEW_PASS.length < 8) return false;
  const c = cookies(req).el_preview || '', [exp, sig] = c.split('.');
  if (!exp || !sig || +exp < Date.now() / 1000) return false;
  return same(sig, await hmac(env.PREVIEW_PASS, 'estate-preview:' + exp));
}
function loginPage(msg, locked) {
  const body = locked
    ? '<p>This preview is locked. It opens once its passphrase has been set in Cloudflare.</p>'
    : '<p>This is a private test copy of the Estate Landscapers website. It uses made-up data and cannot send an enquiry.</p>' + (msg ? '<p class="e">' + msg + '</p>' : '') +
      '<form method="post" action="/__preview/login"><label for="p">Tester passphrase</label><input id="p" name="pass" type="password" autocomplete="current-password" required autofocus><button>Open preview</button></form>';
  return new Response('<!doctype html><html lang="en-AU"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex,nofollow"><title>Private preview</title>' +
    '<style>body{font:16px/1.5 system-ui,sans-serif;background:#F6F3EE;color:#1F2328;margin:0;display:grid;place-items:center;min-height:100vh}main{max-width:22rem;padding:24px}h1{font-size:1.25rem}label{display:block;font-weight:600;margin:16px 0 6px}input{width:100%;box-sizing:border-box;font:inherit;padding:12px;border:1px solid #DCD5C9;border-radius:8px}button{margin-top:12px;width:100%;font:inherit;font-weight:600;padding:13px;border:0;border-radius:8px;background:#1E5BFF;color:#fff}.e{color:#B42318}</style>' +
    '<main><h1>Estate Landscapers: private preview</h1>' + body + '</main></html>',
    { status: locked ? 503 : 401, headers: { 'Content-Type': 'text/html; charset=utf-8', ...SAFE, 'Content-Security-Policy': "default-src 'none'; style-src 'unsafe-inline'; form-action 'self'; frame-ancestors 'none'" } });
}
async function login(req, env) {
  const form = await req.formData().catch(() => null), given = form ? String(form.get('pass') || '') : '';
  await new Promise(r => setTimeout(r, 400));                       // slows guessing a little
  if (!same(await hmac(env.PREVIEW_PASS, given), await hmac(env.PREVIEW_PASS, env.PREVIEW_PASS))) return loginPage('That passphrase is not right.');
  const exp = Math.floor(Date.now() / 1000) + 7 * DAY;
  return new Response(null, { status: 303, headers: { Location: '/', ...SAFE, 'Set-Cookie': 'el_preview=' + exp + '.' + await hmac(env.PREVIEW_PASS, 'estate-preview:' + exp) + '; Path=/; Max-Age=' + 7 * DAY + '; HttpOnly; Secure; SameSite=Lax' } });
}

// ---- 3. synthetic estimator ------------------------------------------------------------------
// Stateless: the made-up answers ride in a cookie on the tester's own browser.
const REACTIONS = [{ v: 'works', label: 'Yes, that works' }, { v: 'high', label: 'Higher than I expected' }];
function readAnswers(req) { try { return JSON.parse(decodeURIComponent(cookies(req).el_preview_est || '%7B%7D')); } catch (e) { return {}; } }
const keep = a => ({ 'Set-Cookie': 'el_preview_est=' + encodeURIComponent(JSON.stringify(a)).slice(0, 3500) + '; Path=/__mock; Max-Age=' + DAY + '; HttpOnly; Secure; SameSite=Strict' });
function ballpark(a) {
  const sz = a.sizes || {}, scope = (a.scope || []).filter(id => snap.sizes.some(z => z.id === id));
  const known = scope.filter(id => typeof sz[id] === 'number'), unknown = scope.filter(id => sz[id] === 'unknown');
  const z = id => snap.sizes.find(s => s.id === id), FAKE = 100;      // synthetic dollars per unit, the same for everything
  const sum = known.reduce((t, id) => t + sz[id] * FAKE, 0), tooUnknown = !known.length || unknown.length > known.length;
  return { lo: tooUnknown ? 0 : Math.round(sum * 0.9), hi: tooUnknown ? 0 : Math.round(sum * 1.6), decline: false, tooUnknown, tier: sum * 1.6 < 10000 ? 'small' : 'standard', askReaction: false,
    headline: tooUnknown ? 'We need a few more answers to give you a range.' : 'PREVIEW ONLY: a made-up range, not a real price.',
    body: 'Synthetic preview data. Nothing here was sent to Estate Landscapers.\n\nThe low end stands for Essential finishes and the high end for Luxe.',
    included: known.map(id => ({ name: z(id).label, qty: sz[id] + ' ' + z(id).unit })),
    allowed: typeof a.accessMm === 'number' && a.accessMm < 900 ? ['Narrow side access'] : [],
    excluded: unknown.map(id => ({ name: z(id).label, why: 'size not known' })).concat((a.scope || []).includes('planting') ? [{ name: 'Planting', why: 'priced from the plan' }] : []) };
}
async function estimator(route, req) {
  const body = req.method === 'POST' ? await req.json().catch(() => ({})) : {}, a = readAnswers(req);
  const open = (answers, extra) => json({ token: 'preview-synthetic', first: 'Tester', steps: snap.steps, sizes: snap.sizes, answers, reactions: REACTIONS, small: false, expires: null, completed: false, booked: false, saved: Object.keys(answers).length, email: 'tester@example.com' }, 200, extra);
  if (route === '/start-now') return json({ ok: true, email: 't***@example.com' }, 200, keep({}));      // a new estimate starts empty
  if (route === '/start' || route === '/resend') return json({ ok: true, email: 't***@example.com' });
  if (route === '/auth') return /^\d{4}$/.test(String(body.code || '')) ? open(a) : json({ error: 'Preview: type any 4 digits as the code.' }, 400);
  if (route === '/auth-resume') return req.headers.get('X-Est-Token') === 'preview-synthetic' ? open(a) : json({ error: 'Session expired' }, 401);
  if (route === '/answers') { const next = { ...a, ...(body.answers && typeof body.answers === 'object' ? body.answers : {}) }; return json({ ok: true }, 200, keep(next)); }
  if (route === '/complete') return json(ballpark(a));
  if (route === '/slots') return json({ slots: [] });
  return json({ ok: true, mock: true });
}
// ---- 2. Fern --------------------------------------------------------------------------------
async function fern(req, url, env) {
  const sim = cookies(req).el_preview_fernsim || 'ok';
  if (sim === 'off') return url.pathname.endsWith('/health') ? json({ ok: true, enabled: false, simulated: 'off' }) : json({ ok: false, code: 'disabled', message: 'Fern is switched off at the moment. The estimate and the rest of the site work as normal.' }, 503);
  if (sim === 'timeout' && req.method === 'POST') { await new Promise(r => setTimeout(r, 25000)); return json({ ok: false, code: 'unavailable', message: '' }, 504); }
  if (!env.FERN) return json({ ok: false, code: 'unavailable', message: '' }, 502);
  const headers = new Headers(); for (const k of ['content-type', 'origin', 'cf-connecting-ip', 'x-fern-debug']) if (req.headers.get(k)) headers.set(k, req.headers.get(k));
  const res = await env.FERN.fetch(new Request('https://fern.internal' + url.pathname.replace(/^\/__fern/, '') + url.search, { method: req.method, headers, body: req.method === 'POST' ? await req.arrayBuffer() : undefined }));
  const out = new Headers(res.headers); for (const [k, v] of Object.entries(SAFE)) out.set(k, v);
  return new Response(res.body, { status: res.status, headers: out });
}

export default {
  async fetch(req, env) {
    const url = new URL(req.url), p = url.pathname;
    if (p === '/robots.txt') return new Response('User-agent: *\nDisallow: /\n', { headers: { 'Content-Type': 'text/plain', ...SAFE } });
    if (!env.PREVIEW_PASS || env.PREVIEW_PASS.length < 8) return loginPage('', true);
    if (p === '/__preview/login' && req.method === 'POST') return login(req, env);
    if (!(await pass(req, env))) return /^\/(__fern|__mock)\//.test(p) || req.method !== 'GET' ? json({ ok: false, error: 'Preview sign-in needed' }, 401) : loginPage('');
    if (p === '/__preview/logout') return new Response(null, { status: 303, headers: { Location: '/', ...SAFE, 'Set-Cookie': 'el_preview=; Path=/; Max-Age=0; Secure; HttpOnly' } });
    if (p.startsWith('/__fern/')) return fern(req, url, env);
    if (p.startsWith('/__mock/api/public/estimate')) return estimator(p.slice('/__mock/api/public/estimate'.length), req);
    if (req.method !== 'GET' && req.method !== 'HEAD') return json({ ok: true, mock: true, posts: [] });     // enquiry forms etc: swallowed
    const res = await env.ASSETS.fetch(req);
    const out = new Headers(res.headers); for (const [k, v] of Object.entries(SAFE)) out.set(k, v);
    const sim = url.searchParams.get('fernsim');
    if (sim === 'off' || sim === 'timeout' || sim === 'ok') out.append('Set-Cookie', 'el_preview_fernsim=' + sim + '; Path=/__fern; Max-Age=3600; Secure; HttpOnly; SameSite=Strict');
    return new Response(res.body, { status: res.status, headers: out });
  },
};
