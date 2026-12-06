import { spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterAll, describe, expect, it, vi } from 'vitest';
import { describeTree, fullSelection, parseArgs } from './e2e-affected.mjs';
import { classifyPath, describeSelection, selectAffected } from './lib/affected.mjs';
import {
  CROSS_ENGINE_SPECS,
  fileMatcher,
  parseSelection,
  readSelection,
  SELECTION_ENV,
  shouldScanAccessibility,
} from './lib/e2e-selection.mjs';
import { enginesUsedBy } from './tool-check.mjs';

const ROOT = path.resolve(import.meta.dirname, '..');

/*
 * An invented tree:
 *
 *   code/a        imports engine e1          code/a-plus   preset of code/a
 *   code/b        imports engine e2          code/c        imports nothing
 *   pdf/x         imports engine e3 (which imports e1)
 *   pdf/x-lite    preset of pdf/x            text/t        imports e5 (which imports e4)
 *
 * Shared code (a component in src/ui) imports e4. The built pages of code/b and
 * text/t link to code/a; pdf/x's meta.ts names code/gone, a tool that is no more.
 */
const TREE = {
  tools: [
    { id: 'code/a', preset: null },
    { id: 'code/a-plus', preset: 'code/a' },
    { id: 'code/b', preset: null },
    { id: 'code/c', preset: null },
    { id: 'pdf/x', preset: null },
    { id: 'pdf/x-lite', preset: 'pdf/x' },
    { id: 'text/t', preset: null },
  ],
  toolEngines: {
    'code/a': ['e1'],
    'code/b': ['e2'],
    'code/c': [],
    'pdf/x': ['e3'],
    'text/t': ['e5'],
  },
  engineEngines: { e1: [], e2: [], e3: ['e1'], e4: [], e5: ['e4'], unused: [] },
  sharedEngines: ['e4'],
  linkedFrom: { 'code/a': ['code/b', 'text/t'], 'pdf/x': ['pdf/x-lite'] },
  namedBy: { 'code/gone': ['pdf/x'] },
  withOwnSpec: ['code/a', 'pdf/x-lite'],
  crossEngineSpecs: [
    { file: 'e2e/chrome.spec.ts', text: "await page.goto('/');" },
    { file: 'e2e/tools.spec.ts', text: "await openTool(page, 'code/b');" },
  ],
};

const select = (changed, tree = {}) => selectAffected({ ...TREE, ...tree, changed });

