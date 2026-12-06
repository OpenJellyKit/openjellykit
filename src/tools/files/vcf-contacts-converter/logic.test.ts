import { describe, expect, it } from 'vitest';
import { parseTable } from '@/engines/csv-table';
import { emptyContact } from './contact';
import { contactsToCsv, csvToContacts } from './csv';
import { mergeDuplicates, transform } from './logic';
import type { Options } from './options';
import { s } from './strings';
import { foldLine, parseVcards, unescapeText, writeVcard } from './vcard';

const options = (patch: Partial<Options> = {}): Options => ({
  direction: 'vcf-to-csv',
  dedupe: true,
  version: '3.0',
  ...patch,
});
const rowsOf = (csv: string) => parseTable(csv, 'comma').rows.map((r) => r.cells);

const card3 = [
  'BEGIN:VCARD',
  'VERSION:3.0',
  'FN:Zoë Ångström',
  'N:Ångström;Zoë;Maria;Dr.;PhD',
  'ORG:Acme\\, Inc.;Research',
  'TITLE:Chemist',
  'EMAIL;TYPE=INTERNET,WORK:zoe@acme.example',
  'EMAIL;TYPE=HOME:zoe@home.example',
  'TEL;TYPE=CELL,VOICE:+46 70 123 45 67',
  'ADR;TYPE=WORK:;Suite 4;Storgatan 1;Stockholm;;111 22;Sweden',
  'URL:https://acme.example/zoe',
  'BDAY:1990-05-17',
  'NOTE:Line one\\nLine two\\; with semicolon',
  'PHOTO;ENCODING=b;TYPE=JPEG:QUJD',
  'X-CUSTOM:keep me',
  'END:VCARD',
].join('\r\n');

describe('parseVcards', () => {
  it('reads a 3.0 card with escapes, structured fields and types', () => {
    const [c] = parseVcards(card3);
    expect(c).toMatchObject({
      fullName: 'Zoë Ångström',
      family: 'Ångström',
      given: 'Zoë',
      additional: 'Maria',
      prefix: 'Dr.',
      suffix: 'PhD',
      org: 'Acme, Inc., Research',
      title: 'Chemist',
      birthday: '1990-05-17',
      note: 'Line one\nLine two; with semicolon',
    });
    expect(c?.emails).toEqual([
      { value: 'zoe@acme.example', types: ['work'] },
      { value: 'zoe@home.example', types: ['home'] },
    ]);
    expect(c?.phones).toEqual([{ value: '+46 70 123 45 67', types: ['cell'] }]);
    expect(c?.addresses[0]).toMatchObject({
      extended: 'Suite 4',
      street: 'Storgatan 1',
      postalCode: '111 22',
    });
    expect(c?.extra).toEqual(['PHOTO;ENCODING=b;TYPE=JPEG:QUJD', 'X-CUSTOM:keep me']);
  });

  it('reads 2.1: bare types, quoted-printable with soft breaks and a charset', () => {
    const text = [
      'BEGIN:VCARD',
      'VERSION:2.1',
      'N;CHARSET=UTF-8;ENCODING=QUOTED-PRINTABLE:M=C3=BCller;J=C3=',
      '=BCrgen;;;',
      'TEL;WORK;VOICE:030 1234567',
      'NOTE;ENCODING=QUOTED-PRINTABLE;CHARSET=ISO-8859-1:Gr=FC=DFe',
      'END:VCARD',
    ].join('\n');
    const [c] = parseVcards(text);
    expect(c?.family).toBe('Müller');
    expect(c?.given).toBe('Jürgen');
    expect(c?.phones).toEqual([{ value: '030 1234567', types: ['work'] }]);
    expect(c?.note).toBe('Grüße');
  });

  it('reads 2.1 quoted-printable given as a bare word, with a soft break', () => {
    const text = [
      'BEGIN:VCARD',
      'VERSION:2.1',
      'NOTE;CHARSET=UTF-8;QUOTED-PRINTABLE:Caf=C3=A9 =',
      'au lait',
      'ADR;HOME;QUOTED-PRINTABLE:;;Stra=C3=9Fe 1;Berlin;;;',
      'END:VCARD',
    ].join('\r\n');
    const [c] = parseVcards(text);
    expect(c?.note).toBe('Café au lait');
    expect(c?.addresses[0]).toMatchObject({ street: 'Straße 1', types: ['home'] });
  });

  it('reads 4.0: quoted type lists, tel: URIs, grouped lines and folding', () => {
    const text = [
      'BEGIN:VCARD',
      'VERSION:4.0',
      'FN:李小龍 with a very long name that has been folded over more than one line by',
      '  the writer',
      'TEL;VALUE=uri;TYPE="voice,cell":tel:+1-555-0100',
      'item1.EMAIL:a@b.example',
      'END:VCARD',
    ].join('\r\n');
    const [c] = parseVcards(text);
    expect(c?.fullName).toBe(
      '李小龍 with a very long name that has been folded over more than one line by the writer',
    );
    expect(c?.phones).toEqual([{ value: '+1-555-0100', types: ['cell'] }]);
    expect(c?.emails[0]?.value).toBe('a@b.example');
  });

  it('reads several cards, skips nested ones and keeps a card missing END', () => {
    const text = `${card3}\nBEGIN:VCARD\nFN:Outer\nAGENT:\nBEGIN:VCARD\nFN:Inner\nEND:VCARD\nEND:VCARD\nBEGIN:VCARD\nFN:Unfinished`;
    expect(parseVcards(text).map((c) => c.fullName)).toEqual([
      'Zoë Ångström',
      'Outer',
      'Unfinished',
    ]);
  });

  it('ignores junk and finds nothing in empty text', () => {
    expect(parseVcards('')).toEqual([]);
    expect(parseVcards('hello\nworld')).toEqual([]);
  });

  it('is not confused by a property called __proto__', () => {
    const [c] = parseVcards('BEGIN:VCARD\n__proto__:x\nFN:A\nEND:VCARD');
    expect(c?.fullName).toBe('A');
    expect(c?.extra).toEqual(['__proto__:x']);
  });
});

