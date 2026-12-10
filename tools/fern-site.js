/* Website side of Ask Fern (the AI guide): what build.js adds to each page.
   Everything here is inert markup. Entry points are written with the `hidden` attribute and
   only assets/fern.js un-hides them, so with data/fern.json "enabled": false (or with
   JavaScript off, or for the control group) no page shows any trace of Fern. */
const fs = require('fs'), path = require('path');
const cfg = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'data', 'fern.json'), 'utf8'));
const MARK = '<svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"><path d="M12 22V5c0-1.2.4-2.2 1.2-3"/><path d="M12 8.5C10 8.3 8.4 7.1 7.6 5.3M12 8.5c2-.2 3.6-1.4 4.4-3.2M12 13c-2.6-.2-4.8-1.6-6-3.8M12 13c2.6-.2 4.8-1.6 6-3.8M12 17.5c-3-.2-5.6-1.8-7-4.2M12 17.5c3-.2 5.6-1.8 7-4.2"/></svg>';
const att = s => String(s).replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');
if (!/^(https:\/\/[a-z0-9.-]+)?$/.test(cfg.endpoint)) throw new Error('data/fern.json: endpoint must be empty or an https origin');

function strip(lead, label, attrs) {
  return '<div class="fern-strip" data-fern-show hidden><div class="shell"><span class="fern-mark">' + MARK + '</span><span class="fern-strip-l">' + lead + '</span>' +
    '<button type="button" class="fern-ask" data-fern-open ' + attrs + '>' + att(label) + '</button><small>Ask Fern, our AI guide</small></div></div> ';
}
function inject(html, c) {
  // One starter per page, placed under the hero.
  let s = '';
  if (c.path === '/residential/finishes/') s = strip('Weighing up the levels?', 'Compare finishes for my yard', 'data-fern-entry="finishes" data-fern-act="compare"');
  else if (cfg.starters[c.path]) s = strip('A common question:', cfg.starters[c.path], 'data-fern-entry="service" data-fern-q="' + att(cfg.starters[c.path]) + '"');
  else if (c.path.startsWith('/commercial/') && c.path !== '/commercial/tender/') s = strip('Pricing a commercial job?', 'Ask Fern about commercial work', 'data-fern-entry="commercial"');
  if (s && html.includes('<section class="creds"')) html = html.replace('<section class="creds"', () => s + '<section class="creds"');
  // The scripts. fern-measure.js (the arithmetic) is only needed where the estimator runs.
  const est = c.path === '/residential/quote/' || c.path === '/estimate/';
  const tags = (est ? '<script src="/assets/fern-measure.js" defer></script>\n' : '') +
    '<script src="/assets/fern.js" defer data-enabled="' + (cfg.enabled === true ? '1' : '0') + '" data-rollout="' + (+cfg.rollout || 0) + '" data-endpoint="' + att(cfg.endpoint) + '"></script>\n';
  return html.includes('</body>') ? html.replace('</body>', () => tags + '</body>') : html;
}
module.exports = { inject, MARK, cfg };
