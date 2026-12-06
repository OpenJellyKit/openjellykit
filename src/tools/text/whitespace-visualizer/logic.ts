import { formatNumber } from '@/lib/format';
import type { Readout, ReadoutSection, ReadoutSegment } from '@/lib/readout';
import { code } from '@/lib/strings';
import type { Options } from './options';
import { s } from './strings';

/**
 * How a character is treated. `space` becomes a plain space when cleaning,
 * `strip` is removed, `break` becomes a line feed, `keep` stays as it is.
 */
type Kind = 'tab' | 'space' | 'strip' | 'break' | 'keep';

type NameKey = { [K in keyof typeof s]: K extends `n${string}` ? K : never }[keyof typeof s];

type Info = { name: NameKey; abbr: string; kind: Kind; bidi?: boolean };

function info(name: NameKey, abbr: string, kind: Kind, bidi?: boolean): Info {
  return bidi ? { name, abbr, kind, bidi } : { name, abbr, kind };
}

/** Single characters worth showing, by code point. Ranges are handled in `describe`. */
const KNOWN = new Map<number, Info>([
  [0x09, info('nTab', '→', 'tab')],
  [0x85, info('nNextLine', 'NEL', 'break')],
  [0xa0, info('nNbsp', 'NBSP', 'space')],
  [0xad, info('nSoftHyphen', 'SHY', 'strip')],
  [0x034f, info('nCgj', 'CGJ', 'strip')],
  [0x061c, info('nAlm', 'ALM', 'strip', true)],
  [0x115f, info('nHangulFiller', 'HF', 'strip')],
  [0x1160, info('nHangulFiller', 'HF', 'strip')],
  [0x1680, info('nOgham', 'OGHAM', 'space')],
  [0x180e, info('nMvs', 'MVS', 'strip')],
  [0x2000, info('nEnQuad', 'NQSP', 'space')],
  [0x2001, info('nEmQuad', 'MQSP', 'space')],
  [0x2002, info('nEnSpace', 'ENSP', 'space')],
  [0x2003, info('nEmSpace', 'EMSP', 'space')],
  [0x2004, info('nThreePerEm', '3/MSP', 'space')],
  [0x2005, info('nFourPerEm', '4/MSP', 'space')],
  [0x2006, info('nSixPerEm', '6/MSP', 'space')],
  [0x2007, info('nFigure', 'FSP', 'space')],
  [0x2008, info('nPunctuation', 'PSP', 'space')],
  [0x2009, info('nThin', 'THSP', 'space')],
  [0x200a, info('nHair', 'HSP', 'space')],
  [0x200b, info('nZwsp', 'ZWSP', 'strip')],
  [0x200c, info('nZwnj', 'ZWNJ', 'strip')],
  [0x200d, info('nZwj', 'ZWJ', 'strip')],
  [0x200e, info('nLrm', 'LRM', 'strip', true)],
  [0x200f, info('nRlm', 'RLM', 'strip', true)],
  [0x2028, info('nLineSeparator', 'LSEP', 'break')],
  [0x2029, info('nParagraphSeparator', 'PSEP', 'break')],
  [0x202a, info('nEmbedding', 'LRE', 'strip', true)],
  [0x202b, info('nEmbedding', 'RLE', 'strip', true)],
  [0x202c, info('nEmbedding', 'PDF', 'strip', true)],
  [0x202d, info('nEmbedding', 'LRO', 'strip', true)],
  [0x202e, info('nEmbedding', 'RLO', 'strip', true)],
  [0x202f, info('nNarrowNbsp', 'NNBSP', 'space')],
  [0x205f, info('nMediumMath', 'MMSP', 'space')],
  [0x2060, info('nWordJoiner', 'WJ', 'strip')],
  [0x2061, info('nInvisibleOperator', 'FA', 'strip')],
  [0x2062, info('nInvisibleOperator', 'IT', 'strip')],
  [0x2063, info('nInvisibleOperator', 'IS', 'strip')],
  [0x2064, info('nInvisibleOperator', 'IP', 'strip')],
  [0x2066, info('nIsolate', 'LRI', 'strip', true)],
  [0x2067, info('nIsolate', 'RLI', 'strip', true)],
  [0x2068, info('nIsolate', 'FSI', 'strip', true)],
  [0x2069, info('nIsolate', 'PDI', 'strip', true)],
  [0x2800, info('nBrailleBlank', 'BRAILLE', 'space')],
  [0x3000, info('nIdeographic', 'IDSP', 'space')],
  [0x3164, info('nHangulFiller', 'HF', 'strip')],
  [0xfeff, info('nBom', 'BOM', 'strip')],
  [0xffa0, info('nHangulFiller', 'HF', 'strip')],
  [0xfffd, info('nReplacement', '�', 'keep')],
]);

