import { ToolError } from '@/lib/errors';
import { s } from './strings';

/*
 * Semantic Versioning 2.0.0, with npm's range syntax and npm's rules for bumping and for
 * prereleases in ranges. Written here because no semver library is among the site's dependencies.
 */

export const MAX_VERSION_LENGTH = 256;
export const MAX_RANGE_LENGTH = 2048;

export type Identifier = string | number;

export type SemVer = {
  major: number;
  minor: number;
  patch: number;
  prerelease: Identifier[];
  build: string[];
};

const NUMERIC = /^(0|[1-9]\d*)$/;
const ALNUM = /^[0-9A-Za-z-]+$/;
const DIGITS = /^\d+$/;

function numberPart(text: string, part: string, original: string): number {
  if (!DIGITS.test(text)) throw invalidVersion(original);
  if (text.length > 1 && text.startsWith('0')) throw new ToolError(s.leadingZero(part));
  const value = Number(text);
  if (!Number.isSafeInteger(value)) throw new ToolError(s.tooLarge(part));
  return value;
}

function invalidVersion(text: string): ToolError {
  return new ToolError(s.notAVersion(text), { detail: s.expectedShape });
}

function identifiers(text: string, part: string): string[] {
  const list = text.split('.');
  for (const id of list) {
    if (id === '') throw new ToolError(s.emptyIdentifier(part));
    if (!ALNUM.test(id)) throw new ToolError(s.badIdentifierChar(part, id));
  }
  return list;
}

function prereleaseIdentifiers(text: string): Identifier[] {
  return identifiers(text, s.partPrerelease).map((id) => {
    if (!DIGITS.test(id)) return id;
    if (!NUMERIC.test(id)) throw new ToolError(s.prereleaseLeadingZero(id));
    const value = Number(id);
    // Beyond 2^53 a number would lose digits; such an identifier still orders correctly as text.
    return Number.isSafeInteger(value) ? value : id;
  });
}

/** Removes surrounding space and a leading `v` or `=`, as npm does. */
export function stripPrefix(text: string): { text: string; stripped: boolean } {
  const trimmed = text.trim();
  const match = /^(?:=\s*)?v?/i.exec(trimmed);
  const prefix = match ? match[0] : '';
  return { text: trimmed.slice(prefix.length), stripped: prefix.length > 0 };
}

export function parseVersion(input: string): SemVer {
  const raw = input.trim();
  if (raw === '') throw new ToolError(s.enterAVersion);
  if (raw.length > MAX_VERSION_LENGTH) throw new ToolError(s.tooLong(MAX_VERSION_LENGTH));
  const { text } = stripPrefix(raw);

  const plus = text.indexOf('+');
  const beforeBuild = plus === -1 ? text : text.slice(0, plus);
  const buildText = plus === -1 ? null : text.slice(plus + 1);
  const dash = beforeBuild.indexOf('-');
  const core = dash === -1 ? beforeBuild : beforeBuild.slice(0, dash);
  const preText = dash === -1 ? null : beforeBuild.slice(dash + 1);

  const parts = core.split('.');
  if (parts.length !== 3) throw invalidVersion(raw);
  const [majorText = '', minorText = '', patchText = ''] = parts;
  const major = numberPart(majorText, s.partMajor, raw);
  const minor = numberPart(minorText, s.partMinor, raw);
  const patch = numberPart(patchText, s.partPatch, raw);
  const prerelease = preText === null ? [] : prereleaseIdentifiers(preText);
  const build = buildText === null ? [] : identifiers(buildText, s.partBuild);
  return { major, minor, patch, prerelease, build };
}

/** The version without build metadata, as it is written for ordering. */
export function formatVersion(v: SemVer): string {
  const core = `${v.major}.${v.minor}.${v.patch}`;
  return v.prerelease.length ? `${core}-${v.prerelease.join('.')}` : core;
}

export function formatFull(v: SemVer): string {
  const base = formatVersion(v);
  return v.build.length ? `${base}+${v.build.join('.')}` : base;
}

function compareNumbers(a: number, b: number): number {
  return a === b ? 0 : a < b ? -1 : 1;
}

function isNumericId(id: Identifier): boolean {
  return typeof id === 'number' || DIGITS.test(id);
}

/** Digits with no leading zeros order by length first, then character by character. */
function compareDigitStrings(a: string, b: string): number {
  if (a.length !== b.length) return a.length < b.length ? -1 : 1;
  return a === b ? 0 : a < b ? -1 : 1;
}

export function compareIdentifiers(a: Identifier, b: Identifier): number {
  const aNum = isNumericId(a);
  const bNum = isNumericId(b);
  if (aNum && bNum) return compareDigitStrings(String(a), String(b));
  if (aNum) return -1;
  if (bNum) return 1;
  const x = String(a);
  const y = String(b);
  // Plain code-unit order is ASCII order, which the specification asks for.
  return x === y ? 0 : x < y ? -1 : 1;
}

