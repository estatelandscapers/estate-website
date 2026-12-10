# Private Fern preview

A test copy of the website with Ask Fern on for every visitor. It is separate from the live
site in every way that matters:

| | Live site | This preview |
|---|---|---|
| Worker | `estate-website` | `estate-fern-site-preview` (own name, no Instagram KV, no site secrets, no cron) |
| Address | www.estatelandscapers.com.au | `https://estate-fern-site-preview.estatelandscapers.workers.dev` |
| Who can open it | everyone | only people with the tester passphrase |
| Estimator back end | the quote tool | a synthetic one inside the preview Worker: no lead, email, text or booking |
| Analytics | GA4, Google Ads, Meta | removed from the build, and blocked by the preview's Content Security Policy |
| Fern | off | on, served by `estate-fern-preview`, which has no public address of its own |
| Deployed by | push to `main` | by hand, from this branch (below). Never by a push. |

`public/`, `data/fern.json` (Fern off) and the production Fern config are not changed by any
of this.

## Deploy

```bash
node tools/fern-preview-build.js
```

```bash
cd fern && npm ci && npx wrangler deploy --env preview
```

```bash
npx wrangler deploy -c preview/wrangler.jsonc
```

Order matters the first time: the site binds to the Fern preview Worker, so Fern goes first.
The build step refuses to finish if any page still points at the production estimator,
still carries a third-party script, or still has Fern off.

## The two secrets (set in Cloudflare, never in chat or in the repository)

Dashboard → Workers & Pages → the Worker → Settings → Variables and Secrets → Add → type
**Secret**.

| Worker | Name | Value |
|---|---|---|
| `estate-fern-site-preview` | `PREVIEW_PASS` | a passphrase of 8+ characters that you give your testers. Until it is set the preview is locked for everyone. |
| `estate-fern-preview` | `ANTHROPIC_API_KEY` | a key made only for this preview, in its own Anthropic Console workspace with a small monthly spend limit. Until it is set Fern answers from a canned mock and says so. |

To take a tester's access away, change `PREVIEW_PASS`. To stop all Claude spend, delete
`ANTHROPIC_API_KEY` (Fern drops back to the mock) or delete the `estate-fern-preview` Worker.

## Check it

```bash
PREVIEW_URL=https://estate-fern-site-preview.estatelandscapers.workers.dev PREVIEW_PASS=… node preview/smoke.cjs
```

26 checks in a phone-sized browser: the gate, the finish comparison, an out-of-scope
question, a request for private information, exactly what the deployed Worker sent to Claude,
the turf "Use 40 m²" suggestion, the journey to a price range, the estimator with Fern off and
timing out, and that the browser talked to no other host. It prints whether answers came from
Claude or the mock.

## Tester switches

- `/?fernsim=off` : Fern answers "switched off" for the next hour.
- `/?fernsim=timeout` : Fern does not answer.
- `/?fernsim=ok` : back to normal.
- `/__preview/logout` : sign out.

## Take it down

Delete the two Workers `estate-fern-site-preview` and `estate-fern-preview` in the dashboard.
Nothing else refers to them.
