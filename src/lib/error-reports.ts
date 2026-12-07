/**
 * What an error report is allowed to contain.
 *
 * A report leaves the device, so it is built here from an allow-list rather
 * than trimmed from whatever the reporting library assembled. `scrubEvent` is
 * the gate every report passes through (the library's `beforeSend`): it keeps
 *
 *   - the error's type, and its message only when, after anything that could
 *     be a person's data has been replaced by a placeholder (`scrubMessage`),
 *     the whole of it matches a fixed list of engine error templates that
 *     cannot carry typed text or numbers (`gateMessage`); any other message is
 *     withheld, and the report says so with the tag `message_withheld`; a
 *     message that names something is withheld too when a built-in function
 *     threw the error, since that name may be a value it was handed,
 *   - its stack: this site's own script addresses, cut to the bare path, with
 *     line and column,
 *   - the page's bare address (`stripAddress`, exactly as page-view counting
 *     cuts it), the tool's id, and the release (the build's git commit),
 *
 * and nothing else: no breadcrumbs, user, request headers, cookies, extra
 * data or contexts. It refuses, by returning null, an expected failure (a
 * ToolError, whose message is written for the person and may name their
 * file), an error that did not come from this site's own code (a browser
 * extension, another origin, the browser's anonymous "Script error."), and
 * anything it cannot attribute to a line of ours.
 *
 * Framework-free and pure so it can be tested exhaustively. The browser and
 * system come from the request's own User-Agent header, not from here.
 */
import { stripAddress } from './analytics';
import { code } from './strings';

/** At most this many reports leave one page load. */
export const MAX_REPORTS = 5;

const MAX_MESSAGE = 300;
const MAX_FRAMES = 50;
const MAX_EXCEPTIONS = 3;
const TOOL_ID = /^[a-z]+\/[a-z0-9-]+$/;
const RELEASE = /^[0-9a-f]{7,40}$/;
const EVENT_ID = /^[0-9a-f]{32}$/;
const ERROR_TYPE = /^[A-Za-z_$][\w$.]{0,63}$/;

/**
 * Placeholders for what a message may not carry. They are markers in a report
 * read by the site's maintainers, not words shown to anyone on the site.
 */
export const REDACTED = {
  text: code`[text]`,
  file: code`[file]`,
  email: code`[email]`,
  address: code`[address]`,
  token: code`[token]`,
  number: code`[number]`,
};

export type StackFrame = {
  filename?: string;
  abs_path?: string;
  function?: string;
  lineno?: number;
  colno?: number;
  in_app?: boolean;
  [key: string]: unknown;
};

export type ExceptionValue = {
  type?: string;
  value?: string;
  stacktrace?: { frames?: StackFrame[]; [key: string]: unknown };
  [key: string]: unknown;
};

/** The parts of the library's event that are read; everything else is ignored. */
export type IncomingEvent = {
  event_id?: string;
  timestamp?: number;
  exception?: { values?: ExceptionValue[] };
  [key: string]: unknown;
};

/** Where the report comes from, worked out by the caller from the page itself. */
export type ReportContext = {
  /** `location.origin`: frames from anywhere else make the report foreign. */
  origin: string;
  /** `location.href`; only its bare path is kept. */
  page: string;
  /** The open tool's id (`data-tool`), or null outside a tool page. */
  tool: string | null;
  /** The build's git commit, or null. */
  release: string | null;
};

export type CleanFrame = { filename: string; lineno?: number; colno?: number; in_app: true };

export type CleanEvent = {
  event_id?: string;
  timestamp?: number;
  platform: 'javascript';
  level: 'error';
  release?: string;
  exception: { values: { type: string; value: string; stacktrace: { frames: CleanFrame[] } }[] };
  request: { url: string };
  tags?: { tool?: string; message_withheld?: 'true' };
};

/* ----------------------------------------------------------------------- */
/* Messages                                                                 */
/* ----------------------------------------------------------------------- */

