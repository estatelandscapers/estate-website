# Homepage redesign preview

Two local variants. `redesign/homepage-preview` is the restrained version (During/Finished toggle).
`redesign/homepage-build-story` (this branch) replaces that toggle with a pinned, scroll-driven
five-stage build sequence placed directly after the hero. `build-story-scroll.mp4` shows it.
`redesign/homepage-immersive` goes further: the hero is a live 3D model of a yard (three.js r160,
`public/assets/home/scene.js`) that is built by scrolling, the featured projects travel sideways on
wide screens, and section headings rise out of a mask. `immersive-desktop.mp4` and
`immersive-mobile.mp4` show it. Without WebGL, with reduced motion or without JavaScript it falls
back to the photo hero and a plain list of stages.
The model uses nine generated surface textures in `public/assets/home/tex/` (made with Runway:
turf, soil, mulch, pebble, decking, concrete, blockwork, brick, foliage). The same model is reused
beside the services list (the camera moves to the trade being read) and at dusk behind the final
call to action. It is an illustration of the build order, not a real Estate project.

Local preview only. Nothing here has been pushed or deployed.

    node build.js && node tools/preview-server.js     # http://localhost:4321/

The preview server sends `X-Robots-Tag: noindex, nofollow` on every response and swaps
the production quote-tool origin for a local mock, so forms submitted in preview go nowhere.
`public/_headers`, `robots.txt` and the sitemap are untouched, so noindex stays in preview.

## Photoreal variant (branch `redesign/homepage-photoreal`)

The hero blends six generated frames of one yard from one fixed camera (bare block, levels, walls
and drains, paths and structures, planting, turf) as the visitor scrolls; a dusk frame sits behind
the final call to action. Frames are in `public/assets/home/build/` and were made with Runway. They
are labelled on the page as an illustration, not an Estate project. No WebGL; GSAP only.
On phones the build takes about 1.4 screens of scrolling and the page is about 9.6 screens long.

SEO against the live homepage: title, meta description, canonical, Open Graph and robots are
identical; the original H1 phrase is kept inside the H1; every internal link on the old page is
still present; visible copy is 1,000+ words (was about 430); all images have alt text and
dimensions; real project photos are added to the image sitemap by `build.js`; JSON-LD gains
telephone, logo, image and description. `photoreal-desktop.mp4` and `photoreal-mobile.mp4` show it.

## Whole-property build (branch `redesign/homepage-video-build`)

Same page as the photoreal variant, with the frames replaced by an aerial view of a whole
property (street, driveway, front yard, side path, back yard) at six stages plus dusk.
The hero is ready for a film: put the files in `public/assets/home/build/` and add
`data-video="/assets/home/build/build.mp4"` (and optionally `data-video-small`) to
`.hp-imm-stage` in `src/pages/index.html`. Scrolling then scrubs the film instead of blending
the stills. The film must show the six stages evenly spaced and be encoded with every frame a
keyframe (`ffmpeg -g 1`) so it seeks smoothly. Tested with a stand-in film; none is shipped.
`whole-property-desktop.mp4` and `whole-property-mobile.mp4` show the stills version.

## What changed

| File | Change |
|---|---|
| `src/pages/index.html` | New homepage (still `raw: true`, same URL, title intent, canonical, OG and JSON-LD) |
| `public/assets/home/home.css` | Homepage-only styles, all prefixed `hp-`, inlined at build |
| `public/assets/home/home.js` | Menu dialog, during/finished toggle, one-time project photo reveal |
| `public/assets/home/gsap.min.js`, `ScrollTrigger.min.js` | GSAP 3.15.1, vendored, loaded after page load |
| `public/assets/home/*.webp` | Hero crops (desktop and mobile) and two 1600 px Dural images |
| `build.js` | Six lines, inside `if (c.path === '/')`: inline `home.css`, stamp `home.js` |
| `tools/preview-server.js` | New zero-dependency local preview server |
| `public/index.html`, `public/search-index.json`, `PHOTOS.md` | Build output for the homepage |

`site.css`, `site.js`, the partials and every other page are unchanged. The other built pages in
`public/` were restored after each build, so the diff contains the homepage only.

## Old to new content map

| Current homepage | New home |
|---|---|
| H1 "Sydney landscapers for commercial and residential projects" | Search intent kept in title, description and JSON-LD; visible H1 is "From bare ground to a finished yard." with Sydney in the supporting line |
| Slogan "Built with Precision. Delivered with Value. Backed by Integrity." | Removed from the page; still in JSON-LD `slogan` |
| "Based in the Hills Shire… homes across Greater Sydney, commercial across NSW and QLD" | Section B pathways and the coverage lines in section F |
| Hero buttons: tender, online estimate, view projects | Hero: "Get a price range", "See our work", "Commercial tenders"; repeated in section G |
| The Estate Standard, six commitments | Section F, all six listed, link to `/the-estate-standard/`; also linked from section E |
| "Engineered, inspected, certified" | Section E closing paragraph, link to `/insights/why-compliance-matters/` |
| "300+ projects… workmanship warranty… reviewed a year after handover" | Section F: Shawn's review (with Google source), link to `/residential/#reviews`, credentials row. Warranty wording is not repeated (see review items) |
| "What kind of project are you planning?" two doors | Section B |
| Credentials strip | Section F row, with HBC qualified as "where required, over $20k" |
| Infra Landscapers band | Footer band, same wording and link |
| Licence line and email in header | Footer (email, licence, ABN, address); licence also in credentials row |
| Mega menu, site search | Menu dialog on all widths (same search via `site.js`), plus the footer link list |
| Instagram and Facebook icons | Footer text links |
| Footer: company line, Contact, Privacy, Terms | Footer legal row |
| "under 10 min" on estimate buttons | Step 1 in section F |

## Links that leave the preview

Google review page, infralandscapers.com.au, Instagram, Facebook, `mailto:`. All 39 internal
links resolve to existing pages in `public/`.

## Cutover (done 30 November 2026, approved by the site owner)

The final variant (branch `redesign/homepage-drone-film`, the scroll-scrubbed build film) was released as one
commit on `main`, on top of the latest `main` at the time. Preview recordings and screenshots stayed out of the
repository. The homepage banner photo is named `home-residential-banner--...` so it does not claim the
`residential-hero` photo slot used by `/residential/`.

To rebuild the film from clips: `tools/make-build-film.sh clip1.mp4 ... clipN.mp4` (any number, in order), then set
`data-steps` on `.hp-imm-stage` in `src/pages/index.html` to the number of clips played by the end of each of the
seven steps (currently `1,2,3,4,6,7,9`).

HD film (current): the nine clips were joined into a 720p master (`make-build-film.sh` filters, crf 10), upscaled
to 4K in Runway, then encoded with ffmpeg: `build.mp4` 1920x1080 (`-crf 30 -g 12 -bf 0 -tune film`) and
`build-small.mp4` 1280x720 (`-crf 31 -g 12 -bf 0`). The opening still (`yard-7-*`) and dusk still were upscaled 2x
and exported at 800/1100/1376/1920/2560 px. The film is shown whole (no crop): wide screens get a blurred side
fill (`.hp-amb`), phones a 16:9 picture box. After 5 idle seconds on the film the page plays through the build
by itself; any scroll, tap, click or key press stops it.

Rollback: `git revert <release commit>`, `node build.js`, commit the full `public/` output, push `main`.
The files in `public/assets/home/` can stay in place; nothing else references them.
