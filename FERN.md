# Ask Fern (AI landscaping guide)

Fern helps a customer finish the 10-minute estimate and answers landscaping questions from
Estate's published content. **It ships switched off.** This file is the operating guide.

## The pieces

| Piece | Where | Runs on |
|---|---|---|
| Panel, static answers, entry points | `public/assets/fern.js`, `fern.css`, `fern-measure.js`, `fern-finishes.json` | the visitor's browser |
| Estimator hooks and funnel events | `public/assets/estimate.js` (`EstateEstimator.ctx/apply`, `est_*` events) | the visitor's browser |
| Website switch and starter questions | `data/fern.json`, injected by `tools/fern-site.js` from `build.js` | build time |
| Fern service | `fern/` (its own Cloudflare Worker, `estate-fern`) | separate Worker, separate deploy |
| Approved content library | `fern/content/facts.json`, `help.json`, generated `catalogue.json` | bundled into the service |
| Estimator question snapshot | `fern/content/estimator-snapshot.json` (from `tools/fern-sync-schema.js`) | bundled into the service |

The service is **not** part of the website Worker (`worker.js`, which holds the Instagram
token and KV) and not part of the quote tool (database, mail, files). It must stay that way.

## What Fern can and cannot do

Returns: plain text, links from the approved table, two or three published finishes, and one
optional suggestion for the question on screen. The estimator applies a suggestion itself,
only after the customer taps "Use ...", only if it passes the estimator's own range and step
checks, and never presses Next. Fern cannot submit the estimate, see or check codes, fetch
past estimates, change prices, send messages or book anything: there is no code path for it.

Measurements are worked out by `fern-measure.js` in plain code (the model only extracts the
dimensions). Finish comparisons, code help and "What's driving my estimate?" are static.

## What is sent to Claude

Built in `fern/src/core.mjs` from an allowlist. One request contains:

- the fixed system prompt with the approved content library (`fern/src/prompt.mjs`);
- where the visitor is: a surface name and, in the estimator, a step id;
- for that step, the **public** question wording, help text, options, units and ranges, taken
  from the service's own snapshot, not from the browser;
- on the result screen only: the range on screen, the items and sizes the customer entered,
  and fixed labels for "allowed for" / "checked on site" lines;
- up to 10 recent chat turns (500 characters each), after server-side removal of obvious
  emails, phone numbers, long digit runs, codes and street addresses.

Never sent: names, emails, phones, addresses, estimate codes, cookies, tokens, raw form state,
the raw estimator response, pricing formulas, rates or margins. The browser may only send ids
(`surface`, `step.id`, size ids, result ids and numbers); any other key is refused with 400.
The free-text filter is best effort and the panel says so.

Nothing is stored: the service is stateless, the chat lives in the page's memory and is gone
when the page is left. Logs hold a timestamp, status, step id, token counts and an error kind.

## Switches and rollback

1. **Website flag** `data/fern.json` → `"enabled": false` (default), then `node build.js` and
   deploy. No button, panel, stylesheet or request anywhere; estimator unchanged.
2. **Service flag** `FERN_ENABLED` var on the Fern Worker (`"0"` default). With the website
   flag on and this off, static answers and the in-browser sum still work; typed questions get
   a plain "can't answer right now".
3. Deleting the Fern Worker or its key has the same effect as 2.

Either switch works alone and neither touches the estimator. `rollout` in `data/fern.json` is
the share of browsers that see Fern; the rest are the control group.

## Deploying the production service (not done yet)

```bash
cd fern && npm ci && npm test
```

```bash
npx wrangler deploy --env preview
```

```bash
npx wrangler secret put ANTHROPIC_API_KEY --env preview
```

Use a dedicated Anthropic key in its own workspace with a spend limit; a separate one for
preview. Never put it in `data/`, `public/`, a `vars` block or chat. Then set
`ALLOWED_ORIGINS` to the site origin(s), `FERN_ENABLED` to `"1"`, and put the Worker's URL in
`data/fern.json` → `endpoint`.

## Before launch (cannot be verified from the repository)

- [ ] Fern Worker deployed in an account/role where it has **only** the `FERN_RL` binding and
      the one secret (`fern/wrangler.jsonc`; `npm test` checks the file, not the account).
- [ ] One live call with the real key: structured output accepted by the chosen model, prompt
      cache hit on the second call, refusal fallback behaves.
- [ ] Cloudflare rate-limit binding live (the in-memory limiter is only a backstop); spend cap
      set on the Anthropic workspace.
- [ ] Anthropic data handling confirmed for the model and features used (retention period,
      no training on API data under the commercial terms, whether zero-retention is wanted),
      and the privacy page updated to mention the AI guide and what is sent.
- [ ] Estate sign-off on `fern/content/facts.json` and `help.json` (`"reviewed": null` today).
- [ ] Real-phone check of the on-screen keyboard (iOS Safari, Android Chrome).
- [ ] GA4: register `fern_variant`, `step_id`, `est_mode` as event-scoped custom dimensions.
- [ ] Re-run `node tools/fern-sync-schema.js ../estate-quote-tool` whenever the estimator's
      questions change (a unit test fails when the snapshot drifts).

## Private hosted preview

`preview/README.md`. A separate, passphrase-gated Worker serving a preview copy of the site
with Fern on, a synthetic estimator and no analytics, plus a Fern preview Worker with no public
address. Deployed by hand from the branch; nothing in production changes.

Note on branch pushes: Workers Builds is connected to this repository, so every push to any
branch uploads a preview *version* of the live `estate-website` Worker at
`https://<branch>-estate-website.estatelandscapers.workers.dev`. That version is not
deployed to the live site, but it is public, uses the live Worker's bindings and points at
the production estimator. It is not the Fern preview and should not be used for testing Fern.

## Decision for production: `estimate_ballpark` sends dollar figures to GA4

The existing `estimate_ballpark` event sends the low and high dollar amounts of each estimate
to GA4 (`lo`, `hi`), `estimate_small_job` does the same, and `estimate_qualified` sends a
value for Google Ads bidding. This predates Fern and is unchanged. The new `est_*` and
`fern_*` events carry no amounts. To decide before launch: keep as is (the Ads conversion
value depends on it), keep only the Ads value and drop `lo`/`hi` from `estimate_ballpark`, or
replace the amounts with a size band. In the preview none of these events leave the browser.

## Measuring

Primary metric: share of `est_start` that reach `est_price_range` (a valid range on screen;
`est_no_range` is the other outcome), split by `fern_variant` (`fern` / `control` / `off`).
Also `est_step_view` → `est_step_complete` by `step_id`, `est_code_view` → `est_code_ok`, and
GA4's own device category. Help use: `fern_help_offered`, `fern_open`, `fern_quick`,
`fern_message`, `fern_suggestion_shown`, `fern_suggestion_applied`, `fern_unavailable`.
Events carry ids only. Compare `fern` with `control`; comparing people who opened Fern with
people who did not says nothing about lift.

## Testing locally (synthetic data, mocked Claude)

```bash
node tools/preview-server.js
```

Preview turns Fern on for every page, mounts the real service handler at `/__fern` with a
mocked Claude, and serves a synthetic estimator back end. `PREVIEW_FERN=0` shows the site as
it ships.

```bash
cd fern && npm test && npm run e2e
```
