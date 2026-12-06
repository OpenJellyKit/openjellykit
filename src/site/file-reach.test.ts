import { existsSync, readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { CATEGORY_IDS } from '@/content/categories';
import { synonymGroups } from '@/content/synonyms';
import { FILE_KINDS, kindById, kindsForToken, type FileSignal } from '@/lib/file-kinds';
import {
  FILE_INDEX_VERSION,
  parseFileIndex,
  rankTextTools,
  rankTools,
  sampleSetFor,
  toIndexRow,
  type RankItem,
  type Ranking,
  type RankTool,
} from '@/lib/file-rank';
import { createScopedSearch } from '@/lib/file-search';
import { toolId } from '@/lib/tool';
import { allTools } from './registry';

/*
 * The proof that the file launcher reaches every tool that takes files, run
 * over the real registry: what the build writes to /file-index.json, read back
 * the way the browser reads it. A tool added tomorrow is checked tomorrow.
 */

const rows = allTools.map(toIndexRow).filter((row) => row !== null);
const parsed = parseFileIndex(
  JSON.parse(JSON.stringify({ v: FILE_INDEX_VERSION, tools: rows })),
  CATEGORY_IDS,
);
const tools: RankTool[] = parsed ?? [];
const fileTools = tools.filter((tool) => tool.kinds.length > 0);
const keywords = new Map(allTools.map((tool) => [toolId(tool), tool.keywords]));

function allRanked(ranking: Ranking) {
  return [...ranking.byIntent.flatMap((group) => group.tools), ...ranking.blocked];
}

describe('the file index', () => {
  it('reads back whole: no row of the real registry is dropped', () => {
    expect(parsed).not.toBeNull();
    expect(tools).toHaveLength(rows.length);
    expect(fileTools.length).toBeGreaterThan(100);
  });

  it('lists every route that declares what it accepts, presets included', () => {
    const declared = allTools.filter((tool) => tool.accepts).map(toolId);
    expect(tools.map((tool) => tool.id).sort()).toEqual(declared.sort());
  });

  it('names only kinds the kind table has', () => {
    for (const tool of fileTools) {
      for (const id of [
        ...tool.bestFor,
        ...tool.produces.filter((token) => token.includes('/') && !token.endsWith('/*')),
      ]) {
        expect(kindById(id), `${tool.id} names ${id}`).toBeDefined();
      }
    }
  });

  it('stays small enough to fetch on a phone at the moment of a drop', () => {
    const bytes = Buffer.byteLength(JSON.stringify({ v: FILE_INDEX_VERSION, tools: rows }));
    // About 150 bytes a tool. At a thousand tools this is still one small request.
    expect(bytes / rows.length).toBeLessThan(260);
  });
});

/** How a tool's code can come to hold a file. Each is wired to the launcher by the platform. */
const RECEIVERS: [what: string, pattern: RegExp][] = [
  ['FileConverterShell', /<FileConverterShell\b/],
  ['Dropzone', /<Dropzone\b/],
  // The PDF page grid's desk: a Dropzone while empty, a compact one beside the pages.
  ['PageDesk', /<PageDesk\b/],
  ['InspectorShell with a file source', /<InspectorShell\b[^]*?source=(["'])(file|both)\1/],
  ['VisualShell with a source', /<VisualShell\b[^]*?\bsource=/],
  ['TextTransformShell', /<TextTransformShell\b/],
  ['useToolFileTarget', /\buseToolFileTarget\(/],
  ['a file input', /type=["']file["']/],
];

/** A text field that is given a text file's contents. Only good for kinds that are text. */
const TEXT_RECEIVERS: [what: string, pattern: RegExp][] = [
  ['InspectorShell', /<InspectorShell\b/],
  ['useToolTextTarget', /\buseToolTextTarget\(/],
];

/**
 * Tools with a file input that is not what the tool is for, so it declares no
 * file kinds and is not offered to someone holding a file. Each needs a reason.
 */
const INGREDIENT_INPUTS: Record<string, string> = {
  'business/invoice-generator': 'its file input takes a logo to print on the invoice',
};

function sourceOf(id: string): string {
  const folder = path.join(process.cwd(), 'src', 'tools', id);
  if (!existsSync(folder)) return '';
  let source = '';
  const walk = (dir: string) => {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      const file = path.join(dir, entry.name);
      if (entry.isDirectory()) walk(file);
      else if (/\.tsx$/.test(entry.name)) source += readFileSync(file, 'utf8');
    }
  };
  walk(folder);
  return source;
}

/** Every .ts and .tsx file of a tool but its tests: where it decodes what it is given. */
function codeOf(id: string): string {
  const folder = path.join(process.cwd(), 'src', 'tools', id);
  if (!existsSync(folder)) return '';
  return readdirSync(folder, { recursive: true, encoding: 'utf8' })
    .filter((name) => /\.tsx?$/.test(name) && !/\.(test|e2e)\.tsx?$/.test(name))
    .map((name) => readFileSync(path.join(folder, name), 'utf8'))
    .join('\n');
}

describe('every tool that takes files', () => {
  const own = allTools.filter((tool) => !tool.preset);

  it('opens a HEIC photo in every browser when it takes one', () => {
    // The launcher does not ask the browser whether it shows HEIC (src/site/file-facts-queue.ts):
    // a tool that takes HEIC decodes it through the HEIF engine wherever the browser cannot.
    const browserOnly: string[] = [];
    for (const tool of own) {
      const kinds = tool.accepts?.kinds ?? [];
      const takesHeic = kinds.some((token) =>
        kindsForToken(token).some((kind) => kind.id === 'image/heic'),
      );
      if (!takesHeic) continue;
      const code = codeOf(toolId(tool));
      const decodesInBrowserOnly =
        /import\s*\{[^}]*\bdecodeImage\b[^}]*\}\s*from\s*'@\/lib\/files'/.test(code) ||
        /source=\{\{(?![^}]*\bdecode:)[^}]*\}\}/.test(code);
      if (decodesInBrowserOnly) browserOnly.push(toolId(tool));
    }
    expect(
      browserOnly,
      'These tools take HEIC but decode with the browser alone, which cannot open it outside ' +
        'Safari. Use decodeBitmap from @/engines/image-canvas (VisualShell: source.decode).',
    ).toEqual([]);
  });

  it('has a way to receive them that the launcher is wired to', () => {
    const stranded: string[] = [];
    for (const tool of own) {
      const kinds = tool.accepts?.kinds ?? [];
      if (kinds.length === 0) continue;
      const source = sourceOf(toolId(tool));
      if (RECEIVERS.some(([, pattern]) => pattern.test(source))) continue;
      // A text field can stand in for a file input only when every file is text.
      const allText = kinds.every((token) => kindsForToken(token).every((kind) => kind.textual));
      const textField = TEXT_RECEIVERS.some(([, pattern]) => pattern.test(source));
      if (!(allText && textField)) stranded.push(toolId(tool));
    }
    expect(
      stranded,
      'These tools declare accepts.kinds but have no file input the launcher can reach. ' +
        'Use a shell, a Dropzone, or call useToolFileTarget.',
    ).toEqual([]);
  });

  it('declares them, so the launcher can offer it', () => {
    const undeclared: string[] = [];
    for (const tool of own) {
      if ((tool.accepts?.kinds ?? []).length > 0) continue;
      if (toolId(tool) in INGREDIENT_INPUTS) continue;
      const source = sourceOf(toolId(tool));
      // A text shell always has an "open a file" button; that alone is not a file tool.
      const takesFiles = RECEIVERS.some(
        ([what, pattern]) => what !== 'TextTransformShell' && pattern.test(source),
      );
      if (takesFiles) undeclared.push(toolId(tool));
    }
    expect(
      undeclared,
      'These tools have a file input but declare no accepts.kinds in meta.ts, so nobody holding a file is offered them.',
    ).toEqual([]);
    for (const id of Object.keys(INGREDIENT_INPUTS)) {
      expect(
        allTools.some((tool) => toolId(tool) === id),
        `${id} is listed as an exception but does not exist`,
      ).toBe(true);
    }
  });

  it.each(fileTools.map((tool) => [tool.id, tool] as const))(
    '%s is offered for the files it says it takes',
    (_id, tool) => {
      const items = sampleSetFor(tool, FILE_KINDS);
      expect(items.length, 'a tool with file kinds needs at least one sample file').toBeGreaterThan(
        0,
      );
      const ranking = rankTools({ items, tools });
      const offered = ranking.byIntent
        .flatMap((group) => group.tools)
        .map((entry) => entry.tool.id);
      const blocked = ranking.blocked.map((entry) => entry.tool.id);
      expect(
        offered,
        blocked.includes(tool.id)
          ? `${tool.id} is blocked for plain files of kind ${items[0]?.kind}`
          : `${tool.id} is not offered for ${items.map((item) => item.kind).join(' + ')}: check minFiles, mustInclude, mixedKinds and produces`,
      ).toContain(tool.id);
    },
  );

  it.each(fileTools.map((tool) => [tool.id, tool] as const))(
    '%s is found first by its own title, among the tools for its files',
    (_id, tool) => {
      const ranking = rankTools({ items: sampleSetFor(tool, FILE_KINDS), tools });
      const search = createScopedSearch(allRanked(ranking), keywords, synonymGroups);
      expect(search(tool.title)[0]?.tool.id).toBe(tool.id);
    },
  );
});

describe('every tool that recognises pasted text', () => {
  const textTools = tools.filter((tool) => tool.text.length > 0);

  it('exists, so the check below checks something', () => {
    expect(textTools.length).toBeGreaterThan(30);
  });

  it.each(textTools.map((tool) => [tool.id, tool] as const))(
    '%s is offered for its text',
    (_id, tool) => {
      for (const signal of tool.text) {
        const offered = rankTextTools([{ signal, confidence: 0.9 }], tools).map(
          (entry) => entry.id,
        );
        expect(offered).toContain(tool.id);
      }
    },
  );
});

/*
 * What someone holding a common file is offered. This is the product.
 *
 * The catalogue grows over time, so nothing here pins the three tools that
 * happen to lead today: each case is a promise the launcher keeps whatever is
 * added. Where a case names a tool,
 * it is the one that kind of file is most often brought for, and it has only
 * to be among the suggestions; a new tool can push it out only by claiming
 * more relevance than it, three times over, which is a claim to check. The
 * rule itself is pinned term by term in lib/file-rank.test.ts.
 */
describe('what common files are offered', () => {
  const file = (kind: string, signals: FileSignal[] = [], size = 400_000): RankItem => ({
    kind,
    signals,
    size,
  });
  const offer = (items: RankItem[], setSignals: FileSignal[] = []) =>
    rankTools({ items, tools, setSignals });
  const suggested = (ranking: Ranking) => ranking.top.map((entry) => entry.tool.id);
  const open = (ranking: Ranking) => ranking.byIntent.flatMap((group) => group.tools);
  const PDF = 'application/pdf';

  /** The tool this kind of file is most often brought for is one of the suggestions. */
  function expectSuggested(ranking: Ranking, id: string) {
    expect(
      suggested(ranking),
      `${id} is no longer suggested for the file it is most wanted for. If a new tool pushed it ` +
        'out, check that tool’s accepts.relevance against the bands in docs/ADDING_A_TOOL.md: ' +
        '85 to 100 is for the reason most people bring this kind of file.',
    ).toContain(id);
  }

  const COMMON: [what: string, kind: string, headline: string][] = [
    ['a PDF', PDF, 'pdf/compress-pdf'],
    ['a JPEG', 'image/jpeg', 'image/image-compressor'],
    ['a PNG', 'image/png', 'image/image-compressor'],
    ['a HEIC photo', 'image/heic', 'image/heic-to-jpg'],
    ['an SVG', 'image/svg+xml', 'design/svg-to-png'],
    ['an MP3', 'audio/mpeg', 'media/audio-trimmer'],
    ['JSON', 'application/json', 'code/json-formatter'],
    ['Markdown', 'text/markdown', 'text/markdown-preview'],
    ['a ZIP', 'application/zip', 'files/zip-extractor'],
    ['a font', 'font/ttf', 'design/font-preview'],
  ];
  for (const [what, kind, headline] of COMMON) {
    it(`${what} is offered what it is most often brought for`, () => {
      expectSuggested(offer([file(kind)]), headline);
    });
  }

  it('a HEIC photo leads with HEIC to JPG and offers all four HEIC converters unblocked', () => {
    const ranking = offer([file('image/heic')]);
    expect(suggested(ranking)[0]).toBe('image/heic-to-jpg');
    expect(ranking.top[0]?.reason).toEqual({ type: 'bestFor', kind: 'image/heic' });
    const offeredIds = open(ranking).map((entry) => entry.tool.id);
    for (const id of [
      'image/heic-to-jpg',
      'image/heic-to-png',
      'image/heic-to-webp',
      'pdf/heic-to-pdf',
      'image/image-converter',
      'pdf/images-to-pdf',
    ]) {
      expect(offeredIds, id).toContain(id);
    }
    expect(ranking.blocked).toEqual([]);
  });

  it('offers the dedicated MP3 converters for WAV, M4A and video files', () => {
    const wav = offer([file('audio/wav')]);
    expect(suggested(wav)).toContain('media/wav-to-mp3');
    expect(open(wav).map((entry) => entry.tool.id)).toContain('media/audio-to-mp3');

    const m4a = offer([file('audio/mp4')]);
    expect(suggested(m4a)[0]).toBe('media/m4a-to-mp3');
    expect(m4a.top[0]?.reason).toEqual({ type: 'bestFor', kind: 'audio/mp4' });
    expect(open(m4a).map((entry) => entry.tool.id)).toContain('media/audio-to-mp3');

    const mp4 = offer([file('video/mp4')]);
    const mp4Ids = open(mp4).map((entry) => entry.tool.id);
    expect(mp4Ids).toContain('media/video-to-mp3');
    expect(mp4Ids).toContain('media/extract-audio-from-video');
  });

  const EVERYDAY = [
    PDF,
    'image/jpeg',
    'image/png',
    'image/webp',
    'image/gif',
    'audio/mpeg',
    'audio/wav',
    'video/mp4',
    'text/csv',
    'application/json',
    'text/plain',
    'text/markdown',
    'application/zip',
  ];
  it('everyday files get three suggestions: different actions, best first, none that cannot run', () => {
    for (const kind of EVERYDAY) {
      const { top } = offer([file(kind)]);
      expect(top, kind).toHaveLength(3);
      expect(new Set(top.map((entry) => entry.tool.action.toLowerCase())).size, kind).toBe(3);
      expect(
        top.map((entry) => entry.score),
        kind,
      ).toEqual(top.map((entry) => entry.score).sort((a, b) => b - a));
      for (const entry of top) expect(entry.blocked, `${kind}: ${entry.tool.id}`).toBeUndefined();
    }
  });

  it('one PDF is never offered a tool that needs two; three are offered Merge', () => {
    const one = offer([file(PDF)]);
    expect(allRanked(one).filter((entry) => entry.tool.minFiles > 1)).toEqual([]);
    const three = offer([file(PDF), file(PDF), file(PDF)]);
    expectSuggested(three, 'pdf/merge-pdf');
    expect(three.top.find((entry) => entry.tool.id === 'pdf/merge-pdf')?.reason).toEqual({
      type: 'setFit',
      count: 3,
    });
  });

  // The same for any state a tool says it cannot work in.
  const STATES: [what: string, kind: string, signal: FileSignal][] = [
    ['a password-protected PDF', PDF, 'encrypted'],
    ['a HEIC this browser cannot decode', 'image/heic', 'undecodable'],
    ['a TIFF this browser cannot decode', 'image/tiff', 'undecodable'],
  ];
  for (const [what, kind, signal] of STATES) {
    it(`${what}: the tools that cannot work on it are set apart, the rest still offered`, () => {
      const plain = offer([file(kind)]);
      const ranking = offer([file(kind, [signal])]);
      const cannot = allRanked(plain)
        .filter((entry) => entry.tool.demoteWhen.includes(signal))
        .map((entry) => entry.tool.id);
      expect(cannot.length).toBeGreaterThan(0);
      expect(ranking.blocked.map((entry) => entry.tool.id).sort()).toEqual(cannot.sort());
      expect(ranking.eligible).toBe(plain.eligible);
      for (const entry of open(ranking)) {
        expect(entry.tool.demoteWhen, entry.tool.id).not.toContain(signal);
      }
      // Never a dead end: something can still be done with the file as it is.
      expect(ranking.top.length).toBeGreaterThan(0);
    });
  }

  it('a photo that carries a location is offered a tool that removes it', () => {
    const ranking = offer([file('image/jpeg', ['hasExif', 'hasGps', 'landscape'])]);
    expectSuggested(ranking, 'security/exif-remover');
    expect(ranking.top.find((entry) => entry.tool.id === 'security/exif-remover')?.reason).toEqual({
      type: 'signal',
      signal: 'hasGps',
    });
  });

  it('a 40 MB photo is offered a way to make it smaller first', () => {
    const [first] = offer([file('image/jpeg', ['large'], 40_000_000)]).top;
    expect(first?.tool.boostWhen).toContain('large');
    expect(first?.tool.intent).toBe('compress');
  });

  it('a WAV is not offered a conversion to WAV, and an MP3 is', () => {
    const makesOnlyWav = (entry: { tool: RankTool }) =>
      entry.tool.intent === 'convert' &&
      entry.tool.produces.length === 1 &&
      entry.tool.produces[0] === 'audio/wav';
    expect(allRanked(offer([file('audio/wav')])).filter(makesOnlyWav)).toEqual([]);
    expect(allRanked(offer([file('audio/mpeg')])).filter(makesOnlyWav).length).toBeGreaterThan(0);
  });

  it('a file nobody recognises still gets real options, led by finding out what it is', () => {
    const ranking = offer([file('application/octet-stream', ['unknown'])]);
    expect(suggested(ranking)[0]).toBe('files/file-type-detector');
    expect(ranking.top).toHaveLength(3);
    expect(ranking.eligible).toBeGreaterThanOrEqual(5);
    // Only tools that take any file at all: nothing is offered on a guess.
    for (const entry of allRanked(ranking)) expect(entry.tool.kinds, entry.tool.id).toContain('*');
  });

  it('a file whose name lies about what it is leads with finding out, then tools for what it is', () => {
    const ranking = offer([file('image/jpeg', ['mismatch'])]);
    expect(suggested(ranking)[0]).toBe('files/file-type-detector');
    expect(ranking.top[0]?.reason).toEqual({ type: 'signal', signal: 'mismatch' });
    expectSuggested(ranking, 'image/image-compressor');
  });

  it('files of different families are offered only tools that take them together', () => {
    for (const ranking of [
      offer([file('image/jpeg'), file(PDF)]),
      offer([file('image/jpeg'), file('text/csv'), file('audio/mpeg')], ['fromFolder']),
    ]) {
      expect(ranking.top).toHaveLength(3);
      for (const entry of allRanked(ranking)) {
        expect(entry.tool.mixedKinds, entry.tool.id).toBe(true);
      }
    }
  });

  it('every kind in the table that some tool names gets at least one suggestion', () => {
    const nothing: string[] = [];
    for (const kind of FILE_KINDS) {
      if (rankTools({ items: [file(kind.id)], tools }).top.length === 0) nothing.push(kind.id);
    }
    expect(nothing, 'Kinds for which nothing at all is suggested').toEqual([]);
  });
});