export function codePointLabel(cp: number): string {
  return code`U+${cp.toString(16).toUpperCase().padStart(4, '0')}`;
}

function describe(cp: number): Info | undefined {
  const known = KNOWN.get(cp);
  if (known) return known;
  if (cp < 0x20 || (cp >= 0x7f && cp < 0xa0)) return info('nControl', codePointLabel(cp), 'strip');
  if ((cp >= 0xfe00 && cp <= 0xfe0f) || (cp >= 0xe0100 && cp <= 0xe01ef)) {
    const index = cp <= 0xfe0f ? cp - 0xfe00 + 1 : cp - 0xe0100 + 17;
    return info('nVariation', code`VS${index}`, 'strip');
  }
  if (cp >= 0xe0000 && cp <= 0xe007f) return info('nTag', 'TAG', 'strip');
  return undefined;
}

const PICTOGRAPHIC = /\p{Extended_Pictographic}/u;
const EMOJI = /\p{Emoji}/u;
const BLACK_FLAG = 0x1f3f4;
const CANCEL_TAG = 0xe007f;

function isPictographic(cp: number | undefined): boolean {
  return cp !== undefined && PICTOGRAPHIC.test(String.fromCodePoint(cp));
}

function isModifier(cp: number | undefined): boolean {
  return cp !== undefined && cp >= 0x1f3fb && cp <= 0x1f3ff;
}

/** Marks the joiners, selectors and tags that are part of a well-formed emoji sequence. */
function emojiParts(cps: number[]): Uint8Array {
  const part = new Uint8Array(cps.length);
  for (let i = 0; i < cps.length; i++) {
    const cp = cps[i]!;
    const prev = cps[i - 1];
    if (cp === 0xfe0f || cp === 0xfe0e) {
      if (prev !== undefined && EMOJI.test(String.fromCodePoint(prev))) part[i] = 1;
    } else if (cp === 0x200d) {
      const before = isPictographic(prev) || isModifier(prev) || prev === 0xfe0f || part[i - 1];
      if (before && isPictographic(cps[i + 1])) part[i] = 1;
    } else if (cp === BLACK_FLAG) {
      // Subdivision flags (England, Scotland, Wales) are a black flag, tags, then a cancel tag.
      let j = i + 1;
      while (j < cps.length && cps[j]! >= 0xe0020 && cps[j]! <= 0xe007e) j++;
      if (j > i + 1 && cps[j] === CANCEL_TAG) {
        part.fill(1, i + 1, j + 1);
        i = j;
      }
    }
  }
  return part;
}

/** Decodes a text file's bytes, keeping a byte order mark so it can be reported. */
export function decodeTextFile(bytes: Uint8Array): string {
  const encoding =
    bytes[0] === 0xff && bytes[1] === 0xfe
      ? 'utf-16le'
      : bytes[0] === 0xfe && bytes[1] === 0xff
        ? 'utf-16be'
        : 'utf-8';
  return new TextDecoder(encoding, { ignoreBOM: true }).decode(bytes);
}

/** The marked view stops here; counting and cleaning go on to the end. */
export const PREVIEW_LIMIT = 10_000;

const SPACE_MARK = '·';
const LINE_BREAKS = new Set([0x0a, 0x0d, 0x85, 0x2028, 0x2029]);

const GROUP_RANGES: Partial<Record<NameKey, string>> = {
  nTag: code`U+E0000–U+E007F`,
  nVariation: code`U+FE00–U+FE0F, U+E0100–U+E01EF`,
};

function markerFor(found: Info): string {
  return [...found.abbr].length > 1 ? `‹${found.abbr}›` : found.abbr;
}
const LF_MARK = '↵';

type Row = { info: Info; cp: number; count: number; line: number; column: number };

export type Analysis = {
  rows: Row[];
  unusual: number;
  tabs: number;
  emojiParts: number;
  lines: number;
  trailingLines: number;
  endings: { lf: number; crlf: number; cr: number };
  bidi: boolean;
  replacement: boolean;
  hiddenText: string;
  segments: ReadoutSegment[];
  previewed: number;
  total: number;
  cleaned: string;
};

