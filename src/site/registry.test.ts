import { execFileSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { CATEGORY_IDS, categories } from '@/content/categories';
import { categoryExampleIds, popularToolIds } from '@/content/popular';
import { registryEntries } from '@/generated/registry';
import { toolId } from '@/lib/tool';
import { siteConfig } from '@/site.config';
import {
  allTools,
  danglingRelated,
  exampleTools,
  findRegistryProblems,
  getTool,
  getToolById,
  presetShelvesInCategory,
  presetsOf,
  presetToolsInCategory,
  primaryToolsInCategory,
  relatedTools,
  toolCount,
  toolRuntime,
  toolsInCategory,
} from './registry';

const ROOT = path.resolve(import.meta.dirname, '..', '..');

/*
 * These checks run over every tool in the repository. A new tool is covered
 * the moment its folder exists; there is nothing to register by hand.
 */

describe('tool registry', () => {
  it('has valid metadata for every tool', () => {
    const problems = findRegistryProblems();
    const report = problems.map(
      ({ id, problems: list }) => `src/tools/${id}/meta.ts\n  - ${list.join('\n  - ')}`,
    );
    expect(report, report.join('\n')).toEqual([]);
  });

  it('reports two tools with one title as a problem, so the build refuses them too', () => {
    const [first, second] = registryEntries.filter((entry) => entry.preset === null);
    const clash = { ...second!, meta: { ...second!.meta, title: first!.meta.title.toUpperCase() } };
    const problems = findRegistryProblems([first!, clash]);
    expect(problems).toEqual([
      {
        id: `${clash.category}/${clash.slug}`,
        problems: [
          `title "${clash.meta.title}" is already the title of ${first!.category}/${first!.slug}: titles must be unique across the site`,
        ],
      },
    ]);
  });

  it('has unique ids', () => {
    const ids = registryEntries.map((entry) => `${entry.category}/${entry.slug}`);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it('has unique titles, so search results and listings are unambiguous', () => {
    const seen = new Map<string, string>();
    const clashes: string[] = [];
    for (const tool of allTools) {
      const key = tool.title.toLowerCase();
      const existing = seen.get(key);
      if (existing) clashes.push(`"${tool.title}" is used by both ${existing} and ${toolId(tool)}`);
      seen.set(key, toolId(tool));
    }
    expect(clashes).toEqual([]);
  });

  it('keeps at least one tool in every category (a static export cannot build an empty one)', () => {
    for (const id of CATEGORY_IDS) {
      expect(toolsInCategory(id).length, `category "${id}"`).toBeGreaterThan(0);
    }
  });

  it('describes every category exactly once', () => {
    expect(categories.map((category) => category.id)).toEqual([...CATEGORY_IDS]);
    for (const category of categories) {
      expect(category.description.length, category.id).toBeGreaterThan(80);
      expect(category.hue).toBeGreaterThanOrEqual(0);
      expect(category.hue).toBeLessThan(360);
    }
  });

  it('looks tools up by category and slug', () => {
    const [first] = allTools;
    expect(first).toBeDefined();
    expect(getTool(first!.category, first!.slug)).toBe(first);
    expect(getTool('code', 'no-such-tool')).toBeUndefined();
  });

  it('suggests related tools that exist, never the tool itself', () => {
    for (const tool of allTools) {
      const related = relatedTools(tool);
      expect(related.length, toolId(tool)).toBeLessThanOrEqual(6);
      expect(related.map(toolId)).not.toContain(toolId(tool));
      expect(new Set(related.map(toolId)).size).toBe(related.length);
      for (const other of related) expect(getTool(other.category, other.slug)).toBe(other);
    }
  });

  it('reports related ids that point at tools not built yet (information, not a failure)', () => {
    const dangling = danglingRelated();
    const count = dangling.reduce((sum, entry) => sum + entry.missing.length, 0);
    if (count > 0) {
      console.warn(
        `${count} related link(s) point at tools that do not exist yet:\n` +
          dangling.map((entry) => `  ${entry.id} -> ${entry.missing.join(', ')}`).join('\n'),
      );
    }
    expect(Array.isArray(dangling)).toBe(true);
  });

  it('features only well-formed ids on the home page', () => {
    for (const id of popularToolIds) expect(id).toMatch(/^[a-z]+\/[a-z0-9-]+$/);
    expect(new Set(popularToolIds).size).toBe(popularToolIds.length);
  });
});

describe('preset routes', () => {
  const presets = allTools.filter((tool) => tool.preset);

  it('exist, so the checks below have something to check', () => {
    expect(presets.map(toolId)).toEqual(
      expect.arrayContaining(['code/base64-decoder', 'data/json-to-csv']),
    );
  });

  it('are routes like any other: listed, searchable, in their own category', () => {
    for (const preset of presets) {
      expect(getToolById(toolId(preset))).toBe(preset);
      expect(toolsInCategory(preset.category)).toContain(preset);
    }
  });

  it('run a real tool’s code and carry its flags', () => {
    for (const preset of presets) {
      const host = getToolById(preset.host);
      expect(host, `${toolId(preset)} -> ${preset.host}`).toBeDefined();
      expect(host!.preset, `${preset.host} must not be a preset itself`).toBeUndefined();
      expect(host!.host).toBe(preset.host);
      expect(preset.flags).toEqual(host!.flags);
      expect(preset.howItWorks.length).toBeGreaterThanOrEqual(2);
    }
  });

  it('hand their values to the tool as its starting point', () => {
    const decoder = getToolById('code/base64-decoder')!;
    expect(toolRuntime(decoder)).toMatchObject({
      id: 'code/base64-decoder',
      host: 'code/base64',
      title: 'Base64 Decoder',
      initialValues: { mode: 'decode' },
    });
    expect(toolRuntime(getToolById('code/base64')!).initialValues).toBeUndefined();
  });

  it('offer their host first, and are offered by it', () => {
    for (const preset of presets) {
      expect(relatedTools(preset)[0], toolId(preset)).toBe(getToolById(preset.host));
      expect(presetsOf(preset.host)).toContain(preset);
    }
    expect(relatedTools(getToolById('code/base64')!, 20).map(toolId)).toContain(
      'code/base64-decoder',
    );
    expect(presetsOf('code/json-formatter')).toEqual([]);
  });
});

describe('a category, split into its own tools and its presets', () => {
  it('divides every category in two with nothing lost and nothing repeated', () => {
    for (const { id } of categories) {
      const primary = primaryToolsInCategory(id);
      const presets = presetToolsInCategory(id);
      expect(
        primary.every((tool) => !tool.preset && tool.category === id),
        id,
      ).toBe(true);
      expect(
        presets.every((tool) => tool.preset && tool.category === id),
        id,
      ).toBe(true);
      expect([...primary, ...presets].map(toolId).toSorted(), id).toEqual(
        toolsInCategory(id).map(toolId).toSorted(),
      );
      expect(primary.length + presets.length, id).toBe(toolCount(id));
      // A category page needs cards to show: a category of presets alone would be empty.
      expect(primary.length, id).toBeGreaterThan(0);
    }
  });

  it('keeps both halves in title order', () => {
    for (const { id } of categories) {
      for (const half of [primaryToolsInCategory(id), presetToolsInCategory(id)]) {
        const titles = half.map((tool) => tool.title);
        expect(titles, id).toEqual(titles.toSorted((a, b) => a.localeCompare(b)));
      }
    }
  });

  it('shelves every preset of a category once, under the tool it opens', () => {
    for (const { id } of categories) {
      const shelves = presetShelvesInCategory(id);
      expect(shelves.flatMap((shelf) => shelf.presets.map(toolId)).toSorted(), id).toEqual(
        presetToolsInCategory(id).map(toolId).toSorted(),
      );
      for (const { host, presets } of shelves) {
        expect(host, id).toBeDefined();
        expect(host?.preset, id).toBeUndefined();
        expect(presets.length, id).toBeGreaterThan(0);
        for (const preset of presets) expect(preset.host, toolId(preset)).toBe(toolId(host!));
      }
      const hosts = shelves.map((shelf) => toolId(shelf.host!));
      expect(new Set(hosts).size, id).toBe(hosts.length);
    }
  });

  it('puts the tool with the most presets first, and shelves a host from another category', () => {
    const image = presetShelvesInCategory('image');
    // Image Effects opens nineteen routes, one for each of its effects but the looks' default.
    expect(toolId(image[0]!.host!)).toBe('image/image-effects');
    expect(image[0]!.presets).toHaveLength(19);
    const sizes = image.map((shelf) => shelf.presets.length);
    expect(sizes).toEqual(sizes.toSorted((a, b) => b - a));
    // "Strip Image Metadata" is an image route that opens a security tool.
    expect(image.map((shelf) => toolId(shelf.host!))).toContain('security/exif-remover');
  });
});

describe('what a tool page tells its tool', () => {
  it('expands the declared file kinds into what a file input understands', () => {
    const runtime = toolRuntime(getToolById('data/json-to-csv')!);
    expect(runtime.files).toEqual({
      accept: ['application/json', 'text/json', '.json'],
      minFiles: 1,
      maxFiles: 1,
    });
  });

  it('says nothing about files for a tool that takes none', () => {
    const runtime = toolRuntime(getToolById('calc/unit-converter')!);
    expect(runtime.files).toBeUndefined();
    expect(runtime.id).toBe('calc/unit-converter');
    expect(runtime.host).toBe('calc/unit-converter');
  });

  it('is plain data, because it crosses from the server to the browser', () => {
    for (const tool of allTools) {
      const runtime = toolRuntime(tool);
      expect(JSON.parse(JSON.stringify(runtime)), toolId(tool)).toEqual(runtime);
    }
  });
});

function filesNamed(dir: string, wanted: (name: string) => boolean, out: string[] = []): string[] {
  for (const name of readdirSync(dir)) {
    const full = path.join(dir, name);
    if (statSync(full).isDirectory()) {
      if (name !== 'generated') filesNamed(full, wanted, out);
    } else if (wanted(name)) out.push(full);
  }
  return out;
}

describe('strings', () => {
  const SRC = path.join(ROOT, 'src');
  const declarations = filesNamed(SRC, (name) => /\.tsx?$/.test(name) && !/\.test\./.test(name))
    .flatMap((file) =>
      [...readFileSync(file, 'utf8').matchAll(/\bdefineStrings\(\s*'([^']+)'/g)].map((match) => ({
        file: path.relative(SRC, file).split(path.sep).join('/'),
        namespace: match[1]!,
      })),
    )
    .filter(({ file }) => file !== 'lib/strings.ts');

  it('gives every table a namespace of its own', () => {
    const seen = new Map<string, string>();
    const clashes: string[] = [];
    for (const { file, namespace } of declarations) {
      const other = seen.get(namespace);
      if (other) clashes.push(`"${namespace}" is declared in both ${other} and ${file}`);
      seen.set(namespace, file);
    }
    expect(clashes).toEqual([]);
    expect(declarations.length).toBeGreaterThan(40);
  });

  it('keeps a tool’s words in its strings.ts, under the tool’s id', () => {
    for (const { file, namespace } of declarations) {
      const tool = /^tools\/([^/]+\/[^/]+)\/(.+)$/.exec(file);
      if (tool) {
        expect(tool[2], file).toBe('strings.ts');
        expect(namespace, file).toBe(tool[1]);
      }
      const engine = /^engines\/([^/]+)\/(.+)$/.exec(file);
      if (engine) {
        expect(engine[2], file).toBe('strings.ts');
        expect(namespace, file).toBe(`engines/${engine[1]}`);
      }
      if (!tool && !engine) expect(file, namespace).toMatch(/^strings\//);
    }
  });

  it('has a table for every tool that has code', () => {
    for (const entry of registryEntries) {
      if (entry.preset !== null) continue;
      const id = `${entry.category}/${entry.slug}`;
      expect(
        declarations.some((declaration) => declaration.namespace === id),
        `src/tools/${id}/strings.ts`,
      ).toBe(true);
    }
  });
});

describe('import-time side effects', () => {
  /*
   * package.json declares the project free of them ("sideEffects"), which is
   * what lets the bundler leave out the shells and components a page does not
   * use. A module imported only to make something happen would be dropped
   * without a word, so there must be none.
   */
  it('are never what a module is imported for, except a stylesheet', () => {
    const offenders: string[] = [];
    for (const file of filesNamed(path.join(ROOT, 'src'), (name) => /\.tsx?$/.test(name))) {
      for (const match of readFileSync(file, 'utf8').matchAll(/^import\s+['"]([^'"]+)['"]/gm)) {
        if (!match[1]!.endsWith('.css')) {
          offenders.push(`${path.relative(ROOT, file)} imports "${match[1]}" for its effect`);
        }
      }
    }
    expect(offenders).toEqual([]);
    const manifest = JSON.parse(readFileSync(path.join(ROOT, 'package.json'), 'utf8')) as {
      sideEffects?: unknown;
    };
    expect(manifest.sideEffects).toEqual(['**/*.css']);
  });
});

/*
 * Only what git tracks: a checkout can hold other checkouts (agents' worktrees
 * under .claude/), build output and reports, none of which is this
 * repository's source and each of which may carry the name legitimately.
 */
function trackedSourceFiles(): string[] {
  return execFileSync('git', ['ls-files', '-z', '--cached'], { cwd: ROOT, encoding: 'utf8' })
    .split('\0')
    .filter((file) => /\.(ts|tsx|mjs|css|json|md|svg|yml|yaml|html|txt)$/.test(file))
    .filter((file) => path.basename(file) !== 'pnpm-lock.yaml')
    .filter((file) => existsSync(path.join(ROOT, file)));
}

describe('site identity', () => {
  it('lives only in src/site.config.ts', () => {
    const name = siteConfig.name.toLowerCase();
    const files = trackedSourceFiles();
    expect(files).toContain('src/site.config.ts');
    const offenders = files
      .filter((file) => file !== 'src/site.config.ts')
      .filter((file) => readFileSync(path.join(ROOT, file), 'utf8').toLowerCase().includes(name));
    expect(offenders, 'Import siteConfig instead of writing the name').toEqual([]);
  });

  it('keeps indexing off unless explicitly enabled', () => {
    expect(siteConfig.allowIndexing).toBe(process.env.NEXT_PUBLIC_ALLOW_INDEXING === 'true');
    expect(siteConfig.url).not.toMatch(/\/$/);
  });
});

describe('exampleTools', () => {
  it('gives every category three tools of its own for the home overview', () => {
    for (const category of categories) {
      const examples = exampleTools(category.id, categoryExampleIds[category.id]);
      expect(examples, category.id).toHaveLength(Math.min(3, toolsInCategory(category.id).length));
      for (const tool of examples) expect(tool.category).toBe(category.id);
      expect(new Set(examples.map(toolId)).size).toBe(examples.length);
    }
  });

  it('lists only curated examples that exist in their category', () => {
    for (const [category, ids] of Object.entries(categoryExampleIds)) {
      for (const id of ids) {
        expect(getToolById(id)?.category, id).toBe(category);
      }
    }
  });

  it('skips unknown and foreign ids and fills from the category, presets last', () => {
    const examples = exampleTools('pdf', ['pdf/not-a-tool', 'code/base64', 'pdf/merge-pdf'], 3);
    expect(examples.map(toolId)[0]).toBe('pdf/merge-pdf');
    expect(examples).toHaveLength(3);
    expect(examples.slice(1).every((tool) => !tool.preset)).toBe(true);
  });
});
