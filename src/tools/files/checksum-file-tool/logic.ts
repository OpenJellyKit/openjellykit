import { ToolError } from '@/lib/errors';
import { formatBytes, formatNumber } from '@/lib/format';
import type { Readout, ReadoutSection, Tone } from '@/lib/readout';
import { ALGORITHMS, algorithmForLength, algorithmForTag, type AlgorithmId } from './algorithms';
import type { Options } from './options';
import { s } from './strings';

/** Most checksum lines a list may hold. */
export const MAX_ENTRIES = 100_000;
/** Rows shown in a result table; the downloadable report always has every one. */
export const MAX_TABLE_ROWS = 1_000;
/** Lines of a new list shown on the page; the download always has every one. */
export const MAX_PREVIEW_LINES = 2_000;

export type LineStyle = Options['style'];

/** One file to hash: where it sits (its name, or its path in a chosen folder) and how big it is. */
export type BatchFile = { path: string; size: number };

/**
 * Hashes the batch file at `index`. Resolves `null` when the file cannot be
 * read. `onBytes` reports bytes read so far and is awaited between chunks.
 */
export type HashFile = (
  index: number,
  algorithm: AlgorithmId,
  onBytes: (bytes: number) => void | Promise<void>,
) => Promise<string | null>;

/** Bytes hashed so far out of all that will be, and which file (from 1) is being read. */
export type OnProgress = (
  doneBytes: number,
  totalBytes: number,
  file: number,
  files: number,
) => void;

// ---------------------------------------------------------------------------
// Writing a list

/**
 * Writes one line the way the GNU and BSD checksum programs do. A name holding
 * a backslash or a line break cannot be written as it is, so, as those programs
 * do, the line starts with a backslash and the name is escaped (`\\`, `\n`,
 * `\r`), which their checkers undo.
 */
export function formatLine(
  hex: string,
  name: string,
  algorithm: AlgorithmId,
  style: LineStyle,
): string {
  const escape = /[\\\n\r]/.test(name);
  const written = escape
    ? name.replace(/\\/g, '\\\\').replace(/\n/g, '\\n').replace(/\r/g, '\\r')
    : name;
  const prefix = escape ? '\\' : '';
  return style === 'bsd'
    ? `${prefix}${ALGORITHMS[algorithm].tag} (${written}) = ${hex}`
    : `${prefix}${hex}  ${written}`;
}

/** The name lists of this algorithm conventionally have: SHA256SUMS, MD5SUMS… */
export function listFileName(algorithm: AlgorithmId): string {
  return ALGORITHMS[algorithm].listName;
}

export type CreatedList = {
  text: string;
  algorithm: AlgorithmId;
  files: number;
  bytes: number;
  /** Names written more than once: a checker cannot tell those files apart. */
  repeatedNames: string[];
};

/** Hashes every file of the batch, in order, and writes the list. */
export async function createList(
  files: readonly BatchFile[],
  algorithm: AlgorithmId,
  style: LineStyle,
  hash: HashFile,
  onProgress?: OnProgress,
  signal?: AbortSignal,
): Promise<CreatedList> {
  if (!files.length) throw new ToolError(s.addFilesFirst);
  const total = files.reduce((sum, file) => sum + file.size, 0);
  const lines: string[] = [];
  const seen = new Set<string>();
  const repeated = new Set<string>();
  let done = 0;
  for (const [index, file] of files.entries()) {
    signal?.throwIfAborted();
    onProgress?.(done, total, index + 1, files.length);
    const hex = await hash(index, algorithm, (bytes) =>
      onProgress?.(done + bytes, total, index + 1, files.length),
    );
    if (hex === null) throw new ToolError(s.couldNotRead(file.path), { detail: s.readAgain });
    done += file.size;
    lines.push(formatLine(hex, file.path, algorithm, style));
    const key = matchKey(file.path);
    if (seen.has(key)) repeated.add(file.path);
    seen.add(key);
  }
  signal?.throwIfAborted();
  onProgress?.(total, total, files.length, files.length);
  return {
    text: `${lines.join('\n')}\n`,
    algorithm,
    files: files.length,
    bytes: total,
    repeatedNames: [...repeated],
  };
}

// ---------------------------------------------------------------------------
// Reading a list

