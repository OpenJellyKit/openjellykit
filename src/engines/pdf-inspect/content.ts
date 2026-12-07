/**
 * A single-pass scanner for content streams that follows only what tagging
 * needs: marked-content sequences (BMC, BDC, EMC), and where text and images
 * are drawn relative to them. It does not interpret graphics state, fonts or
 * positions. It never recurses: strings, arrays and dictionaries are skipped
 * by counting, so a hostile stream cannot overflow the stack.
 */

/** Where a drawing operation sits: in tagged content (an MCID), in an artifact, or in neither. */
export type Coverage = 'tagged' | 'artifact' | 'none';

export type ContentHandlers = {
  /** Whether the named property list in the resources (`/Properties`) carries an MCID. */
  propertiesHaveMcid(name: string): boolean;
  /** `Do`: an XObject is drawn. */
  xobject(name: string, coverage: Coverage): void;
  /** A text-showing operator (`Tj`, `TJ`, `'`, `"`). */
  text(coverage: Coverage): void;
  /** An inline image (`BI … ID … EI`). */
  inlineImage(coverage: Coverage): void;
  /** A marked-content sequence opens: with an MCID, as an artifact, or neither. */
  marked(kind: Coverage): void;
};

export type ScanBudget = { operators: number };

export type ScanResult = {
  /** An EMC without its opening, or sequences still open at the end. */
  unbalanced: boolean;
  /** The operator budget ran out before the end of the stream. */
  truncated: boolean;
};

const WHITESPACE = 1;
const DELIMITER = 2;
const CLASS = new Uint8Array(256);
for (const c of [0, 9, 10, 12, 13, 32]) CLASS[c] = WHITESPACE;
for (const c of '()<>[]{}/%') CLASS[c.charCodeAt(0)] = DELIMITER;

const NUMBER = /^[+-]?(?:\d+(?:\.\d*)?|\.\d+)$/;
const TEXT_OPERATORS = new Set(['Tj', 'TJ', "'", '"']);

type Operand =
  | { type: 'name'; value: string }
  | { type: 'dict'; mcid: boolean }
  | { type: 'number' }
  | { type: 'other' };

const decoder = new TextDecoder('latin1');

/**
 * Scans one content stream (or the concatenation of a page's streams).
 * `initial` is the coverage of the place the stream is drawn from: a form
 * drawn inside tagged content is tagged throughout.
 */
