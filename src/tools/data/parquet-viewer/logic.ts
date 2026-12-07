import type {
  AsyncBuffer,
  CompressionCodec,
  Compressors,
  FileMetaData,
  ParquetParsers,
  SchemaElement,
  SchemaTree,
} from 'hyparquet';
import { bytesToBase64 } from '@/engines/base64';
import { writeTable } from '@/engines/csv-table';
import { isAbortError, isToolError, throwIfAborted, ToolError } from '@/lib/errors';
import { formatBytes, formatNumber } from '@/lib/format';
import { lazyLib } from '@/lib/lazy';
import type { Readout, ReadoutSection } from '@/lib/readout';
import { code } from '@/lib/strings';
import { s } from './strings';

const loadHyparquet = lazyLib(() => import('hyparquet'));
const loadFflate = lazyLib(() => import('fflate'));

/** The footer (schema and row-group directory) is parsed whole; past this it is refused. */
export const MAX_METADATA_BYTES = 64 * 1024 * 1024;
/** Most uncompressed column data decoded for one page of the preview or one export step. */
export const MAX_READ_BYTES = 512 * 1024 * 1024;
export const MAX_EXPORT_ROWS = 2_000_000;
/** Most characters of CSV the export builds in memory. */
export const MAX_EXPORT_CHARS = 256 * 1024 * 1024;
/** A preview cell longer than this is cut, with an ellipsis; the export is never cut. */
export const PREVIEW_CELL_CHARS = 500;
/** Rows decoded per export step. */
export const EXPORT_BATCH_ROWS = 100_000;
/** Rows of each metadata table shown before the rest are only counted. */
export const TABLE_ROWS = 500;
/** Deepest nesting written out for one value. */
const MAX_DEPTH = 256;
/** Largest absolute decimal scale accepted from schema metadata or when formatting. */
export const MAX_DECIMAL_SCALE = 1000;

function validDecimalScale(scale: number): boolean {
  return Number.isSafeInteger(scale) && Math.abs(scale) <= MAX_DECIMAL_SCALE;
}

/** Codecs the installed reader decodes. Snappy and none are built in; GZIP comes from fflate. */
const READABLE_CODECS: ReadonlySet<CompressionCodec> = new Set(['UNCOMPRESSED', 'SNAPPY', 'GZIP']);

/* ---- Bytes in ---- */

export function blobSource(blob: Blob): AsyncBuffer {
  return {
    byteLength: blob.size,
    slice: (start, end) => blob.slice(start, end).arrayBuffer(),
  };
}

export function bytesSource(bytes: Uint8Array): AsyncBuffer {
  return {
    byteLength: bytes.length,
    slice: (start, end) => bytes.slice(start, end).buffer,
  };
}

/** Reads the last eight bytes: the footer length and the magic that says what the file is. */
async function checkFooter(source: AsyncBuffer): Promise<void> {
  const size = source.byteLength;
  if (size < 12) throw new ToolError(s.notParquet);
  const tail = new Uint8Array(await source.slice(size - 8, size));
  const magic = String.fromCharCode(...tail.subarray(4));
  if (magic === 'PARE') throw new ToolError(s.encrypted);
  if (magic !== 'PAR1') throw new ToolError(s.notParquet);
  const head = new Uint8Array(await source.slice(0, 4));
  if (String.fromCharCode(...head) !== 'PAR1') throw new ToolError(s.notParquet);
  const length = new DataView(tail.buffer, tail.byteOffset).getUint32(0, true);
  if (length > size - 12) throw new ToolError(s.damaged, { detail: s.footerTooLong });
  if (length > MAX_METADATA_BYTES)
    throw new ToolError(s.metadataTooLarge(formatBytes(length), formatBytes(MAX_METADATA_BYTES)));
}

/** Turns what the reader throws into a sentence for the person. */
function readError(error: unknown): unknown {
  if (isToolError(error) || isAbortError(error)) return error;
  if (error instanceof RangeError) return new ToolError(s.tooComplex);
  const detail = error instanceof Error ? error.message : String(error);
  const codec = /unsupported compression codec: (\w+)/.exec(detail);
  if (codec?.[1]) return new ToolError(s.codecUnsupported(codec[1]));
  if (/unsupported encoding/.test(detail)) return new ToolError(s.encodingUnsupported, { detail });
  return new ToolError(s.damaged, { detail });
}

/* ---- The schema ---- */

