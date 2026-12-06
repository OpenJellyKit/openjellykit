import { spawn, spawnSync } from 'node:child_process';
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, describe, expect, it } from 'vitest';
import {
  presetHostOf,
  readCategoryIds,
  renderHost,
  renderPresetFields,
  renderRegistry,
  scanTools,
} from './generate-registry.mjs';
import { e2ePort, PORT_RANGE } from './lib/e2e-port.mjs';
import { createStaticServer } from './serve.mjs';
import {
  parseArgv,
  presetHostProblem,
  renderPreset,
  renderTool,
  SHELLS,
  titleFromSlug,
  writeToolFolder,
} from './new-tool.mjs';
import {
  browserTestRuns,
  CHROMIUM_PROJECTS,
  enginesUsedBy,
  findTool,
  OTHER_BROWSER_PROJECTS,
  unitTestArgs,
} from './tool-check.mjs';

const CATEGORIES = ['code', 'pdf', 'text'];
const temporary = [];

function makeTree(layout) {
  const root = mkdtempSync(path.join(tmpdir(), 'registry-'));
  temporary.push(root);
  for (const [file, content] of Object.entries(layout)) {
    mkdirSync(path.dirname(path.join(root, file)), { recursive: true });
    writeFileSync(path.join(root, file), content);
  }
  return root;
}

function toolFiles(category, slug, omit = []) {
  const files = {};
  for (const name of ['meta.ts', 'logic.ts', 'logic.test.ts', 'Tool.tsx']) {
    if (!omit.includes(name)) files[`${category}/${slug}/${name}`] = '';
  }
  return files;
}

afterEach(() => {
  for (const dir of temporary.splice(0)) rmSync(dir, { recursive: true, force: true });
});

describe('scanTools', () => {
  it('finds complete tool folders, sorted by id', () => {
    const root = makeTree({
      ...toolFiles('text', 'zeta'),
      ...toolFiles('code', 'beta'),
      ...toolFiles('code', 'alpha'),
    });
    const { tools, errors } = scanTools(root, CATEGORIES);
    expect(errors).toEqual([]);
    expect(tools).toEqual([
      { category: 'code', slug: 'alpha', preset: null },
      { category: 'code', slug: 'beta', preset: null },
      { category: 'text', slug: 'zeta', preset: null },
    ]);
  });

  it('reports folders that are missing required files', () => {
    const root = makeTree(toolFiles('code', 'half-done', ['logic.test.ts', 'Tool.tsx']));
    const { tools, errors } = scanTools(root, CATEGORIES);
    expect(tools).toEqual([]);
    expect(errors).toEqual(['src/tools/code/half-done: missing logic.test.ts, Tool.tsx']);
  });

  it('rejects unknown categories, bad slugs and stray files', () => {
    const root = makeTree({
      ...toolFiles('games', 'chess'),
      ...toolFiles('code', 'Bad_Name'),
      'code/notes.md': '',
    });
    const { errors } = scanTools(root, CATEGORIES);
    expect(errors.join('\n')).toMatch(/src\/tools\/games\/ is not a known category/);
    expect(errors.join('\n')).toMatch(/Bad_Name: folder name must be kebab-case/);
    expect(errors.join('\n')).toMatch(/notes\.md is a stray file/);
  });

  it('ignores folders that start with an underscore or a dot', () => {
    const root = makeTree({
      ...toolFiles('code', '_draft'),
      ...toolFiles('_shared', 'thing'),
      ...toolFiles('code', 'real'),
    });
    expect(scanTools(root, CATEGORIES).tools).toEqual([
      { category: 'code', slug: 'real', preset: null },
    ]);
  });

  it('copes with no tools directory at all', () => {
    expect(scanTools(path.join(tmpdir(), 'does-not-exist-anywhere'), CATEGORIES)).toEqual({
      tools: [],
      errors: [],
    });
  });
});

const presetMeta = (host, extra = '') =>
  `import { defineTool } from '@/lib/tool';\n\nexport default defineTool({\n  slug: 'x',\n${extra}  preset: { of: '${host}', values: { mode: 'decode' } },\n});\n`;