describe('selecting the routes a change can affect', () => {
  it('a change inside a tool folder affects that tool and every preset of it', () => {
    const selection = select(['src/tools/code/a/logic.ts']);
    expect(selection.full).toBe(false);
    expect(selection.tools).toEqual(['code/a', 'code/a-plus']);
    expect(selection.toolSpecs).toEqual(['src/tools/code/a/tool.e2e.ts']);
  });

  it("a tool's strings table affects that tool and its presets, not the pages that show its card", () => {
    expect(select(['src/tools/code/a/strings.ts']).tools).toEqual(['code/a', 'code/a-plus']);
  });

  it("a host's meta.ts affects its presets and every page that shows its card", () => {
    const selection = select(['src/tools/code/a/meta.ts']);
    expect(selection.tools).toEqual(['code/a', 'code/a-plus', 'code/b', 'text/t']);
    expect(selection.sources).toMatchObject({ presets: 1, cards: 2 });
  });

  it("a preset's own folder affects the preset and the pages that link to it, not its host", () => {
    expect(select(['src/tools/pdf/x-lite/tool.e2e.ts']).tools).toEqual(['pdf/x-lite']);
    expect(select(['src/tools/code/a-plus/meta.ts']).tools).toEqual(['code/a-plus']);
  });

  it('an engine affects every tool that imports it, and their presets', () => {
    const selection = select(['src/engines/e2/index.ts']);
    expect(selection.tools).toEqual(['code/b']);
    expect(selection.crossEngineSpecs).toEqual(['e2e/tools.spec.ts']);
  });

  it('an engine used by another engine reaches the tools of both, presets included', () => {
    const selection = select(['src/engines/e1/parse.ts']);
    expect(selection.tools).toEqual(['code/a', 'code/a-plus', 'pdf/x', 'pdf/x-lite']);
    expect(selection.toolSpecs).toEqual([
      'src/tools/code/a/tool.e2e.ts',
      'src/tools/pdf/x-lite/tool.e2e.ts',
    ]);
    expect(selection.sources.engines).toEqual([{ family: 'e1', tools: 2, exists: true }]);
  });

  it('an engine that shared code imports reaches every page: full sweep', () => {
    const selection = select(['src/engines/e4/index.ts']);
    expect(selection.full).toBe(true);
    expect(selection.reasons.join()).toMatch(/src\/engines\/e4 is imported by shared code/);
  });

  it('an engine that only imports a shared engine affects its own tools alone', () => {
    expect(select(['src/engines/e5/index.ts']).tools).toEqual(['text/t']);
  });

  it('a deleted tool affects every tool of its category and every tool that names it', () => {
    const selection = select(['src/tools/code/gone/meta.ts', 'src/tools/code/gone/Tool.tsx']);
    expect(selection.full).toBe(false);
    expect(selection.tools).toEqual(['code/a', 'code/a-plus', 'code/b', 'code/c', 'pdf/x']);
    expect(selection.sources.removedTools).toEqual(['code/gone']);
  });

  it('a renamed folder is its old path, gone, and its new one', () => {
    // code/gone was renamed to code/c.
    const selection = select(['src/tools/code/gone/meta.ts', 'src/tools/code/c/meta.ts']);
    expect(selection.tools).toEqual(['code/a', 'code/a-plus', 'code/b', 'code/c', 'pdf/x']);
    expect(selection.sources.toolFolders).toEqual(['code/c']);
  });

  it('a deleted engine no tool imports affects no route, and says so', () => {
    const selection = select(['src/engines/old-engine/index.ts']);
    expect(selection).toMatchObject({ full: false, tools: [] });
    expect(describeSelection(selection).join('\n')).toMatch(/engine old-engine: removed/);
  });

  it('chooses the full sweep for a meta.ts change when there is no build to read cards from', () => {
    const selection = select(['src/tools/code/a/meta.ts'], { linkedFrom: null });
    expect(selection.full).toBe(true);
    expect(select(['src/tools/code/a/logic.ts'], { linkedFrom: null }).full).toBe(false);
  });

  it('documentation affects no route', () => {
    const selection = select(['docs/ARCHITECTURE.md', 'README.md']);
    expect(selection).toMatchObject({
      full: false,
      tools: [],
      ignored: ['docs/ARCHITECTURE.md', 'README.md'],
    });
  });

  it('accepts paths written with backslashes or a leading ./', () => {
    expect(select(['src\\tools\\code\\b\\Tool.tsx']).tools).toEqual(['code/b']);
    expect(select(['./src/tools/code/b/Tool.tsx']).tools).toEqual(['code/b']);
  });

  it('adds up several sources and lists each route once', () => {
    const selection = select([
      'src/tools/code/b/Tool.tsx',
      'src/tools/code/b/logic.ts',
      'src/engines/e2/index.ts',
      'src/engines/e3/index.ts',
    ]);
    expect(selection.tools).toEqual(['code/b', 'pdf/x', 'pdf/x-lite']);
  });

  it('keeps a cross-engine spec that names an affected tool inside a regex with escaped slashes', () => {
    const selection = select(['src/tools/code/c/logic.ts'], {
      crossEngineSpecs: [
        { file: 'e2e/search.spec.ts', text: 'await expect(page).toHaveURL(/\\/code\\/c\\/$/);' },
      ],
    });
    expect(selection.crossEngineSpecs).toEqual(['e2e/search.spec.ts']);
  });
});

/*
 * The one outcome the selection may never produce is "nothing affected" for a
 * change that reaches every page. Every shared area the brief names, and
 * anything unknown, must choose the full sweep, alone or beside a tool change.
 */
