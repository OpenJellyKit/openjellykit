import { describe, expect, it } from 'vitest';
import { GROWTH_TIMEOUT, measureGrowth } from '@/lib/growth';
import { findIn, inspectText, isWholeMatch, PATTERNS, type PatternId } from './logic';
import { s } from './strings';

const cases: Record<PatternId, { valid: string[]; invalid: string[] }> = {
  email: {
    valid: [
      'a@b.co',
      'dana.whitfield@example.org',
      'first+tag@sub.example.co.uk',
      'x_y%z-1@a-b.example',
      `u@${'a'.repeat(63)}.com`,
      `${'l'.repeat(64)}@example.com`,
      `${'a.'.repeat(32)}@example.com`,
    ],
    invalid: [
      'plainaddress',
      '@example.com',
      'a@b',
      'a@-b.com',
      'a@b-.com',
      'a@b..com',
      'a@b.c',
      'a@b.c0m',
      'a b@c.com',
      `u@${'a'.repeat(64)}.com`,
      `${'l'.repeat(65)}@example.com`,
      'josé@example.com',
    ],
  },
  url: {
    valid: [
      'https://example.com',
      'http://localhost:8080/path',
      'https://shop.example.com/sale?item=42#top',
      'HTTPS://EXAMPLE.COM/A',
    ],
    invalid: [
      'ftp://example.com',
      'https://',
      'example.com',
      'https://exa mple.com',
      'https://a.com.',
    ],
  },
  ipv4: {
    valid: ['0.0.0.0', '192.168.10.254', '255.255.255.255', '8.8.8.8'],
    invalid: ['256.1.1.1', '1.2.3', '1.2.3.4.5', '01.2.3.4', '1.2.3.04', '1.2.3.-1', '1..2.3'],
  },
  isoDate: {
    valid: ['2026-02-28', '1999-12-31', '0001-01-01', '2026-02-30'],
    invalid: ['2026-13-01', '2026-00-10', '2026-01-32', '2026-1-1', '26-01-01', '2026/01/01'],
  },
  time: {
    valid: ['00:00', '23:59', '23:59:07', '09:05:00'],
    invalid: ['24:00', '9:05', '12:60', '12:00:60', '12:00:5'],
  },
  hexColor: {
    valid: ['#fff', '#FFFA', '#1E90FF', '#1e90ff80'],
    invalid: ['fff', '#ff', '#12345', '#1234567', '#ggg', '#123456789'],
  },
  uuid: {
    valid: [
      '3f2b9c1e-8a4d-4c1b-9e2f-7d6a5b4c3e21',
      '00000000-0000-0000-0000-000000000000',
      '3F2B9C1E-8A4D-4C1B-9E2F-7D6A5B4C3E21',
    ],
    invalid: [
      '3f2b9c1e8a4d4c1b9e2f7d6a5b4c3e21',
      '{3f2b9c1e-8a4d-4c1b-9e2f-7d6a5b4c3e21}',
      '3f2b9c1e-8a4d-4c1b-9e2f-7d6a5b4c3e2g',
    ],
  },
  e164: {
    valid: ['+442071838750', '+14155552671', '+1234567', '+123456789012345'],
    invalid: ['442071838750', '+0123456789', '+123456', '+1234567890123456', '+44 20 7183 8750'],
  },
  usZip: {
    valid: ['90210', '90210-1234', '00501'],
    invalid: ['9021', '902100', '90210-123', '90210 1234', 'ABCDE'],
  },
  ukPostcode: {
    valid: [
      'SW1A 1AA',
      'M1 1AE',
      'B33 8TH',
      'CR2 6XH',
      'DN55 1PT',
      'EC1A1BB',
      'sw1a 1aa',
      'GIR 0AA',
    ],
    invalid: ['SW1A', '1AA SW1', 'SW1A 1A', 'SW1A  1AA', 'ABC1 1AA'],
  },
  caPostal: {
    valid: ['M5V 3L9', 'K1A0B1', 'h0h 0h0', 'T2P 1J9'],
    invalid: ['D1A 1A1', 'W1A 1A1', 'M5V 3O9', 'M5V-3L9', 'M5V 3L', '12A 3B4'],
  },
};

