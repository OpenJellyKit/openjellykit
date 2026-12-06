import { describe, expect, it } from 'vitest';
import { defaultValues } from '@/lib/fields';
import { MAX_PARTS, safeFilePart, sniff, splitCsv, type Part, type SplitOptions } from './logic';
import { fields } from './options';
import { s } from './strings';

const opts = (over: Partial<SplitOptions> = {}): SplitOptions => ({
  ...defaultValues(fields),
  ...over,
});
const texts = (parts: Part[]) => Object.fromEntries(parts.map((p) => [p.name, p.chunks.join('')]));

describe('splitCsv by row count', () => {
  it('keeps the header in every part', async () => {
    const parts = await splitCsv('id,v\n1,a\n2,b\n3,c\n', 'data.csv', opts({ rows: 2 }));
    expect(texts(parts)).toEqual({
      'data-part-001.csv': 'id,v\n1,a\n2,b\n',
      'data-part-002.csv': 'id,v\n3,c\n',
    });
    expect(parts.map((p) => p.rows)).toEqual([2, 1]);
  });

  it('splits without a header', async () => {
    const parts = await splitCsv('1;a\n2;b', 'x.txt', opts({ rows: 1, header: false }));
    expect(texts(parts)).toEqual({ 'x-part-001.txt': '1;a\n', 'x-part-002.txt': '2;b\n' });
  });

  it('splits a file with old Mac line ends (CR only) and keeps them', async () => {
    const csv = 'id,v\r1,"a\rb"\r2,c\r3,d\r';
    const parts = await splitCsv(csv, 'mac.csv', opts({ rows: 2 }), { chunkSize: 5 });
    expect(texts(parts)).toEqual({
      'mac-part-001.csv': 'id,v\r1,"a\rb"\r2,c\r',
      'mac-part-002.csv': 'id,v\r3,d\r',
    });
  });

  it('keeps quoted fields, CRLF line ends and Unicode intact across tiny chunks', async () => {
    const rows = Array.from(
      { length: 300 },
      (_, i) => `${i},"multi\r\nline, ""q"" ${i}",😀 日本 é${i}`,
    );
    const csv = `id,text,emoji\r\n${rows.join('\r\n')}\r\n`;
    const parts = await splitCsv(csv, 'big.csv', opts({ rows: 100 }), { chunkSize: 97 });
    expect(parts).toHaveLength(3);
    parts.forEach((part, index) => {
      const own = rows.slice(index * 100, index * 100 + 100);
      expect(part.chunks.join('')).toBe(`id,text,emoji\r\n${own.join('\r\n')}\r\n`);
    });
  });

  it('strips a byte order mark and skips blank lines', async () => {
    const parts = await splitCsv('﻿a,b\n\n1,2\n\n', 'f.csv', opts());
    expect(texts(parts)).toEqual({ 'f-part-001.csv': 'a,b\n1,2\n' });
  });

  it('pads part numbers to the number of parts', async () => {
    const csv = ['n', ...Array.from({ length: 1000 }, (_, i) => String(i))].join('\n');
    const parts = await splitCsv(csv, 'n.csv', opts({ rows: 1 }));
    expect(parts.at(-1)?.name).toBe('n-part-1000.csv');
    expect(parts[0]?.name).toBe('n-part-0001.csv');
  });

  it('refuses more parts than the limit', async () => {
    const csv = ['n', ...Array.from({ length: MAX_PARTS + 1 }, (_, i) => String(i))].join('\n');
    await expect(splitCsv(csv, 'n.csv', opts({ rows: 1 }))).rejects.toThrow(
      s.tooManyParts(MAX_PARTS),
    );
  });

  it('refuses a file with no data rows', async () => {
    await expect(splitCsv('a,b\n', 'f.csv', opts())).rejects.toThrow(s.noRows);
    await expect(splitCsv('', 'f.csv', opts())).rejects.toThrow(s.noRows);
  });

  it('reports an unclosed quote', async () => {
    await expect(splitCsv('a,b\n1,"oops\n2,3', 'f.csv', opts())).rejects.toThrow(/quoting problem/);
  });

  it('stops when cancelled', async () => {
    const controller = new AbortController();
    controller.abort();
    await expect(
      splitCsv('a\n1', 'f.csv', opts(), { signal: controller.signal }),
    ).rejects.toThrow();
  });
});

describe('splitCsv by column value', () => {
  it('makes one file per value, in first-seen order', async () => {
    const csv = 'city,n\nOslo,1\nLima,2\n Oslo ,3\n,4\nA/B,5\n';
    const parts = await splitCsv(csv, 'sales.csv', opts({ mode: 'column', column: 'city' }));
    expect(texts(parts)).toEqual({
      'sales-Oslo.csv': 'city,n\nOslo,1\n Oslo ,3\n',
      'sales-Lima.csv': 'city,n\nLima,2\n',
      'sales-blank.csv': 'city,n\n,4\n',
      'sales-A_B.csv': 'city,n\nA/B,5\n',
    });
  });

  it('keeps values that differ only in case apart, with distinct names', async () => {
    const parts = await splitCsv(
      'k\nx\nX\n__proto__',
      't.tsv',
      opts({ mode: 'column', column: '#1' }),
    );
    expect(parts.map((p) => p.name)).toEqual(['t-x.tsv', 't-X (2).tsv', 't-__proto__.tsv']);
  });

  it('works by position without a header, and with tabs', async () => {
    const parts = await splitCsv(
      'a\t1\nb\t2\na\t3',
      'raw',
      opts({ mode: 'column', column: '#1', header: false }),
    );
    expect(texts(parts)).toEqual({ 'raw-a.tsv': 'a\t1\na\t3\n', 'raw-b.tsv': 'b\t2\n' });
  });

  it('names the column it cannot find', async () => {
    await expect(
      splitCsv('a,b\n1,2', 'f.csv', opts({ mode: 'column', column: 'zz' })),
    ).rejects.toThrow('There is no column called “zz”.');
  });
});

describe('helpers', () => {
  it('makes file-name parts safe', () => {
    expect(safeFilePart(' a:b*c?.csv ')).toBe('a_b_c_.csv');
    expect(safeFilePart('..hidden')).toBe('_hidden');
    expect(safeFilePart('x'.repeat(100))).toHaveLength(60);
    expect(safeFilePart('😀'.repeat(70))).toBe('😀'.repeat(60));
  });

  it('detects delimiter and line ending', () => {
    expect(sniff('a;b\r\n1;2', 'auto')).toEqual({ delimiter: 'semicolon', newline: '\r\n' });
    expect(sniff('a,b\n1,2', 'pipe')).toEqual({ delimiter: 'pipe', newline: '\n' });
  });
});