describe('the full sweep for anything shared', () => {
  const SHARED = [
    'src/lib/tool.ts',
    'src/lib/fields.test.ts',
    'src/ui/pdf-pages/PageGrid.tsx',
    'src/shells/TextShell.tsx',
    'src/site/ToolPage.tsx',
    'src/app/layout.tsx',
    'src/app/globals.css',
    'src/strings/common.ts',
    'src/sw/sw.js',
    'src/content/categories.ts',
    'src/generated/registry.ts',
    'src/site.config.ts',
    'src/engines/README.md',
    'src/tools/README.md',
    'src/tools/code/index.ts',
    'scripts/build-offline.mjs',
    'scripts/lib/affected.mjs',
    'e2e/support.ts',
    'e2e/smoke.spec.ts',
    'next.config.ts',
    'playwright.config.ts',
    'tsconfig.json',
    'eslint.config.mjs',
    'vitest.config.mts',
    'postcss.config.mjs',
    'page-weight.config.json',
    'vendor-manifest.json',
    '.prettierrc',
    '.gitignore',
    'package.json',
    'pnpm-lock.yaml',
    'pnpm-workspace.yaml',
    'vercel.json',
    'public/favicon.svg',
    'public/vendor/pdfjs/pdf.mjs',
    '.github/workflows/ci.yml',
    'third-party/notices.txt',
    'some-new-folder/file.ts',
    'Makefile',
  ];

  for (const file of SHARED) {
    it(`${file} selects the full sweep, alone and beside a tool change`, () => {
      expect(classifyPath(file).kind).toBe('shared');
      for (const changed of [[file], ['src/tools/code/b/Tool.tsx', file]]) {
        const selection = select(changed);
        expect(selection.full, changed.join(' + ')).toBe(true);
        expect(selection.reasons.join(), changed.join(' + ')).toContain(file);
        expect(selection.tools).toEqual([]);
      }
    });
  }

  it('every file in the repository that is not in a tool folder, an engine or docs is shared', () => {
    const result = spawnSync('git', ['ls-files', '-z'], { cwd: ROOT, encoding: 'utf8' });
    const files = result.stdout.split('\0').filter(Boolean);
    expect(files.length).toBeGreaterThan(1000);
    const traced =
      /^(src\/tools\/[a-z]+\/[a-z0-9-]+\/|src\/engines\/[a-z0-9-]+\/|docs\/|[^/]+\.md$)/;
    const misjudged = files.filter(
      (file) => !traced.test(file) && classifyPath(file).kind !== 'shared',
    );
    expect(misjudged).toEqual([]);
    for (const file of files.filter((name) => name.startsWith('src/') && !traced.test(name))) {
      expect(select([file]).full, file).toBe(true);
    }
  });

  it('says why, naming the areas and the first files', () => {
    const lines = describeSelection(select(['src/lib/a.ts', 'src/ui/b.tsx', 'package.json']));
    expect(lines).toEqual([
      'Full sweep: 3 changed files in shared code or configuration (src/lib/, src/ui/, package.json), which every page can depend on: src/lib/a.ts, src/ui/b.tsx, package.json.',
    ]);
  });
});

describe('describing the decision', () => {
  it('counts routes, engines and tool folders, and says the full sweep is not needed', () => {
    const lines = describeSelection(
      select(['src/engines/e1/a.ts', 'src/tools/code/b/Tool.tsx', 'src/tools/text/t/meta.ts']),
    );
    expect(lines[0]).toBe(
      '6 routes affected by 1 engine and 2 tool folders; full sweep not needed.',
    );
    expect(lines.join('\n')).toContain('engine e1: used by 2 tools');
    expect(lines.join('\n')).toContain('in WebKit and Firefox also e2e/tools.spec.ts');
  });

  it('says plainly when no tool route is affected', () => {
    expect(describeSelection(select(['docs/SHELLS.md']))[0]).toMatch(
      /^No tool route affected \(1 changed file, none of them a tool, an engine or shared code\)/,
    );
    expect(describeSelection(fullSelection('a push to main'))).toEqual([
      'Full sweep: a push to main.',
    ]);
  });
});

