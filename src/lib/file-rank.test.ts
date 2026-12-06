import { describe, expect, it } from 'vitest';
import type { FileSignal } from './file-kinds';
import {
  FILE_INDEX_VERSION,
  parseFileIndex,
  rankTextTools,
  rankTools,
  sampleSetFor,
  toIndexRow,
  type FileIndexRow,
  type RankItem,
  type RankTool,
} from './file-rank';
import { FILE_KINDS } from './file-kinds';
import type { ResolvedTool } from './tool';

const PDF = 'application/pdf';
const JPEG = 'image/jpeg';
const PNG = 'image/png';
const WAV = 'audio/wav';
const UNKNOWN = 'application/octet-stream';

function tool(id: string, overrides: Partial<RankTool> = {}): RankTool {
  return {
    id,
    title: id,
    action: `Do ${id}`,
    intent: 'edit',
    relevance: 50,
    kinds: [PDF],
    minFiles: 1,
    maxFiles: Infinity,
    mixedKinds: false,
    prefersMany: false,
    heavy: false,
    bestFor: [],
    boostWhen: [],
    demoteWhen: [],
    mustInclude: [],
    produces: [],
    warnBytes: 0,
    text: [],
    ...overrides,
  };
}

const item = (kind: string, signals: FileSignal[] = [], size = 1000): RankItem => ({
  kind,
  signals,
  size,
});
const ids = (list: { tool: RankTool }[]) => list.map((entry) => entry.tool.id);
const all = (ranking: ReturnType<typeof rankTools>) =>
  ranking.byIntent.flatMap((group) => ids(group.tools));
const scoreOf = (ranking: ReturnType<typeof rankTools>, id: string) =>
  ranking.byIntent.flatMap((group) => group.tools).find((entry) => entry.tool.id === id)?.score;