/** A tool that presets may point at: the four files plus options.ts. */
function hostFiles(category, slug) {
  return { ...toolFiles(category, slug), [`${category}/${slug}/options.ts`]: '' };
}

describe('presetHostOf', () => {
  it('reads the host from a preset declaration, however it is laid out', () => {
    expect(presetHostOf(presetMeta('code/base64'))).toBe('code/base64');
    expect(
      presetHostOf('  preset: {\n    of: "data/csv-json-converter",\n    values: {},\n  },'),
    ).toBe('data/csv-json-converter');
  });

  it('answers null for a tool with no preset', () => {
    expect(presetHostOf("export default defineTool({ slug: 'x' });")).toBeNull();
  });

  it('is not fooled by the word in copy or in a comment', () => {
    expect(
      presetHostOf(
        "  intro: 'Pick a preset: square, portrait or story.',\n  // preset: { of: 'a/b' }\n",
      ),
    ).toBeNull();
    expect(presetHostOf("  /* preset: { of: 'a/b', values: {} }, */\n  slug: 'x',\n")).toBeNull();
  });

  it('answers undefined for a preset it cannot read, so the generator can say so', () => {
    expect(presetHostOf('  preset: makePreset(),')).toBeUndefined();
    expect(presetHostOf('  preset: { values: {}, of: HOST },')).toBeUndefined();
  });
});