// File extensions a person's file could carry. Ones that are also common
// property names in code (`.key`, `.raw`, `.log`) are left out on purpose:
// "e.key is undefined" is a bug report, not a file name.
const FILE_EXTENSIONS = [
  'pdf',
  'docx?',
  'xlsx?',
  'pptx?',
  'od[tsp]',
  'rtf',
  'txt',
  'md',
  'csv',
  'tsv',
  'json',
  'xml',
  'ya?ml',
  'toml',
  'html?',
  'epub',
  'eml',
  'vcf',
  'ics',
  'gpx',
  'kmz?',
  'geojson',
  'srt',
  'vtt',
  'sql',
  'sqlite',
  'parquet',
  'svg',
  'png',
  'jpe?g',
  'gif',
  'webp',
  'avif',
  'hei[cf]',
  'bmp',
  'tiff?',
  'ico',
  'psd',
  'dng',
  'cr2',
  'nef',
  'mp3',
  'wav',
  'flac',
  'ogg',
  'oga',
  'opus',
  'm4a',
  'aac',
  'aiff?',
  'mp4',
  'm4v',
  'mov',
  'webm',
  'mkv',
  'avi',
  'wmv',
  '3gp',
  'zip',
  'rar',
  '7z',
  'tar',
  'gz',
  'tgz',
  'bz2',
  'xz',
  'ttf',
  'otf',
  'woff2?',
  'pem',
  'crt',
  'cer',
  'p12',
  'pfx',
  'gpg',
];

const SENTINEL = '\u0000';
const ADDRESS =
  /\b[a-z][a-z0-9+.-]*:\/\/[^\s'"`<>()]+|\b(?:data|blob|javascript|mailto|file):[^\s'"`<>]+/gi;
// Quotes of every common kind, across line breaks. A straight apostrophe
// only counts as a quote when it is not inside a word, so "can't" survives.
const QUOTED = [
  /"[^"]{1,500}?"/g,
  /`[^`]{1,500}?`/g,
  /“[^”]{1,500}?”/g,
  /‘[^’]{1,500}?’/g,
  /«[^»]{1,500}?»/g,
  /„[^“”]{1,500}?[“”]/g,
];
const SINGLE_QUOTED = /'[^']{1,500}?'(?![\p{L}\p{N}])/gu;
const EMAIL = /[\p{L}\p{N}._%+-]{1,64}@[\p{L}\p{N}-]+(?:\.[\p{L}\p{N}-]+)+/gu;
const PATH = /(?:\b[A-Za-z]:)?(?:[\\/][^\s\\/'"`<>]+){2,}[\\/]?/g;
const FILE_NAME = new RegExp(
  `[^\\s\\\\/:*?"'\`<>|()\\[\\]]+\\.(?:${FILE_EXTENSIONS.join('|')})(?![\\p{L}\\p{N}])`,
  'giu',
);
const TOKEN = /[A-Za-z0-9+/_=-]{16,}/g;
// Messages in which a browser copies the value it was given, unquoted: a
// regular expression, a BigInt, a currency or time zone, an address, an
// option value or the string an `in` test looked inside could each be what a
// person typed. The value (group 2) is replaced, whatever it holds: across
// line breaks, which engines copy verbatim, and up to the last copy of the
// text that ends it, since the value may hold that text too.
const ENGINE_VALUES = [
  /(Invalid regular expression: \/)(.*)(\/[a-z]*:)/gs,
  /(Cannot convert )(.+)( to a BigInt)/gs,
  /(Cannot use '[^'\n]*' operator to search for '[^']*' in )(.+)()/gs,
  /(currency code[^:\n]*: ?)(.+)()/gis,
  /(time ?zone[^:\n]*: ?)(.+)()/gis,
  /(URL constructor: )(.+)( is not a valid URL)/gs,
  /(Value )(.+)( out of range for )/gs,
];
const NUMBER = /\d(?:[ .,-]?\d){5,}(?![\p{L}\p{N}])/gu;
const WORD_CHAR = /^[\p{L}\p{N}]$/u;

/** The full Unicode character immediately before `offset`, handling astral surrogate pairs. */
function precedingChar(text: string, offset: number): string {
  if (offset <= 0) return '';
  const unit = text.charCodeAt(offset - 1);
  if (unit >= 0xdc00 && unit <= 0xdfff && offset >= 2) {
    const high = text.charCodeAt(offset - 2);
    if (high >= 0xd800 && high <= 0xdbff) return text.slice(offset - 2, offset);
  }
  return text.charAt(offset - 1);
}