export function compareMain(a: SemVer, b: SemVer): number {
  return (
    compareNumbers(a.major, b.major) ||
    compareNumbers(a.minor, b.minor) ||
    compareNumbers(a.patch, b.patch)
  );
}

export function comparePrerelease(a: SemVer, b: SemVer): number {
  const x = a.prerelease;
  const y = b.prerelease;
  if (x.length === 0 && y.length === 0) return 0;
  if (x.length === 0) return 1;
  if (y.length === 0) return -1;
  for (let i = 0; i < Math.max(x.length, y.length); i++) {
    const p = x[i];
    const q = y[i];
    if (p === undefined) return -1;
    if (q === undefined) return 1;
    const order = compareIdentifiers(p, q);
    if (order !== 0) return order;
  }
  return 0;
}

/** Precedence order: -1, 0 or 1. Build metadata is ignored, as the specification requires. */
export function compare(a: SemVer, b: SemVer): number {
  return compareMain(a, b) || comparePrerelease(a, b);
}

export type ChangeType =
  'major' | 'minor' | 'patch' | 'premajor' | 'preminor' | 'prepatch' | 'prerelease';

/** The release type that takes the lower of two versions to the higher, as npm's `diff` reports it. */
export function changeType(a: SemVer, b: SemVer): ChangeType | null {
  const order = compare(a, b);
  if (order === 0) return null;
  const high = order > 0 ? a : b;
  const low = order > 0 ? b : a;
  const highPre = high.prerelease.length > 0;
  const lowPre = low.prerelease.length > 0;
  if (lowPre && !highPre) {
    if (low.patch === 0 && low.minor === 0) return 'major';
    if (compareMain(low, high) === 0) return low.minor !== 0 && low.patch === 0 ? 'minor' : 'patch';
  }
  if (a.major !== b.major) return highPre ? 'premajor' : 'major';
  if (a.minor !== b.minor) return highPre ? 'preminor' : 'minor';
  if (a.patch !== b.patch) return highPre ? 'prepatch' : 'patch';
  return 'prerelease';
}

export const RELEASE_TYPES = [
  'major',
  'minor',
  'patch',
  'premajor',
  'preminor',
  'prepatch',
  'prerelease',
] as const;
export type ReleaseType = (typeof RELEASE_TYPES)[number];

export function validatePreid(preid: string): string {
  const id = preid.trim();
  if (id === '') return '';
  const parts = id.split('.');
  const ok = parts.every((p) => ALNUM.test(p) && (!DIGITS.test(p) || NUMERIC.test(p)));
  if (!ok) throw new ToolError(s.badPreid(id));
  return id;
}

function bumpNumber(value: number, part: string): number {
  const next = value + 1;
  if (!Number.isSafeInteger(next)) throw new ToolError(s.tooLarge(part));
  return next;
}

/** Applies npm's `pre` step: increments the last number in the prerelease, or adds one. */
function stepPrerelease(current: Identifier[], preid: string): Identifier[] {
  let next: Identifier[];
  if (current.length === 0) {
    next = [0];
  } else {
    next = [...current];
    let i = next.length - 1;
    while (i >= 0 && typeof next[i] !== 'number') i--;
    if (i >= 0) next[i] = bumpNumber(next[i] as number, s.partPrerelease);
    else next.push(0);
  }
  if (preid) {
    const ids = preid.split('.').map((p) => (NUMERIC.test(p) ? Number(p) : p));
    const sameLabel =
      ids.length === 1 &&
      next[0] !== undefined &&
      compareIdentifiers(next[0], ids[0] as Identifier) === 0 &&
      typeof next[1] === 'number';
    if (!sameLabel) next = [...ids, 0];
  }
  return next;
}

/** The next version for a release type, following `npm version`. Build metadata is dropped. */
export function increment(v: SemVer, type: ReleaseType, preidInput = ''): SemVer {
  const preid = validatePreid(preidInput);
  const { major, minor, patch, prerelease } = v;
  const hasPre = prerelease.length > 0;
  const base = { major, minor, patch, prerelease: [] as Identifier[], build: [] as string[] };
  const pre = (p: Identifier[]) => stepPrerelease(p, preid);
  switch (type) {
    case 'major':
      if (hasPre && minor === 0 && patch === 0) return base;
      return { ...base, major: bumpNumber(major, s.partMajor), minor: 0, patch: 0 };
    case 'minor':
      if (hasPre && patch === 0) return base;
      return { ...base, minor: bumpNumber(minor, s.partMinor), patch: 0 };
    case 'patch':
      if (hasPre) return base;
      return { ...base, patch: bumpNumber(patch, s.partPatch) };
    case 'premajor':
      return {
        ...base,
        major: bumpNumber(major, s.partMajor),
        minor: 0,
        patch: 0,
        prerelease: pre([]),
      };
    case 'preminor':
      return { ...base, minor: bumpNumber(minor, s.partMinor), patch: 0, prerelease: pre([]) };
    case 'prepatch':
      return { ...base, patch: bumpNumber(patch, s.partPatch), prerelease: pre([]) };
    case 'prerelease':
      if (!hasPre) return { ...base, patch: bumpNumber(patch, s.partPatch), prerelease: pre([]) };
      return { ...base, prerelease: pre(prerelease) };
  }
}

