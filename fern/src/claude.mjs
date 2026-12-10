// The one place Fern talks to Claude. No tools, no web access, no files: a single Messages
// request that must come back as JSON matching OUTPUT_SCHEMA.
import Anthropic from '@anthropic-ai/sdk';

const MODEL = 'claude-opus-5-5';
const TIMEOUT_MS = 20000;
// Output is short (a few sentences plus a small JSON envelope); the ceiling leaves room for
// the model's own reasoning, which counts toward max_tokens.
const MAX_TOKENS = 2000;
// If a safety classifier declines a request, let the API re-run it on its default fallback
// model inside the same call. If the account or model rejects the option, drop it and carry
// on without (remembered for the life of the instance).
let useFallbacks = true;

export class FernUpstream extends Error { constructor(kind) { super('fern upstream: ' + kind); this.kind = kind; } }

export async function callClaude({ system, messages, schema }, env) {
  if (!env.ANTHROPIC_API_KEY) throw new FernUpstream('no_key');
  const client = new Anthropic({ apiKey: env.ANTHROPIC_API_KEY, maxRetries: 1, timeout: TIMEOUT_MS });
  const params = {
    model: env.FERN_MODEL || MODEL,
    max_tokens: MAX_TOKENS,
    cache_control: { type: 'ephemeral' },          // the system prompt + catalogue is identical on every request
    system,
    messages,
    output_config: { effort: 'low', format: { type: 'json_schema', schema } },
  };
  let res;
  try {
    if (useFallbacks && env.FERN_REFUSAL_FALLBACK !== '0') {
      try {
        res = await client.beta.messages.create({ ...params, betas: ['server-side-fallback-2026-07-01'], fallbacks: 'default' });
      } catch (e) {
        if (!(e instanceof Anthropic.BadRequestError)) throw e;
        useFallbacks = false;
      }
    }
    if (!res) res = await client.messages.create(params);
  } catch (e) {
    if (e instanceof Anthropic.APIConnectionTimeoutError) throw new FernUpstream('timeout');
    if (e instanceof Anthropic.RateLimitError) throw new FernUpstream('rate');
    if (e instanceof Anthropic.AuthenticationError || e instanceof Anthropic.PermissionDeniedError) throw new FernUpstream('auth');
    if (e instanceof Anthropic.BadRequestError) throw new FernUpstream('bad_request');
    if (e instanceof Anthropic.APIConnectionError) throw new FernUpstream('network');
    if (e instanceof Anthropic.APIError) throw new FernUpstream('api_' + (e.status || 'error'));
    throw new FernUpstream('error');
  }
  if (res.stop_reason === 'refusal') throw new FernUpstream('refusal');
  if (res.stop_reason === 'max_tokens') throw new FernUpstream('truncated');
  const block = (res.content || []).find(b => b.type === 'text');
  let data; try { data = JSON.parse(block.text); } catch (e) { throw new FernUpstream('parse'); }
  const u = res.usage || {};
  return { data, usage: { in: u.input_tokens, out: u.output_tokens, cached: u.cache_read_input_tokens } };
}
