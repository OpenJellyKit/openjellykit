/**
 * A small Parquet writer: enough of the format to build the sample file and the test fixtures.
 *
 * It writes one version-1 data page per column chunk, PLAIN values, RLE levels, any schema tree
 * (structs, lists, maps, repeated fields) shredded into definition and repetition levels, and
 * column chunks either uncompressed, Snappy-compressed (as literals only) or compressed by a
 * function the caller supplies. The reader never uses it.
 */

export type PhysicalType =
  | 'BOOLEAN'
  | 'INT32'
  | 'INT64'
  | 'INT96'
  | 'FLOAT'
  | 'DOUBLE'
  | 'BYTE_ARRAY'
  | 'FIXED_LEN_BYTE_ARRAY';

export type Repetition = 'REQUIRED' | 'OPTIONAL' | 'REPEATED';

export type Codec =
  'UNCOMPRESSED' | 'SNAPPY' | 'GZIP' | 'LZO' | 'BROTLI' | 'LZ4' | 'ZSTD' | 'LZ4_RAW';

export type LogicalSpec =
  | { type: 'STRING' | 'MAP' | 'LIST' | 'ENUM' | 'DATE' | 'JSON' | 'BSON' | 'UUID' | 'FLOAT16' }
  | { type: 'DECIMAL'; scale: number; precision: number }
  | { type: 'TIME' | 'TIMESTAMP'; utc: boolean; unit: 'MILLIS' | 'MICROS' | 'NANOS' }
  | { type: 'INTEGER'; bitWidth: number; signed: boolean };

type Annotations = {
  name: string;
  repetition: Repetition;
  /** Converted type, by its Parquet name. */
  converted?: string;
  logical?: LogicalSpec;
  scale?: number;
  precision?: number;
};

export type LeafSpec = Annotations & { physical: PhysicalType; typeLength?: number };
export type GroupSpec = Annotations & { children: SchemaSpec[] };
export type SchemaSpec = LeafSpec | GroupSpec;

/** A row is an object keyed by top-level column name; nested values follow the schema exactly. */
export type Row = Record<string, unknown>;

export type WriteOptions = {
  columns: SchemaSpec[];
  rows: Row[];
  /** Rows per row group, in order. Default: all rows in one group. */
  rowGroups?: number[];
  /** Codec for each leaf column, by dotted path. Default UNCOMPRESSED. */
  codecs?: Record<string, Codec>;
  /** Compressors for codecs other than UNCOMPRESSED and SNAPPY. */
  compress?: Partial<Record<Codec, (bytes: Uint8Array) => Uint8Array>>;
  keyValues?: { key: string; value: string }[];
  createdBy?: string;
};

const TYPE_IDS: Record<PhysicalType, number> = {
  BOOLEAN: 0,
  INT32: 1,
  INT64: 2,
  INT96: 3,
  FLOAT: 4,
  DOUBLE: 5,
  BYTE_ARRAY: 6,
  FIXED_LEN_BYTE_ARRAY: 7,
};
const REPETITION_IDS: Record<Repetition, number> = { REQUIRED: 0, OPTIONAL: 1, REPEATED: 2 };
const CONVERTED_IDS: Record<string, number> = {
  UTF8: 0,
  MAP: 1,
  MAP_KEY_VALUE: 2,
  LIST: 3,
  ENUM: 4,
  DECIMAL: 5,
  DATE: 6,
  TIME_MILLIS: 7,
  TIME_MICROS: 8,
  TIMESTAMP_MILLIS: 9,
  TIMESTAMP_MICROS: 10,
  UINT_8: 11,
  UINT_16: 12,
  UINT_32: 13,
  UINT_64: 14,
  INT_8: 15,
  INT_16: 16,
  INT_32: 17,
  INT_64: 18,
  JSON: 19,
  BSON: 20,
  INTERVAL: 21,
};
const CODEC_IDS: Record<Codec, number> = {
  UNCOMPRESSED: 0,
  SNAPPY: 1,
  GZIP: 2,
  LZO: 3,
  BROTLI: 4,
  LZ4: 5,
  ZSTD: 6,
  LZ4_RAW: 7,
};

/* ---- Thrift compact protocol ---- */