describe('which tools fit', () => {
  it('needs enough files, and takes only as many as it can', () => {
    const tools = [
      tool('pdf/merge', { minFiles: 2 }),
      tool('pdf/one', { maxFiles: 1 }),
      tool('pdf/any'),
    ];
    expect(all(rankTools({ items: [item(PDF)], tools })).sort()).toEqual(['pdf/any', 'pdf/one']);
    const three = rankTools({ items: [item(PDF), item(PDF), item(PDF)], tools });
    expect(all(three).sort()).toEqual(['pdf/any', 'pdf/merge', 'pdf/one']);
    const one = three.byIntent[0]?.tools.find((entry) => entry.tool.id === 'pdf/one');
    expect(one).toMatchObject({ takes: 1, reason: { type: 'partial', takes: 1 } });
    expect(three.byIntent[0]?.tools.find((entry) => entry.tool.id === 'pdf/any')?.takes).toBe(3);
  });

  it('needs every file to match something it accepts', () => {
    const tools = [tool('pdf/only'), tool('files/any', { kinds: ['*'], mixedKinds: true })];
    expect(all(rankTools({ items: [item(PDF), item(JPEG)], tools }))).toEqual(['files/any']);
  });

  it('understands every kind of token', () => {
    const tools = [
      tool('t/exact', { kinds: [PNG] }),
      tool('t/wildcard', { kinds: ['image/*'] }),
      tool('t/raster', { kinds: ['image:raster'] }),
      tool('t/textual', { kinds: ['textual'] }),
      tool('t/any', { kinds: ['*'] }),
    ];
    expect(all(rankTools({ items: [item(PNG)], tools })).sort()).toEqual([
      't/any',
      't/exact',
      't/raster',
      't/wildcard',
    ]);
    expect(all(rankTools({ items: [item('image/svg+xml')], tools })).sort()).toEqual([
      't/any',
      't/textual',
      't/wildcard',
    ]);
    expect(all(rankTools({ items: [item('text/csv')], tools })).sort()).toEqual([
      't/any',
      't/textual',
    ]);
    expect(all(rankTools({ items: [item(UNKNOWN)], tools }))).toEqual(['t/any']);
    // A kind this build has never heard of is treated as unknown, not as an error.
    expect(all(rankTools({ items: [item('application/x-from-the-future')], tools }))).toEqual([
      't/any',
    ]);
  });

  it('keeps a set of different families for tools that say they mix kinds', () => {
    const tools = [
      tool('t/plain', { kinds: [PDF, 'image/*'] }),
      tool('t/mixer', { kinds: [PDF, 'image/*'], mixedKinds: true }),
    ];
    expect(all(rankTools({ items: [item(PDF), item(JPEG)], tools }))).toEqual(['t/mixer']);
    expect(all(rankTools({ items: [item(JPEG), item(PNG)], tools })).sort()).toEqual([
      't/mixer',
      't/plain',
    ]);
  });

  it('needs every kind a pairing tool insists on', () => {
    const tools = [
      tool('media/burn', {
        kinds: ['video/*', 'application/x-subrip'],
        mixedKinds: true,
        mustInclude: ['video/*', 'application/x-subrip'],
      }),
    ];
    expect(
      all(rankTools({ items: [item('video/mp4'), item('application/x-subrip')], tools })),
    ).toEqual(['media/burn']);
    expect(all(rankTools({ items: [item('video/mp4')], tools }))).toEqual([]);
    expect(
      all(
        rankTools({ items: [item('application/x-subrip'), item('application/x-subrip')], tools }),
      ),
    ).toEqual([]);
  });

  it('drops a conversion that would hand back the kind it was given', () => {
    const tools = [
      tool('media/to-wav', { kinds: ['audio/*'], intent: 'convert', produces: [WAV] }),
      tool('media/to-mp3', { kinds: ['audio/*'], intent: 'convert', produces: ['audio/mpeg'] }),
      // Not a no-op: it only takes PDF and makes a better one.
      tool('pdf/ocr', { kinds: [PDF], intent: 'convert', produces: [PDF] }),
      // Not a conversion at all.
      tool('media/trim', { kinds: ['audio/*'], intent: 'edit', produces: [WAV] }),
    ];
    expect(all(rankTools({ items: [item(WAV)], tools })).sort()).toEqual([
      'media/to-mp3',
      'media/trim',
    ]);
    expect(all(rankTools({ items: [item('audio/mpeg')], tools })).sort()).toEqual([
      'media/to-wav',
      'media/trim',
    ]);
    expect(all(rankTools({ items: [item(PDF)], tools }))).toEqual(['pdf/ocr']);
    // A mixed pair is not all WAV, so converting the lot to WAV is real work.
    expect(all(rankTools({ items: [item(WAV), item('audio/mpeg')], tools }))).toContain(
      'media/to-wav',
    );
    // Text to text is never a no-op by kind: the kind does not say what changed.
    const decode = tool('code/entities', {
      kinds: ['text/plain', 'text/html'],
      intent: 'convert',
      produces: ['text/plain'],
    });
    expect(all(rankTools({ items: [item('text/plain')], tools: [decode] }))).toEqual([
      'code/entities',
    ]);
  });

  it('leaves out the tool the files just came from', () => {
    const tools = [tool('pdf/a'), tool('pdf/b')];
    expect(all(rankTools({ items: [item(PDF)], tools, excludeTool: 'pdf/a' }))).toEqual(['pdf/b']);
  });

  it('offers nothing for no files, and never a tool that takes only text', () => {
    const tools = [tool('pdf/a'), tool('code/jwt', { kinds: [], text: ['jwt'] })];
    expect(rankTools({ items: [], tools })).toEqual({
      top: [],
      byIntent: [],
      blocked: [],
      eligible: 0,
    });
    expect(all(rankTools({ items: [item(PDF)], tools }))).toEqual(['pdf/a']);
  });
});

