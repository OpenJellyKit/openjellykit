import { ToolError } from '@/lib/errors';
import type { Readout, ReadoutSection } from '@/lib/readout';
import type { Inputs } from './options';
import { s } from './strings';

/** (A, B, C): IDs; classes, attributes and pseudo-classes; types and pseudo-elements. */
export type Specificity = readonly [number, number, number];

export type Measured = {
  selector: string;
  specificity: Specificity;
  /** The selector uses &, whose weight comes from a parent rule that is not known here. */
  nesting: boolean;
};

export const MAX_SELECTORS = 200;
const MAX_DEPTH = 32;
const ZERO: Specificity = [0, 0, 0];

export function compare(a: Specificity, b: Specificity): number {
  return a[0] - b[0] || a[1] - b[1] || a[2] - b[2];
}

function add(a: Specificity, b: Specificity): Specificity {
  return [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
}

function max(list: readonly Specificity[]): Specificity {
  return list.reduce((best, item) => (compare(item, best) > 0 ? item : best), ZERO);
}

export function formatSpecificity(value: Specificity): string {
  return `(${value[0]}, ${value[1]}, ${value[2]})`;
}

/** Pseudo-classes whose weight is that of the most specific selector in their argument. */
const MATCHES_ANY = new Set(['is', 'not', 'has', 'matches', '-webkit-any', '-moz-any']);
/** Pseudo-elements that CSS 2 wrote with one colon; they still count as pseudo-elements. */
const LEGACY_ELEMENTS = new Set(['before', 'after', 'first-line', 'first-letter']);
const NTH_OF = new Set(['nth-child', 'nth-last-child']);
const AN_PLUS_B = /^(?:odd|even|[+-]?\d*n(?:\s*[+-]\s*\d+)?|[+-]?\d+)$/i;

class Parser {
  pos = 0;
  nesting = false;

  constructor(
    readonly text: string,
    /** Where `text` starts in the line, so positions in messages point at the right place. */
    readonly offset: number,
    readonly depth: number,
  ) {
    if (depth > MAX_DEPTH) throw new ToolError(s.tooDeep);
  }

  peek(ahead = 0): string {
    return this.text.charAt(this.pos + ahead);
  }

  atEnd(): boolean {
    return this.pos >= this.text.length;
  }

  fail(): never {
    if (this.atEnd()) throw new ToolError(s.unexpectedEnd);
    const char = String.fromCodePoint(this.text.codePointAt(this.pos) ?? 0);
    throw new ToolError(s.unexpected(char, this.offset + this.pos + 1));
  }

  skipSpace(): boolean {
    const start = this.pos;
    while (/\s/.test(this.peek())) this.pos += 1;
    return this.pos > start;
  }

  /** A backslash escape: up to six hex digits and one optional space, or any other character. */
  readEscape(): void {
    this.pos += 1;
    if (this.atEnd() || this.peek() === '\n') this.fail();
    let digits = 0;
    while (digits < 6 && /[0-9a-fA-F]/.test(this.peek())) {
      this.pos += 1;
      digits += 1;
    }
    if (digits > 0) {
      if (/\s/.test(this.peek())) this.pos += 1;
    } else this.pos += (this.text.codePointAt(this.pos) ?? 0) > 0xffff ? 2 : 1;
  }

  isNameChar(char: string): boolean {
    return /[A-Za-z0-9_-]/.test(char) || char > '\x7f';
  }

  /** Name characters, as after # (an ID may not start with a digit, but browsers report that). */
  readName(): string {
    const start = this.pos;
    while (!this.atEnd()) {
      const char = this.peek();
      if (char === '\\') this.readEscape();
      else if (this.isNameChar(char)) this.pos += 1;
      else break;
    }
    if (this.pos === start) this.fail();
    return this.text.slice(start, this.pos);
  }

  startsIdent(): boolean {
    let char = this.peek();
    let ahead = 0;
    if (char === '-') {
      ahead = 1;
      char = this.peek(1);
      if (char === '-') return true;
    }
    if (char === '\\') return this.peek(ahead + 1) !== '\n' && this.peek(ahead + 1) !== '';
    return /[A-Za-z_]/.test(char) || char > '\x7f';
  }

  readIdent(): string {
    if (!this.startsIdent()) this.fail();
    return this.readName();
  }

  /** The text between a ( at the current position and its matching ), skipping strings. */
  readArguments(): { inner: string; start: number } {
    this.pos += 1;
    const start = this.pos;
    let level = 1;
    while (!this.atEnd()) {
      const char = this.peek();
      if (char === '\\') this.readEscape();
      else if (char === '"' || char === "'") this.readString();
      else {
        if (char === '(') level += 1;
        else if (char === ')') {
          level -= 1;
          if (level === 0) {
            const inner = this.text.slice(start, this.pos);
            this.pos += 1;
            return { inner, start };
          }
        }
        this.pos += 1;
      }
    }
    throw new ToolError(s.unclosed('('));
  }

  readString(): void {
    const quote = this.peek();
    this.pos += 1;
    while (!this.atEnd()) {
      const char = this.peek();
      if (char === '\\') this.readEscape();
      else if (char === quote) {
        this.pos += 1;
        return;
      } else this.pos += 1;
    }
    throw new ToolError(s.unclosed(quote));
  }

  readAttribute(): void {
    this.pos += 1;
    this.skipSpace();
    // An optional namespace: [ns|attr], [*|attr] or [|attr].
    if (this.peek() === '*' && this.peek(1) === '|') this.pos += 2;
    else if (this.peek() === '|') this.pos += 1;
    this.readIdent();
    if (this.peek() === '|' && this.peek(1) !== '=') {
      this.pos += 1;
      this.readIdent();
    }
    this.skipSpace();
    if (this.peek() === ']') {
      this.pos += 1;
      return;
    }
    if (/[~|^$*]/.test(this.peek())) this.pos += 1;
    if (this.atEnd()) throw new ToolError(s.unclosed('['));
    if (this.peek() !== '=') this.fail();
    this.pos += 1;
    this.skipSpace();
    if (this.peek() === '"' || this.peek() === "'") this.readString();
    else this.readIdent();
    this.skipSpace();
    if (/[iIsS]/.test(this.peek()) && !this.isNameChar(this.peek(1))) {
      this.pos += 1;
      this.skipSpace();
    }
    if (this.peek() !== ']') {
      if (this.atEnd()) throw new ToolError(s.unclosed('['));
      this.fail();
    }
    this.pos += 1;
  }

  /** Parses a selector list held in a function's argument and returns each selector's weight. */
  nested(inner: string, start: number, relative: boolean): Specificity[] {
    const parser = new Parser(inner, this.offset + start, this.depth + 1);
    const list = parser.list(relative).map((item) => item.specificity);
    if (parser.nesting) this.nesting = true;
    return list;
  }

  pseudo(): Specificity {
    this.pos += 1;
    const element = this.peek() === ':';
    if (element) this.pos += 1;
    const name = this.readIdent().toLowerCase();
    const hasArguments = this.peek() === '(';
    if (element) {
      if (!hasArguments) return [0, 0, 1];
      const { inner, start } = this.readArguments();
      if (name === 'slotted') return add([0, 0, 1], max(this.nested(inner, start, false)));
      return [0, 0, 1];
    }
    if (LEGACY_ELEMENTS.has(name) && !hasArguments) return [0, 0, 1];
    if (!hasArguments) return [0, 1, 0];
    const { inner, start } = this.readArguments();
    if (MATCHES_ANY.has(name)) return max(this.nested(inner, start, name === 'has'));
    if (name === 'where') {
      this.nested(inner, start, false);
      return ZERO;
    }
    if (name === 'host' || name === 'host-context') {
      return add([0, 1, 0], max(this.nested(inner, start, false)));
    }
    if (NTH_OF.has(name)) {
      const split = /\sof\s/i.exec(inner);
      const formula = (split ? inner.slice(0, split.index) : inner).trim();
      if (!AN_PLUS_B.test(formula)) throw new ToolError(s.invalidNth(formula));
      if (!split) return [0, 1, 0];
      const rest = split.index + split[0].length;
      return add([0, 1, 0], max(this.nested(inner.slice(rest), start + rest, false)));
    }
    if (name.startsWith('nth-')) {
      const formula = inner.trim();
      if (!AN_PLUS_B.test(formula)) throw new ToolError(s.invalidNth(formula));
    }
    return [0, 1, 0];
  }

  /** A type or universal selector with an optional namespace prefix. */
  typeSelector(): Specificity {
    let isType: boolean;
    if (this.peek() === '|') {
      isType = false;
    } else if (this.peek() === '*') {
      this.pos += 1;
      isType = false;
    } else {
      this.readIdent();
      isType = true;
    }
    if (this.peek() === '|' && this.peek(1) !== '|') {
      this.pos += 1;
      if (this.peek() === '*') {
        this.pos += 1;
        return ZERO;
      }
      this.readIdent();
      return [0, 0, 1];
    }
    return isType ? [0, 0, 1] : ZERO;
  }

  /** One selector, up to a comma, a closing parenthesis or the end. */
  complex(relative: boolean): Specificity {
    let total: Specificity = ZERO;
    let needSelector = true;
    let seenAny = false;
    let afterCombinator = false;
    for (;;) {
      const spaced = this.skipSpace();
      const char = this.peek();
      if (this.atEnd() || char === ',' || char === ')') break;
      if (char === '>' || char === '+' || char === '~' || (char === '|' && this.peek(1) === '|')) {
        if ((!seenAny && !relative) || afterCombinator) this.fail();
        this.pos += char === '|' ? 2 : 1;
        afterCombinator = true;
        needSelector = true;
        continue;
      }
      if (seenAny && !spaced && !afterCombinator && !this.continuesCompound(char)) this.fail();
      total = add(total, this.simple());
      seenAny = true;
      needSelector = false;
      afterCombinator = false;
    }
    if (needSelector) {
      if (afterCombinator) throw new ToolError(s.danglingCombinator);
      throw new ToolError(s.emptyPart(this.offset + this.pos + 1));
    }
    return total;
  }

  continuesCompound(char: string): boolean {
    return '#.[:&'.includes(char);
  }

  simple(): Specificity {
    const char = this.peek();
    if (char === '#') {
      this.pos += 1;
      this.readName();
      return [1, 0, 0];
    }
    if (char === '.') {
      this.pos += 1;
      this.readIdent();
      return [0, 1, 0];
    }
    if (char === '[') {
      this.readAttribute();
      return [0, 1, 0];
    }
    if (char === ':') return this.pseudo();
    if (char === '&') {
      this.pos += 1;
      this.nesting = true;
      return ZERO;
    }
    if (char === '*' || char === '|' || this.startsIdent()) return this.typeSelector();
    this.fail();
  }

  list(relative: boolean): { specificity: Specificity; start: number; end: number }[] {
    const items: { specificity: Specificity; start: number; end: number }[] = [];
    for (;;) {
      const start = this.pos;
      const specificity = this.complex(relative);
      items.push({ specificity, start, end: this.pos });
      if (this.peek() === ',') {
        this.pos += 1;
        continue;
      }
      if (this.atEnd()) return items;
      this.fail();
    }
  }
}

/** Every selector in a comma-separated list, with its specificity. */
export function measureList(text: string): Measured[] {
  const parser = new Parser(text, 0, 0);
  return parser.list(false).map(({ specificity, start, end }) => {
    const selector = text.slice(start, end).trim();
    return { selector, specificity, nesting: selector.includes('&') && parser.nesting };
  });
}

/** One selector's specificity. A list is measured as its most specific member. */
export function specificity(selector: string): Specificity {
  return max(measureList(selector).map((item) => item.specificity));
}

export type Measurement = {
  measured: Measured[];
  errors: { line: number; text: string; message: string }[];
};

export function measureLines(input: string): Measurement {
  const measured: Measured[] = [];
  const errors: Measurement['errors'] = [];
  input.split(/\r\n|\r|\n/).forEach((raw, index) => {
    const text = raw.trim();
    if (!text) return;
    try {
      measured.push(...measureList(text));
    } catch (error) {
      if (!(error instanceof ToolError)) throw error;
      errors.push({ line: index + 1, text, message: error.message });
    }
  });
  if (measured.length > MAX_SELECTORS) throw new ToolError(s.tooMany(MAX_SELECTORS));
  return { measured, errors };
}

export function calculate(inputs: Inputs): Readout {
  const { measured, errors } = measureLines(inputs.selectors);
  if (measured.length === 0 && errors.length === 0) {
    return { summary: { tone: 'neutral', text: s.empty }, sections: [] };
  }
  const first = errors[0];
  if (measured.length === 0 && first) {
    throw new ToolError(s.lineError(first.line, first.text, first.message));
  }

  const ranked =
    inputs.order === 'specificity'
      ? measured
          .map((item, order) => ({ item, order }))
          .sort((a, b) => compare(b.item.specificity, a.item.specificity) || a.order - b.order)
          .map(({ item }) => item)
      : measured;
  const top = max(measured.map((item) => item.specificity));
  const leaders = measured.filter((item) => compare(item.specificity, top) === 0);
  const leader = leaders[0];

  let summary: Readout['summary'];
  if (measured.length === 1 && leader) {
    summary = { tone: 'neutral', text: s.single(leader.selector, formatSpecificity(top)) };
  } else if (leaders.length > 1) {
    summary = { tone: 'info', text: s.tie(leaders.length, formatSpecificity(top)) };
  } else if (leader) {
    summary = { tone: 'ok', text: s.winner(leader.selector, formatSpecificity(top)) };
  }

  const sections: ReadoutSection[] = [
    {
      kind: 'table',
      columns: [s.selectorColumn, s.idsColumn, s.classesColumn, s.typesColumn, s.valueColumn],
      rows: ranked.map((item) => [
        item.selector,
        String(item.specificity[0]),
        String(item.specificity[1]),
        String(item.specificity[2]),
        formatSpecificity(item.specificity),
      ]),
      numeric: [1, 2, 3],
    },
    { kind: 'note', tone: 'info', text: s.howToRead },
  ];
  if (measured.some((item) => item.nesting)) {
    sections.push({ kind: 'note', tone: 'warn', text: s.nestingNote });
  }
  if (errors.length > 0) {
    sections.push(
      { kind: 'note', tone: 'danger', text: s.invalidCount(errors.length) },
      {
        kind: 'rows',
        title: s.invalidTitle,
        rows: errors.map((error) => ({
          label: s.lineLabel(error.line),
          value: s.lineProblem(error.text, error.message),
          tone: 'danger' as const,
        })),
      },
    );
  }
  return { summary, sections };
}
