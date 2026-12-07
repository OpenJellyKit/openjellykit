import { gzipSync } from 'fflate';
import { describe, expect, it } from 'vitest';
import { parseTable } from '@/engines/csv-table';
import {
  bytesSource,
  cellText,
  exportCsv,
  formatDays,
  formatDecimal,
  formatInterval,
  formatTime,
  formatTimestamp,
  MAX_DECIMAL_SCALE,
  numberText,
  openParquet,
  previewText,
  PREVIEW_CELL_CHARS,
  readCost,
  readPage,
  signedBigInt,
  summarize,
} from './logic';
import { buildSample } from './sample';
import { s } from './strings';
import { listColumn, listValue, writeParquet, type Row, type SchemaSpec } from './writer';

const utf8 = new TextEncoder();

async function open(bytes: Uint8Array) {
  const source = bytesSource(bytes);
  return { source, file: await openParquet(source) };
}

async function page(bytes: Uint8Array, start = 0, count = 100) {
  const { source, file } = await open(bytes);
  return readPage(file, source, start, count);
}

async function csv(bytes: Uint8Array) {
  const { source, file } = await open(bytes);
  return (await exportCsv(file, source)).text();
}

/** Little-endian INT96 as Impala writes it: nanoseconds of the day, then the Julian day. */
function int96(julianDay: number, nanos: bigint): Uint8Array {
  const bytes = new Uint8Array(12);
  const view = new DataView(bytes.buffer);
  view.setBigUint64(0, nanos, true);
  view.setUint32(8, julianDay, true);
  return bytes;
}

describe('formatting values', () => {
  it('writes decimals exactly, with every digit of the scale', () => {
    expect(formatDecimal(1230n, 2)).toBe('12.30');
    expect(formatDecimal(-5n, 2)).toBe('-0.05');
    expect(formatDecimal(0n, 3)).toBe('0.000');
    expect(formatDecimal(12n, 0)).toBe('12');
    expect(formatDecimal(12n, -3)).toBe('12000');
    expect(formatDecimal(0n, -3)).toBe('0');
    // 38 digits: far past what a double holds.
    expect(formatDecimal(12345678901234567890123456789012345678n, 10)).toBe(
      '1234567890123456789012345678.9012345678',
    );
    expect(() => formatDecimal(1n, MAX_DECIMAL_SCALE + 1)).toThrow(s.damaged);
    expect(() => formatDecimal(1n, -(MAX_DECIMAL_SCALE + 1))).toThrow(s.damaged);
    expect(() => formatDecimal(1n, Number.NaN)).toThrow(s.damaged);
  });

  it('reads two’s-complement big-endian integers of any width', () => {
    expect(signedBigInt(new Uint8Array([0x04, 0xce]))).toBe(1230n);
    expect(signedBigInt(new Uint8Array([0xff]))).toBe(-1n);
    expect(signedBigInt(new Uint8Array([0x80, 0x00]))).toBe(-32768n);
    expect(signedBigInt(new Uint8Array([]))).toBe(0n);
    expect(signedBigInt(new Uint8Array(16).fill(0xff))).toBe(-1n);
  });

  it('writes day counts as proleptic Gregorian dates', () => {
    expect(formatDays(0)).toBe('1970-01-01');
    expect(formatDays(-1)).toBe('1969-12-31');
    expect(formatDays(19_723)).toBe('2024-01-01');
    expect(formatDays(11_016)).toBe('2000-02-29');
    expect(formatDays(-719_528)).toBe('0000-01-01');
    expect(formatDays(-719_529)).toBe('-0001-12-31');
    expect(formatDays(2_932_896)).toBe('9999-12-31');
    // The ends of a 32-bit day count, past what a JavaScript Date can hold.
    expect(formatDays(2_147_483_647)).toBe('5881580-07-11');
    expect(formatDays(-2_147_483_648)).toBe('-5877641-06-23');
  });

  it('writes timestamps with every digit of their unit', () => {
    expect(formatTimestamp(0n, 'MILLIS', true)).toBe('1970-01-01T00:00:00.000Z');
    expect(formatTimestamp(1_700_000_000_123_456n, 'MICROS', true)).toBe(
      '2023-11-14T22:13:20.123456Z',
    );
    expect(formatTimestamp(1_700_000_000_123_456_789n, 'NANOS', false)).toBe(
      '2023-11-14T22:13:20.123456789',
    );
    expect(formatTimestamp(-1n, 'MICROS', true)).toBe('1969-12-31T23:59:59.999999Z');
    expect(formatTimestamp(-86_400_000n, 'MILLIS', true)).toBe('1969-12-31T00:00:00.000Z');
  });

  it('writes times of day, and negative counts as numbers', () => {
    expect(formatTime(45_296_789n, 'MILLIS', true)).toBe('12:34:56.789Z');
    expect(formatTime(1n, 'NANOS', false)).toBe('00:00:00.000000001');
    expect(formatTime(-5n, 'MILLIS', false)).toBe('-5');
  });

  it('writes intervals as ISO 8601 durations', () => {
    const bytes = new Uint8Array(12);
    const view = new DataView(bytes.buffer);
    view.setUint32(0, 14, true);
    view.setUint32(4, 3, true);
    view.setUint32(8, 3_723_004, true);
    expect(formatInterval(bytes)).toBe('P14M3DT3723.004S');
    expect(formatInterval(new Uint8Array(12))).toBe('P0M0DT0.000S');
    expect(formatInterval(new Uint8Array([1, 2, 3]))).toBe('AQID');
  });

  it('writes doubles so they read back as the same double', () => {
    expect(numberText(0.1)).toBe('0.1');
    expect(numberText(-0)).toBe('-0');
    expect(numberText(Number.NaN)).toBe('NaN');
    expect(numberText(-Infinity)).toBe('-Infinity');
    expect(numberText(1e21)).toBe('1e+21');
    expect(Number(numberText(0.1 + 0.2))).toBe(0.1 + 0.2);
  });

  it('cuts long preview cells without splitting a surrogate pair', () => {
    expect(previewText('short')).toBe('short');
    const long = `${'a'.repeat(PREVIEW_CELL_CHARS - 1)}😀tail`;
    const cut = previewText(long);
    expect(cut.endsWith('…')).toBe(true);
    expect(cut).toBe(`${'a'.repeat(PREVIEW_CELL_CHARS - 1)}…`);
  });
});