type TField =
  | [number, 'bool', boolean]
  | [number, 'byte', number]
  | [number, 'i32', number]
  | [number, 'i64', bigint | number]
  | [number, 'bin', Uint8Array | string]
  | [number, 'struct', TField[]]
  | [number, 'list', TList];

type TList =
  | { type: 'i32'; items: number[] }
  | { type: 'bin'; items: string[] }
  | { type: 'struct'; items: TField[][] };

const utf8 = new TextEncoder();

class Bytes {
  private parts: number[] = [];
  byte(value: number) {
    this.parts.push(value & 0xff);
  }
  raw(bytes: Uint8Array) {
    for (const value of bytes) this.parts.push(value);
  }
  varint(value: bigint) {
    let rest = value;
    while (rest >= 0x80n) {
      this.parts.push(Number(rest & 0x7fn) | 0x80);
      rest >>= 7n;
    }
    this.parts.push(Number(rest));
  }
  zigzag(value: bigint | number) {
    const n = BigInt(value);
    this.varint(n >= 0n ? n << 1n : (-n << 1n) - 1n);
  }
  done(): Uint8Array {
    return Uint8Array.from(this.parts);
  }
}

const COMPACT = { bool: 1, byte: 3, i32: 5, i64: 6, bin: 8, list: 9, struct: 12 } as const;

function writeStruct(out: Bytes, fields: TField[]) {
  let last = 0;
  for (const field of fields) {
    const [id, kind] = field;
    const type = kind === 'bool' ? (field[2] ? 1 : 2) : COMPACT[kind];
    const delta = id - last;
    if (delta > 0 && delta <= 15) out.byte((delta << 4) | type);
    else {
      out.byte(type);
      out.zigzag(id);
    }
    last = id;
    writeValue(out, field);
  }
  out.byte(0);
}

function writeValue(out: Bytes, field: TField) {
  switch (field[1]) {
    case 'bool':
      return;
    case 'byte':
      out.byte(field[2]);
      return;
    case 'i32':
    case 'i64':
      out.zigzag(field[2]);
      return;
    case 'bin': {
      const bytes = typeof field[2] === 'string' ? utf8.encode(field[2]) : field[2];
      out.varint(BigInt(bytes.length));
      out.raw(bytes);
      return;
    }
    case 'struct':
      writeStruct(out, field[2]);
      return;
    case 'list': {
      const list = field[2];
      const size = list.items.length;
      const type = COMPACT[list.type];
      if (size < 15) out.byte((size << 4) | type);
      else {
        out.byte(0xf0 | type);
        out.varint(BigInt(size));
      }
      if (list.type === 'i32') for (const item of list.items) out.zigzag(item);
      else if (list.type === 'bin')
        for (const item of list.items) writeValue(out, [0, 'bin', item]);
      else for (const item of list.items) writeStruct(out, item);
      return;
    }
  }
}

function thrift(fields: TField[]): Uint8Array {
  const out = new Bytes();
  writeStruct(out, fields);
  return out.done();
}

/* ---- Schema ---- */

const isGroup = (spec: SchemaSpec): spec is GroupSpec => 'children' in spec;

function logicalFields(logical: LogicalSpec): TField {
  const unit = (u: 'MILLIS' | 'MICROS' | 'NANOS'): TField => [
    2,
    'struct',
    [[u === 'MILLIS' ? 1 : u === 'MICROS' ? 2 : 3, 'struct', []]],
  ];
  switch (logical.type) {
    case 'STRING':
      return [1, 'struct', []];
    case 'MAP':
      return [2, 'struct', []];
    case 'LIST':
      return [3, 'struct', []];
    case 'ENUM':
      return [4, 'struct', []];
    case 'DECIMAL':
      return [
        5,
        'struct',
        [
          [1, 'i32', logical.scale],
          [2, 'i32', logical.precision],
        ],
      ];
    case 'DATE':
      return [6, 'struct', []];
    case 'TIME':
      return [7, 'struct', [[1, 'bool', logical.utc], unit(logical.unit)]];
    case 'TIMESTAMP':
      return [8, 'struct', [[1, 'bool', logical.utc], unit(logical.unit)]];
    case 'INTEGER':
      return [
        10,
        'struct',
        [
          [1, 'byte', logical.bitWidth],
          [2, 'bool', logical.signed],
        ],
      ];
    case 'JSON':
      return [12, 'struct', []];
    case 'BSON':
      return [13, 'struct', []];
    case 'UUID':
      return [14, 'struct', []];
    case 'FLOAT16':
      return [15, 'struct', []];
  }
}

