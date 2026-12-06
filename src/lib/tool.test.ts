import { describe, expect, it } from 'vitest';
import { field, type Fields } from './fields';
import {
  copySimilarity,
  defineTool,
  fieldValueProblem,
  isPreset,
  resolveTool,
  toolId,
  toolPath,
  validatePreset,
  validateToolMeta,
  type OwnToolMeta,
  type PresetToolMeta,
  type ToolAccepts,
  type ToolMeta,
} from './tool';

const valid: OwnToolMeta = {
  slug: 'sample-tool',
  category: 'text',
  title: 'Sample Tool',
  description:
    'Does one small, clearly described thing with the text you give it, and shows the result as soon as it is ready.',
  intro:
    'A longer introduction that explains what the tool is for, when someone would reach for it, and what makes its behaviour worth knowing about before they start.',
  keywords: ['sample', 'example', 'demo'],
  related: ['text/word-counter', 'code/json-formatter'],
  howItWorks: [
    'The input is read and examined in the browser.',
    'The result is shown as soon as it is ready.',
  ],
  faq: [
    { q: 'Is anything uploaded?', a: 'No. Everything happens in this browser tab.' },
    { q: 'Is there a size limit?', a: 'Only the memory your browser gives a tab.' },
  ],
};

const where = { category: 'text', slug: 'sample-tool' };
const problemsFor = (patch: Partial<OwnToolMeta>, expected = where, siteName?: string) =>
  validateToolMeta({ ...valid, ...patch }, expected, { siteName });