export type TopColumn = {
  name: string;
  node: SchemaTree;
  /** Codecs used by this column's chunks that the reader cannot decode. */
  blocked: CompressionCodec[];
  /** Some chunk lives in another file. */
  external: boolean;
  readable: boolean;
};

export type ParquetFile = {
  metadata: FileMetaData;
  /** The metadata handed to the reader, with value annotations removed so values arrive raw. */
  readMetadata: FileMetaData;
  tree: SchemaTree;
  rows: number;
  columns: TopColumn[];
};

/** Annotations the reader would turn into JavaScript numbers or dates, losing precision. */
const RAW_CONVERTED = new Set([
  'DECIMAL',
  'DATE',
  'TIME_MILLIS',
  'TIME_MICROS',
  'TIMESTAMP_MILLIS',
  'TIMESTAMP_MICROS',
  'JSON',
  'BSON',
  'INTERVAL',
]);
const RAW_LOGICAL = new Set(['DECIMAL', 'DATE', 'TIME', 'TIMESTAMP', 'JSON', 'BSON', 'INTERVAL']);

function rawElement(element: SchemaElement): SchemaElement {
  const converted = element.converted_type && RAW_CONVERTED.has(element.converted_type);
  const logical = element.logical_type && RAW_LOGICAL.has(element.logical_type.type);
  if (!converted && !logical) return element;
  return { ...element, converted_type: undefined, logical_type: undefined };
}

function leafCount(node: SchemaTree): number {
  let count = 0;
  const stack = [node];
  while (stack.length) {
    const next = stack.pop();
    if (!next) break;
    if (next.children.length === 0) count++;
    else stack.push(...next.children);
  }
  return count;
}

export async function openParquet(source: AsyncBuffer): Promise<ParquetFile> {
  await checkFooter(source);
  const { parquetMetadataAsync, parquetSchema } = await loadHyparquet();
  try {
    const metadata = await parquetMetadataAsync(source);
    const rows = Number(metadata.num_rows);
    if (!Number.isSafeInteger(rows) || rows < 0)
      throw new ToolError(s.damaged, { detail: s.badRowCount });
    // Paging and the export walk the row groups' counts, so they must add up to the file's.
    let groupTotal = 0;
    for (const group of metadata.row_groups) {
      const count = Number(group.num_rows);
      if (!Number.isSafeInteger(count) || count < 0)
        throw new ToolError(s.damaged, { detail: s.badRowCount });
      groupTotal += count;
    }
    if (groupTotal !== rows) throw new ToolError(s.damaged, { detail: s.rowCountsDisagree });
    for (const element of metadata.schema) {
      const scale =
        element.logical_type?.type === 'DECIMAL'
          ? element.logical_type.scale
          : element.converted_type === 'DECIMAL'
            ? (element.scale ?? 0)
            : null;
      if (scale !== null && !validDecimalScale(scale)) throw new ToolError(s.damaged);
    }
    const tree = parquetSchema(metadata);
    const blocked = new Map<string, Set<CompressionCodec>>();
    const external = new Set<string>();
    for (const group of metadata.row_groups) {
      for (const chunk of group.columns) {
        const top = chunk.meta_data?.path_in_schema[0] ?? '';
        if (chunk.file_path || !chunk.meta_data) external.add(top);
        const codec = chunk.meta_data?.codec;
        if (codec && !READABLE_CODECS.has(codec)) {
          const set = blocked.get(top) ?? new Set();
          set.add(codec);
          blocked.set(top, set);
        }
      }
    }
    const columns = tree.children.map((node) => {
      const name = node.element.name;
      const codecs = [...(blocked.get(name) ?? [])];
      const outside = external.has(name);
      return {
        name,
        node,
        blocked: codecs,
        external: outside,
        readable: !outside && !codecs.length,
      };
    });
    if (columns.some((column) => leafCount(column.node) === 0))
      throw new ToolError(s.damaged, { detail: s.emptyGroup });
    return {
      metadata,
      readMetadata: { ...metadata, schema: metadata.schema.map(rawElement) },
      tree,
      rows,
      columns,
    };
  } catch (error) {
    throw readError(error);
  }
}

/* ---- Values as text ---- */

type Unit = 'MILLIS' | 'MICROS' | 'NANOS';

type LeafKind =
  | { kind: 'decimal'; scale: number }
  | { kind: 'date' }
  | { kind: 'time' | 'timestamp'; unit: Unit; utc: boolean }
  | { kind: 'int96' | 'interval' | 'text' | 'binary' | 'geo' | 'plain' };

