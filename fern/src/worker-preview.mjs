// Fern PREVIEW entry point. Used only by `wrangler deploy --env preview` (see wrangler.jsonc);
// the production entry is worker.mjs and contains none of this.
//
// Differences from production, all so a preview can be tested safely and inspected:
//   1. No key yet? It answers from the canned mock (test/mock-claude.mjs) instead of failing,
//      and /v1/health says which: "claude": "live" or "mock". Add the key and it goes live.
//   2. A tester may send `X-Fern-Debug: 1` and get back, beside the normal answer, the exact
//      messages this Worker built for Claude for THAT request. That is how "only approved data
//      is sent" is checked against the deployed Worker. Nothing is stored.
// Same handler, same validation, same limits, same isolation as production.
import { createHandler } from './core.mjs';
import { callClaude } from './claude.mjs';
import { mockClaude } from '../test/mock-claude.mjs';

const mock = mockClaude('ok');
const JSONH = { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' };
export default {
  async fetch(request, env) {
    try {
      const live = !!env.ANTHROPIC_API_KEY;
      let sent = null;
      const handle = createHandler({ callClaude: (req, e) => { sent = req.messages; return live ? callClaude(req, e) : mock(req); } });
      const res = await handle(request, env);
      const url = new URL(request.url);
      const health = request.method === 'GET' && url.pathname === '/v1/health';
      const debug = request.headers.get('X-Fern-Debug') === '1' && url.pathname === '/v1/chat';
      if (!health && !debug) return res;
      const body = await res.json().catch(() => ({}));
      if (health) body.claude = live ? 'live' : 'mock';
      if (debug) body._sentToClaude = sent;                 // null when the request never reached the model
      return new Response(JSON.stringify(body), { status: res.status, headers: res.headers });
    } catch (e) {
      console.log(JSON.stringify({ at: 'fern', status: 500, code: 'crash' }));
      return new Response(JSON.stringify({ ok: false, code: 'unavailable', message: 'Fern could not answer just then.' }), { status: 500, headers: JSONH });
    }
  },
};
