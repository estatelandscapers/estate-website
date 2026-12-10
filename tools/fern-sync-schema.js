#!/usr/bin/env node
/* Snapshot the estimator's public question schema from the quote tool's own code.
     node tools/fern-sync-schema.js ../estate-quote-tool
   Writes fern/content/estimator-snapshot.json. Fern validates every suggestion against
   this snapshot, and the local preview mock serves it as the estimator's questions.
   The quote tool is loaded against a throwaway empty database: no production data, no
   network, nothing written to the tool's own folder. Re-run whenever the call script
   (server/utils/callScript.js) or the estimator wording changes; fern/test fails if the
   snapshot and a sibling quote-tool checkout disagree. */
const fs = require('fs'), os = require('os'), path = require('path');
const tool = path.resolve(process.argv[2] || path.join(__dirname, '..', '..', 'estate-quote-tool'));
if (!fs.existsSync(path.join(tool, 'server', 'utils', 'estimator.js'))) { console.error('quote tool not found at ' + tool); process.exit(1); }
process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'fern-sync-'));
delete process.env.DB_PATH;
const EST = require(path.join(tool, 'server', 'utils', 'estimator.js'));
const { TIER_LABEL } = require(path.join(tool, 'server', 'utils', 'tiers.js'));
const snap = { source: 'estate-quote-tool server/utils/estimator.js onlineSteps() + sizesFor(), server/utils/tiers.js',
  steps: EST.onlineSteps(), sizes: EST.sizesFor(), tierLabels: TIER_LABEL };
if (process.argv.includes('--print')) { process.stdout.write(JSON.stringify(snap)); process.exit(0); }
const out = path.join(__dirname, '..', 'fern', 'content', 'estimator-snapshot.json');
fs.writeFileSync(out, JSON.stringify(snap, null, 1) + '\n');
console.log('wrote ' + path.relative(process.cwd(), out) + ': ' + snap.steps.length + ' steps, ' + snap.sizes.length + ' sizes');
process.exit(0);