describe('the score', () => {
  const one = (candidate: RankTool, items: RankItem[] = [item(PDF)], extra = {}) =>
    scoreOf(rankTools({ items, tools: [candidate], ...extra }), candidate.id);

  it('starts from relevance plus how exactly the tool names the kind', () => {
    expect(one(tool('t/a', { kinds: [PNG] }), [item(PNG)])).toBe(60);
    expect(one(tool('t/a', { kinds: ['image/*'] }), [item(PNG)])).toBe(55);
    expect(one(tool('t/a', { kinds: ['image:raster'] }), [item(PNG)])).toBe(55);
    expect(one(tool('t/a', { kinds: ['textual'] }), [item('text/csv')])).toBe(40);
    expect(one(tool('t/a', { kinds: ['*'] }), [item(PNG)])).toBe(30);
    // The best token for each file counts, and the worst file sets the term.
    expect(one(tool('t/a', { kinds: ['*', PNG] }), [item(PNG)])).toBe(60);
    expect(one(tool('t/a', { kinds: ['*', PNG], mixedKinds: true }), [item(PNG), item(PDF)])).toBe(
      30,
    );
  });

  it('adds for the kind a tool is best for, and halves a specialist offered anything else', () => {
    const converter = tool('image/png-to-jpg', { kinds: ['image:raster'], bestFor: [PNG] });
    expect(one(converter, [item(PNG)])).toBe(50 + 5 + 15);
    expect(one(converter, [item(JPEG)])).toBe(25 + 5);
  });

  it('adds for a set when the tool is made for sets and takes all of it', () => {
    const merge = tool('pdf/merge', { minFiles: 2 });
    const many = tool('pdf/zip', { prefersMany: true });
    const plain = tool('pdf/plain');
    const capped = tool('pdf/capped', { prefersMany: true, maxFiles: 2 });
    const three = [item(PDF), item(PDF), item(PDF)];
    expect(one(merge, three)).toBe(100);
    expect(one(many, three)).toBe(100);
    expect(one(plain, three)).toBe(60);
    expect(one(many)).toBe(60);
    // Takes two of three: no bonus for the set, and a penalty for leaving one behind.
    expect(one(capped, three)).toBe(35);
  });

  it('adds for a tool that pairs different families, unless it takes anything', () => {
    const pair = [item(PDF), item(JPEG)];
    expect(
      one(tool('pdf/place', { kinds: [PDF, 'image/*'], mixedKinds: true, relevance: 70 }), pair),
    ).toBe(70 + 5 + 50);
    expect(
      one(tool('pdf/place', { kinds: [PDF, 'image/*'], mixedKinds: true, relevance: 30 }), pair),
    ).toBe(30 + 5 + 30);
    expect(one(tool('files/zip', { kinds: ['*'], mixedKinds: true }), pair)).toBe(30);
  });

  it('adds for signals the tool is apt for: a lot for what changes the possible, a little otherwise', () => {
    const unlock = tool('pdf/unlock', { boostWhen: ['encrypted'] });
    const compress = tool('pdf/compress', { boostWhen: ['large', 'manyPages', 'hasForm'] });
    expect(one(unlock, [item(PDF, ['encrypted'])])).toBe(60 + 80);
    expect(one(unlock)).toBe(60);
    expect(one(compress, [item(PDF, ['large'])])).toBe(75);
    // Only the first two that are present count.
    expect(one(compress, [item(PDF, ['large', 'manyPages', 'hasForm'])])).toBe(90);
    // A signal on any file of the set counts, and so does one about the whole set.
    expect(one(compress, [item(PDF), item(PDF, ['large'])])).toBe(75);
    expect(
      one(tool('files/dupes', { kinds: ['*'], boostWhen: ['duplicateSizes'] }), [item(PDF)], {
        setSignals: ['duplicateSizes'],
      }),
    ).toBe(45);
  });

  it('adds a little for tools this person favours, capped so it only reorders near-equals', () => {
    const candidate = tool('pdf/a');
    expect(one(candidate, [item(PDF)], { personal: { favorites: new Set(['pdf/a']) } })).toBe(75);
    expect(one(candidate, [item(PDF)], { personal: { recent: ['x/1', 'x/2', 'pdf/a'] } })).toBe(70);
    expect(
      one(candidate, [item(PDF)], { personal: { recent: ['x/1', 'x/2', 'x/3', 'pdf/a'] } }),
    ).toBe(65);
    expect(
      one(candidate, [item(PDF)], {
        personal: { recent: [...Array.from({ length: 10 }, (_, n) => `x/${n}`), 'pdf/a'] },
      }),
    ).toBe(60);
    expect(one(candidate, [item(PDF)], { personal: { kindUse: { [PDF]: { 'pdf/a': 2 } } } })).toBe(
      70,
    );
    expect(one(candidate, [item(PDF)], { personal: { kindUse: { [PDF]: { 'pdf/a': 99 } } } })).toBe(
      75,
    );
    const everything = {
      favorites: new Set(['pdf/a']),
      recent: ['pdf/a'],
      kindUse: { [PDF]: { 'pdf/a': 99 } },
    };
    expect(one(candidate, [item(PDF)], { personal: everything })).toBe(100);
  });

  it('says why, from the largest term', () => {
    const reasonOf = (candidate: RankTool, items: RankItem[], extra = {}) =>
      rankTools({ items, tools: [candidate], ...extra }).byIntent[0]?.tools[0]?.reason;
    expect(reasonOf(tool('t/a'), [item(PDF)])).toBeUndefined();
    expect(reasonOf(tool('t/a', { bestFor: [PDF] }), [item(PDF)])).toEqual({
      type: 'bestFor',
      kind: PDF,
    });
    expect(
      reasonOf(tool('t/a', { bestFor: [PDF], boostWhen: ['encrypted'] }), [
        item(PDF, ['encrypted']),
      ]),
    ).toEqual({ type: 'signal', signal: 'encrypted' });
    expect(reasonOf(tool('t/a', { minFiles: 2 }), [item(PDF), item(PDF)])).toEqual({
      type: 'setFit',
      count: 2,
    });
    expect(
      reasonOf(tool('t/a', { kinds: [PDF, JPEG], mixedKinds: true }), [item(PDF), item(JPEG)]),
    ).toEqual({ type: 'pairing' });
    expect(
      reasonOf(tool('t/a'), [item(PDF)], { personal: { favorites: new Set(['t/a']) } }),
    ).toEqual({ type: 'personal' });
    expect(reasonOf(tool('t/a', { maxFiles: 1, bestFor: [PDF] }), [item(PDF), item(PDF)])).toEqual({
      type: 'partial',
      takes: 1,
    });
  });

  it('flags a file at or over the size the tool warns from, without changing the order', () => {
    const candidate = tool('pdf/a', { warnBytes: 5000 });
    const entry = (size: number) =>
      rankTools({ items: [item(PDF, [], size)], tools: [candidate] }).byIntent[0]?.tools[0];
    expect(entry(4999)?.oversize).toBe(false);
    expect(entry(5000)?.oversize).toBe(true);
    expect(entry(5000)?.score).toBe(entry(4999)?.score);
    expect(
      rankTools({ items: [item(PDF, [], 9e9)], tools: [tool('pdf/b')] }).byIntent[0]?.tools[0]
        ?.oversize,
    ).toBe(false);
  });
});

