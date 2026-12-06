import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import type { FullConfig } from '@playwright/test';
import { readSelection, SELECTION_ENV } from '../scripts/lib/e2e-selection.mjs';

/*
 * Runs once, after the web server is up and before any test. It proves that
 * the server the suite is about to test is serving this checkout's out/, by
 * comparing a file that differs in every build. A test that passes against
 * another checkout's build is worse than a test that fails, so a mismatch
 * stops the run.
 */
export default async function globalSetup(config: FullConfig) {
  const out = path.resolve(config.rootDir, 'out');
  const local = path.join(out, 'sw.js');
  if (!existsSync(local)) {
    throw new Error('out/sw.js not found. Run "pnpm build" first (or "pnpm e2e", which builds).');
  }
  const baseURL = config.projects[0]?.use.baseURL;
  if (!baseURL) throw new Error('The Playwright configuration has no baseURL.');

  let served: string;
  try {
    const response = await fetch(new URL('/sw.js', baseURL), { cache: 'no-store' });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    served = await response.text();
  } catch (cause) {
    throw new Error(`Could not reach the test server at ${baseURL}.`, { cause });
  }

  // A narrowed run says so at the top of its log, so nobody mistakes it for a full one.
  const selection = readSelection();
  if (selection) {
    console.log(
      `Narrowed by ${SELECTION_ENV} (pnpm e2e:affected): ${selection.tools.length} tool routes, ` +
        `${selection.toolSpecs.length} tool.e2e.ts files, the site's own pages and the site-level specs.`,
    );
  }

  if (served !== readFileSync(local, 'utf8')) {
    throw new Error(
      `The server at ${baseURL} is not serving this checkout's out/: its build differs from ` +
        `the one on disk. Another checkout may be using this port, or out/ was rebuilt while a ` +
        `server kept running. Stop that server, or set E2E_PORT to a free port, and run again.`,
    );
  }
}