describe('the catalog', () => {
  it('has tests for every pattern and every pattern compiles in u-less and u mode', () => {
    expect(Object.keys(cases).sort()).toEqual(Object.keys(PATTERNS).sort());
    for (const pattern of Object.values(PATTERNS)) {
      expect(() => new RegExp(pattern.source, pattern.flags)).not.toThrow();
      expect(() => new RegExp(pattern.source, `${pattern.flags}u`)).not.toThrow();
      expect(pattern.source).not.toContain('(?<=');
      expect(pattern.source).not.toContain('(?<!');
    }
  });

  for (const [id, { valid, invalid }] of Object.entries(cases) as [
    PatternId,
    (typeof cases)[PatternId],
  ][]) {
    it(`${id}: accepts what it should and rejects what it should not`, () => {
      for (const value of valid) expect(isWholeMatch(id, value), `${id} ${value}`).toBe(true);
      for (const value of invalid) expect(isWholeMatch(id, value), `${id} ${value}`).toBe(false);
    });
  }

  // Text the visitor types is searched as they type, so time must grow in proportion to its
  // length: four times the text, well under sixteen times the time (see @/lib/growth). Each
  // input repeats a piece that a pattern can start on again and again without matching.
  const hostile: [prefix: string, unit: string, suffix: string][] = [
    ['', 'a', ''],
    ['', 'a.', '@'],
    ['x@', 'a-', ''],
    ['https://', 'a.', ''],
    ['https://a.com/', '.', ''],
    ['', '1.', ''],
    ['', '#', ''],
    ['', '+1', ''],
    ['', '_-+', ''],
    ['x@', '2026-01-', ''],
    ['', 'https://a', ''],
    ['', 'a@a.', ''],
  ];
  for (const id of Object.keys(PATTERNS) as PatternId[]) {
    it(
      `${id}: takes time in proportion to the length of hostile input`,
      () => {
        for (const [prefix, unit, suffix] of hostile) {
          const growth = measureGrowth(
            (size) => `${prefix}${unit.repeat(Math.ceil(size / unit.length))}${suffix}`,
            (text) => {
              findIn(id, text);
              isWholeMatch(id, text);
            },
            { start: 500, max: 480_000 },
          );
          expect(growth.ok, `${id} on ${prefix}${unit}…${suffix}: ${growth.detail}`).toBe(true);
        }
      },
      GROWTH_TIMEOUT,
    );
  }
});

