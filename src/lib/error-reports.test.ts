import { describe, expect, it } from 'vitest';
import {
  ALLOWED_MESSAGES,
  createReportGate,
  frameOrigin,
  gateMessage,
  isExpectedFailure,
  MAX_REPORTS,
  reportKey,
  scrubEvent,
  scrubMessage,
  stackIsOwn,
  WITHHELD,
  type CleanEvent,
  type IncomingEvent,
  type ReportContext,
  type StackFrame,
} from './error-reports';
import { ToolError } from './errors';

const ORIGIN = 'https://site.example';
const CHUNK = `${ORIGIN}/_next/static/chunks/0a1b2c3d4e5f6789.js`;
const scrub = (message: unknown) => scrubMessage(message, ORIGIN);

const context = (over: Partial<ReportContext> = {}): ReportContext => ({
  origin: ORIGIN,
  page: `${ORIGIN}/calc/unit-converter/?secret=1#value=42`,
  tool: 'calc/unit-converter',
  release: '0123456789abcdef0123456789abcdef01234567',
  ...over,
});

/** An event shaped like the one the library hands `beforeSend`, with everything it may add. */
function libraryEvent(over: Partial<IncomingEvent> = {}): IncomingEvent {
  return {
    event_id: '0123456789abcdef0123456789abcdef',
    timestamp: 1_765_000_000.5,
    platform: 'javascript',
    level: 'error',
    environment: 'production',
    release: 'something-else',
    exception: {
      values: [
        {
          type: 'TypeError',
          value: "Cannot read properties of undefined (reading 'files')",
          mechanism: { type: 'onerror', handled: false },
          stacktrace: {
            frames: [
              { filename: '<anonymous>', function: 'Array.map', in_app: false },
              {
                filename: `${CHUNK}?v=2#frag`,
                abs_path: `${CHUNK}?v=2#frag`,
                function: 'handleDrop',
                lineno: 12,
                colno: 3405,
                in_app: true,
                vars: { name: 'holiday.jpg' },
                pre_context: ['const secret = "x"'],
              },
            ],
          },
        },
      ],
    },
    breadcrumbs: [{ category: 'ui.click', message: 'button#merge' }],
    user: { id: '42', ip_address: '203.0.113.9', email: 'jane@example.com' },
    request: {
      url: `${ORIGIN}/calc/unit-converter/?secret=1#value=42`,
      headers: {
        'User-Agent': 'Mozilla/5.0',
        Cookie: 'session=abc',
        Referer: 'https://mail.example.org/inbox/7',
      },
      cookies: { session: 'abc' },
      query_string: 'secret=1',
    },
    contexts: {
      trace: { trace_id: 'a'.repeat(32), span_id: 'b'.repeat(16) },
      app: { nested: { deeper: { file: 'tax-return.pdf' } } },
    },
    extra: { input: 'my typed text' },
    tags: { tool: 'calc/unit-converter', name: 'jane' },
    fingerprint: ['{{ default }}', 'jane'],
    sdkProcessingMetadata: { normalizedRequest: { url: 'x' } },
    ...over,
  };
}

