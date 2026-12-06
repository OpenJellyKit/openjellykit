import { ToolError } from '@/lib/errors';
import type { Readout, ReadoutSection } from '@/lib/readout';
import { code } from '@/lib/strings';
import { BIT_KEYS, type BitKey, type Inputs } from './options';
import { s } from './strings';

const SETUID = 0o4000;
const SETGID = 0o2000;
const STICKY = 0o1000;

export function modeOf(values: Pick<Inputs, BitKey>): number {
  return BIT_KEYS.reduce(
    (mode, key, index) => (values[key] ? mode | (1 << (11 - index)) : mode),
    0,
  );
}

export function bitsOf(mode: number): Record<BitKey, boolean> {
  const bits = {} as Record<BitKey, boolean>;
  BIT_KEYS.forEach((key, index) => {
    bits[key] = (mode & (1 << (11 - index))) !== 0;
  });
  return bits;
}

/** 755, or 4755 when a special bit is set. */
export function toOctal(mode: number): string {
  return mode > 0o777 ? mode.toString(8).padStart(4, '0') : mode.toString(8).padStart(3, '0');
}

function triad(mode: number, shift: number, special: boolean, set: string, unset: string): string {
  const bits = (mode >> shift) & 7;
  const x = bits & 1;
  const exec = special ? (x ? set : unset) : x ? 'x' : '-';
  return `${bits & 4 ? 'r' : '-'}${bits & 2 ? 'w' : '-'}${exec}`;
}

/** The nine characters of ls -l: rwxr-xr-x, with s, S, t and T for the special bits. */
export function toSymbolic(mode: number): string {
  return (
    triad(mode, 6, (mode & SETUID) !== 0, 's', 'S') +
    triad(mode, 3, (mode & SETGID) !== 0, 's', 'S') +
    triad(mode, 0, (mode & STICKY) !== 0, 't', 'T')
  );
}

/** The absolute chmod expression: u=rwx,g=rx,o=rx. */
export function toChmodExpression(mode: number): string {
  const part = (who: string, shift: number, special: number, letter: string) => {
    const bits = (mode >> shift) & 7;
    const perms = `${bits & 4 ? 'r' : ''}${bits & 2 ? 'w' : ''}${bits & 1 ? 'x' : ''}`;
    return `${who}=${perms}${mode & special ? letter : ''}`;
  };
  return [part('u', 6, SETUID, 's'), part('g', 3, SETGID, 's'), part('o', 0, STICKY, 't')].join(
    ',',
  );
}

const LISTING = /^[-dlbcpsD]?([r-][w-][xsS-])([r-][w-][xsS-])([r-][w-][xtT-])$/;
const WHO_BITS: Record<string, number> = { u: 0o4700, g: 0o2070, o: 0o1007 };

function fromListing(match: RegExpExecArray): number {
  let mode = 0;
  [match[1], match[2], match[3]].forEach((group = '', index) => {
    const shift = 6 - index * 3;
    if (group[0] === 'r') mode |= 4 << shift;
    if (group[1] === 'w') mode |= 2 << shift;
    const exec = group[2] ?? '-';
    if ('xst'.includes(exec)) mode |= 1 << shift;
    if ('sStT'.includes(exec)) mode |= [SETUID, SETGID, STICKY][index] ?? 0;
  });
  return mode;
}

function applyExpression(text: string, current: number): number | null {
  let mode = current;
  for (const clause of text.split(',')) {
    const match = /^([ugoa]*)((?:[-+=][rwxXst]*)+)$/.exec(clause);
    if (!match) return null;
    const who = match[1] ?? '';
    const mask =
      who === '' || who.includes('a')
        ? 0o7777
        : [...who].reduce((sum, letter) => sum | (WHO_BITS[letter] ?? 0), 0);
    for (const action of (match[2] ?? '').match(/[-+=][rwxXst]*/g) ?? []) {
      const op = action[0];
      let bits = 0;
      for (const letter of action.slice(1)) {
        if (letter === 'r') bits |= 0o444;
        else if (letter === 'w') bits |= 0o222;
        else if (letter === 'x') bits |= 0o111;
        else if (letter === 'X') bits |= mode & 0o111 ? 0o111 : 0;
        else if (letter === 's') bits |= SETUID | SETGID;
        else if (letter === 't') bits |= STICKY;
      }
      bits &= mask;
      if (op === '+') mode |= bits;
      else if (op === '-') mode &= ~bits;
      else mode = (mode & ~mask) | bits;
    }
  }
  return mode & 0o7777;
}