describe('tools that cannot work on the files as they are', () => {
  const tools = [
    tool('pdf/compress', { relevance: 90, demoteWhen: ['encrypted'] }),
    tool('pdf/unlock', { relevance: 40, boostWhen: ['encrypted'], produces: [PDF] }),
    tool('pdf/password', { relevance: 30, boostWhen: ['encrypted'], produces: ['text/plain'] }),
    tool('pdf/view', { relevance: 20 }),
  ];

  it('are set apart, with the tool that would clear the way', () => {
    const ranking = rankTools({ items: [item(PDF, ['encrypted'])], tools });
    expect(ids(ranking.top)).toEqual(['pdf/unlock', 'pdf/password', 'pdf/view']);
    expect(all(ranking)).not.toContain('pdf/compress');
    expect(ids(ranking.blocked)).toEqual(['pdf/compress']);
    expect(ranking.blocked[0]?.blocked).toMatchObject({ signal: 'encrypted' });
    // The fix must make something the blocked tool takes: unlock does, the password finder does not.
    expect(ranking.blocked[0]?.blocked?.fix?.id).toBe('pdf/unlock');
    expect(ranking.eligible).toBe(4);
  });

  it('are ordinary suggestions when the signal is absent', () => {
    const ranking = rankTools({ items: [item(PDF)], tools });
    expect(ids(ranking.top)[0]).toBe('pdf/compress');
    expect(ranking.blocked).toEqual([]);
  });

  it('name no fix when there is none', () => {
    const ranking = rankTools({
      items: [item('image/heic', ['undecodable'])],
      tools: [tool('image/resize', { kinds: ['image/*'], demoteWhen: ['undecodable'] })],
    });
    expect(ranking.blocked[0]?.blocked).toEqual({ signal: 'undecodable' });
    expect(ranking.top).toEqual([]);
  });
});