describe('scrubMessage', () => {
  it('leaves an ordinary error message alone', () => {
    expect(scrub('x is not a function')).toBe('x is not a function');
    expect(scrub('Minified React error #418; visit the docs')).toBe(
      'Minified React error #418; visit the docs',
    );
    expect(scrub("can't access property of undefined")).toBe("can't access property of undefined");
    expect(scrub('e.key is undefined')).toBe('e.key is undefined');
  });

  it('replaces text in every kind of quote', () => {
    expect(scrub("Cannot read properties of undefined (reading 'files')")).toBe(
      "Cannot read properties of undefined (reading '[text]')",
    );
    expect(scrub('Unexpected token "my secret", expected value')).toBe(
      'Unexpected token "[text]", expected value',
    );
    expect(scrub('Bad `input here`')).toBe('Bad `[text]`');
    expect(scrub('Bad “curly words” and ‘single ones’ and «guillemets» and „low“')).toBe(
      'Bad “[text]” and ‘[text]’ and «[text]» and „[text]“',
    );
  });

  it('replaces file names and paths', () => {
    expect(scrub('Could not decode holiday-photo.JPG')).toBe('Could not decode [file]');
    expect(scrub('IMG_2034.heic: unsupported')).toBe('[file]: unsupported');
    expect(scrub('failed on Résumé-final.docx today')).toBe('failed on [file] today');
    expect(scrub('open C:\\Users\\jane\\Desktop\\taxes failed')).toBe('open [file] failed');
    expect(scrub('ENOENT /home/jane/notes')).toBe('ENOENT [file]');
  });

  it('replaces e-mail addresses, long numbers and long tokens', () => {
    expect(scrub('no account for jane.doe+x@mail.example.org')).toBe('no account for [email]');
    expect(scrub('card 4111 1111 1111 1111 declined')).toBe('card [number] declined');
    expect(scrub('id 1234567 missing')).toBe('id [number] missing');
    expect(scrub('id 12345 kept')).toBe('id 12345 kept');
    expect(scrub('token eyJhbGciOiJIUzI1NiJ9abc rejected')).toBe('token [token] rejected');
    expect(scrub(`key ${'a'.repeat(40)}`)).toBe('key [token]');
    expect(scrub('getContextAttributes failed')).toBe('getContextAttributes failed');
  });

  it('respects word boundaries around single-quoted text and long numbers across Unicode and astral characters', () => {
    // Apostrophes after ASCII, non-ASCII and astral letters are kept; quotes after punctuation or emoji are scrubbed.
    expect(scrub("can't access 'secret'")).toBe("can't access '[text]'");
    expect(scrub("d'un 'secret'")).toBe("d'un '[text]'");
    expect(scrub("𐐀's 'secret'")).toBe("𐐀's '[text]'");
    expect(scrub("😀'secret'")).toBe("😀'[text]'");
    // Word-attached digits stay untouched, while a following standalone long number is scrubbed.
    expect(scrub('id1234567 and 1234567')).toBe('id1234567 and [number]');
    expect(scrub('x12 345678')).toBe('x12 [number]');
    expect(scrub('𐐀1234567 and 😀1234567')).toBe('𐐀1234567 and 😀[number]');
  });

  it('replaces a value the browser copies into its own message unquoted', () => {
    // Messages as V8 and Firefox write them for a person's input.
    expect(scrub('Invalid regular expression: /my secret (/: Unterminated group')).toBe(
      'Invalid regular expression: /[text]/: Unterminated group',
    );
    expect(scrub('Invalid regular expression: /jane doe/gx: Invalid flags')).toBe(
      'Invalid regular expression: /[text]/gx: Invalid flags',
    );
    expect(scrub('Cannot convert jane doe to a BigInt')).toBe('Cannot convert [text] to a BigInt');
    expect(scrub("Cannot use 'in' operator to search for 'x' in jane doe")).toBe(
      "Cannot use '[text]' operator to search for '[text]' in [text]",
    );
    expect(scrub('Invalid currency code : jane')).toBe('Invalid currency code : [text]');
    expect(scrub('Invalid time zone specified: Jane Doe')).toBe(
      'Invalid time zone specified: [text]',
    );
    expect(scrub('invalid time zone in DateTimeFormat(): JANE DOE')).toBe(
      'invalid time zone in DateTimeFormat(): [text]',
    );
    expect(scrub('URL constructor: jane doe is not a valid URL.')).toBe(
      'URL constructor: [text] is not a valid URL.',
    );
    expect(scrub('Value jane out of range for Intl.DisplayNames options property type')).toBe(
      'Value [text] out of range for Intl.DisplayNames options property type',
    );
    expect(scrub('Invalid regular expression: missing )')).toBe(
      'Invalid regular expression: missing )',
    );
  });

  it('replaces a value that runs over several lines, as text from a text area does', () => {
    // Each message as V8, JavaScriptCore or SpiderMonkey writes it for a
    // value with a line break in it; the engines copy the break verbatim.
    const cases: [string, string][] = [
      ['Cannot convert alpha\nbravo to a BigInt', 'Cannot convert [text] to a BigInt'],
      [
        'Invalid regular expression: /alpha\r\nbravo (/: Unterminated group',
        'Invalid regular expression: /[text]/: Unterminated group',
      ],
      [
        "Cannot use 'in' operator to search for 'x' in alpha\nbravo",
        "Cannot use '[text]' operator to search for '[text]' in [text]",
      ],
      [
        "Cannot use 'in' operator to search for 'alpha\nbravo' in y",
        "Cannot use '[text]' operator to search for '[text]' in [text]",
      ],
      ['Invalid currency code : alpha\nbravo', 'Invalid currency code : [text]'],
      ['Invalid time zone specified: alpha\nbravo', 'Invalid time zone specified: [text]'],
      ['invalid time zone: alpha\nbravo', 'invalid time zone: [text]'],
      [
        'URL constructor: alpha\nbravo is not a valid URL.',
        'URL constructor: [text] is not a valid URL.',
      ],
      ['"alpha\nbravo" cannot be parsed as a URL.', '"[text]" cannot be parsed as a URL.'],
      [
        'Value alpha\nbravo out of range for Intl.NumberFormat options property style',
        'Value [text] out of range for Intl.NumberFormat options property style',
      ],
      [
        `Unexpected token 'a', "alpha\nbravo" is not valid JSON`,
        `Unexpected token '[text]', "[text]" is not valid JSON`,
      ],
      [
        "Invalid unit argument for Intl.NumberFormat() 'alpha\nbravo'",
        "Invalid unit argument for Intl.NumberFormat() '[text]'",
      ],
      [
        "TextDecoder constructor: The given encoding 'alpha\nbravo' is not supported.",
        "TextDecoder constructor: The given encoding '[text]' is not supported.",
      ],
    ];
    const scrubbed = cases.map(([message]) => scrub(message));
    expect(scrubbed).toEqual(cases.map(([, expected]) => expected));
    for (const result of scrubbed) expect(result).not.toMatch(/alpha|bravo/);
  });

  it('replaces the whole value when the text that ends it also appears inside it', () => {
    // A value may hold the words the engine writes after it; everything up
    // to the last of them goes, since removing too much is safe and leaving
    // any of the value is not.
    const cases: [string, string][] = [
      [
        'Cannot convert alpha\nbravo to a BigInt charlie to a BigInt',
        'Cannot convert [text] to a BigInt',
      ],
      [
        'Invalid regular expression: /alpha\n/: bravo (/: Unterminated group',
        'Invalid regular expression: /[text]/: Unterminated group',
      ],
      [
        "Cannot use 'in' operator to search for 'x' in alpha\nbravo' in charlie",
        "Cannot use '[text]' operator to search for '[text]' in [text]",
      ],
      ['Invalid currency code : alpha\ncurrency code : bravo', 'Invalid currency code : [text]'],
      ['invalid time zone: alpha\ntime zone: bravo', 'invalid time zone: [text]'],
      [
        'URL constructor: alpha\nbravo is not a valid URL charlie is not a valid URL.',
        'URL constructor: [text] is not a valid URL.',
      ],
      [
        'Value alpha\nbravo out of range for charlie out of range for Intl.DisplayNames options property type',
        'Value [text] out of range for Intl.DisplayNames options property type',
      ],
    ];
    const scrubbed = cases.map(([message]) => scrub(message));
    expect(scrubbed).toEqual(cases.map(([, expected]) => expected));
    for (const result of scrubbed) expect(result).not.toMatch(/alpha|bravo|charlie/);
  });

  it("keeps this site's addresses as bare paths and replaces every other address", () => {
    expect(scrub(`Failed to fetch dynamically imported module: ${CHUNK}?q=jane#frag`)).toBe(
      `Failed to fetch dynamically imported module: ${CHUNK}`,
    );
    expect(scrub('Load failed: https://elsewhere.example/inbox/7?token=abc')).toBe(
      'Load failed: [address]',
    );
    expect(scrub('bad image data:image/png;base64,iVBORw0KGgo=')).toBe('bad image [address]');
    expect(scrub(`blob:${ORIGIN}/0b1c-uuid revoked`)).toBe('[address] revoked');
    expect(scrub('see javascript:alert(1)')).toBe('see [address]');
  });

  it('cannot be tricked into restoring something it set aside', () => {
    expect(scrub('\u00000\u0000 and "x"')).toBe('0 and "[text]"');
  });

  it('caps the length, collapses whitespace and handles what is not a string', () => {
    const long = scrub('word '.repeat(1000));
    expect(long.length).toBeLessThanOrEqual(300);
    expect(long.endsWith('…')).toBe(true);
    expect(scrub('a\n\n  b\tc')).toBe('a b c');
    expect(scrub(undefined)).toBe('');
    expect(scrub({ toString: () => 'jane' })).toBe('');
  });

  it('stays fast on hostile input', () => {
    const started = performance.now();
    scrub(`${'"'.repeat(5000)}${'a/'.repeat(5000)}${'1 '.repeat(5000)}`);
    scrub('x'.repeat(100_000));
    scrub('Invalid regular expression: /'.repeat(100));
    scrub('Cannot convert Value time zone: '.repeat(100));
    expect(performance.now() - started).toBeLessThan(500);
  });
});