function leafKind(element: SchemaElement): LeafKind {
  const logical = element.logical_type;
  const converted = element.converted_type;
  if (logical?.type === 'DECIMAL') return { kind: 'decimal', scale: logical.scale };
  if (converted === 'DECIMAL') return { kind: 'decimal', scale: element.scale ?? 0 };
  if (logical?.type === 'DATE' || converted === 'DATE') return { kind: 'date' };
  if (logical?.type === 'TIME' || logical?.type === 'TIMESTAMP')
    return {
      kind: logical.type === 'TIME' ? 'time' : 'timestamp',
      unit: logical.unit,
      utc: logical.isAdjustedToUTC,
    };
  if (converted === 'TIME_MILLIS' || converted === 'TIME_MICROS')
    return { kind: 'time', unit: converted === 'TIME_MILLIS' ? 'MILLIS' : 'MICROS', utc: true };
  if (converted === 'TIMESTAMP_MILLIS' || converted === 'TIMESTAMP_MICROS')
    return {
      kind: 'timestamp',
      unit: converted === 'TIMESTAMP_MILLIS' ? 'MILLIS' : 'MICROS',
      utc: true,
    };
  if (element.type === 'INT96') return { kind: 'int96' };
  if (converted === 'INTERVAL' || logical?.type === 'INTERVAL') return { kind: 'interval' };
  if (logical?.type === 'GEOMETRY' || logical?.type === 'GEOGRAPHY') return { kind: 'geo' };
  if (
    logical?.type === 'STRING' ||
    logical?.type === 'ENUM' ||
    logical?.type === 'JSON' ||
    converted === 'UTF8' ||
    converted === 'ENUM' ||
    converted === 'JSON'
  )
    return { kind: 'text' };
  if (element.type === 'BYTE_ARRAY' || element.type === 'FIXED_LEN_BYTE_ARRAY')
    return { kind: 'binary' };
  return { kind: 'plain' };
}

const textDecoder = new TextDecoder('utf-8', { ignoreBOM: true });

/** A big-endian two's-complement integer of any length. */
export function signedBigInt(bytes: Uint8Array): bigint {
  if (bytes.length === 0) return 0n;
  let value = 0n;
  for (const byte of bytes) value = (value << 8n) | BigInt(byte);
  const bits = BigInt(bytes.length * 8);
  return (bytes[0] ?? 0) & 0x80 ? value - (1n << bits) : value;
}

/** An unscaled integer and a scale as exact decimal text: (1230n, 2) is 12.30. */
export function formatDecimal(unscaled: bigint, scale: number): string {
  if (!validDecimalScale(scale)) throw new ToolError(s.damaged);
  const negative = unscaled < 0n;
  let digits = (negative ? -unscaled : unscaled).toString();
  if (scale > 0) {
    digits = digits.padStart(scale + 1, '0');
    digits = code`${digits.slice(0, -scale)}.${digits.slice(-scale)}`;
  } else if (scale < 0 && digits !== '0') {
    digits += '0'.repeat(-scale);
  }
  return negative ? code`-${digits}` : digits;
}

const pad = (value: number | bigint, width: number) => value.toString().padStart(width, '0');

/** Days since 1970-01-01 as a proleptic Gregorian date, for any 32-bit day count. */
export function formatDays(days: number): string {
  // Howard Hinnant's days-to-civil algorithm, in whole numbers only.
  const z = days + 719468;
  const era = Math.floor(z / 146097);
  const doe = z - era * 146097;
  const yoe = Math.floor(
    (doe - Math.floor(doe / 1460) + Math.floor(doe / 36524) - Math.floor(doe / 146096)) / 365,
  );
  const doy = doe - (365 * yoe + Math.floor(yoe / 4) - Math.floor(yoe / 100));
  const mp = Math.floor((5 * doy + 2) / 153);
  const day = doy - Math.floor((153 * mp + 2) / 5) + 1;
  const month = mp < 10 ? mp + 3 : mp - 9;
  const year = yoe + era * 400 + (month <= 2 ? 1 : 0);
  const yearText = year < 0 ? code`-${pad(-year, 4)}` : pad(year, 4);
  return code`${yearText}-${pad(month, 2)}-${pad(day, 2)}`;
}

const PER_SECOND: Record<Unit, bigint> = {
  MILLIS: 1_000n,
  MICROS: 1_000_000n,
  NANOS: 1_000_000_000n,
};
const DIGITS: Record<Unit, number> = { MILLIS: 3, MICROS: 6, NANOS: 9 };