const FLAT: SchemaSpec[] = [
  { name: 'id', physical: 'INT64', repetition: 'REQUIRED' },
  { name: 'name', physical: 'BYTE_ARRAY', repetition: 'OPTIONAL', converted: 'UTF8' },
  { name: 'score', physical: 'DOUBLE', repetition: 'OPTIONAL' },
  { name: 'ok', physical: 'BOOLEAN', repetition: 'OPTIONAL' },
];
const FLAT_ROWS: Row[] = [
  { id: 1n, name: 'Ada', score: 1.5, ok: true },
  { id: 2n, name: null, score: null, ok: false },
  { id: 9_007_199_254_740_993n, name: 'Zoë 東京 😀', score: -0.1, ok: null },
  { id: -3n, name: '', score: 1e300, ok: true },
];

describe('openParquet', () => {
  it('reads the footer: rows, columns, row groups and writer', async () => {
    const bytes = writeParquet({
      columns: FLAT,
      rows: FLAT_ROWS,
      rowGroups: [3, 1],
      createdBy: 'fixture writer 1.0',
      keyValues: [{ key: 'origin', value: 'test' }],
    });
    const { file } = await open(bytes);
    expect(file.rows).toBe(4);
    expect(file.columns.map((column) => column.name)).toEqual(['id', 'name', 'score', 'ok']);
    const summary = summarize(file, bytes.length);
    expect(summary.readout.summary?.text).toBe('4 rows in 4 columns and 2 row groups.');
    expect(summary.columns.map((column) => column.type)).toEqual([
      'INT64',
      'BYTE_ARRAY · UTF8',
      'DOUBLE',
      'BOOLEAN',
    ]);
    const tables = summary.readout.sections.filter((section) => section.kind === 'table');
    expect(tables.map((table) => table.title)).toEqual([
      s.schemaTitle,
      s.columnChunksTitle,
      s.rowGroupsTitle,
    ]);
    const groups = tables[2];
    expect(groups?.kind === 'table' && groups.rows.map((row) => row[1])).toEqual(['3', '1']);
    const chunks = tables[1];
    // Null counts come from the column statistics.
    expect(chunks?.kind === 'table' && chunks.rows.map((row) => row[4])).toEqual([
      '0',
      '1',
      '1',
      '1',
    ]);
    const rows = summary.readout.sections.filter((section) => section.kind === 'rows');
    expect(JSON.stringify(rows)).toContain('fixture writer 1.0');
    expect(JSON.stringify(rows)).toContain('origin');
  });

  it('refuses a file that is not Parquet, in words', async () => {
    await expect(openParquet(bytesSource(utf8.encode('id,name\n1,Ada\n')))).rejects.toThrow(
      s.notParquet,
    );
    await expect(openParquet(bytesSource(new Uint8Array(0)))).rejects.toThrow(s.notParquet);
    const fake = utf8.encode('PAR1 plain text that ends PAR1');
    await expect(openParquet(bytesSource(fake))).rejects.toThrow(s.damaged);
  });

  it('says so for an encrypted footer', async () => {
    const bytes = writeParquet({ columns: FLAT, rows: FLAT_ROWS });
    bytes.set(utf8.encode('PARE'), bytes.length - 4);
    await expect(openParquet(bytesSource(bytes))).rejects.toThrow(s.encrypted);
  });

  it('refuses a footer that claims more bytes than the file has', async () => {
    const bytes = writeParquet({ columns: FLAT, rows: FLAT_ROWS });
    new DataView(bytes.buffer).setUint32(bytes.length - 8, 0xffff_fff0, true);
    await expect(openParquet(bytesSource(bytes))).rejects.toThrow(s.damaged);
  });

  it('refuses a file cut short', async () => {
    const bytes = writeParquet({ columns: FLAT, rows: FLAT_ROWS });
    await expect(openParquet(bytesSource(bytes.slice(0, bytes.length - 20)))).rejects.toThrow(
      s.notParquet,
    );
  });

  it('refuses row groups whose row counts do not add up to the file’s', async () => {
    // Four rows, but the second group claims 5,000,000: the export would write millions of
    // empty rows that are not in the file.
    const bytes = writeParquet({ columns: FLAT, rows: FLAT_ROWS, rowGroups: [3, 5_000_000] });
    await expect(openParquet(bytesSource(bytes))).rejects.toMatchObject({
      message: s.damaged,
      detail: s.rowCountsDisagree,
    });
  });

  it('refuses rows the footer promises but the column chunks do not hold', async () => {
    const bytes = writeParquet({ columns: FLAT, rows: FLAT_ROWS });
    const { source, file } = await open(bytes);
    const group = file.metadata.row_groups[0];
    if (!group) throw new Error('fixture has no row group');
    group.num_rows = 7n;
    file.metadata.num_rows = 7n;
    file.rows = 7;
    const damaged = { message: s.damaged, detail: s.rowsMissing };
    await expect(readPage(file, source, 0, 10)).rejects.toMatchObject(damaged);
    await expect(exportCsv(file, source)).rejects.toMatchObject(damaged);
  });

  it('refuses schema metadata with an out-of-bounds decimal scale', async () => {
    const hugePositive = writeParquet({
      columns: [
        {
          name: 'd',
          physical: 'INT32',
          repetition: 'REQUIRED',
          logical: { type: 'DECIMAL', scale: 100_000_000, precision: 9 },
        },
      ],
      rows: [{ d: 1 }],
    });
    const hugeNegative = writeParquet({
      columns: [
        {
          name: 'd',
          physical: 'INT32',
          repetition: 'REQUIRED',
          converted: 'DECIMAL',
          scale: -100_000_000,
          precision: 9,
        },
      ],
      rows: [{ d: 1 }],
    });
    await expect(openParquet(bytesSource(hugePositive))).rejects.toThrow(s.damaged);
    await expect(openParquet(bytesSource(hugeNegative))).rejects.toThrow(s.damaged);
  });
});

