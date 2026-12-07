/**
 * A deliberately small reader of PDF content streams: it follows only the
 * operators that place images (q, Q, cm, Do), so it can say how large each
 * image is drawn, in points. Everything else is skipped token by token. Pure:
 * the caller resolves names to images and forms through a `ScanHost`.
 *
 * When something cannot be followed with certainty (a malformed cm, a form
 * that cannot be decoded, a budget exhausted), the scan reports itself
 * unreliable and the caller falls back to an upper bound.
 */

/** [a b c d e f], as in the cm operator. */
export type Matrix = readonly [number, number, number, number, number, number];

export const IDENTITY: Matrix = [1, 0, 0, 1, 0, 0];

/** `first` applied, then `second`: the PDF convention for cm (M' = M x CTM). */
export function multiply(first: Matrix, second: Matrix): Matrix {
  const [a1, b1, c1, d1, e1, f1] = first;
  const [a2, b2, c2, d2, e2, f2] = second;
  return [
    a1 * a2 + b1 * c2,
    a1 * b2 + b1 * d2,
    c1 * a2 + d1 * c2,
    c1 * b2 + d1 * d2,
    e1 * a2 + f1 * c2 + e2,
    e1 * b2 + f1 * d2 + f2,
  ];
}

/** Width and height, in points, at which the unit square is painted under `ctm`. */
export function drawnSize(ctm: Matrix): { width: number; height: number } {
  return { width: Math.hypot(ctm[0], ctm[1]), height: Math.hypot(ctm[2], ctm[3]) };
}

export type ScanTarget<R, K> =
  | { kind: 'image'; key: K }
  | { kind: 'form'; key: K; content: Uint8Array | null; matrix: Matrix; resources: R | null }
  | null;

export type ScanHost<R, K> = {
  /** What `/name Do` paints, looked up in `resources`. */
  xobject(name: string, resources: R): ScanTarget<R, K>;
  /** Called for every painting of an image. */
  image(key: K, width: number, height: number): void;
};

/** Shared across a whole document, so a hostile file cannot make the scan slow. */
export type ScanBudget = { tokens: number };

const MAX_FORM_DEPTH = 24;

const WHITESPACE = new Uint8Array(256);
for (const byte of [0, 9, 10, 12, 13, 32]) WHITESPACE[byte] = 1;
const DELIMITER = new Uint8Array(256);
for (const char of '()<>[]{}/%') DELIMITER[char.charCodeAt(0)] = 1;

function isRegular(byte: number | undefined): boolean {
  return byte !== undefined && !WHITESPACE[byte] && !DELIMITER[byte];
}

const NUMBER = /^[+-]?(\d+(?:\.\d*)?|\.\d+)$/;

type Operand = number | { name: string } | null;

class Unreliable extends Error {}

/** A token's characters. Real names and operators are short; longer runs are noise. */
function text(bytes: Uint8Array, begin: number, end: number): string {
  return end - begin > 127 ? '' : String.fromCharCode(...bytes.subarray(begin, end));
}

/**
 * Scans `content` drawn under `ctm` with `resources`, reporting every image
 * painting to the host. Returns false when the scan could not be completed
 * with certainty; what was reported before that point is still true.
 */
export function scanContent<R, K>(
  content: Uint8Array,
  resources: R,
  ctm: Matrix,
  host: ScanHost<R, K>,
  budget: ScanBudget = { tokens: 20_000_000 },
): boolean {
  try {
    run(content, resources, ctm, host, budget, []);
    return true;
  } catch (error) {
    if (error instanceof Unreliable) return false;
    throw error;
  }
}

