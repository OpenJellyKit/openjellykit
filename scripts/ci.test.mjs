import { existsSync, readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { load } from 'js-yaml';
import { describe, expect, it } from 'vitest';
import { listedTests, shardPlan, shardsForTests, SUITE_PROJECTS } from './ci-shards.mjs';

const ROOT = path.resolve(import.meta.dirname, '..');
const read = (file) => readFileSync(path.join(ROOT, file), 'utf8');
const workflow = load(read('.github/workflows/ci.yml'));
const packageScripts = JSON.parse(read('package.json')).scripts;

/** Every `uses:` in a list of steps. */
const usesOf = (steps) => steps.map((step) => step.uses).filter(Boolean);

function compositeActions() {
  const dir = path.join(ROOT, '.github', 'actions');
  return readdirSync(dir).map((name) => ({
    name,
    action: load(readFileSync(path.join(dir, name, 'action.yml'), 'utf8')),
  }));
}

describe('shard plan', () => {
  it('runs one job of each kind while the catalogue is empty', () => {
    expect(shardPlan(0)).toEqual({ e2e: ['1/1'], offline: ['1/1'], browsers: ['1/1'] });
  });

  it('adds jobs as tools are added, in the n/total form Playwright expects', () => {
    expect(shardPlan(30)).toEqual({ e2e: ['1/1'], offline: ['1/1'], browsers: ['1/2', '2/2'] });
    // A 484-tool catalogue where browser jobs ran out of time at six shards.
    const today = shardPlan(484);
    expect(today.e2e).toEqual(['1/6', '2/6', '3/6', '4/6', '5/6', '6/6']);
    expect(today.offline).toEqual(['1/4', '2/4', '3/4', '4/4']);
    expect(today.browsers).toHaveLength(13);
  });

  it('keeps every job near ten minutes at the measured pace, up to 850 tools', () => {
    // Seconds per test with two workers, from the slowest job of each kind in CI.
    const pace = { e2e: 1.83, offline: 4.0, browsers: 3.04 };
    // Tests per tool and fixed tests, counted with `playwright test --list` at 484 tools.
    const tests = {
      e2e: (tools) => (1643 / 484) * tools,
      offline: (tools) => tools + 19,
      browsers: (tools) => (2286 / 484) * tools,
    };
    for (const tools of [100, 300, 484, 700, 850]) {
      const plan = shardPlan(tools);
      for (const kind of /** @type {const} */ (['e2e', 'offline', 'browsers'])) {
        const minutes = (tests[kind](tools) / plan[kind].length) * (pace[kind] / 60);
        expect(minutes, `${kind} at ${tools} tools`).toBeLessThan(10);
      }
    } // The job limit is at least twice that, so a slow runner still finishes.
    for (const kind of ['e2e', 'offline', 'browsers']) {
      expect(workflow.jobs[kind]['timeout-minutes'], kind).toBeGreaterThanOrEqual(20);
    }
  });

  it('never asks for an unreasonable number of jobs', () => {
    const huge = shardPlan(50_000);
    expect(huge.e2e).toHaveLength(26);
    expect(huge.offline).toHaveLength(26);
    expect(huge.e2e.at(-1)).toBe('26/26');
    expect(huge.browsers).toHaveLength(26);
  });
});

describe('the CI workflow', () => {
  const jobs = workflow.jobs;

  it('parses, and gives every job a time limit', () => {
    expect(Object.keys(jobs).sort()).toEqual([
      'analytics',
      'browsers',
      'build',
      'check',
      'ci',
      'e2e',
      'offline',
    ]);
    for (const [name, job] of Object.entries(jobs)) {
      expect(job['runs-on'], name).toBe('ubuntu-latest');
      expect(job['timeout-minutes'], name).toBeGreaterThan(0);
      expect(job['timeout-minutes'], name).toBeLessThanOrEqual(20);
    }
  });

  it('has one final job that depends on all the others and always runs', () => {
    const others = Object.keys(jobs).filter((name) => name !== 'ci');
    expect([...jobs.ci.needs].sort()).toEqual(others.sort());
    expect(jobs.ci.if).toBe('always()');
  });

  it('shards every browser suite from what the build job computed, without failing fast', () => {
    for (const name of ['e2e', 'offline', 'browsers']) {
      expect(jobs[name].needs).toBe('build');
      expect(jobs[name].strategy['fail-fast']).toBe(false);
      expect(jobs[name].strategy.matrix.shard).toBe(
        `\${{ fromJSON(needs.build.outputs.${name}) }}`,
      );
      expect(jobs.build.outputs[name]).toBe(`\${{ steps.shards.outputs.${name} }}`);
    }
  });

  it('uploads traces from every job that runs a browser', () => {
    for (const name of ['e2e', 'offline', 'browsers', 'analytics']) {
      const upload = jobs[name].steps.find((step) =>
        step.uses?.startsWith('actions/upload-artifact@'),
      );
      expect(upload, name).toBeDefined();
      expect(upload.if, name).toBe('failure()');
      expect(upload.with.path, name).toBe('test-results/');
    }
  });

  it('installs the engines the cross-browser job tests with', () => {
    const install = jobs.browsers.steps.find(
      (step) => step.uses === './.github/actions/playwright',
    );
    expect(install.with.browsers).toBe('webkit firefox');
    const run = jobs.browsers.steps.find((step) => step.run?.includes('e2e:browsers'));
    expect(run.run).toBe('pnpm e2e:browsers --shard=${{ matrix.shard }}');
    // The script names exactly the projects the Playwright configuration defines.
    for (const project of ['webkit-desktop', 'webkit-iphone', 'firefox-desktop']) {
      expect(packageScripts['e2e:browsers']).toContain(`--project=${project}`);
      expect(read('playwright.config.ts')).toContain(`name: '${project}'`);
    }
    expect(packageScripts['e2e:install']).toBe('playwright install chromium webkit firefox');
  });

  it('only calls package scripts that exist', () => {
    const commands = [
      ...Object.values(jobs).flatMap((job) => job.steps.map((step) => step.run ?? '')),
      ...compositeActions().flatMap(({ action }) =>
        action.runs.steps.map((step) => step.run ?? ''),
      ),
    ].join('\n');
    const called = [...commands.matchAll(/pnpm (?:--silent )?([a-z][a-z0-9:-]*)/g)]
      .map((match) => match[1])
      .filter((name) => !['install', 'exec'].includes(name));
    expect(called.length).toBeGreaterThan(5);
    for (const name of called) expect(packageScripts, name).toHaveProperty(name);
  });

  it('pins every action to a version and finds every local action', () => {
    const all = [
      ...Object.values(jobs).flatMap((job) => usesOf(job.steps)),
      ...compositeActions().flatMap(({ action }) => usesOf(action.runs.steps)),
    ];
    for (const uses of all) {
      if (uses.startsWith('./')) {
        expect(existsSync(path.join(ROOT, uses, 'action.yml')), uses).toBe(true);
      } else {
        expect(uses, 'a version tag').toMatch(/^[\w.-]+\/[\w.-]+@v\d+$/);
      }
    }
    // Composite actions must declare a shell for every command they run.
    for (const { name, action } of compositeActions()) {
      expect(action.runs.using, name).toBe('composite');
      for (const step of action.runs.steps) if (step.run) expect(step.shell, name).toBe('bash');
    }
  });

  it('runs commands with pipefail, so a failure on the left of a pipe fails the step', () => {
    expect(workflow.defaults.run.shell).toBe('bash');
  });
});

describe('what the browser jobs test', () => {
  const jobs = workflow.jobs;
  const step = (job, name) => jobs[job].steps.find((entry) => entry.name === name);

  it('narrows a pull request to what it can affect, and tests everything on every other run', () => {
    const choose = step('build', 'Choose what the browser jobs test');
    expect(choose.env).toEqual({
      EVENT: '${{ github.event_name }}',
      BASE_REF: '${{ github.base_ref }}',
    });
    const lines = choose.run.split('\n').map((line) => line.trim());
    expect(lines).toContain('if [ "$EVENT" = pull_request ]; then');
    expect(lines).toContain(
      'node scripts/e2e-affected.mjs --plan --base "origin/$BASE_REF" --out e2e-selection.json | tee "$RUNNER_TEMP/selection.txt"',
    );
    expect(lines[lines.indexOf('else') + 1]).toMatch(
      /^node scripts\/e2e-affected\.mjs --plan --full ".+" --out e2e-selection\.json/,
    );
    // The comparison needs the base branch's history, and the build to read cards from.
    const checkout = jobs.build.steps.find((entry) => entry.uses?.startsWith('actions/checkout@'));
    expect(checkout.with['fetch-depth']).toBe(0);
    const order = jobs.build.steps.map((entry) => entry.name);
    expect(order.indexOf('Build static export')).toBeLessThan(
      order.indexOf('Choose what the browser jobs test'),
    );
  });

  it('writes temporary build logs outside the working tree so e2e:affected does not treat them as shared changes', () => {
    const chooseIndex = jobs.build.steps.findIndex(
      (entry) => entry.name === 'Choose what the browser jobs test',
    );
    const earlier = jobs.build.steps.slice(0, chooseIndex + 1);
    const tees = earlier.flatMap((entry) =>
      [...(entry.run ?? '').matchAll(/\btee(?:\s+-a)?\s+("[^"]+"|\S+)/g)].map((m) => m[1]),
    );
    expect(tees.length).toBeGreaterThan(0);
    for (const target of tees) {
      expect(target, `tee target ${target} must be outside the checkout`).toMatch(
        /^"?\$RUNNER_TEMP\//,
      );
    }
  });

  it('sizes the shards from the selection, and hands the selection to every browser job', () => {
    const shards = step('build', 'Decide how many shards to run');
    expect(shards.run).toBe(
      'node scripts/ci-shards.mjs --selection e2e-selection.json | tee -a "$GITHUB_OUTPUT"',
    );
    const upload = step('build', 'Upload the selection');
    expect(upload.with).toMatchObject({
      name: 'e2e-selection',
      path: 'e2e-selection.json',
      'if-no-files-found': 'error',
    });
    const site = load(read('.github/actions/site/action.yml'));
    const download = site.runs.steps.find((entry) => entry.with?.name === 'e2e-selection');
    expect(download.with.path).toBe('.');
    for (const name of ['e2e', 'offline', 'browsers']) {
      expect(jobs[name].env.E2E_SELECTION, name).toBe('e2e-selection.json');
      expect(usesOf(jobs[name].steps), name).toContain('./.github/actions/site');
    }
    // The suites themselves are the ones a full run uses.
    expect(step('browsers', 'Every route and tool test in WebKit and Firefox').run).toBe(
      'pnpm e2e:browsers --shard=${{ matrix.shard }}',
    );
  });

  it('can be called by the nightly sweep', () => {
    expect(workflow.on).toHaveProperty('workflow_call');
    expect(workflow.on.push.branches).toEqual(['main']);
  });

  it('raises the Node V8 heap ceiling for builds and typecheck on ubuntu-latest', () => {
    expect(workflow.env.NODE_OPTIONS).toMatch(/--max-old-space-size=6144\b/);
  });
});

describe('the nightly full sweep', () => {
  const nightly = load(read('.github/workflows/nightly.yml'));

  it('runs the CI workflow on a schedule, only when enabled via repository variable', () => {
    expect(nightly.on.schedule).toHaveLength(1);
    expect(nightly.on.schedule[0].cron).toMatch(/^\d+ \d+ \* \* \*$/);
    expect(Object.keys(nightly.jobs)).toEqual(['sweep']);
    const sweep = nightly.jobs.sweep;
    expect(sweep.uses).toBe('./.github/workflows/ci.yml');
    expect(sweep.if).toBe(
      "${{ vars.NIGHTLY_FULL_SWEEP == 'true' || github.event_name == 'workflow_dispatch' }}",
    );
    expect(nightly.permissions).toEqual({ contents: 'read' });
    // A concurrency group here would share ci.yml's and wait on itself.
    expect(nightly.concurrency).toBeUndefined();
    expect(sweep.concurrency).toBeUndefined();
  });

  it('is documented in docs/ARCHITECTURE.md', () => {
    expect(read('docs/ARCHITECTURE.md')).toContain('NIGHTLY_FULL_SWEEP');
  });
});

describe('shards for a narrowed run', () => {
  it('reads the count Playwright lists', () => {
    expect(
      listedTests(
        '  [firefox-desktop] › e2e/smoke.spec.ts:1:1 › x\nTotal: 219 tests in 18 files\n',
      ),
    ).toBe(219);
    expect(listedTests('Total: 1 test in 1 file')).toBe(1);
    expect(() => listedTests('Error: No tests found')).toThrow(/no test count/);
  });

  it('starts a handful of jobs for twenty tools, at the same tests per job as a full run', () => {
    // Twenty tools and their presets: the site-level specs in Chromium and the
    // site's pages, plus their smoke, offline and own tests.
    const plan = shardsForTests({ e2e: 520, offline: 45, browsers: 260 });
    const jobs = plan.e2e.length + plan.offline.length + plan.browsers.length;
    expect(jobs).toBeLessThanOrEqual(6);
    expect(plan.offline).toEqual(['1/1']);
    expect(shardsForTests({ e2e: 0, offline: 0, browsers: 0 })).toEqual({
      e2e: ['1/1'],
      offline: ['1/1'],
      browsers: ['1/1'],
    });
    // Never more than a full run of the same size would start.
    expect(shardsForTests({ e2e: 2_000, offline: 600, browsers: 2_700 })).toEqual(shardPlan(560));
  });

  it('counts the suites the package scripts run', () => {
    for (const [suite, script] of [
      ['e2e', 'e2e:only'],
      ['offline', 'e2e:offline'],
      ['browsers', 'e2e:browsers'],
    ]) {
      const flags = [...packageScripts[script].matchAll(/--project=([a-z-]+)/g)].map((m) => m[1]);
      expect(SUITE_PROJECTS[suite], suite).toEqual(flags);
    }
  });
});