function schemaElements(specs: SchemaSpec[]): TField[][] {
  const out: TField[][] = [
    [
      [4, 'bin', 'schema'],
      [5, 'i32', specs.length],
    ],
  ];
  const visit = (spec: SchemaSpec) => {
    const fields: TField[] = [];
    if (!isGroup(spec)) {
      fields.push([1, 'i32', TYPE_IDS[spec.physical]]);
      if (spec.typeLength !== undefined) fields.push([2, 'i32', spec.typeLength]);
    }
    fields.push([3, 'i32', REPETITION_IDS[spec.repetition]]);
    fields.push([4, 'bin', spec.name]);
    if (isGroup(spec)) fields.push([5, 'i32', spec.children.length]);
    if (spec.converted !== undefined) {
      const id = CONVERTED_IDS[spec.converted];
      if (id === undefined) throw new Error(`Unknown converted type ${spec.converted}`);
      fields.push([6, 'i32', id]);
    }
    if (spec.scale !== undefined) fields.push([7, 'i32', spec.scale]);
    if (spec.precision !== undefined) fields.push([8, 'i32', spec.precision]);
    if (spec.logical) fields.push([10, 'struct', [logicalFields(spec.logical)]]);
    out.push(fields);
    if (isGroup(spec)) spec.children.forEach(visit);
  };
  specs.forEach(visit);
  return out;
}

/* ---- Shredding ---- */

type LeafColumn = {
  spec: LeafSpec;
  path: string[];
  maxDef: number;
  maxRep: number;
  def: number[];
  rep: number[];
  values: unknown[];
};

function leafColumns(specs: SchemaSpec[]): LeafColumn[] {
  const leaves: LeafColumn[] = [];
  const visit = (spec: SchemaSpec, path: string[], def: number, rep: number) => {
    const d = def + (spec.repetition === 'REQUIRED' ? 0 : 1);
    const r = rep + (spec.repetition === 'REPEATED' ? 1 : 0);
    const here = [...path, spec.name];
    if (isGroup(spec)) spec.children.forEach((child) => visit(child, here, d, r));
    else leaves.push({ spec, path: here, maxDef: d, maxRep: r, def: [], rep: [], values: [] });
  };
  specs.forEach((spec) => visit(spec, [], 0, 0));
  return leaves;
}

function shredRow(specs: SchemaSpec[], row: Row, leaves: LeafColumn[]) {
  const byPath = new Map(leaves.map((leaf) => [leaf.path.join('.'), leaf]));
  const leavesUnder = (path: string[]) =>
    leaves.filter((leaf) => leaf.path.slice(0, path.length).join('.') === path.join('.'));

  const emitMissing = (path: string[], def: number, rep: number) => {
    for (const leaf of leavesUnder(path)) {
      leaf.def.push(def);
      leaf.rep.push(rep);
    }
  };

  const defined = (
    spec: SchemaSpec,
    path: string[],
    value: unknown,
    def: number,
    rep: number,
    depth: number,
  ) => {
    if (!isGroup(spec)) {
      const leaf = byPath.get(path.join('.'));
      if (!leaf) throw new Error('missing leaf');
      leaf.def.push(def);
      leaf.rep.push(rep);
      leaf.values.push(value);
      return;
    }
    // Every child belongs to the same record, so each starts at the incoming repetition level.
    const record = value as Record<string, unknown>;
    for (const child of spec.children)
      shred(child, [...path, child.name], record[child.name], def, rep, depth);
  };

  const shred = (
    spec: SchemaSpec,
    path: string[],
    value: unknown,
    def: number,
    rep: number,
    depth: number,
  ) => {
    if (spec.repetition === 'REPEATED') {
      const items = (value ?? []) as unknown[];
      if (items.length === 0) {
        emitMissing(path, def, rep);
        return;
      }
      items.forEach((item, index) =>
        defined(spec, path, item, def + 1, index === 0 ? rep : depth + 1, depth + 1),
      );
      return;
    }
    if (spec.repetition === 'OPTIONAL') {
      if (value === null || value === undefined) emitMissing(path, def, rep);
      else defined(spec, path, value, def + 1, rep, depth);
      return;
    }
    defined(spec, path, value, def, rep, depth);
  };

  for (const spec of specs) shred(spec, [spec.name], row[spec.name], 0, 0, 0);
}