describe('frameOrigin', () => {
  it("tells this site's frames from the browser's and from everyone else's", () => {
    expect(frameOrigin(CHUNK, ORIGIN)).toBe('own');
    expect(frameOrigin(`${ORIGIN}/calc/x/?a=1`, ORIGIN)).toBe('own');
    expect(frameOrigin(undefined, ORIGIN)).toBe('native');
    expect(frameOrigin('<anonymous>', ORIGIN)).toBe('native');
    expect(frameOrigin('[native code]', ORIGIN)).toBe('native');
    for (const foreign of [
      'chrome-extension://abcdefgh/content.js',
      'moz-extension://1234/inject.js',
      'safari-web-extension://x/y.js',
      'webkit-masked-url://hidden/',
      'https://cdn.elsewhere.example/lib.js',
      'http://site.example/_next/static/x.js',
      `blob:${ORIGIN}/0b1c`,
      'data:text/javascript,1',
      'eval at x',
      42,
    ]) {
      expect(frameOrigin(foreign, ORIGIN), String(foreign)).toBe('foreign');
    }
  });
});

describe('stackIsOwn', () => {
  const error = (stack: string, message = 'boom', name = 'Error') => ({ name, message, stack });

  it("accepts a stack in the site's own scripts, in each engine's format", () => {
    expect(
      stackIsOwn(
        error(`Error: boom\n    at f (${CHUNK}:1:20)\n    at ${ORIGIN}/x/?a=1:3:4`),
        ORIGIN,
      ),
    ).toBe(true);
    expect(stackIsOwn(error(`f@${CHUNK}:1:20\n@${ORIGIN}/x/:3:4\n`), ORIGIN)).toBe(true);
    expect(stackIsOwn(error(`global code@${CHUNK}:1:20\nmap@[native code]`), ORIGIN)).toBe(true);
  });

  it('refuses a stack that passes through anything else', () => {
    for (const frame of [
      `@blob:${ORIGIN}/0b1c-uuid:1:7`,
      `    at blob:${ORIGIN}/0b1c-uuid:1:7`,
      '    at chrome-extension://abcdefgh/content.js:1:1',
      'inject@moz-extension://1234/inject.js:2:3',
      'f@safari-web-extension://x/y.js:1:1',
      '@webkit-masked-url://hidden/:1:1',
      '    at https://cdn.elsewhere.example/lib.js:1:1',
      '@data:text/javascript,throw 1:1:1',
    ]) {
      expect(stackIsOwn(error(`f@${CHUNK}:1:1\n${frame}`), ORIGIN), frame).toBe(false);
    }
  });

  it('does not count an address in the message, which some engines put first', () => {
    const message = 'Failed to fetch https://elsewhere.example/x';
    expect(
      stackIsOwn(error(`TypeError: ${message}\n    at ${CHUNK}:1:1`, message, 'TypeError'), ORIGIN),
    ).toBe(true);
  });

  it('refuses what has no stack or will not be read', () => {
    expect(stackIsOwn({ message: 'x' }, ORIGIN)).toBe(false);
    expect(stackIsOwn('a string', ORIGIN)).toBe(false);
    expect(stackIsOwn(null, ORIGIN)).toBe(false);
    const hostile = {
      get stack(): string {
        throw new Error('no');
      },
    };
    expect(stackIsOwn(hostile, ORIGIN)).toBe(false);
  });
});