describe('readPage', () => {
  it('reads one page of rows with nulls kept apart from empty strings', async () => {
    const result = await page(writeParquet({ columns: FLAT, rows: FLAT_ROWS, rowGroups: [3, 1] }));
    expect(result.start).toBe(0);
    expect(result.end).toBe(4);
    expect(result.cells).toEqual([
      ['1', 'Ada', '1.5', 'true'],
      ['2', null, null, 'false'],
      ['9007199254740993', 'Zoë 東京 😀', '-0.1', null],
      ['-3', '', '1e+300', 'true'],
    ]);
  });

  it('reads only the requested range, across row groups', async () => {
    const rows = Array.from({ length: 250 }, (_, i) => ({ id: BigInt(i), name: `r${i}` }));
    const bytes = writeParquet({
      columns: FLAT.slice(0, 2),
      rows,
      rowGroups: [100, 100, 50],
    });
    const result = await page(bytes, 95, 10);
    expect(result.cells.map((row) => row[0])).toEqual([
      '95',
      '96',
      '97',
      '98',
      '99',
      '100',
      '101',
      '102',
      '103',
      '104',
    ]);
    const last = await page(bytes, 245, 50);
    expect(last.end).toBe(250);
    expect(last.cells).toHaveLength(5);
    const past = await page(bytes, 900, 50);
    expect(past.cells).toHaveLength(0);
  });

  it('reads Snappy and GZIP column chunks', async () => {
    const bytes = writeParquet({
      columns: FLAT,
      rows: FLAT_ROWS,
      codecs: { id: 'SNAPPY', name: 'GZIP', score: 'SNAPPY', ok: 'GZIP' },
      compress: { GZIP: (input) => gzipSync(input) },
    });
    const result = await page(bytes);
    expect(result.cells[2]).toEqual(['9007199254740993', 'Zoë 東京 😀', '-0.1', null]);
  });

  it('turns every annotated type into its stated text form', async () => {
    const decimalBytes = (value: bigint, size: number) => {
      const out = new Uint8Array(size);
      let rest = BigInt.asUintN(size * 8, value);
      for (let i = size - 1; i >= 0; i--) {
        out[i] = Number(rest & 0xffn);
        rest >>= 8n;
      }
      return out;
    };
    const uuid = Uint8Array.from([
      0x12, 0x3e, 0x45, 0x67, 0xe8, 0x9b, 0x12, 0xd3, 0xa4, 0x56, 0x42, 0x66, 0x14, 0x17, 0x40,
      0x00,
    ]);
    const interval = new Uint8Array(12);
    new DataView(interval.buffer).setUint32(0, 2, true);
    const columns: SchemaSpec[] = [
      {
        name: 'd32',
        physical: 'INT32',
        repetition: 'REQUIRED',
        converted: 'DECIMAL',
        scale: 2,
        precision: 9,
      },
      {
        name: 'd64',
        physical: 'INT64',
        repetition: 'REQUIRED',
        logical: { type: 'DECIMAL', scale: 4, precision: 18 },
      },
      {
        name: 'dfix',
        physical: 'FIXED_LEN_BYTE_ARRAY',
        typeLength: 16,
        repetition: 'REQUIRED',
        logical: { type: 'DECIMAL', scale: 10, precision: 38 },
      },
      { name: 'day', physical: 'INT32', repetition: 'REQUIRED', converted: 'DATE' },
      {
        name: 'ts_us',
        physical: 'INT64',
        repetition: 'REQUIRED',
        logical: { type: 'TIMESTAMP', utc: true, unit: 'MICROS' },
      },
      {
        name: 'ts_ns_local',
        physical: 'INT64',
        repetition: 'REQUIRED',
        logical: { type: 'TIMESTAMP', utc: false, unit: 'NANOS' },
      },
      { name: 'ts_ms', physical: 'INT64', repetition: 'REQUIRED', converted: 'TIMESTAMP_MILLIS' },
      { name: 'legacy', physical: 'INT96', repetition: 'REQUIRED' },
      { name: 'clock', physical: 'INT32', repetition: 'REQUIRED', converted: 'TIME_MILLIS' },
      { name: 'blob', physical: 'BYTE_ARRAY', repetition: 'REQUIRED' },
      { name: 'json', physical: 'BYTE_ARRAY', repetition: 'REQUIRED', converted: 'JSON' },
      { name: 'kind', physical: 'BYTE_ARRAY', repetition: 'REQUIRED', converted: 'ENUM' },
      {
        name: 'uuid',
        physical: 'FIXED_LEN_BYTE_ARRAY',
        typeLength: 16,
        repetition: 'REQUIRED',
        logical: { type: 'UUID' },
      },
      {
        name: 'u64',
        physical: 'INT64',
        repetition: 'REQUIRED',
        logical: { type: 'INTEGER', bitWidth: 64, signed: false },
      },
      { name: 'f32', physical: 'FLOAT', repetition: 'REQUIRED' },
      {
        name: 'span',
        physical: 'FIXED_LEN_BYTE_ARRAY',
        typeLength: 12,
        repetition: 'REQUIRED',
        converted: 'INTERVAL',
      },
      { name: 'bson', physical: 'BYTE_ARRAY', repetition: 'REQUIRED', converted: 'BSON' },
    ];
    const row: Row = {
      d32: -12345,
      d64: 123_456_789_012_345_678n,
      dfix: decimalBytes(-12345678901234567890123456789012345678n, 16),
      day: 19_723,
      ts_us: 1_700_000_000_123_456n,
      ts_ns_local: 1_700_000_000_123_456_789n,
      ts_ms: 1_700_000_000_007n,
      // Julian day 2460263 is 2023-11-14.
      legacy: int96(2_460_263, 80_000_000_000_123n),
      clock: 45_296_789,
      blob: Uint8Array.from([0, 255, 16, 32]),
      json: '{"a": [1, 2.50]}',
      kind: 'SMALL',
      uuid,
      u64: -1n,
      f32: 0.1,
      span: interval,
      bson: Uint8Array.from([5, 0, 0, 0, 0]),
    };
    const result = await page(writeParquet({ columns, rows: [row] }));
    expect(result.cells[0]).toEqual([
      '-123.45',
      '12345678901234.5678',
      '-1234567890123456789012345678.9012345678',
      '2024-01-01',
      '2023-11-14T22:13:20.123456Z',
      '2023-11-14T22:13:20.123456789',
      '2023-11-14T22:13:20.007Z',
      '2023-11-14T22:13:20.000000123',
      '12:34:56.789Z',
      'AP8QIA==',
      '{"a": [1, 2.50]}',
      'SMALL',
      '123e4567-e89b-12d3-a456-426614174000',
      '18446744073709551615',
      // A float32 written out at the precision it was read in.
      String(Math.fround(0.1)),
      'P2M0DT0.000S',
      'BQAAAAA=',
    ]);
    expect(result.columns.map((column) => column.type).slice(0, 5)).toEqual([
      'INT32 · DECIMAL(9, 2)',
      'INT64 · DECIMAL(18, 4)',
      'FIXED_LEN_BYTE_ARRAY · DECIMAL(38, 10)',
      'INT32 · DATE',
      'INT64 · TIMESTAMP(MICROS, isAdjustedToUTC=true)',
    ]);
  });

  it('writes lists, maps and structs as JSON that keeps exact numbers', async () => {
    const columns: SchemaSpec[] = [
      listColumn('tags', { physical: 'BYTE_ARRAY', converted: 'UTF8' }),
      listColumn('prices', {
        physical: 'INT64',
        logical: { type: 'DECIMAL', scale: 2, precision: 18 },
      }),
      {
        name: 'props',
        repetition: 'OPTIONAL',
        converted: 'MAP',
        children: [
          {
            name: 'key_value',
            repetition: 'REPEATED',
            children: [
              { name: 'key', physical: 'BYTE_ARRAY', repetition: 'REQUIRED', converted: 'UTF8' },
              { name: 'value', physical: 'INT32', repetition: 'OPTIONAL', converted: 'DATE' },
            ],
          },
        ],
      },
      {
        name: 'point',
        repetition: 'OPTIONAL',
        children: [
          { name: 'x', physical: 'DOUBLE', repetition: 'REQUIRED' },
          { name: 'label', physical: 'BYTE_ARRAY', repetition: 'OPTIONAL', converted: 'UTF8' },
          { name: 'raw', physical: 'BYTE_ARRAY', repetition: 'OPTIONAL' },
        ],
      },
      { name: 'codes', physical: 'INT32', repetition: 'REPEATED' },
    ];
    const rows: Row[] = [
      {
        tags: listValue(['a', null, 'c "q"']),
        prices: listValue([1999n, -5n]),
        props: {
          key_value: [
            { key: 'start', value: 0 },
            { key: 'none', value: null },
          ],
        },
        point: { x: Number.NaN, label: 'é', raw: Uint8Array.from([1, 2]) },
        codes: [7, 8],
      },
      { tags: listValue([]), prices: null, props: null, point: null, codes: [] },
    ];
    const result = await page(writeParquet({ columns, rows }));
    expect(result.cells[0]).toEqual([
      '["a",null,"c \\"q\\""]',
      '[19.99,-0.05]',
      '{"start":"1970-01-01","none":null}',
      '{"x":"NaN","label":"é","raw":"AQI="}',
      '[7,8]',
    ]);
    expect(result.cells[1]).toEqual(['[]', null, null, null, '[]']);
    for (const cell of result.cells[0] ?? []) expect(() => JSON.parse(cell ?? '')).not.toThrow();
    expect(result.columns.map((column) => column.type)).toEqual([
      'LIST',
      'LIST',
      'MAP',
      'group',
      'repeated INT32',
    ]);
  });

  it('keeps a column named __proto__ and a struct field of that name', async () => {
    const columns: SchemaSpec[] = [
      { name: '__proto__', physical: 'INT32', repetition: 'REQUIRED' },
      {
        name: 'nested',
        repetition: 'REQUIRED',
        children: [{ name: 'constructor', physical: 'INT32', repetition: 'REQUIRED' }],
      },
    ];
    const result = await page(
      writeParquet({ columns, rows: [{ ['__proto__']: 5, nested: { constructor: 6 } }] }),
    );
    expect(result.columns[0]?.name).toBe('__proto__');
    expect(result.cells[0]).toEqual(['5', '{"constructor":6}']);
  });

  it('shows the schema of a file whose rows use an unsupported codec, and names the codec', async () => {
    const bytes = writeParquet({
      columns: FLAT,
      rows: FLAT_ROWS,
      codecs: { id: 'ZSTD', name: 'ZSTD', score: 'ZSTD', ok: 'ZSTD' },
      compress: { ZSTD: (input) => input },
    });
    const { source, file } = await open(bytes);
    const summary = summarize(file, bytes.length);
    expect(summary.readableColumns).toBe(0);
    expect(summary.readout.summary?.tone).toBe('warn');
    const notes = summary.readout.sections.filter((section) => section.kind === 'note');
    expect(notes[0]?.kind === 'note' && notes[0].text).toBe(
      s.codecBlocked('ZSTD', 'id, name, score, ok', 0),
    );
    expect(summary.columns).toHaveLength(4);
    await expect(readPage(file, source, 0, 10)).rejects.toThrow(s.noReadableColumns('ZSTD'));
    await expect(exportCsv(file, source)).rejects.toThrow(s.noReadableColumns('ZSTD'));
  });

  it('shows the readable columns when only some use an unsupported codec', async () => {
    const bytes = writeParquet({
      columns: FLAT,
      rows: FLAT_ROWS,
      codecs: { name: 'BROTLI', ok: 'LZ4_RAW' },
      compress: { BROTLI: (input) => input, LZ4_RAW: (input) => input },
    });
    const { source, file } = await open(bytes);
    const summary = summarize(file, bytes.length);
    expect(summary.readableColumns).toBe(2);
    const note = summary.readout.sections.find((section) => section.kind === 'note');
    expect(note?.kind === 'note' && note.text).toBe(
      s.codecBlocked('BROTLI, LZ4_RAW', 'name, ok', 2),
    );
    const result = await readPage(file, source, 0, 10);
    expect(result.columns.map((column) => column.name)).toEqual(['id', 'score']);
    expect(result.cells[1]).toEqual(['2', null]);
  });

  it('refuses to decode a row group larger than its limit', async () => {
    const bytes = writeParquet({ columns: FLAT, rows: FLAT_ROWS });
    const { source, file } = await open(bytes);
    const chunk = file.metadata.row_groups[0]?.columns[0]?.meta_data;
    if (!chunk) throw new Error('fixture has no chunk');
    chunk.total_uncompressed_size = 600n * 1024n * 1024n;
    expect(readCost(file, ['id'], 0, 1)).toBe(600 * 1024 * 1024);
    await expect(readPage(file, source, 0, 1)).rejects.toThrow(
      s.rowGroupTooLarge('600 MB', '512 MB'),
    );
  });
});

