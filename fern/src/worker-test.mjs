// Fern STAFF-TEST entry point. Used only by `wrangler deploy --env stafftest` (see
// wrangler.jsonc); the production entry is worker.mjs and contains none of this.
//
// It answers at one address only:  https://www.estatelandscapers.com.au/fern-test/api/fern/*
// (a Worker route; it has no *.workers.dev address and no preview addresses), and only for
// requests carrying a valid Cloudflare Access token for the Fern test application. Everyone
// else gets a plain 404 before any Fern code runs. See shared/access.mjs.
//
// Differences from production, all so the test can be run safely and inspected:
//   1. The Access check above.
//   2. No key yet? It answers from the canned mock (test/mock-claude.mjs) instead of failing,
//      and /v1/health says which: "claude": "live" or "mock". Add the key and it goes live.
//   3. A tester may send `X-Fern-Debug: 1` and get back, beside the normal answer, the exact
//      messages this Worker built for Claude for THAT request. That is how "only approved data
//      is sent" is checked against the deployed Worker. Nothing is stored.
// Same handler, same validation, same limits, same isolation as production.
import { createHandler } from './core.mjs';
import { callClaude } from './claude.mjs';
import { mockClaude } from '../test/mock-claude.mjs';
import { verifyAccess, refused, TEST_PREFIX } from '../../shared/access.mjs';

const PREFIX = TEST_PREFIX + '/api/fern';
const mock = mockClaude('ok');
const JSONH = { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'private, no-store', 'X-Robots-Tag': 'noindex, nofollow, noarchive' };
export default {
  async fetch(request, env) {
    try {
      const who = await verifyAccess(request, env);
      if (!who.ok) { console.log(JSON.stringify({ at: 'fern-test', status: 404, code: 'access_' + who.why })); return refused(); }
      const url = new URL(request.url);
      if (!(url.pathname === PREFIX || url.pathname.startsWith(PREFIX + '/'))) return refused();
      url.pathname = url.pathname.slice(PREFIX.length) || '/';
      const inner = new Request(url.toString(), request);

      const live = !!env.ANTHROPIC_API_KEY;
      let sent = null;
      const handle = createHandler({ callClaude: (req, e) => { sent = req.messages; return live ? callClaude(req, e) : mock(req); } });
      const res = await handle(inner, env);
      const health = request.method === 'GET' && url.pathname === '/v1/health';
      const debug = request.headers.get('X-Fern-Debug') === '1' && url.pathname === '/v1/chat';
      const headers = new Headers(res.headers);
      headers.set('Cache-Control', 'private, no-store'); headers.set('X-Robots-Tag', 'noindex, nofollow, noarchive');
      if (!health && !debug) return new Response(res.body, { status: res.status, headers });
      const body = await res.json().catch(() => ({}));
      if (health) body.claude = live ? 'live' : 'mock';
      if (debug) body._sentToClaude = sent;                 // null when the request never reached the model
      return new Response(JSON.stringify(body), { status: res.status, headers });
    } catch (e) {
      console.log(JSON.stringify({ at: 'fern-test', status: 500, code: 'crash' }));
      return new Response(JSON.stringify({ ok: false, code: 'unavailable', message: 'Fern could not answer just then.' }), { status: 500, headers: JSONH });
    }
  },
};
