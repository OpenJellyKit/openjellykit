#!/usr/bin/env node
/**
 * `pnpm guard:tool-branch`: fails when the current branch touches anything
 * outside the tool folders it is allowed to touch.
 *
 *   pnpm guard:tool-branch                       any new src/tools/<category>/<slug>/
 *   pnpm guard:tool-branch --allow text          only new src/tools/text/<slug>/
 *   pnpm guard:tool-branch --allow pdf,image     two categories
 *   pnpm guard:tool-branch --engine pdf-pages    also src/engines/pdf-pages/
 *   pnpm guard:tool-branch --base origin/main    compare against another base
 *   pnpm guard:tool-branch --edit text/x         also allow changes to the existing tool text/x
 *                                                (--tool text/x means the same)
 *
 * It looks at every commit on the branch since it left the base, and at
 * staged, unstaged and untracked changes in the working tree, so it gives the
 * same answer before and after committing.
 *
 * A tool PR adds new tool folders. Changing or deleting an existing tool is
 * refused unless that tool is named with --edit (or --tool), and so is any
 * symbolic link, which could make a tool folder depend on files outside it.
 *
 * Why it exists: keeping tool PRs inside their own folders lets them merge
 * cleanly without conflicting on shared files.
 */
import { spawnSync } from 'node:child_process';
import { lstatSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { readCategoryIds } from './generate-registry.mjs';

const SLUG = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

/**
 * Sorts changed paths into allowed and offending.
 * A path is allowed when it is src/tools/<category>/<slug>/<file…>, the
 * category is one of `allowed`, the path is not in `symlinks`, and the tool is
 * not in `existing` (tools present where the branch left the base) unless it
 * is also in `editable`; or when it is src/engines/<family>/<file…>, the
 * family is one of `engines` and the path is not in `symlinks`. Engines are
 * shared, so a branch may only touch the ones it was given: by default, none.
 * `reasons` says why each offending path failed.
 */
export function checkPaths(
  paths,
  { allowed, engines = [], existing = [], editable = [], symlinks = [], submodules = [] },
) {
  const offending = [];
  const reasons = {};
  const tools = new Set();
  const existingTools = new Set(existing);
  const links = new Set(symlinks);
  const gitlinks = new Set(submodules);
  for (const file of [...new Set(paths)].sort()) {
    const parts = file.split('/');
    const [src, area, category, slug] = parts;
    const tool = `${category}/${slug}`;
    const inside =
      src === 'src' &&
      area === 'tools' &&
      allowed.includes(category ?? '') &&
      SLUG.test(slug ?? '') &&
      parts.length >= 5;
    const inEngine =
      src === 'src' && area === 'engines' && engines.includes(category ?? '') && parts.length >= 4;
    let reason = '';
    if (!inside && !inEngine) reason = 'outside the allowed tool folders and engines';
    else if (links.has(file)) reason = 'a symbolic link';
    else if (gitlinks.has(file)) reason = 'a submodule';
    else if (inside && existingTools.has(tool) && !editable.includes(tool)) {
      reason = `changes ${tool}, a tool that already exists on the base`;
    }
    if (reason) {
      offending.push(file);
      reasons[file] = reason;
    } else if (inside) {
      tools.add(tool);
    }
  }
  return { offending, reasons, tools: [...tools].sort() };
}

export function parseArgs(argv, categories) {
  const options = { base: 'main', allow: [], engines: [], edit: [], help: false };
  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index];
    const [name, inline] = arg.split('=');
    // A following flag is never taken as a value, so `--allow --base x` fails
    // instead of reading "--base" as the category.
    const value = () => {
      if (inline !== undefined) return inline;
      const next = argv[index + 1];
      if (next === undefined || next.startsWith('-')) return '';
      index += 1;
      return next;
    };
    // An empty list would mean "no restriction", so a missing value (for
    // example an unset $CATEGORY) is an error rather than a wider check.
    const list = (what) => {
      const items = value()
        .split(',')
        .map((item) => item.trim())
        .filter(Boolean);
      if (items.length === 0) throw new Error(`${name} needs ${what}`);
      return items;
    };
    if (name === '--base') options.base = value();
    else if (name === '--allow') options.allow.push(...list('a category'));
    else if (name === '--engine') options.engines.push(...list('an engine family'));
    else if (name === '--edit' || name === '--tool') {
      options.edit.push(...list('a <category>/<slug>'));
    } else if (name === '--help' || name === '-h') options.help = true;
    else throw new Error(`unknown argument "${arg}"`);
  }
  if (!options.base) throw new Error('--base needs a branch or commit');
  for (const category of options.allow) {
    if (!categories.includes(category)) {
      throw new Error(`"${category}" is not a category. Choose from: ${categories.join(', ')}`);
    }
  }
  for (const family of options.engines) {
    if (!SLUG.test(family)) throw new Error(`"${family}" is not an engine family name`);
  }
  for (const tool of options.edit) {
    const [category, slug, ...rest] = tool.split('/');
    if (!categories.includes(category ?? '') || !SLUG.test(slug ?? '') || rest.length > 0) {
      throw new Error(
        `--edit and --tool take <category>/<slug>, such as text/case-converter, not "${tool}"`,
      );
    }
  }
  return options;
}

