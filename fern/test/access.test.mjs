// Cloudflare Access gate tests for the staff-only Fern test. Tokens are signed here with a
// throwaway key; no network:  cd fern && npm test
import test from 'node:test';
import assert from 'node:assert/strict';
import { verifyAccess, isTestPath, accessConfig, _resetKeyCacheForTests } from '../../shared/access.mjs';
import { handleFernTest } from '../../fern-test/site.mjs';
import site from '../../worker.js';
import fernTest from '../src/worker-test.mjs';

const TEAM = 'estate-test.cloudflareaccess.com', AUD = 'a'.repeat(64);
const ENV = { ACCESS_TEAM_DOMAIN: TEAM, ACCESS_AUD: AUD };
const HOST = 'https://www.estatelandscapers.com.au';
const b64 = b => Buffer.from(b).toString('base64url');
async function keypair(kid) {
  const k = await crypto.subtle.generateKey({ name: 'RSASSA-PKCS1-v1_5', modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: 'SHA-256' }, true, ['sign', 'verify']);
  return { kid, priv: k.privateKey, jwk: { ...(await crypto.subtle.exportKey('jwk', k.publicKey)), kid, alg: 'RS256', use: 'sig' } };
}
const ours = await keypair('k1'), theirs = await keypair('k1');     // same key id, different key: a forger
const now = () => Math.floor(Date.now() / 1000);
async function token(over = {}, key = ours, head = {}) {
  const h = b64(JSON.stringify({ alg: 'RS256', kid: key.kid, typ: 'JWT', ...head }));
  const c = b64(JSON.stringify({ iss: 'https://' + TEAM, aud: [AUD], exp: now() + 600, iat: now() - 5, nbf: now() - 5, email: 'staff@example.com', type: 'app', ...over }));
  const sig = await crypto.subtle.sign('RSASSA-PKCS1-v1_5', key.priv, new TextEncoder().encode(h + '.' + c));
  return h + '.' + c + '.' + b64(new Uint8Array(sig));
}
// Every test fetches "Cloudflare's" keys from here.
let certFetches = 0;
const realFetch = globalThis.fetch;
globalThis.fetch = async (u) => {
  if (String(u) === 'https://' + TEAM + '/cdn-cgi/access/certs') { certFetches++; return new Response(JSON.stringify({ keys: [ours.jwk] }), { headers: { 'content-type': 'application/json' } }); }
  throw new Error('unexpected outbound request: ' + u);
};
test.after(() => { globalThis.fetch = realFetch; });
const req = (path, tok, init = {}) => new Request((init.host || HOST) + path, { method: init.method || 'GET', body: init.body, headers: { ...(tok ? { 'Cf-Access-Jwt-Assertion': tok } : {}), ...(init.headers || {}) } });
const ASSETS = { fetch: async r => new Response('<html>PAGE ' + new URL(r.url).pathname + '</html>', { headers: { 'content-type': 'text/html', 'Content-Security-Policy': "default-src *" } }) };
const SITE_ENV = { ...ENV, ASSETS, IG: { get: async () => { throw new Error('the staff test must not touch the Instagram KV'); } } };