// ---------------------------------------------------------------- ranges

export type Operator = '<' | '<=' | '>' | '>=' | '=';
/** `null` semver means "any version". */
export type Comparator = { operator: Operator; version: SemVer } | { operator: 'any' };

const ANY: Comparator = { operator: 'any' };

type PartialVersion = {
  major: number | null;
  minor: number | null;
  patch: number | null;
  prerelease: Identifier[];
};

const X = /^[xX*]$/;

function partialPart(text: string | undefined, part: string, original: string): number | null {
  if (text === undefined || X.test(text)) return null;
  if (!DIGITS.test(text)) throw rangeError(original);
  return numberPart(text, part, original);
}

function rangeError(part: string): ToolError {
  return new ToolError(s.notARange(part), { detail: s.rangeShape });
}

function parsePartial(input: string): PartialVersion {
  const { text } = stripPrefix(input);
  if (text === '') throw rangeError(input);
  const plus = text.indexOf('+');
  const noBuild = plus === -1 ? text : text.slice(0, plus);
  if (plus !== -1) identifiers(text.slice(plus + 1), s.partBuild);
  const dash = noBuild.indexOf('-');
  const core = dash === -1 ? noBuild : noBuild.slice(0, dash);
  const preText = dash === -1 ? null : noBuild.slice(dash + 1);
  const parts = core.split('.');
  if (parts.length > 3) throw rangeError(input);
  const major = partialPart(parts[0], s.partMajor, input);
  const minor = major === null ? null : partialPart(parts[1], s.partMinor, input);
  const patch = minor === null ? null : partialPart(parts[2], s.partPatch, input);
  // A prerelease belongs to a complete version, as in npm: 1.2-beta is not a range.
  if (preText !== null && patch === null) throw rangeError(input);
  const prerelease = preText === null ? [] : prereleaseIdentifiers(preText);
  return { major, minor, patch, prerelease };
}

function v(major: number, minor: number, patch: number, prerelease: Identifier[] = []): SemVer {
  return { major, minor, patch, prerelease, build: [] };
}

function next(value: number, part: string): number {
  return bumpNumber(value, part);
}

const ZERO_PRE: Identifier[] = [0];

function cmp(operator: Operator, version: SemVer): Comparator {
  return { operator, version };
}

/** The upper bound below which a partial version's x-range ends: 1.2 -> <1.3.0-0. */
function xRange(p: PartialVersion): Comparator[] {
  if (p.major === null) return [ANY];
  if (p.minor === null)
    return [cmp('>=', v(p.major, 0, 0)), cmp('<', v(next(p.major, s.partMajor), 0, 0, ZERO_PRE))];
  if (p.patch === null)
    return [
      cmp('>=', v(p.major, p.minor, 0)),
      cmp('<', v(p.major, next(p.minor, s.partMinor), 0, ZERO_PRE)),
    ];
  return [cmp('=', v(p.major, p.minor, p.patch, p.prerelease))];
}

function full(p: PartialVersion): SemVer {
  return v(p.major ?? 0, p.minor ?? 0, p.patch ?? 0, p.prerelease);
}

function tilde(p: PartialVersion): Comparator[] {
  if (p.major === null) return [ANY];
  if (p.minor === null) return xRange(p);
  return [cmp('>=', full(p)), cmp('<', v(p.major, next(p.minor, s.partMinor), 0, ZERO_PRE))];
}

function caret(p: PartialVersion): Comparator[] {
  if (p.major === null) return [ANY];
  if (p.minor === null) return xRange(p);
  const low = cmp('>=', full(p));
  if (p.major !== 0) return [low, cmp('<', v(next(p.major, s.partMajor), 0, 0, ZERO_PRE))];
  if (p.patch === null || p.minor !== 0)
    return [low, cmp('<', v(0, next(p.minor, s.partMinor), 0, ZERO_PRE))];
  return [low, cmp('<', v(0, 0, next(p.patch, s.partPatch), ZERO_PRE))];
}