function floorDiv(a: bigint, b: bigint): bigint {
  const q = a / b;
  return a % b !== 0n && a < 0n !== b < 0n ? q - 1n : q;
}

function clock(units: bigint, unit: Unit): string {
  const perSecond = PER_SECOND[unit];
  const seconds = units / perSecond;
  const fraction = units % perSecond;
  return code`${pad(seconds / 3600n, 2)}:${pad((seconds / 60n) % 60n, 2)}:${pad(seconds % 60n, 2)}.${pad(fraction, DIGITS[unit])}`;
}

/** A count of units since the epoch as ISO 8601, with every digit the unit holds. */
export function formatTimestamp(value: bigint, unit: Unit, utc: boolean): string {
  const perDay = PER_SECOND[unit] * 86_400n;
  const days = floorDiv(value, perDay);
  const rest = value - days * perDay;
  return code`${formatDays(Number(days))}T${clock(rest, unit)}${utc ? 'Z' : ''}`;
}

/** A time of day. A negative count is not a time, so it is written as the number it is. */
export function formatTime(value: bigint, unit: Unit, utc: boolean): string {
  if (value < 0n) return value.toString();
  return code`${clock(value, unit)}${utc ? 'Z' : ''}`;
}

/** Parquet INTERVAL: three little-endian unsigned 32-bit counts, as an ISO 8601 duration. */
export function formatInterval(bytes: Uint8Array): string {
  if (bytes.length !== 12) return bytesToBase64(bytes);
  const view = new DataView(bytes.buffer, bytes.byteOffset, 12);
  const months = view.getUint32(0, true);
  const days = view.getUint32(4, true);
  const millis = view.getUint32(8, true);
  return code`P${months}M${days}DT${Math.floor(millis / 1000)}.${pad(millis % 1000, 3)}S`;
}

/** The shortest text that reads back as the same double. */
export function numberText(value: number): string {
  if (Number.isNaN(value)) return code`NaN`;
  if (value === Infinity) return code`Infinity`;
  if (value === -Infinity) return code`-Infinity`;
  if (Object.is(value, -0)) return '-0';
  return String(value);
}

function asBigInt(value: unknown): bigint | null {
  if (typeof value === 'bigint') return value;
  if (typeof value === 'number' && Number.isInteger(value)) return BigInt(value);
  if (value instanceof Uint8Array) return signedBigInt(value);
  return null;
}

function scalarText(value: unknown, kind: LeafKind): string {
  switch (kind.kind) {
    case 'decimal': {
      const unscaled = asBigInt(value);
      if (unscaled !== null) return formatDecimal(unscaled, kind.scale);
      break;
    }
    case 'date':
      if (typeof value === 'number') return formatDays(value);
      break;
    case 'timestamp':
    case 'time': {
      const units = value instanceof Uint8Array ? null : asBigInt(value);
      if (units !== null)
        return kind.kind === 'time'
          ? formatTime(units, kind.unit, kind.utc)
          : formatTimestamp(units, kind.unit, kind.utc);
      break;
    }
    case 'int96':
      if (typeof value === 'bigint') return formatTimestamp(value, 'NANOS', false);
      break;
    case 'interval':
      if (value instanceof Uint8Array) return formatInterval(value);
      break;
    case 'text':
      if (value instanceof Uint8Array) return textDecoder.decode(value);
      break;
    default:
      break;
  }
  if (typeof value === 'string') return value;
  if (typeof value === 'boolean') return value ? 'true' : 'false';
  if (typeof value === 'bigint') return value.toString();
  if (typeof value === 'number') return numberText(value);
  if (value instanceof Uint8Array) return bytesToBase64(value);
  return anyJson(value, 0);
}

/** JSON for a value with no schema to follow (variants, GeoJSON): exact for bigints. */
function anyJson(value: unknown, depth: number): string {
  if (depth > MAX_DEPTH) throw new ToolError(s.tooComplex);
  if (value === null || value === undefined) return 'null';
  if (typeof value === 'boolean') return value ? 'true' : 'false';
  if (typeof value === 'bigint') return value.toString();
  if (typeof value === 'number')
    return Number.isFinite(value) ? numberText(value) : JSON.stringify(numberText(value));
  if (typeof value === 'string') return JSON.stringify(value);
  if (value instanceof Uint8Array) return JSON.stringify(bytesToBase64(value));
  if (value instanceof Date)
    return JSON.stringify(Number.isNaN(value.getTime()) ? null : value.toISOString());
  if (Array.isArray(value))
    return code`[${value.map((item) => anyJson(item, depth + 1)).join(',')}]`;
  if (typeof value === 'object')
    return code`{${Object.entries(value)
      .map(([key, item]) => code`${JSON.stringify(key)}:${anyJson(item, depth + 1)}`)
      .join(',')}}`;
  return 'null';
}

