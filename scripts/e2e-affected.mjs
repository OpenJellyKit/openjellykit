#!/usr/bin/env node
/**
 * The browser suites for what a change can affect, instead of every route.
 *
 *   pnpm e2e:affected [--base <ref>]   builds, works out from `git diff <ref>`
 *                                      (default origin/main; committed, staged,
 *                                      unstaged and new files all count) which
 *                                      routes the change can affect, says what it
 *                                      decided, then runs in one Playwright run:
 *                                        the smoke test of those routes in all five
 *                                        browser projects, their reload-offline
 *                                        check and their own tool.e2e.ts;
 *                                        the site's own pages in every project;
 *                                        the site-level specs in Chromium, as
 *                                        `pnpm e2e:only` runs them.
 *                                      When the change reaches shared code it runs
 *                                      the full suites instead (e2e:only,
 *                                      e2e:offline and e2e:browsers) and says why.
 *
 *   --no-build          reuse the existing out/ (it must be a build of this tree)
 *   --plan              only say what would run; with --out <file>, write the
 *                       selection there (CI does this, and hands the file to the
 *                       browser jobs through E2E_SELECTION)
 *   --full <reason>     choose the full sweep regardless of the diff
 *   --changed <path>    treat <path> as changed instead of reading git; repeat it
 *                       for several ("what would a change to this reach?")
 *
 * Anything else is passed on to Playwright (for example --workers=3).
 * The selection rules are in scripts/lib/affected.mjs.
 */
import { spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { readCategoryIds, scanTools } from './generate-registry.mjs';
import { describeSelection, selectAffected } from './lib/affected.mjs';
import { enginesImportedBy, enginesNamedIn } from './lib/engine-imports.mjs';
import { CROSS_ENGINE_SPECS, SELECTION_ENV } from './lib/e2e-selection.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

/** Every Playwright project of the three full suites: e2e:only, e2e:offline and e2e:browsers. */
export const ALL_PROJECTS = [
  'desktop-light',
  'phone-dark',
  'offline',
  'offline-all',
  'webkit-desktop',
  'webkit-iphone',
  'firefox-desktop',
];

function git(args) {
  const result = spawnSync('git', args, { cwd: ROOT, encoding: 'utf8', maxBuffer: 64 << 20 });
  if (result.status !== 0) {
    throw new Error(`git ${args.join(' ')} failed: ${(result.stderr || '').trim()}`);
  }
  return result.stdout;
}

/**
 * The paths changed since the merge base of `base` and HEAD, including work not
 * yet committed and new files. Renames are listed as their old and new paths.
 */
export function changedFiles(base) {
  const mergeBase = git(['merge-base', base, 'HEAD']).trim();
  const tracked = git(['diff', '--name-only', '--no-renames', '-z', mergeBase, '--']);
  const untracked = git(['ls-files', '--others', '--exclude-standard', '-z']);
  return [...new Set(`${tracked}${untracked}`.split('\0').filter(Boolean))].sort();
}

/** Engines imported by code outside src/tools and src/engines (and outside generated output). */
function sharedEngines(root) {
  const src = path.join(root, 'src');
  const found = new Set();
  for (const entry of readdirSync(src, { withFileTypes: true })) {
    if (['tools', 'engines', 'generated'].includes(entry.name)) continue;
    const where = path.join(src, entry.name);
    const families = entry.isDirectory()
      ? enginesImportedBy(where)
      : enginesNamedIn(readFileSync(where, 'utf8'));
    for (const family of families) found.add(family);
  }
  return [...found];
}

/**
 * Tool id → the tool pages whose built HTML links to it, from out/. Null when
 * there is no build.
 */
function linkedFrom(root, tools) {
  const out = path.join(root, 'out');
  if (!existsSync(path.join(out, 'search-index.json'))) return null;
  const links = {};
  for (const { id } of tools) {
    const page = path.join(out, id, 'index.html');
    if (!existsSync(page)) continue;
    const html = readFileSync(page, 'utf8');
    for (const match of html.matchAll(/href="\/([a-z]+\/[a-z0-9-]+)\/"/g)) {
      const target = match[1];
      if (target === id) continue;
      (links[target] ??= new Set()).add(id);
    }
  }
  return Object.fromEntries(Object.entries(links).map(([id, pages]) => [id, [...pages].sort()]));
}

/** Reads the tree into what selectAffected needs. */
export function describeTree(root, changed) {
  const { tools: scanned, errors } = scanTools(
    path.join(root, 'src', 'tools'),
    readCategoryIds(root),
  );
  const tools = scanned.map((tool) => ({
    id: `${tool.category}/${tool.slug}`,
    preset: tool.preset,
  }));
  const toolEngines = {};
  for (const tool of tools) {
    if (!tool.preset)
      toolEngines[tool.id] = enginesImportedBy(path.join(root, 'src', 'tools', tool.id));
  }
  const engineEngines = {};
  for (const entry of readdirSync(path.join(root, 'src', 'engines'), { withFileTypes: true })) {
    if (!entry.isDirectory()) continue;
    engineEngines[entry.name] = enginesImportedBy(path.join(root, 'src', 'engines', entry.name));
  }
  // Only a tool that is gone needs to know who named it.
  const ids = new Set(tools.map((tool) => tool.id));
  const gone = [
    ...new Set(
      changed
        .map((file) => /^src\/tools\/([a-z]+\/[a-z0-9-]+)\//.exec(file)?.[1])
        .filter((id) => id && !ids.has(id)),
    ),
  ];
  const namedBy = {};
  if (gone.length > 0) {
    for (const tool of tools) {
      const meta = path.join(root, 'src', 'tools', tool.id, 'meta.ts');
      const source = existsSync(meta) ? readFileSync(meta, 'utf8') : '';
      for (const id of gone) {
        if (source.includes(`'${id}'`) || source.includes(`"${id}"`)) {
          (namedBy[id] ??= []).push(tool.id);
        }
      }
    }
  }
  return {
    errors,
    tools,
    toolEngines,
    engineEngines,
    sharedEngines: sharedEngines(root),
    linkedFrom: linkedFrom(root, tools),
    namedBy,
    withOwnSpec: tools
      .filter((tool) => existsSync(path.join(root, 'src', 'tools', tool.id, 'tool.e2e.ts')))
      .map((tool) => tool.id),
    crossEngineSpecs: CROSS_ENGINE_SPECS.map((file) => ({
      file,
      text: readFileSync(path.join(root, file), 'utf8'),
    })),
  };
}

/** The selection for this checkout against `base`, falling back to the full sweep on any doubt. */
export function selectionFor(base, root = ROOT, given = []) {
  let changed = given;
  if (given.length === 0) {
    try {
      changed = changedFiles(base);
    } catch (error) {
      return fullSelection(`cannot compare with ${base}: ${error.message}`);
    }
  }
  const tree = describeTree(root, changed);
  if (tree.errors.length > 0) {
    return fullSelection(`the tool registry has errors (${tree.errors[0]})`, changed.length);
  }
  return { version: 1, base, ...selectAffected({ changed, ...tree }) };
}

export function fullSelection(reason, changed = 0) {
  return {
    version: 1,
    full: true,
    reasons: [reason],
    changed,
    ignored: [],
    tools: [],
    toolSpecs: [],
    crossEngineSpecs: [],
  };
}

/** Splits the command line into this script's options and Playwright's. */
export function parseArgs(argv) {
  const options = {
    base: 'origin/main',
    build: true,
    plan: false,
    out: null,
    full: null,
    changed: [],
  };
  const rest = [];
  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index];
    const value = () => {
      const next = argv[index + 1];
      if (next === undefined || next.startsWith('--')) throw new Error(`${arg} needs a value`);
      index += 1;
      return next;
    };
    if (arg === '--base') options.base = value();
    else if (arg === '--out') options.out = value();
    else if (arg === '--full') options.full = value();
    else if (arg === '--changed') options.changed.push(value());
    else if (arg === '--no-build') options.build = false;
    else if (arg === '--plan') options.plan = true;
    else rest.push(arg);
  }
  return { options, playwright: rest };
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);