function primitive(operator: Operator, p: PartialVersion): Comparator[] {
  if (operator === '=') return xRange(p);
  if (p.major === null) {
    // `>*` and `<*` match nothing; `>=*` and `<=*` match everything.
    return operator === '>' || operator === '<' ? [cmp('<', v(0, 0, 0, ZERO_PRE))] : [ANY];
  }
  if (p.minor !== null && p.patch !== null) return [cmp(operator, full(p))];
  const major = p.major;
  const minor = p.minor;
  switch (operator) {
    case '>':
      return [
        cmp(
          '>=',
          minor === null
            ? v(next(major, s.partMajor), 0, 0)
            : v(major, next(minor, s.partMinor), 0),
        ),
      ];
    case '>=':
      return [cmp('>=', v(major, minor ?? 0, 0))];
    case '<':
      return [cmp('<', v(major, minor ?? 0, 0, ZERO_PRE))];
    case '<=':
      return [
        cmp(
          '<',
          minor === null
            ? v(next(major, s.partMajor), 0, 0, ZERO_PRE)
            : v(major, next(minor, s.partMinor), 0, ZERO_PRE),
        ),
      ];
  }
}

function hyphen(fromText: string, toText: string): Comparator[] {
  const from = parsePartial(fromText);
  const to = parsePartial(toText);
  const low: Comparator[] = from.major === null ? [] : [cmp('>=', full(from))];
  let high: Comparator[];
  if (to.major === null) high = [];
  else if (to.minor === null) high = [cmp('<', v(next(to.major, s.partMajor), 0, 0, ZERO_PRE))];
  else if (to.patch === null)
    high = [cmp('<', v(to.major, next(to.minor, s.partMinor), 0, ZERO_PRE))];
  else high = [cmp('<=', full(to))];
  const all = [...low, ...high];
  return all.length ? all : [ANY];
}

const OPERATOR = /^(<=|>=|<|>|=|~>|~|\^)?\s*(.*)$/s;

function simple(token: string): Comparator[] {
  const match = OPERATOR.exec(token);
  const op = match?.[1] ?? '';
  const rest = match?.[2] ?? '';
  if (rest === '') throw rangeError(token);
  const p = parsePartial(rest);
  if (op === '~' || op === '~>') return tilde(p);
  if (op === '^') return caret(p);
  if (op === '') return xRange(p);
  return primitive(op as Operator, p);
}

/** Splits one alternative into tokens, joining an operator written apart from its version. */
function tokens(text: string): string[] {
  const words = text.split(/\s+/).filter(Boolean);
  const out: string[] = [];
  for (let i = 0; i < words.length; i++) {
    const word = words[i] as string;
    if (/^(<=|>=|<|>|=|~>|~|\^)$/.test(word)) {
      const following = words[i + 1];
      if (following === undefined) throw rangeError(word);
      out.push(word + following);
      i++;
    } else out.push(word);
  }
  return out;
}

export type RangeSet = Comparator[][];

export function parseRange(input: string): RangeSet {
  const text = input.trim();
  if (text === '') throw new ToolError(s.enterARange);
  if (text.length > MAX_RANGE_LENGTH) throw new ToolError(s.rangeTooLong(MAX_RANGE_LENGTH));
  return text.split('||').map((alternative) => {
    const part = alternative.trim();
    if (part === '') return [ANY];
    const hyphenMatch = /^(\S+)\s+-\s+(\S+)$/.exec(part);
    if (hyphenMatch) return hyphen(hyphenMatch[1] as string, hyphenMatch[2] as string);
    const comparators = tokens(part).flatMap(simple);
    const specific = comparators.filter((c) => c.operator !== 'any');
    return specific.length ? specific : [ANY];
  });
}

function test(c: Comparator, version: SemVer): boolean {
  if (c.operator === 'any') return true;
  const order = compare(version, c.version);
  switch (c.operator) {
    case '<':
      return order < 0;
    case '<=':
      return order <= 0;
    case '>':
      return order > 0;
    case '>=':
      return order >= 0;
    case '=':
      return order === 0;
  }
}

function testAlternative(set: Comparator[], version: SemVer): boolean {
  if (!set.every((c) => test(c, version))) return false;
  if (version.prerelease.length === 0) return true;
  // npm: a prerelease passes only if a comparator in this alternative names a prerelease of the
  // same major.minor.patch. The `-0` that ends an upper bound counts only on its own tuple.
  return set.some(
    (c) =>
      c.operator !== 'any' &&
      c.version.prerelease.length > 0 &&
      compareMain(c.version, version) === 0,
  );
}

export function satisfies(version: SemVer, range: RangeSet): boolean {
  return range.some((set) => testAlternative(set, version));
}

export function formatComparator(c: Comparator): string {
  if (c.operator === 'any') return '*';
  const op = c.operator === '=' ? '' : c.operator;
  return op + formatVersion(c.version);
}

export function formatRange(range: RangeSet): string[] {
  return range.map((set) => set.map(formatComparator).join(' '));
}