/**
 * Reads a mode written as octal (755, 0644, 4755), as ls -l prints it
 * (-rwxr-xr-x, drwxrwsr-t) or as a chmod expression applied to `current`
 * (u+x, go-w, a=r,u+w). An expression with no u, g or o applies to everyone.
 */
export function parseMode(text: string, current = 0): number {
  const value = text.trim();
  if (value === '') throw new ToolError(s.emptyMode);
  if (/^[0-7]{1,4}$/.test(value)) return Number.parseInt(value, 8);
  const listing = LISTING.exec(value);
  if (listing) return fromListing(listing);
  const applied = applyExpression(value, current);
  if (applied === null) throw new ToolError(s.notAMode(value));
  return applied;
}

export function parseUmask(text: string): number {
  const value = text.trim();
  if (!/^[0-7]{1,4}$/.test(value)) throw new ToolError(s.notAUmask(value));
  return Number.parseInt(value, 8) & 0o777;
}

export function applyUmask(umask: number): { file: number; directory: number } {
  return { file: 0o666 & ~umask, directory: 0o777 & ~umask };
}

export function chmodReadout(inputs: Inputs): Readout {
  const mode = modeOf(inputs);
  const umask = parseUmask(inputs.umask);
  const octal = toOctal(mode);
  const symbolic = toSymbolic(mode);
  const created = applyUmask(umask);
  const yesNo = (bit: number) => (mode & bit ? s.yes : s.no);
  const sections: ReadoutSection[] = [
    {
      kind: 'stats',
      stats: [
        { label: s.octal, value: octal },
        { label: s.symbolic, value: symbolic },
      ],
    },
    {
      kind: 'rows',
      title: s.commands,
      rows: [
        { label: s.numericCommand, value: code`chmod ${octal} file`, mono: true, copy: true },
        {
          label: s.symbolicCommand,
          value: code`chmod ${toChmodExpression(mode)} file`,
          mono: true,
          copy: true,
        },
        { label: s.listing, value: `-${symbolic}`, mono: true, copy: true },
      ],
    },
    {
      kind: 'table',
      title: s.breakdown,
      columns: [s.who, s.read, s.write, s.execute],
      rows: [
        [s.owner, yesNo(0o400), yesNo(0o200), yesNo(0o100)],
        [s.group, yesNo(0o40), yesNo(0o20), yesNo(0o10)],
        [s.others, yesNo(0o4), yesNo(0o2), yesNo(0o1)],
      ],
    },
    {
      kind: 'rows',
      title: s.withUmask(umask.toString(8).padStart(3, '0')),
      rows: [
        {
          label: s.newFiles,
          value: `${toOctal(created.file)}  -${toSymbolic(created.file)}`,
          mono: true,
        },
        {
          label: s.newDirectories,
          value: `${toOctal(created.directory)}  d${toSymbolic(created.directory)}`,
          mono: true,
        },
        {
          label: s.umaskForThis,
          value: (0o777 & ~mode).toString(8).padStart(3, '0'),
          mono: true,
          copy: true,
        },
      ],
    },
  ];
  if (mode & 0o2) sections.push({ kind: 'note', tone: 'warn', text: s.worldWritable });
  if (mode & (SETUID | SETGID)) sections.push({ kind: 'note', tone: 'info', text: s.setuidNote });
  if (/[ST]/.test(symbolic)) sections.push({ kind: 'note', tone: 'info', text: s.capitalNote });
  return { summary: { tone: 'neutral', text: s.summary(octal, symbolic) }, sections };
}
