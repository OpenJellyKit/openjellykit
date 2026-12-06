/**
 * Checks every page of the static export in out/ for technical SEO and structured data hygiene
 * so broken headings, metadata, canonicals, or JSON-LD are caught before deployment.
 *
 * What it checks:
 *   every page   a visible <h1>; a <title> of 30 to 65 characters; a meta description of 100 to
 *                160; a canonical link to the page's own path; JSON-LD that parses
 *   non-home     BreadcrumbList JSON-LD
 *   home         Organization JSON-LD (or a WebSite with an Organization publisher), a
 *                server-rendered <table>, little text before the <h1>, an og:image and an icon
 *                that exist in the export
 *   core pages   /about/, /privacy/, /terms/, /contact/ and /methodology/ exist; /methodology/
 *                cites at least MIN_CITATIONS external primary sources
 *
 * Pages kept out of search (robots noindex: favorites, recent, settings, offline) are still
 * checked: a visitor reaches them from every footer. The not-found page is not.
 *
 * Usage: node scripts/site-health.mjs [out-dir]   (exit 1 when any rule fails)
 * The build runs it after the export is written, so a page that breaks a rule fails the build.
 */
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

export const TITLE_RANGE = { min: 30, max: 65 };
export const DESCRIPTION_RANGE = { min: 100, max: 160 };
export const PRE_H1_MAX = 120;
export const MIN_CITATIONS = 4;
export const TRUST_PAGES = ['about', 'privacy', 'terms', 'contact', 'methodology'];

const ENTITIES = {
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
  nbsp: ' ',
  ndash: '–',
  mdash: '—',
  middot: '·',
  rsquo: '’',
  lsquo: '‘',
  hellip: '…',
  copy: '©',
};

export function decodeEntities(text) {
  return text.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (whole, entity) => {
    if (entity[0] === '#') {
      const hex = entity[1] === 'x' || entity[1] === 'X';
      const code = Number.parseInt(entity.slice(hex ? 2 : 1), hex ? 16 : 10);
      return Number.isFinite(code) ? String.fromCodePoint(code) : whole;
    }
    return ENTITIES[entity.toLowerCase()] ?? whole;
  });
}

function attributes(tag) {
  const out = {};
  const inner = tag.replace(/^<[a-zA-Z0-9-]+/, '').replace(/\/?>$/, '');
  for (const m of inner.matchAll(
    /([a-zA-Z_:][-a-zA-Z0-9_:.]*)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'>]+)))?/g,
  )) {
    const name = m[1].toLowerCase();
    if (!(name in out)) out[name] = decodeEntities(m[2] ?? m[3] ?? m[4] ?? '');
  }
  return out;
}

function tagsNamed(html, name) {
  return [...html.matchAll(new RegExp(`<${name}\\b[^>]*>`, 'gi'))].map((m) => attributes(m[0]));
}

export function visibleText(html) {
  return decodeEntities(
    html
      .replace(/<(script|style|noscript|svg|template)\b[\s\S]*?<\/\1>/gi, ' ')
      .replace(/<!--[\s\S]*?-->/g, ' ')
      .replace(/<[^>]+>/g, ' '),
  )
    .replace(/\s+/g, ' ')
    .trim();
}

function hidden(attrs) {
  return (
    'hidden' in attrs ||
    attrs['aria-hidden'] === 'true' ||
    /\b(sr-only|visually-hidden)\b/.test(attrs.class ?? '') ||
    /display:none|visibility:hidden/i.test((attrs.style ?? '').replace(/\s+/g, ''))
  );
}

export function visibleH1s(html) {
  const out = [];
  for (const m of html.matchAll(/<h1\b([^>]*)>([\s\S]*?)<\/h1>/gi)) {
    if (hidden(attributes(`<h1 ${m[1]}>`))) continue;
    const text = visibleText(m[2]);
    if (text) out.push(text);
  }
  return out;
}

export function documentTitle(html) {
  const head = /<head\b[\s\S]*?<\/head>/i.exec(html)?.[0] ?? html;
  const m = /<title\b[^>]*>([\s\S]*?)<\/title>/i.exec(head);
  return m
    ? decodeEntities(m[1].replace(/<[^>]+>/g, ''))
        .replace(/\s+/g, ' ')
        .trim()
    : null;
}