/* ---- Encoding ---- */

function bitWidth(max: number): number {
  return max === 0 ? 0 : Math.floor(Math.log2(max)) + 1;
}

/** RLE / bit-packed hybrid, written as RLE runs only, behind a 4-byte length. */
function levels(values: number[], max: number): Uint8Array {
  const width = Math.ceil(bitWidth(max) / 8);
  const out = new Bytes();
  let index = 0;
  while (index < values.length) {
    const value = values[index] ?? 0;
    let run = 1;
    while (values[index + run] === value) run++;
    out.varint(BigInt(run) << 1n);
    for (let b = 0; b < width; b++) out.byte(value >> (8 * b));
    index += run;
  }
  const body = out.done();
  const framed = new Uint8Array(4 + body.length);
  new DataView(framed.buffer).setUint32(0, body.length, true);
  framed.set(body, 4);
  return framed;
}

function plain(spec: LeafSpec, values: unknown[]): Uint8Array {
  const out = new Bytes();
  const fixed = (size: number, write: (view: DataView, value: unknown) => void) => {
    for (const value of values) {
      const buffer = new Uint8Array(size);
      write(new DataView(buffer.buffer), value);
      out.raw(buffer);
    }
  };
  switch (spec.physical) {
    case 'BOOLEAN': {
      const packed = new Uint8Array(Math.ceil(values.length / 8));
      values.forEach((value, i) => {
        if (value) packed[i >> 3] = (packed[i >> 3] ?? 0) | (1 << (i & 7));
      });
      out.raw(packed);
      break;
    }
    case 'INT32':
      fixed(4, (view, value) => view.setInt32(0, Number(value), true));
      break;
    case 'INT64':
      fixed(8, (view, value) => view.setBigInt64(0, BigInt(value as bigint), true));
      break;
    case 'FLOAT':
      fixed(4, (view, value) => view.setFloat32(0, Number(value), true));
      break;
    case 'DOUBLE':
      fixed(8, (view, value) => view.setFloat64(0, Number(value), true));
      break;
    case 'INT96':
    case 'FIXED_LEN_BYTE_ARRAY':
      for (const value of values) out.raw(value as Uint8Array);
      break;
    case 'BYTE_ARRAY':
      for (const value of values) {
        const bytes = typeof value === 'string' ? utf8.encode(value) : (value as Uint8Array);
        const size = new Uint8Array(4);
        new DataView(size.buffer).setUint32(0, bytes.length, true);
        out.raw(size);
        out.raw(bytes);
      }
      break;
  }
  return out.done();
}

/** Snappy framing with every byte as a literal: valid, though it compresses nothing. */
export function snappyLiteral(input: Uint8Array): Uint8Array {
  const out = new Bytes();
  out.varint(BigInt(input.length));
  for (let at = 0; at < input.length; at += 65536) {
    const chunk = input.subarray(at, at + 65536);
    const n = chunk.length - 1;
    if (n < 60) out.byte(n << 2);
    else if (n < 256) {
      out.byte(60 << 2);
      out.byte(n);
    } else {
      out.byte(61 << 2);
      out.byte(n & 0xff);
      out.byte(n >> 8);
    }
    out.raw(chunk);
  }
  return out.done();
}

function concat(parts: Uint8Array[]): Uint8Array {
  const total = parts.reduce((sum, part) => sum + part.length, 0);
  const out = new Uint8Array(total);
  let at = 0;
  for (const part of parts) {
    out.set(part, at);
    at += part.length;
  }
  return out;
}

const MAGIC = utf8.encode('PAR1');