/**
 * Replaces matches of `pattern` that are not immediately preceded by a Unicode letter or digit
 * (matching the semantics of a negative lookbehind on `[\p{L}\p{N}]`, which Safari < 16.4 rejects
 * at parse time). Rejected matches retry past their blocked prefix so a rejected apostrophe or
 * word-attached digit cannot swallow a valid match starting further inside it.
 */
function replaceNotAfterWord(
  text: string,
  pattern: RegExp,
  replace: (match: string) => string,
  skipWhile?: (char: string) => boolean,
): string {
  pattern.lastIndex = 0;
  let out = '';
  let cursor = 0;
  for (let match = pattern.exec(text); match; match = pattern.exec(text)) {
    if (match[0].length === 0) {
      pattern.lastIndex += 1;
      continue;
    }
    if (WORD_CHAR.test(precedingChar(text, match.index))) {
      let next = match.index + 1;
      if (skipWhile) {
        while (next < text.length && skipWhile(text[next]!)) next += 1;
      }
      pattern.lastIndex = next;
      continue;
    }
    out += text.slice(cursor, match.index) + replace(match[0]);
    cursor = match.index + match[0].length;
    pattern.lastIndex = cursor;
  }
  return cursor === 0 ? text : out + text.slice(cursor);
}

function scrubAddress(address: string, origin: string): string {
  try {
    const url = new URL(address);
    if ((url.protocol === 'https:' || url.protocol === 'http:') && url.origin === origin) {
      return stripAddress(address);
    }
  } catch {
    // Not an address we can read: nothing of it is kept.
  }
  return REDACTED.address;
}

/**
 * The message with anything that could be a person's data replaced: quoted
 * text, file names and paths, e-mail addresses, long tokens and long numbers,
 * and a value the browser copies into its own message unquoted.
 * Addresses on this site are cut to their bare path; any other address is
 * replaced. The result is at most 300 characters.
 */
export function scrubMessage(message: unknown, origin: string): string {
  if (typeof message !== 'string') return '';
  // A cap first, so that no pattern below ever runs over a huge string.
  let text = message.slice(0, 2000);

  // Addresses are set aside so the rules below do not cut them up, then put back.
  const addresses: string[] = [];
  text = text.replaceAll(SENTINEL, '').replace(ADDRESS, (address) => {
    addresses.push(scrubAddress(address, origin));
    return `${SENTINEL}${addresses.length - 1}${SENTINEL}`;
  });

  for (const quoted of QUOTED) {
    text = text.replace(quoted, (match) => `${match[0]}${REDACTED.text}${match.at(-1)}`);
  }
  text = replaceNotAfterWord(
    text,
    SINGLE_QUOTED,
    (match) => `${match[0]}${REDACTED.text}${match.at(-1)}`,
  );
  text = text
    .replace(EMAIL, REDACTED.email)
    .replace(PATH, REDACTED.file)
    .replace(FILE_NAME, REDACTED.file)
    .replace(TOKEN, (token) =>
      token.length >= 32 || (/\d/.test(token) && /[A-Za-z]/.test(token)) ? REDACTED.token : token,
    );
  text = replaceNotAfterWord(
    text,
    NUMBER,
    () => REDACTED.number,
    (char) => char >= '0' && char <= '9',
  );
  // Last, so that a value the rules above only partly replaced goes whole.
  for (const engine of ENGINE_VALUES) {
    text = text.replace(
      engine,
      (_, before: string, _value: string, after: string) => `${before}${REDACTED.text}${after}`,
    );
  }

  text = text.replace(
    new RegExp(`${SENTINEL}(\\d+)${SENTINEL}`, 'g'),
    (_, index: string) => addresses[Number(index)] ?? REDACTED.address,
  );
  text = text.replace(/\s+/g, ' ').trim();
  return text.length > MAX_MESSAGE ? `${text.slice(0, MAX_MESSAGE - 1)}…` : text;
}

/* ----------------------------------------------------------------------- */
/* The message gate                                                         */
/* ----------------------------------------------------------------------- */

/** What a report carries in place of a message that is not on the list. */
export const WITHHELD = code`[message withheld]`;

/* eslint-disable toolbox/no-hardcoded-strings -- regular expressions for engines' own messages, not words shown to anyone */

