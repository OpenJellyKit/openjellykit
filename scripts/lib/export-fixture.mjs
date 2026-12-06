/**
 * Test fixtures: a miniature static export shaped like the bundler's real
 * output, for the tests of the build-output reader, the page-weight budget
 * and the offline build step.
 */
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';

const temporary = [];

/** Removes every folder made by `tree`. Call it from afterEach. */
export function cleanUp() {
  for (const dir of temporary.splice(0)) rmSync(dir, { recursive: true, force: true });
}

/** Writes `{ path: content }` into a new temporary folder and returns it. */
export function tree(layout) {
  const root = mkdtempSync(path.join(tmpdir(), 'build-'));
  temporary.push(root);
  for (const [file, content] of Object.entries(layout)) {
    mkdirSync(path.dirname(path.join(root, file)), { recursive: true });
    writeFileSync(path.join(root, file), content);
  }
  return root;
}

export const chunk = (name) => `_next/static/chunks/${name}`;
export const script = (name, attrs = 'async=""') =>
  `<script src="/${chunk(name)}" ${attrs}></script>`;
export const page = (body, scripts) =>
  `<!DOCTYPE html><html><head><link rel="stylesheet" href="/${chunk('app.css')}"/>` +
  `<link rel="preload" href="/_next/static/media/font.woff2" as="font"/></head>` +
  `<body>${body}${scripts.join('')}${script('polyfills.js', 'noModule=""')}</body></html>`;

/**
 * A miniature export shaped like the bundler's real output: a category host
 * chunk mapping slugs to loaders, loaders naming entry chunks, and entry
 * chunks naming a library and a worker that load later.
 */
export function exportTree(extra = {}) {
  const shared = ['framework.js', 'layout.js'];
  const toolScripts = [...shared, 'host-pdf.js'];
  return tree({
    'index.html': page(
      'home',
      [...shared, 'home.js'].map((name) => script(name)),
    ),
    'pdf/index.html': page(
      'pdf',
      shared.map((name) => script(name)),
    ),
    'about/index.html': page(
      'about',
      shared.map((name) => script(name)),
    ),
    'favorites/index.html': page(
      'favorites',
      shared.map((name) => script(name)),
    ),
    'recent/index.html': page(
      'recent',
      shared.map((name) => script(name)),
    ),
    'offline/index.html': page(
      'offline',
      shared.map((name) => script(name)),
    ),
    'pdf/merge-pdf/index.html': page(
      'merge',
      toolScripts.map((name) => script(name)),
    ),
    'pdf/base64/index.html': page(
      'base64',
      toolScripts.map((name) => script(name)),
    ),
    'search-index.json': JSON.stringify({
      v: 1,
      tools: [
        ['pdf/merge-pdf', 'Merge', 'd', ''],
        ['pdf/base64', 'Base', 'd', ''],
      ],
    }),
    'file-index.json': JSON.stringify({ v: 1, tools: [] }),
    'manifest.webmanifest': '{}',
    'icon.svg': '<svg/>',
    'icon-192.png': 'png',
    'icon-512.png': 'png',
    'apple-touch-icon.png': 'png',
    [chunk('app.css')]: 'body{}',
    '_next/static/media/font.woff2': 'font',
    [chunk('framework.js')]: 'f'.repeat(4000),
    // The layout can load the command palette later, on any page.
    [chunk('layout.js')]:
      'l'.repeat(1000) +
      ';5,a=>{a.v(b=>Promise.all(["static/chunks/palette.js"].map(b=>a.l(b))).then(()=>b(4)))}',
    [chunk('palette.js')]: 'palette',
    [chunk('home.js')]: 'h'.repeat(500),
    [chunk('polyfills.js')]: 'p'.repeat(9000),
    // A hyphenated slug is quoted, an identifier-like one is not.
    [chunk('host-pdf.js')]:
      '(globalThis.TURBOPACK||[]).push([0,1,a=>{let b=(0,a.i(7).f)("pdf",{"merge-pdf":()=>a.A(111),base64:()=>a.A(222)});a.s(["default",0,b])},' +
      '111,a=>{a.v(b=>Promise.all(["static/chunks/shell.js","static/chunks/merge.js"].map(b=>a.l(b))).then(()=>b(5)))},' +
      '222,a=>{a.v(b=>Promise.all(["static/chunks/shell.js","static/chunks/base64.js","static/chunks/layout.js"].map(b=>a.l(b))).then(()=>b(6)))}]);',
    [chunk('shell.js')]: 'shell;' + 's'.repeat(300),
    [chunk('merge.js')]:
      'merge;9,a=>{a.v(b=>Promise.all(["static/chunks/pdf-lib.js"].map(b=>a.l(b))).then(()=>b(8)))},' +
      '10,a=>{a.v(a.r(3).f("static/chunks/worker-boot.js",["static/chunks/worker-code.js","static/chunks/not-emitted.js"]))}',
    [chunk('base64.js')]: 'base64;',
    [chunk('pdf-lib.js')]: 'x'.repeat(2000) + '"static/chunks/pdf-lib-fonts.js"',
    [chunk('pdf-lib-fonts.js')]: 'fonts',
    [chunk('worker-boot.js')]: 'boot',
    [chunk('worker-code.js')]: 'work',
    'vendor/pdfjs/pdf.worker.min.mjs': 'worker',
    'vendor/pdfjs/cmaps/a.bcmap': 'cmap',
    ...extra,
  });
}

/** The URL of a chunk in the fixture. */
export const url = (name) => `/${chunk(name)}`;