describe('validateToolMeta', () => {
  it('accepts a well-formed tool', () => {
    expect(validateToolMeta(defineTool(valid), where)).toEqual([]);
  });

  it('requires slug and category to match the folder', () => {
    expect(problemsFor({}, { category: 'text', slug: 'other-name' })).toContain(
      'slug "sample-tool" must equal the folder name "other-name"',
    );
    expect(problemsFor({}, { category: 'code', slug: 'sample-tool' })).toContain(
      'category "text" must equal the parent folder "code"',
    );
  });

  it('checks the length of each piece of copy', () => {
    expect(problemsFor({ title: 'Hi' }).join()).toMatch(/title is too short/);
    expect(problemsFor({ title: 'x'.repeat(61) }).join()).toMatch(/title is too long/);
    expect(problemsFor({ description: 'Too short.' }).join()).toMatch(/description is too short/);
    expect(problemsFor({ description: `${'x'.repeat(170)}.` }).join()).toMatch(
      /description is too long/,
    );
    expect(problemsFor({ intro: 'Brief.' }).join()).toMatch(/intro is too short/);
  });

  it('holds the description to the search-snippet range of 100 to 160 characters', () => {
    expect(problemsFor({ description: `${'x'.repeat(98)}.` }).join()).toMatch(
      /description is too short \(99 characters, minimum 100\)/,
    );
    expect(problemsFor({ description: `${'x'.repeat(99)}.` }).join()).not.toMatch(/description/);
    expect(problemsFor({ description: `${'x'.repeat(159)}.` }).join()).not.toMatch(/description/);
    expect(problemsFor({ description: `${'x'.repeat(160)}.` }).join()).toMatch(
      /description is too long \(161 characters, maximum 160\)/,
    );
  });

  it('wants a title without trailing punctuation and a description that is a sentence', () => {
    expect(problemsFor({ title: 'Sample Tool.' })).toContain('title must not end with punctuation');
    expect(
      problemsFor({ description: 'Does one small, clearly described thing with your text' }),
    ).toContain('description must be a full sentence');
  });

  it('refuses any trailing punctuation on a title, not only a full stop', () => {
    for (const title of [
      'Sample Tool!',
      'Sample Tool?',
      'Sample Tool:',
      'Sample Tool;',
      'Sample Tool,',
    ]) {
      expect(problemsFor({ title }), title).toContain('title must not end with punctuation');
    }
    expect(problemsFor({ title: 'Sample Tool (Beta)' })).toEqual([]);
  });

  it('wants the title in Title Case, allowing short joining words and brand spellings', () => {
    expect(problemsFor({ title: 'Sample tool' })).toContain(
      'title must be in Title Case: capitalise "tool"',
    );
    expect(problemsFor({ title: 'the Sample Tool' })).toContain(
      'title must be in Title Case: capitalise "the"',
    );
    for (const title of [
      'Text to Speech',
      'Merge PDF and Images',
      'vCard to CSV',
      'cURL to Fetch',
      'Cost per Click',
      'Photos for a Passport',
      'JSON To CSV',
      '3D Box Maker',
      'Café Menu Maker',
    ]) {
      expect(problemsFor({ title }), title).toEqual([]);
    }
  });

  it('checks keywords', () => {
    expect(problemsFor({ keywords: ['one', 'two'] }).join()).toMatch(/keywords needs at least 3/);
    expect(problemsFor({ keywords: ['Sample', 'two', 'three'] }).join()).toMatch(
      /must be lowercase/,
    );
    expect(problemsFor({ keywords: ['same', 'same', 'three'] }).join()).toMatch(/listed twice/);
  });

  it('checks related ids but allows tools that do not exist yet', () => {
    expect(problemsFor({ related: ['text/not-built-yet', 'pdf/also-planned'] })).toEqual([]);
    expect(problemsFor({ related: ['word-counter', 'text/ok'] }).join()).toMatch(
      /must look like "category\/slug"/,
    );
    expect(problemsFor({ related: ['nope/thing', 'text/ok'] }).join()).toMatch(/unknown category/);
    expect(problemsFor({ related: ['text/sample-tool', 'text/ok'] })).toContain(
      'related must not include the tool itself',
    );
    expect(problemsFor({ related: ['text/ok', 'text/ok'] })).toContain(
      'related contains duplicates',
    );
    expect(problemsFor({ related: ['text/ok'] }).join()).toMatch(/related needs at least 2/);
  });

  it('checks how-it-works and FAQ entries', () => {
    expect(problemsFor({ howItWorks: ['Only one step here, which is too few.'] }).join()).toMatch(
      /howItWorks needs at least 2/,
    );
    expect(
      problemsFor({
        faq: [{ q: 'No question mark', a: 'An answer that is long enough.' }, valid.faq[1]!],
      }).join(),
    ).toMatch(/must end with "\?"/);
    expect(problemsFor({ faq: [{ q: 'Short answer?', a: 'No.' }, valid.faq[1]!] }).join()).toMatch(
      /faq answer .* is too short/,
    );
  });

  it('rejects scaffold placeholders', () => {
    const problems = problemsFor({
      description: 'TODO: say in one sentence what this tool does and for whom.',
    });
    expect(problems.join()).toMatch(/1 placeholder entry still say "TODO"/);
    expect(problemsFor({ keywords: ['todo', 'add synonyms', 'and related terms'] }).join()).toMatch(
      /2 placeholder entries/,
    );
    expect(
      problemsFor({ related: ['text/todo-first-related-tool', 'text/case-converter'] }).join(),
    ).toMatch(/1 placeholder entry/);
    expect(
      problemsFor({
        accepts: { kinds: ['text/plain'], action: 'TODO name it', intent: 'edit', relevance: 1 },
      }).join(),
    ).toMatch(/placeholder/);
  });

  it('does not mistake ordinary words for placeholders', () => {
    expect(problemsFor({ title: 'Todoist Export Converter' })).toEqual([]);
    expect(
      problemsFor({ title: 'Todo List', keywords: ['todo', 'tasks', 'checklist'] }).join(),
    ).not.toMatch(/placeholder/);
    expect(
      problemsFor({ related: ['business/todo-list', 'text/case-converter'] }).join(),
    ).not.toMatch(/placeholder/);
  });

  it('keeps the site name out of tool copy', () => {
    const problems = problemsFor(
      { intro: `${valid.intro} Brought to you by Acme Tools.` },
      where,
      'Acme Tools',
    );
    expect(problems.join()).toMatch(/must not contain the site name/);
    expect(problemsFor({}, where, 'Acme Tools')).toEqual([]);
  });
});

