import { ToolError } from '@/lib/errors';
import { type OutputFile, withSuffix } from '@/lib/files';
import { formatNumber } from '@/lib/format';
import type { Options } from './options';
import { s } from './strings';

/*
 * Splitting and joining never copy a file into memory: parts are slices of the
 * original Blob, and the joined file is a Blob made of the parts, which browsers
 * assemble lazily. Only the checksum reads the bytes, a few megabytes at a time.
 */

export type NamedBlob = Blob & { name: string };
export type Hooks = { signal?: AbortSignal; progress?: (fraction: number, name: string) => void };

const UNIT_BYTES = { kb: 1024, mb: 1024 ** 2, gb: 1024 ** 3 } as const;
const HASH_SLICE = 4 * 1024 * 1024;
export const MAX_PARTS = 9999;

export function partBytes(options: Pick<Options, 'size' | 'unit'>): number {
  return Math.max(1, Math.floor(options.size)) * UNIT_BYTES[options.unit];
}

/** "movie.mp4", 3 -> "movie.mp4.003". At least three digits, more when there are more parts. */
export function partName(name: string, index: number, count: number): string {
  const width = Math.max(3, String(count).length);
  return `${name}.${String(index).padStart(width, '0')}`;
}

/** The SHA-256 of the blobs read one after another, as lower-case hex. */
export async function sha256Hex(
  blobs: readonly Blob[],
  label: string,
  hooks: Hooks = {},
): Promise<string> {
  const { sha256 } = await import('@noble/hashes/sha2.js');
  const hash = sha256.create();
  const total = blobs.reduce((sum, blob) => sum + blob.size, 0);
  let done = 0;
  for (const blob of blobs) {
    for (let start = 0; start < blob.size; start += HASH_SLICE) {
      hooks.signal?.throwIfAborted();
      const slice = blob.slice(start, Math.min(start + HASH_SLICE, blob.size));
      hash.update(new Uint8Array(await slice.arrayBuffer()));
      done += slice.size;
      hooks.progress?.(total === 0 ? 1 : done / total, label);
    }
  }
  hooks.signal?.throwIfAborted();
  return [...hash.digest()].map((byte) => byte.toString(16).padStart(2, '0')).join('');
}

/** One line in the format of `sha256sum`, which `sha256sum -c` and most checkers read. */
export function checksumLine(hex: string, name: string): string {
  return `${hex}  ${name}\n`;
}

export function isChecksumFile(name: string): boolean {
  return /\.(sha256|sha256sum)$/i.test(name);
}

/**
 * Reads a checksum file: GNU lines (`<hex>  name` or `<hex> *name`) and BSD lines
 * (`SHA256 (name) = <hex>`). Returns file name to hash; other lines are ignored.
 */
export function parseChecksums(text: string): Map<string, string> {
  const found = new Map<string, string>();
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim();
    const gnu = /^([0-9a-fA-F]{64}) [ *](.+)$/.exec(line);
    const bsd = /^SHA256 \((.+)\) = ([0-9a-fA-F]{64})$/.exec(line);
    if (gnu?.[1] && gnu[2]) found.set(gnu[2], gnu[1].toLowerCase());
    else if (bsd?.[1] && bsd[2]) found.set(bsd[1], bsd[2].toLowerCase());
  }
  return found;
}

/** Cuts one file into numbered parts, with a checksum file of the whole when asked. */
export async function splitFile(
  file: NamedBlob,
  options: Options,
  hooks: Hooks = {},
): Promise<OutputFile[]> {
  const size = partBytes(options);
  if (file.size === 0) throw new ToolError(s.emptyFile(file.name));
  if (file.size <= size) throw new ToolError(s.notLarger(file.name));
  const count = Math.ceil(file.size / size);
  if (count > MAX_PARTS) {
    throw new ToolError(s.tooManyParts(file.name, formatNumber(count, 0)));
  }
  const parts: OutputFile[] = [];
  for (let index = 0; index < count; index++) {
    parts.push({
      name: partName(file.name, index + 1, count),
      blob: file.slice(index * size, Math.min((index + 1) * size, file.size)),
    });
  }
  if (options.checksum) {
    const hex = await sha256Hex([file], s.hashing(file.name), hooks);
    parts.push({
      name: `${file.name}.sha256`,
      blob: new Blob([checksumLine(hex, file.name)], { type: 'text/plain' }),
    });
  }
  return parts;
}

type Numbered = { file: NamedBlob; stem: string; number: number; digits: string };

/**
 * Puts the parts in order. Parts named `stem.001`, `stem.002`… (or `.part1`, `.part2`…) are
 * sorted by number, checked for gaps and repeats, and joined as `stem`; any other names are
 * joined in the order given.
 */
export function orderParts(files: readonly NamedBlob[]): { parts: NamedBlob[]; name: string } {
  const numbered: Numbered[] = [];
  for (const file of files) {
    const match = /^(.+?)\.(?:part)?(\d{1,6})$/i.exec(file.name);
    if (!match?.[1] || !match[2]) break;
    numbered.push({ file, stem: match[1], number: Number(match[2]), digits: match[2] });
  }
  const first = files[0];
  if (!first) throw new ToolError(s.noParts);
  if (numbered.length !== files.length) {
    return { parts: [...files], name: withSuffix(first.name, '-joined') };
  }
  const stem = numbered[0]?.stem ?? first.name;
  if (numbered.some((part) => part.stem !== stem)) throw new ToolError(s.mixedSets);
  numbered.sort((a, b) => a.number - b.number);
  const start = Math.min(1, numbered[0]?.number ?? 1);
  for (let i = 0; i < numbered.length; i++) {
    const part = numbered[i];
    if (!part) continue;
    const expected = start + i;
    if (part.number < expected) throw new ToolError(s.duplicatePart(part.file.name));
    if (part.number > expected) {
      const width = Math.max(3, part.digits.length);
      throw new ToolError(s.missingPart(`${stem}.${String(expected).padStart(width, '0')}`));
    }
  }
  return { parts: numbered.map((part) => part.file), name: stem };
}

/**
 * Joins the parts into one file. A checksum file among them is used to verify the result, which
 * is refused if it does not match; without one, a checksum file of the result is added.
 */
export async function joinParts(
  files: readonly NamedBlob[],
  hooks: Hooks = {},
): Promise<OutputFile[]> {
  const sums = files.filter((file) => isChecksumFile(file.name));
  const { parts, name } = orderParts(files.filter((file) => !isChecksumFile(file.name)));
  const joined = new Blob(parts);
  const hex = await sha256Hex(parts, s.hashing(name), hooks);
  if (sums.length === 0) {
    return [
      { name, blob: joined },
      { name: `${name}.sha256`, blob: new Blob([checksumLine(hex, name)], { type: 'text/plain' }) },
    ];
  }
  const expected = new Map<string, string>();
  for (const sum of sums) {
    for (const [file, value] of parseChecksums(await sum.text())) expected.set(file, value);
  }
  const only = expected.size === 1 ? [...expected.values()][0] : undefined;
  const want = expected.get(name) ?? only;
  if (!want) throw new ToolError(s.checksumNotFound(name));
  if (want !== hex) throw new ToolError(s.checksumMismatch(name));
  return [{ name, blob: joined }];
}