describe('unescapeText and foldLine', () => {
  it('unescapes the standard sequences', () => {
    expect(unescapeText('a\\,b\\;c\\nd\\\\e\\Nf')).toBe('a,b;c\nd\\e\nf');
  });

  it('folds at 75 octets without splitting a character', () => {
    const line = `NOTE:${'é'.repeat(100)}🦊${'x'.repeat(50)}`;
    const folded = foldLine(line);
    const encoder = new TextEncoder();
    for (const part of folded.split('\r\n'))
      expect(encoder.encode(part).length).toBeLessThanOrEqual(75);
    expect(folded.replace(/\r\n /g, '')).toBe(line);
    expect(foldLine('short')).toBe('short');
  });
});

describe('writeVcard', () => {
  it('round-trips through the reader in both versions', () => {
    const [original] = parseVcards(card3);
    for (const version of ['3.0', '4.0'] as const) {
      const written = writeVcard(original!, version, true);
      expect(written.startsWith(`BEGIN:VCARD\r\nVERSION:${version}\r\n`)).toBe(true);
      const [back] = parseVcards(written);
      expect(back).toEqual({ ...original, org: 'Acme, Inc., Research' });
    }
  });

  it('writes types in each version’s style and escapes values', () => {
    const c = {
      ...emptyContact(),
      fullName: 'A, B; C',
      phones: [{ value: '1', types: ['cell', 'work'] }],
    };
    expect(writeVcard(c, '3.0', false)).toContain('TEL;TYPE=CELL,WORK:1');
    expect(writeVcard(c, '4.0', false)).toContain('TEL;TYPE="cell,work":1');
    expect(writeVcard(c, '3.0', false)).toContain('FN:A\\, B\\; C');
    expect(writeVcard(c, '3.0', false)).toContain('\r\nN:;;;;\r\n');
    expect(writeVcard(c, '4.0', false)).not.toContain('\r\nN:');
  });

  it('builds FN from the name parts, the organisation or an email', () => {
    expect(
      writeVcard({ ...emptyContact(), given: 'Ada', family: 'Lovelace' }, '3.0', false),
    ).toContain('FN:Ada Lovelace');
    expect(writeVcard({ ...emptyContact(), org: 'Acme' }, '3.0', false)).toContain('FN:Acme');
  });
});

