/**
 * Estate Landscapers — site Worker.
 *
 * Two jobs:
 *   1. fetch()     — serve the static site, plus GET /api/instagram from cache.
 *   2. scheduled() — once a day, pull the latest Instagram posts into KV and
 *                    refresh the access token before it can expire.
 *
 * Everything else (every page, asset and redirect) is handled by the static
 * assets binding exactly as before, so this cannot break the site: if the
 * Instagram side fails, the endpoint returns an empty list and the website
 * quietly keeps its placeholder squares.
 *
 * Required once, in Cloudflare:
 *   - KV namespace bound as IG (see wrangler.jsonc)
 *   - secret IG_TOKEN   (long-lived Instagram access token)
 *   - var    IG_USER_ID (numeric Instagram user id)
 * See INSTAGRAM-API-SETUP.md for the click-by-click.
 */

import { isTestPath } from './shared/access.mjs';
import { handleFernTest } from './fern-test/site.mjs';

const GRAPH = 'https://graph.instagram.com';
const CACHE_KEY = 'feed';
const TOKEN_KEY = 'token';       // current token lives in KV once refreshed
const WANT = 8;                  // posts to keep; the site uses the first four

/** Tokens are long and often arrive with stray whitespace or wrapping quotes
 *  from a copy-paste. Clean those rather than fail with "cannot parse". */
