import { sha256 } from '@noble/hashes/sha2.js';
import { bytesToHex } from '@noble/hashes/utils.js';
import { isAbortError, throwIfAborted, ToolError } from '@/lib/errors';
import { formatBytes, formatNumber } from '@/lib/format';
import type { Readout } from '@/lib/readout';
import { code } from '@/lib/strings';
import { s } from './strings';

export const CHUNK_BYTES = 4 * 1024 * 1024;
/** Rows drawn in the readout table; the CSV report always has every file. */
export const MAX_TABLE_ROWS = 500;

export type ScanOptions = { skipEmpty: boolean; skipHidden: boolean };

/** A file as the scan sees it: where it came from and how large it is. */
export type ScanItem = { path: string; size: number };

export type DuplicateGroup = {
  size: number;
  digest: string;
  /** Indexes into the scanned items, sorted by path. */
  members: number[];
};

export type ScanResult = {
  scanned: number;
  skipped: number;
  hashed: number;
  unreadable: string[];
  groups: DuplicateGroup[];
};

/** True for a file or any folder on its path whose name starts with a dot. */
export function isHidden(path: string): boolean {
  return path.split('/').some((part) => part.startsWith('.') && part !== '.' && part !== '..');
}

/**
 * Splits the items into those the scan considers and, among those, the sets
 * that share a size. Only those sets can hold duplicates, so only their
 * files are ever read.
 */
export function sizeBuckets(
  items: readonly ScanItem[],
  options: ScanOptions,
): { considered: number; buckets: number[][] } {
  const bySize = new Map<number, number[]>();
  let considered = 0;
  items.forEach((item, index) => {
    if (options.skipEmpty && item.size === 0) return;
    if (options.skipHidden && isHidden(item.path)) return;
    considered++;
    const bucket = bySize.get(item.size);
    if (bucket) bucket.push(index);
    else bySize.set(item.size, [index]);
  });
  return { considered, buckets: [...bySize.values()].filter((bucket) => bucket.length > 1) };
}

/** Space that deleting every copy but one in each group would free. */
export function reclaimableBytes(groups: readonly DuplicateGroup[]): number {
  return groups.reduce((total, group) => total + group.size * (group.members.length - 1), 0);
}

const byPath = (items: readonly ScanItem[]) => (a: number, b: number) =>
  (items[a]?.path ?? '').localeCompare(items[b]?.path ?? '');

/**
 * Finds files with identical content. `hash` returns a file's digest, or null
 * when it cannot be read (that file is then left out and named). It is given
 * a callback for the bytes it has read, which drives `onProgress`.
 */
export async function findDuplicates(
  items: readonly ScanItem[],
  options: ScanOptions,
  hash: (index: number, onBytes: (bytes: number) => void) => Promise<string | null>,
  onProgress?: (done: number, total: number, file: number, files: number) => void,
  signal?: AbortSignal,
): Promise<ScanResult> {
  const { considered, buckets } = sizeBuckets(items, options);
  const queue = buckets.flat();
  const totalBytes = queue.reduce((sum, index) => sum + (items[index]?.size ?? 0), 0);
  const digests = new Map<number, string>();
  const unreadable: string[] = [];
  let doneBytes = 0;

  for (const [position, index] of queue.entries()) {
    throwIfAborted(signal);
    const size = items[index]?.size ?? 0;
    onProgress?.(doneBytes, totalBytes, position + 1, queue.length);
    let digest: string | null;
    try {
      digest = await hash(index, (bytes) => {
        onProgress?.(doneBytes + Math.min(bytes, size), totalBytes, position + 1, queue.length);
      });
    } catch (error) {
      if (isAbortError(error) || signal?.aborted) throw error;
      digest = null;
    }
    doneBytes += size;
    if (digest === null) unreadable.push(items[index]?.path ?? '');
    else digests.set(index, digest);
  }
  onProgress?.(totalBytes, totalBytes, queue.length, queue.length);

  const groups: DuplicateGroup[] = [];
  for (const bucket of buckets) {
    const byDigest = new Map<string, number[]>();
    for (const index of bucket) {
      const digest = digests.get(index);
      if (digest === undefined) continue;
      const members = byDigest.get(digest);
      if (members) members.push(index);
      else byDigest.set(digest, [index]);
    }
    for (const [digest, members] of byDigest) {
      if (members.length > 1) {
        groups.push({
          size: items[members[0] ?? 0]?.size ?? 0,
          digest,
          members: members.sort(byPath(items)),
        });
      }
    }
  }
  groups.sort(
    (a, b) =>
      b.size * (b.members.length - 1) - a.size * (a.members.length - 1) ||
      (items[a.members[0] ?? 0]?.path ?? '').localeCompare(items[b.members[0] ?? 0]?.path ?? ''),
  );

  return {
    scanned: items.length,
    skipped: items.length - considered,
    hashed: queue.length,
    unreadable,
    groups,
  };
}