describe('accepts and produces', () => {
  const accepts: ToolAccepts = {
    kinds: ['application/pdf'],
    minFiles: 2,
    action: 'Merge',
    intent: 'organize',
    relevance: 92,
    demoteWhen: ['encrypted'],
  };
  const withAccepts = (patch: Partial<ToolAccepts>) =>
    problemsFor({ accepts: { ...accepts, ...patch } });

  it('accepts the declaration the file-first plan gives for a merge tool', () => {
    expect(problemsFor({ accepts, produces: { kinds: ['application/pdf'] } })).toEqual([]);
  });

  it('accepts every kind of token: an id, a wildcard, image:raster, textual and *', () => {
    expect(
      withAccepts({ kinds: ['image/png', 'audio/*', 'image:raster', 'textual'], minFiles: 1 }),
    ).toEqual([]);
    expect(withAccepts({ kinds: ['*'], minFiles: 1 })).toEqual([]);
  });

  it('rejects the placeholders a file tool is scaffolded with, once the action is written', () => {
    const problems = problemsFor({
      accepts: { ...accepts, kinds: ['TODO/kind'], relevance: -1 },
      produces: { kinds: ['TODO/kind'] },
    });
    expect(problems).toContain('2 placeholder entries still say "TODO": write the real copy');
    expect(problems).toContain('accepts.relevance must be a whole number from 0 to 100');
    expect(problems.join()).toMatch(/accepts\.kinds entry "TODO\/kind" is not a known file kind/);
    expect(problems.join()).toMatch(/produces\.kinds entry "TODO\/kind" is not a known file kind/);
  });

  it('rejects kinds the table does not know, and repeats', () => {
    expect(withAccepts({ kinds: ['application/pfd'] }).join()).toMatch(
      /accepts\.kinds entry "application\/pfd" is not a known file kind/,
    );
    expect(withAccepts({ kinds: ['nonsense/*'] }).join()).toMatch(/not a known file kind/);
    expect(withAccepts({ kinds: ['application/pdf', 'application/pdf'] })).toContain(
      'accepts.kinds contains duplicates',
    );
  });

  it('needs something to accept: a file kind or a kind of pasted text', () => {
    expect(withAccepts({ kinds: [], minFiles: undefined })).toContain(
      'accepts must name at least one file kind or one kind of pasted text',
    );
    expect(withAccepts({ kinds: [], minFiles: undefined, text: ['jwt'] })).toEqual([]);
    expect(withAccepts({ kinds: [], text: ['jwt'] }).join()).toMatch(
      /minFiles and accepts\.maxFiles need at least one entry in accepts\.kinds/,
    );
    expect(withAccepts({ text: ['jwt', 'nonsense' as 'jwt'] }).join()).toMatch(
      /accepts\.text entry "nonsense" is not a known text signal/,
    );
  });

  it('checks the file counts', () => {
    expect(withAccepts({ minFiles: 0 })).toContain(
      'accepts.minFiles must be a whole number, 1 or more',
    );
    expect(withAccepts({ minFiles: 1.5 }).join()).toMatch(/minFiles must be a whole number/);
    expect(withAccepts({ minFiles: 3, maxFiles: 2 })).toContain(
      'accepts.maxFiles must be a whole number, at least accepts.minFiles',
    );
    expect(withAccepts({ minFiles: 2, maxFiles: 2 })).toEqual([]);
  });

  it('wants the action as a short verb phrase that does not repeat the title', () => {
    expect(withAccepts({ action: 'M' }).join()).toMatch(/accepts\.action is too short/);
    expect(withAccepts({ action: 'x'.repeat(33) }).join()).toMatch(/accepts\.action is too long/);
    expect(withAccepts({ action: 'merge' })).toContain(
      'accepts.action must start with a capital letter',
    );
    expect(withAccepts({ action: 'Merge.' })).toContain(
      'accepts.action must not end with punctuation',
    );
    expect(withAccepts({ action: 'Open in Sample Tool' }).join()).toMatch(
      /must not contain the tool title/,
    );
  });

  it('checks intent and relevance', () => {
    expect(withAccepts({ intent: 'tidy' as 'edit' }).join()).toMatch(
      /accepts\.intent must be one of: convert, compress, edit, organize, extract, inspect, protect, create/,
    );
    for (const relevance of [-1, 101, 50.5]) {
      expect(withAccepts({ relevance }), String(relevance)).toContain(
        'accepts.relevance must be a whole number from 0 to 100',
      );
    }
    expect(withAccepts({ relevance: 0 })).toEqual([]);
  });

  it('checks bestFor, the signals and mustInclude against what is accepted', () => {
    expect(withAccepts({ bestFor: ['image/png'] })).toContain(
      'accepts.bestFor entry "image/png" is not covered by accepts.kinds',
    );
    expect(withAccepts({ bestFor: ['image/*'] }).join()).toMatch(/is not a file kind id/);
    expect(withAccepts({ boostWhen: ['enormous' as 'large'] }).join()).toMatch(
      /accepts\.boostWhen entry "enormous" is not a known file signal/,
    );
    expect(withAccepts({ boostWhen: ['encrypted'] }).join()).toMatch(
      /boostWhen and accepts\.demoteWhen both list: encrypted/,
    );
    expect(withAccepts({ mustInclude: ['application/pdf'] })).toContain(
      'accepts.mustInclude needs accepts.mixedKinds: true',
    );
    expect(withAccepts({ mixedKinds: true, mustInclude: ['image/png'] })).toContain(
      'accepts.mustInclude entry "image/png" is not covered by accepts.kinds',
    );
    expect(
      withAccepts({
        kinds: ['video/*', 'application/x-subrip'],
        mixedKinds: true,
        mustInclude: ['video/*', 'application/x-subrip'],
      }),
    ).toEqual([]);
  });

  it('checks what a tool says it produces', () => {
    expect(problemsFor({ produces: { kinds: [] } })).toContain(
      'produces.kinds needs at least one entry',
    );
    expect(problemsFor({ produces: { kinds: ['image/pmg'] } }).join()).toMatch(
      /produces\.kinds entry "image\/pmg" is not a known file kind/,
    );
  });
});