function git(cwd, args) {
  const result = spawnSync('git', args, { cwd, encoding: 'utf8' });
  if (result.status !== 0) {
    throw new Error(`git ${args.join(' ')} failed: ${(result.stderr || result.stdout).trim()}`);
  }
  return result.stdout;
}

function refExists(cwd, ref) {
  return (
    spawnSync('git', ['rev-parse', '--verify', '--quiet', `${ref}^{commit}`], { cwd }).status === 0
  );
}

function isAncestor(cwd, ancestor, descendant) {
  return (
    spawnSync('git', ['merge-base', '--is-ancestor', ancestor, descendant], { cwd }).status === 0
  );
}

/**
 * Where the branch left `base`. Both `origin/<base>` and `base` are
 * considered and the later branch point wins: a local `main` that `git fetch`
 * did not move would otherwise count every upstream commit since then as the
 * branch's own. A fresh clone or a CI checkout may only have one of the two.
 */
export function resolveBase(cwd, base) {
  const candidates = [base.startsWith('origin/') ? '' : `origin/${base}`, base].filter(
    (ref) => ref && refExists(cwd, ref),
  );
  if (candidates.length === 0) {
    throw new Error(`base "${base}" does not exist here. Fetch it, or pass --base <ref>.`);
  }
  let best;
  for (const ref of candidates) {
    const mergeBase = git(cwd, ['merge-base', ref, 'HEAD']).trim();
    if (!best || (mergeBase !== best.mergeBase && isAncestor(cwd, best.mergeBase, mergeBase))) {
      best = { ref, mergeBase };
    }
  }
  return best;
}

/**
 * Reads `git diff --raw -z --no-renames`: the changed paths, and those whose
 * new mode is a symbolic link (120000) or a submodule (160000), whose code
 * comes from outside the repository and past the licence gate.
 */
function parseRaw(output) {
  const fields = output.split('\0');
  const paths = [];
  const symlinks = [];
  const submodules = [];
  for (let index = 0; index + 1 < fields.length; index += 2) {
    const meta = fields[index];
    const file = fields[index + 1];
    if (!meta || !file) continue;
    paths.push(file);
    const mode = meta.split(' ')[1];
    if (mode === '120000') symlinks.push(file);
    if (mode === '160000') submodules.push(file);
  }
  return { paths, symlinks, submodules };
}

/** Every path the branch changes relative to where it left `base`. */
export function changedPaths(cwd, base) {
  const { ref, mergeBase } = resolveBase(cwd, base);
  const lines = (output) => output.split('\0').filter(Boolean);
  // --no-renames lists a moved file as a deletion and an addition, so both
  // ends of a rename are checked.
  const committed = parseRaw(git(cwd, ['diff', '--raw', '--no-renames', '-z', mergeBase, 'HEAD']));
  const working = parseRaw(git(cwd, ['diff', '--raw', '--no-renames', '-z', 'HEAD']));
  const untracked = lines(git(cwd, ['ls-files', '--others', '--exclude-standard', '-z']));
  const untrackedLinks = untracked.filter((file) => {
    try {
      return lstatSync(path.join(cwd, file)).isSymbolicLink();
    } catch {
      return false;
    }
  });
  const existing = new Set();
  const atBase = lines(
    git(cwd, ['ls-tree', '-r', '--name-only', '-z', mergeBase, '--', 'src/tools']),
  );
  for (const file of atBase) {
    const parts = file.split('/');
    if (parts.length >= 5) existing.add(`${parts[2]}/${parts[3]}`);
  }
  return {
    ref,
    mergeBase,
    committed: committed.paths,
    uncommitted: [...new Set([...working.paths, ...untracked])],
    symlinks: [...new Set([...committed.symlinks, ...working.symlinks, ...untrackedLinks])],
    submodules: [...new Set([...committed.submodules, ...working.submodules])],
    existing: [...existing].sort(),
  };
}

