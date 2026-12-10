// The allowlist. What Fern may know about the estimator, and what it may suggest.
//
// Built from the snapshot of the estimator's own public question schema
// (content/estimator-snapshot.json, written by tools/fern-sync-schema.js). The browser
// sends only identifiers (a step id, size ids); every label, option, unit and range that
// reaches the model or is used to check a suggestion is looked up HERE, so nothing a
// visitor types into a request can pose as estimator schema.
import snapshot from '../content/estimator-snapshot.json' with { type: 'json' };

const stepById = Object.fromEntries(snapshot.steps.map(s => [s.id, s]));
const sizeById = Object.fromEntries(snapshot.sizes.map(s => [s.id, s]));

// Steps where Fern offers help, and which of their fields it may suggest a value for.
// Deliberately absent: address (personal), builder, handover, start, timing, driver,
// quotes, decision (nothing to work out, or nobody's business but the customer's).
const HELP_STEPS = {
  existing: { suggest: false },
  plans:    { suggest: false },
  scope:    { suggest: false },
  area:     { suggest: 'option' },
  sizes:    { suggest: 'sizes' },
  access:   { suggest: 'number' },
  steps:    { suggest: 'number' },
  fall:     { suggest: 'scale' },
  vehicle:  { suggest: 'option' },
  services: { suggest: false },
};
// Screens that are not questions. Fern may explain them; there is nothing to suggest.
export const SCREENS = {
  code:     'The customer is on the screen that asks for the 4-digit estimate code.',
  welcome:  'The customer has entered their code and is on the welcome or resume screen.',
  review:   'The customer is checking their answers before seeing the price range.',
  ballpark: 'The customer is looking at their estimate result.',
};
// Sizes Fern may work out: areas and runs. Counts, truck loads and excavator shifts are
// the customer's call or the crew's, so they get an explanation but never a number.
const SIZE_KIND = { 'm²': 'area', 'm': 'length' };

export const stepIds = [...Object.keys(HELP_STEPS), ...Object.keys(SCREENS)];
export const sizeIds = snapshot.sizes.map(s => s.id);
export const tierLabels = Object.values(snapshot.tierLabels);

/** Fields a suggestion may target on a step, with everything needed to validate one. */
export function fieldsFor(stepId, activeSizes) {
  const cfg = HELP_STEPS[stepId], s = stepById[stepId];
  if (!cfg || !s || !cfg.suggest) return {};
  const out = {};
  if (cfg.suggest === 'sizes') {
    for (const id of activeSizes || []) {
      const z = sizeById[id]; if (!z || !SIZE_KIND[z.unit]) continue;
      out['sizes.' + id] = { type: 'number', kind: SIZE_KIND[z.unit], unit: z.unit, min: z.step, max: z.max, step: z.step, label: z.label };
    }
  } else if (cfg.suggest === 'number') {
    out[s.key] = { type: 'number', kind: s.unit === 'mm' ? 'mm' : 'count', unit: s.unit, min: s.min, max: s.max, step: s.step, label: s.title };
  } else if (cfg.suggest === 'scale') {
    out[s.key] = { type: 'option', numeric: true, options: s.scale.map(o => ({ v: o.v, label: o.label })), label: s.title };
  } else if (cfg.suggest === 'option') {
    out[s.key] = { type: 'option', options: s.options.filter(o => o.v !== 'unknown').map(o => ({ v: o.v, label: o.label })), label: s.title };
  }
  return out;
}
/** Every field id any step could expose: the enum the model's output is constrained to. */
export const allFieldIds = [...new Set(Object.keys(HELP_STEPS).flatMap(id => Object.keys(fieldsFor(id, sizeIds))))];

/** The public description of a step given to the model. Labels come from the snapshot. */
export function describeStep(stepId, activeSizes) {
  if (SCREENS[stepId]) return { screen: stepId, situation: SCREENS[stepId] };
  const s = stepById[stepId]; if (!s || !HELP_STEPS[stepId]) return null;
  const d = { question: s.title, help: s.hint || undefined };
  if (s.options) d.options = s.options.map(o => o.label);
  if (s.scale) d.options = s.scale.map(o => o.label);
  if (s.type === 'slider') { d.unit = s.unit; d.range = s.min + ' to ' + s.max; }
  d.notSureAllowed = !!s.unknown || s.type === 'sizes' || s.type === 'scale' || !!(s.options || []).some(o => o.v === 'unknown' || o.v === 'unsure');
  if (s.type === 'sizes') d.items = (activeSizes || []).map(id => sizeById[id]).filter(Boolean)
    .map(z => ({ item: z.label, asks: z.ask, unit: z.unit || 'count', range: z.step + ' to ' + z.max, typical: z.typical || undefined }));
  const fields = fieldsFor(stepId, activeSizes);
  d.suggestable = Object.entries(fields).map(([id, f]) => ({ field: id, for: f.label, type: f.type,
    ...(f.type === 'number' ? { unit: f.unit, min: f.min, max: f.max } : { options: f.options.map(o => String(o.v) + ' = ' + o.label) }) }));
  return d;
}

// ---- the result: an approved subset of what the customer already sees on screen ----------
// The browser maps the on-screen lines to these identifiers; the words below are what the
// model is given. Anything that does not map is dropped before it leaves the browser.
export const ALLOWED_FOR = { difficult: 'Difficult access', narrow: 'Narrow side access', steep: 'Steep slope', novehicle: 'Rear yard with no vehicle access' };
export const EXCLUDED = { planting: 'Planting (priced from the plan)', drainage: 'Drainage (needs levels from site)', scope: 'Scope not settled yet',
  access: 'Access width not measured', steps: 'Steps not counted', fall: 'Fall across the yard not assessed', vehicle: 'Vehicle access unknown',
  services: 'Underground services unknown', sewer: 'Sewer or stormwater needs locating', engineering: 'Tall retaining wall needs engineering',
  ...Object.fromEntries(snapshot.sizes.map(z => ['size:' + z.id, z.label + ' (size not known)'])) };
export const RESULT_STATES = ['range', 'small', 'unknown', 'decline'];
export function sizeLabel(id) { return sizeById[id] ? { label: sizeById[id].label, unit: sizeById[id].unit, max: sizeById[id].max } : null; }
export { snapshot };
