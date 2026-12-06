// Reading Parquet. The file is built here, byte by byte, from the Parquet
// format specification: one required INT32 column `n` holding 1, 2 and 3 in one
// uncompressed PLAIN data page, with its footer in Thrift's compact protocol.
export const runsIn = ['browser', 'node'] as const;

export const expected = {
  rows: [{ n: 1 }, { n: 2 }, { n: 3 }],
  numRows: 3,
  columns: ['n'],
  notParquet: true,
};

type Bytes = number[];
const varint = (value: number): Bytes => {
  const out: Bytes = [];
  let rest = value;
  while (rest > 0x7f) {
    out.push((rest & 0x7f) | 0x80);
    rest >>>= 7;
  }
  return [...out, rest];
};
// Thrift compact types: I32 5, I64 6, BINARY 8, LIST 9, STRUCT 12.
const int = (value: number) => varint(value * 2); // zigzag, for the small positive values used here
const text = (value: string) => {
  const bytes = [...new TextEncoder().encode(value)];
  return [...varint(bytes.length), ...bytes];
};
const list = (type: number, items: Bytes[]) => [(items.length << 4) | type, ...items.flat()];
const struct = (fields: [id: number, type: number, value: Bytes][]) => {
  const out: Bytes = [];
  let last = 0;
  for (const [id, type, value] of fields) {
    out.push(((id - last) << 4) | type, ...value);
    last = id;
  }
  return [...out, 0];
};

function buildParquet(): ArrayBuffer {
  const magic = [...new TextEncoder().encode('PAR1')];
  const data = [1, 2, 3].flatMap((n) => [n, 0, 0, 0]);
  const pageHeader = struct([
    [1, 5, int(0)], // DATA_PAGE
    [2, 5, int(data.length)],
    [3, 5, int(data.length)],
    [
      5,
      12,
      struct([
        [1, 5, int(3)],
        [2, 5, int(0)],
        [3, 5, int(3)],
        [4, 5, int(3)],
      ]),
    ],
  ]);
  const chunkSize = pageHeader.length + data.length;
  const columnMeta = struct([
    [1, 5, int(1)], // INT32
    [2, 9, list(5, [int(0)])], // PLAIN
    [3, 9, list(8, [text('n')])],
    [4, 5, int(0)], // UNCOMPRESSED
    [5, 6, int(3)],
    [6, 6, int(chunkSize)],
    [7, 6, int(chunkSize)],
    [9, 6, int(magic.length)],
  ]);
  const footer = struct([
    [1, 5, int(1)],
    [
      2,
      9,
      list(12, [
        struct([
          [4, 8, text('schema')],
          [5, 5, int(1)],
        ]),
        struct([
          [1, 5, int(1)],
          [3, 5, int(0)], // REQUIRED
          [4, 8, text('n')],
        ]),
      ]),
    ],
    [3, 6, int(3)],
    [
      4,
      9,
      list(12, [
        struct([
          [
            1,
            9,
            list(12, [
              struct([
                [2, 6, int(magic.length)],
                [3, 12, columnMeta],
              ]),
            ]),
          ],
          [2, 6, int(chunkSize)],
          [3, 6, int(3)],
        ]),
      ]),
    ],
  ]);
  const length = [0, 8, 16, 24].map((shift) => (footer.length >>> shift) & 0xff);
  return new Uint8Array([...magic, ...pageHeader, ...data, ...footer, ...length, ...magic]).buffer;
}

export default async function check() {
  const { parquetMetadata, parquetReadObjects, parquetSchema } = await import('hyparquet');
  const file = buildParquet();
  const metadata = parquetMetadata(file);
  let notParquet = false;
  try {
    parquetMetadata(new TextEncoder().encode('not a parquet file').buffer);
  } catch {
    notParquet = true;
  }
  return {
    rows: await parquetReadObjects({ file }),
    numRows: Number(metadata.num_rows),
    columns: parquetSchema(metadata).children.map((child) => child.element.name),
    notParquet,
  };
}
