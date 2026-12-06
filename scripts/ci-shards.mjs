#!/usr/bin/env node
/**
 * Decides how many parallel jobs the end-to-end suites are split into, from
 * the number of tools in the build. CI calls it after `pnpm build` and feeds
 * the result to its job matrix, so the workflow needs no editing as the
 * catalogue grows from dozens of tools to hundreds.
 *
 *   node scripts/ci-shards.mjs            prints  e2e=["1/2","2/2"],  offline=[…]  and  browsers=[…]
 *   node scripts/ci-shards.mjs --tools 900   the same, for a hypothetical count
 *   node scripts/ci-shards.mjs --selection e2e-selection.json
 *        for a run narrowed by `pnpm e2e:affected`: as many jobs as the tests it
 *        will really run need, counted with `playwright test --list` (a full
 *        selection is planned from the tool count, as above)
 *
 * The sizes aim at about ten minutes of tests per job on a standard two-core
 * runner, half the jobs' twenty-minute limit, so a slow runner still finishes.
 * The pace is measured on GitHub-hosted runners (484 tools, two workers per
 * job): ~1.8 s/test in Chromium, ~1.6 s/test offline, and ~3.0 s/test in
 * WebKit and Firefox (where a smoke test takes 5 to 8 s), plus about a minute
 * per job to install. More, smaller jobs would finish sooner, but each one pays
 * that minute again.
 */
import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseSelection, SELECTION_ENV } from './lib/e2e-selection.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

/**
 * Tests per tool in each suite, counted with `playwright test --list` at 484
 * tools. Every tool is smoke-tested once per project, and about one tool in two
 * has interaction tests of its own (`tool.e2e.ts`), which run in every project
 * too; the site's pages and specs are the fixed part.
 */
const E2E_TESTS_PER_TOOL = 3; // desktop and phone smoke tests, the tool tests twice: 1,643 tests
const FIXED_E2E_TESTS = 200;
const FIXED_OFFLINE_TESTS = 20; // every tool route, and the other pages: 503 tests
const BROWSER_TESTS_PER_TOOL = 4.5; // three engines, smoke and tool tests each: 2,286 tests
const FIXED_BROWSER_TESTS = 150;

/** About nine minutes each at the paces above; offline runs slower as the catalogue grows (~4 s/test). */
const E2E_TESTS_PER_SHARD = 300;
const OFFLINE_TESTS_PER_SHARD = 140;
const BROWSER_TESTS_PER_SHARD = 180;
/** Enough for every suite at 1,000 tools (the browser suite needs 26 then). */
const MAX_SHARDS = 26;

function shardList(tests, perShard) {
  const count = Math.min(MAX_SHARDS, Math.max(1, Math.ceil(tests / perShard)));
  return Array.from({ length: count }, (_, index) => `${index + 1}/${count}`);
}

export function shardPlan(toolCount) {
  return {
    e2e: shardList(toolCount * E2E_TESTS_PER_TOOL + FIXED_E2E_TESTS, E2E_TESTS_PER_SHARD),
    offline: shardList(toolCount + FIXED_OFFLINE_TESTS, OFFLINE_TESTS_PER_SHARD),
    browsers: shardList(
      toolCount * BROWSER_TESTS_PER_TOOL + FIXED_BROWSER_TESTS,
      BROWSER_TESTS_PER_SHARD,
    ),
  };
}

/** The Playwright projects of each sharded suite, as the package scripts run them. */
export const SUITE_PROJECTS = {
  e2e: ['desktop-light', 'phone-dark', 'offline'],
  offline: ['offline-all'],
  browsers: ['webkit-desktop', 'webkit-iphone', 'firefox-desktop'],
};

/** The test count from the last line of `playwright test --list`. */
export function listedTests(output) {
  const match = /Total: (\d+) tests? in \d+ files?/.exec(output);
  if (!match)
    throw new Error(`playwright test --list printed no test count:\n${output.slice(-500)}`);
  return Number(match[1]);
}

/**
 * Shards for a run narrowed by `pnpm e2e:affected`, from the tests it will
 * really run, at the same number of tests per job as the full sweep.
 */
export function shardsForTests(counts) {
  return {
    e2e: shardList(counts.e2e, E2E_TESTS_PER_SHARD),
    offline: shardList(counts.offline, OFFLINE_TESTS_PER_SHARD),
    browsers: shardList(counts.browsers, BROWSER_TESTS_PER_SHARD),
  };
}

/** Counts each suite's tests under the selection in `file`, without running them. */
function countSuites(file) {
  const bin = path.join(ROOT, 'node_modules', '.bin', 'playwright');
  const counts = {};
  for (const [suite, projects] of Object.entries(SUITE_PROJECTS)) {
    const flags = projects.map((name) => `--project=${name}`);
    const result = spawnSync(bin, ['test', '--list', ...flags], {
      cwd: ROOT,
      encoding: 'utf8',
      env: { ...process.env, [SELECTION_ENV]: file },
      maxBuffer: 64 << 20,
    });
    if (result.status !== 0) {
      throw new Error(`playwright test --list failed for ${suite}:\n${result.stderr}`);
    }
    counts[suite] = listedTests(result.stdout);
  }
  return counts;
}

function builtToolCount() {
  const index = path.join(ROOT, 'out', 'search-index.json');
  if (!existsSync(index)) {
    console.error('ci-shards: out/search-index.json not found. Run "pnpm build" first.');
    process.exit(1);
  }
  return JSON.parse(readFileSync(index, 'utf8')).tools.length;
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);

if (isMain) {
  const option = (name) => {
    const at = process.argv.indexOf(name);
    return at > -1 ? process.argv[at + 1] : undefined;
  };
  const file = option('--selection');
  const selection = file
    ? parseSelection(JSON.parse(readFileSync(path.resolve(file), 'utf8')), file)
    : null;
  let plan;
  if (selection && !selection.full) {
    const counts = countSuites(path.resolve(file));
    console.error(
      `ci-shards: a narrowed run of ${counts.e2e} Chromium, ${counts.offline} offline and ${counts.browsers} WebKit and Firefox tests`,
    );
    plan = shardsForTests(counts);
  } else {
    const given = option('--tools');
    const tools = given === undefined ? builtToolCount() : Number(given);
    if (!Number.isInteger(tools) || tools < 0) {
      console.error('ci-shards: --tools needs a whole number');
      process.exit(1);
    }
    plan = shardPlan(tools);
  }
  // The format GitHub Actions reads from $GITHUB_OUTPUT.
  console.log(`e2e=${JSON.stringify(plan.e2e)}`);
  console.log(`offline=${JSON.stringify(plan.offline)}`);
  console.log(`browsers=${JSON.stringify(plan.browsers)}`);
}