function clean(t) {
  return (t || '').trim().replace(/^["']|["']$/g, '').replace(/\s+/g, '');
}

async function currentToken(env) {
  const stored = env.IG ? await env.IG.get(TOKEN_KEY) : null;
  return clean(stored || env.IG_TOKEN);
}

/** Pull the latest media and store a trimmed, safe subset. */
async function refreshFeed(env) {
  if (!env.IG) return { ok: false, error: 'KV namespace IG not bound — Instagram not enabled yet' };
  const token = await currentToken(env);
  if (!token) return { ok: false, error: 'IG_TOKEN not configured' };

  // "me" resolves to whichever account the token belongs to, so no account id
  // is needed and it can never be pointed at the wrong one.
  const fields = 'id,caption,media_type,media_url,thumbnail_url,permalink,timestamp';
  const url = `${GRAPH}/me/media?fields=${fields}&limit=25&access_token=${token}`;
  const res = await fetch(url, { cf: { cacheTtl: 0 } });
  if (!res.ok) return { ok: false, error: `media fetch ${res.status}: ${(await res.text()).slice(0, 200)}` };

  const data = await res.json();
  const posts = (data.data || [])
    .filter((m) => m.media_type === 'IMAGE' || m.media_type === 'CAROUSEL_ALBUM' || m.thumbnail_url)
    .slice(0, WANT)
    .map((m) => ({
      image: m.media_type === 'VIDEO' ? m.thumbnail_url : m.media_url,
      permalink: m.permalink,
      caption: (m.caption || '').split('\n')[0].slice(0, 140),
    }))
    // Reels whose cover the API does not return come back as an automatic video frame (often black):
    // leave those out so the site shows posts with a proper cover.
    .filter((p) => p.image && p.permalink && !/\/t15\.5256-10\//.test(p.image));

  await env.IG.put(CACHE_KEY, JSON.stringify({ posts, updated: new Date().toISOString() }));
  return { ok: true, count: posts.length };
}

/** Long-lived tokens last 60 days; refreshing one resets the clock. Daily is fine. */
async function refreshToken(env) {
  if (!env.IG) return { ok: false, error: 'KV namespace IG not bound' };
  const token = await currentToken(env);
  if (!token) return { ok: false, error: 'no token' };
  const res = await fetch(`${GRAPH}/refresh_access_token?grant_type=ig_refresh_token&access_token=${token}`);
  if (!res.ok) return { ok: false, error: `refresh ${res.status}` };
  const data = await res.json();
  if (data.access_token) {
    await env.IG.put(TOKEN_KEY, data.access_token);
    return { ok: true, expires_in: data.expires_in };
  }
  return { ok: false, error: 'no access_token in response' };
}

// Video byte ranges. Workers static assets answer a Range request with the whole file (200), but browsers
// need 206 partial responses to seek in a video, and Safari will not play one without them. The homepage
// build film is scrubbed by scroll, so for .mp4 files the Worker fetches the whole asset and returns the
// requested bytes itself.
async function serveVideo(request, env) {
  if (request.method !== 'GET' && request.method !== 'HEAD') {
    return new Response(null, { status: 405, headers: { allow: 'GET, HEAD' } });
  }
  const asset = await env.ASSETS.fetch(new Request(request.url));   // no Range or validators: always the full file
  if (!asset.ok) return asset;
  const body = await asset.arrayBuffer();
  const size = body.byteLength;
  const headers = new Headers(asset.headers);
  headers.set('accept-ranges', 'bytes');
  headers.set('cache-control', 'public, max-age=2592000, stale-while-revalidate=604800');
  headers.delete('content-encoding');
  const head = request.method === 'HEAD';
  const m = /^bytes=(\d*)-(\d*)$/.exec((request.headers.get('range') || '').trim());
  if (!m || (m[1] === '' && m[2] === '')) {
    headers.set('content-length', String(size));
    return new Response(head ? null : body, { status: 200, headers });
  }
  let start, end;
  if (m[1] === '') { const n = Math.min(+m[2], size); start = size - n; end = size - 1; }   // last n bytes
  else { start = +m[1]; end = m[2] === '' ? size - 1 : Math.min(+m[2], size - 1); }
  if (start >= size || start > end) {
    return new Response(null, { status: 416, headers: { 'content-range': 'bytes */' + size, 'accept-ranges': 'bytes' } });
  }
  headers.set('content-range', 'bytes ' + start + '-' + end + '/' + size);
  headers.set('content-length', String(end - start + 1));
  return new Response(head ? null : body.slice(start, end + 1), { status: 206, headers });
}

// ---- Address suggestions for the estimator (Google Places API, New) ----------------------
// The browser never sees the key: it asks us, we ask Google. Two calls per pick:
//   /api/places/suggest?q=12 smith st&s=<session>  -> up to 5 addresses
//   /api/places/detail?id=<placeId>&s=<session>    -> the picked address, split into parts
// The same session token on both makes Google bill the typing as one lookup.
// Secret (Cloudflare dashboard, type Secret): GOOGLE_PLACES_KEY. Without it both answer 503
// and the estimator falls back to a plain text box.
const PLACES = 'https://places.googleapis.com/v1/';
const SYDNEY = { latitude: -33.75, longitude: 150.95 };   // bias towards our patch, still all of AU
const placesJson = (obj, status) => new Response(JSON.stringify(obj), {
  status: status || 200,
  headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' },
});
function sameSite(request) {
  // Our pages only. Not a lock (headers can be faked) but it stops other sites using our quota.
  const from = request.headers.get('origin') || request.headers.get('referer') || '';
  try {
    const h = new URL(from).hostname;
    return h === 'estatelandscapers.com.au' || h.endsWith('.estatelandscapers.com.au') || h.endsWith('.workers.dev') || h === 'localhost' || h === '127.0.0.1';
  } catch (e) { return false; }
}
async function places(url, request, env) {
  const key = clean(env.GOOGLE_PLACES_KEY);
  if (!key) return placesJson({ error: 'off' }, 503);
  if (request.method !== 'GET') return placesJson({ error: 'method' }, 405);
  if (!sameSite(request)) return placesJson({ error: 'forbidden' }, 403);
  const s = (url.searchParams.get('s') || '').replace(/[^A-Za-z0-9_-]/g, '').slice(0, 64);

  if (url.pathname === '/api/places/suggest') {
    const q = (url.searchParams.get('q') || '').replace(/\s+/g, ' ').trim().slice(0, 120);
    if (q.length < 3) return placesJson({ list: [] });
    const r = await fetch(PLACES + 'places:autocomplete', {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'X-Goog-Api-Key': key },
      body: JSON.stringify({
        input: q,
        includedRegionCodes: ['au'],
        includedPrimaryTypes: ['street_address', 'premise', 'subpremise'],
        locationBias: { circle: { center: SYDNEY, radius: 50000 } },
        languageCode: 'en-AU',
        sessionToken: s || undefined,
      }),
    });
    if (!r.ok) return placesJson({ error: 'upstream', status: r.status }, 502);
    const d = await r.json();
    const list = (d.suggestions || []).map(x => x.placePrediction).filter(Boolean).slice(0, 5).map(p => ({
      id: p.placeId,
      main: (p.structuredFormat && p.structuredFormat.mainText && p.structuredFormat.mainText.text) || (p.text && p.text.text) || '',
      sub: ((p.structuredFormat && p.structuredFormat.secondaryText && p.structuredFormat.secondaryText.text) || '').replace(/, Australia$/, ''),
    }));
    return placesJson({ list });
  }

  if (url.pathname === '/api/places/detail') {
    const id = (url.searchParams.get('id') || '').replace(/[^A-Za-z0-9_-]/g, '').slice(0, 300);
    if (!id) return placesJson({ error: 'id' }, 400);
    const r = await fetch(PLACES + 'places/' + id + (s ? '?sessionToken=' + s : ''), {
      headers: { 'X-Goog-Api-Key': key, 'X-Goog-FieldMask': 'addressComponents,formattedAddress,location' },
    });
    if (!r.ok) return placesJson({ error: 'upstream', status: r.status }, 502);
    const d = await r.json();
    const part = (t, short) => { const c = (d.addressComponents || []).find(a => (a.types || []).includes(t)); return c ? (short ? c.shortText : c.longText) : ''; };
    const street = [part('subpremise') && part('subpremise') + '/', part('street_number'), part('route', true)].filter(Boolean).join(' ').replace('/ ', '/');
    const suburb = part('locality') || part('sublocality') || part('postal_town');
    const state = part('administrative_area_level_1', true), postcode = part('postal_code');
    const address = street ? [street, [suburb, state, postcode].filter(Boolean).join(' ')].filter(Boolean).join(', ')
                           : String(d.formattedAddress || '').replace(/, Australia$/, '');
    return placesJson({ address, suburb, state, postcode,
      lat: d.location ? d.location.latitude : null, lng: d.location ? d.location.longitude : null });
  }
  return placesJson({ error: 'not found' }, 404);
}

// ---- Email domain check (estimator and forms) -------------------------------------------------
// /api/email-check?d=example.com.au -> { mail: true | false | null }
// Asks Cloudflare's public DNS (DNS over HTTPS) whether the domain can take email: an MX record,
// or failing that an A record (mail servers fall back to it). "No such domain" or a "null MX"
// means false. Any failure means null, and the page then says nothing. Cached for a day.
async function emailCheck(url, request, ctx) {
  if (request.method !== 'GET') return placesJson({ error: 'method' }, 405);
  if (!sameSite(request)) return placesJson({ error: 'forbidden' }, 403);
  const d = (url.searchParams.get('d') || '').toLowerCase().trim();
  if (!/^([a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/.test(d) || d.length > 253) return placesJson({ mail: false, why: 'shape' });
  const cache = caches.default, key = new Request('https://email-check.internal/' + d);
  const hit = await cache.match(key);
  if (hit) return placesJson(await hit.json());
  const ask = async type => {
    const r = await fetch('https://cloudflare-dns.com/dns-query?name=' + encodeURIComponent(d) + '&type=' + type, { headers: { accept: 'application/dns-json' } });
    if (!r.ok) throw new Error('dns ' + r.status);
    return r.json();
  };
  let out;
  try {
    const mx = await ask('MX');
    if (mx.Status === 3) out = { mail: false, why: 'no such domain' };
    else if (mx.Status !== 0) out = { mail: null };
    else {
      const recs = (mx.Answer || []).filter(a => a.type === 15).map(a => String(a.data || ''));
      if (recs.length && recs.every(r => /^0\s+\.?$/.test(r.trim()))) out = { mail: false, why: 'null mx' };
      else if (recs.length) out = { mail: true };
      else {
        const a = await ask('A');
        out = (a.Answer || []).some(x => x.type === 1) ? { mail: true, why: 'a record' } : { mail: false, why: 'no mail servers' };
      }
    }
  } catch (e) { out = { mail: null }; }
  if (out.mail !== null) ctx.waitUntil(cache.put(key, new Response(JSON.stringify(out), { headers: { 'cache-control': 'public, max-age=86400' } })));
  return placesJson(out);
}

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);

    // Staff-only Fern test (see FERN.md). Checked before anything else so that nothing under
    // /fern-test/ is ever served without a valid Cloudflare Access token, on any hostname.
    if (isTestPath(url.pathname)) {
      // The Access sign-in is on www only, so send the bare domain there first (a redirect reveals nothing).
      if (url.hostname === 'estatelandscapers.com.au' && (request.method === 'GET' || request.method === 'HEAD')) {
        url.hostname = 'www.estatelandscapers.com.au'; url.protocol = 'https:';
        return Response.redirect(url.toString(), 301);
      }
      return handleFernTest(request, env, url);
    }

    if (url.pathname === '/api/email-check') {
      try { return await emailCheck(url, request, ctx); }
      catch (e) { return placesJson({ mail: null }); }
    }

    if (url.pathname.startsWith('/api/places/')) {
      try { return await places(url, request, env); }
      catch (e) { return placesJson({ error: 'failed' }, 502); }
    }

    if (url.pathname === '/api/instagram') {
      const cached = env.IG ? await env.IG.get(CACHE_KEY) : null;
      return new Response(cached || JSON.stringify({ posts: [] }), {
        headers: {
          'content-type': 'application/json; charset=utf-8',
          'cache-control': 'public, max-age=1800',
          'access-control-allow-origin': '*',
        },
      });
    }

    // Config check. Reports only whether each piece is present — never a value —
    // so setup problems can be diagnosed in one click.
    if (url.pathname === '/api/instagram/status') {
      let cached = null;
      try { cached = env.IG ? JSON.parse((await env.IG.get(CACHE_KEY)) || 'null') : null; } catch (e) {}
      return Response.json({
        worker: true,
        kv_bound: !!env.IG,
        user_id_set: !!env.IG_USER_ID,
        token_set: !!(await currentToken(env)),
        token_length: (await currentToken(env)).length,   // a real token is ~150-200 chars
        token_prefix: (await currentToken(env)).slice(0, 3),
        refresh_key_set: !!env.IG_REFRESH_KEY,
        refresh_key_length: clean(env.IG_REFRESH_KEY).length,
        posts_cached: cached && cached.posts ? cached.posts.length : 0,
        last_updated: (cached && cached.updated) || null,
      });
    }

    // Manual trigger, so the feed can be filled immediately after setup without
    // waiting for the nightly run. Requires the same secret as configuration.
    if (url.pathname === '/api/instagram/refresh') {
      // The key is compared with whitespace stripped, since secrets are often
      // pasted with a stray newline. And while the cache is still empty there
      // is nothing to protect, so the first fill needs no key at all.
      let empty = true;
      try { empty = !env.IG || !(await env.IG.get(CACHE_KEY)); } catch (e) {}
      const given = clean(url.searchParams.get('key'));
      const want = clean(env.IG_REFRESH_KEY);
      if (!empty && (!want || given !== want)) {
        return new Response('Not found', { status: 404 });
      }
      const feed = await refreshFeed(env);
      const tok = await refreshToken(env);
      return Response.json({ feed, token: tok });
    }

    // Production: apex → www (one canonical host for search engines).
    if (url.hostname === 'estatelandscapers.com.au') {
      url.hostname = 'www.estatelandscapers.com.au';
      url.protocol = 'https:';
      return Response.redirect(url.toString(), 301);
    }

    const res = url.pathname.endsWith('.mp4') ? await serveVideo(request, env) : await env.ASSETS.fetch(request);

    // Staging (workers.dev) is never indexed; production is. Same build, same
    // files — the hostname decides.
    if (url.hostname.endsWith('.workers.dev')) {
      const r = new Response(res.body, res);
      r.headers.set('X-Robots-Tag', 'noindex, nofollow');
      return r;
    }
    return res;
  },

  async scheduled(event, env, ctx) {
    ctx.waitUntil((async () => {
      const feed = await refreshFeed(env);
      const tok = await refreshToken(env);
      console.log('instagram cron', JSON.stringify({ feed, token: tok }));
    })());
  },
};
