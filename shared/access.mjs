// Cloudflare Access check, shared by the website Worker (/fern-test/ pages and synthetic
// estimator) and the Fern staff-test Worker (/fern-test/api/fern/).
//
// Cloudflare Access signs every request it lets through with a token in the
// `Cf-Access-Jwt-Assertion` header. Only requests carrying a token that is (a) signed by OUR
// Access team's keys, (b) issued for OUR Access application and (c) still in date get in.
// So a request that never went through Access (a signed-out visitor, the Worker's
// *.workers.dev address, a branch preview address, a forged header) is refused here even
// though it reached the Worker.
//
// FAIL CLOSED: no configuration, wrong hostname, any doubt = refused.
//
// Configuration (per Worker, set in the Cloudflare dashboard as type "Secret"; neither value
// is confidential, Secret is used so a deploy does not wipe it):
//   ACCESS_TEAM_DOMAIN   e.g.  estatelandscapers.cloudflareaccess.com
//   ACCESS_AUD           the Access application's "Application Audience (AUD) Tag"
export const TEST_HOST = 'www.estatelandscapers.com.au';
export const TEST_PREFIX = '/fern-test';

const TEAM_RE = /^[a-z0-9-]{1,63}\.cloudflareaccess\.com$/;
const AUD_RE = /^[a-f0-9]{32,128}$/;
// Local testing only: a JWKS address on this machine. Anything else is ignored, so this
// cannot be used to point a deployed Worker at someone else's keys.
const LOCAL_RE = /^http:\/\/(127\.0\.0\.1|localhost):\d{2,5}\/[\w./-]*$/;
const clean = v => String(v || '').trim().replace(/^https:\/\//, '').replace(/\/+$/, '').toLowerCase();

export function accessConfig(env) {
  const team = clean(env && env.ACCESS_TEAM_DOMAIN), aud = String((env && env.ACCESS_AUD) || '').trim().toLowerCase();
  if (!TEAM_RE.test(team) || !AUD_RE.test(aud)) return null;
  const local = LOCAL_RE.test(String((env && env.ACCESS_CERTS_URL_TEST) || '')) ? String(env.ACCESS_CERTS_URL_TEST) : '';
  return { team, aud, issuer: 'https://' + team, certsUrl: local || 'https://' + team + '/cdn-cgi/access/certs', local: !!local };
}

/** Is this request for the staff test at all? Decodes and flattens the path first, so
 *  /FERN-TEST/, //fern-test/ and /%66ern-test/ are all recognised (and therefore gated). */
export function isTestPath(pathname) {
  let p = String(pathname || '');
  for (let i = 0; i < 3 && /%[0-9a-f]{2}/i.test(p); i++) { try { p = decodeURIComponent(p); } catch (e) { return true; } }   // undecodable: treat as gated
  p = p.replace(/\\/g, '/').replace(/\/{2,}/g, '/').toLowerCase();
  return p.includes(TEST_PREFIX);          // anywhere in the path, so /x/..%2Ffern-test/ is caught too
}

const b64u = s => { s = s.replace(/-/g, '+').replace(/_/g, '/'); const bin = atob(s + '='.repeat((4 - s.length % 4) % 4)); const out = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i); return out; };
const jsonPart = s => JSON.parse(new TextDecoder().decode(b64u(s)));

const cache = new Map();           // certsUrl -> { at, keys: Map(kid -> CryptoKey) }
const HOUR = 3600e3, MIN_REFETCH = 60e3;
async function loadKeys(cfg, fetcher, force) {
  const hit = cache.get(cfg.certsUrl), now = Date.now();
  if (hit && !force && now - hit.at < HOUR) return hit.keys;
  if (hit && force && now - hit.at < MIN_REFETCH) return hit.keys;          // an unknown key id cannot make us hammer the endpoint
  const res = await fetcher(cfg.certsUrl, { headers: { accept: 'application/json' } });
  if (!res.ok) throw new Error('certs ' + res.status);
  const body = await res.json(), keys = new Map();
  for (const k of (body && body.keys) || []) {
    if (!k || k.kty !== 'RSA' || !k.kid || (k.alg && k.alg !== 'RS256')) continue;
    try { keys.set(k.kid, await crypto.subtle.importKey('jwk', { kty: 'RSA', n: k.n, e: k.e, alg: 'RS256', ext: true }, { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, false, ['verify'])); } catch (e) { /* skip a key we cannot read */ }
  }
  if (!keys.size) throw new Error('certs empty');
  cache.set(cfg.certsUrl, { at: now, keys });
  return keys;
}

/**
 * Returns { ok: true, email } or { ok: false, why }. Never throws. `why` is for logs only.
 * opts.fetch and opts.now exist for tests.
 */
export async function verifyAccess(request, env, opts = {}) {
  try {
    const cfg = accessConfig(env);
    if (!cfg) return { ok: false, why: 'not_configured' };
    const host = new URL(request.url).hostname;
    const hostOk = host === TEST_HOST || (cfg.local && (host === '127.0.0.1' || host === 'localhost'));
    if (!hostOk) return { ok: false, why: 'wrong_host' };
    const token = request.headers.get('Cf-Access-Jwt-Assertion') || '';
    const parts = token.split('.');
    if (token.length > 8192 || parts.length !== 3 || !parts.every(Boolean)) return { ok: false, why: 'no_token' };
    const header = jsonPart(parts[0]), claims = jsonPart(parts[1]);
    if (!header || header.alg !== 'RS256' || typeof header.kid !== 'string') return { ok: false, why: 'bad_header' };
    const fetcher = opts.fetch || fetch;
    let keys = await loadKeys(cfg, fetcher, false), key = keys.get(header.kid);
    if (!key) { keys = await loadKeys(cfg, fetcher, true); key = keys.get(header.kid); }
    if (!key) return { ok: false, why: 'unknown_key' };
    const good = await crypto.subtle.verify('RSASSA-PKCS1-v1_5', key, b64u(parts[2]), new TextEncoder().encode(parts[0] + '.' + parts[1]));
    if (!good) return { ok: false, why: 'bad_signature' };
    const now = Math.floor((opts.now ? opts.now() : Date.now()) / 1000), SKEW = 60;
    if (claims.iss !== cfg.issuer) return { ok: false, why: 'wrong_issuer' };
    const aud = Array.isArray(claims.aud) ? claims.aud : [claims.aud];
    if (!aud.includes(cfg.aud)) return { ok: false, why: 'wrong_audience' };
    if (typeof claims.exp !== 'number' || claims.exp <= now) return { ok: false, why: 'expired' };
    if (typeof claims.nbf === 'number' && claims.nbf > now + SKEW) return { ok: false, why: 'not_yet_valid' };
    if (typeof claims.iat === 'number' && claims.iat > now + SKEW) return { ok: false, why: 'issued_in_future' };
    return { ok: true, email: typeof claims.email === 'string' ? claims.email : '' };
  } catch (e) {
    return { ok: false, why: 'error' };
  }
}

/** What a refused request sees: the same plain 404 whether the test exists, is switched off
 *  or the visitor is simply not signed in. */
export function refused() {
  return new Response('Not found', { status: 404, headers: { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'private, no-store', 'X-Robots-Tag': 'noindex, nofollow, noarchive', 'X-Content-Type-Options': 'nosniff' } });
}
export function _resetKeyCacheForTests() { cache.clear(); }
