import { uniqueHeaders } from '@/engines/csv';
import { findColumn } from '@/engines/csv-grid';
import { normalizeCell } from '@/engines/csv-key';
import {
  DELIMITER_CHARS,
  detectDelimiter,
  writeTable,
  type DelimiterName,
} from '@/engines/csv-table';
import { abortError, ToolError } from '@/lib/errors';
import { baseName, extensionOf, uniqueNames } from '@/lib/files';
import type { SplitOptions } from './options';
import { s } from './strings';

export type { SplitOptions };

/** More files than this is almost always a wrong setting, and a zip nobody wants to open. */
export const MAX_PARTS = 1000;

/** How much of the file is parsed at a time, so a large file never blocks the page for long. */
export const CHUNK_BYTES = 1024 * 1024;

const HEAD_BYTES = 64 * 1024;

export type Part = { name: string; rows: number; chunks: string[] };

type Bucket = { label: string; rows: number; chunks: string[]; pending: string[][] };

/** `\r` alone is the line end of old Mac spreadsheet exports. */
export type Newline = '\n' | '\r\n' | '\r';

/** A cell value made safe as part of a file name on every system. */
export function safeFilePart(value: string): string {
  const cleaned = value
    .trim()
    .replace(/[\u0000-\u001f\u007f/\\:*?"<>|]+/g, '_')
    .replace(/^\.+/, '_');
  const chars = Array.from(cleaned);
  return chars.length > 60 ? chars.slice(0, 60).join('') : cleaned;
}

/**
 * Collects parsed rows into parts. Rows arrive in batches as the file is read; each batch is
 * written out as CSV text straight away, so memory holds the output text rather than the cells.
 */
export class Splitter {
  private header: string[] | null = null;
  private seenFirst = false;
  private column = -1;
  private readonly buckets: Bucket[] = [];
  private readonly byValue = new Map<string, Bucket>();
  private current: Bucket | null = null;
  total = 0;

  constructor(
    private readonly options: SplitOptions,
    private readonly delimiter: DelimiterName,
    private readonly newline: Newline,
  ) {}

  private write(rows: readonly string[][]): string {
    if (this.newline !== '\r') {
      return writeTable(rows, { delimiter: this.delimiter, newline: this.newline });
    }
    // The table writer joins rows with \n or \r\n only; one row at a time has no line end in it.
    return rows.map((row) => writeTable([row], { delimiter: this.delimiter })).join('\r');
  }

  push(rows: readonly string[][]): void {
    for (const row of rows) {
      if (!this.seenFirst) {
        this.seenFirst = true;
        if (row[0] !== undefined) row[0] = row[0].replace(/^﻿/, '');
        this.start(row);
        if (this.options.header) {
          this.header = row;
          continue;
        }
      }
      this.total += 1;
      this.bucketFor(row).pending.push(row);
    }
    this.flush();
  }

  private start(first: readonly string[]): void {
    if (this.options.mode !== 'column') return;
    const names = this.options.header
      ? uniqueHeaders([...first])
      : uniqueHeaders(first.map(() => ''));
    this.column = findColumn(this.options.column, names);
  }

  private open(label: string): Bucket {
    if (this.buckets.length >= MAX_PARTS) throw new ToolError(s.tooManyParts(MAX_PARTS));
    const bucket: Bucket = { label, rows: 0, chunks: [], pending: [] };
    this.buckets.push(bucket);
    return bucket;
  }

  private bucketFor(row: readonly string[]): Bucket {
    if (this.options.mode === 'column') {
      const raw = row[this.column] ?? '';
      const key = normalizeCell(raw, { caseSensitive: true, trim: true });
      let bucket = this.byValue.get(key);
      if (!bucket) {
        bucket = this.open(safeFilePart(raw) || s.blankName);
        this.byValue.set(key, bucket);
      }
      bucket.rows += 1;
      return bucket;
    }
    const size = Math.max(1, Math.floor(this.options.rows));
    if (!this.current || this.current.rows >= size) this.current = this.open('');
    this.current.rows += 1;
    return this.current;
  }

  private flush(): void {
    for (const bucket of this.buckets) {
      if (bucket.pending.length === 0) continue;
      bucket.chunks.push(this.write(bucket.pending) + this.newline);
      bucket.pending = [];
    }
  }

  /** The finished parts, named after the source file. Throws when there were no data rows. */
  finish(sourceName: string): Part[] {
    this.flush();
    if (this.total === 0) throw new ToolError(s.noRows);
    const stem = baseName(sourceName) || 'table';
    const extension = ['csv', 'tsv', 'txt'].includes(extensionOf(sourceName))
      ? extensionOf(sourceName)
      : this.delimiter === 'tab'
        ? 'tsv'
        : 'csv';
    const digits = Math.max(3, String(this.buckets.length).length);
    const names = uniqueNames(
      this.buckets.map((bucket, index) =>
        this.options.mode === 'column'
          ? `${stem}-${bucket.label}.${extension}`
          : `${stem}-part-${String(index + 1).padStart(digits, '0')}.${extension}`,
      ),
    );
    const headerLine = this.header ? this.write([this.header]) + this.newline : null;
    return this.buckets.map((bucket, index) => ({
      name: names[index] ?? '',
      rows: bucket.rows,
      chunks: headerLine === null ? bucket.chunks : [headerLine, ...bucket.chunks],
    }));
  }
}

/** The delimiter and line ending to read and write with, from the start of the file. */
export function sniff(
  head: string,
  choice: SplitOptions['delimiter'],
): {
  delimiter: DelimiterName;
  newline: Newline;
} {
  const firstBreak = head.search(/\r\n|\n|\r/);
  return {
    delimiter: choice === 'auto' ? detectDelimiter(head) : choice,
    newline:
      firstBreak < 0 || head[firstBreak] === '\n'
        ? '\n'
        : head.startsWith('\r\n', firstBreak)
          ? '\r\n'
          : '\r',
  };
}

export type SplitContext = {
  signal?: AbortSignal;
  /** Fraction of the input read so far. */
  onProgress?: (fraction: number) => void;
  /** Smaller chunks in tests, to cross chunk boundaries often. */
  chunkSize?: number;
};

/**
 * Splits a CSV file (or text) into parts, reading it a chunk at a time so that a large file is
 * never parsed in one go.
 */
export async function splitCsv(
  source: File | string,
  sourceName: string,
  options: SplitOptions,
  context: SplitContext = {},
): Promise<Part[]> {
  const { default: Papa } = await import('papaparse');
  context.signal?.throwIfAborted();
  const head =
    typeof source === 'string'
      ? source.slice(0, HEAD_BYTES)
      : await source.slice(0, HEAD_BYTES).text();
  const { delimiter, newline } = sniff(head, options.delimiter);
  const splitter = new Splitter(options, delimiter, newline);
  const size = typeof source === 'string' ? source.length : source.size;
  const chunkSize = context.chunkSize ?? CHUNK_BYTES;
  let read = 0;

  await new Promise<void>((resolve, reject) => {
    let failed = false;
    const fail = (error: unknown, parser?: Papa.Parser) => {
      failed = true;
      parser?.abort();
      reject(error);
    };
    const config: Papa.ParseLocalConfig<string[], Papa.LocalFile> = {
      delimiter: DELIMITER_CHARS[delimiter],
      newline,
      skipEmptyLines: true,
      header: false,
      chunkSize,
      chunk: (results, parser) => {
        if (failed) return;
        if (context.signal?.aborted) return fail(abortError(), parser);
        const quotes = results.errors.find((error) => error.code === 'MissingQuotes');
        if (quotes) {
          const row = typeof quotes.row === 'number' ? quotes.row : 0;
          return fail(new ToolError(s.quotingProblem(splitter.total + row + 1)), parser);
        }
        try {
          splitter.push(results.data);
        } catch (error) {
          return fail(error, parser);
        }
        read = Math.min(size, read + chunkSize);
        context.onProgress?.(size > 0 ? read / size : 1);
      },
      complete: () => {
        if (!failed) resolve();
      },
      error: (error: Error) => fail(error),
    };
    // The library streams a string in chunks exactly as it streams a file (the tests rely on it),
    // but its type declarations only describe chunked reading for files.
    Papa.parse(source as Papa.LocalFile, config);
  });

  return splitter.finish(sourceName);
}
