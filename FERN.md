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
| Staff-only test | `fern-test/site.mjs`, `shared/access.mjs`, `tools/fern-test-build.js` → `public/fern-test/`, `fern/src/worker-test.mjs` | website Worker (pages, synthetic estimator) and the separate `estate-fern-stafftest` Worker |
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
- outside the estimator, the page being read: the browser sends its public path, and the
  service adds that page's own title and summary from `fern/content/pages.json` (built from
  `src/pages`). Unknown paths are dropped, not passed on;
- for that step, the **public** question wording, help text, options, units and ranges, taken
  from the service's own snapshot, not from the browser;
- on the result screen only: the range on screen, the items and sizes the customer entered,
  and fixed labels for "allowed for" / "checked on site" lines;
- up to 10 recent chat turns (500 characters each), after server-side removal of obvious
  emails, phone numbers, long digit runs, codes and street addresses.

Never sent: names, emails, phones, addresses, estimate codes, cookies, tokens, raw form state,
the raw estimator response, pricing formulas, rates or margins. The browser may only send ids
(`surface`, a page path, `step.id`, size ids, result ids and numbers); any other key is refused with 400.
The free-text filter is best effort and the panel says so.

Nothing is stored: the service is stateless, the chat lives in the page's memory and is gone
when the page is left. Logs hold a timestamp, status, step id, token counts and an error kind.

## Always-there entry and page suggestions