describe('exportCsv', () => {
  it('writes a header and every row, quoting what needs it, nulls as empty cells', async () => {
    const text = await csv(
      writeParquet({
        columns: FLAT,
        rows: [...FLAT_ROWS, { id: 4n, name: 'line\nbreak, "quoted"', score: 2, ok: true }],
        rowGroups: [2, 3],
      }),
    );
    expect(text).toBe(
      [
        'id,name,score,ok',
        '1,Ada,1.5,true',
        '2,,,false',
        '9007199254740993,Zoë 東京 😀,-0.1,',
        '-3,,1e+300,true',
        '4,"line\nbreak, ""quoted""",2,true',
        '',
      ].join('\n'),
    );
  });

  it('round-trips through a CSV reader cell for cell', async () => {
    const rows = Array.from({ length: 300 }, (_, i) => ({
      id: BigInt(i) * 1_000_000_007n,
      name: i % 7 === 0 ? null : `n,"${i}"\r\n😀`,
      score: i / 3,
      ok: i % 2 === 0,
    }));
    const text = await csv(writeParquet({ columns: FLAT, rows, rowGroups: [128, 128, 44] }));
    const table = parseTable(text, 'comma');
    expect(table.rows).toHaveLength(301);
    rows.forEach((row, i) => {
      expect(table.rows[i + 1]?.cells).toEqual([
        row.id.toString(),
        row.name ?? '',
        String(row.score),
        String(row.ok),
      ]);
    });
  });

  it('writes a header alone for a file with no rows', async () => {
    expect(await csv(writeParquet({ columns: FLAT, rows: [], rowGroups: [] }))).toBe(
      'id,name,score,ok\n',
    );
  });

  it('reports progress and stops when cancelled', async () => {
    const rows = Array.from({ length: 30 }, (_, i) => ({ id: BigInt(i) }));
    const bytes = writeParquet({ columns: FLAT.slice(0, 1), rows, rowGroups: [10, 10, 10] });
    const { source, file } = await open(bytes);
    const seen: number[] = [];
    await exportCsv(file, source, { onProgress: (fraction) => void seen.push(fraction) });
    expect(seen.map((fraction) => fraction.toFixed(2))).toEqual(['0.33', '0.67', '1.00']);

    const controller = new AbortController();
    const run = exportCsv(file, source, {
      signal: controller.signal,
      onProgress: () => controller.abort(),
    });
    await expect(run).rejects.toMatchObject({ name: 'AbortError' });
  });
});

