// The website Worker's half of the STAFF-ONLY Fern test at /fern-test/.
//
// Everything under /fern-test/ is refused (plain 404) unless the request carries a valid
// Cloudflare Access token for the Fern test application (see shared/access.mjs). That holds
// on every hostname this Worker answers on, so the *.workers.dev and branch-preview
// addresses cannot be used to walk around Access.
//
//   /fern-test/               staff landing page and the test copies of the site's pages
//   /fern-test/api/estimate/  a SYNTHETIC estimator back end: the real quote tool is never
//                             called, so no lead, email, text, customer record or booking
//                             can be created. Its "price" is a made-up sum.
//   /fern-test/api/fern/      belongs to the separate Fern test Worker (fern/, env
//                             "stafftest"), which Cloudflare routes there directly. If that
//                             Worker is not deployed the request lands here and gets a clear
//                             "not deployed" answer, and the pages fall back to built-in help.
//
// This module uses none of the website Worker's bindings except ASSETS (the static files):
// not the Instagram KV namespace, not its secrets.
import snap from '../fern/content/estimator-snapshot.json' with { type: 'json' };
import { verifyAccess, refused, TEST_PREFIX } from '../shared/access.mjs';

const API_EST = TEST_PREFIX + '/api/estimate', API_FERN = TEST_PREFIX + '/api/fern';
// Only this origin (the hash is the site's one inline script, which switches on motion): the browser itself refuses to talk to Google Analytics, Google Ads, Meta
// or the production estimator from a test page.
const CSP = "default-src 'self'; script-src 'self' 'sha256-2+cibmYkbCWokMAdDyloIObzMFpCIkpLX5k9QBlBcic='; style-src 'self' 'unsafe-inline'; font-src 'self'; img-src 'self' data:; media-src 'self'; connect-src 'self'; frame-src 'none'; frame-ancestors 'none'; base-uri 'self'; form-action 'self'";
const SAFE = { 'X-Robots-Tag': 'noindex, nofollow, noarchive', 'Cache-Control': 'private, no-store', 'Referrer-Policy': 'no-referrer', 'X-Content-Type-Options': 'nosniff', 'Content-Security-Policy': CSP };
const json = (o, status = 200, extra = {}) => new Response(JSON.stringify(o), { status, headers: { 'Content-Type': 'application/json; charset=utf-8', ...SAFE, ...extra } });
const cookies = req => Object.fromEntries((req.headers.get('Cookie') || '').split(/;\s*/).filter(Boolean).map(c => { const i = c.indexOf('='); return [c.slice(0, i), c.slice(i + 1)]; }));

