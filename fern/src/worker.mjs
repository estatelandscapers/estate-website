// Fern: Estate Landscapers' AI guide. A stand-alone Cloudflare Worker.
// Deployed separately from the website (see wrangler.jsonc and README.md): its own name,
// its own Anthropic key, and no binding to the site's KV, the quote tool, or anything else.
import { createHandler } from './core.mjs';
import { callClaude } from './claude.mjs';

const handle = createHandler({ callClaude });
export default {
  async fetch(request, env) {
    try { return await handle(request, env); }
    catch (e) {
      console.log(JSON.stringify({ at: 'fern', status: 500, code: 'crash' }));
      return new Response(JSON.stringify({ ok: false, code: 'unavailable', message: 'Fern could not answer just then.' }),
        { status: 500, headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' } });
    }
  },
};