test('a valid Access token for this application is accepted', async () => {
  const r = await verifyAccess(req('/fern-test/', await token()), ENV);
  assert.deepEqual(r, { ok: true, email: 'staff@example.com' });
});
test('refused: no token, garbage, wrong audience, wrong issuer, expired, not yet valid, forged signature, unsigned', async () => {
  const cases = {
    no_token: undefined,
    garbage: 'abc.def',
    wrong_audience: await token({ aud: ['b'.repeat(64)] }),
    wrong_issuer: await token({ iss: 'https://someone-else.cloudflareaccess.com' }),
    expired: await token({ exp: now() - 10 }),
    no_expiry: await token({ exp: undefined }),
    not_yet_valid: await token({ nbf: now() + 3600 }),
    forged: await token({}, theirs),
    alg_none: (await token({}, ours, { alg: 'none' })).split('.').slice(0, 2).join('.') + '.',
    hs256: await token({}, ours, { alg: 'HS256' }),
    unknown_key: await token({}, { ...theirs, kid: 'zzz' }),
    tampered: (t => { const p = t.split('.'); p[1] = b64(JSON.stringify({ iss: 'https://' + TEAM, aud: [AUD], exp: now() + 9999, email: 'attacker@example.com' })); return p.join('.'); })(await token()),
  };
  for (const [name, tok] of Object.entries(cases)) {
    const r = await verifyAccess(req('/fern-test/', tok), ENV);
    assert.equal(r.ok, false, name + ' must be refused (' + r.why + ')');
  }
});
test('fails closed: missing or malformed configuration refuses everyone, even with a good token', async () => {
  const tok = await token();
  for (const env of [{}, { ACCESS_TEAM_DOMAIN: TEAM }, { ACCESS_AUD: AUD }, { ACCESS_TEAM_DOMAIN: 'evil.example.com', ACCESS_AUD: AUD }, { ACCESS_TEAM_DOMAIN: TEAM, ACCESS_AUD: 'short' }]) {
    assert.equal(accessConfig(env), null);
    assert.equal((await verifyAccess(req('/fern-test/', tok), env)).ok, false);
  }
  // The local-testing key override only ever accepts an address on this machine.
  assert.equal(accessConfig({ ...ENV, ACCESS_CERTS_URL_TEST: 'https://evil.example/certs' }).certsUrl, 'https://' + TEAM + '/cdn-cgi/access/certs');
  assert.equal(accessConfig({ ...ENV, ACCESS_CERTS_URL_TEST: 'http://127.0.0.1:9911/certs' }).local, true);
});
test('only the live www hostname: workers.dev, branch previews and the apex are refused even with a good token', async () => {
  const tok = await token();
  for (const host of ['https://estate-website.estatelandscapers.workers.dev', 'https://claude-fern-ai-guide-estate-website.estatelandscapers.workers.dev', 'https://estate-fern-stafftest.estatelandscapers.workers.dev', 'https://estatelandscapers.com.au', 'http://localhost:8787']) {
    assert.equal((await verifyAccess(req('/fern-test/', tok, { host }), ENV)).ok, false, host);
    assert.equal((await site.fetch(req('/fern-test/', tok, { host }), SITE_ENV, {})).status, host === 'https://estatelandscapers.com.au' ? 301 : 404, 'site ' + host);
    assert.equal((await fernTest.fetch(req('/fern-test/api/fern/v1/health', tok, { host }), { ...ENV, FERN_ENABLED: '1' })).status, 404, 'fern ' + host);
  }
});
test('the bare domain is sent to www (where the Access sign-in is) instead of a dead end; nothing else is served there', async () => {
  const tok = await token();
  const r = await site.fetch(req('/fern-test/turf/?x=1', tok, { host: 'https://estatelandscapers.com.au' }), SITE_ENV, {});
  assert.equal(r.status, 301); assert.equal(r.headers.get('location'), 'https://www.estatelandscapers.com.au/fern-test/turf/?x=1');
  assert.equal((await site.fetch(req('/fern-test/api/estimate/complete', tok, { host: 'https://estatelandscapers.com.au', method: 'POST', body: '{}' }), SITE_ENV, {})).status, 404);
});
test('unknown key ids cannot be used to hammer the key endpoint', async () => {
  _resetKeyCacheForTests(); certFetches = 0;
  for (let i = 0; i < 20; i++) await verifyAccess(req('/fern-test/', await token({}, { ...theirs, kid: 'x' + i })), ENV);
  assert.ok(certFetches <= 2, 'fetched ' + certFetches + ' times');
});
test('test paths are recognised however they are spelled; ordinary pages are not', () => {
  for (const p of ['/fern-test', '/fern-test/', '/fern-test/estimate/', '/FERN-TEST/', '/Fern-Test/api/fern/v1/chat', '//fern-test/', '/%66ern-test/', '/fern%2Dtest/', '/%2566ern-test/', '/assets/..%2Ffern-test/index.html', '/fern-test.html', '/x\\fern-test/', '/fern-test%'])
    assert.equal(isTestPath(p), true, p);
  for (const p of ['/', '/residential/quote/', '/estimate/', '/assets/fern.js', '/assets/fern-finishes.json', '/api/instagram', '/fern/', '/ferntest/'])
    assert.equal(isTestPath(p), false, p);
});