describe('scrubEvent', () => {
  it('builds the report from the allowed fields and nothing else', () => {
    const clean = scrubEvent(libraryEvent(), context());
    expect(clean).toEqual({
      event_id: '0123456789abcdef0123456789abcdef',
      timestamp: 1_765_000_000.5,
      platform: 'javascript',
      level: 'error',
      release: '0123456789abcdef0123456789abcdef01234567',
      exception: {
        values: [
          {
            type: 'TypeError',
            value: "Cannot read properties of undefined (reading '[text]')",
            stacktrace: { frames: [{ filename: CHUNK, lineno: 12, colno: 3405, in_app: true }] },
          },
        ],
      },
      request: { url: `${ORIGIN}/calc/unit-converter/` },
      tags: { tool: 'calc/unit-converter' },
    });
    const text = JSON.stringify(clean);
    for (const leak of [
      'secret',
      'value=42',
      'holiday',
      'jane',
      '203.0.113',
      'session',
      'Cookie',
      'User-Agent',
      'Referer',
      'inbox',
      'tax-return',
      'my typed text',
      'trace_id',
      'button#merge',
      'handleDrop',
      'something-else',
      'v=2',
    ]) {
      expect(text, leak).not.toContain(leak);
    }
  });

  it('never reports an expected failure', () => {
    const event = libraryEvent();
    event.exception!.values![0]!.type = 'ToolError';
    expect(scrubEvent(event, context())).toBeNull();
  });

  it('drops errors from extensions and other sites, even when a frame of ours is in the stack', () => {
    for (const foreign of ['chrome-extension://abc/content.js', 'https://cdn.example/x.js']) {
      const event = libraryEvent();
      event.exception!.values![0]!.stacktrace!.frames!.push({ filename: foreign, lineno: 1 });
      expect(scrubEvent(event, context()), foreign).toBeNull();
    }
  });

  it('drops "Script error." and anything it cannot trace to a line of ours', () => {
    expect(
      scrubEvent(
        libraryEvent({ exception: { values: [{ type: 'Error', value: 'Script error.' }] } }),
        context(),
      ),
    ).toBeNull();
    const native = libraryEvent();
    native.exception!.values![0]!.stacktrace = { frames: [{ filename: '<anonymous>' }] };
    expect(scrubEvent(native, context())).toBeNull();
    const none = libraryEvent();
    delete none.exception!.values![0]!.stacktrace;
    expect(scrubEvent(none, context())).toBeNull();
    expect(scrubEvent(libraryEvent({ exception: { values: [] } }), context())).toBeNull();
    expect(scrubEvent(libraryEvent({ exception: undefined }), context())).toBeNull();
    expect(scrubEvent({ message: 'a log line' } as IncomingEvent, context())).toBeNull();
  });

  it('refuses malformed frames and a page that is not on this site', () => {
    const bad = libraryEvent();
    (bad.exception!.values![0]!.stacktrace!.frames as unknown[]).push('not a frame');
    expect(scrubEvent(bad, context())).toBeNull();
    expect(scrubEvent(libraryEvent(), context({ page: 'https://evil.example/x' }))).toBeNull();
  });

  it('keeps only sane values for every field it does keep', () => {
    const event = libraryEvent({ event_id: 'not-an-id', timestamp: Number.NaN });
    const value = event.exception!.values![0]!;
    value.type = 'Error: with "jane" inside';
    const frame = value.stacktrace!.frames![1]!;
    frame.lineno = -1;
    frame.colno = 1.5;
    const clean = scrubEvent(event, context({ tool: 'not a tool id', release: 'v1 jane' }))!;
    expect(clean.event_id).toBeUndefined();
    expect(clean.timestamp).toBeUndefined();
    expect(clean.release).toBeUndefined();
    expect(clean.tags).toBeUndefined();
    expect(clean.exception.values[0]!.type).toBe('Error');
    expect(clean.exception.values[0]!.stacktrace.frames[0]).toEqual({
      filename: CHUNK,
      in_app: true,
    });
    expect(scrubEvent(libraryEvent(), context({ tool: null }))!.tags).toBeUndefined();
  });

  it('keeps at most three linked errors and fifty frames, the newest of each', () => {
    const frames = Array.from({ length: 80 }, (_, line) => ({ filename: CHUNK, lineno: line }));
    const values = Array.from({ length: 5 }, (_, index) => ({
      type: 'Error',
      value: `name${index} is not defined`,
      stacktrace: { frames },
    }));
    const clean = scrubEvent(libraryEvent({ exception: { values } }), context())!;
    expect(clean.exception.values.map((value) => value.value)).toEqual([
      'name2 is not defined',
      'name3 is not defined',
      'name4 is not defined',
    ]);
    expect(clean.exception.values[0]!.stacktrace.frames).toHaveLength(50);
    expect(clean.exception.values[0]!.stacktrace.frames[0]!.lineno).toBe(30);
  });

  it('drops document-only stacks from injected DOM or WKWebView scripts', () => {
    const page = `${ORIGIN}/code/gitignore-generator/`;
    const docOnly = libraryEvent({
      exception: {
        values: [
          {
            type: 'TypeError',
            value: "undefined is not an object (evaluating 'a.b')",
            stacktrace: {
              frames: [
                { filename: page, lineno: 3, colno: 185 },
                { filename: `${page}?q=1#frag`, lineno: 3, colno: 362 },
              ],
            },
          },
        ],
      },
    });
    expect(
      scrubEvent(docOnly, context({ origin: ORIGIN, page, tool: 'code/gitignore-generator' })),
    ).toBeNull();
  });

  it('drops document-only stacks after a client-side navigation changed the page address', () => {
    const loadedAt = `${ORIGIN}/`;
    const page = `${ORIGIN}/code/gitignore-generator/`;
    const injected = libraryEvent({
      exception: {
        values: [
          {
            type: 'TypeError',
            value: "undefined is not an object (evaluating 'a.b')",
            stacktrace: { frames: [{ filename: loadedAt, lineno: 3, colno: 185 }] },
          },
        ],
      },
    });
    expect(
      scrubEvent(injected, context({ origin: ORIGIN, page, tool: 'code/gitignore-generator' })),
    ).toBeNull();
  });

  it('drops raw messages referencing WebKit/iOS host bridges or extension runtimes', () => {
    for (const rawMessage of [
      "undefined is not an object (evaluating 'window.webkit.messageHandlers.app.postMessage')",
      "undefined is not an object (evaluating 'window.__gCrWeb.autofill.extractForms')",
      "undefined is not an object (evaluating '__firefox__.reader.checkReadability')",
      "Can't load safari-web-extension://abc/content.js",
      "Can't load safari-extension://abc/content.js",
      'Error in webkit-masked-url://hidden/',
    ]) {
      const event = libraryEvent({
        exception: {
          values: [
            {
              type: 'TypeError',
              value: rawMessage,
              stacktrace: { frames: [{ filename: CHUNK, lineno: 1, colno: 1 }] },
            },
          ],
        },
      });
      expect(scrubEvent(event, context()), rawMessage).toBeNull();
    }
  });

  it('still accepts mixed stacks containing both a site script asset and the document URL', () => {
    const page = `${ORIGIN}/x/`;
    const mixed = libraryEvent({
      exception: {
        values: [
          {
            type: 'TypeError',
            value: "Cannot read properties of undefined (reading 'files')",
            stacktrace: {
              frames: [
                { filename: CHUNK, lineno: 10, colno: 20 },
                { filename: page, lineno: 1, colno: 50 },
              ],
            },
          },
        ],
      },
    });
    const clean = scrubEvent(mixed, context({ page }));
    expect(clean).not.toBeNull();
    expect(clean!.exception.values[0]!.stacktrace.frames).toEqual([
      { filename: CHUNK, lineno: 10, colno: 20, in_app: true },
      { filename: page, lineno: 1, colno: 50, in_app: true },
    ]);
  });
});

describe('isExpectedFailure', () => {
  it('recognises a ToolError and nothing else', () => {
    expect(isExpectedFailure(new ToolError('Could not read holiday.jpg'))).toBe(true);
    expect(isExpectedFailure({ name: 'ToolError' })).toBe(true);
    expect(isExpectedFailure(new TypeError('x'))).toBe(false);
    expect(isExpectedFailure('ToolError')).toBe(false);
    expect(isExpectedFailure(null)).toBe(false);
    const hostile = {
      get name(): string {
        throw new Error('no');
      },
    };
    expect(isExpectedFailure(hostile)).toBe(false);
  });
});

describe('the report gate', () => {
  const report = (value: string, line = 1) =>
    scrubEvent(
      libraryEvent({
        exception: {
          values: [
            { type: 'Error', value, stacktrace: { frames: [{ filename: CHUNK, lineno: line }] } },
          ],
        },
      }),
      context(),
    )!;

  it(`admits at most ${MAX_REPORTS} reports per page load`, () => {
    const gate = createReportGate();
    const admitted = Array.from({ length: 9 }, (_, index) =>
      gate.admit(reportKey(report(`name${index} is not defined`))),
    );
    expect(admitted.filter(Boolean)).toHaveLength(MAX_REPORTS);
    expect(admitted.slice(0, MAX_REPORTS).every(Boolean)).toBe(true);
  });

  it('drops a repeat without counting it against the limit', () => {
    const gate = createReportGate(2);
    expect(gate.admit(reportKey(report('same is not defined')))).toBe(true);
    expect(gate.admit(reportKey(report('same is not defined')))).toBe(false);
    expect(gate.admit(reportKey(report('same is not defined', 2)))).toBe(true);
    expect(gate.admit(reportKey(report('other is not defined')))).toBe(false);
  });

  it('treats the same error with different personal data as the same report', () => {
    const gate = createReportGate();
    expect(gate.admit(reportKey(report('Could not read "a.pdf"')))).toBe(true);
    expect(gate.admit(reportKey(report('Could not read "b.pdf"')))).toBe(false);
  });
});

/* ----------------------------------------------------------------------- */
/* The message gate                                                         */
/* ----------------------------------------------------------------------- */

/** The report for one uncaught error with this message, thrown from a line of ours. */
const reportFor = (message: string, over: Partial<ReportContext> = {}) =>
  scrubEvent(
    libraryEvent({
      exception: {
        values: [
          { type: 'TypeError', value: message, stacktrace: { frames: [{ filename: CHUNK }] } },
        ],
      },
    }),
    context(over),
  );

/** Every piece of text a report carries, whatever field it is in. */
function textOf(value: unknown): string[] {
  if (typeof value === 'string') return [value];
  if (Array.isArray(value)) return value.flatMap(textOf);
  if (typeof value === 'object' && value !== null) return Object.values(value).flatMap(textOf);
  return [];
}

