#!/usr/bin/env node
/**
 * Checks for one tool, so nobody needs the whole suite while iterating.
 *
 *   pnpm test:tool <category>/<slug>   its unit tests and the validation of its meta.ts
 *   pnpm e2e:tool  <category>/<slug>   builds, then its browser tests:
 *                                        the smoke test of its page in every project
 *                                        (Chromium desktop and phone, WebKit desktop
 *                                        and iPhone, Firefox), the reload-offline
 *                                        check, and its own tool.e2e.ts if it has one
 *
 *   pnpm e2e:tool <id> --no-build      reuse the existing out/
 *   pnpm e2e:tool <id> --chromium      only the Chromium projects
 *
 * For a preset, the unit tests run are its host's: a preset has no code. The
 * tests of every engine the tool uses (and the engines those use) run too.
 * Anything after the id is passed on to Vitest or Playwright.
 */
import { spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { generate, readCategoryIds, scanTools } from './generate-registry.mjs';
import { engineClosure, enginesImportedBy } from './lib/engine-imports.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const TOOL_ID = /^[a-z]+\/[a-z0-9]+(?:-[a-z0-9]+)*$/;

export const CHROMIUM_PROJECTS = ['desktop-light', 'phone-dark'];
export const OTHER_BROWSER_PROJECTS = ['webkit-desktop', 'webkit-iphone', 'firefox-desktop'];

/** The tool with this id, or an Error saying what is wrong with the id. */
export function findTool(id, tools) {
  if (!id || !TOOL_ID.test(id)) {
    return new Error(`"${id ?? ''}" is not a tool id. Write it as <category>/<slug>.`);
  }
  const tool = tools.find((entry) => `${entry.category}/${entry.slug}` === id);
  if (!tool) return new Error(`There is no tool at src/tools/${id}/.`);
  return tool;
}

/**
 * The engine families code in `folder` depends on, directly or through
 * another engine, sorted.
 */
export function enginesUsedBy(folder, root = ROOT) {
  return engineClosure(enginesImportedBy(folder), (family) =>
    enginesImportedBy(path.join(root, 'src', 'engines', family)),
  );
}

/** What `pnpm test:tool` hands to Vitest. `engines` are the families the tool uses. */
export function unitTestArgs(tool, extra = [], engines = []) {
  const id = `${tool.category}/${tool.slug}`;
  // A preset's behaviour is its host's code, so that is what gets tested.
  const folders = tool.preset ? [`src/tools/${tool.preset}/`] : [`src/tools/${id}/`];
  // A change to an engine can break the tool, so the engine's own tests run too.
  const engineFolders = engines.map((family) => `src/engines/${family}/`);
  return ['run', ...folders, ...engineFolders, 'src/site/registry.test.ts', ...extra];
}

/**
 * The Playwright runs for `pnpm e2e:tool`, as argument lists: the page's smoke
 * and offline tests chosen by title, then the tool's own spec chosen by file.
 */
export function browserTestRuns(tool, { chromiumOnly = false, hasOwnSpec = false, extra = [] }) {
  const id = `${tool.category}/${tool.slug}`;
  const projects = chromiumOnly
    ? CHROMIUM_PROJECTS
    : [...CHROMIUM_PROJECTS, ...OTHER_BROWSER_PROJECTS];
  const flags = (names) => names.map((name) => `--project=${name}`);
  // Titles are "tool <id> loads cleanly" and "tool <id> reloads offline".
  const title = `tool ${id.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')} `;
  const runs = [
    [
      'test',
      'e2e/smoke.spec.ts',
      'e2e/offline-all.spec.ts',
      '--grep',
      title,
      ...flags([...projects, 'offline-all']),
      ...extra,
    ],
  ];
  if (hasOwnSpec) {
    runs.push(['test', `src/tools/${id}/tool.e2e.ts`, ...flags(projects), ...extra]);
  }
  return runs;
}

function run(command, args) {
  const result = spawnSync(command, args, { cwd: ROOT, stdio: 'inherit' });
  if (result.status !== 0) process.exit(result.status ?? 1);
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);

if (isMain) {
  const [mode, id, ...rest] = process.argv.slice(2);
  const usage = 'usage: pnpm test:tool <category>/<slug>   |   pnpm e2e:tool <category>/<slug>';
  if (mode !== 'unit' && mode !== 'e2e') {
    console.error(usage);
    process.exit(1);
  }

  try {
    generate();
  } catch (error) {
    console.error(error instanceof Error ? error.message : error);
    process.exit(1);
  }
  const { tools } = scanTools(path.join(ROOT, 'src', 'tools'), readCategoryIds());
  const tool = findTool(id, tools);
  if (tool instanceof Error) {
    console.error(`${tool.message}\n${usage}`);
    process.exit(1);
  }

  const bin = (name) => path.join(ROOT, 'node_modules', '.bin', name);
  const own = new Set(['--no-build', '--chromium']);
  const extra = rest.filter((arg) => !own.has(arg));

  if (mode === 'unit') {
    const code = path.join(ROOT, 'src', 'tools', tool.preset ?? id);
    run(bin('vitest'), unitTestArgs(tool, extra, enginesUsedBy(code)));
  } else {
    if (!rest.includes('--no-build')) run('pnpm', ['build']);
    const hasOwnSpec = existsSync(path.join(ROOT, 'src', 'tools', id, 'tool.e2e.ts'));
    for (const args of browserTestRuns(tool, {
      chromiumOnly: rest.includes('--chromium'),
      hasOwnSpec,
      extra,
    })) {
      run(bin('playwright'), args);
    }
  }
}