describe('finding in text', () => {
  const found = (id: PatternId) => findIn(id, s.sample).matches.map((match) => match.text);

  it('finds the right values in the sample', () => {
    expect(found('email')).toEqual(['dana.whitfield@example.org']);
    expect(found('url')).toEqual(['https://shop.example.com/sale?item=42']);
    expect(found('ipv4')).toEqual(['192.168.10.254']);
    expect(found('isoDate')).toEqual(['2026-02-28']);
    expect(found('time')).toEqual(['23:59:07']);
    expect(found('hexColor')).toEqual(['#1E90FF', '#fff']);
    expect(found('uuid')).toEqual(['3f2b9c1e-8a4d-4c1b-9e2f-7d6a5b4c3e21']);
    expect(found('e164')).toEqual(['+442071838750']);
    // Any five digits on their own count, including the too-short colour #12345.
    expect(found('usZip')).toEqual(['12345', '90210-1234']);
    expect(found('ukPostcode')).toEqual(['SW1A 1AA']);
    expect(found('caPostal')).toEqual(['M5V 3L9']);
  });

  it('finds every address in running text, the longest local part included', () => {
    const longest = `${'l'.repeat(64)}@example.com`;
    const text = `Mail a@b.co, first+tag@sub.example.co.uk; ${longest} or ${'1.'.repeat(5_000)} x_y%z-1@a-b.example.`;
    expect(findIn('email', text).matches.map((match) => match.text)).toEqual([
      'a@b.co',
      'first+tag@sub.example.co.uk',
      longest,
      'x_y%z-1@a-b.example',
    ]);
  });

  it('leaves trailing punctuation out of a URL', () => {
    const text = 'See https://example.com/a/b. Or (https://example.com/x), or https://example.com!';
    expect(findIn('url', text).matches.map((match) => match.text)).toEqual([
      'https://example.com/a/b',
      'https://example.com/x',
      'https://example.com',
    ]);
  });

  it('finds no stub of a URL whose host it does not accept', () => {
    const text =
      'a http://user@host.com b http://bücher.de/ c http://user:pw@h.com/ d http://a.b@c.com e http://ok.example:8080/x: done';
    expect(findIn('url', text).matches.map((match) => match.text)).toEqual([
      'http://ok.example:8080/x',
    ]);
  });

  it('builds a readout with highlights, a table and the explanation', () => {
    const readout = inspectText(s.sample, { pattern: 'hexColor', mode: 'find' });
    expect(readout.summary).toEqual({ tone: 'ok', text: '2 matches.' });
    expect(readout.sections.map((section) => section.kind)).toEqual(['segments', 'table', 'rows']);
    const table = readout.sections[1];
    if (table?.kind !== 'table') throw new Error('table expected');
    expect(table.rows.map((row) => row[2])).toEqual(['#1E90FF', '#fff']);
    const rows = readout.sections[2];
    if (rows?.kind !== 'rows') throw new Error('rows expected');
    expect(rows.rows[1]?.value).toBe(`/${PATTERNS.hexColor.source}/i`);
  });

  it('says so when nothing matches, and skips highlighting for very long text', () => {
    expect(inspectText('nothing here', { pattern: 'uuid', mode: 'find' }).summary).toEqual({
      tone: 'warn',
      text: 'No matches.',
    });
    const long = `${'x '.repeat(60_000)}#abc`;
    const readout = inspectText(long, { pattern: 'hexColor', mode: 'find' });
    expect(readout.sections[0]).toEqual({
      kind: 'note',
      tone: 'info',
      text: s.textTooLongToHighlight,
    });
  });
});

describe('checking lines', () => {
  it('reports each non-empty line, with words as well as tone', () => {
    const readout = inspectText('192.168.0.1\n\n  \n300.1.1.1\r\n10.0.0.1', {
      pattern: 'ipv4',
      mode: 'lines',
    });
    expect(readout.summary).toEqual({ tone: 'warn', text: '2 of 3 lines match.' });
    const table = readout.sections[0];
    if (table?.kind !== 'table') throw new Error('table expected');
    expect(table.rows).toEqual([
      ['1', '192.168.0.1', 'Matches'],
      ['4', '300.1.1.1', 'Does not match'],
      ['5', '10.0.0.1', 'Matches'],
    ]);
  });

  it('says so when every line matches, and when there are no lines', () => {
    expect(inspectText('#fff', { pattern: 'hexColor', mode: 'lines' }).summary).toEqual({
      tone: 'ok',
      text: '1 of 1 line matches.',
    });
    expect(inspectText('\n \n', { pattern: 'hexColor', mode: 'lines' }).summary?.text).toBe(
      'There are no non-empty lines to check.',
    );
  });

  it('caps the table for long lists', () => {
    const text = Array.from(
      { length: 1200 },
      (_, i) => `#${(i % 4096).toString(16).padStart(3, '0')}`,
    ).join('\n');
    const readout = inspectText(text, { pattern: 'hexColor', mode: 'lines' });
    expect(readout.summary?.text).toBe('1,200 of 1,200 lines match.');
    const table = readout.sections[0];
    if (table?.kind !== 'table') throw new Error('table expected');
    expect(table.rows).toHaveLength(500);
    expect(table.title).toBe('First 500 lines');
  });
});