/** One pass over the text: what is in it, a marked preview and a cleaned copy. */
export function analyse(text: string, options: Options): Analysis {
  const cps = Array.from(text, (char) => char.codePointAt(0)!);
  const parts = emojiParts(cps);
  const rows = new Map<string, Row>();
  const segments: ReadoutSegment[] = [];
  const cleanedLines: string[] = [];
  const hidden: string[] = [];
  let hiddenRun = '';
  let plain = '';
  let cleanLine = '';
  let line = 1;
  let column = 0;
  let unusual = 0;
  let tabs = 0;
  let emojiCount = 0;
  let trailingLines = 0;
  let bidi = false;
  let replacement = false;
  const endings = { lf: 0, crlf: 0, cr: 0 };

  // Just after the last character on the current line that is not a space or tab.
  let trailingFrom = 0;
  // The run of spaces and tabs most recently looked at, so each run is scanned once.
  let runEnd = -1;
  let runTrailing = false;

  const preview = (index: number) => index < PREVIEW_LIMIT;
  const flush = () => {
    if (plain) segments.push({ text: plain });
    plain = '';
  };
  const mark = (index: number, marker: string) => {
    if (!preview(index)) return;
    flush();
    segments.push({ text: marker, tone: 'hit' });
  };
  const endHiddenRun = () => {
    if (hiddenRun) hidden.push(hiddenRun);
    hiddenRun = '';
  };
  /** Closes the line whose break starts at `breakAt`; the next line starts at `next`. */
  const endLine = (breakAt: number, next: number, ending = '\n') => {
    if (trailingFrom < breakAt) trailingLines += 1;
    const kept = options.trimTrailing ? cleanLine.replace(/[ \t]+$/u, '') : cleanLine;
    // CR and CRLF are kept as they were: the cleaned copy changes only what it says it changes.
    cleanedLines.push(kept + ending);
    cleanLine = '';
    line += 1;
    column = 0;
    trailingFrom = next;
  };
  const isTrailing = (index: number): boolean => {
    if (index >= runEnd) {
      let j = index;
      while (j < cps.length && (cps[j] === 0x20 || cps[j] === 0x09)) j++;
      runEnd = j;
      const after = cps[j];
      runTrailing = after === undefined || LINE_BREAKS.has(after);
    }
    return runTrailing;
  };

  for (let i = 0; i < cps.length; i++) {
    const cp = cps[i]!;
    const char = String.fromCodePoint(cp);
    column += 1;

    if (cp === 0x0a) {
      endings.lf += 1;
      endHiddenRun();
      mark(i, LF_MARK);
      if (preview(i)) plain += '\n';
      endLine(i, i + 1);
      continue;
    }
    if (cp === 0x0d) {
      const crlf = cps[i + 1] === 0x0a;
      if (crlf) endings.crlf += 1;
      else endings.cr += 1;
      endHiddenRun();
      mark(i, crlf ? '␍↵' : '␍');
      if (preview(i)) plain += '\n';
      endLine(i, crlf ? i + 2 : i + 1, crlf ? '\r\n' : '\r');
      if (crlf) i += 1;
      continue;
    }
    if (cp === 0x20) {
      if (options.markSpaces || (preview(i) && isTrailing(i))) mark(i, SPACE_MARK);
      else if (preview(i)) plain += ' ';
      cleanLine += ' ';
      continue;
    }
    if (cp !== 0x09 && !LINE_BREAKS.has(cp)) trailingFrom = i + 1;

    const found = describe(cp);
    if (!found) {
      endHiddenRun();
      if (preview(i)) plain += char;
      cleanLine += char;
      continue;
    }

    if (parts[i]) {
      emojiCount += 1;
      if (preview(i)) plain += char;
      cleanLine += char;
      continue;
    }

    const key = GROUP_RANGES[found.name] ? found.name : String(cp);
    const row = rows.get(key);
    if (row) row.count += 1;
    else rows.set(key, { info: found, cp, count: 1, line, column });

    if (found.kind === 'tab') {
      tabs += 1;
      mark(i, found.abbr);
      if (preview(i)) plain += '\t';
      cleanLine += '\t';
      continue;
    }

    unusual += 1;
    if (found.bidi) bidi = true;
    if (cp === 0xfffd) replacement = true;
    if (found.name === 'nTag' && cp >= 0xe0020 && cp <= 0xe007e) {
      hiddenRun += String.fromCharCode(cp - 0xe0000);
    } else {
      endHiddenRun();
    }
    mark(i, markerFor(found));

    switch (found.kind) {
      case 'space':
        cleanLine += options.normalizeSpaces ? ' ' : char;
        break;
      case 'break':
        if (preview(i)) plain += '\n';
        endLine(i, i + 1);
        break;
      case 'keep':
        cleanLine += char;
        break;
      default:
        break;
    }
  }
  endHiddenRun();
  flush();
  // The last line has no break after it, so it is closed here.
  if (trailingFrom < cps.length) trailingLines += 1;
  const lastLine = options.trimTrailing ? cleanLine.replace(/[ \t]+$/u, '') : cleanLine;
  cleanedLines.push(lastLine);

  return {
    rows: [...rows.values()],
    unusual,
    tabs,
    emojiParts: emojiCount,
    lines: line,
    trailingLines,
    endings,
    bidi,
    replacement,
    hiddenText: hidden.join('\n'),
    segments,
    previewed: Math.min(cps.length, PREVIEW_LIMIT),
    total: cps.length,
    cleaned: cleanedLines.join(''),
  };
}