// ---- synthetic estimator ---------------------------------------------------------------------
// Stateless: the made-up answers ride in a cookie on the tester's own browser.
const DAY = 86400, COOKIE = 'el_ferntest_est', TOKEN = 'fern-test-synthetic';
const REACTIONS = [{ v: 'works', label: 'Yes, that works' }, { v: 'high', label: 'Higher than I expected' }];
function readAnswers(req) { try { const a = JSON.parse(decodeURIComponent(cookies(req)[COOKIE] || '%7B%7D')); return a && typeof a === 'object' && !Array.isArray(a) ? a : {}; } catch (e) { return {}; } }
const keep = a => ({ 'Set-Cookie': COOKIE + '=' + encodeURIComponent(JSON.stringify(a)).slice(0, 3500) + '; Path=' + API_EST + '; Max-Age=' + DAY + '; HttpOnly; Secure; SameSite=Strict' });
function ballpark(a) {
  const sz = a.sizes || {}, scope = (Array.isArray(a.scope) ? a.scope : []).filter(id => snap.sizes.some(z => z.id === id));
  const known = scope.filter(id => typeof sz[id] === 'number'), unknown = scope.filter(id => sz[id] === 'unknown');
  const z = id => snap.sizes.find(s => s.id === id), FAKE = 100;      // synthetic dollars per unit, the same for everything
  const sum = known.reduce((t, id) => t + sz[id] * FAKE, 0), tooUnknown = !known.length || unknown.length > known.length;
  return { lo: tooUnknown ? 0 : Math.round(sum * 0.9), hi: tooUnknown ? 0 : Math.round(sum * 1.6), decline: false, tooUnknown, tier: sum * 1.6 < 10000 ? 'small' : 'standard', askReaction: false,
    headline: tooUnknown ? 'We need a few more answers to give you a range.' : 'STAFF TEST: a sample range, not a real price.',
    body: 'Sample data for the staff test. Nothing here was sent to Estate Landscapers.\n\nThe low end stands for Essential finishes and the high end for Luxe.',
    included: known.map(id => ({ name: z(id).label, qty: sz[id] + ' ' + z(id).unit })),
    allowed: typeof a.accessMm === 'number' && a.accessMm < 900 ? ['Narrow side access'] : [],
    excluded: unknown.map(id => ({ name: z(id).label, why: 'size not known' })).concat((Array.isArray(a.scope) ? a.scope : []).includes('planting') ? [{ name: 'Planting', why: 'priced from the plan' }] : []) };
}
async function estimator(route, req) {
  const body = req.method === 'POST' ? await req.json().catch(() => ({})) : {}, a = readAnswers(req);
  const open = (answers, extra) => json({ token: TOKEN, first: 'Tester', steps: snap.steps, sizes: snap.sizes, answers, reactions: REACTIONS, small: false, expires: null, completed: false, booked: false, saved: Object.keys(answers).length, email: 'tester@example.com' }, 200, extra);
  if (route === '/start-now') return json({ ok: true, email: 't***@example.com' }, 200, keep({}));      // a new estimate starts empty
  if (route === '/start' || route === '/resend') return json({ ok: true, email: 't***@example.com' });
  if (route === '/auth') return /^\d{4}$/.test(String(body.code || '')) ? open(a) : json({ error: 'Staff test: type any 4 digits as the code.' }, 400);
  if (route === '/auth-resume') return req.headers.get('X-Est-Token') === TOKEN ? open(a) : json({ error: 'Session expired' }, 401);
  if (route === '/answers') { const next = { ...a, ...(body.answers && typeof body.answers === 'object' ? body.answers : {}) }; return json({ ok: true }, 200, keep(next)); }
  if (route === '/complete') return json(ballpark(a));
  if (route === '/slots') return json({ slots: [] });
  return json({ ok: true, mock: true });                              // booking, uploads, reactions: accepted and dropped
}

export async function handleFernTest(request, env, url) {
  const who = await verifyAccess(request, env);
  if (!who.ok) { console.log(JSON.stringify({ at: 'fern-test-site', status: 404, code: 'access_' + who.why })); return refused(); }
  const p = url.pathname;
  if (p === API_FERN || p.startsWith(API_FERN + '/')) {
    return p.endsWith('/v1/health')
      ? json({ ok: true, enabled: false, notDeployed: true })
      : json({ ok: false, code: 'disabled', message: 'The Fern test service is not deployed yet. The estimate and the built-in help work as normal.' }, 503);
  }
  if (p === API_EST || p.startsWith(API_EST + '/')) return estimator(p.slice(API_EST.length), request);
  if (request.method !== 'GET' && request.method !== 'HEAD') return json({ ok: true, mock: true });      // any other form post: swallowed
  // Only canonical lower-case paths reach the files; anything odd that was recognised as a
  // test path (encoded, doubled slashes) has already been gated and now simply is not found.
  if (!(p === TEST_PREFIX || p.startsWith(TEST_PREFIX + '/'))) return refused();
  // /fern-test/assets/<file>: the site's own code files, served behind the same gate.
  let res;
  if (p.startsWith(TEST_PREFIX + '/assets/')) {
    const f = p.slice((TEST_PREFIX + '/assets/').length);
    if (!/^[\w.-]+\.(?:js|css|json)$/.test(f)) return refused();
    res = await env.ASSETS.fetch(new Request(new URL('/assets/' + f + url.search, url), { method: request.method }));
  } else res = await env.ASSETS.fetch(request);
  const out = new Headers(res.headers);
  for (const [k, v] of Object.entries(SAFE)) out.set(k, v);
  return new Response(res.body, { status: res.status, headers: out });
}