export function run(argv, cwd = process.cwd()) {
  const root = git(cwd, ['rev-parse', '--show-toplevel']).trim();
  const categories = readCategoryIds(root);
  const options = parseArgs(argv, categories);
  const allowed = options.allow.length > 0 ? options.allow : categories;
  const changes = changedPaths(root, options.base);
  const result = checkPaths([...changes.committed, ...changes.uncommitted], {
    allowed,
    engines: options.engines,
    existing: changes.existing,
    editable: options.edit,
    symlinks: changes.symlinks,
    submodules: changes.submodules,
  });
  const existingTouched = [
    ...new Set(
      result.offending
        .filter((file) => file.startsWith('src/tools/'))
        .map((file) => file.split('/').slice(2, 4).join('/'))
        .filter((id) => changes.existing.includes(id)),
    ),
  ].sort();
  return {
    ...result,
    ...changes,
    allowed,
    engines: options.engines,
    givenTools: options.edit,
    existingTouched,
    restricted: options.allow.length > 0,
  };
}

const USAGE =
  'usage: pnpm guard:tool-branch [--base main] [--allow <category>[,<category>]] [--engine <family>[,<family>]] [--edit|--tool <category>/<slug>[,…]]';
const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);

if (isMain) {
  if (process.argv.includes('--help') || process.argv.includes('-h')) {
    console.log(USAGE);
    process.exit(0);
  }
  let outcome;
  try {
    outcome = run(process.argv.slice(2));
  } catch (error) {
    console.error(`guard:tool-branch: ${error instanceof Error ? error.message : error}`);
    console.error(USAGE);
    process.exit(2);
  }

  const where = [
    ...(outcome.restricted
      ? outcome.allowed.map((category) => `src/tools/${category}/<slug>/`)
      : ['src/tools/<category>/<slug>/']),
    ...outcome.engines.map((family) => `src/engines/${family}/`),
    ...outcome.givenTools.map((id) => `src/tools/${id}/`),
  ].join(', ');
  const total = new Set([...outcome.committed, ...outcome.uncommitted]).size;

  if (outcome.offending.length > 0) {
    const uncommitted = new Set(outcome.uncommitted);
    console.error(
      `guard:tool-branch: ${outcome.offending.length} of ${total} changed file(s) are not allowed (allowed: new tool folders in ${where})`,
    );
    for (const file of outcome.offending) {
      console.error(
        `  ${file}${uncommitted.has(file) ? '  (not committed)' : ''}: ${outcome.reasons[file]}`,
      );
    }
    if (outcome.existingTouched.length > 0) {
      console.error(
        `\n${outcome.existingTouched.join(', ')} existed before this branch. A tool PR should not change another tool's folder (including a preset's host) unless explicitly intended: pass --edit <id> or make that change in a separate PR.`,
      );
    }
    console.error(
      `\nCompared with ${outcome.ref} at ${outcome.mergeBase.slice(0, 9)}. A tool PR may only add its own new tool folders,\n` +
        'and change any engine named with --engine, with no symbolic links or submodules. To change an existing tool on purpose,\n' +
        'name it with --edit <category>/<slug> (or --tool).\n' +
        'For shared code changes, open a separate issue or PR: see "When the kit is not enough" in docs/ADDING_A_TOOL.md.',
    );
    process.exit(1);
  }

  console.log(
    total === 0
      ? `guard:tool-branch: no changes compared with ${outcome.ref}.`
      : `guard:tool-branch: ${total} changed file(s), all inside ${where} (${outcome.tools.join(', ')})`,
  );
}