describe('limits', () => {
  const files: ToolAccepts = {
    kinds: ['image/*'],
    action: 'Compress',
    intent: 'compress',
    relevance: 90,
  };

  it('accepts sensible limits', () => {
    expect(
      problemsFor({
        accepts: files,
        limits: { maxInputBytes: 50_000_000, maxFiles: 200, warnBytes: 20_000_000 },
      }),
    ).toEqual([]);
    expect(problemsFor({ limits: { maxTextBytes: 1_000_000 } })).toEqual([]);
  });

  it('wants whole, positive numbers and known names', () => {
    expect(problemsFor({ accepts: files, limits: { maxInputBytes: 0 } })).toContain(
      'limits.maxInputBytes must be a whole number, 1 or more',
    );
    expect(problemsFor({ accepts: files, limits: { maxFiles: 2.5 } }).join()).toMatch(
      /limits\.maxFiles must be a whole number/,
    );
    expect(problemsFor({ limits: { maxBytes: 5 } as never }).join()).toMatch(
      /limits\.maxBytes is not a limit\. Known limits: maxInputBytes, maxTextBytes, maxFiles, maxTotalBytes, warnBytes/,
    );
  });

  it('keeps file limits for tools that take files', () => {
    expect(problemsFor({ limits: { maxInputBytes: 1000 } }).join()).toMatch(
      /limits\.maxInputBytes is about files, but the tool declares no accepts\.kinds/,
    );
  });

  it('caps text at what a text area can hold', () => {
    expect(problemsFor({ limits: { maxTextBytes: 64 * 1024 * 1024 } }).join()).toMatch(
      /limits\.maxTextBytes may be at most 33554432/,
    );
  });

  it('catches limits that contradict each other or the accepted counts', () => {
    expect(problemsFor({ accepts: { ...files, minFiles: 2 }, limits: { maxFiles: 1 } })).toContain(
      'limits.maxFiles is below accepts.minFiles, so the tool could never run',
    );
    expect(problemsFor({ accepts: { ...files, maxFiles: 1 }, limits: { maxFiles: 5 } })).toContain(
      'limits.maxFiles is above accepts.maxFiles',
    );
    expect(
      problemsFor({ accepts: files, limits: { maxInputBytes: 100, warnBytes: 100 } }),
    ).toContain('limits.warnBytes must be below limits.maxInputBytes, or it can never show');
    expect(
      problemsFor({ accepts: files, limits: { maxInputBytes: 100, maxTotalBytes: 50 } }),
    ).toContain('limits.maxTotalBytes is below limits.maxInputBytes');
  });
});