describe('the selection file', () => {
  const temporary = mkdtempSync(path.join(tmpdir(), 'e2e-selection-'));
  afterAll(() => rmSync(temporary, { recursive: true, force: true }));
  const write = (name, value) => {
    const file = path.join(temporary, name);
    writeFileSync(file, typeof value === 'string' ? value : JSON.stringify(value));
    return file;
  };
  const narrowed = {
    version: 1,
    full: false,
    tools: ['code/a'],
    toolSpecs: ['src/tools/code/a/tool.e2e.ts'],
    crossEngineSpecs: ['e2e/tools.spec.ts'],
  };

  it('is not read without E2E_SELECTION, and a full one means a full run', () => {
    expect(readSelection({})).toBeNull();
    expect(readSelection({ [SELECTION_ENV]: '' })).toBeNull();
    const file = write('full.json', fullSelection('a push to main'));
    expect(readSelection({ [SELECTION_ENV]: file })).toBeNull();
  });

  it('returns a narrowed selection', () => {
    const file = write('narrowed.json', narrowed);
    expect(readSelection({ [SELECTION_ENV]: file })).toMatchObject(narrowed);
  });

  it('stops the run when the file is missing or unreadable, rather than testing nothing', () => {
    expect(() => readSelection({ [SELECTION_ENV]: path.join(temporary, 'nope.json') })).toThrow(
      /does not exist/,
    );
    const broken = write('broken.json', '{"version": 1, "full": fal');
    expect(() => readSelection({ [SELECTION_ENV]: broken })).toThrow(/not valid JSON/);
  });

  it('refuses anything but tool ids, tool test files and the known cross-engine specs', () => {
    const bad = [
      [null, /not an object/],
      [[], /not an object/],
      [{ ...narrowed, version: 2 }, /version/],
      [{ ...narrowed, full: 'no' }, /"full"/],
      [{ ...narrowed, tools: 'code/a' }, /"tools" must be a list/],
      [{ ...narrowed, tools: ['../../etc'] }, /"tools" has entries/],
      [{ ...narrowed, tools: ['code/a', 3] }, /"tools" has entries/],
      [{ ...narrowed, toolSpecs: ['src/tools/code/a/../../../x/tool.e2e.ts'] }, /"toolSpecs"/],
      [{ ...narrowed, toolSpecs: ['e2e/site.spec.ts'] }, /"toolSpecs"/],
      [{ ...narrowed, crossEngineSpecs: ['e2e/site.spec.ts'] }, /"crossEngineSpecs"/],
    ];
    for (const [value, message] of bad) {
      expect(() => parseSelection(value), JSON.stringify(value)).toThrow(message);
    }
  });

  it('matches a test file by its whole name only', () => {
    const matcher = fileMatcher('src/tools/code/a/tool.e2e.ts');
    expect(matcher.test(`${ROOT}/src/tools/code/a/tool.e2e.ts`)).toBe(true);
    expect(matcher.test(`${ROOT}/src/tools/code/ab/tool.e2e.ts`)).toBe(false);
    expect(matcher.test(`${ROOT}/src/tools/xcode/a/tool.e2e.ts`)).toBe(false);
    expect(fileMatcher('e2e/tools.spec.ts').test(`${ROOT}/e2e/tools.spec.ts`)).toBe(true);
  });
});

describe('the command line', () => {
  it('separates its own options from Playwright arguments', () => {
    expect(
      parseArgs([
        '--base',
        'origin/batch',
        '--no-build',
        '--workers=3',
        '--changed',
        'a',
        '--changed',
        'b',
      ]),
    ).toEqual({
      options: {
        base: 'origin/batch',
        build: false,
        plan: false,
        out: null,
        full: null,
        changed: ['a', 'b'],
      },
      playwright: ['--workers=3'],
    });
    expect(parseArgs([]).options.base).toBe('origin/main');
    expect(() => parseArgs(['--base'])).toThrow(/--base needs a value/);
    expect(() => parseArgs(['--out', '--plan'])).toThrow(/--out needs a value/);
  });
});