export function scanContent(
  data: Uint8Array,
  handlers: ContentHandlers,
  initial: Coverage,
  budget: ScanBudget,
): ScanResult {
  const length = data.length;
  const stack: Coverage[] = [];
  let unbalanced = false;
  let operands: Operand[] = [];
  let i = 0;

  const coverage = (): Coverage => stack[stack.length - 1] ?? initial;

  // Collection state for a dictionary or array operand being skipped.
  let dictDepth = 0;
  let arrayDepth = 0;
  let dictArrayDepth = 0;
  let dictMcid = false;
  let lastKeyMcid = false;

  const push = (operand: Operand) => {
    if (dictDepth > 0) {
      if (dictDepth === 1 && dictArrayDepth === 0) {
        if (lastKeyMcid && operand.type === 'number') dictMcid = true;
        lastKeyMcid = operand.type === 'name' && operand.value === 'MCID';
      }
      return;
    }
    if (arrayDepth > 0) return;
    operands.push(operand);
    if (operands.length > 16) operands = operands.slice(-8);
  };

  while (i < length) {
    const c = data[i] as number;
    const kind = CLASS[c];
    if (kind === WHITESPACE) {
      i += 1;
      continue;
    }
    if (c === 0x25 /* % */) {
      while (i < length && data[i] !== 10 && data[i] !== 13) i += 1;
      continue;
    }
    if (c === 0x28 /* ( */) {
      let depth = 1;
      i += 1;
      while (i < length && depth > 0) {
        const d = data[i] as number;
        if (d === 0x5c /* \ */) i += 2;
        else {
          if (d === 0x28) depth += 1;
          else if (d === 0x29) depth -= 1;
          i += 1;
        }
      }
      push({ type: 'other' });
      continue;
    }
    if (c === 0x3c /* < */) {
      if (data[i + 1] === 0x3c) {
        i += 2;
        if (dictDepth === 0) {
          dictMcid = false;
          lastKeyMcid = false;
          dictArrayDepth = 0;
        }
        dictDepth += 1;
        continue;
      }
      i += 1;
      while (i < length && data[i] !== 0x3e) i += 1;
      i += 1;
      push({ type: 'other' });
      continue;
    }
    if (c === 0x3e /* > */) {
      i += data[i + 1] === 0x3e ? 2 : 1;
      if (dictDepth > 0) {
        dictDepth -= 1;
        if (dictDepth === 0) {
          if (arrayDepth === 0) operands.push({ type: 'dict', mcid: dictMcid });
        } else push({ type: 'other' });
      }
      continue;
    }
    if (c === 0x5b /* [ */) {
      i += 1;
      if (dictDepth > 0) dictArrayDepth += 1;
      else arrayDepth += 1;
      continue;
    }
    if (c === 0x5d /* ] */) {
      i += 1;
      if (dictDepth > 0) {
        if (dictArrayDepth > 0) dictArrayDepth -= 1;
        if (dictArrayDepth === 0) push({ type: 'other' });
      } else if (arrayDepth > 0) {
        arrayDepth -= 1;
        if (arrayDepth === 0) push({ type: 'other' });
      }
      continue;
    }
    if (c === 0x2f /* / */) {
      const start = i + 1;
      i = start;
      while (i < length && CLASS[data[i] as number] === 0) i += 1;
      push({ type: 'name', value: decoder.decode(data.subarray(start, i)) });
      continue;
    }
    if (kind === DELIMITER) {
      // `{`, `}` or a stray `)`: not content-stream syntax; step over it.
      i += 1;
      continue;
    }

    const start = i;
    while (i < length && CLASS[data[i] as number] === 0) i += 1;
    const word = decoder.decode(data.subarray(start, i));
    if (NUMBER.test(word)) {
      push({ type: 'number' });
      continue;
    }
    if (word === 'true' || word === 'false' || word === 'null') {
      push({ type: 'other' });
      continue;
    }
    if (dictDepth > 0 || arrayDepth > 0) {
      // An operator inside an unclosed dictionary or array: the stream is
      // malformed. Close them so the rest is still read.
      dictDepth = 0;
      arrayDepth = 0;
      dictArrayDepth = 0;
    }

    budget.operators -= 1;
    if (budget.operators < 0) return { unbalanced, truncated: true };

    const args = operands;
    operands = [];
    if (TEXT_OPERATORS.has(word)) {
      handlers.text(coverage());
    } else if (word === 'Do') {
      const name = args[args.length - 1];
      if (name?.type === 'name') handlers.xobject(name.value, coverage());
    } else if (word === 'BMC' || word === 'BDC') {
      const tag = word === 'BMC' ? args[args.length - 1] : args[args.length - 2];
      const properties = word === 'BDC' ? args[args.length - 1] : undefined;
      let own: Coverage = 'none';
      if (tag?.type === 'name' && tag.value === 'Artifact') own = 'artifact';
      else if (properties?.type === 'dict' && properties.mcid) own = 'tagged';
      else if (properties?.type === 'name' && handlers.propertiesHaveMcid(properties.value)) {
        own = 'tagged';
      }
      handlers.marked(own);
      stack.push(own === 'none' ? coverage() : own);
    } else if (word === 'EMC') {
      if (stack.length === 0) unbalanced = true;
      else stack.pop();
    } else if (word === 'BI') {
      i = skipInlineImage(data, i);
      handlers.inlineImage(coverage());
    }
  }
  if (stack.length > 0) unbalanced = true;
  return { unbalanced, truncated: false };
}

/** From just after `BI`, returns the offset just after the matching `EI`. */
function skipInlineImage(data: Uint8Array, from: number): number {
  const length = data.length;
  let i = from;
  // The image dictionary runs to the `ID` operator.
  while (i + 1 < length) {
    if (
      data[i] === 0x49 &&
      data[i + 1] === 0x44 &&
      CLASS[data[i - 1] as number] === WHITESPACE &&
      (i + 2 >= length || CLASS[data[i + 2] as number] === WHITESPACE)
    ) {
      i += 3;
      break;
    }
    i += 1;
  }
  // The data ends at whitespace, `EI`, then whitespace or the end.
  while (i + 1 < length) {
    if (
      data[i] === 0x45 &&
      data[i + 1] === 0x49 &&
      CLASS[data[i - 1] as number] === WHITESPACE &&
      (i + 2 >= length || CLASS[data[i + 2] as number] !== 0)
    ) {
      return i + 2;
    }
    i += 1;
  }
  return length;
}