`fern.js` adds a bar in the bottom-right corner on wide screens and a round button on phones
(the site's "Online estimate" button moves to its left). On ordinary pages it shows up to
three suggested questions for the page being read, from `pages` in `fern/content/help.json`
(path prefixes, longest match wins); suggestions without a written answer are sent to Fern as
questions. In the estimator it shows the suggestions for the question on screen and opens
Fern with that question's help. It steps aside on the screens that ask for name, phone,
email, address or the estimate code, becomes the round button when the bar has no room
beside the form, and moves up above any estimator button or field it would otherwise cover.
Not shown on the contact, tender or legal pages. The header button, the
bar and the phone button share a multicolour ring that flows; it stays still for visitors who
ask for reduced motion. All of it exists only for visitors in the Fern variant, so it is off
on the public site with the rest of Fern.

## Switches and rollback

1. **Website flag** `data/fern.json` → `"enabled": false` (default), then `node build.js` and
   deploy. No button, panel, stylesheet or request anywhere; estimator unchanged.
2. **Service flag** `FERN_ENABLED` var on the Fern Worker (`"0"` default). With the website
   flag on and this off, static answers and the in-browser sum still work; typed questions get
   a plain "can't answer right now".
3. Deleting the Fern Worker or its key has the same effect as 2.

Either switch works alone and neither touches the estimator. `rollout` in `data/fern.json` is
the share of browsers that see Fern; the rest are the control group.

## Going live

The launch change in the repository is done: `data/fern.json` has `enabled: true` and
`rollout: 100` (everyone sees Fern, no control group), the production Worker's
`FERN_ENABLED` is `"1"`, and the privacy page describes the AI guide. Fern still shows to no
one until `endpoint` in `data/fern.json` holds the production Worker's address, because
`fern.js` stays off without one. So, in order:

1. In Cloudflare, connect the production Worker `estate-fern` to this repository with Workers
   Builds: root directory `fern`, build command `npm ci && npm test`, deploy command
   `npx wrangler deploy`, production branch `main`, non-production branch builds off.
2. Add `ANTHROPIC_API_KEY` to `estate-fern` as a Secret (its own key, in an Anthropic workspace
   with a spend limit; not the staff-test key).
3. Put the Worker's `https://estate-fern.<subdomain>.workers.dev` origin in `endpoint`,
   `node build.js`, and merge to main. Both Workers deploy from that merge.
4. Check `https://estate-fern.<subdomain>.workers.dev/v1/health` answers `"enabled": true`,
   then ask Fern one question on the live site.

## Deploying the production service by hand (alternative to step 1)

```bash
cd fern && npm ci && npm test
```

```bash
npx wrangler deploy
```

```bash
npx wrangler secret put ANTHROPIC_API_KEY
```

Use a dedicated Anthropic key in its own workspace with a spend limit; a separate one for
the staff test. Never put it in `data/`, `public/`, a `vars` block or chat. Then set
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

## Staff-only test at /fern-test/

A protected copy of four real pages of this site (estimator, finishes, a service page, the
homepage) at `https://www.estatelandscapers.com.au/fern-test/` with Fern switched on, a
synthetic estimator and no tracking. The public site and estimator keep Fern off.

| Address | Served by | What it is |
|---|---|---|
| `/fern-test/`, `/fern-test/estimate/`, `/finishes/`, `/turf/`, `/home/` | website Worker (`fern-test/site.mjs`), files in `public/fern-test/` built by `tools/fern-test-build.js` | the pages |
| `/fern-test/api/estimate/*` | website Worker | synthetic estimator: made-up range ($100 per unit), nothing stored or sent |
| `/fern-test/api/fern/*` | **separate** Worker `estate-fern-stafftest` (`fern/`, `--env stafftest`), on a route | Fern; holds the Anthropic key |

**Two locks.** (1) Cloudflare Access in front of `www.estatelandscapers.com.au/fern-test`.
(2) Both Workers check the Access token themselves (`shared/access.mjs`: signature against
the team's keys, application AUD, issuer, expiry, and the `www` hostname) and answer a plain
404 otherwise. Lock 2 is what stops a `*.workers.dev` or branch-preview address being used
to go around Access; the Fern test Worker additionally has no such address at all
(`workers_dev` and `preview_urls` off). With no Access configuration on a Worker, its test
endpoints are closed to everyone.

### Setting it up (after the branch is merged and the website has deployed)

1. **Access application.** Cloudflare dashboard → Zero Trust → Access controls → Applications →
   Create new application → Self-hosted. Add public hostname: subdomain `www`, domain
   `estatelandscapers.com.au`, path `fern-test`. That one entry covers the pages and both
   APIs (`/fern-test/api/estimate/*`, `/fern-test/api/fern/*`). Do not add a Bypass or
   Service Auth policy.
2. **Who gets in.** If the sign-in page offers only "Sign in with Cloudflare", add **One-time PIN** under Zero Trust → Settings → Authentication → Login methods and tick it on the application, so testers can sign in with their work email alone.
    In that application add one policy: Action **Allow**, Include → selector
   **Emails** → the two approved work email addresses. Nobody else. Save.
3. **Tell the Workers which application to trust.** From the application's settings copy the
   **Application Audience (AUD) Tag**; the team domain is under Zero Trust → Settings
   (`<team>.cloudflareaccess.com`). On the Worker `estate-website` → Settings → Variables and
   Secrets, add two entries of type **Secret**: `ACCESS_TEAM_DOMAIN` and `ACCESS_AUD`.
   (Neither is confidential; Secret is used so a deploy does not wipe them.)
4. **Fern test Worker.** Workers & Pages → Create → import this repository → name
   `estate-fern-stafftest`, root directory `fern`, deploy command
   `npx wrangler deploy --env stafftest`, production branch `main`, builds for other branches
   off. After its first deploy add the same two Secrets (`ACCESS_TEAM_DOMAIN`, `ACCESS_AUD`)
   to it. Check Settings → Domains & Routes shows only the route
   `www.estatelandscapers.com.au/fern-test/api/fern/*`, with workers.dev and Preview URLs
   disabled.
5. **Anthropic key.** Create a key used for nothing else, with a low spend limit, in the
   Anthropic Console. On `estate-fern-stafftest` → Settings → Variables and Secrets → Add →
   type **Secret**, name `ANTHROPIC_API_KEY`, paste, Deploy. It is never typed into chat, the
   repository, the website Worker or a `vars` block. Until it is added Fern answers from
   canned test answers and the test menu says so.

### If every /fern-test/ address says "Not found"

Even after signing in? Then the Workers are not accepting the Access token. The usual cause is that
`ACCESS_TEAM_DOMAIN` / `ACCESS_AUD` were saved as plain **Variables**: every deploy (including
Workers Builds after a push to `main`) replaces Variables with what `wrangler.jsonc` lists, so
they disappear and the test closes. Re-add both as type **Secret** on both Workers and deploy.
The reason for each refusal is in the Workers' logs as `access_<reason>` (`not_configured`,
`wrong_audience`, `wrong_issuer`, `expired`, `no_token`, `wrong_host`).

### Checks to run once it is live

- Private window, not signed in: `/fern-test/`, `/fern-test/estimate/`,
  `/fern-test/api/fern/v1/health`, `/fern-test/api/estimate/slots` each show the Cloudflare
  Access sign-in, never the page or JSON.
- `https://estate-website.estatelandscapers.workers.dev/fern-test/` and the same path on
  any branch-preview address: "Not found". `estate-fern-stafftest` has no workers.dev address.
- Signed in with an approved email: the test menu opens and says whether Fern is answering
  with Claude or canned answers. A third email address is refused by Access.
- The normal site: no Ask Fern button on `/` or `/residential/quote/`.

### Turning the test off

Fastest first; any one of these is enough for its part.

- **Everything, at once:** delete the `ACCESS_AUD` secret on `estate-website` and on
  `estate-fern-stafftest`. Every `/fern-test/` address then answers 404 to everyone.
- **Lock people out but keep the set-up:** remove the emails from the Access policy.
- **Stop Claude use only:** delete `ANTHROPIC_API_KEY` on `estate-fern-stafftest` (Fern goes
  back to canned answers) and revoke the key in the Anthropic Console.
- **Remove it:** delete the Worker `estate-fern-stafftest` and the Access application; to take
  the pages out of the site, remove the `fern-test-build` line from `build.js`, delete
  `public/fern-test/`, and release.

### What it is isolated from

No lead, email, text, customer record or booking: the test estimator never calls the quote
tool, and the pages' own Content-Security-Policy allows connections to this site only. No
GA4, Google Ads or Meta: the pixel tag is removed, `site.js` does not start analytics on
`/fern-test/` paths, and the CSP blocks those hosts. Links that would leave the test ask
first. The Fern test Worker binds a rate limiter and its three secrets, nothing else.

Note on branch pushes: Workers Builds uploads a preview *version* of the live
`estate-website` Worker for every branch push, at
`https://<branch>-estate-website.estatelandscapers.workers.dev`. Those addresses are public
and point at the production estimator; `/fern-test/` is closed on them (hostname check).

## Decision for production: `estimate_ballpark` sends dollar figures to GA4

The existing `estimate_ballpark` event sends the low and high dollar amounts of each estimate
to GA4 (`lo`, `hi`), `estimate_small_job` does the same, and `estimate_qualified` sends a
value for Google Ads bidding. This predates Fern and is unchanged. The new `est_*` and
`fern_*` events carry no amounts. To decide before launch: keep as is (the Ads conversion
value depends on it), keep only the Ads value and drop `lo`/`hi` from `estimate_ballpark`, or
replace the amounts with a size band. In the staff test none of these events leave the browser.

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

The staff test, with both real Workers in Cloudflare's local runtime behind a stand-in for
Access (signed-out, forged-token and direct-to-Worker requests refused; "Use 40 m²", the
comparison and the journey to the sample range; no request to any other host):

```bash
cd fern && npm run stafftest
```