if (isMain) {
  let parsed;
  try {
    parsed = parseArgs(process.argv.slice(2));
  } catch (error) {
    console.error(`e2e:affected: ${error.message}`);
    process.exit(1);
  }
  const { options, playwright } = parsed;
  const run = (command, args, env = process.env) => {
    const result = spawnSync(command, args, { cwd: ROOT, stdio: 'inherit', env });
    return result.status ?? 1;
  };

  // The build comes first: which pages show a tool's card is read from it.
  if (options.build && !options.plan) {
    const status = run('pnpm', ['build']);
    if (status !== 0) process.exit(status);
  }

  const selection = options.full
    ? fullSelection(options.full)
    : selectionFor(options.base, ROOT, options.changed);
  for (const line of describeSelection(selection)) console.log(`e2e:affected: ${line}`);
  if (options.out)
    writeFileSync(path.resolve(ROOT, options.out), `${JSON.stringify(selection, null, 2)}\n`);
  if (options.plan) process.exit(0);

  const bin = path.join(ROOT, 'node_modules', '.bin', 'playwright');
  const projects = ALL_PROJECTS.map((name) => `--project=${name}`);
  if (selection.full) {
    const env = { ...process.env };
    delete env[SELECTION_ENV];
    process.exit(run(bin, ['test', ...projects, ...playwright], env));
  }
  const dir = mkdtempSync(path.join(tmpdir(), 'e2e-affected-'));
  const file = path.join(dir, 'selection.json');
  writeFileSync(file, JSON.stringify(selection));
  const status = run(bin, ['test', ...projects, ...playwright], {
    ...process.env,
    [SELECTION_ENV]: file,
  });
  rmSync(dir, { recursive: true, force: true });
  process.exit(status);
}