describe('reading the real tree', () => {
  const tree = describeTree(ROOT, ['src/tools/code/no-such-tool/meta.ts']);

  it('finds every tool, engine and the cross-engine specs', () => {
    expect(tree.errors).toEqual([]);
    expect(tree.tools.length).toBeGreaterThan(400);
    expect(Object.keys(tree.engineEngines).length).toBeGreaterThan(20);
    expect(tree.crossEngineSpecs.map(({ file }) => file)).toEqual(CROSS_ENGINE_SPECS);
    // src/ui/pdf-pages imports engines, so they count as shared.
    expect(tree.sharedEngines.length).toBeGreaterThan(0);
  });

  it('follows engines exactly as pnpm test:tool does', () => {
    const tool = 'data/csv-json-converter';
    const direct = tree.toolEngines[tool];
    expect(direct.length).toBeGreaterThan(0);
    const viaSelection = new Set();
    const queue = [...direct];
    while (queue.length) {
      const family = queue.pop();
      if (viaSelection.has(family)) continue;
      viaSelection.add(family);
      queue.push(...tree.engineEngines[family]);
    }
    expect([...viaSelection].sort()).toEqual(enginesUsedBy(path.join(ROOT, 'src', 'tools', tool)));
  });

  it('every engine a tool reaches is selected when that engine changes', () => {
    const tool = 'data/csv-json-converter';
    for (const family of enginesUsedBy(path.join(ROOT, 'src', 'tools', tool))) {
      const selection = selectAffected({ ...tree, changed: [`src/engines/${family}/x.ts`] });
      expect(selection.full || selection.tools.includes(tool), family).toBe(true);
    }
  });

  it('keeps cross-engine specs whose only reference to a tool is a URL regex', () => {
    expect(
      selectAffected({ ...tree, changed: ['src/tools/social/qr-code-generator/logic.ts'] })
        .crossEngineSpecs,
    ).toContain('e2e/chrome.spec.ts');
    expect(
      selectAffected({
        ...tree,
        changed: ['src/tools/image/remove-solid-background/logic.ts'],
      }).crossEngineSpecs,
    ).toContain('e2e/search.spec.ts');
  });
});

describe('the Playwright configuration', () => {
  const temporary = mkdtempSync(path.join(tmpdir(), 'e2e-config-'));
  afterAll(() => {
    vi.unstubAllEnvs();
    rmSync(temporary, { recursive: true, force: true });
  });

  /** Whether the project `name` runs `file`, under the configuration `selection` gives. */
  async function configWith(selection) {
    vi.resetModules();
    if (selection) {
      const file = path.join(temporary, `${Math.random()}.json`);
      writeFileSync(file, JSON.stringify(selection));
      vi.stubEnv(SELECTION_ENV, file);
    } else {
      vi.stubEnv(SELECTION_ENV, '');
    }
    const { default: config } = await import('../playwright.config.ts');
    return (name, file) => {
      const project = config.projects.find((entry) => entry.name === name);
      const match = [project.testMatch ?? config.testMatch].flat();
      const ignore = [project.testIgnore ?? []].flat();
      const hits = (patterns) =>
        patterns.some((pattern) =>
          typeof pattern === 'string'
            ? path.matchesGlob(path.relative(ROOT, file), pattern)
            : pattern.test(file),
        );
      return hits(match) && !hits(ignore);
    };
  }

  const FILES = [
    'e2e/smoke.spec.ts',
    'e2e/site.spec.ts',
    'e2e/chrome.spec.ts',
    'e2e/tools.spec.ts',
    'e2e/site-health.spec.ts',
    'e2e/search.spec.ts',
    'e2e/result-bar.spec.ts',
    'e2e/result-bar-2.spec.ts',
    'e2e/dependencies.spec.ts',
    'e2e/file-launcher.spec.ts',
    'e2e/home-hero.spec.ts',
    'e2e/offline.spec.ts',
    'e2e/offline-all.spec.ts',
    'src/tools/code/a/tool.e2e.ts',
    'src/tools/code/b/tool.e2e.ts',
  ];
  const PROJECTS = [
    'desktop-light',
    'phone-dark',
    'offline',
    'offline-all',
    'webkit-desktop',
    'webkit-iphone',
    'firefox-desktop',
  ];
  const table = (runs) =>
    Object.fromEntries(
      PROJECTS.map((name) => [name, FILES.filter((file) => runs(name, path.join(ROOT, file)))]),
    );

  it('runs exactly the full suites without a selection, or with a full one', async () => {
    const everything = table(await configWith(null));
    const chromium = FILES.filter((file) => !/offline/.test(file));
    const others = FILES.filter((file) => !/e2e\/site\.spec\.ts|offline/.test(file));
    expect(everything).toEqual({
      'desktop-light': chromium,
      'phone-dark': chromium,
      offline: ['e2e/offline.spec.ts'],
      'offline-all': ['e2e/offline-all.spec.ts'],
      'webkit-desktop': others,
      'webkit-iphone': others,
      'firefox-desktop': others,
    });
    expect(table(await configWith(fullSelection('a push to main')))).toEqual(everything);
  });

  it('narrows the tool tests and the other engines to the selection', async () => {
    const narrowed = table(
      await configWith({
        version: 1,
        full: false,
        tools: ['code/a', 'code/c'],
        toolSpecs: ['src/tools/code/a/tool.e2e.ts'],
        crossEngineSpecs: ['e2e/tools.spec.ts'],
      }),
    );
    const chromium = FILES.filter((file) => !/offline|code\/b/.test(file));
    const others = ['e2e/smoke.spec.ts', 'e2e/tools.spec.ts', 'src/tools/code/a/tool.e2e.ts'];
    expect(narrowed).toEqual({
      'desktop-light': chromium,
      'phone-dark': chromium,
      offline: ['e2e/offline.spec.ts'],
      'offline-all': ['e2e/offline-all.spec.ts'],
      'webkit-desktop': others,
      'webkit-iphone': others,
      'firefox-desktop': others,
    });
  });
});