describe('CSV', () => {
  it('writes one set of columns per value, as many as needed', () => {
    const contacts = parseVcards(card3);
    const rows = rowsOf(contactsToCsv(contacts));
    const header = rows[0]!;
    expect(header).toContain(s.colEmail(2));
    expect(header).toContain(s.colExtended(1));
    expect(header).not.toContain(s.colPoBox(1));
    const row = rows[1]!;
    expect(row[header.indexOf(s.colEmail(2))]).toBe('zoe@home.example');
    expect(row[header.indexOf(s.colEmailType(1))]).toBe('work');
    expect(row[header.indexOf(s.colNote)]).toBe('Line one\nLine two; with semicolon');
    expect(row[header.indexOf(s.colCity(1))]).toBe('Stockholm');
  });

  it('reads its own CSV back', () => {
    const [original] = parseVcards(card3);
    const { contacts, unusedColumns } = csvToContacts(contactsToCsv([original!]));
    expect(unusedColumns).toEqual([]);
    expect(contacts[0]).toEqual({ ...original, extra: [] });
  });

  it('reads common address-book export headings', () => {
    const csv = [
      'First Name,Last Name,Company,Job Title,Title,E-mail Address,E-mail 2 Address,E-mail Display Name,Mobile Phone,Business Phone,Business Street,Business City,Business Country/Region,Favourite Colour',
      'Grace,Hopper,Navy,Rear Admiral,Ms.,grace@navy.example,gh@home.example,Grace H,+1 555 0101,+1 555 0102,1 Main St,Arlington,United States,Blue',
    ].join('\n');
    const { contacts, unusedColumns } = csvToContacts(csv);
    const c = contacts[0]!;
    expect(c).toMatchObject({
      given: 'Grace',
      family: 'Hopper',
      org: 'Navy',
      title: 'Rear Admiral',
      prefix: 'Ms.',
    });
    expect(c.emails.map((e) => e.value)).toEqual(['grace@navy.example', 'gh@home.example']);
    expect(c.phones).toEqual([
      { value: '+1 555 0101', types: ['cell'] },
      { value: '+1 555 0102', types: ['work'] },
    ]);
    expect(c.addresses[0]).toMatchObject({
      street: '1 Main St',
      locality: 'Arlington',
      country: 'United States',
      types: ['work'],
    });
    expect(unusedColumns).toEqual(['E-mail Display Name', 'Favourite Colour']);
  });

  it('reads numbered value and type columns, and several values in one cell', () => {
    const csv = [
      'Name;E-mail 1 - Type;E-mail 1 - Value;Phone 1 - Type;Phone 1 - Value;Address 1 - Type;Address 1 - City',
      'Lin;* Work;a@x.example ::: b@x.example;Mobile;555 0199;Home;Taipei',
    ].join('\n');
    const c = csvToContacts(csv).contacts[0]!;
    expect(c.emails).toEqual([
      { value: 'a@x.example', types: ['work'] },
      { value: 'b@x.example', types: ['work'] },
    ]);
    expect(c.phones).toEqual([{ value: '555 0199', types: ['mobile'] }]);
    expect(c.addresses[0]).toMatchObject({ locality: 'Taipei', types: ['home'] });
  });

  it('skips blank rows and survives a __proto__ heading', () => {
    const { contacts } = csvToContacts('__proto__,Name\nx,A\n,\n');
    expect(contacts).toHaveLength(1);
    expect(contacts[0]?.fullName).toBe('A');
  });
});