describe('values a reviewer checked against an independent reader', () => {
  it('writes negative and tiny decimals of every physical type exactly', async () => {
    const columns: SchemaSpec[] = [
      {
        name: 'bytes',
        physical: 'BYTE_ARRAY',
        repetition: 'OPTIONAL',
        converted: 'DECIMAL',
        scale: 3,
        precision: 25,
        logical: { type: 'DECIMAL', scale: 3, precision: 25 },
      },
      {
        name: 'fixed',
        physical: 'FIXED_LEN_BYTE_ARRAY',
        typeLength: 5,
        repetition: 'REQUIRED',
        logical: { type: 'DECIMAL', scale: 4, precision: 11 },
      },
      {
        name: 'int',
        physical: 'INT32',
        repetition: 'REQUIRED',
        converted: 'DECIMAL',
        scale: 6,
        precision: 9,
      },
    ];
    const rows: Row[] = [
      {
        bytes: Uint8Array.from([0xff]),
        fixed: Uint8Array.from([255, 255, 255, 255, 251]),
        int: -5,
      },
      { bytes: Uint8Array.from([0, 5]), fixed: Uint8Array.from([0, 0, 0, 0, 5]), int: 5 },
      // −2⁷¹ in nine bytes, and the most negative five-byte value.
      {
        bytes: Uint8Array.from([0x80, 0, 0, 0, 0, 0, 0, 0, 0]),
        fixed: Uint8Array.from([0x80, 0, 0, 0, 0]),
        int: 0,
      },
      { bytes: null, fixed: Uint8Array.from([0, 0, 0, 0, 0]), int: -999_999_999 },
    ];
    const result = await page(writeParquet({ columns, rows, codecs: { bytes: 'SNAPPY' } }));
    expect(result.cells).toEqual([
      ['-0.001', '-0.0005', '-0.000005'],
      ['0.005', '0.0005', '0.000005'],
      ['-2361183241434822606.848', '-54975581.3888', '0.000000'],
      [null, '0.0000', '-999.999999'],
    ]);
  });

  it('writes timestamps before 1970 in every unit, INT96 included', async () => {
    const columns: SchemaSpec[] = [
      { name: 'ms', physical: 'INT64', repetition: 'REQUIRED', converted: 'TIMESTAMP_MILLIS' },
      {
        name: 'us',
        physical: 'INT64',
        repetition: 'REQUIRED',
        logical: { type: 'TIMESTAMP', utc: false, unit: 'MICROS' },
      },
      {
        name: 'ns',
        physical: 'INT64',
        repetition: 'REQUIRED',
        logical: { type: 'TIMESTAMP', utc: true, unit: 'NANOS' },
      },
      { name: 'legacy', physical: 'INT96', repetition: 'OPTIONAL' },
    ];
    const rows: Row[] = [
      { ms: -1n, us: -1_500_000n, ns: -1n, legacy: int96(2_440_587, 86_399_999_999_999n) },
      // The earliest nanosecond timestamp a signed 64-bit count holds, and 1900-01-01 in INT96.
      { ms: -86_400_001n, us: -1n, ns: -9_223_372_036_854_775_807n, legacy: int96(2_415_021, 0n) },
      { ms: -62_135_596_800_000n, us: 0n, ns: 0n, legacy: null },
    ];
    const result = await page(writeParquet({ columns, rows }));
    expect(result.cells).toEqual([
      [
        '1969-12-31T23:59:59.999Z',
        '1969-12-31T23:59:58.500000',
        '1969-12-31T23:59:59.999999999Z',
        '1969-12-31T23:59:59.999999999',
      ],
      [
        '1969-12-30T23:59:59.999Z',
        '1969-12-31T23:59:59.999999',
        '1677-09-21T00:12:43.145224193Z',
        '1900-01-01T00:00:00.000000000',
      ],
      [
        '0001-01-01T00:00:00.000Z',
        '1970-01-01T00:00:00.000000',
        '1970-01-01T00:00:00.000000000Z',
        null,
      ],
    ]);
  });

  it('keeps unsigned 64-bit values above 2^63 in an optional UINT_64 column', async () => {
    const columns: SchemaSpec[] = [
      { name: 'u', physical: 'INT64', repetition: 'OPTIONAL', converted: 'UINT_64' },
    ];
    const rows: Row[] = [{ u: -1n }, { u: null }, { u: -9_223_372_036_854_775_807n }, { u: 5n }];
    const bytes = writeParquet({ columns, rows });
    expect((await page(bytes)).cells).toEqual([
      ['18446744073709551615'],
      [null],
      ['9223372036854775809'],
      ['5'],
    ]);
    expect(await csv(bytes)).toBe('u\n18446744073709551615\n""\n9223372036854775809\n5\n');
  });

  it('writes text that looks like a formula as it is, like every CSV the site writes', async () => {
    const columns: SchemaSpec[] = [
      { name: 'formula', physical: 'BYTE_ARRAY', repetition: 'REQUIRED', converted: 'UTF8' },
    ];
    const values = ['=1+1', '+SUM(A1)', '-2', '@x', '=HYPERLINK("a","b")'];
    const text = await csv(writeParquet({ columns, rows: values.map((formula) => ({ formula })) }));
    expect(text).toBe('formula\n=1+1\n+SUM(A1)\n-2\n@x\n"=HYPERLINK(""a"",""b"")"\n');
    expect(
      parseTable(text, 'comma')
        .rows.slice(1)
        .map((row) => row.cells[0]),
    ).toEqual(values);
  });

  it('opens a schema of thousands of columns, with Unicode names, and caps its tables', async () => {
    const columns: SchemaSpec[] = Array.from({ length: 3_000 }, (_, i) => ({
      name: i === 0 ? 'température °C 東京' : `c${i}`,
      physical: 'INT32' as const,
      repetition: 'REQUIRED' as const,
    }));
    const row: Row = Object.fromEntries(columns.map((column, i) => [column.name, i]));
    const bytes = writeParquet({ columns, rows: [row, row] });
    const { source, file } = await open(bytes);
    const summary = summarize(file, bytes.length);
    expect(summary.columns).toHaveLength(3_000);
    const tables = summary.readout.sections.filter((section) => section.kind === 'table');
    expect(tables.every((table) => table.kind === 'table' && table.rows.length <= 500)).toBe(true);
    expect(JSON.stringify(summary.readout)).toContain(s.moreRows('2,500'));
    const result = await readPage(file, source, 1, 1);
    expect(result.cells[0]).toHaveLength(3_000);
    expect(result.cells[0]?.[2_999]).toBe('2999');
    expect((await csv(bytes)).startsWith('température °C 東京,c1,')).toBe(true);
  });
});

describe('cellText', () => {
  it('returns null only for nulls', async () => {
    const { file } = await open(writeParquet({ columns: FLAT, rows: FLAT_ROWS }));
    const node = file.columns[1]?.node;
    if (!node) throw new Error('no column');
    expect(cellText(null, node)).toBeNull();
    expect(cellText(undefined, node)).toBeNull();
    expect(cellText('', node)).toBe('');
  });
});

describe('the sample', () => {
  it('is a valid file the tool reads end to end', async () => {
    const bytes = buildSample();
    const { source, file } = await open(bytes);
    const summary = summarize(file, bytes.length);
    expect(summary.readableColumns).toBe(file.columns.length);
    expect(summary.rows).toBeGreaterThan(50);
    const first = await readPage(file, source, 0, 5);
    expect(first.cells).toHaveLength(5);
    const text = await (await exportCsv(file, source)).text();
    expect(text.split('\n')).toHaveLength(summary.rows + 2);
  });
});
