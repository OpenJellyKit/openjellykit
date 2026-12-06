import { ToolError } from '@/lib/errors';
import { s } from './strings';

export type JsonIndent = '2' | '4' | 'tab' | 'min';
export type JsonOptions = { indent: JsonIndent; sortKeys: boolean };

type RawJson = { rawJSON: string };
type JsonWithSource = {
  parse(
    text: string,
    reviver: (key: string, value: unknown, context?: { source?: string }) => unknown,
  ): unknown;
  rawJSON?: (text: string) => RawJson;
  isRawJSON?: (value: unknown) => boolean;
};

const json = JSON as unknown as JsonWithSource;

export type ParsedJson = {
  value: unknown;
  /** False if numbers went through the engine's doubles instead of being kept as written. */
  exactNumbers: boolean;
};

/**
 * Parses JSON while keeping every number exactly as written.
 *
 * Plain JSON.parse turns 12345678901234567890 into 12345678901234567000 and
 * 1.10 into 1.1. Where the engine exposes each value's source text, numbers
 * are carried through as raw JSON instead, so formatting never alters data.
 * Where it cannot, the result says so and the caller warns about any number
 * that came out differently.
 */
export function parseJsonLossless(text: string): ParsedJson {
  const raw = json.rawJSON;
  if (typeof raw !== 'function' || typeof json.isRawJSON !== 'function') {
    return { value: JSON.parse(text), exactNumbers: false };
  }
  let exactNumbers = true;
  try {
    const value = json.parse(text, (_key, item, context) => {
      if (typeof item !== 'number') return item;
      if (typeof context?.source === 'string') return raw(context.source);
      exactNumbers = false;
      return item;
    });
    return { value, exactNumbers };
  } catch (error) {
    if (error instanceof SyntaxError) throw error;
    // Engines call the reviver by walking the parsed document recursively, and
    // run out of stack at a depth of nesting that a plain parse reads with ease.
    return { value: JSON.parse(text), exactNumbers: false };
  }
}

/** 1-based line and column of a character offset. */
export function locate(text: string, position: number): { line: number; column: number } {
  let line = 1;
  let lineStart = 0;
  const end = Math.min(position, text.length);
  for (let index = 0; index < end; index += 1) {
    if (text.charCodeAt(index) === 10) {
      line += 1;
      lineStart = index + 1;
    }
  }
  return { line, column: end - lineStart + 1 };
}

export type JsonSyntaxError = { position: number; reason: string };

export type JsonScan = {
  /** The first syntax error, or null if the document is valid. */
  error: JsonSyntaxError | null;
  /**
   * Property names that repeat an earlier name of the same object: how many
   * there are, and where the first one is and how it is written.
   */
  duplicateKeys: { count: number; position: number; source: string } | null;
  /**
   * Numbers that come out differently after a trip through a double, such as
   * 1.10 or a 20-digit id. Only looked for when `numbers` is set.
   */
  inexactNumbers: { count: number; position: number } | null;
};

// Sticky, so that it matches at `lastIndex` in the whole text and a number of any length is read.
const NUMBER = /-?(?:0|[1-9]\d*)(?:\.\d+)?(?:[eE][+-]?\d+)?/y;

/**
 * Reads a JSON document with a strict scanner that follows the JSON grammar
 * (RFC 8259), independently of the engine's parser.
 *
 * Engines word their JSON.parse errors differently and often leave out where
 * the problem is, and they silently merge duplicate keys, so both are worked
 * out here. The scanner keeps its own stack of open containers instead of
 * recursing, so no depth of nesting can exhaust the call stack.
 */