// The building blocks of the list. None can match free text or bare numbers:
// a name starts with an identifier character and is what engines print for an
// expression in the site's own code; a quoted part is only ever the
// placeholder `scrubMessage` leaves there.
const ID = String.raw`[A-Za-z_$][A-Za-z0-9_$.\[\]()]{0,79}`;
const EXPR = String.raw`(?:\(intermediate value\)(?:[.\[(][A-Za-z0-9_$.\[\]()]{0,79})?|${ID})`;
const QUOTED_NAME = String.raw`'\[text\]'`;
const QUOTED_VALUE = String.raw`"\[text\]"`;
const BLINK_CALL = String.raw`Failed to execute ${QUOTED_NAME} on ${QUOTED_NAME}: `;
const DOM_PREFIX = String.raw`(?:${BLINK_CALL}|${ID}: )?`;
const JSC_SOURCE = String.raw`\(evaluating ${QUOTED_NAME}\)`;
const NIL = '(?:undefined|null)';
const whole = (pattern: string) => new RegExp(`^(?:${pattern})$`);

// The entries in which an engine prints an expression of the site's own code.
// A built-in function prints in that place the value it was handed instead,
// unquoted: in V8, `Object.groupBy(rows, column)` with a column name a person
// typed throws "<that name> is not a function" (so do Map.groupBy, a typed
// array's map and Array.fromAsync). Such an error is thrown with the built-in
// as its newest frame, and is then never sent with one of these.
const NAMED = new Set<RegExp>();
const named = (pattern: string) => {
  const entry = whole(pattern);
  NAMED.add(entry);
  return entry;
};

/**
 * The messages a report may carry, each matched against the whole scrubbed
 * message. Each is the text an engine really produces for an ordinary failure
 * of a web page that does not copy a run-time value: V8 (Chrome, Edge, Node),
 * SpiderMonkey (Firefox) and JavaScriptCore (Safari, every iPhone browser).
 * src/lib/error-reports.test.ts holds every entry to the rules: anchored at
 * both ends, and no part that could match free text or bare numbers.
 */