// Each message exactly as the engine wrote it, collected by running the
// failure in Node (V8) and in Playwright's Chromium, Firefox and WebKit.
const V8_MESSAGES = [
  "Cannot read properties of undefined (reading 'a')",
  "Cannot read properties of null (reading 'a')",
  "Cannot read properties of undefined (reading '0')",
  "Cannot set properties of undefined (setting 'a')",
  "Cannot set properties of null (setting 'a')",
  'o.f is not a function',
  'f is not a function',
  'o is not iterable',
  'undefined is not iterable',
  "Cannot destructure property 'a' of 'null' as it is null.",
  "Cannot destructure property 'a' of 'u' as it is undefined.",
  "Cannot destructure 'null' as it is null.",
  'undefinedVar123 is not defined',
  'Maximum call stack size exceeded',
  'Invalid array length',
  'Invalid string length',
  'Invalid array buffer length',
  'signal is aborted without reason',
  'signal timed out',
  'Failed to fetch',
  "Failed to execute 'setItem' on 'Storage': Setting the value of 'k' exceeded the quota.",
  "Failed to execute 'removeChild' on 'Node': The node to be removed is not a child of this node.",
  "Failed to execute 'insertBefore' on 'Node': The node before which the new node is to be inserted is not a child of this node.",
  "Failed to execute 'showModal' on 'HTMLDialogElement': The element is not in a Document.",
  "Failed to execute 'setRequestHeader' on 'XMLHttpRequest': The object's state must be OPENED.",
  "Failed to execute 'send' on 'XMLHttpRequest': Failed to load 'http://probe.test/neterr'.",
  "Failed to execute 'toDataURL' on 'HTMLCanvasElement': Tainted canvases may not be exported.",
  "Failed to execute 'readText' on 'Clipboard': Read permission denied.",
  "Failed to execute 'writeText' on 'Clipboard': Write permission denied.",
  'Requested device not found',
  'A requested file or directory could not be found at the time an operation was processed.',
  'The requested file could not be read, typically due to permission problems that have occurred after a reference to a file was acquired.',
  'unreachable',
  'memory access out of bounds',
  'divide by zero',
  'divide result unrepresentable',
  'float unrepresentable in integer range',
  'null function or function signature mismatch',
  'function signature mismatch',
  'null function',
  'table index is out of bounds',
  'ResizeObserver loop completed with undelivered notifications.',
];
const SPIDERMONKEY_MESSAGES = [
  `can't access property "a", o is undefined`,
  `can't access property "a", o is null`,
  `can't access property "c", o.b is undefined`,
  `can't access property "call", o.a.b is undefined`,
  `can't access property "a" of undefined`,
  'null has no properties',
  'u is undefined',
  'o.f is not a function',
  '(intermediate value).x is not a function',
  'o is not iterable',
  'undefinedVar123 is not defined',
  'too much recursion',
  'invalid array length',
  'repeat count must be less than infinity and not overflow maximum string size',
  'invalid or out-of-range index',
  'The operation was aborted. ',
  'The operation timed out.',
  'NetworkError when attempting to fetch resource.',
  'A network error occurred.',
  'The quota has been exceeded.',
  'Node.removeChild: The node to be removed is not a child of this node',
  'Node.insertBefore: Child to insert before is not a child of this node',
  'HTMLDialogElement.showModal: Dialog element is not connected',
  'XMLHttpRequest.setRequestHeader: XMLHttpRequest state must be OPENED.',
  'The operation is insecure.',
  'The object can not be found here.',
  'File could not be read',
  'unreachable executed',
  'index out of bounds',
  'integer divide by zero',
  'integer overflow',
  'invalid conversion to integer',
  'indirect call signature mismatch',
  'indirect call to null',
  'ResizeObserver loop completed with undelivered notifications.',
];
const JAVASCRIPTCORE_MESSAGES = [
  "undefined is not an object (evaluating 'o.a')",
  "null is not an object (evaluating 'o.a')",
  "undefined is not an object (evaluating 'a[0]')",
  "undefined is not an object (evaluating 'o.a = 1')",
  "undefined is not an object (evaluating 'x of u')",
  "o.f is not a function. (In 'o.f()', 'o.f' is undefined)",
  `f is not a function. (In 'f()', 'f' is "abc def")`,
  "o.f is not a function. (In 'o.f()', 'o.f' is an instance of Object)",
  "f is not a function. (In 'f()', 'f' is a Symbol)",
  "f is not a function. (In 'f()', 'f' is true)",
  "function is not a constructor (evaluating 'new C()')",
  "Object is not a constructor (evaluating 'new C()')",
  '{} is not iterable',
  'number is not iterable',
  'value is not iterable',
  'Spread syntax requires ...iterable[Symbol.iterator] to be a function',
  'Spread syntax requires ...iterable not be null or undefined',
  "Cannot destructure property 'a' from null or undefined value",
  'Cannot destructure null or undefined value',
  "Can't find variable: undefinedVar123",
  'Maximum call stack size exceeded.',
  'Array length must be a positive integer of safe magnitude.',
  'Out of memory',
  'length larger than (2 ** 53) - 1',
  'The operation was aborted.',
  'Fetch is aborted',
  'The operation timed out.',
  'Load failed',
  ' A network error occurred.',
  'Importing a module script failed.',
  'The quota has been exceeded.',
  'The object can not be found here.',
  'Element is not connected.',
  'The object is in an invalid state.',
  'The operation is insecure.',
  'The request is not allowed by the user agent or the platform in the current context, possibly because the user denied permission.',
  "Unreachable code should not be executed (evaluating 'w.u()')",
  "Out of bounds memory access (evaluating 'w.o(70000)')",
  "Division by zero (evaluating 'w.d(1, 0)')",
  "Integer overflow (evaluating 'w.d(-2147483648, -1)')",
  "Out of bounds Trunc operation (evaluating 'w.t(NaN)')",
  "call_indirect to a signature that does not match (evaluating 'w.c(0)')",
  "Out of bounds call_indirect (evaluating 'w.c(5)')",
  'ResizeObserver loop completed with undelivered notifications.',
];