test('website Worker: signed-out visitors get a plain 404 for the page, the files and both APIs', async () => {
  for (const [path, init] of [['/fern-test/', {}], ['/fern-test', {}], ['/fern-test/estimate/', {}], ['/fern-test/test.js', {}], ['/FERN-TEST/', {}], ['/%66ern-test/', {}],
    ['/fern-test/api/estimate/start-now', { method: 'POST', body: '{}' }], ['/fern-test/api/estimate/complete', { method: 'POST', body: '{}' }], ['/fern-test/api/fern/v1/chat', { method: 'POST', body: '{}' }], ['/fern-test/api/fern/v1/health', {}]]) {
    for (const tok of [undefined, await token({ exp: now() - 1 }), await token({}, theirs)]) {
      const res = await site.fetch(req(path, tok, init), SITE_ENV, {});
      assert.equal(res.status, 404, path); assert.equal(await res.text(), 'Not found');
      assert.equal(res.headers.get('set-cookie'), null);
    }
  }
});
test('website Worker: a signed-in tester gets the pages (own strict CSP, noindex, never cached) and a synthetic estimator', async () => {
  const tok = await token();
  const page = await site.fetch(req('/fern-test/estimate/', tok), SITE_ENV, {});
  assert.equal(page.status, 200); assert.match(await page.text(), /PAGE \/fern-test\/estimate\//);
  assert.match(page.headers.get('Content-Security-Policy'), /connect-src 'self';/); assert.doesNotMatch(page.headers.get('Content-Security-Policy'), /google|facebook|https:/);
  assert.match(page.headers.get('X-Robots-Tag'), /noindex/); assert.match(page.headers.get('Cache-Control'), /no-store/);
  assert.equal((await site.fetch(req('/FERN-TEST/estimate/', tok), SITE_ENV, {})).status, 404, 'odd spellings are gated, then simply not found');

  const start = await site.fetch(req('/fern-test/api/estimate/start-now', tok, { method: 'POST', body: JSON.stringify({ first: 'Real', email: 'real.person@example.com', phone: '0400111222' }) }), SITE_ENV, {});
  assert.equal(start.status, 200); assert.doesNotMatch(JSON.stringify(await start.json()) + start.headers.get('set-cookie'), /real\.person|0400111222/, 'contact details are dropped, not stored');
  const save = await site.fetch(req('/fern-test/api/estimate/answers', tok, { method: 'POST', body: JSON.stringify({ answers: { scope: ['turf'], sizes: { turf: 40 } } }) }), SITE_ENV, {});
  const cookie = save.headers.get('set-cookie').split(';')[0];
  assert.match(save.headers.get('set-cookie'), /Path=\/fern-test\/api\/estimate; .*HttpOnly; Secure; SameSite=Strict/);
  const done = await (await site.fetch(req('/fern-test/api/estimate/complete', tok, { method: 'POST', body: '{}', headers: { Cookie: cookie } }), SITE_ENV, {})).json();
  assert.equal(done.lo, 3600); assert.equal(done.hi, 6400); assert.match(done.headline, /STAFF TEST/);
  const fern = await site.fetch(req('/fern-test/api/fern/v1/chat', tok, { method: 'POST', body: '{}' }), SITE_ENV, {});
  assert.equal(fern.status, 503, 'no Fern code in the website Worker: it only reports that the Fern test Worker is not deployed');
});
test('website Worker: the rest of the site is unchanged by the gate', async () => {
  const env = { ASSETS, IG: { get: async () => null } };
  const home = await site.fetch(new Request(HOST + '/'), env, {});
  assert.equal(home.status, 200); assert.equal(home.headers.get('Content-Security-Policy'), 'default-src *', 'public pages keep their own headers');
  assert.equal((await site.fetch(new Request(HOST + '/residential/quote/'), env, {})).status, 200);
  assert.equal((await site.fetch(new Request('https://estatelandscapers.com.au/residential/'), env, {})).status, 301);
  assert.equal((await (await site.fetch(new Request(HOST + '/api/instagram'), env, {})).json()).posts.length, 0);
});

const FERN_ENV = { ...ENV, FERN_ENABLED: '1', ALLOWED_ORIGINS: HOST };
const chat = (tok, body, headers = {}) => req('/fern-test/api/fern/v1/chat', tok, { method: 'POST', body: JSON.stringify(body), headers: { 'Content-Type': 'application/json', Origin: HOST, ...headers } });
const ASK = { v: 1, surface: 'site', step: null, result: null, messages: [{ role: 'user', text: 'Which turf suits shade?' }] };
test('Fern test Worker: every endpoint refuses signed-out, expired and forged requests before any Fern code runs', async () => {
  for (const tok of [undefined, await token({ exp: now() - 1 }), await token({}, theirs), await token({ aud: ['c'.repeat(64)] })]) {
    for (const r of [chat(tok, ASK), req('/fern-test/api/fern/v1/health', tok), req('/fern-test/api/fern/', tok), req('/v1/chat', tok, { method: 'POST', body: '{}' }), req('/', tok)]) {
      const res = await fernTest.fetch(r, FERN_ENV);
      assert.equal(res.status, 404); assert.equal(await res.text(), 'Not found');
    }
  }
  assert.equal((await fernTest.fetch(chat(await token(), ASK), { FERN_ENABLED: '1', ALLOWED_ORIGINS: HOST })).status, 404, 'no Access configuration = closed');
});
test('Fern test Worker: a signed-in tester gets answers (mock until a key is stored), with the usual checks still applied', async () => {
  const tok = await token();
  const health = await (await fernTest.fetch(req('/fern-test/api/fern/v1/health', tok), FERN_ENV)).json();
  assert.equal(health.enabled, true); assert.equal(health.claude, 'mock');
  const res = await fernTest.fetch(chat(tok, ASK, { 'X-Fern-Debug': '1' }), FERN_ENV);
  assert.equal(res.status, 200);
  const body = await res.json();
  assert.equal(body.ok, true); assert.ok(body.reply.length > 0); assert.ok(Array.isArray(body._sentToClaude));
  assert.doesNotMatch(JSON.stringify(body), /staff@example\.com/, 'the tester identity from Access is never passed on');
  assert.match(res.headers.get('Cache-Control'), /no-store/);
  assert.equal((await fernTest.fetch(chat(tok, ASK, { Origin: 'https://evil.example' }), FERN_ENV)).status, 403, 'other origins still refused');
  assert.equal((await fernTest.fetch(chat(tok, { ...ASK, extra: 'field' }), FERN_ENV)).status, 400, 'unexpected fields still refused');
  assert.equal((await fernTest.fetch(req('/fern-test/api/fernX/v1/health', tok), FERN_ENV)).status, 404);
  assert.equal((await fernTest.fetch(chat(tok, ASK), { ...FERN_ENV, FERN_ENABLED: '0' })).status, 503, 'the service switch still works');
});
