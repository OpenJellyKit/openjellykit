#!/usr/bin/env node
/**
 * `pnpm weight`: measures, from the static export in out/, the JavaScript each
 * page names in its HTML and its tool loader, and fails when a budget in
 * page-weight.config.json is exceeded.
 *
 *   pnpm weight              table of the heaviest pages and the verdict
 *   pnpm weight --all        every page
 *   pnpm weight --json       the measurements as JSON
 *
 * What is counted, per page, in gzip bytes (level 9):
 *   - every <script src> in the page's HTML, except `nomodule` polyfills that
 *     no supported browser fetches;
 *   - on a tool page, the chunks the tool host loads as soon as it mounts.
 * What this static reading cannot see: an `import()` that runs as soon as the
 * page mounts (in an effect, or to compute the output shown on load), and
 * workers or engines started on load. Those are caught by `checkLoaded`
 * below, which the end-to-end smoke test runs on every page with what the
 * browser actually fetched before anyone interacted with it, against the same
 * budgets. Code imported on first use (a PDF library when you press Merge),
 * CSS and fonts are not counted by either.
 *
 * "Shared" is the JavaScript that is on every page of the site: the framework
 * and the site chrome. A tool page's "own" weight is everything on top of it.
 */
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { builtStaticPages, builtTools, createBuildReader } from './lib/build-output.mjs';
import { readCategoryIds, scanTools } from './generate-registry.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const KB = 1024;

export function loadBudgets(root = ROOT) {
  return JSON.parse(readFileSync(path.join(root, 'page-weight.config.json'), 'utf8'));
}

/**
 * Measures every page. Pure apart from reading the build output. `presets`
 * maps a preset route's id to its host's: a preset page is weighed like any
 * tool page (it loads its host's code through its own category's loader map)
 * and is labelled with the tool it runs.
 */
export function measure(outDir, categories, presets = new Map()) {
  const build = createBuildReader(outDir);
  const sum = (urls) => urls.reduce((total, url) => total + build.size(url), 0);
  const pages = [];

  for (const page of builtStaticPages(outDir, categories)) {
    const { scripts } = build.staticPage(page.dir);
    pages.push({ ...page, scripts, entry: [], total: sum(scripts) });
  }
  for (const id of builtTools(outDir)) {
    const [category, slug] = id.split('/');
    const tool = build.toolPage(category, slug);
    pages.push({
      route: `/${id}/`,
      kind: 'tool',
      category,
      ...(presets.has(id) ? { presetOf: presets.get(id) } : {}),
      scripts: tool.scripts,
      entry: tool.entry,
      total: sum([...tool.scripts, ...tool.entry]),
    });
  }

  // On every page of the site, whatever its kind.
  let shared = new Set(pages[0].scripts);
  for (const page of pages) shared = new Set(page.scripts.filter((url) => shared.has(url)));
  const sharedBytes = sum([...shared]);
  for (const page of pages) page.own = page.total - sharedBytes;

  const toolsPerCategory = {};
  for (const page of pages) {
    if (page.kind === 'tool') {
      toolsPerCategory[page.category] = (toolsPerCategory[page.category] ?? 0) + 1;
    }
  }
  return { pages, shared: [...shared], sharedBytes, toolsPerCategory };
}

/**
 * The limits for one page. A tool page's allowance grows with the number of
 * tools in its category, because the category's loader map (one short entry
 * per tool) is part of every page in it.
 */
export function limitsFor(page, budgets, toolsPerCategory) {
  // A page with a recorded, justified exception (see "exceptions" in the config).
  const exception = budgets.exceptions?.[page.route];
  if (exception) {
    return exception.own === undefined
      ? { total: exception.total }
      : { total: exception.total, own: exception.own };
  }
  if (page.kind === 'home') return { total: budgets.home.total };
  if (page.kind === 'category') return { total: budgets.category.total };
  if (page.kind === 'page') return { total: budgets.page.total };
  const map = budgets.tool.perToolInCategory * (toolsPerCategory[page.category] ?? 0);
  return { total: budgets.tool.total + map, own: budgets.tool.own + map };
}

export function evaluate(result, budgets) {
  const failures = [];
  for (const page of result.pages) {
    const limits = limitsFor(page, budgets, result.toolsPerCategory);
    page.limits = limits;
    if (page.total > limits.total) {
      failures.push(
        `${page.route} loads ${kb(page.total)} KB of JavaScript; the budget for a ${page.kind} page is ${kb(limits.total)} KB`,
      );
    }
    if (limits.own !== undefined && page.own > limits.own) {
      failures.push(
        `${page.route} adds ${kb(page.own)} KB of its own on top of the shared code; the budget is ${kb(limits.own)} KB`,
      );
    }
  }
  if (result.sharedBytes > budgets.shared.total) {
    failures.push(
      `the code shared by every page is ${kb(result.sharedBytes)} KB; the budget is ${kb(budgets.shared.total)} KB`,
    );
  }
  return failures;
}

function kb(bytes) {
  return (bytes / KB).toFixed(1);
}

const measured = new Map();

/**
 * Holds what a browser really loaded on `route` before anyone interacted with
 * it to the page's budgets. `urls` are the same-origin script addresses it
 * fetched. Returns the figures and a failure message per budget exceeded.
 */
