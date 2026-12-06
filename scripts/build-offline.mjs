#!/usr/bin/env node
/**
 * The last step of `pnpm build`: prepares the static export in out/ for
 * offline use.
 *
 *   1. Every page: appends a comment to the page's HTML listing each chunk
 *      the page can load after it has loaded (a tool and the libraries it
 *      imports on first use, workers, the search panel) and, for a tool, the
 *      engines it relies on. The service worker reads a page's needs from the
 *      page's own HTML, so a saved page and its list can never come from
 *      different builds.
 *   2. Writes out/sw.js: src/sw/sw.js with this build's configuration in front.
 *
 * Nothing here downloads or precaches engine files. The service worker saves
 * those only when a tool first uses them.
 *
 * Usage: node scripts/build-offline.mjs [--dir out] [--quiet]
 */
import { createHash } from 'node:crypto';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  builtStaticPages,
  builtTools,
  createBuildReader,
  pageAssets,
} from './lib/build-output.mjs';
import { createEngineFinder, offlineEngines, vendorManifest } from './lib/engines.mjs';
import { readCategoryIds, scanTools } from './generate-registry.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

/** Saved when the worker installs, so there is always somewhere to land offline. */
export const SHELL_PAGES = ['/', '/favorites/', '/recent/'];
export const OFFLINE_PAGE = '/offline/';
/**
 * Small root files every page asks for, plus the search index and the index
 * the file launcher ranks tools from: with both saved, searching and dropping
 * a file work with no connection.
 */
export const MISC_FILES = [
  '/manifest.webmanifest',
  '/icon.svg',
  '/icon-192.png',
  '/icon-512.png',
  '/apple-touch-icon.png',
  '/search-index.json',
  '/file-index.json',
];

const NOTE = /\n?<!--offline \{.*?\}-->/g;

/** The HTML with its offline note replaced by one for `note`. */
export function withOfflineNote(html, note) {
  const json = JSON.stringify(note);
  // Only "-->" ends an HTML comment. Chunk names may contain "--" (their hashes
  // use "-"), which is fine; a ">" straight after it never occurs, but be sure.
  if (json.includes('-->')) throw new Error('offline note may not contain "-->"');
  return `${html.replace(NOTE, '')}\n<!--offline ${json}-->`;
}

/** The service worker source with this build's configuration in front. */
export function renderServiceWorker(template, config) {
  return `self.__OFFLINE_CONFIG = ${JSON.stringify(config)};\n${template}`;
}

function buildId(outDir) {
  const file = path.join(ROOT, '.next', 'BUILD_ID');
  if (existsSync(file)) return readFileSync(file, 'utf8').trim();
  // No framework build directory (an export copied elsewhere): derive one.
  return createHash('sha256')
    .update(readFileSync(path.join(outDir, 'index.html')))
    .digest('hex')
    .slice(0, 20);
}

export function buildOffline({ outDir, root = ROOT, quiet = false }) {
  const build = createBuildReader(outDir);
  const enginesOf = createEngineFinder(root);
  const vendor = vendorManifest(path.join(outDir, 'vendor'));

  for (const required of [...SHELL_PAGES, OFFLINE_PAGE]) {
    build.html(required.slice(1));
  }
  for (const file of MISC_FILES) {
    if (!existsSync(path.join(outDir, file))) throw new Error(`build output is missing ${file}`);
  }

  const staticPages = builtStaticPages(outDir, readCategoryIds(root));
  for (const { dir } of staticPages) {
    const page = build.staticPage(dir);
    const file = path.join(outDir, dir, 'index.html');
    writeFileSync(
      file,
      withOfflineNote(readFileSync(file, 'utf8'), { assets: page.lazy.sort(), engines: [] }),
    );
  }

  const tools = builtTools(outDir);
  // What each route takes and writes, as the file launcher reads it:
  // [id, title, action, intent, relevance, kinds, …, produces (index 13)].
  const fileIndex = JSON.parse(readFileSync(path.join(outDir, 'file-index.json'), 'utf8')).tools;
  const kindsOf = new Map(fileIndex.map((row) => [row[0], row[5] ?? []]));
  const producesOf = new Map(fileIndex.map((row) => [row[0], row[13] ?? []]));
  // A preset route runs its host's code, so it relies on its host's engines.
  const hostOf = new Map(
    scanTools(path.join(root, 'src', 'tools'), readCategoryIds(root))
      .tools.filter((tool) => tool.preset !== null)
      .map((tool) => [`${tool.category}/${tool.slug}`, tool.preset]),
  );
  let lazyBytes = 0;
  let heaviest = { id: '', bytes: 0 };
  for (const id of tools) {
    const [category, slug] = id.split('/');
    const page = build.toolPage(category, slug);
    const assets = [...page.entry, ...page.lazy].sort();
    const [codeCategory, codeSlug] = (hostOf.get(id) ?? id).split('/');
    const engines = offlineEngines(
      enginesOf(codeCategory, codeSlug),
      kindsOf.get(id) ?? [],
      producesOf.get(id) ?? [],
    );
    const file = path.join(outDir, category, slug, 'index.html');
    writeFileSync(file, withOfflineNote(readFileSync(file, 'utf8'), { assets, engines }));

    const bytes = page.lazy.reduce((total, url) => total + build.size(url), 0);
    lazyBytes += bytes;
    if (bytes > heaviest.bytes) heaviest = { id, bytes };
  }

  // Every page the worker saves at install must only name files that exist.
  for (const route of [...SHELL_PAGES, OFFLINE_PAGE]) {
    const assets = pageAssets(build.html(route.slice(1)));
    for (const url of [...assets.scripts, ...assets.styles, ...assets.fonts]) build.size(url);
  }

  const config = {
    build: buildId(outDir),
    offline: OFFLINE_PAGE,
    shell: SHELL_PAGES,
    misc: MISC_FILES,
    vendor: { version: vendor.version, engines: vendor.engines },
  };
  const template = readFileSync(path.join(root, 'src', 'sw', 'sw.js'), 'utf8');
  writeFileSync(path.join(outDir, 'sw.js'), renderServiceWorker(template, config));

  if (!quiet) {
    const kb = (bytes) => `${(bytes / 1024).toFixed(0)} KB`;
    console.log(
      `offline: ${tools.length} tool pages and ${staticPages.length} other pages annotated; sw.js written for build ${config.build}`,
    );
    if (tools.length > 0) {
      console.log(
        `offline: code saved on first visit beyond the page itself averages ${kb(lazyBytes / tools.length)} gzip per tool, ` +
          `most for ${heaviest.id} (${kb(heaviest.bytes)})`,
      );
    }
    console.log(
      `offline: engines ${Object.keys(vendor.engines).join(', ')} (${(vendor.bytes / 1024 / 1024).toFixed(0)} MB) are saved only when a tool first uses them`,
    );
  }
  return { config, tools: tools.length, pages: staticPages.length };
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);

if (isMain) {
  const args = process.argv.slice(2);
  const dirIndex = args.indexOf('--dir');
  const outDir = path.resolve(ROOT, dirIndex > -1 ? args[dirIndex + 1] : 'out');
  if (!existsSync(path.join(outDir, 'index.html'))) {
    console.error('offline: out/index.html not found. Run "next build" first.');
    process.exit(1);
  }
  try {
    buildOffline({ outDir, quiet: args.includes('--quiet') });
  } catch (error) {
    console.error(`offline: ${error instanceof Error ? error.message : error}`);
    process.exit(1);
  }
}
