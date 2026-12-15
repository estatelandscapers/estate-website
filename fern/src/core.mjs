// Fern's request handler: everything between the public internet and the model.
//
// Treats the browser payload, the customer's text and the model's output as untrusted.
// The model is asked for a constrained JSON object; this file then decides, in code, what
// is allowed back to the browser: plain text, links from the approved table, finishes from
// the catalogue, and at most one suggested value for a field of the question that is open.
// It has no way to reach the estimator, a database, email or any other Estate system, and
// neither does the Worker it runs in (see wrangler.jsonc: no bindings to any of them).
import '../../public/assets/fern-measure.js';
import { redact } from './pii.mjs';
import PAGES from '../content/pages.json' with { type: 'json' };
import { SYSTEM, OUTPUT_SCHEMA, catalogue } from './prompt.mjs';
import { stepIds, sizeIds, SCREENS, fieldsFor, describeStep, ALLOWED_FOR, EXCLUDED, RESULT_STATES, sizeLabel } from './schema.mjs';

const M = globalThis.FernMeasure;
export const LIMITS = {
  bodyBytes: 8000,          // whole request
  userChars: 500,           // one customer message
  assistantChars: 1500,     // one earlier Fern reply echoed back as context
  turns: 10,                // messages kept from the conversation (older ones are dropped)
  conversation: 30,         // customer messages per conversation before Fern asks to start again
  replyChars: 1200,         // what Fern may say back
  perMinute: 8, perHour: 60, // per visitor address
  isolatePerHour: 1500,     // crude global brake per running instance
};
const SURFACES = ['site', 'home', 'service', 'finishes', 'commercial', 'estimator'];
const SAFE = {
  disabled: 'Fern is switched off at the moment. The estimate and the rest of the site work as normal.',
  rate_limited: 'Fern is getting a lot of questions right now. Give it a minute, or use the quick answers.',
  unavailable: 'Fern could not answer just then. The quick answers still work, or contact the team.',
  bad_request: 'Fern could not read that. Try asking again in a sentence or two.',
  too_long: 'That is a bit long for Fern. Try a shorter question.',
  forbidden: 'Fern only answers questions from the Estate Landscapers website.',
  conversation_full: 'This chat has run long. Close Fern and open it again to start fresh.',
  off_topic: 'I can only help with landscaping questions, the online estimate and Estate Landscapers\' services.',
};

// ---- rate limiting -----------------------------------------------------------------------
// The Cloudflare rate-limit binding (FERN_RL) is the real control. The in-memory counter is
// a backstop for local runs and for a deployment that forgot the binding.
const hits = new Map(); let isolateHits = [];
function localLimited(ip, now) {
  isolateHits = isolateHits.filter(t => now - t < 3600e3);
  if (isolateHits.length >= LIMITS.isolatePerHour) return true;
  const arr = (hits.get(ip) || []).filter(t => now - t < 3600e3);
  if (arr.length >= LIMITS.perHour || arr.filter(t => now - t < 60e3).length >= LIMITS.perMinute) { hits.set(ip, arr); return true; }
  arr.push(now); hits.set(ip, arr); isolateHits.push(now);
  if (hits.size > 5000) for (const [k, v] of hits) if (!v.some(t => now - t < 3600e3)) hits.delete(k);
  return false;
}
export function _resetLimits() { hits.clear(); isolateHits = []; }