describe('flags', () => {
  it('accepts every known flag', () => {
    expect(
      problemsFor({
        flags: {
          heavy: true,
          needsWorker: true,
          needsIsolation: false,
          network: false,
          sandbox: true,
          persists: false,
        },
      }),
    ).toEqual([]);
  });

  it('rejects unknown flags and values that are not true or false', () => {
    expect(problemsFor({ flags: { offline: true } as never }).join()).toMatch(
      /flags\.offline is not a flag\. Known flags: heavy, needsWorker, needsIsolation, network, sandbox, persists/,
    );
    expect(problemsFor({ flags: { heavy: 'yes' } as never })).toContain(
      'flags.heavy must be true or false',
    );
  });

  it('refuses needsIsolation while the site is not cross-origin isolated', () => {
    expect(problemsFor({ flags: { needsIsolation: true } }).join()).toMatch(
      /flags\.needsIsolation is set, but the site is not cross-origin isolated/,
    );
  });

  it('stops a tool that sends requests from claiming nothing leaves the device', () => {
    const claims = [
      'It works offline once the page has loaded, like every tool here.',
      'Everything is done without an internet connection after the first visit.',
      'It makes no network requests at all while you work.',
      'Your request never leaves your device.',
      'Nothing is uploaded while the tool runs.',
    ];
    for (const claim of claims) {
      const intro = `${valid.intro} ${claim}`;
      expect(problemsFor({ intro, flags: { network: true } }).join(), claim).toMatch(
        /flags\.network is set, but the copy claims/,
      );
      // The same sentence is fine for a tool that sends nothing.
      expect(problemsFor({ intro }), claim).toEqual([]);
    }
  });

  it('stops a tool that keeps content from claiming nothing is stored', () => {
    const faq = [
      { q: 'Are my notes saved?', a: 'Nothing is stored: close the tab and they are gone.' },
      valid.faq[1]!,
    ];
    expect(problemsFor({ faq, flags: { persists: true } }).join()).toMatch(
      /flags\.persists is set, but the copy claims that nothing is stored \("Nothing is stored"\)/,
    );
    expect(problemsFor({ faq })).toEqual([]);
  });
});

const hostFields = {
  mode: field.segmented('Direction', { encode: 'Encode', decode: 'Decode' }, 'encode'),
  urlSafe: field.toggle('URL-safe output'),
  width: field.number('Width', 80, { min: 20, max: 200, step: 1 }),
  tint: field.color('Color', '#0b7c78'),
  note: field.text('Note', '', { maxLength: 10 }),
  quality: field.slider('Quality', 80, { min: 1, max: 100 }),
} satisfies Fields;

const host: OwnToolMeta = {
  ...valid,
  slug: 'host-tool',
  title: 'Host Tool',
  accepts: { kinds: ['textual'], maxFiles: 1, action: 'Encode', intent: 'convert', relevance: 20 },
  limits: { maxTextBytes: 1_000_000 },
  flags: { needsWorker: true },
};

const preset: PresetToolMeta = {
  slug: 'decoder',
  category: 'text',
  title: 'Sample Decoder',
  description:
    'Reads an encoded string back into the words it was made from, as you paste it, and says when it is not text.',
  intro:
    'Someone sent you a block of characters and you need to know what it says. Paste it and the original text appears, with a note when the content turns out not to be text at all.',
  keywords: ['decode', 'unscramble', 'read string'],
  faq: [
    {
      q: 'What if the string is damaged?',
      a: 'The message names the first character it trips on.',
    },
    { q: 'Can it encode as well?', a: 'Yes. Switch the direction and type the text to encode.' },
  ],
  accepts: {
    kinds: ['text/plain'],
    maxFiles: 1,
    action: 'Decode',
    intent: 'convert',
    relevance: 30,
  },
  preset: { of: 'text/host-tool', values: { mode: 'decode' } },
};

const presetWhere = { category: 'text', slug: 'decoder' };
const presetProblems = (patch: Partial<PresetToolMeta>) =>
  validateToolMeta({ ...preset, ...patch }, presetWhere);