describe('smoke accessibility scan policy', () => {
  const fullRun = new Set(['code/base64', 'code/base64-decoder', 'code/json-formatter']);
  const presetOnlyRun = new Set(['code/base64-decoder']);

  it('scans every static page and host tool in desktop-light and phone-dark', () => {
    for (const projectName of ['desktop-light', 'phone-dark']) {
      expect(
        shouldScanAccessibility({ route: '/privacy/', projectName, testedToolIds: fullRun }),
      ).toBe(true);
      expect(
        shouldScanAccessibility({
          route: 'code/base64',
          projectName,
          presetOf: null,
          testedToolIds: fullRun,
        }),
      ).toBe(true);
    }
  });

  it('skips redundant axe scans on presets when their host is in the current run', () => {
    for (const projectName of ['desktop-light', 'phone-dark']) {
      expect(
        shouldScanAccessibility({
          route: 'code/base64-decoder',
          projectName,
          presetOf: 'code/base64',
          testedToolIds: fullRun,
        }),
      ).toBe(false);
    }
  });

  it('still scans a preset when it is tested without its host (e.g. e2e:affected)', () => {
    for (const projectName of ['desktop-light', 'phone-dark']) {
      expect(
        shouldScanAccessibility({
          route: 'code/base64-decoder',
          projectName,
          presetOf: 'code/base64',
          testedToolIds: presetOnlyRun,
        }),
      ).toBe(true);
    }
  });

  it('always scans presets and every engine when E2E_AXE_EVERY_ENGINE=1', () => {
    for (const projectName of ['desktop-light', 'webkit-desktop', 'firefox-desktop']) {
      expect(
        shouldScanAccessibility({
          route: 'code/base64-decoder',
          projectName,
          presetOf: 'code/base64',
          testedToolIds: fullRun,
          everyEngine: true,
        }),
      ).toBe(true);
    }
  });

  it('scans only CROSS_ENGINE_SCANS in WebKit and Firefox unless forced', () => {
    expect(
      shouldScanAccessibility({
        route: 'code/json-formatter',
        projectName: 'webkit-desktop',
        testedToolIds: fullRun,
      }),
    ).toBe(true);
    expect(
      shouldScanAccessibility({
        route: 'code/base64',
        projectName: 'firefox-desktop',
        testedToolIds: fullRun,
      }),
    ).toBe(false);
  });
});