function run<R, K>(
  bytes: Uint8Array,
  resources: R,
  start: Matrix,
  host: ScanHost<R, K>,
  budget: ScanBudget,
  forms: K[],
): void {
  if (forms.length > MAX_FORM_DEPTH) throw new Unreliable();
  const stack: Matrix[] = [];
  let ctm = start;
  let operands: Operand[] = [];
  const length = bytes.length;
  let at = 0;

  while (at < length) {
    const byte = bytes[at] ?? 0;
    if (WHITESPACE[byte]) {
      at += 1;
      continue;
    }
    budget.tokens -= 1;
    if (budget.tokens < 0) throw new Unreliable();

    if (byte === 0x25) {
      // % comment, to the end of the line.
      while (at < length && bytes[at] !== 0x0a && bytes[at] !== 0x0d) at += 1;
      continue;
    }
    if (byte === 0x28) {
      // ( literal string ), balanced parentheses, backslash escapes.
      let depth = 0;
      for (; at < length; at += 1) {
        const char = bytes[at];
        if (char === 0x5c) at += 1;
        else if (char === 0x28) depth += 1;
        else if (char === 0x29 && --depth === 0) break;
      }
      if (depth !== 0) throw new Unreliable();
      at += 1;
      operands.push(null);
      continue;
    }
    if (byte === 0x3c) {
      if (bytes[at + 1] === 0x3c) {
        at += 2;
      } else {
        // < hex string >
        while (at < length && bytes[at] !== 0x3e) at += 1;
        if (at >= length) throw new Unreliable();
        at += 1;
      }
      operands.push(null);
      continue;
    }
    if (byte === 0x3e || byte === 0x5b || byte === 0x5d || byte === 0x7b || byte === 0x7d) {
      at += byte === 0x3e && bytes[at + 1] === 0x3e ? 2 : 1;
      operands.push(null);
      continue;
    }
    if (byte === 0x29) throw new Unreliable();
    if (byte === 0x2f) {
      at += 1;
      const begin = at;
      while (at < length && isRegular(bytes[at])) at += 1;
      const raw = text(bytes, begin, at);
      const name = raw.replace(/#([0-9a-fA-F]{2})/g, (_, hex: string) =>
        String.fromCharCode(parseInt(hex, 16)),
      );
      operands.push({ name });
      continue;
    }

    const begin = at;
    while (at < length && isRegular(bytes[at])) at += 1;
    const word = text(bytes, begin, at);
    if (NUMBER.test(word)) {
      operands.push(Number(word));
      continue;
    }

    switch (word) {
      case 'true':
      case 'false':
      case 'null':
        operands.push(null);
        continue;
      case 'q':
        stack.push(ctm);
        break;
      case 'Q':
        // An unbalanced Q is common and harmless: readers ignore it.
        ctm = stack.pop() ?? ctm;
        break;
      case 'cm': {
        const values = operands.slice(-6);
        if (values.length !== 6 || !values.every((v) => typeof v === 'number')) {
          throw new Unreliable();
        }
        ctm = multiply(values as unknown as Matrix, ctm);
        break;
      }
      case 'Do': {
        const last = operands[operands.length - 1];
        if (!last || typeof last !== 'object') throw new Unreliable();
        const target = host.xobject(last.name, resources);
        if (target?.kind === 'image') {
          const size = drawnSize(ctm);
          host.image(target.key, size.width, size.height);
        } else if (target?.kind === 'form') {
          if (forms.includes(target.key)) break;
          if (!target.content) throw new Unreliable();
          run(
            target.content,
            target.resources ?? resources,
            multiply(target.matrix, ctm),
            host,
            budget,
            [...forms, target.key],
          );
        }
        break;
      }
      case 'BI':
        at = skipInlineImage(bytes, at);
        break;
      default:
        break;
    }
    operands = [];
  }
}

/**
 * Skips an inline image (BI dict ID data EI) and returns where scanning
 * resumes. The data is binary, so the end is found as the first "EI" that
 * stands alone between whitespace.
 */
function skipInlineImage(bytes: Uint8Array, from: number): number {
  let at = from;
  for (; at + 1 < bytes.length; at += 1) {
    if (
      bytes[at] === 0x49 &&
      bytes[at + 1] === 0x44 &&
      WHITESPACE[bytes[at - 1] ?? 0] &&
      WHITESPACE[bytes[at + 2] ?? 0]
    ) {
      break;
    }
  }
  if (at + 1 >= bytes.length) throw new Unreliable();
  for (at += 3; at + 1 < bytes.length; at += 1) {
    if (
      bytes[at] === 0x45 &&
      bytes[at + 1] === 0x49 &&
      WHITESPACE[bytes[at - 1] ?? 0] &&
      (at + 2 >= bytes.length || !isRegular(bytes[at + 2]))
    ) {
      return at + 2;
    }
  }
  throw new Unreliable();
}