// Messages in which an engine copies a value it was given, `v` standing for
// it, each as V8, SpiderMonkey or JavaScriptCore writes it.
const VALUE_MESSAGES: ((v: string) => string)[] = [
  (v) => `Cannot convert ${v} to a BigInt`,
  (v) => `Invalid regular expression: /${v} (/: Unterminated group`,
  (v) => `Invalid flags supplied to RegExp constructor '${v}'`,
  (v) => `Cannot use 'in' operator to search for 'x' in ${v}`,
  (v) => `Cannot use 'in' operator to search for '${v}' in y`,
  (v) => `cannot use 'in' operator to search for "x" in "${v}"`,
  (v) => `Invalid currency code : ${v}`,
  (v) => `invalid currency code in NumberFormat(): ${v}`,
  (v) => `Invalid time zone specified: ${v}`,
  (v) => `invalid time zone: ${v}`,
  (v) => `URL constructor: ${v} is not a valid URL.`,
  (v) => `"${v}" cannot be parsed as a URL.`,
  (v) => `"x" cannot be parsed as a URL against "${v}".`,
  (v) => `Value ${v} out of range for Intl.DisplayNames options property type`,
  (v) => `invalid value "${v}" for option type`,
  (v) => `Invalid language tag: ${v}`,
  (v) => `invalid language tag: ${v}`,
  (v) => `invalid language tag: "${v}"`,
  (v) => `Invalid unit argument for Intl.NumberFormat() '${v}'`,
  (v) => `invalid unit identifier in NumberFormat(): ${v}`,
  (v) => `Unexpected token 'a', "${v}" is not valid JSON`,
  (v) => `JSON Parse error: Unexpected identifier "${v}"`,
  (v) => `Invalid key : ${v}`,
  (v) => `invalid key: "${v}"`,
  (v) => `The "${v}" encoding is not supported`,
  (v) => `Failed to construct 'TextDecoder': The encoding label provided ('${v}') is invalid.`,
  (v) => `TextDecoder constructor: The given encoding '${v}' is not supported.`,
  (v) => `Cannot read properties of undefined (reading '${v}')`,
  (v) => `Cannot set properties of null (setting '${v}')`,
  (v) => `Cannot read properties of undefined (reading 'Symbol(${v})')`,
  (v) => `can't access property "${v}", o is undefined`,
  (v) => `can't access property Symbol("${v}"), o is undefined`,
  (v) => `Cannot define property ${v}, object is not extensible`,
  (v) => `Cannot add property ${v}, object is not extensible`,
  (v) => `can't define property "${v}": Object is not extensible`,
  (v) => `\`target\` argument of Reflect.ownKeys must be an object, got the string "${v}"`,
  (v) => `WeakMap key "${v}" must be an object or an unregistered symbol`,
  (v) => `'${v}' returned for property 'get' of object '#<Object>' is not a function`,
  (v) => `invalid 'instanceof' operand "${v}"`,
  (v) => `Promise resolver ${v} is not a function`,
  (v) => `string "${v}" is not a function`,
  (v) => `"${v}" is not a function`,
  (v) => `f is not a function. (In 'f()', 'f' is "${v}")`,
  (v) => `"${v}" is not a constructor (evaluating 'new C()')`,
  (v) => `Symbol(${v}) is not a constructor (evaluating 'new C()')`,
];