export function checkLoaded(outDir, route, urls, { budgets = loadBudgets(), categories } = {}) {
  let result = measured.get(outDir);
  if (!result) {
    result = measure(outDir, categories ?? readCategoryIds());
    measured.set(outDir, result);
  }
  const page = result.pages.find((entry) => entry.route === route);
  if (!page) throw new Error(`weight: ${route} is not a measured page`);
  const build = createBuildReader(outDir);
  const scripts = [...new Set(urls)].sort();
  const total = scripts.reduce((sum, url) => sum + build.size(url), 0);
  const own = total - result.sharedBytes;
  const limits = limitsFor(page, budgets, result.toolsPerCategory);
  const failures = [];
  if (total > limits.total) {
    failures.push(
      `${route} loaded ${kb(total)} KB of JavaScript before any interaction; the budget for a ${page.kind} page is ${kb(limits.total)} KB`,
    );
  }
  if (limits.own !== undefined && own > limits.own) {
    failures.push(
      `${route} loaded ${kb(own)} KB of its own on top of the shared code before any interaction; the budget is ${kb(limits.own)} KB`,
    );
  }
  return { scripts, total, own, limits, staticTotal: page.total, failures };
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);

if (isMain) {
  const args = process.argv.slice(2);
  const dirIndex = args.indexOf('--dir');
  const outDir = path.resolve(ROOT, dirIndex > -1 ? args[dirIndex + 1] : 'out');
  if (!existsSync(path.join(outDir, 'index.html'))) {
    console.error('weight: out/index.html not found. Run "pnpm build" first.');
    process.exit(2);
  }

  const budgets = loadBudgets();
  const presets = new Map(
    scanTools(path.join(ROOT, 'src', 'tools'), readCategoryIds())
      .tools.filter((tool) => tool.preset !== null)
      .map((tool) => [`${tool.category}/${tool.slug}`, tool.preset]),
  );
  const result = measure(outDir, readCategoryIds(), presets);
  const failures = evaluate(result, budgets);

  if (args.includes('--json')) {
    console.log(
      JSON.stringify(
        {
          unit: 'gzip bytes',
          sharedBytes: result.sharedBytes,
          pages: result.pages.map(({ route, kind, presetOf, total, own, limits }) => ({
            route,
            kind,
            ...(presetOf ? { presetOf } : {}),
            total,
            own,
            limits,
          })),
          failures,
        },
        null,
        2,
      ),
    );
    process.exit(failures.length > 0 ? 1 : 0);
  }

  const row = (page) => {
    const limits = page.limits;
    const over = page.total > limits.total || (limits.own !== undefined && page.own > limits.own);
    return [
      page.route.padEnd(40),
      page.kind.padEnd(9),
      kb(page.total).padStart(7),
      kb(limits.total).padStart(8),
      kb(page.own).padStart(7),
      (limits.own === undefined ? '' : kb(limits.own)).padStart(8),
      over ? '  OVER' : '',
      page.presetOf ? `  preset of ${page.presetOf}` : '',
    ].join(' ');
  };
  const show = (pages) => pages.forEach((page) => console.log(row(page)));
  const byWeight = (a, b) => b.total - a.total || a.route.localeCompare(b.route);
  const of = (kind) => result.pages.filter((page) => page.kind === kind).sort(byWeight);

  console.log(
    'JavaScript each page names in its HTML and tool loader, gzip, in KB (1 KB = 1024 bytes).\n' +
      'Imports that run on mount are counted by the e2e smoke test, against the same budgets.\n',
  );
  console.log(
    `${'page'.padEnd(40)} ${'kind'.padEnd(9)} ${'total'.padStart(7)} ${'budget'.padStart(8)} ${'own'.padStart(7)} ${'budget'.padStart(8)}`,
  );
  show(of('home'));
  const limit = args.includes('--all') ? Infinity : 5;
  for (const kind of ['category', 'page', 'tool']) {
    const pages = of(kind);
    show(pages.slice(0, limit));
    if (pages.length > limit) {
      const lightest = pages.at(-1);
      console.log(
        `  … ${pages.length - limit} more of kind "${kind}", lightest ${kb(lightest.total)} KB (${lightest.route})`,
      );
    }
  }

  const tools = of('tool');
  const heaviestOwn = [...tools].sort((a, b) => b.own - a.own)[0];
  console.log('');
  console.log(
    `Shared by every page: ${kb(result.sharedBytes)} KB in ${result.shared.length} files (budget ${kb(budgets.shared.total)} KB).`,
  );
  if (heaviestOwn) {
    console.log(
      `Tool pages: ${tools.length}${presets.size > 0 ? ` (${presets.size} of them presets)` : ''}. Heaviest own code ${kb(heaviestOwn.own)} KB (${heaviestOwn.route}), ` +
        `${Math.round((result.sharedBytes / heaviestOwn.total) * 100)}% of that page is shared code.`,
    );
  }

  if (failures.length > 0) {
    console.error(`\nweight: ${failures.length} budget(s) exceeded`);
    for (const failure of failures) console.error(`  - ${failure}`);
    console.error(
      '\nBudgets are in page-weight.config.json. Before raising one, check that heavy code is ' +
        'imported inside the function that needs it (docs/ADDING_A_TOOL.md, "Heavy libraries").',
    );
    process.exit(1);
  }
  console.log(`\nweight: all ${result.pages.length} pages are within budget.`);
}