export function metaContent(html, key) {
  for (const a of tagsNamed(html, 'meta')) {
    if ((a.name ?? a.property ?? '').toLowerCase() === key) return (a.content ?? '').trim();
  }
  return null;
}

function linkHref(html, rel) {
  for (const a of tagsNamed(html, 'link')) {
    const rels = (a.rel ?? '').toLowerCase().split(/\s+/);
    if (rels.includes(rel) && a.href) return a.href;
  }
  return null;
}

/** Every JSON-LD node, nested ones included, and how many blocks did not parse. */
export function jsonLd(html) {
  const nodes = [];
  let errors = 0;
  const walk = (value) => {
    if (Array.isArray(value)) value.forEach(walk);
    else if (value && typeof value === 'object') {
      nodes.push(value);
      Object.values(value).forEach(walk);
    }
  };
  for (const m of html.matchAll(
    /<script\b[^>]*type\s*=\s*["']?application\/ld\+json["']?[^>]*>([\s\S]*?)<\/script>/gi,
  )) {
    try {
      walk(JSON.parse(m[1]));
    } catch {
      errors += 1;
    }
  }
  return { nodes, errors };
}

const typesOf = (node) =>
  (Array.isArray(node['@type']) ? node['@type'] : [node['@type']]).filter(
    (t) => typeof t === 'string',
  );

const ORGANIZATION_TYPES = new Set(['Organization', 'Corporation', 'OnlineBusiness', 'NGO']);

export function countTables(html) {
  const cleaned = html
    .replace(/<(script|style|noscript|template)\b[\s\S]*?<\/\1>/gi, ' ')
    .replace(/<!--[\s\S]*?-->/g, ' ');
  return [...cleaned.matchAll(/<table\b[^>]*>[\s\S]*?<\/table>/gi)].length;
}

/** Visible text inside <main> before its first visible <h1>. */
export function textBeforeH1(html) {
  const main = /<main\b[^>]*>([\s\S]*?)<\/main>/i.exec(html)?.[1] ?? '';
  for (const m of main.matchAll(/<h1\b([^>]*)>([\s\S]*?)<\/h1>/gi)) {
    if (hidden(attributes(`<h1 ${m[1]}>`)) || !visibleText(m[2])) continue;
    return visibleText(main.slice(0, m.index));
  }
  return '';
}

/** Hosts that are not citations: social networks, hosting and code sites, app stores. */
const NOT_CITATIONS =
  /(^|\.)(twitter\.com|x\.com|facebook\.com|instagram\.com|linkedin\.com|youtube\.com|tiktok\.com|reddit\.com|vercel\.com|vercel\.app|nextjs\.org|github\.com|google\.com|apple\.com)$/i;

export function externalCitations(html) {
  const main = /<main\b[\s\S]*?<\/main>/i.exec(html)?.[0] ?? html;
  const hosts = new Set();
  for (const a of tagsNamed(main, 'a')) {
    let url;
    try {
      url = new URL(a.href ?? '', 'http://site.invalid/');
    } catch {
      continue;
    }
    if (!/^https?:$/.test(url.protocol) || url.hostname === 'site.invalid') continue;
    if (NOT_CITATIONS.test(url.hostname)) continue;
    hosts.add(`${url.hostname}${url.pathname}`);
  }
  return [...hosts];
}

/**
 * The problems on one page. `route` is the page's path with a trailing slash ("/" for home).
 */
export function checkPage(html, route, { exists = () => true } = {}) {
  const problems = [];
  const add = (code, detail) => problems.push({ code, route, detail });
  const home = route === '/';

  if (visibleH1s(html).length === 0) add('H1_MISSING', 'no visible <h1>');

  const title = documentTitle(html);
  if (title === null || title.length < TITLE_RANGE.min || title.length > TITLE_RANGE.max) {
    add('TITLE_LENGTH', title === null ? 'missing' : `${title.length} chars "${title}"`);
  }
  const description = metaContent(html, 'description');
  if (
    description === null ||
    description.length < DESCRIPTION_RANGE.min ||
    description.length > DESCRIPTION_RANGE.max
  ) {
    add(
      'META_DESCRIPTION_LENGTH',
      description === null ? 'missing' : `${description.length} chars "${description}"`,
    );
  }

  const canonical = linkHref(html, 'canonical');
  if (!canonical) add('CANONICAL_MISSING', 'no <link rel="canonical">');
  else if (new URL(canonical, 'http://site.invalid').pathname !== route) {
    add('CANONICAL_MISMATCH', `canonical ${canonical}`);
  }

  const { nodes, errors } = jsonLd(html);
  if (errors > 0) add('JSONLD_INVALID', `${errors} block(s) do not parse`);
  if (!home && !nodes.some((n) => typesOf(n).includes('BreadcrumbList'))) {
    add('BREADCRUMB_JSONLD_MISSING', 'no BreadcrumbList');
  }

  if (home) {
    if (!nodes.some((n) => typesOf(n).some((t) => ORGANIZATION_TYPES.has(t)))) {
      add('ORGANIZATION_JSONLD_MISSING', 'no Organization');
    }
    if (countTables(html) === 0) add('GEO_SSR_TABLE', 'no server-rendered <table>');
    const before = textBeforeH1(html);
    if (before.length > PRE_H1_MAX) add('GEO_H1_SNIPPET_CLUTTER', `${before.length} chars`);
    const og = metaContent(html, 'og:image');
    if (!og) add('OG_IMAGE_MISSING', 'no og:image');
    else if (!exists(new URL(og, 'http://site.invalid').pathname)) add('OG_IMAGE_BROKEN', og);
    const icon = linkHref(html, 'icon') ?? '/favicon.ico';
    if (!exists(new URL(icon, 'http://site.invalid').pathname)) add('FAVICON_BROKEN', icon);
  }

  const pageName = route.replace(/^\/|\/$/g, '');
  if (pageName === 'methodology') {
    const cited = externalCitations(html);
    if (cited.length < MIN_CITATIONS) {
      add('METHODOLOGY_CITATIONS_LOW', `${cited.length} external citation(s)`);
    }
  }
  return problems;
}

/**
 * Folders that hold no pages a visitor can land on: build assets, engines, and the not-found
 * page, which is served with status 404 and is never indexed.
 */
const SKIPPED_DIRS = new Set(['_next', 'vendor', '_not-found', '404']);

/** Every page in the export, as [route, file]. */
export function exportPages(outDir) {
  const pages = [];
  const walk = (dir) => {
    for (const name of readdirSync(dir)) {
      const full = path.join(dir, name);
      if (statSync(full).isDirectory()) {
        if (!SKIPPED_DIRS.has(name)) walk(full);
      } else if (name === 'index.html') {
        const rel = path.relative(outDir, dir).split(path.sep).join('/');
        pages.push([rel ? `/${rel}/` : '/', full]);
      }
    }
  };
  walk(outDir);
  return pages.sort(([a], [b]) => a.localeCompare(b));
}

/** Runs every rule over the export. Returns the problems and the number of pages read. */
export function checkExport(outDir) {
  const pages = exportPages(outDir);
  const exists = (urlPath) => existsSync(path.join(outDir, decodeURIComponent(urlPath)));
  const problems = [];
  for (const [route, file] of pages) {
    problems.push(...checkPage(readFileSync(file, 'utf8'), route, { exists }));
  }
  const routes = new Set(pages.map(([route]) => route));
  for (const page of TRUST_PAGES) {
    if (!routes.has(`/${page}/`)) {
      problems.push({
        code: 'TRUST_PAGE_MISSING',
        route: `/${page}/`,
        detail: 'not in the export',
      });
    }
  }
  return { pages: pages.length, problems };
}

async function main() {
  const outDir = path.resolve(process.argv[2] ?? 'out');
  if (!existsSync(path.join(outDir, 'index.html'))) {
    console.error(`site-health: no export at ${outDir}. Run pnpm build first.`);
    process.exit(2);
  }
  const { pages, problems } = checkExport(outDir);
  if (problems.length === 0) {
    console.log(`site-health: ${pages} pages checked, every rule passes.`);
    return;
  }
  const byCode = new Map();
  for (const p of problems) byCode.set(p.code, [...(byCode.get(p.code) ?? []), p]);
  for (const [code, list] of byCode) {
    console.error(`${code} ×${list.length}`);
    for (const p of list.slice(0, 15)) console.error(`  ${p.route} · ${p.detail}`);
    if (list.length > 15) console.error(`  … and ${list.length - 15} more`);
  }
  console.error(`site-health: ${problems.length} problem(s) on ${pages} pages.`);
  process.exit(1);
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) await main();