export type ListEntry = {
  /** Line number in the list, from 1. */
  line: number;
  /** The name as the list gives it, escapes undone. */
  name: string;
  /** Lower-case hex digest. */
  hex: string;
  algorithm: AlgorithmId;
};

export type ParsedList = {
  entries: ListEntry[];
  /** Numbers of the lines that are not checksum lines (blank and comment lines aside). */
  malformed: number[];
  /** Lines repeated word for word, dropped. */
  repeated: number;
  /** Names listed more than once with different checksums. At most one of those lines can match. */
  conflicting: string[];
  /** The list is wrapped in a PGP clear signature, which is not checked. */
  signed: boolean;
};

const HEX = /^[0-9a-fA-F]+$/;
const HEX_CHAR = /[0-9a-fA-F]/;
const TAG = /^([A-Za-z][A-Za-z0-9-]*) ?\(/;

function unescapeName(name: string): string | null {
  let out = '';
  for (let i = 0; i < name.length; i += 1) {
    const char = name[i];
    if (char !== '\\') {
      out += char;
      continue;
    }
    const next = name[i + 1];
    if (next === '\\') out += '\\';
    else if (next === 'n') out += '\n';
    else if (next === 'r') out += '\r';
    else return null;
    i += 1;
  }
  return out;
}

type Line = { name: string; hex: string; algorithm: AlgorithmId };

/** Reads one line in either format, or returns null when it is not a checksum line. */
export function parseLine(raw: string): Line | null {
  const escaped = raw.startsWith('\\');
  const body = escaped ? raw.slice(1) : raw;
  let name: string;
  let hex: string;
  let algorithm: AlgorithmId | null;

  const tagged = TAG.exec(body);
  if (tagged?.[1] && !HEX.test(tagged[1])) {
    // BSD style: `SHA256 (name) = hex`, or OpenSSL's `SHA2-256(name)= hex`.
    // The name may itself hold ") = ", so the digest is what follows the last one.
    algorithm = algorithmForTag(tagged[1]);
    const rest = body.slice(tagged[0].length);
    const spaced = rest.lastIndexOf(') = ');
    const tight = rest.lastIndexOf(')= ');
    if (!algorithm || (spaced < 0 && tight < 0)) return null;
    const close = Math.max(spaced, tight);
    name = rest.slice(0, close);
    hex = rest.slice(close + (close === spaced ? 4 : 3)).replace(/[ \t]+$/, '');
    if (!HEX.test(hex) || hex.length !== ALGORITHMS[algorithm].hexLength) return null;
  } else {
    // GNU style: `hex  name` (text mode) or `hex *name` (binary mode). A single
    // space with no mode marker, which some programs write, is read too.
    let end = 0;
    while (end < body.length && HEX_CHAR.test(body[end] ?? '')) end += 1;
    hex = body.slice(0, end);
    algorithm = algorithmForLength(hex.length);
    if (!algorithm || body[end] !== ' ') return null;
    const marker = body[end + 1];
    name = body.slice(end + (marker === ' ' || marker === '*' ? 2 : 1));
  }
  if (escaped) {
    const plain = unescapeName(name);
    if (plain === null) return null;
    name = plain;
  }
  if (!name) return null;
  return { name, hex: hex.toLowerCase(), algorithm };
}

/**
 * Reads a checksum list: GNU lines (`hex  name`, `hex *name`), BSD tagged lines
 * (`SHA256 (name) = hex`), or both mixed, with any line endings, a byte order
 * mark, comment lines and a PGP clear signature around it.
 */
export function parseList(text: string): ParsedList {
  const lines = text.replace(/^﻿/, '').split(/\r\n|\r|\n/);
  const entries: ListEntry[] = [];
  const malformed: number[] = [];
  const byName = new Map<string, string>();
  const conflicting = new Set<string>();
  let repeated = 0;
  let signed = false;
  let inHeader = false;
  let inSignature = false;

  for (const [index, original] of lines.entries()) {
    let raw = original;
    if (raw === '-----BEGIN PGP SIGNED MESSAGE-----') {
      signed = true;
      inHeader = true;
      continue;
    }
    if (inHeader) {
      if (!raw.trim()) inHeader = false;
      continue;
    }
    if (raw === '-----BEGIN PGP SIGNATURE-----') {
      inSignature = true;
      continue;
    }
    if (inSignature) {
      if (raw === '-----END PGP SIGNATURE-----') inSignature = false;
      continue;
    }
    if (signed && raw.startsWith('- ')) raw = raw.slice(2);
    if (!raw.trim() || raw.startsWith('#') || raw.startsWith(';')) continue;

    const line = parseLine(raw);
    if (!line) {
      malformed.push(index + 1);
      continue;
    }
    const key = `${line.algorithm}\u0000${matchKey(line.name)}`;
    const known = byName.get(key);
    if (known === line.hex) {
      repeated += 1;
      continue;
    }
    if (known !== undefined) conflicting.add(line.name);
    else byName.set(key, line.hex);
    if (entries.length >= MAX_ENTRIES) {
      throw new ToolError(s.tooManyEntries(formatNumber(MAX_ENTRIES, 0)));
    }
    entries.push({ line: index + 1, ...line });
  }
  if (!entries.length) {
    throw new ToolError(s.noChecksumLines, malformed.length ? { detail: s.notAList } : {});
  }
  return { entries, malformed, repeated, conflicting: [...conflicting], signed };
}

const LIST_NAME =
  /(^|[._-])((md5|sha1|sha256|sha384|sha512)sums?|checksums?)(\.txt|\.asc)?$|\.(md5|sha1|sha256|sha384|sha512)$/i;

/** Whether a file's name says it is a checksum list rather than a file to check. */
export function looksLikeList(name: string): boolean {
  return LIST_NAME.test(name);
}

// ---------------------------------------------------------------------------
// Matching list lines to files

/**
 * The form in which names are compared: Unicode-normalised (a Mac writes "é"
 * as two code points where most lists hold one), forward slashes, and no
 * leading `./` or `/`.
 */
export function matchKey(path: string): string {
  let key = path.normalize('NFC').replace(/\\/g, '/');
  for (;;) {
    if (key.startsWith('./')) key = key.slice(2);
    else if (key.startsWith('/')) key = key.slice(1);
    else return key;
  }
}

function lastSegment(key: string): string {
  return key.slice(key.lastIndexOf('/') + 1);
}

function push(map: Map<string, number[]>, key: string, value: number) {
  const list = map.get(key);
  if (!list) map.set(key, [value]);
  else if (list[list.length - 1] !== value) list.push(value);
}

function only(list: readonly number[] | undefined): number | undefined {
  return list?.length === 1 ? list[0] : undefined;
}

export type Matching = {
  /** For each entry, the batch file it names, or null when none is in the batch. */
  fileOf: (number | null)[];
  /** Batch files that no entry names. */
  unlisted: number[];
};

/**
 * Pairs list lines with batch files. A file is found by its full path first;
 * then by a path that ends with the listed one (a chosen folder adds its own
 * name in front); then by its name alone, when exactly one file and one listed
 * path share that name.
 */
export function matchFiles(entries: readonly ListEntry[], paths: readonly string[]): Matching {
  const exact = new Map<string, number[]>();
  const suffix = new Map<string, number[]>();
  const base = new Map<string, number[]>();
  paths.forEach((path, index) => {
    const key = matchKey(path);
    push(exact, key, index);
    for (let slash = key.indexOf('/'); slash >= 0; slash = key.indexOf('/', slash + 1)) {
      push(suffix, key.slice(slash + 1), index);
    }
    push(base, lastSegment(key), index);
  });
  const listedPaths = new Map<string, Set<string>>();
  for (const entry of entries) {
    const key = matchKey(entry.name);
    const name = lastSegment(key);
    const keys = listedPaths.get(name) ?? new Set<string>();
    keys.add(key);
    listedPaths.set(name, keys);
  }

  const used = new Set<number>();
  const fileOf = entries.map((entry) => {
    const key = matchKey(entry.name);
    const name = lastSegment(key);
    // Two batch files with the very path listed cannot be told apart: nothing is guessed.
    const sameName = exact.get(key);
    const found = sameName
      ? only(sameName)
      : (only(suffix.get(key)) ??
        (listedPaths.get(name)?.size === 1 ? only(base.get(name)) : undefined));
    if (found === undefined) return null;
    used.add(found);
    return found;
  });
  const unlisted = paths.map((_, index) => index).filter((index) => !used.has(index));
  return { fileOf, unlisted };
}

// ---------------------------------------------------------------------------
// Checking files against a list

export type Status = 'match' | 'changed' | 'unreadable' | 'missing' | 'unlisted';

export type CheckResult = {
  status: Status;
  /** The name in the list, or for an unlisted file its own path. */
  name: string;
  /** The batch file's path, when there is one. */
  path?: string;
  line?: number;
  algorithm?: AlgorithmId;
  expected?: string;
  actual?: string;
};

export type Verification = { results: CheckResult[]; counts: Record<Status, number> };

/**
 * Hashes each batch file that the list names, with the algorithm of each line
 * that names it, and compares. Files the list does not name are not read.
 */
export async function verifyList(
  list: ParsedList,
  files: readonly BatchFile[],
  hash: HashFile,
  onProgress?: OnProgress,
  signal?: AbortSignal,
): Promise<Verification> {
  if (!files.length) throw new ToolError(s.addFilesToCheck);
  const { fileOf, unlisted } = matchFiles(
    list.entries,
    files.map((file) => file.path),
  );

  // One read per file and algorithm, however many lines name it.
  const jobs: { file: number; algorithm: AlgorithmId; key: string }[] = [];
  const jobKeys = new Set<string>();
  list.entries.forEach((entry, index) => {
    const file = fileOf[index];
    if (file === null || file === undefined) return;
    const key = `${file}:${entry.algorithm}`;
    if (jobKeys.has(key)) return;
    jobKeys.add(key);
    jobs.push({ file, algorithm: entry.algorithm, key });
  });
  const sizeOf = (file: number) => files[file]?.size ?? 0;
  const total = jobs.reduce((sum, job) => sum + sizeOf(job.file), 0);
  const digests = new Map<string, string | null>();
  let done = 0;
  for (const [index, job] of jobs.entries()) {
    signal?.throwIfAborted();
    onProgress?.(done, total, index + 1, jobs.length);
    const hex = await hash(job.file, job.algorithm, (bytes) =>
      onProgress?.(done + bytes, total, index + 1, jobs.length),
    );
    digests.set(job.key, hex);
    done += sizeOf(job.file);
  }
  signal?.throwIfAborted();
  onProgress?.(total, total, jobs.length, jobs.length);

  const results: CheckResult[] = list.entries.map((entry, index): CheckResult => {
    const file = fileOf[index];
    const base = {
      name: entry.name,
      line: entry.line,
      algorithm: entry.algorithm,
      expected: entry.hex,
    };
    if (file === null || file === undefined) return { ...base, status: 'missing' };
    const actual = digests.get(`${file}:${entry.algorithm}`) ?? null;
    const path = files[file]?.path ?? entry.name;
    if (actual === null) return { ...base, path, status: 'unreadable' };
    return { ...base, path, actual, status: actual === entry.hex ? 'match' : 'changed' };
  });
  for (const index of unlisted) {
    const path = files[index]?.path ?? '';
    results.push({ status: 'unlisted', name: path, path });
  }
  const counts: Record<Status, number> = {
    match: 0,
    changed: 0,
    unreadable: 0,
    missing: 0,
    unlisted: 0,
  };
  for (const result of results) counts[result.status] += 1;
  return { results, counts };
}

// ---------------------------------------------------------------------------
// What the page shows

const STATUS_ORDER: Status[] = ['changed', 'unreadable', 'missing', 'unlisted', 'match'];

export function statusLabel(status: Status): string {
  return {
    match: s.statusMatch,
    changed: s.statusChanged,
    unreadable: s.statusUnreadable,
    missing: s.statusMissing,
    unlisted: s.statusUnlisted,
  }[status];
}

/** A name as it can be shown on one line: line breaks drawn as `\n`. */
function oneLine(name: string): string {
  return name.replace(/\r/g, '\\r').replace(/\n/g, '\\n');
}

export function verifyReadout(list: ParsedList, verification: Verification): Readout {
  const { counts } = verification;
  const listed = verification.results.length - counts.unlisted;
  let summary: { tone: Tone; text: string };
  if (counts.changed || counts.unreadable) {
    summary = {
      tone: 'danger',
      text: s.summaryFailed(counts.changed, counts.unreadable, listed),
    };
  } else if (counts.missing) {
    summary = { tone: 'warn', text: s.summaryMissing(counts.match, counts.missing) };
  } else if (counts.unlisted) {
    summary = { tone: 'warn', text: s.summaryUnlisted(counts.match, counts.unlisted) };
  } else {
    summary = { tone: 'ok', text: s.summaryAllMatch(counts.match) };
  }

  const sorted = [...verification.results].sort(
    (a, b) => STATUS_ORDER.indexOf(a.status) - STATUS_ORDER.indexOf(b.status),
  );
  const rows = sorted
    .slice(0, MAX_TABLE_ROWS)
    .map((result) => [
      statusLabel(result.status),
      oneLine(result.name),
      result.line === undefined ? '' : formatNumber(result.line, 0),
    ]);

  const sections: ReadoutSection[] = [
    {
      kind: 'stats',
      stats: [
        { label: s.statusMatch, value: formatNumber(counts.match, 0) },
        { label: s.statusChanged, value: formatNumber(counts.changed, 0) },
        { label: s.statusMissing, value: formatNumber(counts.missing, 0) },
        { label: s.statusUnlisted, value: formatNumber(counts.unlisted, 0) },
        ...(counts.unreadable
          ? [{ label: s.statusUnreadable, value: formatNumber(counts.unreadable, 0) }]
          : []),
      ],
    },
  ];
  if (list.conflicting.length) {
    sections.push({
      kind: 'note',
      tone: 'warn',
      text: s.conflicting(
        list.conflicting.length,
        list.conflicting.slice(0, 5).map(oneLine).join(', '),
      ),
    });
  }
  if (list.malformed.length) {
    const shown = list.malformed.slice(0, 10).map((line) => formatNumber(line, 0));
    sections.push({
      kind: 'note',
      tone: 'warn',
      text: s.malformedLines(list.malformed.length, shown.join(', ')),
    });
  }
  if (list.repeated) sections.push({ kind: 'note', tone: 'info', text: s.repeated(list.repeated) });
  if (list.signed) sections.push({ kind: 'note', tone: 'info', text: s.signatureNotChecked });
  sections.push({
    kind: 'table',
    title: s.resultsTitle,
    columns: [s.columnResult, s.columnName, s.columnLine],
    rows,
    numeric: [2],
  });
  if (sorted.length > MAX_TABLE_ROWS) {
    sections.push({
      kind: 'note',
      tone: 'info',
      text: s.tableTruncated(formatNumber(MAX_TABLE_ROWS, 0), formatNumber(sorted.length, 0)),
    });
  }
  return { summary, sections };
}

/**
 * The full result as text, one line per name in the form the checkers print
 * (`name: OK`), with the expected and actual digests under each changed file.
 */
export function verifyReport(verification: Verification): string {
  const lines = verification.results.map((result) => {
    const word = {
      match: s.reportMatch,
      changed: s.reportChanged,
      unreadable: s.reportUnreadable,
      missing: s.reportMissing,
      unlisted: s.reportUnlisted,
    }[result.status];
    const line = s.reportLine(oneLine(result.name), word);
    return result.status === 'changed' && result.expected && result.actual
      ? `${line}\n${s.reportDigests(result.expected, result.actual)}`
      : line;
  });
  return `${lines.join('\n')}\n`;
}

export function createReadout(created: CreatedList): Readout {
  const lines = created.text.split('\n');
  if (lines[lines.length - 1] === '') lines.pop();
  const sections: ReadoutSection[] = [
    {
      kind: 'stats',
      stats: [
        { label: s.statFiles, value: formatNumber(created.files, 0) },
        { label: s.statSize, value: formatBytes(created.bytes) },
        { label: s.statAlgorithm, value: ALGORITHMS[created.algorithm].label },
      ],
    },
  ];
  if (created.repeatedNames.length) {
    sections.push({
      kind: 'note',
      tone: 'warn',
      text: s.repeatedNames(
        created.repeatedNames.length,
        created.repeatedNames.slice(0, 5).map(oneLine).join(', '),
      ),
    });
  }
  sections.push({
    kind: 'code',
    title: listFileName(created.algorithm),
    text: lines.slice(0, MAX_PREVIEW_LINES).join('\n'),
  });
  if (lines.length > MAX_PREVIEW_LINES) {
    sections.push({
      kind: 'note',
      tone: 'info',
      text: s.previewTruncated(formatNumber(MAX_PREVIEW_LINES, 0), formatNumber(lines.length, 0)),
    });
  }
  return {
    summary: {
      tone: 'ok',
      text: s.createdSummary(
        created.files,
        formatBytes(created.bytes),
        ALGORITHMS[created.algorithm].label,
      ),
    },
    sections,
  };
}