describe('the suggestions', () => {
  it('are the best three by default, in score order, then by relevance, then by title', () => {
    const tools = [
      tool('pdf/d', { relevance: 40, intent: 'convert' }),
      tool('pdf/b', { relevance: 70, intent: 'organize', title: 'Beta' }),
      tool('pdf/a', { relevance: 70, intent: 'compress', title: 'Alpha' }),
      tool('pdf/c', { relevance: 90, intent: 'edit' }),
    ];
    expect(ids(rankTools({ items: [item(PDF)], tools }).top)).toEqual(['pdf/c', 'pdf/a', 'pdf/b']);
    expect(ids(rankTools({ items: [item(PDF)], tools, picks: 6 }).top)).toEqual([
      'pdf/c',
      'pdf/a',
      'pdf/b',
      'pdf/d',
    ]);
    expect(ids(rankTools({ items: [item(PDF)], tools, picks: 1 }).top)).toEqual(['pdf/c']);
  });

  it('leave out anything scoring under 30', () => {
    const tools = [tool('pdf/weak', { relevance: 19 }), tool('pdf/ok', { relevance: 20 })];
    const ranking = rankTools({ items: [item(PDF)], tools });
    expect(ids(ranking.top)).toEqual(['pdf/ok']);
    // Still listed with everything that fits.
    expect(all(ranking)).toContain('pdf/weak');
  });

  it('show at most two of one intent while another intent has something to offer', () => {
    const tools = [
      tool('pdf/e1', { relevance: 90 }),
      tool('pdf/e2', { relevance: 85 }),
      tool('pdf/e3', { relevance: 80 }),
      tool('pdf/c1', { relevance: 40, intent: 'convert' }),
    ];
    expect(ids(rankTools({ items: [item(PDF)], tools }).top)).toEqual([
      'pdf/e1',
      'pdf/e2',
      'pdf/c1',
    ]);
  });

  it('fill up from the same intent when nothing else is left', () => {
    const tools = [
      tool('pdf/e1', { relevance: 90 }),
      tool('pdf/e2', { relevance: 85 }),
      tool('pdf/e3', { relevance: 80 }),
    ];
    expect(ids(rankTools({ items: [item(PDF)], tools }).top)).toEqual([
      'pdf/e1',
      'pdf/e2',
      'pdf/e3',
    ]);
  });

  it('never show the same action twice', () => {
    const tools = [
      tool('pdf/a', { relevance: 90, action: 'Compress' }),
      tool('pdf/b', { relevance: 85, action: 'compress', intent: 'compress' }),
      tool('pdf/c', { relevance: 50, action: 'Split', intent: 'organize' }),
    ];
    expect(ids(rankTools({ items: [item(PDF)], tools }).top)).toEqual(['pdf/a', 'pdf/c']);
  });

  it('group every fitting tool once, the group with the best tool first', () => {
    const tools = [
      tool('pdf/e1', { relevance: 50 }),
      tool('pdf/c1', { relevance: 90, intent: 'convert' }),
      tool('pdf/e2', { relevance: 60 }),
      tool('pdf/i1', { relevance: 10, intent: 'inspect' }),
    ];
    const ranking = rankTools({ items: [item(PDF)], tools });
    expect(ranking.byIntent.map((group) => [group.intent, ids(group.tools)])).toEqual([
      ['convert', ['pdf/c1']],
      ['edit', ['pdf/e2', 'pdf/e1']],
      ['inspect', ['pdf/i1']],
    ]);
    expect(ranking.eligible).toBe(4);
  });
});

