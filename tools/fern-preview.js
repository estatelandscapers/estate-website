/* Preview-only helpers for Ask Fern, used by tools/preview-server.js. Never deployed.
   1. A synthetic estimator back end, so the estimator can be walked end to end in preview
      with made-up data. The questions come from fern/content/estimator-snapshot.json (the
      real question set); the "price" is an obviously fake sum, not Estate pricing.
   2. The Fern service itself (fern/src/core.mjs, the same handler the Worker runs) mounted at
      /__fern, with the Claude call replaced by fern/test/mock-claude.mjs. No key, no network.
   Environment:
     PREVIEW_FERN=0            serve the pages with Fern switched off (the rollback state)
     PREVIEW_FERN_SERVICE=0    pages show Fern, but the service answers "disabled"
     PREVIEW_FERN_MODE=ok|timeout|error|hostile   how the mocked Claude behaves
     PREVIEW_FERN_RATE=n       raise the per-visitor rate limit (long automated test runs only)
     FERN_MOCK_LOG=/path       append every would-be Claude request to this file */
const path = require('path');
const snap = require('../fern/content/estimator-snapshot.json');
const sessions = new Map();
const REACTIONS = [{ v: 'works', label: 'Yes, that works' }, { v: 'high', label: 'Higher than I expected' }];
function session(tok) { if (!sessions.has(tok)) sessions.set(tok, { answers: {}, saved: 0, completed: false }); return sessions.get(tok); }
function open(tok) { const s = session(tok); return { token: tok, first: 'Sam', steps: snap.steps, sizes: snap.sizes, answers: s.answers, reactions: REACTIONS, small: false, expires: null, completed: s.completed, booked: false, saved: s.saved, email: 'sam@example.com' }; }
function ballpark(a) {
  const sz = a.sizes || {}, scope = (a.scope || []).filter(id => snap.sizes.some(z => z.id === id));
  const known = scope.filter(id => typeof sz[id] === 'number'), unknown = scope.filter(id => sz[id] === 'unknown');
  const label = id => snap.sizes.find(z => z.id === id);
  const FAKE = 100;                                           // synthetic dollars per unit, the same for everything
  const sum = known.reduce((t, id) => t + sz[id] * FAKE, 0);
  const tooUnknown = !known.length || unknown.length > known.length;
  const narrow = typeof a.accessMm === 'number' && a.accessMm < 900;
  return { lo: tooUnknown ? 0 : Math.round(sum * 0.9), hi: tooUnknown ? 0 : Math.round(sum * 1.6), decline: false, tooUnknown, tier: sum * 1.6 < 10000 ? 'small' : 'standard', askReaction: false,
    headline: tooUnknown ? 'We need a few more answers to give you a range.' : 'A synthetic preview range, not a real price.',
    body: 'Preview data only. The low end is Essential finishes and the high end is Luxe.',
    included: known.map(id => ({ name: label(id).label, qty: sz[id] + ' ' + label(id).unit })),
    allowed: narrow ? ['Narrow side access'] : [],
    excluded: unknown.map(id => ({ name: label(id).label, why: 'size not known' })).concat((a.scope || []).includes('planting') ? [{ name: 'Planting', why: 'priced from the plan' }] : []) };
}
// Returns a JSON-able reply for /__mock/api/public/estimate/<route>, or null for anything else.
function estimator(route, body, auth) {
  const tok = (auth || '').replace(/^Bearer\s+/i, '') || 'preview-' + Math.random().toString(36).slice(2, 10);
  if (route === '/start' || route === '/start-now' || route === '/resend') return { ok: true, email: 's***@example.com' };
  if (route === '/auth') return /^\d{4}$/.test(String(body.code || '')) ? open('preview-' + Math.random().toString(36).slice(2, 10)) : { __status: 400, error: 'That code does not match. Check the email and try again.' };
  if (route === '/auth-resume') return sessions.has(tok) ? open(tok) : { __status: 401, error: 'Session expired' };
  const s = session(tok);
  if (route === '/answers') { Object.assign(s.answers, body.answers || {}); s.saved++; return { ok: true }; }
  if (route === '/complete') { s.completed = true; return ballpark(s.answers); }
  if (route === '/slots') return { slots: [] };
  return { ok: true, mock: true };
}

let handlerP = null;
function fernHandler() {
  if (!handlerP) handlerP = Promise.all([import(path.join(__dirname, '..', 'fern', 'src', 'core.mjs')), import(path.join(__dirname, '..', 'fern', 'test', 'mock-claude.mjs'))])
    .then(([core, mock]) => { if (process.env.PREVIEW_FERN_RATE) core.LIMITS.perMinute = core.LIMITS.perHour = +process.env.PREVIEW_FERN_RATE; return core.createHandler({ callClaude: mock.mockClaude(process.env.PREVIEW_FERN_MODE || 'ok'), log: o => console.log('[fern] ' + JSON.stringify(o)) }); });
  return handlerP;
}
// Runs one request through the real Fern handler. `raw` is the request body as a Buffer.
async function fern(req, raw, port) {
  const handle = await fernHandler();
  const headers = {}; for (const k of ['origin', 'content-type']) if (req.headers[k]) headers[k] = req.headers[k];
  const request = new Request('http://localhost:' + port + req.url.replace(/^\/__fern/, ''), { method: req.method, headers, body: req.method === 'POST' ? raw : undefined });
  const res = await handle(request, { FERN_ENABLED: process.env.PREVIEW_FERN_SERVICE === '0' ? '0' : '1', ALLOWED_ORIGINS: 'http://localhost:' + port + ',http://127.0.0.1:' + port });
  return { status: res.status, headers: Object.fromEntries(res.headers), body: await res.text() };
}
// Switch Fern on in a served page (the files on disk keep whatever data/fern.json says).
function page(html) { return process.env.PREVIEW_FERN === '0' ? html.replace(/data-enabled="[01]" data-rollout="[\d.]+" data-endpoint="[^"]*"/, 'data-enabled="0" data-rollout="0" data-endpoint=""') : html.replace(/data-enabled="[01]" data-rollout="[\d.]+" data-endpoint="[^"]*"/, 'data-enabled="1" data-rollout="100" data-endpoint="/__fern"'); }
module.exports = { estimator, fern, page };