export const ALLOWED_MESSAGES: readonly RegExp[] = [
  // Reading or writing a property of undefined or null.
  whole(
    String.raw`Cannot (?:read|set) properties of ${NIL} \((?:reading|setting) ${QUOTED_NAME}\)`,
  ), // V8
  named(String.raw`can't access property ${QUOTED_VALUE}, ${EXPR} is ${NIL}`), // SpiderMonkey
  whole(String.raw`can't access property ${QUOTED_VALUE} of ${NIL}`), // SpiderMonkey
  named(String.raw`${EXPR} is ${NIL}`), // SpiderMonkey
  whole(String.raw`${NIL} has no properties`), // SpiderMonkey
  whole(String.raw`${NIL} is not an object ${JSC_SOURCE}`), // JavaScriptCore
  whole(
    String.raw`Cannot destructure (?:property ${QUOTED_NAME} of )?${QUOTED_NAME} as it is ${NIL}\.`,
  ), // V8
  whole(String.raw`Cannot destructure (?:property ${QUOTED_NAME} from )?null or undefined value`), // JavaScriptCore
  // Calling what is not a function, or constructing what is not a constructor.
  // Not "<name> is not a constructor": V8's Reflect.construct prints there the
  // value it was handed, unquoted, with no frame of its own to tell it by.
  named(String.raw`${EXPR} is not a function`), // V8, SpiderMonkey
  named(String.raw`${EXPR} is not a function or its return value is not iterable`), // V8
  named(
    String.raw`${ID} is not a function\. \(In ${QUOTED_NAME}, ${QUOTED_NAME} is (?:undefined|null|true|false|a Symbol|an instance of ${ID}|${QUOTED_VALUE})\)`,
  ), // JavaScriptCore
  whole(
    String.raw`(?:undefined|null|true|false|function|Object|Array|${QUOTED_VALUE}) is not a constructor ${JSC_SOURCE}`,
  ), // JavaScriptCore
  // Iterating what is not iterable.
  named(String.raw`(?:${EXPR}|\{\}) is not iterable`), // V8, SpiderMonkey, JavaScriptCore
  whole(
    String.raw`(?:undefined|object null) is not iterable \(cannot read property Symbol\(Symbol\.iterator\)\)`,
  ), // V8
  whole(
    String.raw`Spread syntax requires \.\.\.iterable(?:\[Symbol\.iterator\] to be a function| not be null or undefined)`,
  ), // JavaScriptCore
  // A name that is not defined.
  named(String.raw`${ID} is not defined`), // V8, SpiderMonkey
  named(String.raw`Can't find variable: ${ID}`), // JavaScriptCore
  // The recursion limit, and lengths beyond what memory allows.
  whole(String.raw`Maximum call stack size exceeded\.?|too much recursion`), // all three
  whole(
    String.raw`Invalid (?:array|string|array buffer) length|invalid array length|Array length must be a positive integer of safe magnitude\.|repeat count must be less than infinity and not overflow maximum string size|Out of memory|invalid or out-of-range index|length larger than \(2 \*\* 53\) - 1`,
  ), // all three
  // A script that failed to load: `gateMessage` cuts the address off first.
  whole(
    String.raw`Failed to fetch dynamically imported module|error loading dynamically imported module|Importing a module script failed\.|Failed to load chunk`,
  ), // V8, SpiderMonkey, JavaScriptCore, the framework's chunk loader
  // An operation aborted or timed out.
  whole(
    String.raw`signal is aborted without reason|The operation was aborted\.|Fetch is aborted|signal timed out|The operation timed out\.`,
  ), // all three
  // A request that failed.
  whole(
    String.raw`Failed to fetch|NetworkError when attempting to fetch resource\.|Load failed|A network error occurred\.|${BLINK_CALL}Failed to load ${QUOTED_NAME}\.`,
  ), // all three
  // Fixed DOMException messages: quota, not allowed, not found, not readable,
  // security, invalid state.
  whole(
    String.raw`The quota has been exceeded\.|${BLINK_CALL}Setting the value of ${QUOTED_NAME} exceeded the quota\.`,
  ), // all three
  whole(
    String.raw`${DOM_PREFIX}(?:Read|Write) permission denied\.|The request is not allowed by the user agent or the platform in the current context, possibly because the user denied permission\.`,
  ), // V8, JavaScriptCore
  whole(
    String.raw`The object can not be found here\.|Requested device not found|A requested file or directory could not be found at the time an operation was processed\.|${DOM_PREFIX}(?:The node to be removed is not a child of this node|The node before which the new node is to be inserted is not a child of this node|Child to insert before is not a child of this node)\.?`,
  ), // all three
  whole(
    String.raw`The requested file could not be read, typically due to permission problems that have occurred after a reference to a file was acquired\.|File could not be read`,
  ), // V8, SpiderMonkey
  whole(
    String.raw`The operation is insecure\.|${DOM_PREFIX}Tainted canvases may not be exported\.`,
  ), // all three
  whole(
    String.raw`The object is in an invalid state\.|Element is not connected\.|${DOM_PREFIX}(?:The element is not in a Document\.|Dialog element is not connected|(?:The object's|${ID}) state must be OPENED\.)`,
  ), // all three
  // WebAssembly traps.
  whole(
    String.raw`unreachable(?: executed)?|memory access out of bounds|(?:table index is|index) out of bounds|(?:integer )?divide by zero|divide result unrepresentable|integer overflow|float unrepresentable in integer range|invalid conversion to integer|(?:null function or )?function signature mismatch|null function|indirect call signature mismatch|indirect call to null`,
  ), // V8, SpiderMonkey
  whole(
    String.raw`(?:Unreachable code should not be executed|Out of bounds memory access|Division by zero|Integer overflow|Out of bounds Trunc operation|call_indirect to a signature that does not match|Out of bounds call_indirect)(?: ${JSC_SOURCE})?`,
  ), // JavaScriptCore
  // Notices the browser raises itself.
  whole(
    String.raw`ResizeObserver loop (?:completed with undelivered notifications\.|limit exceeded)|Script error\.`,
  ), // all three
];

/* eslint-enable toolbox/no-hardcoded-strings */

// Where a message names the script that failed to load, the address goes:
// the fixed words before it are all that may be sent.
const LOAD_FAILURE =
  /^(Failed to fetch dynamically imported module|error loading dynamically imported module|Failed to load chunk)(?=[\s:]|$)[\s\S]*$/;

/**
 * What a report may carry for a message `scrubMessage` has already scrubbed:
 * the message itself when the whole of it is on `ALLOWED_MESSAGES`, otherwise
 * `WITHHELD`. Enumerating what to remove from a message can never be complete
 * across three engines and their versions; this decides what may stay. When a
 * built-in function threw the error (`thrownByBuiltin`), an entry that names
 * something does not count: the name may be a value the built-in was handed.
 */