describe('determinism and speed', () => {
  const tools = Array.from({ length: 900 }, (_, n) =>
    tool(`cat/tool-${n}`, {
      relevance: (n * 37) % 101,
      kinds: [[PDF], ['image/*'], ['*'], ['textual'], ['image:raster', PDF]][n % 5] ?? [PDF],
      intent:
        (
          [
            'convert',
            'compress',
            'edit',
            'organize',
            'extract',
            'inspect',
            'protect',
            'create',
          ] as const
        )[n % 8] ?? 'edit',
      mixedKinds: n % 3 === 0,
      prefersMany: n % 4 === 0,
      boostWhen: n % 7 === 0 ? ['large'] : [],
      demoteWhen: n % 11 === 0 ? ['encrypted'] : [],
      bestFor: n % 13 === 0 ? [PDF] : [],
    }),
  );

  it('gives the same answer for the same input', () => {
    const items = [item(PDF, ['large']), item(PNG)];
    expect(rankTools({ items, tools })).toEqual(rankTools({ items, tools }));
  });

  it('does not depend on the order of the tools or of the files', () => {
    const items = [item(PDF, ['large']), item(PNG), item(JPEG, ['hasGps'])];
    const forward = rankTools({ items, tools, picks: 6 });
    const backward = rankTools({ items: items.toReversed(), tools: tools.toReversed(), picks: 6 });
    expect(ids(backward.top)).toEqual(ids(forward.top));
    expect(backward.byIntent.map((group) => ids(group.tools))).toEqual(
      forward.byIntent.map((group) => ids(group.tools)),
    );
    expect(ids(backward.blocked)).toEqual(ids(forward.blocked));
  });

  it('ranks 2,000 files against 900 tools in well under a frame or two', () => {
    const items = Array.from({ length: 2000 }, (_, n) =>
      item(n % 2 ? PNG : JPEG, n % 50 === 0 ? ['large'] : [], n),
    );
    rankTools({ items, tools });
    const started = performance.now();
    const ranking = rankTools({ items, tools });
    const elapsed = performance.now() - started;
    expect(ranking.eligible).toBeGreaterThan(100);
    // The budget is 20 ms; the slack is for a loaded test machine.
    expect(elapsed).toBeLessThan(100);
  });
});

describe('pasted text', () => {
  const tools = [
    tool('code/jwt-decoder', { kinds: [], text: ['jwt'], relevance: 80 }),
    tool('security/jwt-expiry', { kinds: [], text: ['jwt'], relevance: 40 }),
    tool('code/json-formatter', { kinds: ['application/json'], text: ['json'], relevance: 90 }),
    tool('pdf/merge', { text: [] }),
  ];

  it('offers the tools that recognise it, weighing sureness and relevance', () => {
    expect(
      rankTextTools([{ signal: 'jwt', confidence: 1 }], tools).map((entry) => entry.id),
    ).toEqual(['code/jwt-decoder', 'security/jwt-expiry']);
    const both = rankTextTools(
      [
        { signal: 'json', confidence: 0.4 },
        { signal: 'jwt', confidence: 1 },
      ],
      tools,
    );
    expect(both.map((entry) => entry.id)).toEqual([
      'code/jwt-decoder',
      'security/jwt-expiry',
      'code/json-formatter',
    ]);
    expect(rankTextTools([{ signal: 'cron', confidence: 1 }], tools)).toEqual([]);
    expect(rankTextTools([], tools)).toEqual([]);
  });
});