const against = (patch: Partial<PresetToolMeta>, fields: Fields | undefined = hostFields) =>
  validatePreset({ ...preset, ...patch }, { meta: host, fields });

describe('presets', () => {
  it('accepts a preset with its own copy and none of its host’s code', () => {
    expect(validateToolMeta(defineTool(preset), presetWhere)).toEqual([]);
    expect(against({})).toEqual([]);
    expect(isPreset(preset)).toBe(true);
    expect(isPreset(valid)).toBe(false);
  });

  it('lets a preset leave out related and how-it-works, and checks them when given', () => {
    expect(presetProblems({ related: ['text/ok'] }).join()).toMatch(/related needs at least 2/);
    expect(presetProblems({ howItWorks: ['Too short'] }).join()).toMatch(/howItWorks/);
  });

  it('does not let a preset declare flags of its own', () => {
    expect(presetProblems({ flags: { heavy: true } } as never).join()).toMatch(
      /a preset must not declare flags/,
    );
  });

  it('checks the shape of the preset itself', () => {
    expect(presetProblems({ preset: { of: 'host-tool', values: {} } }).join()).toMatch(
      /preset\.of "host-tool" must look like "category\/slug"/,
    );
    expect(presetProblems({ preset: { of: 'text/decoder', values: {} } })).toContain(
      'preset.of must not be the tool itself',
    );
    expect(
      presetProblems({ preset: { of: 'text/host-tool', values: { mode: ['decode'] as never } } }),
    ).toContain('preset.values.mode must be a string, a number or a boolean');
    expect(presetProblems({ preset: { of: 'text/TODO-host', values: {} } }).join()).toMatch(
      /placeholder/,
    );
    expect(presetProblems({ preset: { of: 'business/todo-list', values: {} } }).join()).not.toMatch(
      /placeholder/,
    );
  });

  it('must point at a tool that exists and is not itself a preset', () => {
    expect(validatePreset(preset, { meta: undefined, fields: undefined })).toEqual([
      'preset.of "text/host-tool" is not a tool: there is no src/tools/text/host-tool/',
    ]);
    const chained = { ...preset, slug: 'host-tool', preset: { of: 'text/origin', values: {} } };
    expect(validatePreset(preset, { meta: chained, fields: hostFields })).toEqual([
      'preset.of "text/host-tool" is itself a preset of text/origin: point at that tool instead',
    ]);
  });

  it('checks every value against the host’s options', () => {
    const values = (entries: Record<string, string | number | boolean>) =>
      against({ preset: { of: 'text/host-tool', values: entries } });

    expect(values({ direction: 'decode' }).join()).toMatch(
      /preset\.values\.direction is not an option of text\/host-tool\. Its options: mode, urlSafe, width, tint, note, quality/,
    );
    expect(values({ mode: 'reverse' })).toContain(
      'preset.values.mode must be one of: encode, decode (it is "reverse")',
    );
    expect(values({ urlSafe: 'yes' })).toContain(
      'preset.values.urlSafe must be true or false (it is "yes")',
    );
    expect(values({ width: '80' })).toContain('preset.values.width must be a number (it is "80")');
    expect(values({ width: 10 })).toContain('preset.values.width must be at least 20 (it is 10)');
    expect(values({ width: 500 })).toContain('preset.values.width must be at most 200 (it is 500)');
    expect(values({ tint: 'teal' })).toContain(
      'preset.values.tint must be a color written as #rrggbb (it is "teal")',
    );
    expect(values({ note: 'much too long a note' })).toContain(
      'preset.values.note must be at most 10 characters (it is "much too long a note")',
    );
    // A value the form would rewrite (colors are kept in lower case) must be written that way.
    expect(values({ tint: '#FF0000' }).join()).toMatch(
      /preset\.values\.tint is not kept as written by text\/host-tool/,
    );
    expect(
      values({
        mode: 'decode',
        urlSafe: true,
        width: 120,
        tint: '#ff0000',
        note: 'ok',
        quality: 5,
      }),
    ).toEqual([]);
  });

  it('cannot check values when the host has no options file', () => {
    expect(validatePreset(preset, { meta: host, fields: undefined }).join()).toMatch(
      /has no options\.ts exporting "fields"/,
    );
    expect(
      validatePreset(
        { ...preset, preset: { of: 'text/host-tool', values: {} } },
        { meta: host, fields: undefined },
      ),
    ).toEqual([]);
  });

  it('refuses copy that is its host’s, or nearly', () => {
    expect(against({ title: 'Host  tool' }).join()).toMatch(/title is the same as its host's/);
    expect(against({ description: host.description }).join()).toMatch(
      /description is the same as its host's \(text\/host-tool\): a preset needs copy of its own/,
    );
    expect(against({ intro: host.intro.replace('A longer', 'A long') }).join()).toMatch(
      /intro is nearly the same as its host's/,
    );
    expect(against({ faq: [host.faq[0]!, preset.faq[1]!] }).join()).toMatch(
      /1 faq answer is copied from its host/,
    );
    expect(against({ keywords: ['sample', 'demo', 'example'] }).join()).toMatch(
      /keywords add nothing to its host's/,
    );
  });

  it('keeps what a preset accepts and its limits inside its host’s', () => {
    expect(against({ accepts: undefined }).join()).toMatch(
      /the host text\/host-tool declares accepts, so this preset needs its own/,
    );
    expect(against({ accepts: { ...preset.accepts!, kinds: ['application/pdf'] } }).join()).toMatch(
      /accepts\.kinds entry "application\/pdf" is not something the host/,
    );
    expect(against({ limits: { maxTextBytes: 2_000_000 } }).join()).toMatch(
      /limits\.maxTextBytes is above its host's \(text\/host-tool allows 1000000\)/,
    );
    expect(against({ limits: { maxTextBytes: 500_000 } })).toEqual([]);
    const fileless = { ...host, accepts: undefined };
    expect(validatePreset(preset, { meta: fileless, fields: hostFields }).join()).toMatch(
      /accepts\.kinds names files, but the host text\/host-tool accepts none/,
    );
  });

  it('measures a limit against what the host allows, defaults included', () => {
    // The host leaves maxInputBytes at the default of 2 GiB.
    expect(against({ limits: { maxInputBytes: 3 * 1024 ** 3 } }).join()).toMatch(
      /limits\.maxInputBytes is above its host's \(text\/host-tool allows 2147483648\)/,
    );
    // Its maxFiles comes from accepts.maxFiles.
    expect(against({ limits: { maxFiles: 5 } }).join()).toMatch(
      /limits\.maxFiles is above its host's \(text\/host-tool allows 1\)/,
    );
    // The host sets no combined cap or warning, so a preset may add one.
    expect(against({ limits: { maxTotalBytes: 10_000, warnBytes: 5_000 } })).toEqual([]);
  });

  it('keeps the file counts, text and output a preset declares inside its host’s', () => {
    expect(against({ accepts: { ...preset.accepts!, maxFiles: 50, prefersMany: true } })).toEqual([
      "accepts.maxFiles is above its host's (text/host-tool takes at most 1)",
    ]);
    const { maxFiles: _maxFiles, ...unbounded } = preset.accepts!;
    expect(against({ accepts: unbounded })).toEqual([
      'accepts.maxFiles is missing: the host text/host-tool takes at most 1',
    ]);
    const pair = { meta: { ...host, accepts: { ...host.accepts!, minFiles: 2, maxFiles: 2 } } };
    expect(
      validatePreset(
        { ...preset, accepts: { ...preset.accepts!, maxFiles: 2 } },
        { ...pair, fields: hostFields },
      ),
    ).toEqual(["accepts.minFiles is below its host's (text/host-tool needs at least 2)"]);

    const reading = { meta: { ...host, accepts: { ...host.accepts!, text: ['base64' as const] } } };
    const withText = (text: NonNullable<PresetToolMeta['accepts']>['text']) =>
      validatePreset(
        { ...preset, accepts: { ...preset.accepts!, text } },
        { ...reading, fields: hostFields },
      );
    expect(withText(['base64'])).toEqual([]);
    expect(withText(['jwt'])).toEqual([
      'accepts.text entry "jwt" is not text the host text/host-tool recognises',
    ]);

    const making = { meta: { ...host, produces: { kinds: ['text/plain' as const] } } };
    const withProduces = (kinds: NonNullable<PresetToolMeta['produces']>['kinds']) =>
      validatePreset({ ...preset, produces: { kinds } }, { ...making, fields: hostFields });
    expect(withProduces(['text/plain'])).toEqual([]);
    expect(withProduces(['application/pdf'])).toEqual([
      'produces.kinds entry "application/pdf" is not something the host text/host-tool makes',
    ]);
    expect(against({ produces: { kinds: ['text/plain'] } })).toEqual([
      'produces.kinds entry "text/plain" is not something the host text/host-tool makes',
    ]);
  });
});

describe('resolveTool', () => {
  it('leaves a tool of its own as it is, naming itself as host', () => {
    const resolved = resolveTool(valid);
    expect(resolved.host).toBe('text/sample-tool');
    expect(resolved.flags).toEqual({});
    expect(resolved.preset).toBeUndefined();
    expect(resolved.title).toBe(valid.title);
  });

  it('fills a preset in from its host: flags, steps, related, limits', () => {
    const resolved = resolveTool(preset, host);
    expect(resolved.host).toBe('text/host-tool');
    expect(resolved.title).toBe('Sample Decoder');
    expect(resolved.flags).toEqual({ needsWorker: true });
    expect(resolved.howItWorks).toEqual(host.howItWorks);
    expect(resolved.related).toEqual(host.related);
    expect(resolved.limits).toEqual(host.limits);
    expect(resolved.accepts?.action).toBe('Decode');
    expect(resolved.preset).toEqual({ of: 'text/host-tool', values: { mode: 'decode' } });
  });

  it('keeps what a preset declares for itself', () => {
    const own = resolveTool(
      { ...preset, related: ['text/a', 'text/b'], limits: { maxTextBytes: 10 } },
      host,
    );
    expect(own.related).toEqual(['text/a', 'text/b']);
    expect(own.limits).toEqual({ maxTextBytes: 10 });
  });

  it('keeps every host limit a preset does not tighten', () => {
    const strict = { ...host, limits: { maxInputBytes: 50e6, maxTotalBytes: 200e6 } };
    const resolved = resolveTool({ ...preset, limits: { warnBytes: 10e6 } }, strict);
    expect(resolved.limits).toEqual({ maxInputBytes: 50e6, maxTotalBytes: 200e6, warnBytes: 10e6 });
    expect(resolveTool({ ...preset, limits: { maxInputBytes: 1e6 } }, strict).limits).toEqual({
      maxInputBytes: 1e6,
      maxTotalBytes: 200e6,
    });
    expect(resolveTool(preset, { ...host, limits: undefined }).limits).toBeUndefined();
  });

  it('copes with a preset whose host is missing, so validation can report it', () => {
    const resolved = resolveTool(preset);
    expect(resolved.related).toEqual([]);
    expect(resolved.howItWorks).toEqual([]);
    expect(resolved.host).toBe('text/host-tool');
  });
});

describe('fieldValueProblem and copySimilarity', () => {
  it('accepts values a control could produce', () => {
    expect(fieldValueProblem(hostFields.mode, 'decode')).toBeNull();
    expect(fieldValueProblem(hostFields.width, 20)).toBeNull();
    expect(fieldValueProblem(hostFields.width, Number.NaN)).toBe('must be a number');
  });

  it('measures shared three-word runs', () => {
    expect(copySimilarity('the quick brown fox', 'the quick brown fox')).toBe(1);
    expect(copySimilarity('The quick, brown FOX!', 'the quick brown fox')).toBe(1);
    expect(copySimilarity('the quick brown fox', 'a slow green turtle')).toBe(0);
    expect(copySimilarity('', 'anything at all')).toBe(0);
    expect(copySimilarity('one two', 'one two')).toBe(1);
  });
});

describe('ids and paths', () => {
  it('builds ids and trailing-slash paths', () => {
    const meta: ToolMeta = valid;
    expect(toolId(meta)).toBe('text/sample-tool');
    expect(toolPath(meta)).toBe('/text/sample-tool/');
    expect(toolPath('pdf/merge-pdf')).toBe('/pdf/merge-pdf/');
  });
});