export function gateMessage(
  scrubbed: string,
  { thrownByBuiltin = false }: { thrownByBuiltin?: boolean } = {},
): { value: string; withheld: boolean } {
  if (scrubbed === '') return { value: '', withheld: false };
  const message = scrubbed.replace(LOAD_FAILURE, '$1');
  return ALLOWED_MESSAGES.some(
    (allowed) => !(thrownByBuiltin && NAMED.has(allowed)) && allowed.test(message),
  )
    ? { value: message, withheld: false }
    : { value: WITHHELD, withheld: true };
}

/* ----------------------------------------------------------------------- */
/* Frames                                                                   */
/* ----------------------------------------------------------------------- */

const NATIVE_FRAMES = new Set(['', '<anonymous>', 'native', '[native code]']);

/**
 * `own`: a script of this site (http or https on the page's own origin);
 * `native`: a frame the browser itself adds, with no address;
 * `foreign`: anything else (an extension, another site, blob: or data:).
 */
export function frameOrigin(filename: unknown, origin: string): 'own' | 'native' | 'foreign' {
  if (filename === undefined || filename === null) return 'native';
  if (typeof filename !== 'string') return 'foreign';
  if (NATIVE_FRAMES.has(filename)) return 'native';
  try {
    const url = new URL(filename);
    const web = url.protocol === 'https:' || url.protocol === 'http:';
    return web && url.origin === origin ? 'own' : 'foreign';
  } catch {
    return 'foreign';
  }
}

function position(value: unknown): number | undefined {
  return typeof value === 'number' && Number.isInteger(value) && value >= 0 && value < 1e9
    ? value
    : undefined;
}

/**
 * Whether the newest frame (the library lists it last) is the browser's own:
 * a built-in function, not a line of ours, threw the error. Each engine shows
 * one as `<anonymous>` or `[native code]`.
 */
function thrownByBuiltin(frames: unknown, origin: string): boolean {
  if (!Array.isArray(frames) || frames.length === 0) return false;
  const newest: unknown = frames.at(-1);
  if (typeof newest !== 'object' || newest === null) return false;
  return frameOrigin((newest as StackFrame).filename, origin) === 'native';
}

/** This site's frames, cut to bare paths; null if any frame is not ours. */
function cleanFrames(frames: unknown, origin: string): CleanFrame[] | null {
  if (!Array.isArray(frames)) return null;
  const kept: CleanFrame[] = [];
  for (const frame of frames as unknown[]) {
    if (typeof frame !== 'object' || frame === null) return null;
    const { filename, lineno, colno } = frame as StackFrame;
    const kind = frameOrigin(filename, origin);
    if (kind === 'foreign') return null;
    if (kind === 'native') continue;
    const clean: CleanFrame = { filename: stripAddress(filename as string), in_app: true };
    const line = position(lineno);
    const column = position(colno);
    if (line !== undefined) clean.lineno = line;
    if (column !== undefined) clean.colno = column;
    kept.push(clean);
  }
  // The library lists the oldest call first; the newest are the ones that matter.
  return kept.slice(-MAX_FRAMES);
}

const STACK_ADDRESS =
  /\b[a-z][a-z0-9+.-]*:\/\/[^\s()@]+|\b(?:blob|data|javascript|file):[^\s()@]+/gi;

/**
 * Whether every address in a raw `error.stack` is on this site. The library's
 * stack parsers turn a `blob:` frame into the plain address after it in some
 * engines (Firefox, Safari), which `frameOrigin` could then take for one of
 * ours, so the raw stack is checked first. The message, which a stack starts
 * with in some engines and which may quote an address, is left out.
 */
export function stackIsOwn(error: unknown, origin: string): boolean {
  try {
    const { stack, name, message } = error as {
      stack?: unknown;
      name?: unknown;
      message?: unknown;
    };
    if (typeof stack !== 'string') return false;
    let frames = stack;
    for (const prefix of [`${String(name)}: ${String(message)}`, String(message)]) {
      if (prefix && frames.startsWith(prefix)) {
        frames = frames.slice(prefix.length);
        break;
      }
    }
    for (const [address] of frames.matchAll(STACK_ADDRESS)) {
      if (frameOrigin(address, origin) !== 'own') return false;
    }
    return true;
  } catch {
    return false;
  }
}