describe('the index file', () => {
  const resolved = {
    slug: 'merge-pdf',
    category: 'pdf',
    title: 'Merge PDF',
    description: '',
    intro: '',
    keywords: [],
    faq: [],
    related: [],
    howItWorks: [],
    host: 'pdf/merge-pdf',
    flags: { heavy: true },
    accepts: {
      kinds: [PDF],
      minFiles: 2,
      action: 'Merge',
      intent: 'organize',
      relevance: 92,
      demoteWhen: ['encrypted'],
      prefersMany: true,
    },
    produces: { kinds: [PDF] },
    limits: { warnBytes: 50_000_000 },
  } satisfies ResolvedTool;

  const row = toIndexRow(resolved) as FileIndexRow;
  const categories = ['pdf', 'image'];

  it('carries a tool’s declaration, and round-trips', () => {
    expect(row).toEqual([
      'pdf/merge-pdf',
      'Merge PDF',
      'Merge',
      'organize',
      92,
      [PDF],
      2,
      0,
      2 | 4,
      [],
      [],
      ['encrypted'],
      [],
      [PDF],
      50_000_000,
      [],
    ]);
    const [parsed] = parseFileIndex({ v: FILE_INDEX_VERSION, tools: [row] }, categories) ?? [];
    expect(parsed).toMatchObject({
      id: 'pdf/merge-pdf',
      action: 'Merge',
      intent: 'organize',
      minFiles: 2,
      maxFiles: Infinity,
      prefersMany: true,
      mixedKinds: false,
      heavy: true,
      demoteWhen: ['encrypted'],
      produces: [PDF],
      warnBytes: 50_000_000,
    });
  });

  it('takes the lower of the two file limits a tool can declare', () => {
    const limited = toIndexRow({
      ...resolved,
      accepts: { ...resolved.accepts, maxFiles: 20 },
      limits: { maxFiles: 5 },
    });
    expect(limited?.[7]).toBe(5);
  });

  it('has no row for a tool that takes nothing', () => {
    expect(toIndexRow({ ...resolved, accepts: undefined })).toBeNull();
  });

  it('refuses a file that is not an index of this version', () => {
    for (const file of [
      null,
      'x',
      42,
      [],
      {},
      { v: 2, tools: [row] },
      { v: 1 },
      { v: 1, tools: 'none' },
      { tools: [row] },
    ]) {
      expect(parseFileIndex(file, categories), JSON.stringify(file)).toBeNull();
    }
  });

  it('skips rows it cannot use and keeps the rest', () => {
    const good = [...row] as FileIndexRow;
    const at = (index: number, value: unknown) =>
      row.map((cell, position) => (position === index ? value : cell));
    const tools = [
      good,
      good, // The same id twice: once is enough.
      at(0, 'future/new-tool'), // A category this build does not have.
      at(0, '../../etc/passwd'),
      at(0, 'pdf/<script>'),
      at(3, 'transmogrify'),
      at(4, -1),
      at(4, '92'),
      at(5, 'application/pdf'),
      at(7, 1.5),
      at(9, [1, 2]),
      row.slice(0, 10),
      null,
      'pdf/merge-pdf',
      {},
    ];
    const parsed = parseFileIndex({ v: FILE_INDEX_VERSION, tools }, categories);
    expect(parsed?.map((entry) => entry.id)).toEqual(['pdf/merge-pdf']);
  });

  it('drops tokens and signals from a newer build instead of failing the row', () => {
    const tools = [
      row.map((cell, index) =>
        index === 5
          ? [PDF, 'application/x-from-the-future']
          : index === 11
            ? ['encrypted', 'haunted']
            : cell,
      ),
    ];
    const [parsed] = parseFileIndex({ v: FILE_INDEX_VERSION, tools }, categories) ?? [];
    expect(parsed?.kinds).toEqual([PDF]);
    expect(parsed?.demoteWhen).toEqual(['encrypted']);
  });

  it('survives a huge index', () => {
    const tools = Array.from({ length: 20_000 }, (_, n) =>
      row.map((cell, index) => (index === 0 ? `pdf/tool-${n}` : cell)),
    );
    expect(parseFileIndex({ v: FILE_INDEX_VERSION, tools }, categories)).toHaveLength(20_000);
  });
});

describe('the sample set for a reachability check', () => {
  it('is the fewest files the tool needs, of the kind its first token names', () => {
    expect(
      sampleSetFor(tool('t/a', { minFiles: 2 }), FILE_KINDS).map((entry) => entry.kind),
    ).toEqual([PDF, PDF]);
    expect(
      sampleSetFor(tool('t/a', { kinds: ['*'] }), FILE_KINDS).map((entry) => entry.kind),
    ).toEqual([UNKNOWN]);
    expect(sampleSetFor(tool('t/a', { kinds: ['image/*'] }), FILE_KINDS)[0]?.kind).toMatch(
      /^image\//,
    );
    expect(sampleSetFor(tool('t/a', { kinds: [] }), FILE_KINDS)).toEqual([]);
  });

  it('avoids the kind a converter makes, and adds what a pairing tool insists on', () => {
    const toWav = tool('t/a', { kinds: ['audio/*'], intent: 'convert', produces: ['audio/mpeg'] });
    expect(sampleSetFor(toWav, FILE_KINDS)[0]?.kind).not.toBe('audio/mpeg');
    const burn = tool('t/b', {
      kinds: ['video/*', 'application/x-subrip'],
      mixedKinds: true,
      mustInclude: ['video/*', 'application/x-subrip'],
    });
    const kinds = sampleSetFor(burn, FILE_KINDS).map((entry) => entry.kind);
    expect(kinds).toHaveLength(2);
    expect(kinds[1]).toBe('application/x-subrip');
  });
});
