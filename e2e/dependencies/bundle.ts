import { readdirSync } from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import { build, createLogger, type Rolldown } from 'vite';

/*
 * The dependency checks in this folder, bundled for a browser.
 *
 * Each `<name>.check.ts` file imports one library the way docs/DEPENDENCIES.md
 * tells a tool to (lazily, with `await import()`) and makes a real call. It
 * exports `runsIn` (where it can run: a DOM-free check also runs under Vitest in
 * Node), `expected`, and a default async function whose result must equal it.
 *
 * Vite bundles them with the browser's export conditions. Next.js gives the
 * browser its own copies of several Node modules; Vite gives only the one these
 * libraries are allowed to rely on, Next.js's copy of `buffer`, and replaces
 * every other Node module with nothing. A library that reaches for one is
 * reported here instead of failing on a visitor's phone.
 */

export const CHECKS_DIR = import.meta.dirname;
const ROOT = path.resolve(CHECKS_DIR, '..', '..');
const NEXT_BUFFER = createRequire(path.join(ROOT, 'package.json')).resolve(
  'next/dist/compiled/buffer',
);

export function checkNames(): string[] {
  return readdirSync(CHECKS_DIR)
    .filter((file) => file.endsWith('.check.ts'))
    .map((file) => file.slice(0, -'.check.ts'.length))
    .sort();
}

export type Bundle = {
  /** Every output file by its path relative to the bundle's root. */
  files: Map<string, string | Uint8Array>;
  /** What would break in a browser: a Node built-in replaced by nothing, or eval. */
  problems: string[];
};

export async function bundleChecks(): Promise<Bundle> {
  const logger = createLogger('warn', { allowClearScreen: false });
  const problems: string[] = [];
  const warn = logger.warn;
  logger.warn = (message, options) => {
    if (/externalized for browser compatibility/.test(message)) problems.push(message);
    else warn(message, options);
  };

  const output = await build({
    configFile: false,
    root: ROOT,
    customLogger: logger,
    resolve: {
      alias: [
        { find: /^(node:)?buffer\/?$/, replacement: NEXT_BUFFER },
        // A check may go through the site's own helper, as a tool would
        // (the engines in @/lib/vendor).
        { find: /^@\//, replacement: `${path.join(ROOT, 'src')}/` },
      ],
    },
    // The site's workers are modules (new Worker(…, { type: 'module' })),
    // found beside the check that starts them wherever the page serves it.
    worker: { format: 'es' },
    base: './',
    logLevel: 'warn',
    define: {
      'process.env.NODE_ENV': JSON.stringify('production'),
      // Next.js's `buffer` reads it as it loads; Next.js's bundler gives it a
      // value, as this does.
      __dirname: JSON.stringify('/'),
    },
    build: {
      write: false,
      minify: true,
      target: 'es2022',
      reportCompressedSize: false,
      lib: {
        entry: Object.fromEntries(
          checkNames().map((name) => [name, path.join(CHECKS_DIR, `${name}.check.ts`)]),
        ),
        formats: ['es'],
      },
      rolldownOptions: {
        onwarn(warning, handle) {
          // Libraries that ship CommonJS beside their modules trip these;
          // neither changes what runs.
          if (warning.code === 'EVAL') problems.push(warning.message);
          else if (!['MODULE_LEVEL_DIRECTIVE', 'EMPTY_IMPORT_META'].includes(warning.code ?? ''))
            handle(warning);
        },
      },
    },
  });

  const results = (Array.isArray(output) ? output : [output]) as Rolldown.RolldownOutput[];
  const files = new Map<string, string | Uint8Array>();
  for (const result of results) {
    for (const item of result.output) {
      files.set(item.fileName, item.type === 'chunk' ? item.code : item.source);
    }
  }
  return { files, problems };
}