function leafJson(value: unknown, kind: LeafKind): string {
  if (value === null || value === undefined) return 'null';
  switch (kind.kind) {
    case 'decimal':
      return scalarText(value, kind);
    case 'plain':
    case 'geo':
      return anyJson(value, 0);
    default:
      return JSON.stringify(scalarText(value, kind));
  }
}

export function isListLike(node: SchemaTree): boolean {
  if (node.element.converted_type !== 'LIST' || node.children.length > 1) return false;
  const first = node.children[0];
  return Boolean(
    first && first.children.length <= 1 && first.element.repetition_type === 'REPEATED',
  );
}

export function isMapLike(node: SchemaTree): boolean {
  if (node.element.converted_type !== 'MAP' || node.children.length > 1) return false;
  const first = node.children[0];
  if (!first || first.children.length !== 2 || first.element.repetition_type !== 'REPEATED')
    return false;
  const key = first.children.find((child) => child.element.name === 'key');
  const value = first.children.find((child) => child.element.name === 'value');
  return (
    key?.element.repetition_type !== 'REPEATED' && value?.element.repetition_type !== 'REPEATED'
  );
}

function member(record: unknown, name: string): unknown {
  return record !== null && typeof record === 'object' && Object.hasOwn(record, name)
    ? (record as Record<string, unknown>)[name]
    : null;
}

/** A nested value as JSON, following the schema the way the reader assembled it. */
function nodeJson(value: unknown, node: SchemaTree, depth: number, unwrap = false): string {
  if (depth > MAX_DEPTH) throw new ToolError(s.tooComplex);
  if (value === null || value === undefined) return 'null';
  if (node.element.repetition_type === 'REPEATED' && Array.isArray(value))
    return code`[${value.map((item) => elementJson(item, node, depth + 1, unwrap)).join(',')}]`;
  return elementJson(value, node, depth, unwrap);
}

function elementJson(value: unknown, node: SchemaTree, depth: number, unwrap: boolean): string {
  if (value === null || value === undefined) return 'null';
  const { children } = node;
  if (children.length === 0) return leafJson(value, leafKind(node.element));
  if (node.element.logical_type?.type === 'VARIANT') return anyJson(value, depth);
  const only = children[0];
  if (unwrap && children.length === 1 && only) return nodeJson(value, only, depth + 1);
  if (isListLike(node) && only) return nodeJson(value, only, depth + 1, true);
  if (isMapLike(node) && only && typeof value === 'object') {
    const valueNode = only.children.find((child) => child.element.name === 'value');
    return code`{${Object.entries(value)
      .map(
        ([key, item]) =>
          code`${JSON.stringify(key)}:${valueNode ? nodeJson(item, valueNode, depth + 1) : 'null'}`,
      )
      .join(',')}}`;
  }
  return code`{${children
    .map(
      (child) =>
        code`${JSON.stringify(child.element.name)}:${nodeJson(member(value, child.element.name), child, depth + 1)}`,
    )
    .join(',')}}`;
}

/**
 * One value of a top-level column as text: null for a null. Nested values (lists, maps, structs,
 * repeated fields) are compact JSON; the forms of the other types are listed in the FAQ.
 */
export function cellText(value: unknown, node: SchemaTree): string | null {
  if (value === null || value === undefined) return null;
  if (node.children.length > 0 || node.element.repetition_type === 'REPEATED')
    return nodeJson(value, node, 0);
  return scalarText(value, leafKind(node.element));
}

export function previewText(text: string): string {
  if (text.length <= PREVIEW_CELL_CHARS) return text;
  let cut = PREVIEW_CELL_CHARS;
  const unit = text.charCodeAt(cut - 1);
  if (unit >= 0xd800 && unit <= 0xdbff) cut -= 1;
  return code`${text.slice(0, cut)}…`;
}

/* ---- Types as text ---- */