/** SHA-256 of a blob, read in chunks so that a large file is never held whole. */
export async function hashBlob(
  blob: Blob,
  onBytes?: (bytes: number) => void | Promise<void>,
  chunkBytes = CHUNK_BYTES,
): Promise<string> {
  const hasher = sha256.create();
  for (let offset = 0; offset < blob.size; offset += chunkBytes) {
    let chunk: Uint8Array;
    try {
      chunk = new Uint8Array(await blob.slice(offset, offset + chunkBytes).arrayBuffer());
    } catch (cause) {
      throw new ToolError(s.couldNotReadFile, { cause });
    }
    hasher.update(chunk);
    await onBytes?.(offset + chunk.length);
  }
  return bytesToHex(hasher.digest());
}

export function scanReadout(items: readonly ScanItem[], result: ScanResult): Readout {
  const copies = result.groups.reduce((sum, group) => sum + group.members.length - 1, 0);
  const reclaim = reclaimableBytes(result.groups);
  const rows: string[][] = [];
  let truncated = false;
  result.groups.forEach((group, number) => {
    for (const index of group.members) {
      if (rows.length >= MAX_TABLE_ROWS) {
        truncated = true;
        return;
      }
      rows.push([formatNumber(number + 1, 0), items[index]?.path ?? '', formatBytes(group.size)]);
    }
  });

  const sections: Readout['sections'] = [
    {
      kind: 'stats',
      stats: [
        { label: s.reclaimable, value: formatBytes(reclaim), hint: s.ifYouKeepOne },
        { label: s.groupsLabel, value: formatNumber(result.groups.length, 0) },
        { label: s.extraCopies, value: formatNumber(copies, 0) },
        {
          label: s.filesScanned,
          value: formatNumber(result.scanned, 0),
          hint: s.hashedHint(result.hashed),
        },
      ],
    },
  ];
  if (rows.length) {
    sections.push({
      kind: 'table',
      title: s.duplicateFiles,
      columns: [s.groupColumn, s.fileColumn, s.sizeColumn],
      rows,
      numeric: [0, 2],
    });
  }
  if (truncated) sections.push({ kind: 'note', tone: 'info', text: s.truncated(MAX_TABLE_ROWS) });
  if (result.skipped)
    sections.push({ kind: 'note', tone: 'info', text: s.skipped(result.skipped) });
  if (result.unreadable.length) {
    sections.push({
      kind: 'note',
      tone: 'warn',
      text: s.unreadable(result.unreadable.length, result.unreadable.slice(0, 5).join(', ')),
    });
  }

  return {
    summary: result.groups.length
      ? { tone: 'warn', text: s.found(result.groups.length, copies, formatBytes(reclaim)) }
      : { tone: 'ok', text: s.noneFound(result.scanned - result.skipped) },
    sections,
  };
}

/**
 * A spreadsheet program runs a cell that starts with one of these as a
 * formula, so a file named "=HYPERLINK(…)" is quoted as text instead.
 */
function csvCell(value: string): string {
  const safe = /^[=+\-@\t\r]/.test(value) ? `'${value}` : value;
  return /[",\n\r]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
}

export function scanCsv(items: readonly ScanItem[], result: ScanResult): string {
  const lines = [code`group,path,size_bytes,sha256`];
  result.groups.forEach((group, number) => {
    for (const index of group.members) {
      lines.push(
        [
          String(number + 1),
          csvCell(items[index]?.path ?? ''),
          String(group.size),
          group.digest,
        ].join(','),
      );
    }
  });
  return `${lines.join('\r\n')}\r\n`;
}