/* ----------------------------------------------------------------------- */

/** An expected failure, written for the person: never reported. */
export function isExpectedFailure(error: unknown): boolean {
  if (typeof error !== 'object' || error === null) return false;
  try {
    return (error as { name?: unknown }).name === 'ToolError';
  } catch {
    return false;
  }
}

const FOREIGN_RUNTIME =
  /\b(?:webkit\.messageHandlers|__gCrWeb|__firefox__|safari-(?:web-)?extension|webkit-masked-url)\b/i;

/**
 * Whether a cleaned frame is an HTML page rather than a script file. Every page
 * address ends in a slash (trailingSlash), and a script injected at load keeps
 * the address the document was loaded at, which after a client-side navigation
 * is no longer the page the error happened on.
 */
function isDocumentFrame(filename: string, pagePath: string): boolean {
  if (filename === pagePath) return true;
  try {
    return new URL(filename).pathname.endsWith('/');
  } catch {
    return false;
  }
}

/**
 * The report that may leave the device, built from nothing but the allowed
 * fields, or null when nothing may be sent for this event.
 */
export function scrubEvent(event: IncomingEvent, context: ReportContext): CleanEvent | null {
  const values = event.exception?.values;
  if (!Array.isArray(values) || values.length === 0) return null;
  if (frameOrigin(context.page, context.origin) !== 'own') return null;
  const pagePath = stripAddress(context.page);

  const exceptions: CleanEvent['exception']['values'] = [];
  let withheld = false;
  for (const value of values.slice(-MAX_EXCEPTIONS)) {
    if (typeof value !== 'object' || value === null) return null;
    if (value.type === 'ToolError') return null;
    if (typeof value.value === 'string' && FOREIGN_RUNTIME.test(value.value)) return null;
    const message = scrubMessage(value.value, context.origin);
    if (/^(Uncaught )?Script error\.?$/i.test(message)) return null;
    const frames = cleanFrames(value.stacktrace?.frames, context.origin);
    if (frames === null) return null;
    const sent = gateMessage(message, {
      thrownByBuiltin: thrownByBuiltin(value.stacktrace?.frames, context.origin),
    });
    withheld ||= sent.withheld;
    exceptions.push({
      type: typeof value.type === 'string' && ERROR_TYPE.test(value.type) ? value.type : 'Error',
      value: sent.value,
      stacktrace: { frames },
    });
  }
  // Nothing can be attributed to a script asset of this site: stacks whose only
  // frames are an HTML document come from injected WebKit/extension scripts.
  if (
    !exceptions.some((value) =>
      value.stacktrace.frames.some((frame) => !isDocumentFrame(frame.filename, pagePath)),
    )
  ) {
    return null;
  }

  const clean: CleanEvent = {
    platform: 'javascript',
    level: 'error',
    exception: { values: exceptions },
    request: { url: pagePath },
  };
  if (typeof event.event_id === 'string' && EVENT_ID.test(event.event_id)) {
    clean.event_id = event.event_id;
  }
  if (typeof event.timestamp === 'number' && Number.isFinite(event.timestamp)) {
    clean.timestamp = event.timestamp;
  }
  if (context.release && RELEASE.test(context.release)) clean.release = context.release;
  const tags: NonNullable<CleanEvent['tags']> = {};
  if (context.tool && TOOL_ID.test(context.tool)) tags.tool = context.tool;
  if (withheld) tags.message_withheld = 'true';
  if (Object.keys(tags).length > 0) clean.tags = tags;
  return clean;
}

/** What makes two reports the same: type, message and where it was thrown. */
export function reportKey(event: CleanEvent): string {
  const last = event.exception.values.at(-1);
  const frame = last?.stacktrace.frames.at(-1);
  return JSON.stringify([
    last?.type,
    last?.value,
    frame?.filename,
    frame?.lineno,
    frame?.colno,
    event.request.url,
  ]);
}

/**
 * Admits at most `max` distinct reports and refuses a repeat of one already
 * admitted. One gate lives for one page load.
 */
export function createReportGate(max = MAX_REPORTS): { admit(key: string): boolean } {
  const seen = new Set<string>();
  return {
    admit(key) {
      if (seen.size >= max || seen.has(key)) return false;
      seen.add(key);
      return true;
    },
  };
}