/** The logical type of an element in the specification's own notation, or '' for none. */
export function logicalLabel(element: SchemaElement): string {
  const logical = element.logical_type;
  if (logical) {
    switch (logical.type) {
      case 'DECIMAL':
        return code`DECIMAL(${logical.precision}, ${logical.scale})`;
      case 'TIME':
      case 'TIMESTAMP':
        return code`${logical.type}(${logical.unit}, isAdjustedToUTC=${logical.isAdjustedToUTC})`;
      case 'INTEGER':
        return code`INTEGER(${logical.bitWidth}, ${logical.isSigned ? 'signed' : 'unsigned'})`;
      default:
        return logical.type;
    }
  }
  if (element.converted_type === 'DECIMAL')
    return code`DECIMAL(${element.precision ?? '?'}, ${element.scale ?? 0})`;
  return element.converted_type ?? '';
}

/** What a top-level column holds, for the preview's header. */
export function typeLabel(node: SchemaTree): string {
  const { element } = node;
  const logical = logicalLabel(element);
  const base = node.children.length
    ? logical || s.groupType
    : [element.type ?? '', logical].filter(Boolean).join(' · ');
  return element.repetition_type === 'REPEATED' ? s.repeatedType(base) : base;
}

/* ---- Reading rows ---- */

const PARSERS: Partial<ParquetParsers> = {
  // INT96 timestamps arrive as nanoseconds; keep every digit and format them here.
  timestampFromNanoseconds: (nanos: bigint) => nanos,
};

function usesGzip(file: ParquetFile): boolean {
  return file.metadata.row_groups.some((group) =>
    group.columns.some((chunk) => chunk.meta_data?.codec === 'GZIP'),
  );
}

async function compressors(file: ParquetFile): Promise<Compressors | undefined> {
  if (!usesGzip(file)) return undefined;
  const { gunzipSync } = await loadFflate();
  return { GZIP: (input: Uint8Array) => gunzipSync(input) };
}

/** Why no rows can be read, or null when some can. */
function unreadableReason(file: ParquetFile): string | null {
  if (file.columns.some((column) => column.readable)) return null;
  const codecs = [...new Set(file.columns.flatMap((column) => column.blocked))];
  return codecs.length ? s.noReadableColumns(codecs.join(', ')) : s.externalOnly;
}

function readableColumns(file: ParquetFile): TopColumn[] {
  const reason = unreadableReason(file);
  if (reason) throw new ToolError(reason);
  return file.columns.filter((column) => column.readable);
}

/** Uncompressed bytes of the given columns in the largest row group overlapping [start, end). */
export function readCost(file: ParquetFile, names: string[], start: number, end: number): number {
  const wanted = new Set(names);
  let at = 0;
  let largest = 0;
  for (const group of file.metadata.row_groups) {
    const rows = Number(group.num_rows);
    if (at < end && at + rows > start) {
      let bytes = 0;
      for (const chunk of group.columns) {
        const meta = chunk.meta_data;
        if (meta && wanted.has(meta.path_in_schema[0] ?? ''))
          bytes += Number(meta.total_uncompressed_size);
      }
      largest = Math.max(largest, bytes);
    }
    at += rows;
  }
  return largest;
}

async function readRows(
  file: ParquetFile,
  source: AsyncBuffer,
  columns: TopColumn[],
  start: number,
  end: number,
): Promise<unknown[][]> {
  const names = columns.map((column) => column.name);
  const cost = readCost(file, names, start, end);
  if (cost > MAX_READ_BYTES)
    throw new ToolError(s.rowGroupTooLarge(formatBytes(cost), formatBytes(MAX_READ_BYTES)));
  const { parquetRead } = await loadHyparquet();
  let rows: unknown[][] = [];
  try {
    await parquetRead({
      file: source,
      metadata: file.readMetadata,
      columns: names,
      rowStart: start,
      rowEnd: end,
      utf8: false,
      parsers: PARSERS,
      compressors: await compressors(file),
      onComplete: (result: unknown[][]) => {
        rows = result;
      },
    });
  } catch (error) {
    throw readError(error);
  }
  // The reader pads rows its column chunks do not hold with undefined; a valid file has none.
  if (rows.length !== end - start || rows.some((row) => row.includes(undefined)))
    throw new ToolError(s.damaged, { detail: s.rowsMissing });
  return rows;
}

export type PreviewColumn = { name: string; type: string };
export type PreviewPage = {
  start: number;
  end: number;
  columns: PreviewColumn[];
  /** Cell text, cut to PREVIEW_CELL_CHARS; null is a null value. */
  cells: (string | null)[][];
};