export function scanJson(text: string, options: { numbers?: boolean } = {}): JsonScan {
  let index = 0;
  let duplicateKeys: JsonScan['duplicateKeys'] = null;
  let inexactNumbers: JsonScan['inexactNumbers'] = null;
  // Innermost last. An object is held as the names seen in it so far, an array as null.
  const open: (Set<string> | null)[] = [];

  const fail = (reason: string, position = index): JsonSyntaxError => ({ position, reason });
  const isSpace = (code: number) => code === 32 || code === 9 || code === 10 || code === 13;
  const skipSpace = () => {
    while (index < text.length && isSpace(text.charCodeAt(index))) index += 1;
  };
  const shown = (char: string) => (char === '\n' ? s.aLineBreak : `"${char}"`);

  function parseString(): JsonSyntaxError | null {
    const start = index;
    index += 1;
    while (index < text.length) {
      const char = text[index] as string;
      if (char === '"') {
        index += 1;
        return null;
      }
      if (char === '\\') {
        const next = text[index + 1];
        if (next === 'u') {
          if (!/^[0-9a-fA-F]{4}$/.test(text.slice(index + 2, index + 6))) {
            return fail('\\u must be followed by four hexadecimal digits');
          }
          index += 6;
        } else if (next !== undefined && '"\\/bfnrt'.includes(next)) {
          index += 2;
        } else {
          return fail(s.isNotAValidEscape(next ?? ''));
        }
      } else if (char.charCodeAt(0) < 32) {
        return fail(
          char === '\n'
            ? 'a string cannot contain a line break; close the quote or use \\n'
            : s.aStringCannotContain,
        );
      } else {
        index += 1;
      }
    }
    return fail(s.thisStringIsNeverClosed, start);
  }

  function parseNumber(): JsonSyntaxError | null {
    NUMBER.lastIndex = index;
    const match = NUMBER.exec(text);
    if (!match) return fail(s.thisIsNotAValid);
    const end = index + match[0].length;
    const next = text[end];
    if (next !== undefined && /[0-9.eE+\-]/.test(next)) {
      return fail(
        match[0] === '0' || match[0] === '-0' ? s.numbersCannotHaveLeadingZeros : s.thisIsNotAValid,
        match[0] === '0' || match[0] === '-0' ? index : end,
      );
    }
    if (options.numbers && String(Number(match[0])) !== match[0]) {
      if (inexactNumbers) inexactNumbers.count += 1;
      else inexactNumbers = { count: 1, position: index };
    }
    index = end;
    return null;
  }

  /** Reads a property name and its colon, noting the name if the object already has it. */
  function parseName(names: Set<string>): JsonSyntaxError | null {
    skipSpace();
    if (index >= text.length) return fail('this object is never closed with }');
    if (text[index] !== '"') {
      return fail(
        text[index] === '}'
          ? 'trailing comma: remove the comma before }'
          : s.expectedAPropertyName(shown(text[index] as string)),
      );
    }
    const start = index;
    const nameError = parseString();
    if (nameError) return nameError;
    const source = text.slice(start, index);
    // Escapes are resolved before comparing: one name can be written with or without them.
    const name = source.includes('\\') ? (JSON.parse(source) as string) : source.slice(1, -1);
    if (!names.has(name)) names.add(name);
    else if (duplicateKeys) duplicateKeys.count += 1;
    else duplicateKeys = { count: 1, position: start, source };
    skipSpace();
    if (text[index] !== ':') {
      return fail(
        index >= text.length
          ? s.theDocumentEndsBefore
          : s.expectedAfterThePropertyName(shown(text[index] as string)),
      );
    }
    index += 1;
    return null;
  }

  /** Reads a string, number or literal, or explains what is there instead. */
  function parseScalar(char: string): JsonSyntaxError | null {
    if (char === '"') return parseString();
    if (char === '-' || (char >= '0' && char <= '9')) return parseNumber();
    for (const literal of ['true', 'false', 'null']) {
      if (text.startsWith(literal, index)) {
        index += literal.length;
        return null;
      }
    }
    if (char === "'") return fail(s.stringsMustUseDouble);
    if (char === '/') return fail(s.commentsAreNotAllowedIn);
    if (/[A-Za-z_$]/.test(char)) {
      const word = /^[A-Za-z_$][\w$]*/.exec(text.slice(index, index + 40))?.[0] ?? char;
      return fail(s.unexpectedTextValuesNeedDouble(word));
    }
    return fail(s.unexpected(shown(char)));
  }

  function parseDocument(): JsonSyntaxError | null {
    skipSpace();
    if (index >= text.length) return fail(s.theInputIsEmpty, 0);

    for (;;) {
      // A value starts here. A container that has contents stays open on the stack.
      skipSpace();
      if (index >= text.length) return fail(s.theDocumentEndsBefore);
      const char = text[index] as string;
      if (char === '{') {
        index += 1;
        skipSpace();
        if (text[index] !== '}') {
          const names = new Set<string>();
          open.push(names);
          const nameError = parseName(names);
          if (nameError) return nameError;
          continue;
        }
        index += 1;
      } else if (char === '[') {
        index += 1;
        skipSpace();
        if (text[index] !== ']') {
          open.push(null);
          continue;
        }
        index += 1;
      } else {
        const scalarError = parseScalar(char);
        if (scalarError) return scalarError;
      }

      // A value has just ended. Close every container that ends with it, then
      // step past the comma to wherever the next value starts.
      for (;;) {
        skipSpace();
        const names = open.at(-1);
        const next = text[index];
        if (names === undefined) {
          if (next === undefined) return null;
          return fail(s.unexpectedAfterTheEnd(shown(next)));
        }
        if (next === ',') {
          index += 1;
          if (names) {
            const nameError = parseName(names);
            if (nameError) return nameError;
          } else {
            skipSpace();
            if (text[index] === ']') return fail('trailing comma: remove the comma before ]');
          }
          break;
        }
        if (next !== (names ? '}' : ']')) {
          if (names) {
            return fail(
              next === undefined
                ? 'this object is never closed with }'
                : s.expectedOrAfterTheValue(shown(next)),
            );
          }
          return fail(
            next === undefined
              ? 'this array is never closed with ]'
              : s.expectedOrAfterTheItem(shown(next)),
          );
        }
        index += 1;
        open.pop();
      }
    }
  }

  const error = parseDocument();
  return { error, duplicateKeys, inexactNumbers };
}