export function writeParquet(options: WriteOptions): Uint8Array {
  const { columns, rows } = options;
  const groups = options.rowGroups ?? [rows.length];
  const parts: Uint8Array[] = [MAGIC];
  let offset = MAGIC.length;
  const rowGroups: TField[][] = [];
  let start = 0;

  for (const groupRows of groups) {
    const leaves = leafColumns(columns);
    for (const row of rows.slice(start, start + groupRows)) shredRow(columns, row, leaves);
    start += groupRows;
    const chunks: TField[][] = [];
    let groupBytes = 0;
    for (const leaf of leaves) {
      const codec = options.codecs?.[leaf.path.join('.')] ?? 'UNCOMPRESSED';
      const body = concat([
        leaf.maxRep > 0 ? levels(leaf.rep, leaf.maxRep) : new Uint8Array(0),
        leaf.maxDef > 0 ? levels(leaf.def, leaf.maxDef) : new Uint8Array(0),
        plain(leaf.spec, leaf.values),
      ]);
      const compressor =
        codec === 'UNCOMPRESSED'
          ? (bytes: Uint8Array) => bytes
          : codec === 'SNAPPY'
            ? snappyLiteral
            : options.compress?.[codec];
      if (!compressor) throw new Error(`No compressor for ${codec}`);
      const packed = compressor(body);
      const header = thrift([
        [1, 'i32', 0],
        [2, 'i32', body.length],
        [3, 'i32', packed.length],
        [
          5,
          'struct',
          [
            [1, 'i32', leaf.def.length],
            [2, 'i32', 0],
            [3, 'i32', 3],
            [4, 'i32', 3],
          ],
        ],
      ]);
      const nulls = leaf.def.filter((d) => d < leaf.maxDef).length;
      const pageOffset = offset;
      parts.push(header, packed);
      offset += header.length + packed.length;
      groupBytes += header.length + body.length;
      chunks.push([
        [2, 'i64', pageOffset],
        [
          3,
          'struct',
          [
            [1, 'i32', TYPE_IDS[leaf.spec.physical]],
            [2, 'list', { type: 'i32', items: [0, 3] }],
            [3, 'list', { type: 'bin', items: leaf.path }],
            [4, 'i32', CODEC_IDS[codec]],
            [5, 'i64', leaf.def.length],
            [6, 'i64', header.length + body.length],
            [7, 'i64', header.length + packed.length],
            [9, 'i64', pageOffset],
            [12, 'struct', [[3, 'i64', nulls]]],
          ],
        ],
      ]);
    }
    rowGroups.push([
      [1, 'list', { type: 'struct', items: chunks }],
      [2, 'i64', groupBytes],
      [3, 'i64', groupRows],
    ]);
  }

  const metaFields: TField[] = [
    [1, 'i32', 1],
    [2, 'list', { type: 'struct', items: schemaElements(columns) }],
    [3, 'i64', rows.length],
    [4, 'list', { type: 'struct', items: rowGroups }],
  ];
  if (options.keyValues?.length)
    metaFields.push([
      5,
      'list',
      {
        type: 'struct',
        items: options.keyValues.map(({ key, value }) => [
          [1, 'bin', key],
          [2, 'bin', value],
        ]),
      },
    ]);
  if (options.createdBy) metaFields.push([6, 'bin', options.createdBy]);
  const footer = thrift(metaFields);
  const length = new Uint8Array(4);
  new DataView(length.buffer).setUint32(0, footer.length, true);
  parts.push(footer, length, MAGIC);
  return concat(parts);
}

/** The value of a three-level LIST column, in the shape the schema spells out. */
export function listValue<T>(items: T[] | null): { list: { element: T }[] } | null {
  return items === null ? null : { list: items.map((element) => ({ element })) };
}

/** A three-level LIST column of one leaf type. */
export function listColumn(
  name: string,
  element: Omit<LeafSpec, 'name' | 'repetition'> & { required?: boolean },
): GroupSpec {
  const { required, ...leaf } = element;
  return {
    name,
    repetition: 'OPTIONAL',
    converted: 'LIST',
    logical: { type: 'LIST' },
    children: [
      {
        name: 'list',
        repetition: 'REPEATED',
        children: [{ ...leaf, name: 'element', repetition: required ? 'REQUIRED' : 'OPTIONAL' }],
      },
    ],
  };
}