/** A small seeded generator (mulberry32), so every run tests the same strings. */
function seeded(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** What a person might type: letters, spaces, quotes, line breaks, emoji, right-to-left text. */
function typedStrings(count: number, seed: number): string[] {
  const random = seeded(seed);
  const pools: [number, readonly string[]][] = [
    [60, [...'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZéßø']],
    [15, [' ']],
    [8, ['"', "'", '`', '\\"', '“', '”', '‘', '’', '«', '»', '„']],
    [5, ['\n', '\r\n', ' ', ' ']],
    [6, ['😀', '🔒', '👩‍💻', '🇳🇿']],
    [6, ['שלום', 'مرحبا', 'ע', 'ب', '‮']],
  ];
  const total = pools.reduce((sum, [weight]) => sum + weight, 0);
  const lengths = [1, 2, 3, 4, 80, 81, 499, 500, 501, 2000, 3000, 4000];
  return Array.from({ length: count }, (_, index) => {
    const length = lengths[index] ?? 1 + Math.floor(random() ** 3 * 4000);
    let text = '';
    while (text.length < length) {
      let roll = random() * total;
      const pool = pools.find(([weight]) => (roll -= weight) < 0)?.[1] ?? pools[0]![1];
      text += pool[Math.floor(random() * pool.length)]!;
    }
    return text.slice(0, length);
  });
}

/**
 * Rule 2 of the list, checked on the source of an entry: what in it could
 * match free text or bare numbers. Empty means the entry is made only of
 * fixed words, bounded identifier-started names and the placeholders the
 * scrubber leaves.
 */
function freeTextIn(entry: RegExp): string[] {
  const problems: string[] = [];
  const { source } = entry;
  if (entry.flags !== '') problems.push(`flags ${entry.flags}`);
  if (!source.startsWith('^(?:') || !source.endsWith(')$')) problems.push('not anchored');
  const singleClasses = new Set(['[A-Za-z_$]', '[.\\[(]']);
  const boundedClasses = new Set(['[A-Za-z0-9_$.\\[\\]()]']);
  let depth = 0;
  for (let index = 0; index < source.length; index += 1) {
    const char = source[index]!;
    if (char === '\\') {
      const next = source[index + 1] ?? '';
      if (!/^[()[\]{}.*+?^$|\\/-]$/.test(next)) problems.push(`escape \\${next}`);
      index += 1;
    } else if (char === '[') {
      let end = index + 1;
      while (end < source.length && source[end] !== ']') end += source[end] === '\\' ? 2 : 1;
      const set = source.slice(index, end + 1);
      if (singleClasses.has(set)) {
        const next = source[end + 1] ?? '';
        if (next === '*' || next === '+' || next === '?' || next === '{') {
          problems.push(`quantified ${set}`);
        }
        index = end;
      } else {
        const bound = /^\{[01],(\d+)\}/.exec(source.slice(end + 1));
        if (!boundedClasses.has(set)) problems.push(`class ${set}`);
        if (!bound || Number(bound[1]) > 80) problems.push(`unbounded class ${set}`);
        index = end + (bound?.[0].length ?? 0);
      }
    } else if (char === '.') {
      problems.push('wildcard .');
    } else if (char === '*' || char === '+' || char === '{') {
      problems.push(`unbounded ${char}`);
    } else if (char === '(') {
      if (source[index + 1] === '?' && source[index + 2] !== ':') problems.push('lookaround');
      depth += 1;
    } else if (char === ')') {
      depth -= 1;
      if (depth === 0 && index !== source.length - 2) problems.push('alternation outside anchors');
    } else if (char === '^' && index !== 0) {
      problems.push('^ inside');
    } else if (char === '$' && index !== source.length - 1) {
      problems.push('$ inside');
    }
  }
  return problems;
}

describe('the message gate', () => {
  it('holds every entry of the list to its rules', () => {
    // The check itself catches each construct that could match free text or bare numbers.
    for (const bad of [
      /^(?:.{1,9})$/,
      /^(?:[^x]{1,9})$/,
      /^(?:\S{1,9})$/,
      /^(?:\W)$/,
      /^(?:\p{L}{1,9})$/u,
      /^(?:a+)$/,
      /^(?:[a-z]{1,9})$/,
      /^(?:[0-9]{1,20})$/,
      /^(?:[0-9]{1,200})$/,
      /^(?:[A-Za-z_$]{1,9})$/,
      /^(?:[A-Za-z0-9_$.[\]()]{0,81})$/,
      /^(?:a)|(?:b)$/,
      /(?:a)$/,
      /^(?:a)$/m,
      /^(?:a(?=b))$/,
    ]) {
      expect(freeTextIn(bad), bad.source).not.toEqual([]);
    }
    expect(ALLOWED_MESSAGES.length).toBeGreaterThan(0);
    for (const entry of ALLOWED_MESSAGES) expect(freeTextIn(entry), entry.source).toEqual([]);
  });

  it('sends every real engine message for an ordinary failure, as scrubbed', () => {
    for (const message of [...V8_MESSAGES, ...SPIDERMONKEY_MESSAGES, ...JAVASCRIPTCORE_MESSAGES]) {
      const clean = reportFor(message);
      expect(clean?.exception.values[0]!.value, message).toBe(scrub(message));
      expect(clean?.tags, message).toEqual({ tool: 'calc/unit-converter' });
    }
    // On the list too, though a report with it is dropped before it gets here.
    expect(gateMessage(scrub('Script error.'))).toEqual({
      value: 'Script error.',
      withheld: false,
    });
    // What was in quotes is not sent: the scrubber has replaced it.
    expect(reportFor("Cannot read properties of undefined (reading 'files')")!.exception).toEqual(
      expect.objectContaining({
        values: [
          expect.objectContaining({
            value: "Cannot read properties of undefined (reading '[text]')",
          }),
        ],
      }),
    );
  });

  it('sends the fixed words of a failed script load, and not the address', () => {
    const cases: [string, string][] = [
      [
        'Failed to fetch dynamically imported module: http://probe.test/missing.js',
        'Failed to fetch dynamically imported module',
      ],
      [
        `Failed to fetch dynamically imported module: ${CHUNK}?q=1`,
        'Failed to fetch dynamically imported module',
      ],
      [
        'error loading dynamically imported module: http://probe.test/missing.js',
        'error loading dynamically imported module',
      ],
      [
        'Failed to load chunk /_next/static/chunks/0a1b2c3d.js from module 4242: Error: jane',
        'Failed to load chunk',
      ],
    ];
    for (const [message, sent] of cases) {
      const clean = reportFor(message)!;
      expect(clean.exception.values[0]!.value, message).toBe(sent);
      expect(clean.tags, message).toEqual({ tool: 'calc/unit-converter' });
    }
  });

  it('withholds in full every message that got past the scrubber before', () => {
    const long = 'secretword '.repeat(273);
    expect(long.length).toBeGreaterThan(3000);
    const leaks = [
      // Values over several lines.
      'Cannot convert alpha\nbravo to a BigInt',
      'Invalid regular expression: /alpha\r\nbravo (/: Unterminated group',
      "Cannot use 'in' operator to search for 'x' in alpha\nbravo",
      "Cannot use 'in' operator to search for 'alpha\nbravo' in y",
      'Invalid currency code : alpha\nbravo',
      'Invalid time zone specified: alpha\nbravo',
      'invalid time zone: alpha\nbravo',
      'URL constructor: alpha\nbravo is not a valid URL.',
      '"alpha\nbravo" cannot be parsed as a URL.',
      'Value alpha\nbravo out of range for Intl.NumberFormat options property style',
      `Unexpected token 'a', "alpha\nbravo" is not valid JSON`,
      "Invalid unit argument for Intl.NumberFormat() 'alpha\nbravo'",
      "TextDecoder constructor: The given encoding 'alpha\nbravo' is not supported.",
      // A value long enough to push the end of the pattern past the length cut.
      `Invalid regular expression: /${long} (/: Unterminated group`,
      `URL constructor: ${long} is not a valid URL.`,
      `Value ${long} out of range for Intl.DisplayNames options property type`,
      // Quoted values that hold a quote: ", \" and '.
      `Unexpected token 'a', "alpha "bravo" charlie" is not valid JSON`,
      `invalid value "alpha \\"bravo\\" charlie" for option type`,
      `can't access property "alpha\\"bravo", o is undefined`,
      `f is not a function. (In 'f()', 'f' is "alpha"bravo")`,
      "Invalid unit argument for Intl.NumberFormat() 'alpha's bravo'",
      "Cannot read properties of undefined (reading 'alpha's bravo')",
      // Messages no scrubbing pattern knew.
      'invalid language tag: my\nsecret',
      'invalid unit identifier in NumberFormat(): x',
      // A value that holds the pattern's own ending.
      'Cannot convert alpha\nbravo to a BigInt charlie to a BigInt',
      'Invalid regular expression: /alpha\n/: bravo (/: Unterminated group',
      "Cannot use 'in' operator to search for 'x' in alpha\nbravo' in charlie",
      'Invalid currency code : alpha\ncurrency code : bravo',
      'invalid time zone: alpha\ntime zone: bravo',
      'URL constructor: alpha\nbravo is not a valid URL charlie is not a valid URL.',
      'Value alpha\nbravo out of range for charlie out of range for Intl.DisplayNames options property type',
    ];
    for (const message of leaks) {
      const clean = reportFor(message)!;
      expect(clean.exception.values[0]!.value, message).toBe(WITHHELD);
      expect(clean.tags, message).toEqual({
        tool: 'calc/unit-converter',
        message_withheld: 'true',
      });
      expect(textOf(clean).join(' '), message).not.toMatch(/alpha|bravo|charlie|secret/);
    }
  });

  it('withholds typed numbers and unquoted runtime values across all engines', () => {
    const numbers = ['0', '1', '4242', '12345', '123.45', '-42', '99999', '1234567'];
    const templates = [
      // SpiderMonkey: unquoted numeric property keys
      (n: string) => `can't access property ${n}, rows is undefined`,
      (n: string) => `can't access property ${n}, rows is null`,
      (n: string) => `can't access property ${n} of undefined`,
      (n: string) => `can't access property ${n} of null`,
      // JavaScriptCore: unquoted numeric runtime values
      (n: string) => `r[s] is not a function. (In 'r[s]()', 'r[s]' is ${n})`,
      (n: string) => `f is not a function. (In 'f()', 'f' is ${n})`,
      (n: string) => `${n} is not a constructor (evaluating 'new C()')`,
      // V8 / SpiderMonkey: unquoted numeric values in expression positions
      (n: string) => `${n} is not a constructor`,
      (n: string) => `${n} is not a function`,
      (n: string) => `${n} is not iterable`,
      (n: string) => `${n} is undefined`,
      (n: string) => `${n} is not defined`,
    ];
    for (const number of numbers) {
      for (const template of templates) {
        const message = template(number);
        const clean = reportFor(message)!;
        expect(clean.exception.values[0]!.value, message).toBe(WITHHELD);
        expect(clean.tags, message).toEqual({
          tool: 'calc/unit-converter',
          message_withheld: 'true',
        });
        expect(clean.exception.values[0]!.value, message).not.toContain(number);
      }
    }
    // SpiderMonkey unquoted non-string property keys are also withheld.
    for (const message of [
      "can't access property Symbol.iterator, u is undefined",
      "can't access property Symbol.iterator of undefined",
      "can't access property secretKey, rows is undefined",
      "can't access property secretKey of null",
    ]) {
      const clean = reportFor(message)!;
      expect(clean.exception.values[0]!.value, message).toBe(WITHHELD);
      expect(clean.tags, message).toEqual({
        tool: 'calc/unit-converter',
        message_withheld: 'true',
      });
    }
  });

  it('withholds a name when a built-in threw the error, since it may be a value it was handed', () => {
    // Each as Chromium writes it for a built-in handed the string "secretword"
    // where it wanted a function, with the built-in as the newest frame.
    const thrownBy = (message: string, builtin: StackFrame) =>
      scrubEvent(
        libraryEvent({
          exception: {
            values: [
              {
                type: 'TypeError',
                value: message,
                stacktrace: { frames: [{ filename: CHUNK, lineno: 1, colno: 9 }, builtin] },
              },
            ],
          },
        }),
        context(),
      )!;
    for (const builtin of [
      { filename: '<anonymous>', function: 'Object.groupBy', in_app: true },
      { filename: '<anonymous>', function: 'Map.groupBy', in_app: true },
      { filename: '<anonymous>', function: 'Uint8Array.map', in_app: true },
      { filename: '<anonymous>', function: 'Array.fromAsync', in_app: true },
      { filename: '[native code]', function: 'groupBy', in_app: true },
      { function: 'groupBy' },
    ]) {
      for (const message of [
        'secretword is not a function',
        'secretword is not a function or its return value is not iterable',
        'secretword is not iterable',
        'secretword is undefined',
        'secretword is not defined',
        "Can't find variable: secretword",
        `can't access property "x", secretword is undefined`,
        "secretword is not a function. (In 'f()', 'f' is undefined)",
      ]) {
        const clean = thrownBy(message, builtin);
        expect(clean.exception.values[0]!.value, message).toBe(WITHHELD);
        expect(clean.tags, message).toEqual({
          tool: 'calc/unit-converter',
          message_withheld: 'true',
        });
        expect(JSON.stringify(clean), message).not.toContain('secretword');
        // Thrown from a line of ours, the same text is code, and is sent.
        expect(reportFor(message)!.exception.values[0]!.value, message).toBe(scrub(message));
      }
      // A message that names nothing is sent whoever threw it.
      for (const message of [
        "Cannot read properties of undefined (reading 'a')",
        'null has no properties',
        'undefined is not iterable (cannot read property Symbol(Symbol.iterator))',
        'Invalid array length',
        'Maximum call stack size exceeded',
        'The object can not be found here.',
        'Node.removeChild: The node to be removed is not a child of this node',
      ]) {
        const clean = thrownBy(message, builtin);
        expect(clean.exception.values[0]!.value, message).toBe(scrub(message));
        expect(clean.tags, message).toEqual({ tool: 'calc/unit-converter' });
      }
    }
    expect(gateMessage('secretword is not a function', { thrownByBuiltin: true })).toEqual({
      value: WITHHELD,
      withheld: true,
    });
    expect(gateMessage('secretword is not a function')).toEqual({
      value: 'secretword is not a function',
      withheld: false,
    });
  });

  it('lets no three characters in a row of typed text into a report', () => {
    const typed = typedStrings(200, 20261205);
    for (const message of VALUE_MESSAGES) {
      // Text a report holds whatever was typed is no evidence of a leak.
      const fixed = [...textOf(reportFor(message('x'))), WITHHELD, 'true'].join('\u0000');
      for (const text of typed) {
        // As typed, and with quotes and line breaks escaped, as SpiderMonkey copies it.
        for (const value of [text, JSON.stringify(text).slice(1, -1)]) {
          const clean = reportFor(message(value));
          expect(clean).not.toBeNull();
          const sent = textOf(clean).join('\u0000');
          for (let index = 0; index + 3 <= sent.length; index += 1) {
            const run = sent.slice(index, index + 3);
            if (text.includes(run) && !fixed.includes(run)) {
              expect.fail(`"${run}" of typed text reached a report: ${message('…')}`);
            }
          }
          const withheld = clean!.exception.values[0]!.value === WITHHELD;
          expect(clean!.tags?.message_withheld === 'true').toBe(withheld);
        }
      }
    }
  }, 60_000);

  it('flags a report exactly when a message in it was withheld', () => {
    const allowed = 'x is not defined';
    const withheld = 'Could not read "a.pdf" for jane';
    expect(reportFor(allowed)!.tags).toEqual({ tool: 'calc/unit-converter' });
    expect(reportFor(withheld)!.tags).toEqual({
      tool: 'calc/unit-converter',
      message_withheld: 'true',
    });
    expect(reportFor(allowed, { tool: null })!.tags).toBeUndefined();
    expect(reportFor(withheld, { tool: null })!.tags).toEqual({ message_withheld: 'true' });
    // An error with no message has nothing to withhold.
    expect(reportFor('')!.tags).toEqual({ tool: 'calc/unit-converter' });
    expect(gateMessage('')).toEqual({ value: '', withheld: false });

    const linked = (values: string[]): CleanEvent =>
      scrubEvent(
        libraryEvent({
          exception: {
            values: values.map((value) => ({
              type: 'Error',
              value,
              stacktrace: { frames: [{ filename: CHUNK, lineno: 1 }] },
            })),
          },
        }),
        context(),
      )!;
    const both = linked([withheld, allowed]);
    expect(both.exception.values.map((value) => value.value)).toEqual([WITHHELD, allowed]);
    expect(both.tags?.message_withheld).toBe('true');
    expect(linked([allowed, allowed]).tags?.message_withheld).toBeUndefined();
  });

  it('withholds a message that differs in any way from what the list names', () => {
    for (const message of [
      `${'o.'.repeat(200)}f is not a function`,
      'x is not defined.',
      'X IS NOT DEFINED',
      'x is not defined\nand more',
      `${'a.'.repeat(40)}b is not defined`,
      'my secret is not defined',
      "Cannot read properties of undefined (reading 'a') and more",
      'Failed to fetchx',
      "Symbol(secret) is not a constructor (evaluating 'new C()')",
      // V8's Reflect.construct prints the value it was handed, from a line of
      // ours: Reflect.construct("secret", []) and Reflect.construct(Symbol("secret"), []).
      'secret is not a constructor',
      'Symbol(secret) is not a constructor',
      // So the same words from `new C()` in V8 and SpiderMonkey are withheld too.
      'C is not a constructor',
      'o.C is not a constructor',
    ]) {
      expect(gateMessage(scrub(message)), message).toEqual({ value: WITHHELD, withheld: true });
    }
  });
});
