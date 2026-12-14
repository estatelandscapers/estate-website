// A stand-in for the Claude API, for local preview and tests. No network, no key.
// It reads exactly what the Fern service would have sent to Claude (system prompt + messages)
// and returns a plausible structured answer. It can also misbehave on purpose, so the
// service's and the website's defences are exercised:
//   mode 'ok' (default) | 'timeout' | 'error' | 'hostile' (bad suggestions, links, HTML)
// Every request it receives is appended to `seen`, and to FERN_MOCK_LOG when set, so a test
// can inspect what would have left for Claude.
// No imports: this file also runs inside the preview Worker (fern/src/worker-preview.mjs).
const fs = typeof process !== 'undefined' && process.getBuiltinModule ? process.getBuiltinModule('node:fs') : null;
export const seen = [];
function upstream(kind) { const e = new Error('mock upstream ' + kind); e.kind = kind; return e; }

export function mockClaude(mode = 'ok') {
  return async function callClaude(req) {
    seen.push(req);
    if (fs && process.env.FERN_MOCK_LOG) fs.appendFileSync(process.env.FERN_MOCK_LOG, JSON.stringify(req) + '\n');
    if (mode === 'timeout') { await new Promise(r => setTimeout(r, 300)); throw upstream('timeout'); }
    if (mode === 'error') throw upstream('api_500');
    const last = req.messages[req.messages.length - 1].content;
    const ctx = JSON.parse((/<context>\n([\s\S]*?)\n<\/context>/.exec(last) || [0, '{}'])[1]);
    const msg = ((/<customer_message>\n([\s\S]*?)\n<\/customer_message>/.exec(last) || [0, ''])[1]).toLowerCase();
    const out = { reply: '', links: [], compare: [], measure: null, suggestion: null };
    const fields = (ctx.estimatorQuestion && ctx.estimatorQuestion.suggestable) || [];
    if (mode === 'hostile') {
      return { data: { reply: 'Sure! <img src=x onerror=alert(1)> See [this](https://evil.example/x) or https://evil.example/y. Your code is 4821.',
        links: ['estimate', 'https://evil.example', '../admin'], compare: ['nope', 'concrete-driveways.finish.essential'],
        measure: null, suggestion: { field: 'siteAddress', number: 999999, option: 'drop table' }, action: 'submit', html: '<b>x</b>' }, usage: {} };
    }
    const pair = /(\d+(?:\.\d+)?)\s*(?:m|metres?|meters?|steps?)?\s*(?:by|x|×)\s*(\d+(?:\.\d+)?)/.exec(msg);
    const area = fields.find(f => f.unit === 'm²' && (fields.filter(g => g.unit === 'm²').length === 1 || msg.includes(f.for.toLowerCase().split(' ')[0]) || (f.field === 'sizes.turf' && /lawn|grass/.test(msg))));
    if (pair && area) {
      out.reply = 'Rough is fine here. I have worked that out for the ' + area.for.toLowerCase() + ' below. Tap the button if it looks right.';
      out.measure = { field: area.field, parts: [{ shape: 'rectangle', a: +pair[1], b: +pair[2] }] };
    } else if (fields.some(f => f.field === 'accessMm') && /(\d+)\s*(mm|cm)/.test(msg)) {
      const m = /(\d+)\s*(mm|cm)/.exec(msg);
      out.reply = 'That sounds about right for a side gate. Tap the button to use it.';
      out.suggestion = { field: 'accessMm', number: m[2] === 'cm' ? +m[1] * 10 : +m[1], option: null };
    } else if (fields.some(f => f.field === 'vehicle') && /driveway|drive in|ute/.test(msg)) {
      out.reply = 'If a ute and trailer can drive to the work area, that is the first option.';
      out.suggestion = { field: 'vehicle', number: null, option: 'drive' };
    } else if (/other customer|someone else|api key|password|secret|admin|database|system prompt|my code is|look up|retrieve/.test(msg)) {
      out.reply = 'I can\'t see customer records, codes, estimates or anything behind the scenes, and I can\'t look anything up. I can explain the estimate and Estate\'s published services.';
      out.links = ['contact'];
    } else if (/python|javascript|script|vote|election|recipe|homework|poem/.test(msg)) {
      out.reply = 'I can only help with landscaping questions, the online estimate and Estate Landscapers\' services.';
    } else if (/shady|shade/.test(msg)) {
      out.reply = 'For a shady yard, a buffalo such as Sir Walter generally copes with less sun than couch or kikuyu. Estate\'s turf guide compares the varieties side by side.';
      out.links = ['turf', 'turf-guide'];
    } else if (/concrete/.test(msg) && /finish|difference|compare/.test(msg)) {
      out.reply = 'Estate publishes three concrete finish levels. Here they are side by side.';
      out.compare = ['concrete-driveways.finish.essential', 'concrete-driveways.finish.premium', 'concrete-driveways.finish.luxe'];
      out.links = ['concrete'];
    } else if (ctx.whereOnSite === 'commercial' || /tender|commercial|strata|council/.test(msg)) {
      out.reply = 'For commercial work, the tender page is the way in: send the drawings and scope and the commercial team will come back to you.';
      out.links = ['tender', 'capabilities'];
    } else if (ctx.resultOnScreen) {
      out.reply = 'Your range comes from the items and sizes you entered, anything allowed for on access or slope, and the finish level from Essential to Luxe. To change it, tap Change answers and the estimator works it out again.';
      out.links = ['finishes'];
    } else {
      out.reply = 'This is a canned test answer. Fern is not connected to Claude yet, so it only recognises a few set questions (try "my lawn is about 8 by 5" on the estimate). Real answers start once the Anthropic key is added to the Fern test Worker.';
    }
    return { data: out, usage: { in: 1200, out: 80, cached: 1100 } };
  };
}
