#!/usr/bin/env node
/* Build Fern's content catalogue. Zero dependencies; run by build.js, or on its own:
     node tools/fern-build-catalogue.js
   fern/content/facts.json (hand-written, sourced)  +  the finishes tables in
   src/pages/residential/finishes.html (the published catalogue, read as-is)
     → fern/content/catalogue.json        bundled into the Fern service; the only Estate
                                           knowledge the model is given
     → public/assets/fern-finishes.json   the same finishes for the website, so a finish
                                           comparison still works when Fern is unavailable
   Nothing is fetched. The finishes page stays the single place finishes are edited. */
const fs = require('fs'), path = require('path');
const ROOT = path.join(__dirname, '..');
const slug = s => s.toLowerCase().replace(/&amp;/g, 'and').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
const text = s => s.replace(/<[^>]+>/g, '').replace(/&amp;/g, '&').replace(/\s+/g, ' ').trim();

function build() {
  const facts = JSON.parse(fs.readFileSync(path.join(ROOT, 'fern', 'content', 'facts.json'), 'utf8'));
  const html = fs.readFileSync(path.join(ROOT, 'src', 'pages', 'residential', 'finishes.html'), 'utf8');
  const compare = html.slice(html.indexOf('id="compare"'));
  const imgDir = path.join(ROOT, 'public', 'assets', 'img');
  const imgs = fs.existsSync(imgDir) ? fs.readdirSync(imgDir) : [];
  const derived = fs.existsSync(path.join(imgDir, 'r')) ? new Set(fs.readdirSync(path.join(imgDir, 'r'))) : new Set();
  const photoFor = key => {
    const f = imgs.find(n => { const m = n.match(/^(.+?)(?:--(.+))?\.(webp|jpe?g|png)$/i); return m && m[1] === key; });
    if (!f) return null;
    const stem = f.replace(/\.\w+$/, ''), small = stem + '-480.webp';
    const words = (f.match(/--(.+)\.\w+$/) || [])[1];
    return { src: derived.has(small) ? '/assets/img/r/' + small : '/assets/img/' + f,
      alt: words ? words.replace(/-/g, ' ').replace(/^\w/, c => c.toUpperCase()) : '' };
  };
  const TIERS = ['essential', 'premium', 'luxe'], LABEL = { essential: 'Essential', premium: 'Premium', luxe: 'Luxe' };
  const finishes = [];
  for (const sec of compare.split('<h3 class="fin-h">').slice(1)) {
    const group = text(sec.slice(0, sec.indexOf('</h3>')));
    for (const row of sec.matchAll(/<tr><th scope="row"><a href="([^"]+)">([^<]+)<\/a><span>([^<]+)<\/span><\/th><td>([\s\S]*?)<\/td><td>([\s\S]*?)<\/td><td>([\s\S]*?)<\/td><\/tr>/g)) {
      const [, href, service, aspect, e, p, l] = row;
      const rowId = slug(href.replace(/^\/residential\//, '')) + '.' + slug(aspect);
      [e, p, l].forEach((cell, i) => {
        const id = rowId + '.' + TIERS[i];
        const f = { id, row: rowId, group, service: text(service), aspect: text(aspect), tier: LABEL[TIERS[i]], text: text(cell), page: href, source: '/residential/finishes/' };
        const ph = facts.photos[id] && photoFor(facts.photos[id]);
        if (ph) f.photo = ph;
        finishes.push(f);
      });
    }
  }
  if (finishes.length < 30) throw new Error('fern catalogue: only ' + finishes.length + ' finishes parsed from finishes.html — has the table markup changed?');
  const tiers = [...new Set(finishes.map(f => f.tier))];
  const catalogue = { version: facts.version, reviewed: facts.reviewed, tiers, links: facts.links, facts: facts.facts, projects: facts.projects, finishes };
  // Every internal link and source must be a page this site actually builds.
  const pages = new Set();
  (function walk(d) { for (const e of fs.readdirSync(d, { withFileTypes: true })) { const f = path.join(d, e.name); if (e.isDirectory()) walk(f); else if (f.endsWith('.html')) { const m = fs.readFileSync(f, 'utf8').match(/"path":\s*"([^"]+)"/); if (m) pages.add(m[1]); } } })(path.join(ROOT, 'src', 'pages'));
  pages.add('/llms.txt');
  const bad = [...Object.values(facts.links).map(l => l.href), ...facts.facts.map(f => f.source), ...facts.projects.map(p => p.href), ...finishes.map(f => f.page)].filter(h => !pages.has(h));
  if (bad.length) throw new Error('fern catalogue: links or sources that are not pages on this site: ' + [...new Set(bad)].join(', '));
  fs.writeFileSync(path.join(ROOT, 'fern', 'content', 'catalogue.json'), JSON.stringify(catalogue, null, 1) + '\n');
  // Static quick answers: shown by the website with no AI call. Links must be approved ids.
  const help = JSON.parse(fs.readFileSync(path.join(ROOT, 'fern', 'content', 'help.json'), 'utf8'));
  const link = id => { if (!facts.links[id]) throw new Error('fern help: unknown link id ' + id); return facts.links[id]; };
  const quick = o => ({ label: o.label, intro: o.intro, placeholder: o.placeholder, quick: o.quick.map(q => ({ id: q.id, q: q.q, a: q.a, act: q.act, notSure: q.notSure, link: q.link ? link(q.link) : undefined })) });
  const map = o => Object.fromEntries(Object.entries(o).map(([k, v]) => [k, quick(v)]));
  // Suggested questions by page (the bottom bar and the welcome). Every prefix must lead to a real page.
  const groups = (help.pages || []).map(g => {
    for (const m of g.match) { const exact = m[0] === '='; const pth = exact ? m.slice(1) : m;
      if (!(exact ? pages.has(pth) : [...pages].some(x => x.startsWith(pth)))) throw new Error('fern help: page match ' + m + ' finds no page'); }
    return { id: g.id, match: g.match, label: g.label, tip: g.tip, quick: g.quick.map(q => ({ id: q.id, q: q.q, a: q.a, link: q.link ? link(q.link) : undefined })) };
  });
  // What Fern's service may be told about the page a visitor has open: the page's own public
  // title and summary, keyed by path. The browser sends only the path; anything else is ignored.
  const pageInfo = {};
  (function walk(d) { for (const e of fs.readdirSync(d, { withFileTypes: true })) { const f = path.join(d, e.name); if (e.isDirectory()) walk(f); else if (f.endsWith('.html')) {
    const m = fs.readFileSync(f, 'utf8').match(/<!--CONFIG\s*([\s\S]*?)-->/); if (!m) continue; let c; try { c = JSON.parse(m[1]); } catch (err) { continue; }
    if (!c.path || /404|privacy|terms/.test(c.path)) continue;
    if (c.raw) { const src = fs.readFileSync(f, 'utf8'), t = src.match(/<title>([^<]*)<\/title>/), dd = src.match(/<meta name="description" content="([^"]*)"/); c.title = c.title || (t && t[1]); c.description = c.description || (dd && dd[1]); }
    pageInfo[c.path] = { title: String(c.title || '').split(/\s+[|·–-]\s+/)[0].slice(0, 120), about: String(c.description || '').slice(0, 300) };
  } } })(path.join(ROOT, 'src', 'pages'));
  fs.writeFileSync(path.join(ROOT, 'fern', 'content', 'pages.json'), JSON.stringify(pageInfo, null, 1) + '\n');
  fs.writeFileSync(path.join(ROOT, 'public', 'assets', 'fern-finishes.json'), JSON.stringify({ version: catalogue.version, tiers, finishes,
    help: { steps: map(help.steps), surfaces: map(help.surfaces), pages: groups }, links: { finishes: link('finishes'), estimate: link('estimate'), contact: link('contact'), tender: link('tender') } }));
  return catalogue;
}
module.exports = { build };
if (require.main === module) { const c = build(); console.log('fern catalogue ' + c.version + ': ' + c.facts.length + ' facts, ' + c.finishes.length + ' finishes (' + c.finishes.filter(f => f.photo).length + ' with a labelled photo), ' + Object.keys(c.links).length + ' approved links'); }
