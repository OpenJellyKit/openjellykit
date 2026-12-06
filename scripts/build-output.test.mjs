import { afterEach, describe, expect, it } from 'vitest';
import { chunkReferences, createBuildReader, pageAssets } from './lib/build-output.mjs';
import { chunk, cleanUp, exportTree, page, script, url } from './lib/export-fixture.mjs';
import { checkLoaded, evaluate, limitsFor, loadBudgets, measure } from './page-weight.mjs';

afterEach(cleanUp);

describe('reading the export', () => {
  it('lists a page’s scripts without legacy polyfills', () => {
    const assets = pageAssets(page('x', [script('a.js'), script('b.js')]));
    expect(assets.scripts).toEqual([url('a.js'), url('b.js')]);
    expect(assets.legacyScripts).toEqual([url('polyfills.js')]);
    expect(assets.styles).toEqual([url('app.css')]);
    expect(assets.fonts).toEqual(['/_next/static/media/font.woff2']);
  });

  it('finds chunk references however they are quoted', () => {
    expect(
      chunkReferences(
        '["static/chunks/a.js",\'static/chunks/b.css\'],`/_next/static/media/c.wasm`,"other/static/x"',
      ),
    ).toEqual([url('a.js'), url('b.css'), '/_next/static/media/c.wasm']);
  });

  it('separates what a tool loads on mount from what it may load later', () => {
    const build = createBuildReader(exportTree());
    const merge = build.toolPage('pdf', 'merge-pdf');
    expect(merge.scripts).toEqual([url('framework.js'), url('layout.js'), url('host-pdf.js')]);
    expect(merge.entry).toEqual([url('shell.js'), url('merge.js')]);
    // A library, the chunk that library names, a worker with its code, and
    // what the site chrome can load. A chunk that is named but was never
    // emitted is ignored, and so is the other tool in the same host chunk.
    expect(merge.lazy.sort()).toEqual(
      [
        url('palette.js'),
        url('pdf-lib.js'),
        url('pdf-lib-fonts.js'),
        url('worker-boot.js'),
        url('worker-code.js'),
      ].sort(),
    );
    expect(merge.lazy).not.toContain(url('base64.js'));
  });

  it('handles an unquoted slug and does not count scripts the page already has', () => {
    const build = createBuildReader(exportTree());
    const base64 = build.toolPage('pdf', 'base64');
    expect(base64.entry).toEqual([url('shell.js'), url('base64.js')]);
    expect(base64.lazy).toEqual([url('palette.js')]);
  });

  it('follows what an ordinary page can load later', () => {
    const build = createBuildReader(exportTree());
    const home = build.staticPage('');
    expect(home.scripts).toEqual([url('framework.js'), url('layout.js'), url('home.js')]);
    expect(home.lazy).toEqual([url('palette.js')]);
  });

  it('reads loader ids the minifier wrote in exponent form', () => {
    // The minifier wrote these ids as 1e3 and 22e4 in the map, but one loader
    // definition keeps the plain digits, as real output does.
    const out = exportTree({
      [chunk('host-pdf.js')]:
        '(globalThis.TURBOPACK||[]).push([0,1,a=>{let b=(0,a.i(7).f)("pdf",{"merge-pdf":()=>a.A(1e3),base64:()=>a.A(22e4)});a.s(["default",0,b])},' +
        '1000,a=>{a.v(b=>Promise.all(["static/chunks/shell.js","static/chunks/merge.js"].map(b=>a.l(b))).then(()=>b(5)))},' +
        '22e4,a=>{a.v(b=>Promise.all(["static/chunks/shell.js","static/chunks/base64.js","static/chunks/layout.js"].map(b=>a.l(b))).then(()=>b(6)))}]);',
    });
    const build = createBuildReader(out);
    expect(build.toolPage('pdf', 'merge-pdf').entry).toEqual([url('shell.js'), url('merge.js')]);
    expect(build.toolPage('pdf', 'base64').entry).toEqual([url('shell.js'), url('base64.js')]);
  });

  it('fails loudly when the bundler output no longer matches', () => {
    const out = exportTree({ [chunk('host-pdf.js')]: 'export const tools = new Map();' });
    expect(() => createBuildReader(out).toolPage('pdf', 'merge-pdf')).toThrow(
      /could not find the loader for "merge-pdf"/,
    );
  });
});