export async function readPage(
  file: ParquetFile,
  source: AsyncBuffer,
  start: number,
  count: number,
): Promise<PreviewPage> {
  const columns = readableColumns(file);
  const first = Math.max(0, Math.min(Math.floor(start), file.rows));
  const end = Math.min(file.rows, first + Math.max(1, Math.floor(count)));
  const rows = end > first ? await readRows(file, source, columns, first, end) : [];
  return {
    start: first,
    end,
    columns: columns.map((column) => ({ name: column.name, type: typeLabel(column.node) })),
    cells: rows.map((row) =>
      columns.map((column, index) => {
        const text = cellText(row[index], column.node);
        return text === null ? null : previewText(text);
      }),
    ),
  };
}

export type ExportOptions = {
  signal?: AbortSignal;
  onProgress?: (fraction: number) => void | Promise<void>;
};

/** The whole file as CSV: a header row of column names, then every row, nulls as empty cells. */
export async function exportCsv(
  file: ParquetFile,
  source: AsyncBuffer,
  options: ExportOptions = {},
): Promise<Blob> {
  const columns = readableColumns(file);
  if (file.rows > MAX_EXPORT_ROWS)
    throw new ToolError(
      s.exportTooManyRows(formatNumber(file.rows), formatNumber(MAX_EXPORT_ROWS)),
    );
  const header = writeTable([columns.map((column) => column.name)], { delimiter: 'comma' });
  const parts: string[] = [header, '\n'];
  let characters = header.length + 1;
  let done = 0;
  let groupStart = 0;
  for (const group of file.metadata.row_groups) {
    const groupEnd = groupStart + Number(group.num_rows);
    for (let start = groupStart; start < groupEnd; start += EXPORT_BATCH_ROWS) {
      throwIfAborted(options.signal);
      const end = Math.min(groupEnd, start + EXPORT_BATCH_ROWS);
      const rows = await readRows(file, source, columns, start, end);
      throwIfAborted(options.signal);
      if (rows.length) {
        const text = writeTable(
          rows.map((row) =>
            columns.map((column, index) => cellText(row[index], column.node) ?? ''),
          ),
          { delimiter: 'comma' },
        );
        characters += text.length + 1;
        if (characters > MAX_EXPORT_CHARS)
          throw new ToolError(s.exportTooLarge(formatBytes(MAX_EXPORT_CHARS)));
        parts.push(text, '\n');
      }
      done += end - start;
      await options.onProgress?.(file.rows ? done / file.rows : 1);
    }
    groupStart = groupEnd;
  }
  return new Blob(parts, { type: 'text/csv' });
}

/* ---- The summary ---- */

export type ParquetSummary = {
  rows: number;
  columns: PreviewColumn[];
  readableColumns: number;
  /** Why no rows can be shown, or null when they can. */
  unreadable: string | null;
  readout: Readout;
};

function capped<T>(items: T[]): { shown: T[]; rest: number } {
  return { shown: items.slice(0, TABLE_ROWS), rest: Math.max(0, items.length - TABLE_ROWS) };
}

type LeafTotals = {
  codecs: Set<string>;
  compressed: number;
  uncompressed: number;
  nulls: number | null;
  encodings: Set<string>;
};