/** The cleaned copy alone: what the strip produces. */
export function cleanText(text: string, options: Options): string {
  return analyse(text, options).cleaned;
}

export function inspect(text: string, options: Options): Readout {
  const a = analyse(text, options);
  const sections: ReadoutSection[] = [
    {
      kind: 'stats',
      stats: [
        { label: s.unusual, value: formatNumber(a.unusual, 0) },
        { label: s.tabs, value: formatNumber(a.tabs, 0) },
        { label: s.trailingLines, value: formatNumber(a.trailingLines, 0) },
        { label: s.lines, value: formatNumber(a.lines, 0) },
      ],
    },
  ];

  if (a.rows.length > 0 || a.emojiParts > 0) {
    const rows = a.rows.map((row) => [
      s[row.info.name],
      GROUP_RANGES[row.info.name] ?? codePointLabel(row.cp),
      markerFor(row.info),
      formatNumber(row.count, 0),
      s.lineColumn(row.line, row.column),
    ]);
    if (a.emojiParts > 0) rows.push([s.emojiParts, '', '', formatNumber(a.emojiParts, 0), '']);
    sections.push({
      kind: 'table',
      title: s.characters,
      columns: [s.colCharacter, s.colCodePoint, s.colShownAs, s.colCount, s.colFirstAt],
      rows,
      numeric: [3],
    });
  }

  const { lf, crlf, cr } = a.endings;
  if (lf + crlf + cr > 0) {
    const kinds = [lf, crlf, cr].filter((n) => n > 0).length;
    sections.push({
      kind: 'rows',
      title: s.lineEndings,
      rows: [
        { label: s.lf, value: formatNumber(lf, 0), mono: true },
        { label: s.crlf, value: formatNumber(crlf, 0), mono: true },
        { label: s.cr, value: formatNumber(cr, 0), mono: true },
      ],
    });
    if (kinds > 1) sections.push({ kind: 'note', tone: 'warn', text: s.mixedEndings });
  }

  if (a.hiddenText) {
    sections.push({ kind: 'note', tone: 'danger', text: s.hiddenTextNote });
    sections.push({ kind: 'code', title: s.hiddenText, text: a.hiddenText, wrap: true });
  }
  if (a.bidi) sections.push({ kind: 'note', tone: 'warn', text: s.bidiNote });
  if (a.replacement) sections.push({ kind: 'note', tone: 'warn', text: s.replacementNote });

  sections.push({ kind: 'segments', title: s.marked, segments: a.segments, mono: true });
  if (a.previewed < a.total) {
    sections.push({ kind: 'note', tone: 'info', text: s.previewCut(a.previewed, a.total) });
  }

  if (a.cleaned !== text) {
    sections.push({ kind: 'note', tone: 'info', text: s.cleanedNote });
    sections.push({ kind: 'code', title: s.cleaned, text: a.cleaned, wrap: true });
  } else {
    sections.push({ kind: 'note', tone: 'ok', text: s.cleanSame });
  }

  return {
    summary:
      a.unusual > 0
        ? { tone: 'warn', text: s.foundSome(a.unusual) }
        : { tone: 'ok', text: s.foundNone },
    sections,
  };
}