describe('page weight', () => {
  const budgets = {
    home: { total: 6000 },
    category: { total: 6000 },
    page: { total: 6000 },
    shared: { total: 6000 },
    tool: { total: 6000, own: 700, perToolInCategory: 10 },
  };

  it('measures every page and what is common to all of them', () => {
    const result = measure(exportTree(), ['pdf']);
    const byRoute = Object.fromEntries(result.pages.map((entry) => [entry.route, entry]));
    // The not-found page is served with an error status and is not measured.
    expect(Object.keys(byRoute).sort()).toEqual([
      '/',
      '/about/',
      '/favorites/',
      '/offline/',
      '/pdf/',
      '/pdf/base64/',
      '/pdf/merge-pdf/',
      '/recent/',
    ]);
    expect(byRoute['/'].kind).toBe('home');
    expect(byRoute['/pdf/'].kind).toBe('category');
    expect(byRoute['/about/'].kind).toBe('page');
    expect(byRoute['/pdf/merge-pdf/'].kind).toBe('tool');
    expect(result.shared.sort()).toEqual([url('framework.js'), url('layout.js')]);
    // Category pages carry only the shared code; the home page adds its own chunk.
    expect(byRoute['/pdf/'].own).toBe(0);
    expect(byRoute['/'].own).toBeGreaterThan(0);
    // A tool's weight includes its entry chunks but not its lazy ones.
    const merge = byRoute['/pdf/merge-pdf/'];
    expect(merge.entry).toEqual([url('shell.js'), url('merge.js')]);
    expect(merge.total).toBe(merge.own + result.sharedBytes);
    expect(result.toolsPerCategory).toEqual({ pdf: 2 });
  });

  it('gives tool pages an allowance per tool in their category', () => {
    const tool = { kind: 'tool', category: 'pdf' };
    expect(limitsFor(tool, budgets, { pdf: 2 })).toEqual({ total: 6020, own: 720 });
    expect(limitsFor(tool, budgets, { pdf: 100 })).toEqual({ total: 7000, own: 1700 });
    expect(limitsFor({ kind: 'home' }, budgets, {})).toEqual({ total: 6000 });
  });

  it('gives a page with a recorded exception its own limits', () => {
    const withException = {
      ...budgets,
      exceptions: { '/pdf/merge-pdf/': { why: 'test', total: 9000, own: 3000 } },
    };
    const tool = { kind: 'tool', category: 'pdf' };
    expect(limitsFor({ ...tool, route: '/pdf/merge-pdf/' }, withException, { pdf: 2 })).toEqual({
      total: 9000,
      own: 3000,
    });
    expect(limitsFor({ ...tool, route: '/pdf/base64/' }, withException, { pdf: 2 })).toEqual({
      total: 6020,
      own: 720,
    });
  });

  it('holds what a browser loaded, including imports on mount, to the same budgets', () => {
    const out = exportTree();
    const result = measure(out, ['pdf']);
    const merge = result.pages.find((entry) => entry.route === '/pdf/merge-pdf/');
    const loaded = [...merge.scripts, ...merge.entry];
    const options = { budgets, categories: ['pdf'] };

    const asBuilt = checkLoaded(out, '/pdf/merge-pdf/', loaded, options);
    expect(asBuilt.total).toBe(merge.total);
    expect(asBuilt.staticTotal).toBe(merge.total);
    expect(asBuilt.failures).toEqual([]);

    // The tool imported its PDF library as soon as it mounted: the static
    // reading cannot see that, the loaded check counts it.
    // Room for exactly what the tool page names, with the category allowance.
    const tight = { ...budgets.tool, own: merge.own - 2 * budgets.tool.perToolInCategory };
    const tightOptions = { ...options, budgets: { ...budgets, tool: tight } };
    expect(checkLoaded(out, '/pdf/merge-pdf/', loaded, tightOptions).failures).toEqual([]);
    const eager = checkLoaded(out, '/pdf/merge-pdf/', [...loaded, url('pdf-lib.js')], tightOptions);
    expect(eager.total).toBeGreaterThan(merge.total);
    expect(eager.failures).toEqual([
      expect.stringMatching(/^\/pdf\/merge-pdf\/ loaded .* of its own .* before any interaction/),
    ]);
    expect(() => checkLoaded(out, '/nope/', [], options)).toThrow(/not a measured page/);
  });

  it('passes within budget and names each page that is over', () => {
    const result = measure(exportTree(), ['pdf']);
    expect(evaluate(result, budgets)).toEqual([]);

    const failures = evaluate(measure(exportTree(), ['pdf']), {
      ...budgets,
      home: { total: 10 },
      shared: { total: 10 },
      tool: { total: 6000, own: 1, perToolInCategory: 0 },
    });
    expect(failures.some((line) => line.startsWith('/ loads'))).toBe(true);
    expect(failures.some((line) => line.startsWith('/pdf/merge-pdf/ adds'))).toBe(true);
    expect(failures.some((line) => line.startsWith('the code shared by every page'))).toBe(true);
    expect(failures.some((line) => line.startsWith('/pdf/ '))).toBe(false);
  });

  it('keeps the real budgets at or under the targets they were set against', () => {
    const real = loadBudgets();
    const KB = 1024;
    // Home, category pages and the code every page shares: 150 KB.
    for (const kind of ['home', 'category', 'shared']) {
      expect(real[kind].total, kind).toBeGreaterThan(100 * KB);
      expect(real[kind].total, kind).toBeLessThanOrEqual(150 * KB);
    }
    expect(real.page.total).toBeLessThanOrEqual(160 * KB);
    // A tool's own code stays well below the shared code, so the shared part dominates.
    expect(real.tool.own).toBeLessThan(real.shared.total / 3);
    expect(real.tool.total).toBeLessThanOrEqual(real.shared.total + real.tool.own);
    expect(real.tool.perToolInCategory).toBeGreaterThan(0);
    expect(real.tool.perToolInCategory).toBeLessThan(200);
    // Every exception says why, and names a tool or page route.
    for (const [route, exception] of Object.entries(real.exceptions ?? {})) {
      expect(route).toMatch(/^\/([a-z0-9-]+\/)*$/);
      expect(exception.why.length, route).toBeGreaterThan(40);
      expect(exception.total, route).toBeGreaterThan(0);
    }
  });
});