/** Finds the first syntax error in a JSON document, or null if it is valid. */
export function findJsonError(text: string): JsonSyntaxError | null {
  return scanJson(text).error;
}

/** A message with the line and column of the first syntax error. */
export function describeJsonError(text: string, fallback: unknown = undefined): string {
  const found = findJsonError(text);
  if (found) {
    const { line, column } = locate(text, found.position);
    return s.lineColumn(line, column, found.reason);
  }
  return fallback instanceof Error && fallback.message ? fallback.message : s.theParserCouldNot;
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return (
    typeof value === 'object' &&
    value !== null &&
    !Array.isArray(value) &&
    // Not `'rawJSON' in value`: a document is free to have a key of that name.
    !json.isRawJSON?.(value)
  );
}

/** Returns a copy with object keys sorted at every depth. Arrays keep their order. */
export function sortKeysDeep(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(sortKeysDeep);
  if (isPlainObject(value)) {
    const sorted: Record<string, unknown> = {};
    for (const key of Object.keys(value).sort((a, b) => (a < b ? -1 : a > b ? 1 : 0))) {
      // Defined rather than assigned: assigning to the key "__proto__" would
      // replace the copy's prototype and lose the property.
      Object.defineProperty(sorted, key, {
        value: sortKeysDeep(value[key]),
        enumerable: true,
        writable: true,
        configurable: true,
      });
    }
    return sorted;
  }
  return value;
}

export function describeValue(value: unknown): string {
  if (Array.isArray(value)) return s.anArrayOf(value.length);
  if (isPlainObject(value)) return s.anObjectWith(Object.keys(value).length);
  if (value === null) return 'null';
  if (typeof value === 'object') return s.aNumber;
  return s.aValueOfType(typeof value);
}

/**
 * True when an engine ran out of call stack. V8 and JavaScriptCore throw a
 * RangeError ("Maximum call stack size exceeded"), SpiderMonkey an
 * InternalError ("too much recursion"). The message is checked because a
 * RangeError is also what an over-long string produces.
 */
function isStackOverflow(error: unknown): boolean {
  return (
    error instanceof Error &&
    (error instanceof RangeError || error.name === 'InternalError') &&
    /call stack|recursion/i.test(error.message)
  );
}

function tooDeep(cause: unknown): ToolError {
  return new ToolError(s.nestedTooDeeply, {
    detail: s.nestedTooDeeplyDetail,
    cause,
  });
}

/** Shortens a long token for display without cutting a surrogate pair in half. */
function clip(token: string): string {
  return token.length > 40 ? `${Array.from(token.slice(0, 80)).slice(0, 40).join('')}…` : token;
}

/** What the output lost or changed compared with the input, in sentences. */
function describeWarnings(text: string, scan: JsonScan): string[] {
  const at = (position: number) => {
    const { line, column } = locate(text, position);
    return s.atLineColumn(line, column);
  };
  const warnings: string[] = [];
  const { duplicateKeys: keys, inexactNumbers: numbers } = scan;
  if (keys) {
    const more = keys.count - 1;
    warnings.push(
      more === 0
        ? s.duplicateKey(clip(keys.source), at(keys.position))
        : s.duplicateKeys(clip(keys.source), at(keys.position), more),
    );
  }
  if (numbers) {
    warnings.push(
      numbers.count === 1
        ? s.inexactNumber(at(numbers.position))
        : s.inexactNumbers(numbers.count, at(numbers.position)),
    );
  }
  return warnings;
}

export type JsonResult = {
  output: string;
  summary: string;
  /** Ways in which the output says less than the input did. Empty when there are none. */
  warnings: string[];
};

/** Formats or minifies JSON. Throws a ToolError locating the first syntax error. */
export function formatJson(input: string, options: JsonOptions): JsonResult {
  let parsed: ParsedJson;
  try {
    parsed = parseJsonLossless(input);
  } catch (error) {
    if (isStackOverflow(error) && findJsonError(input) === null) throw tooDeep(error);
    throw new ToolError(s.thatIsNotValidJson, {
      detail: describeJsonError(input, error),
      cause: error,
    });
  }
  const { value, exactNumbers } = parsed;
  const indent =
    options.indent === 'min' ? undefined : options.indent === 'tab' ? '\t' : Number(options.indent);
  let output: string;
  try {
    output = JSON.stringify(options.sortKeys ? sortKeysDeep(value) : value, null, indent);
  } catch (error) {
    // The sort and JSON.stringify both recurse once for each level of nesting.
    if (isStackOverflow(error)) throw tooDeep(error);
    throw error;
  }
  return {
    output,
    summary: s.validJson(describeValue(value)),
    warnings: describeWarnings(input, scanJson(input, { numbers: !exactNumbers })),
  };
}
