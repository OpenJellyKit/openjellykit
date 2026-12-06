#!/usr/bin/env node
/**
 * Writes src/content/sitemap-lastmod.json: for every page in sitemap.xml, the date of the last
 * commit that changed the files that page is made from. src/app/sitemap.ts reads it, so each
 * <lastmod> is a real, stable date instead of the time of the build.
 *
 * The file is committed because builds run in shallow clones (Vercel fetches only the last few
 * commits), where git history cannot say when an older file last changed. Run it on a full
 * checkout after content changes land, and commit the result:
 *
 *   pnpm sitemap:lastmod            write the file
 *   pnpm sitemap:lastmod --check    exit 1 if the file is out of date (needs full history)
 *
 * What each page is made from:
 *   a tool             its folder, src/tools/<category>/<slug>/ (a preset: its folder and its host's)
 *   a category         src/app/<category>/ and every tool in it
 *   the home page      src/app/page.tsx, the home copy and the site identity
 *   all tools          src/app/tools/page.tsx and every tool
 *   a site page        src/app/<page>/
 *
 * Changes to shared layout code are deliberately not counted: they do not change what a page
 * says. A page with no entry (a tool added after the last run) gets the file's newest date.
 */
import { execFileSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const TOOLS_DIR = path.join(ROOT, 'src', 'tools');
const OUT_FILE = path.join(ROOT, 'src', 'content', 'sitemap-lastmod.json');

/** The site pages sitemap.ts lists, beside tools, categories, home and the directory. */
export const SITE_PAGES = [
  'about',
  'privacy',
  'verify',
  'terms',
  'contact',
  'methodology',
  'licenses',
];

const HOME_SOURCES = ['src/app/page.tsx', 'src/strings/site/pages.ts', 'src/site.config.ts'];

/** Newest commit date (ISO, UTC, seconds) of every tracked path, from one walk of the history. */
function lastCommitDates() {
  if (
    execFileSync('git', ['rev-parse', '--is-shallow-repository'], {
      cwd: ROOT,
      encoding: 'utf8',
    }).trim() === 'true'
  ) {
    throw new Error('This checkout is shallow; run `git fetch --unshallow` first.');
  }
  const log = execFileSync(
    'git',
    ['log', '--no-merges', '--no-renames', '--name-only', '--format=@%cI', '--', 'src'],
    { cwd: ROOT, encoding: 'utf8', maxBuffer: 1 << 28 },
  );
  const dates = new Map();
  let current = '';
  for (const line of log.split('\n')) {
    if (line.startsWith('@'))
      current = new Date(line.slice(1)).toISOString().replace(/\.\d{3}Z$/, 'Z');
    else if (line && !dates.has(line)) dates.set(line, current);
  }
  return dates;
}

function presetHost(metaFile) {
  if (!existsSync(metaFile)) return null;
  const code = readFileSync(metaFile, 'utf8');
  return /^\s*preset\s*:\s*\{\s*of\s*:\s*(['"])([^'"]*)\1/m.exec(code)?.[2] ?? null;
}

function listTools() {
  const tools = [];
  for (const category of readdirSync(TOOLS_DIR).sort()) {
    const dir = path.join(TOOLS_DIR, category);
    if (!statSync(dir).isDirectory()) continue;
    for (const slug of readdirSync(dir).sort()) {
      if (!statSync(path.join(dir, slug)).isDirectory()) continue;
      tools.push({ category, slug, preset: presetHost(path.join(dir, slug, 'meta.ts')) });
    }
  }
  return tools;
}

export function buildManifest(dates = lastCommitDates()) {
  const newest = (prefixes) => {
    let best = '';
    for (const [file, date] of dates) {
      if (
        date > best &&
        prefixes.some((p) => file === p || file.startsWith(p.endsWith('/') ? p : `${p}/`))
      ) {
        best = date;
      }
    }
    return best;
  };
  const max = (...values) => values.filter(Boolean).sort().at(-1) ?? '';

  const tools = listTools();
  const pages = {};
  const toolDates = new Map();
  for (const tool of tools) {
    const own = [`src/tools/${tool.category}/${tool.slug}/`];
    if (tool.preset) own.push(`src/tools/${tool.preset}/`);
    const date = newest(own);
    toolDates.set(`${tool.category}/${tool.slug}`, date);
    if (date) pages[`/${tool.category}/${tool.slug}/`] = date;
  }
  const categories = [...new Set(tools.map((tool) => tool.category))];
  for (const category of categories) {
    const inCategory = [...toolDates]
      .filter(([id]) => id.startsWith(`${category}/`))
      .map(([, d]) => d);
    const date = max(newest([`src/app/${category}/`]), ...inCategory);
    if (date) pages[`/${category}/`] = date;
  }
  pages['/'] = newest(HOME_SOURCES);
  pages['/tools/'] = max(newest(['src/app/tools/']), ...toolDates.values());
  for (const page of SITE_PAGES) {
    const date = newest([`src/app/${page}/`]);
    if (date) pages[`/${page}/`] = date;
  }
  const sorted = Object.fromEntries(
    Object.entries(pages)
      .filter(([, d]) => d)
      .sort(([a], [b]) => a.localeCompare(b)),
  );
  return {
    about:
      'Generated by scripts/sitemap-lastmod.mjs from git history; read by src/app/sitemap.ts. Do not edit by hand.',
    fallback: max(...Object.values(sorted)),
    pages: sorted,
  };
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  const manifest = buildManifest();
  const text = `${JSON.stringify(manifest, null, 2)}\n`;
  if (process.argv.includes('--check')) {
    const current = existsSync(OUT_FILE) ? readFileSync(OUT_FILE, 'utf8') : '';
    if (current !== text) {
      console.error(
        'src/content/sitemap-lastmod.json is out of date. Run `pnpm sitemap:lastmod` and commit it.',
      );
      process.exit(1);
    }
    console.log('sitemap-lastmod.json is up to date.');
  } else {
    writeFileSync(OUT_FILE, text);
    console.log(
      `Wrote ${Object.keys(manifest.pages).length} lastmod dates to ${path.relative(ROOT, OUT_FILE)}.`,
    );
  }
}