describe('mergeDuplicates', () => {
  const contact = (patch: Partial<ReturnType<typeof emptyContact>>) => ({
    ...emptyContact(),
    ...patch,
  });

  it('merges by email (any case) and phone (with or without country code), and through chains', () => {
    const merged = mergeDuplicates([
      contact({ fullName: 'Amara', emails: [{ value: 'A@x.example', types: [] }] }),
      contact({ fullName: 'Someone else', emails: [{ value: 'other@x.example', types: [] }] }),
      contact({
        title: 'Doctor',
        emails: [{ value: 'a@x.example', types: ['work'] }],
        phones: [{ value: '+44 20 7946 0000', types: [] }],
      }),
      contact({ note: 'chain', phones: [{ value: '020 7946 0000', types: ['home'] }] }),
    ]);
    expect(merged).toHaveLength(2);
    expect(merged[0]).toMatchObject({ fullName: 'Amara', title: 'Doctor', note: 'chain' });
    expect(merged[0]?.emails).toEqual([{ value: 'A@x.example', types: ['work'] }]);
    expect(merged[0]?.phones).toHaveLength(1);
  });

  it('merges identical contacts but keeps different people with the same name apart', () => {
    const same = contact({ fullName: 'Kim' });
    expect(mergeDuplicates([same, { ...same }])).toHaveLength(1);
    expect(
      mergeDuplicates([
        contact({ fullName: 'Kim', emails: [{ value: 'k1@x.example', types: [] }] }),
        contact({ fullName: 'Kim', emails: [{ value: 'k2@x.example', types: [] }] }),
      ]),
    ).toHaveLength(2);
  });

  it('keeps apart numbers that differ only in the first digit of a ten-digit number', () => {
    const phone = (value: string) => [{ value, types: [] }];
    expect(
      mergeDuplicates([
        contact({ fullName: 'New York', phones: phone('(212) 555-0134') }),
        contact({ fullName: 'Chicago', phones: phone('(312) 555-0134') }),
        contact({ fullName: 'Chicago intl', phones: phone('+1 312 555 0134') }),
        contact({ fullName: 'Leeds', phones: phone('+44 113 496 0000') }),
        contact({ fullName: 'Bradford', phones: phone('+44 213 496 0000') }),
      ]).map((c) => c.fullName),
    ).toEqual(['New York', 'Chicago', 'Leeds', 'Bradford']);
  });

  it('matches a number written with and without its country code', () => {
    const phone = (value: string) => [{ value, types: [] }];
    const merged = mergeDuplicates([
      contact({ fullName: 'Paris', phones: phone('+33 6 12 34 56 78') }),
      contact({ fullName: 'Paris national', phones: phone('06 12 34 56 78') }),
      contact({ fullName: 'Paris 00', phones: phone('0033 612 345 678') }),
      contact({ fullName: 'Sydney', phones: phone('0412 345 678') }),
    ]);
    expect(merged.map((c) => c.fullName)).toEqual(['Paris', 'Sydney']);
    expect(merged[0]?.phones).toHaveLength(1);
  });

  it('does not merge on short numbers', () => {
    expect(
      mergeDuplicates([
        contact({ fullName: 'A', phones: [{ value: '112', types: [] }] }),
        contact({ fullName: 'B', phones: [{ value: '112', types: [] }] }),
      ]),
    ).toHaveLength(2);
  });

  it('handles many contacts quickly', () => {
    const many = Array.from({ length: 20_000 }, (_, i) =>
      contact({ fullName: `P${i}`, emails: [{ value: `p${i % 10_000}@x.example`, types: [] }] }),
    );
    expect(mergeDuplicates(many)).toHaveLength(10_000);
  });
});

describe('transform', () => {
  it('converts the sample to CSV, merging its duplicate', () => {
    const result = transform(s.sample, options());
    expect(rowsOf(result.output)).toHaveLength(3);
    expect(result.notice).toEqual({ tone: 'ok', text: s.mergedCount(2, 1) });
  });

  it('keeps duplicates when asked', () => {
    expect(transform(s.sample, options({ dedupe: false })).notice?.text).toBe(s.contactCount(3));
  });

  it('converts CSV to vCard 4.0 and vCards to one combined file', () => {
    const csv = transform(s.sample, options()).output;
    const vcf = transform(csv, options({ direction: 'csv-to-vcf', version: '4.0' })).output;
    expect(vcf.match(/BEGIN:VCARD/g)).toHaveLength(2);
    expect(vcf).toContain('VERSION:4.0');
    const combined = transform(`${card3}\n${s.sample}`, options({ direction: 'vcf-to-vcf' }));
    expect(combined.output.match(/BEGIN:VCARD/g)).toHaveLength(3);
    expect(combined.output).toContain('X-CUSTOM:keep me');
  });

  it('warns about fields CSV cannot hold and unrecognised columns', () => {
    expect(transform(card3, options()).notice).toEqual({
      tone: 'warn',
      text: `${s.contactCount(1)} ${s.extraLeftOut}`,
    });
    expect(
      transform('Name,Shoe size\nA,9', options({ direction: 'csv-to-vcf' })).notice?.text,
    ).toBe(`${s.contactCount(1)} ${s.unusedColumns('Shoe size')}`);
  });

  it('explains input of the wrong kind', () => {
    expect(() => transform('Name,Email\nA,a@x.example', options())).toThrow(s.noVcards);
    expect(() => transform(card3, options({ direction: 'csv-to-vcf' }))).toThrow(s.noCsvContacts);
    expect(() => transform('Name\n', options({ direction: 'csv-to-vcf' }))).toThrow(
      s.noCsvContacts,
    );
  });
});