// ---- request validation ---------------------------------------------------------------------
const isObj = v => v && typeof v === 'object' && !Array.isArray(v);
const onlyKeys = (o, keys) => Object.keys(o).every(k => keys.includes(k));
function parseRequest(body) {
  if (!isObj(body) || !onlyKeys(body, ['v', 'surface', 'page', 'step', 'result', 'messages'])) return null;
  if (!SURFACES.includes(body.surface)) return null;
  // The page the visitor has open: a path, looked up in the site's own page list. Unknown paths
  // (a page newer than this service, or anything made up) are simply not mentioned.
  if (body.page != null && (typeof body.page !== 'string' || body.page.length > 200)) return null;
  const page = body.page && Object.hasOwn(PAGES, body.page) ? body.page : null;
  let step = null;
  if (body.step != null) {
    if (!isObj(body.step) || !onlyKeys(body.step, ['id', 'sizes']) || !stepIds.includes(body.step.id)) return null;
    const sizes = body.step.sizes == null ? [] : body.step.sizes;
    if (!Array.isArray(sizes) || sizes.length > sizeIds.length || !sizes.every(s => sizeIds.includes(s))) return null;
    step = { id: body.step.id, sizes: [...new Set(sizes)] };
  }
  let result = null;
  if (body.result != null) {
    const r = body.result;
    if (!step || step.id !== 'ballpark' || !isObj(r) || !onlyKeys(r, ['state', 'lo', 'hi', 'included', 'allowed', 'excluded'])) return null;
    if (!RESULT_STATES.includes(r.state)) return null;
    const money = n => n == null || (Number.isInteger(n) && n >= 0 && n <= 5000000);
    if (!money(r.lo) || !money(r.hi)) return null;
    const inc = r.included || [], al = r.allowed || [], ex = r.excluded || [];
    if (![inc, al, ex].every(a => Array.isArray(a) && a.length <= 20)) return null;
    if (!inc.every(i => isObj(i) && onlyKeys(i, ['id', 'qty']) && sizeIds.includes(i.id) && Number.isFinite(i.qty) && i.qty > 0 && i.qty <= sizeLabel(i.id).max)) return null;
    if (!al.every(a => Object.hasOwn(ALLOWED_FOR, a)) || !ex.every(e => Object.hasOwn(EXCLUDED, e))) return null;
    result = { state: r.state, lo: r.lo ?? null, hi: r.hi ?? null, included: inc, allowed: al, excluded: ex };
  }
  if (!Array.isArray(body.messages) || !body.messages.length || body.messages.length > 80) return null;
  const msgs = [];
  for (const m of body.messages) {
    if (!isObj(m) || !onlyKeys(m, ['role', 'text']) || !['user', 'assistant'].includes(m.role) || typeof m.text !== 'string') return null;
    const text = m.text.replace(/[\u0000-\u0008\u000b-\u001f\u007f]/g, ' ').trim();
    if (!text) return null;
    if (m.role === 'user' && text.length > LIMITS.userChars) return 'too_long';
    msgs.push({ role: m.role, text: text.slice(0, LIMITS.assistantChars) });
  }
  if (msgs[msgs.length - 1].role !== 'user') return null;
  if (msgs.filter(m => m.role === 'user').length > LIMITS.conversation) return 'conversation_full';
  return { surface: body.surface, page, step, result, messages: msgs };
}

// ---- what the model is given ------------------------------------------------------------------
function contextFor(req) {
  const ctx = { whereOnSite: req.surface };
  if (req.page && req.surface !== 'estimator') ctx.pageOpen = { path: req.page, title: PAGES[req.page].title, summary: PAGES[req.page].about };
  if (req.step) ctx.estimatorQuestion = describeStep(req.step.id, req.step.sizes);
  if (req.result) {
    const r = req.result;
    ctx.resultOnScreen = {
      outcome: { range: 'A price range is shown.', small: 'A price range is shown; it is a small job, so no site visit is offered online and the customer is invited to email.',
        unknown: 'No range is shown: too much was marked Not sure, so the next step is a site visit.', decline: 'No range is shown: the side access is too narrow for machinery. A visit can still be requested.' }[r.state],
      rangeIncGst: r.lo && r.hi ? { low: r.lo, high: r.hi, note: 'Essential finishes at the low end, Luxe at the high end. Subject to the site visit, final measurements and the finishes chosen.' } : undefined,
      included: r.included.map(i => { const z = sizeLabel(i.id); return (z.label + ', ' + i.qty + ' ' + z.unit).trim(); }),
      allowedFor: r.allowed.map(a => ALLOWED_FOR[a]),
      notIncludedYet: r.excluded.map(e => EXCLUDED[e]),
    };
  }
  return ctx;
}
const wrap = t => t.replace(/[<>]/g, ' ');
function buildMessages(req) {
  // Keep the tail of the conversation, starting on a customer turn, strictly alternating.
  let tail = req.messages.slice(-LIMITS.turns), out = [], redacted = false;
  while (tail.length && tail[0].role !== 'user') tail = tail.slice(1);
  for (const m of tail) {
    const r = redact(m.text); if (m.role === 'user' && r.redacted) redacted = true;
    if (out.length && out[out.length - 1].role === m.role) out[out.length - 1].content += '\n' + wrap(r.text);
    else out.push({ role: m.role, content: wrap(r.text) });
  }
  const last = out[out.length - 1];
  last.content = '<context>\n' + JSON.stringify(contextFor(req)) + '\n</context>\n<customer_message>\n' + last.content + '\n</customer_message>';
  return { messages: out, redacted };
}