describe('preset folders', () => {
  it('needs only meta.ts and loads its host', () => {
    const root = makeTree({
      ...hostFiles('code', 'base64'),
      'code/base64-decoder/meta.ts': presetMeta('code/base64'),
      'text/decode-it/meta.ts': presetMeta('code/base64'),
    });
    const { tools, errors } = scanTools(root, CATEGORIES);
    expect(errors).toEqual([]);
    expect(tools).toEqual([
      { category: 'code', slug: 'base64', preset: null },
      { category: 'code', slug: 'base64-decoder', preset: 'code/base64' },
      { category: 'text', slug: 'decode-it', preset: 'code/base64' },
    ]);
  });

  it('may keep a browser test of its own, and nothing else', () => {
    const base = {
      ...hostFiles('code', 'base64'),
      'code/base64-decoder/meta.ts': presetMeta('code/base64'),
    };
    const withSpec = makeTree({ ...base, 'code/base64-decoder/tool.e2e.ts': '' });
    expect(scanTools(withSpec, CATEGORIES).errors).toEqual([]);

    const withCode = makeTree({ ...base, 'code/base64-decoder/Tool.tsx': '' });
    const { tools, errors } = scanTools(withCode, CATEGORIES);
    expect(tools.map((tool) => tool.slug)).toEqual(['base64']);
    expect(errors.join('\n')).toMatch(
      /base64-decoder: a preset renders its host \(code\/base64\) and holds only meta\.ts\. Remove Tool\.tsx/,
    );
  });

  it('must point at a tool that exists', () => {
    const root = makeTree({ 'code/base64-decoder/meta.ts': presetMeta('code/base64') });
    const { tools, errors } = scanTools(root, CATEGORIES);
    expect(tools).toEqual([]);
    expect(errors).toEqual([
      'src/tools/code/base64-decoder: preset.of "code/base64" is not a tool (no src/tools/code/base64/).',
    ]);
  });

  it('cannot point at another preset, or at itself', () => {
    const root = makeTree({
      ...hostFiles('code', 'base64'),
      'code/decoder/meta.ts': presetMeta('code/base64'),
      'code/url-decoder/meta.ts': presetMeta('code/decoder'),
      'code/loop/meta.ts': presetMeta('code/loop'),
    });
    const { tools, errors } = scanTools(root, CATEGORIES);
    expect(tools.map((tool) => tool.slug)).toEqual(['base64', 'decoder']);
    expect(errors.join('\n')).toMatch(
      /url-decoder: preset\.of "code\/decoder" is itself a preset of code\/base64\. Point at code\/base64 instead\./,
    );
    expect(errors.join('\n')).toMatch(/loop: a preset cannot be a preset of itself\./);
  });

  it('needs its host to keep its fields in options.ts, where they can be checked', () => {
    const root = makeTree({
      ...toolFiles('code', 'base64'),
      'code/base64-decoder/meta.ts': presetMeta('code/base64'),
    });
    expect(scanTools(root, CATEGORIES).errors.join('\n')).toMatch(
      /its host src\/tools\/code\/base64\/ needs an options\.ts that exports "fields"/,
    );
  });

  it('rejects a host id that is not an id, and a preset written so it cannot be read', () => {
    const root = makeTree({
      'code/a/meta.ts': presetMeta('Base64'),
      'code/b/meta.ts': '  preset: somethingElse,\n',
    });
    const errors = scanTools(root, CATEGORIES).errors.join('\n');
    expect(errors).toMatch(/code\/a: preset\.of "Base64" must look like "category\/slug"/);
    expect(errors).toMatch(/code\/b: write the preset as {2}preset: \{ of: '<category>\/<slug>'/);
  });
});

describe('generated output', () => {
  const tools = [
    { category: 'code', slug: 'alpha', preset: null },
    { category: 'pdf', slug: 'merge', preset: null },
  ];
  const withPresets = [
    ...tools,
    { category: 'code', slug: 'alpha-fast', preset: 'code/alpha' },
    { category: 'pdf', slug: 'alpha-for-pdf', preset: 'code/alpha' },
  ];

  it('imports every meta into the registry', () => {
    const source = renderRegistry(tools);
    expect(source).toContain("import m0 from '@/tools/code/alpha/meta';");
    expect(source).toContain("{ category: 'pdf', slug: 'merge', meta: m1, preset: null },");
    expect(source.startsWith('// AUTO-GENERATED')).toBe(true);
  });

  it('records which host each preset names, so the two readings can be compared', () => {
    expect(renderRegistry(withPresets)).toContain(
      "{ category: 'code', slug: 'alpha-fast', meta: m2, preset: 'code/alpha' },",
    );
  });

  it('routes a preset to its host’s code, wherever the host lives', () => {
    expect(renderHost('code', withPresets)).toContain(
      "'alpha-fast': () => import('@/tools/code/alpha/Tool'),",
    );
    const pdf = renderHost('pdf', withPresets);
    expect(pdf).toContain("'alpha-for-pdf': () => import('@/tools/code/alpha/Tool'),");
    expect(pdf).toContain("'merge': () => import('@/tools/pdf/merge/Tool'),");
  });

  it('collects the fields of every host once, for checking preset values', () => {
    const source = renderPresetFields(withPresets);
    expect(source.match(/import \{ fields as/g)).toHaveLength(1);
    expect(source).toContain("import { fields as f0 } from '@/tools/code/alpha/options';");
    expect(source).toContain("'code/alpha': f0,");
    expect(renderPresetFields(tools)).toContain(
      'presetHostFields: Readonly<Record<string, Fields>> = {\n};',
    );
  });

  it('gives each category a client host with only its own tools, loaded lazily', () => {
    const host = renderHost('code', tools);
    expect(host.startsWith("'use client';")).toBe(true);
    expect(host).toContain("'alpha': () => import('@/tools/code/alpha/Tool'),");
    expect(host).not.toContain('merge');
  });

  it('still emits a host for a category with no tools', () => {
    expect(renderHost('text', tools)).toContain("createToolHost('text', {\n\n});");
  });

  it('is the same whatever order the folders were made in, on any machine', () => {
    const ids = ['code/zip', 'code/aac-to-mp3', 'code/a-b', 'code/ab', 'pdf/merge'];
    const sorted = ['code/a-b', 'code/aac-to-mp3', 'code/ab', 'code/zip', 'pdf/merge'];
    const tree = (order) =>
      makeTree(Object.assign({}, ...order.map((id) => toolFiles(...id.split('/')))));
    const forward = scanTools(tree(ids), CATEGORIES).tools;
    const backward = scanTools(tree([...ids].reverse()), CATEGORIES).tools;
    expect(forward.map((tool) => `${tool.category}/${tool.slug}`)).toEqual(sorted);
    expect(renderRegistry(backward)).toBe(renderRegistry(forward));

    // Danish collation puts "aa" after "z"; the registry must not follow the machine's locale.
    const danish = spawnSync(
      process.execPath,
      [
        '--input-type=module',
        '-e',
        `const { scanTools } = await import(${JSON.stringify(path.resolve(import.meta.dirname, 'generate-registry.mjs'))});
         const { tools } = scanTools(${JSON.stringify(tree(ids))}, ${JSON.stringify(CATEGORIES)});
         console.log(JSON.stringify(tools.map((tool) => tool.category + '/' + tool.slug)));`,
      ],
      { encoding: 'utf8', env: { ...process.env, LANG: 'da_DK.UTF-8', LC_ALL: 'da_DK.UTF-8' } },
    );
    expect(danish.stderr).toBe('');
    expect(JSON.parse(danish.stdout)).toEqual(sorted);
  });

  it('reads the category ids from the one file that owns them', () => {
    expect(readCategoryIds()).toEqual([
      'pdf',
      'image',
      'media',
      'code',
      'data',
      'text',
      'design',
      'calc',
      'security',
      'business',
      'social',
      'files',
    ]);
  });
});

describe('new:tool templates', () => {
  it('produces the contract files for every shell', () => {
    for (const shell of SHELLS) {
      const files = renderTool({
        category: 'text',
        slug: 'my-new-tool',
        shell,
        title: 'My New Tool',
      });
      expect(Object.keys(files).sort(), shell).toEqual(
        [
          'Tool.tsx',
          'logic.test.ts',
          'logic.ts',
          'meta.ts',
          // Every tool has one, even with no options yet, so a preset can point at it.
          'options.ts',
          'strings.ts',
        ].sort(),
      );
      expect(files['meta.ts']).toContain("slug: 'my-new-tool'");
      expect(files['meta.ts']).toContain("category: 'text'");
      expect(files['Tool.tsx'].startsWith("'use client';")).toBe(true);
      expect(files['Tool.tsx']).toContain('export default function MyNewTool()');
      expect(files['logic.ts']).not.toMatch(/from 'react'|@\/ui|@\/shells/);
      expect(files['logic.test.ts']).toContain("from 'vitest'");
    }
  });

  it('tells the author the description range validation enforces', () => {
    const tool = renderTool({ category: 'text', slug: 'my-new-tool', shell: 'text', title: 'X' });
    const preset = renderPreset({
      category: 'text',
      slug: 'my-preset',
      title: 'X',
      host: 'text/my-new-tool',
    });
    for (const meta of [tool['meta.ts'], preset['meta.ts']]) {
      expect(meta).toContain('One sentence, 100 to 160 characters');
    }
  });

  it('keeps every word in strings.ts, under the tool’s id', () => {
    for (const shell of SHELLS) {
      const files = renderTool({ category: 'text', slug: 'my-new-tool', shell, title: 'X' });
      expect(files['strings.ts'], shell).toContain("defineStrings('text/my-new-tool', {");
      // Whichever file shows the words takes them from the table.
      expect(
        [files['Tool.tsx'], files['logic.ts'], files['options.ts'] ?? ''].join('\n'),
        shell,
      ).toContain("import { s } from './strings';");
      if (files['options.ts']) {
        expect(files['options.ts'], shell).toContain('export const fields = {');
        expect(files['options.ts'], shell).not.toMatch(/from 'react'|@\/ui|@\/shells/);
        expect(files['Tool.tsx'], shell).toContain("import { fields } from './options';");
      }
    }
  });

  it('declares what a file tool takes, and leaves a note for the others', () => {
    const file = renderTool({ category: 'pdf', slug: 'x', shell: 'file', title: 'X' });
    expect(file['meta.ts']).toMatch(/^ {2}accepts: \{/m);
    expect(file['meta.ts']).toMatch(/^ {2}limits: \{ maxInputBytes:/m);
    // Placeholders that fail validation, not working values that would pass unread.
    expect(file['meta.ts']).toContain("kinds: ['TODO/kind'],");
    expect(file['meta.ts']).toContain("produces: { kinds: ['TODO/kind'] },");
    expect(file['meta.ts']).toMatch(/^ {4}relevance: -1,$/m);
    expect(file['meta.ts']).not.toContain("'*'");
    // The file types come from meta.ts, so the shell is given none.
    expect(file['Tool.tsx']).not.toContain('accept=');
    const text = renderTool({ category: 'text', slug: 'x', shell: 'text', title: 'X' });
    expect(text['meta.ts']).toMatch(/^ {2}\/\/ accepts: \{/m);
    expect(presetHostOf(text['meta.ts'])).toBeNull();
    expect(presetHostOf(file['meta.ts'])).toBeNull();
  });

  it('parses flags and positionals in any order', () => {
    expect(parseArgv(['text', 'zz', '--shell', 'file'])).toEqual({
      positional: ['text', 'zz'],
      flags: { shell: 'file' },
    });
    expect(parseArgv(['--shell', 'file', 'text', 'zz'])).toEqual({
      positional: ['text', 'zz'],
      flags: { shell: 'file' },
    });
    expect(parseArgv(['text', 'zz', '--title=A B', '--shell'])).toEqual({
      positional: ['text', 'zz'],
      flags: { title: 'A B', shell: undefined },
    });
  });

  it('keeps an equals sign inside an inline value', () => {
    expect(parseArgv(['text', 'zz', '--title=E=mc² helper']).flags).toEqual({
      title: 'E=mc² helper',
    });
  });

  it('refuses an option it does not know instead of ignoring it', () => {
    // --preset for --preset-of would otherwise scaffold a whole tool, not a preset.
    const result = spawnSync(
      process.execPath,
      [
        fileURLToPath(new URL('./new-tool.mjs', import.meta.url)),
        'text',
        'zz',
        '--preset',
        'text/x',
      ],
      { encoding: 'utf8' },
    );
    expect(result.status).toBe(1);
    expect(result.stderr).toContain('unknown option "--preset"');
  });

  it('marks placeholder copy so it cannot ship', () => {
    expect(
      renderTool({ category: 'text', slug: 'x', shell: 'text', title: 'X' })['meta.ts'],
    ).toContain('TODO:');
  });

  it('rejects an unknown shell', () => {
    expect(() => renderTool({ category: 'text', slug: 'x', shell: 'wizard', title: 'X' })).toThrow(
      /Unknown shell/,
    );
  });

  it('scaffolds a preset as meta.ts alone, pointing at its host', () => {
    const files = renderPreset({
      category: 'image',
      slug: 'jpg-to-png',
      title: 'JPG To PNG',
      host: 'image/image-converter',
    });
    expect(Object.keys(files)).toEqual(['meta.ts']);
    expect(presetHostOf(files['meta.ts'])).toBe('image/image-converter');
    expect(files['meta.ts']).toContain("slug: 'jpg-to-png'");
    expect(files['meta.ts']).toContain('TODO:');
    expect(files['meta.ts']).not.toMatch(/^ {2}(related|howItWorks|flags):/m);
  });

  it('explains why a tool cannot host a preset', () => {
    const root = makeTree({
      ...hostFiles('code', 'base64'),
      ...toolFiles('code', 'plain'),
      'code/decoder/meta.ts': presetMeta('code/base64'),
    });
    const { tools } = scanTools(root, CATEGORIES);
    expect(presetHostProblem('code/base64', tools, root)).toBeNull();
    expect(presetHostProblem('base64', tools, root)).toMatch(/not a tool id/);
    expect(presetHostProblem('code/missing', tools, root)).toMatch(/Build the host first/);
    expect(presetHostProblem('code/decoder', tools, root)).toMatch(
      /itself a preset of code\/base64\. Use --preset-of code\/base64/,
    );
    expect(presetHostProblem('code/plain', tools, root)).toMatch(
      /has no options\.ts.*Extract the host's fields into options\.ts in a separate PR/,
    );
  });

  it('finds every tool in the repository ready to host a preset', () => {
    // Every host tool exposes options.ts so presets can validate defaults without editing the host.
    const toolsDir = path.resolve(import.meta.dirname, '../src/tools');
    const { tools } = scanTools(toolsDir, readCategoryIds(path.resolve(import.meta.dirname, '..')));
    const hosts = tools.filter((tool) => tool.preset === null);
    expect(hosts.length).toBeGreaterThan(20);
    for (const tool of hosts) {
      const id = `${tool.category}/${tool.slug}`;
      expect(presetHostProblem(id, tools, toolsDir), id).toBeNull();
    }
  });

  it('writes any title as a string literal that still parses', async () => {
    const prettier = await import('prettier');
    const ts = (await import('typescript')).default;
    for (const title of ['Path C:\\', 'It\'s "quoted"', 'Two\nlines', 'Tab\there \u2028']) {
      for (const files of [
        renderTool({ category: 'text', slug: 'x', shell: 'text', title }),
        renderPreset({ category: 'text', slug: 'x', title, host: 'code/base64' }),
      ]) {
        const source = await prettier.format(files['meta.ts'], { parser: 'typescript' });
        const file = ts.createSourceFile('meta.ts', source, ts.ScriptTarget.Latest);
        let found;
        const visit = (node) => {
          if (ts.isPropertyAssignment(node) && node.name.getText(file) === 'title') {
            found = node.initializer.text;
          }
          ts.forEachChild(node, visit);
        };
        visit(file);
        expect(file.parseDiagnostics, title).toEqual([]);
        expect(found).toBe(title);
      }
    }
  });

  it('writes nothing at all when a file cannot be formatted', async () => {
    const parent = makeTree({});
    const dir = path.join(parent, 'text', 'x');
    const files = renderTool({ category: 'text', slug: 'x', shell: 'text', title: 'X' });
    await expect(
      writeToolFolder(dir, { ...files, 'logic.ts': 'export const = ;' }),
    ).rejects.toThrow();
    expect(existsSync(dir)).toBe(false);

    await writeToolFolder(dir, files);
    // The temporary folder is outside the repository, so Prettier uses its own defaults.
    expect(readFileSync(path.join(dir, 'meta.ts'), 'utf8')).toContain('title: "X",');
  });

  it('scaffolds an inspector that copes with a very long input', async () => {
    const dir = makeTree({});
    const files = renderTool({ category: 'text', slug: 'x', shell: 'inspector', title: 'X' });
    expect(files['logic.test.ts']).toContain("'a\\n'.repeat(500_000)");
    for (const name of ['strings.ts', 'logic.ts']) writeFileSync(path.join(dir, name), files[name]);
    const { inspect } = await import(path.join(dir, 'logic.ts'));
    const readout = inspect('a\n'.repeat(500_000));
    expect(readout.sections[0].rows[1].value).toBe('1 characters');
  });

  it('derives a readable title from the slug', () => {
    expect(titleFromSlug('merge-pdf')).toBe('Merge PDF');
    expect(titleFromSlug('json-to-csv')).toBe('JSON To CSV');
    expect(titleFromSlug('word-counter')).toBe('Word Counter');
  });
});

describe('the port the end-to-end suite uses', () => {
  it('is the same every time for one checkout', () => {
    expect(e2ePort('/work/checkout-a', {})).toBe(e2ePort('/work/checkout-a', {}));
    expect(e2ePort('/work/checkout-a/', {})).toBe(e2ePort('/work/checkout-a', {}));
  });

  it('differs between checkouts, so one never serves another’s tests', () => {
    const ports = new Set();
    for (let index = 0; index < 60; index += 1) ports.add(e2ePort(`/work/worktree-${index}`, {}));
    // Across sixty distinct checkout paths, an occasional collision is possible
    // and reported if the port is already bound; sharing by default is not.
    expect(ports.size).toBeGreaterThanOrEqual(58);
    for (const port of ports) {
      expect(port).toBeGreaterThanOrEqual(PORT_RANGE.first);
      expect(port).toBeLessThan(PORT_RANGE.first + PORT_RANGE.count);
    }
  });

  it('is E2E_PORT when that is set', () => {
    expect(e2ePort('/work/checkout-a', { E2E_PORT: '4411' })).toBe(4411);
    expect(e2ePort('/work/checkout-a', { E2E_PORT: '' })).toBe(e2ePort('/work/checkout-a', {}));
  });

  it('fails loudly on a port that is not one', () => {
    for (const bad of ['abc', '80', '70000', '4411.5']) {
      expect(() => e2ePort('/work/checkout-a', { E2E_PORT: bad }), bad).toThrow(/E2E_PORT must be/);
    }
  });
});

describe('checks for one tool', () => {
  const tools = [
    { category: 'code', slug: 'base64', preset: null },
    { category: 'code', slug: 'base64-decoder', preset: 'code/base64' },
  ];

  it('finds a tool by id, or says what is wrong with the id', () => {
    expect(findTool('code/base64', tools)).toBe(tools[0]);
    expect(findTool('base64', tools).message).toMatch(/not a tool id/);
    expect(findTool(undefined, tools).message).toMatch(/not a tool id/);
    expect(findTool('code/nope', tools).message).toBe('There is no tool at src/tools/code/nope/.');
  });

  it('runs the tool’s own unit tests and the validation of every meta', () => {
    expect(unitTestArgs(tools[0])).toEqual([
      'run',
      'src/tools/code/base64/',
      'src/site/registry.test.ts',
    ]);
    expect(unitTestArgs(tools[0], ['-t', 'decodes'])).toContain('decodes');
  });

  it('runs a preset’s host tests, because a preset has no code', () => {
    expect(unitTestArgs(tools[1])[1]).toBe('src/tools/code/base64/');
  });

  it('runs the tests of the engines the tool uses', () => {
    expect(unitTestArgs(tools[0], [], ['base64'])).toEqual([
      'run',
      'src/tools/code/base64/',
      'src/engines/base64/',
      'src/site/registry.test.ts',
    ]);
    const root = mkdtempSync(path.join(tmpdir(), 'engines-'));
    temporary.push(root);
    const files = {
      'src/tools/code/x/logic.ts':
        "import { a } from '@/engines/alpha';\nimport { s } from './strings';\n",
      'src/tools/code/x/parts/load.ts': "export const load = () => import('@/engines/gamma');\n",
      'src/engines/alpha/index.ts': "export { b } from '@/engines/beta';\n",
      'src/engines/beta/index.ts': 'export const b = 1;\n',
      'src/engines/gamma/index.ts': 'export const g = 1;\n',
      'src/engines/unused/index.ts': 'export const u = 1;\n',
    };
    for (const [file, content] of Object.entries(files)) {
      mkdirSync(path.dirname(path.join(root, file)), { recursive: true });
      writeFileSync(path.join(root, file), content);
    }
    expect(enginesUsedBy(path.join(root, 'src/tools/code/x'), root)).toEqual([
      'alpha',
      'beta',
      'gamma',
    ]);
    // The real tree: the CSV converter's logic calls the CSV engine.
    expect(
      enginesUsedBy(path.resolve(import.meta.dirname, '../src/tools/data/csv-json-converter')),
    ).toEqual(['csv']);
  });

  it('runs the page’s smoke and offline tests in every browser, chosen by title', () => {
    const [run, ...rest] = browserTestRuns(tools[0], {});
    expect(rest).toEqual([]);
    expect(run.slice(0, 3)).toEqual(['test', 'e2e/smoke.spec.ts', 'e2e/offline-all.spec.ts']);
    // The trailing space keeps "code/base64" from also choosing "code/base64-decoder".
    expect(run[run.indexOf('--grep') + 1]).toBe('tool code/base64 ');
    for (const project of [...CHROMIUM_PROJECTS, ...OTHER_BROWSER_PROJECTS, 'offline-all']) {
      expect(run).toContain(`--project=${project}`);
    }
  });

  it('can keep to Chromium, and adds the tool’s own spec when it has one', () => {
    const runs = browserTestRuns(tools[1], { chromiumOnly: true, hasOwnSpec: true });
    expect(runs).toHaveLength(2);
    expect(runs[0]).not.toContain('--project=firefox-desktop');
    expect(runs[1]).toEqual([
      'test',
      'src/tools/code/base64-decoder/tool.e2e.ts',
      '--project=desktop-light',
      '--project=phone-dark',
    ]);
  });
});

describe('pnpm serve', () => {
  const SERVE = path.resolve(import.meta.dirname, 'serve.mjs');

  /** Runs serve.mjs on `port` until it prints or exits; resolves with what happened. */
  function serve(port, dir) {
    return new Promise((resolve) => {
      const child = spawn(process.execPath, [SERVE, '--port', String(port), '--dir', dir]);
      let output = '';
      child.stdout.on('data', (data) => {
        output += data;
        if (output.includes('serve:')) {
          child.kill();
          resolve({ code: null, output });
        }
      });
      child.stderr.on('data', (data) => (output += data));
      child.on('exit', (code) => resolve({ code, output }));
    });
  }

  /** Something else holding `port` on one loopback address only. */
  function decoy(host) {
    return new Promise((resolve, reject) => {
      const server = createServer((_request, response) => response.end('DECOY'));
      server.once('error', reject);
      server.listen(0, host, () => resolve(server));
    });
  }

  it('refuses a port that another server holds on 127.0.0.1 only', async () => {
    const dir = makeTree({ 'index.html': '<!doctype html>' });
    const other = await decoy('127.0.0.1');
    try {
      const { port } = other.address();
      const result = await serve(port, dir);
      expect(result.code).toBe(1);
      expect(result.output).toMatch(new RegExp(`port ${port} is already in use`));
    } finally {
      other.close();
    }
  });

  it('answers a malformed address with 400 and keeps serving', async () => {
    const dir = makeTree({ 'index.html': '<!doctype html>home' });
    const server = createStaticServer({ dir });
    await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
    try {
      const base = `http://127.0.0.1:${server.address().port}`;
      const bad = await fetch(`${base}/%E0%A4%A`);
      expect(bad.status).toBe(400);
      expect(await bad.text()).toBe('Bad request');
      const home = await fetch(`${base}/`);
      expect(home.status).toBe(200);
      expect(await home.text()).toBe('<!doctype html>home');
    } finally {
      server.closeAllConnections();
      await new Promise((resolve) => server.close(resolve));
    }
  });
});

describe('tool interaction tests', () => {
  const ROOT = path.resolve(import.meta.dirname, '..');
  const toolsDir = path.join(ROOT, 'src', 'tools');
  const specs = [
    'e2e/tools.spec.ts',
    ...readdirSync(toolsDir).flatMap((category) =>
      readdirSync(path.join(toolsDir, category))
        .filter((slug) => existsSync(path.join(toolsDir, category, slug, 'tool.e2e.ts')))
        .map((slug) => `src/tools/${category}/${slug}/tool.e2e.ts`),
    ),
  ];

  it('are all watched for console errors and off-site requests from start to end', () => {
    expect(specs.length).toBeGreaterThan(1);
    const fromPlaywright = /import\s*\{[^}]*\btest\b[^}]*\}\s*from\s*'@playwright\/test'/;
    const fromSupport = /import\s*\{[^}]*\btest\b[^}]*\}\s*from\s*'(@e2e|\.)\/support'/;
    const unwatched = specs.filter((spec) => {
      const source = readFileSync(path.join(ROOT, spec), 'utf8');
      return fromPlaywright.test(source) || !fromSupport.test(source);
    });
    expect(unwatched, "import { test } from '@e2e/support', not '@playwright/test'").toEqual([]);
  });
});