export function summarize(file: ParquetFile, fileBytes: number): ParquetSummary {
  const { metadata } = file;
  const groups = metadata.row_groups;
  let compressed = 0;
  let uncompressed = 0;
  const codecs = new Set<string>();
  const leaves = new Map<string, LeafTotals>();
  const groupRows: string[][] = [];
  groups.forEach((group, index) => {
    let groupCompressed = 0;
    let groupUncompressed = 0;
    const groupCodecs = new Set<string>();
    for (const chunk of group.columns) {
      const meta = chunk.meta_data;
      if (!meta) continue;
      const path = meta.path_in_schema.join('.');
      const leaf = leaves.get(path) ?? {
        codecs: new Set<string>(),
        compressed: 0,
        uncompressed: 0,
        nulls: 0,
        encodings: new Set<string>(),
      };
      leaf.codecs.add(meta.codec);
      for (const encoding of meta.encodings ?? []) leaf.encodings.add(encoding);
      leaf.compressed += Number(meta.total_compressed_size);
      leaf.uncompressed += Number(meta.total_uncompressed_size);
      const nulls = meta.statistics?.null_count;
      leaf.nulls = leaf.nulls === null || nulls === undefined ? null : leaf.nulls + Number(nulls);
      leaves.set(path, leaf);
      groupCompressed += Number(meta.total_compressed_size);
      groupUncompressed += Number(meta.total_uncompressed_size);
      groupCodecs.add(meta.codec);
      codecs.add(meta.codec);
    }
    compressed += groupCompressed;
    uncompressed += groupUncompressed;
    groupRows.push([
      formatNumber(index + 1),
      formatNumber(Number(group.num_rows)),
      formatBytes(groupCompressed),
      formatBytes(groupUncompressed),
      [...groupCodecs].join(', '),
    ]);
  });

  const schemaRows: string[][] = [];
  const stack = [...file.tree.children].reverse();
  while (stack.length) {
    const node = stack.pop();
    if (!node) break;
    schemaRows.push([
      node.path.join('.'),
      node.element.type ?? s.groupType,
      logicalLabel(node.element),
      node.element.repetition_type ?? '',
    ]);
    stack.push(...[...node.children].reverse());
  }

  const leafRows = [...leaves].map(([path, leaf]) => [
    path,
    [...leaf.codecs].join(', '),
    formatBytes(leaf.compressed),
    formatBytes(leaf.uncompressed),
    leaf.nulls === null ? s.unknown : formatNumber(leaf.nulls),
    [...leaf.encodings].join(', '),
  ]);

  const readable = file.columns.filter((column) => column.readable);
  const blocked = file.columns.filter((column) => column.blocked.length);
  const external = file.columns.filter((column) => column.external);
  const blockedCodecs = [...new Set(blocked.flatMap((column) => column.blocked))];

  const sections: ReadoutSection[] = [
    {
      kind: 'stats',
      stats: [
        { label: s.rows, value: formatNumber(file.rows) },
        { label: s.columns, value: formatNumber(file.columns.length) },
        { label: s.rowGroups, value: formatNumber(groups.length) },
        {
          label: s.fileSize,
          value: formatBytes(fileBytes),
          hint: s.dataSizes(formatBytes(compressed), formatBytes(uncompressed)),
        },
      ],
    },
  ];
  if (blocked.length)
    sections.push({
      kind: 'note',
      tone: 'warn',
      text: s.codecBlocked(
        blockedCodecs.join(', '),
        blocked.map((column) => column.name).join(', '),
        readable.length,
      ),
    });
  if (external.length)
    sections.push({
      kind: 'note',
      tone: 'warn',
      text: s.externalColumns(external.map((column) => column.name).join(', ')),
    });
  sections.push({
    kind: 'rows',
    title: s.fileTitle,
    rows: [
      { label: s.formatVersion, value: String(metadata.version), mono: true },
      { label: s.createdBy, value: metadata.created_by || s.unknown, mono: true },
      { label: s.codecs, value: [...codecs].join(', ') || s.none, mono: true },
      { label: s.metadataSize, value: formatBytes(metadata.metadata_length), mono: true },
    ],
  });

  const tables: { title: string; columns: string[]; rows: string[][]; numeric: number[] }[] = [
    {
      title: s.schemaTitle,
      columns: [s.colPath, s.colPhysical, s.colLogical, s.colRepetition],
      rows: schemaRows,
      numeric: [],
    },
    {
      title: s.columnChunksTitle,
      columns: [
        s.colPath,
        s.colCodec,
        s.colCompressed,
        s.colUncompressed,
        s.colNulls,
        s.colEncodings,
      ],
      rows: leafRows,
      numeric: [2, 3, 4],
    },
    {
      title: s.rowGroupsTitle,
      columns: [s.colGroup, s.rows, s.colCompressed, s.colUncompressed, s.colCodec],
      rows: groupRows,
      numeric: [0, 1, 2, 3],
    },
  ];
  for (const table of tables) {
    const { shown, rest } = capped(table.rows);
    sections.push({ kind: 'table', ...table, rows: shown });
    if (rest) sections.push({ kind: 'note', tone: 'info', text: s.moreRows(formatNumber(rest)) });
  }

  const pairs = metadata.key_value_metadata ?? [];
  if (pairs.length) {
    const { shown, rest } = capped(pairs);
    sections.push({
      kind: 'rows',
      title: s.keyValueTitle,
      rows: shown.map((pair) => ({
        label: pair.key,
        value: previewText(pair.value ?? ''),
        mono: true,
      })),
    });
    if (rest) sections.push({ kind: 'note', tone: 'info', text: s.moreRows(formatNumber(rest)) });
  }

  return {
    rows: file.rows,
    columns: file.columns.map((column) => ({ name: column.name, type: typeLabel(column.node) })),
    readableColumns: readable.length,
    unreadable: unreadableReason(file),
    readout: {
      summary: {
        tone: blocked.length || external.length ? 'warn' : 'ok',
        text: s.summary(file.rows, file.columns.length, groups.length),
      },
      sections,
    },
  };
}