// ---- what the model's answer is allowed to become ---------------------------------------------
export function cleanReply(s) {
  return String(s == null ? '' : s)
    .replace(/\[([^\]]{1,80})\]\([^)]*\)/g, '$1')                       // markdown links → their text
    .replace(/<[^>]{0,200}>/g, ' ')                                      // tags
    .replace(/\b(?:https?:\/\/|www\.)\S+/gi, '')                         // web addresses
    .replace(/\b[a-z0-9-]+(?:\.[a-z0-9-]+)*\.(?:com|net|org|io|au|co|app|dev|xyz|info|biz)(?:\/\S*)?/gi, m => /^estatelandscapers\.com\.au$/i.test(m) ? m : '')
    .replace(/[*_`#]{1,3}/g, '')
    .replace(/[\u0000-\u0009\u000b-\u001f\u007f]/g, ' ')
    .replace(/[ \t]{2,}/g, ' ').replace(/\n{3,}/g, '\n\n').trim().slice(0, LIMITS.replyChars);
}
function suggestionFrom(out, step) {
  if (!step || SCREENS[step.id]) return null;
  const fields = fieldsFor(step.id, step.sizes);
  const done = (field, f, value, extra) => ({ stepId: step.id, field, value, unit: f.unit || '', for: f.label, ...extra });
  const m = out.measure;
  if (isObj(m) && Object.hasOwn(fields, m.field) && fields[m.field].type === 'number') {
    const f = fields[m.field], t = M.total(m.parts);
    if (t && t.kind === f.kind) { const s = M.snap(t.value, f); if (s) return done(m.field, f, s.value, { approx: true, explain: t.explain + '.' }); }
  }
  const sg = out.suggestion;
  if (isObj(sg) && Object.hasOwn(fields, sg.field)) {
    const f = fields[sg.field];
    if (f.type === 'number' && typeof sg.number === 'number') { const s = M.snap(sg.number, f); if (s) return done(sg.field, f, s.value, { approx: s.approx }); }
    if (f.type === 'option') {
      const o = f.options.find(o => String(o.v) === String(sg.option) || (f.numeric && typeof sg.number === 'number' && o.v === sg.number));
      if (o) return done(sg.field, f, o.v, { option: o.label });
    }
  }
  return null;
}
function shape(out, req) {
  const links = [...new Set(Array.isArray(out.links) ? out.links : [])].filter(id => Object.hasOwn(catalogue.links, id)).slice(0, 3).map(id => catalogue.links[id]);
  const compare = [...new Set(Array.isArray(out.compare) ? out.compare : [])].map(id => catalogue.finishes.find(f => f.id === id)).filter(Boolean).slice(0, 3)
    .map(f => ({ id: f.id, service: f.service, aspect: f.aspect, tier: f.tier, text: f.text, page: f.page, photo: f.photo || null }));
  return { reply: cleanReply(out.reply) || SAFE.unavailable, links, compare: compare.length >= 2 ? compare : [], suggestion: suggestionFrom(out, req.step) };
}

// ---- the handler ---------------------------------------------------------------------------
export function createHandler(deps) {
  const log = deps.log || (o => console.log(JSON.stringify(o)));
  return async function handle(request, env) {
    const started = Date.now(), url = new URL(request.url);
    const origin = request.headers.get('Origin') || '';
    const allowed = String(env.ALLOWED_ORIGINS || '').split(',').map(s => s.trim()).filter(Boolean);
    const okOrigin = allowed.includes(origin);
    const headers = { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'no-referrer', Vary: 'Origin' };
    if (okOrigin) { headers['Access-Control-Allow-Origin'] = origin; headers['Access-Control-Allow-Methods'] = 'POST, OPTIONS'; headers['Access-Control-Allow-Headers'] = 'Content-Type'; headers['Access-Control-Max-Age'] = '600'; }
    const send = (status, body, meta) => {
      log({ at: 'fern', path: url.pathname, status, code: body.code || 'ok', ms: Date.now() - started, ...meta });
      return new Response(JSON.stringify(body), { status, headers });
    };
    const fail = (status, code, meta) => send(status, { ok: false, code, message: SAFE[code] }, meta);
    const enabled = env.FERN_ENABLED === '1';

    if (request.method === 'OPTIONS') return new Response(null, { status: okOrigin ? 204 : 403, headers });
    if (request.method === 'GET' && url.pathname === '/v1/health') return send(200, { ok: true, enabled, catalogue: catalogue.version });
    if (request.method !== 'POST' || url.pathname !== '/v1/chat') return send(404, { ok: false, code: 'not_found', message: 'Not found.' });
    if (!okOrigin) return fail(403, 'forbidden');
    if (!enabled) return fail(503, 'disabled');
    if (!/^application\/json\b/i.test(request.headers.get('Content-Type') || '')) return fail(400, 'bad_request');
    if (+(request.headers.get('Content-Length') || 0) > LIMITS.bodyBytes) return fail(413, 'too_long');

    const ip = request.headers.get('CF-Connecting-IP') || 'local';
    let limited = localLimited(ip, started);
    if (!limited && env.FERN_RL) { try { limited = !(await env.FERN_RL.limit({ key: ip })).success; } catch (e) { /* binding unavailable: the local counter still applies */ } }
    if (limited) return fail(429, 'rate_limited');

    let raw; try { raw = await request.text(); } catch (e) { return fail(400, 'bad_request'); }
    if (raw.length > LIMITS.bodyBytes) return fail(413, 'too_long');
    let body; try { body = JSON.parse(raw); } catch (e) { return fail(400, 'bad_request'); }
    const req = parseRequest(body);
    if (req === 'too_long') return fail(413, 'too_long');
    if (req === 'conversation_full') return fail(409, 'conversation_full');
    if (!req) return fail(400, 'bad_request');

    const meta = { surface: req.surface, step: req.step ? req.step.id : null };
    const { messages, redacted } = buildMessages(req);
    let out;
    try {
      const r = await deps.callClaude({ system: SYSTEM, messages, schema: OUTPUT_SCHEMA }, env);
      out = r.data; Object.assign(meta, r.usage || {});
    } catch (e) {
      if (e && e.kind === 'refusal') return send(200, { ok: true, reply: SAFE.off_topic, links: [catalogue.links.contact], compare: [], suggestion: null, redacted }, { ...meta, note: 'refusal' });
      // Never echo an upstream error: it can carry request details. Log the kind only.
      return fail(e && e.kind === 'rate' ? 429 : 502, e && e.kind === 'rate' ? 'rate_limited' : 'unavailable', { ...meta, upstream: (e && e.kind) || 'error' });
    }
    if (!isObj(out)) return fail(502, 'unavailable', { ...meta, upstream: 'shape' });
    const res = shape(out, req);
    return send(200, { ok: true, ...res, redacted }, { ...meta, suggested: !!res.suggestion });
  };
}
export { SAFE };
