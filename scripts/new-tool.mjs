#!/usr/bin/env node
/**
 * Scaffolds a tool folder: a working stub for the chosen shell, or a preset of
 * a tool that already exists.
 *
 *   pnpm new:tool <category> <slug> [--shell <pattern>] [--title "Title"]
 *   pnpm new:tool <category> <slug> --preset-of <category>/<slug> [--title "Title"]
 *
 *   pnpm new:tool text slug-generator --shell text
 *   pnpm new:tool image image-cropper --shell file --title "Crop Image"
 *   pnpm new:tool image jpg-to-png --preset-of image/image-converter
 *
 * Shells: text, file, generator, calculator, inspector, visual.
 *
 * A stub runs straight away in `pnpm dev`, typechecks, lints and has a passing
 * logic test. A preset is meta.ts alone: its page renders the host tool with
 * the values it names. Either way the copy in meta.ts is marked "TODO:", and
 * the registry test (and the production build) fail until it has been written
 * for real.
 */
import { existsSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { generate, OPTIONS_FILE, readCategoryIds, scanTools } from './generate-registry.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export const SHELLS = ['text', 'file', 'generator', 'calculator', 'inspector', 'visual'];
const SLUG_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const TOOL_ID_PATTERN = /^[a-z]+\/[a-z0-9]+(?:-[a-z0-9]+)*$/;

const ACRONYMS = new Set(
  'pdf csv tsv json xml yaml url uri qr css html sql jwt uuid zip png jpg jpeg svg gif webp mp3 mp4 wav ocr utm hex rgb hsl exif api id'.split(
    ' ',
  ),
);

export function titleFromSlug(slug) {
  return slug
    .split('-')
    .map((word) =>
      ACRONYMS.has(word) ? word.toUpperCase() : word[0].toUpperCase() + word.slice(1),
    )
    .join(' ');
}

function pascal(slug) {
  return slug
    .split('-')
    .map((word) => word[0].toUpperCase() + word.slice(1))
    .join('');
}

/**
 * `text` as the inside of a single-quoted TypeScript string. JSON escapes the
 * backslashes, double quotes and control characters; a single quote is
 * escaped by hand and an escaped double quote is unescaped, as it needs none.
 */
const quoted = (text) =>
  JSON.stringify(text)
    .slice(1, -1)
    .replace(/\\"/g, '"')
    .replace(/'/g, "\\'")
    .replace(/\u2028/g, '\\u2028')
    .replace(/\u2029/g, '\\u2029');

/** The copy every route needs, whether it is a tool or a preset. */
function copyFields({ category, slug, title }) {
  return `  slug: '${slug}',
  category: '${category}',
  title: '${quoted(title)}',
  // One sentence, 100 to 160 characters, shown in listings and as the meta description.
  description: 'TODO: say in one sentence what this tool does and for whom it is useful.',
  // One or two paragraphs (120 to 900 characters) for the tool page. Separate paragraphs with \\n\\n.
  intro:
    'TODO: describe what the tool does, when someone would reach for it, and anything notable about how it behaves. Write for a person, not a search engine, and do not mention the name of the site.',
  // Lowercase words people might search for that are NOT already in the title.
  keywords: ['todo', 'add synonyms', 'and related terms'],`;
}

const FAQ = `  faq: [
    {
      q: 'TODO: a question a real person would ask about this tool?',
      a: 'TODO: a direct answer in one to three sentences.',
    },
    {
      q: 'TODO: a second question, for example about limits or privacy?',
      a: 'TODO: a direct answer in one to three sentences.',
    },
  ],`;

/** How a tool that takes files says so. Tools that take none get it as a comment. */
const FILE_CONTRACT = {
  // Every placeholder below fails validation until it is replaced: a tool left
  // claiming every file type would be offered for any file anyone drops.
  file: `  // What the tool takes and makes. The page offers these file types, and the
  // site can offer the tool to someone holding one. See docs/ADDING_A_TOOL.md.
  accepts: {
    kinds: ['TODO/kind'],
    action: 'TODO name the action',
    intent: 'convert',
    // TODO: 0 to 100, from the relevance table in docs/ADDING_A_TOOL.md.
    relevance: -1,
  },
  produces: { kinds: ['TODO/kind'] },
  // The largest file the tool takes. More is refused with a message, unread.
  limits: { maxInputBytes: 200 * 1024 * 1024 },`,
  other: `  // If the tool takes a file or recognises pasted text, declare it, and what it
  // makes, so the site can offer the tool for that input (docs/ADDING_A_TOOL.md):
  // accepts: { kinds: ['application/json'], maxFiles: 1, action: 'Format', intent: 'edit', relevance: 60 },
  // produces: { kinds: ['application/json'] },
  // limits: { maxTextBytes: 5 * 1024 * 1024 },`,
};

function meta({ category, slug, title, shell }) {
  return `import { defineTool } from '@/lib/tool';

export default defineTool({
${copyFields({ category, slug, title })}
  // Ids (category/slug) of tools someone might want next. They may not exist yet.
  related: ['${category}/todo-first-related-tool', '${category}/todo-second-related-tool'],
  // flags: { heavy: true, needsWorker: true },
  howItWorks: [
    'TODO: first step or fact about how the tool works, in plain language.',
    'TODO: second step or fact. Two to six entries in total.',
  ],
${FAQ}
${shell === 'file' ? FILE_CONTRACT.file : FILE_CONTRACT.other}
});
`;
}

/** meta.ts for a route that renders `host` with different starting values. */
export function renderPreset({ category, slug, title, host }) {
  return {
    'meta.ts': `import { defineTool } from '@/lib/tool';

/*
 * A preset: this route renders ${host} with the values below as its
 * starting point. It has no code of its own. The copy must be written for this
 * route, not adapted from the host's: validation rejects near-duplicates.
 */
export default defineTool({
${copyFields({ category, slug, title })}
${FAQ}
  // The host's options this route starts with. Names and values are checked
  // against src/tools/${host}/${OPTIONS_FILE}; anything left out keeps the host's default.
  preset: { of: '${host}', values: {} },
  // If the host declares \`accepts\`, this route needs its own: its own action
  // and the file kinds it is for, which must be among the host's.
  // accepts: { kinds: ['image/jpeg'], action: 'Convert to PNG', intent: 'convert', relevance: 70 },
  // produces: { kinds: ['image/png'] },
});
`,
  };
}

const strings = (id, entries) => `import { defineStrings } from '@/lib/strings';

/** Every word this tool shows. Use them as s.<key>; lint rejects text written anywhere else. */
export const s = defineStrings('${id}', {
${entries}
});
`;

const TEMPLATES = {
  text: ({ slug, id }) => ({
    'strings.ts': strings(
      id,
      `  trimLines: 'Trim each line',
  inputLabel: 'Input',
  outputLabel: 'Output',
  sample: '  replace this  \\n  with a realistic sample  ',`,
    ),
    'options.ts': `import { field, type Fields, type FieldValues } from '@/lib/fields';
import { s } from './strings';

/** The tool's options. Kept here, free of React, so a preset route can be checked against them. */
export const fields = {
  trimLines: field.toggle(s.trimLines, true),
} satisfies Fields;

export type Options = FieldValues<typeof fields>;
`,
    'logic.ts': `import type { Options } from './options';

/** Replace with the real transformation. Keep it pure: text in, text out. */
export function transform(input: string, options: Options): string {
  return options.trimLines
    ? input
        .split('\\n')
        .map((line) => line.trim())
        .join('\\n')
    : input;
}
`,
    'logic.test.ts': `import { describe, expect, it } from 'vitest';
import { transform } from './logic';

describe('transform', () => {
  it('trims each line when asked', () => {
    expect(transform('  a  \\n b', { trimLines: true })).toBe('a\\nb');
  });

  it('leaves the text alone otherwise', () => {
    expect(transform('  a  ', { trimLines: false })).toBe('  a  ');
  });

  it('handles empty input', () => {
    expect(transform('', { trimLines: true })).toBe('');
  });
});
`,
    'Tool.tsx': `'use client';

import { TextTransformShell } from '@/shells';
import { transform } from './logic';
import { fields } from './options';
import { s } from './strings';

export default function ${pascal(slug)}() {
  return (
    <TextTransformShell
      fields={fields}
      sample={s.sample}
      input={{ label: s.inputLabel }}
      output={{ label: s.outputLabel, filename: 'output.txt' }}
      transform={(input, options) => transform(input, options)}
    />
  );
}
`,
  }),

  file: ({ slug, id }) => ({
    'strings.ts': strings(
      id,
      `  suffix: 'File name suffix',
  action: 'Convert',
  reading: 'Reading',`,
    ),
    'options.ts': `import { field, type Fields, type FieldValues } from '@/lib/fields';
import { s } from './strings';

/** The tool's options. Kept here, free of React, so a preset route can be checked against them. */
export const fields = {
  suffix: field.text(s.suffix, '-copy'),
} satisfies Fields;

export type Options = FieldValues<typeof fields>;
`,
    'logic.ts': `import { withSuffix } from '@/lib/files';
import type { Options } from './options';

/** Replace with the real work. Keep byte-level logic here so it can be tested. */
export function outputName(inputName: string, options: Options): string {
  return withSuffix(inputName, options.suffix || '-copy');
}

export function process(bytes: Uint8Array): Uint8Array {
  return bytes;
}
`,
    'logic.test.ts': `import { describe, expect, it } from 'vitest';
import { outputName, process } from './logic';

describe('outputName', () => {
  it('adds the suffix before the extension', () => {
    expect(outputName('photo.png', { suffix: '-done' })).toBe('photo-done.png');
  });

  it('falls back to a default suffix', () => {
    expect(outputName('photo.png', { suffix: '' })).toBe('photo-copy.png');
  });
});

describe('process', () => {
  it('returns the bytes', () => {
    expect(process(new Uint8Array([1, 2, 3]))).toEqual(new Uint8Array([1, 2, 3]));
  });
});
`,
    // No \`accept\` prop: the shell takes the file types from \`accepts\` in meta.ts.
    'Tool.tsx': `'use client';

import { bytesToBlob, readBytes } from '@/lib/files';
import { FileConverterShell } from '@/shells';
import { outputName, process } from './logic';
import { fields } from './options';
import { s } from './strings';

export default function ${pascal(slug)}() {
  return (
    <FileConverterShell
      fields={fields}
      actionLabel={s.action}
      convert={async (file, options, { signal, progress }) => {
        progress(null, s.reading);
        const bytes = await readBytes(file);
        signal.throwIfAborted();
        return { name: outputName(file.name, options), blob: bytesToBlob(process(bytes), file.type) };
      }}
    />
  );
}
`,
  }),

  generator: ({ slug, id }) => ({
    'strings.ts': strings(
      id,
      `  length: 'Length',
  characters: 'characters',
  noun: 'value',`,
    ),
    'options.ts': `import { field, type Fields, type FieldValues } from '@/lib/fields';
import { s } from './strings';

/** The tool's options. Kept here, free of React, so a preset route can be checked against them. */
export const fields = {
  length: field.slider(s.length, 16, { min: 1, max: 64, step: 1, unit: s.characters }),
} satisfies Fields;

export type Options = FieldValues<typeof fields>;
`,
    'logic.ts': `import type { Options } from './options';

const ALPHABET = '0123456789abcdef';

/** Replace with the real generator. Use crypto.getRandomValues for randomness. */
export function generateValue(options: Options, random: (max: number) => number = secureIndex): string {
  let out = '';
  for (let index = 0; index < Math.max(1, Math.round(options.length)); index += 1) {
    out += ALPHABET[random(ALPHABET.length)];
  }
  return out;
}

function secureIndex(max: number): number {
  // 256 is a multiple of 16, so the modulo introduces no bias here.
  return (crypto.getRandomValues(new Uint8Array(1))[0] ?? 0) % max;
}
`,
    'logic.test.ts': `import { describe, expect, it } from 'vitest';
import { generateValue } from './logic';

describe('generateValue', () => {
  it('has the requested length and alphabet', () => {
    expect(generateValue({ length: 32 })).toMatch(/^[0-9a-f]{32}$/);
  });

  it('is determined by the random source', () => {
    expect(generateValue({ length: 4 }, () => 10)).toBe('aaaa');
  });

  it('never returns an empty string', () => {
    expect(generateValue({ length: 0 })).toHaveLength(1);
  });
});
`,
    'Tool.tsx': `'use client';

import { GeneratorShell } from '@/shells';
import { generateValue } from './logic';
import { fields } from './options';
import { s } from './strings';

export default function ${pascal(slug)}() {
  return (
    <GeneratorShell
      fields={fields}
      noun={s.noun}
      bulk={{ default: 1, max: 100 }}
      filename="values.txt"
      generate={(options) => generateValue(options)}
    />
  );
}
`,
  }),

  calculator: ({ slug, id }) => ({
    'strings.ts': strings(
      id,
      `  first: 'First number',
  second: 'Second number',
  enterBoth: 'Enter both numbers.',
  total: 'Total',
  working: 'Working',
  formula: 'Formula',
  sum: (first: string, second: string, total: string) => \`\${first} + \${second} = \${total}\`,`,
    ),
    'options.ts': `import { field, type Fields, type FieldValues } from '@/lib/fields';
import { s } from './strings';

/** The form. Kept here, free of React, so a preset route can be checked against it. */
export const fields = {
  first: field.number(s.first, 2),
  second: field.number(s.second, 3),
} satisfies Fields;

export type Inputs = FieldValues<typeof fields>;
`,
    'logic.ts': `import { ToolError } from '@/lib/errors';
import { formatNumber } from '@/lib/format';
import type { Readout } from '@/lib/readout';
import type { Inputs } from './options';
import { s } from './strings';

/** Replace with the real calculation. Keep the maths separate from the readout. */
export function add(inputs: Inputs): number {
  if (!Number.isFinite(inputs.first) || !Number.isFinite(inputs.second)) {
    throw new ToolError(s.enterBoth);
  }
  return inputs.first + inputs.second;
}

export function calculate(inputs: Inputs): Readout {
  const total = add(inputs);
  return {
    sections: [
      { kind: 'stats', stats: [{ label: s.total, value: formatNumber(total) }] },
      {
        kind: 'rows',
        title: s.working,
        rows: [
          {
            label: s.formula,
            value: s.sum(formatNumber(inputs.first), formatNumber(inputs.second), formatNumber(total)),
            mono: true,
            copy: true,
          },
        ],
      },
    ],
  };
}
`,
    'logic.test.ts': `import { describe, expect, it } from 'vitest';
import { ToolError } from '@/lib/errors';
import { add, calculate } from './logic';

describe('add', () => {
  it('adds', () => {
    expect(add({ first: 2, second: 3 })).toBe(5);
    expect(add({ first: -2, second: 0.5 })).toBe(-1.5);
  });

  it('rejects missing numbers', () => {
    expect(() => add({ first: Number.NaN, second: 1 })).toThrow(ToolError);
  });
});

describe('calculate', () => {
  it('leads with the total', () => {
    const [first] = calculate({ first: 2, second: 3 }).sections;
    expect(first?.kind === 'stats' && first.stats[0]).toEqual({ label: 'Total', value: '5' });
  });
});
`,
    'Tool.tsx': `'use client';

import { CalculatorShell } from '@/shells';
import { calculate } from './logic';
import { fields } from './options';

export default function ${pascal(slug)}() {
  return <CalculatorShell fields={fields} compute={calculate} />;
}
`,
  }),

  inspector: ({ slug, id }) => ({
    'strings.ts': strings(
      id,
      `  inputLabel: 'Input',
  sample: 'Replace this\\nwith a realistic sample',
  examined: (characters: string) => \`\${characters} characters examined.\`,
  shape: 'Shape',
  lines: 'Lines',
  longestLine: 'Longest line',
  characters: (count: number) => \`\${count} characters\`,`,
    ),
    'logic.ts': `import { formatNumber } from '@/lib/format';
import type { Readout } from '@/lib/readout';
import { s } from './strings';

/** Replace with the real analysis. Return a structured Readout; the shell renders it. */
export function inspect(text: string): Readout {
  const lines = text.split('\\n');
  return {
    summary: { tone: 'info', text: s.examined(formatNumber(text.length, 0)) },
    sections: [
      {
        kind: 'rows',
        title: s.shape,
        rows: [
          { label: s.lines, value: formatNumber(lines.length, 0), mono: true },
          {
            label: s.longestLine,
            // A reduce, not Math.max(...lines): spreading half a million lines overflows the stack.
            value: s.characters(lines.reduce((longest, line) => Math.max(longest, line.length), 0)),
            mono: true,
          },
        ],
      },
    ],
  };
}
`,
    'logic.test.ts': `import { describe, expect, it } from 'vitest';
import { inspect } from './logic';

describe('inspect', () => {
  it('reports the shape of the text', () => {
    const readout = inspect('ab\\ncdef');
    expect(readout.summary?.text).toBe('7 characters examined.');
    const [section] = readout.sections;
    expect(section?.kind === 'rows' && section.rows.map((row) => row.value)).toEqual(['2', '4 characters']);
  });

  it('handles a single empty line', () => {
    expect(inspect('').sections).toHaveLength(1);
  });

  it('copes with a very long paste', () => {
    const [section] = inspect('a\\n'.repeat(500_000)).sections;
    expect(section?.kind === 'rows' && section.rows[1]?.value).toBe('1 characters');
  });
});
`,
    // No options yet, but the file is there: a preset of this tool needs it,
    // and a preset branch may not add it to another tool's folder.
    'options.ts': `import type { Fields } from '@/lib/fields';

export const fields = {} satisfies Fields;
`,
    'Tool.tsx': `'use client';

import { InspectorShell } from '@/shells';
import { inspect } from './logic';
import { fields } from './options';
import { s } from './strings';

export default function ${pascal(slug)}() {
  return (
    <InspectorShell
      fields={fields}
      input={{ label: s.inputLabel, sample: s.sample }}
      inspect={({ text }) => inspect(text)}
    />
  );
}
`,
  }),

  visual: ({ slug, id }) => ({
    'strings.ts': strings(
      id,
      `  size: 'Size',
  color: 'Color',
  background: 'Background',
  alt: 'Preview of the generated image',`,
    ),
    'options.ts': `import { field, type Fields, type FieldValues } from '@/lib/fields';
import { s } from './strings';

/** The controls. Kept here, free of React, so a preset route can be checked against them. */
export const fields = {
  size: field.slider(s.size, 60, { min: 10, max: 100, step: 1, unit: '%' }),
  color: field.color(s.color, '#0b7c78'),
  background: field.color(s.background, '#ffffff'),
} satisfies Fields;

export type Options = FieldValues<typeof fields>;
`,
    'logic.ts': `export type Size = { width: number; height: number };

/** Replace with the real geometry. Keep layout maths here so it can be tested. */
export function centredBox(canvas: Size, fraction: number): { x: number; y: number; width: number; height: number } {
  const share = Math.min(1, Math.max(0, fraction));
  const width = canvas.width * share;
  const height = canvas.height * share;
  return { x: (canvas.width - width) / 2, y: (canvas.height - height) / 2, width, height };
}
`,
    'logic.test.ts': `import { describe, expect, it } from 'vitest';
import { centredBox } from './logic';

describe('centredBox', () => {
  it('centres a box of the given share', () => {
    expect(centredBox({ width: 200, height: 100 }, 0.5)).toEqual({ x: 50, y: 25, width: 100, height: 50 });
  });

  it('clamps the share to the canvas', () => {
    expect(centredBox({ width: 200, height: 100 }, 3)).toEqual({ x: 0, y: 0, width: 200, height: 100 });
  });
});
`,
    'Tool.tsx': `'use client';

import { VisualShell } from '@/shells';
import { centredBox } from './logic';
import { fields } from './options';
import { s } from './strings';

export default function ${pascal(slug)}() {
  return (
    <VisualShell
      fields={fields}
      canvas={{
        size: () => ({ width: 1200, height: 630 }),
        filename: '${slug}',
        alt: s.alt,
        draw: (context, values, { width, height }) => {
          context.fillStyle = values.background;
          context.fillRect(0, 0, width, height);
          const box = centredBox({ width, height }, values.size / 100);
          context.fillStyle = values.color;
          context.fillRect(box.x, box.y, box.width, box.height);
        },
      }}
    />
  );
}
`,
  }),
};

/** The files of a new tool, as { filename: content }. */
export function renderTool({ category, slug, shell, title }) {
  const template = TEMPLATES[shell];
  if (!template) throw new Error(`Unknown shell "${shell}". Choose one of: ${SHELLS.join(', ')}`);
  const id = `${category}/${slug}`;
  return {
    'meta.ts': meta({ category, slug, title, shell }),
    ...template({ category, slug, title, id }),
  };
}

/**
 * Why `host` cannot be given a preset, or null when it can. `tools` is the
 * result of scanning src/tools.
 */
export function presetHostProblem(host, tools, toolsDir) {
  if (!TOOL_ID_PATTERN.test(host))
    return `"${host}" is not a tool id. Write it as <category>/<slug>.`;
  const found = tools.find((tool) => `${tool.category}/${tool.slug}` === host);
  if (!found) return `there is no tool at src/tools/${host}/. Build the host first.`;
  if (found.preset !== null) {
    return `${host} is itself a preset of ${found.preset}. Use --preset-of ${found.preset}.`;
  }
  if (!existsSync(path.join(toolsDir, host, OPTIONS_FILE))) {
    return `src/tools/${host}/ has no ${OPTIONS_FILE}, so preset values cannot be checked. Extract the host's fields into ${OPTIONS_FILE} in a separate PR (or pass --edit ${host}).`;
  }
  return null;
}

/**
 * Formats `files` with the project's Prettier settings, so the stub passes
 * `pnpm lint` as written, then creates `dir` and writes them. Everything is
 * formatted before the folder exists, and a failed write removes it: a half
 * made folder would break every later `pnpm gen`.
 */
export async function writeToolFolder(dir, files) {
  const prettier = await import('prettier');
  const formatted = [];
  for (const [name, content] of Object.entries(files)) {
    const filepath = path.join(dir, name);
    const config = await prettier.resolveConfig(filepath);
    formatted.push([filepath, await prettier.format(content, { ...config, filepath })]);
  }
  mkdirSync(dir, { recursive: true });
  try {
    for (const [filepath, content] of formatted) writeFileSync(filepath, content);
  } catch (error) {
    rmSync(dir, { recursive: true, force: true });
    throw error;
  }
}

const USAGE =
  'usage: pnpm new:tool <category> <slug> [--shell text|file|generator|calculator|inspector|visual] [--preset-of <category>/<slug>] [--title "Title"]';

/** Flags that take no value: their presence is the answer. */
const BOOLEAN_FLAGS = new Set();

/** Every flag; anything else is a typo, and ignoring it would build the wrong thing. */
const KNOWN_FLAGS = new Set([...BOOLEAN_FLAGS, 'shell', 'title', 'preset-of']);

/**
 * Splits argv into positionals and `--name value` / `--name=value` flags.
 * A boolean flag never consumes the next argument, and no flag takes a
 * following `--flag` as its value, so flags may come in any order.
 */
export function parseArgv(argv) {
  const positional = [];
  const flags = {};
  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index];
    if (arg.startsWith('--')) {
      // Split at the first '=' only: a title may contain one.
      const equals = arg.indexOf('=');
      const name = equals === -1 ? arg.slice(2) : arg.slice(2, equals);
      const inline = equals === -1 ? undefined : arg.slice(equals + 1);
      if (BOOLEAN_FLAGS.has(name)) {
        flags[name] = true;
      } else if (inline !== undefined) {
        flags[name] = inline;
      } else {
        const next = argv[index + 1];
        if (next !== undefined && !next.startsWith('--')) {
          flags[name] = next;
          index += 1;
        } else {
          flags[name] = undefined;
        }
      }
    } else {
      positional.push(arg);
    }
  }
  return { positional, flags };
}

function fail(message) {
  console.error(`new:tool: ${message}`);
  console.error(USAGE);
  process.exit(1);
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);

if (isMain) {
  const { positional, flags } = parseArgv(process.argv.slice(2));

  const [category, slug] = positional;
  const host = flags['preset-of'];
  const shell = flags.shell ?? 'text';
  const categories = readCategoryIds();

  if (!category || !slug) fail('a category and a slug are required.');
  if (positional.length > 2) fail(`unexpected argument "${positional[2]}".`);
  for (const name of Object.keys(flags)) {
    if (!KNOWN_FLAGS.has(name)) fail(`unknown option "--${name}".`);
  }
  for (const name of ['shell', 'title', 'preset-of']) {
    if (name in flags && !flags[name]) fail(`--${name} needs a value.`);
  }
  if (!categories.includes(category))
    fail(`"${category}" is not a category. Choose one of: ${categories.join(', ')}`);
  if (!SLUG_PATTERN.test(slug) || slug.length > 60)
    fail(`"${slug}" is not a valid slug. Use kebab-case: letters, digits and hyphens.`);
  if (host !== undefined && flags.shell !== undefined)
    fail('--preset-of and --shell do not go together: a preset uses its host’s shell.');
  if (host === undefined && !SHELLS.includes(shell))
    fail(`"${shell}" is not a shell. Choose one of: ${SHELLS.join(', ')}`);

  const toolsDir = path.join(ROOT, 'src', 'tools');
  const dir = path.join(toolsDir, category, slug);
  if (existsSync(dir)) fail(`src/tools/${category}/${slug} already exists.`);

  if (host !== undefined) {
    if (host === `${category}/${slug}`) fail('a preset cannot be a preset of itself.');
    const problem = presetHostProblem(
      String(host),
      scanTools(toolsDir, categories).tools,
      toolsDir,
    );
    if (problem) fail(problem);
  }

  const title = flags.title ?? titleFromSlug(slug);
  const files =
    host === undefined
      ? renderTool({ category, slug, shell, title })
      : renderPreset({ category, slug, title, host });
  await writeToolFolder(dir, files);
  generate();

  const id = `${category}/${slug}`;
  console.log(
    host === undefined
      ? `Created src/tools/${id}/ (${shell} shell):`
      : `Created src/tools/${id}/ (a preset of ${host}):`,
  );
  for (const name of Object.keys(files)) console.log(`  ${name}`);
  console.log(
    host === undefined
      ? `
Next:
  1. pnpm dev, then open http://localhost:3000/${id}/
  2. Write the logic in logic.ts and cover it in logic.test.ts
  3. Build the UI in Tool.tsx; put every word it shows in strings.ts
  4. Replace every "TODO" in meta.ts with real copy
  5. pnpm test:tool ${id}, then pnpm e2e:tool ${id}
  6. pnpm check before opening a pull request

Read docs/ADDING_A_TOOL.md before you start. Keep changes inside this folder.`
      : `
Next:
  1. Open src/tools/${host}/${OPTIONS_FILE} and choose the values this route starts with
  2. Write them into preset.values in meta.ts
  3. Replace every "TODO" in meta.ts with copy written for this route
  4. pnpm dev, then open http://localhost:3000/${id}/
  5. pnpm test:tool ${id}, then pnpm e2e:tool ${id}

Read "Presets" in docs/ADDING_A_TOOL.md. A preset folder holds meta.ts and nothing else.`,
  );
}
