import { describe, expect, it } from 'vitest';
import { nestingOf, plistReadout, readPlistBytes, readPlistText } from './logic';
import { MAX_NESTING, toJson, toXmlPlist, type PlistValue } from './plist';
import { s } from './strings';

function hex(text: string): Uint8Array {
  return Uint8Array.from(text.match(/../g) ?? [], (pair) => Number.parseInt(pair, 16));
}

// Written by Python's plistlib (an independent implementation), FMT_BINARY, keys in insertion order.
const PYTHON_BINARY = hex(
  '62706c6973743030dd0102030405060708090a0b0c0d0e0f1011121314151617181d1e546e616d6555636f756e74536e65675362696755736d616c6c55726174696f526f6e536f6666547768656e54626c6f62546c69737455656d707479546e6f6e656900430061006600e9002026150020d834dd1e102a13fffffffffffffff9137fffffffffffffff138000000000000000233fe000000000000009083341c7b2b10c00000044deadbeefa3191a1b10015374776fa11c1003d0a00823282e32363c4245494e53585e637678818a939c9d9ea7acb0b2b6b8babb0000000000000101000000000000001f000000000000000000000000000000bc',
);
// {'$objects': ['$null', {'NS.string': 'hi'}], '$top': {'root': UID(1)}}
const PYTHON_ARCHIVE = hex(
  '62706c6973743030d20102030858246f626a656374735424746f70a2040555246e756c6cd10607594e532e737472696e67526869d1090a54726f6f748001080d161b1e24273134373c0000000000000101000000000000000b0000000000000000000000000000003e',
);
// [2**64 - 1], which plistlib writes as a 16-byte integer.
const PYTHON_UINT64 = hex(
  '62706c6973743030a101140000000000000000ffffffffffffffff080a000000000000010100000000000000020000000000000000000000000000001b',
);

const json = { view: 'json' } as const;
const xml = { view: 'xml' } as const;

function codeOf(readout: ReturnType<typeof plistReadout>): string {
  const section = readout.sections.find((item) => item.kind === 'code');
  return section?.kind === 'code' ? section.text : '';
}

function notes(readout: ReturnType<typeof plistReadout>): string[] {
  return readout.sections.flatMap((item) => (item.kind === 'note' ? [item.text] : []));
}

function encode(text: string): Uint8Array {
  return new TextEncoder().encode(text);
}

describe('binary property lists (known answers from plistlib)', () => {
  it('decodes every type', () => {
    const parsed = readPlistBytes(PYTHON_BINARY);
    expect(parsed.format).toBe('binary');
    expect(JSON.parse(codeOf(plistReadout(parsed, json)))).toEqual({
      name: 'Café ☕ 𝄞',
      count: 42,
      neg: -7,
      big: 9223372036854775807,
      small: -9223372036854775808,
      ratio: 0.5,
      on: true,
      off: false,
      when: '2026-03-14T09:30:00Z',
      blob: '3q2+7w==',
      list: [1, 'two', [3]],
      empty: {},
      none: [],
    });
  });

  it('keeps 64-bit integers exact in the text', () => {
    const text = codeOf(plistReadout(readPlistBytes(PYTHON_BINARY), json));
    expect(text).toContain('"big": 9223372036854775807');
    expect(text).toContain('"small": -9223372036854775808');
    expect(notes(plistReadout(readPlistBytes(PYTHON_BINARY), json))).toContain(s.numberNote);
  });

  it('reads a 16-byte unsigned integer', () => {
    const text = codeOf(plistReadout(readPlistBytes(PYTHON_UINT64), xml));
    expect(text).toContain('<integer>18446744073709551615</integer>');
  });

  it('writes an XML plist that reads back to the same values', () => {
    const first = readPlistBytes(PYTHON_BINARY);
    const xmlText = codeOf(plistReadout(first, xml));
    expect(xmlText.startsWith('<?xml version="1.0" encoding="UTF-8"?>\n<!DOCTYPE plist')).toBe(
      true,
    );
    expect(xmlText).toContain('\t<key>when</key>\n\t<date>2026-03-14T09:30:00Z</date>');
    expect(xmlText).toContain('\t<key>empty</key>\n\t<dict/>');
    const again = readPlistText(xmlText);
    expect(toJson(again.root).text).toBe(toJson(first.root).text);
  });

  it('shows UIDs of keyed archives as CF$UID', () => {
    const readout = plistReadout(readPlistBytes(PYTHON_ARCHIVE), xml);
    expect(codeOf(readout)).toContain(
      '\t\t<key>root</key>\n\t\t<dict>\n\t\t\t<key>CF$UID</key>\n\t\t\t<integer>1</integer>\n\t\t</dict>',
    );
    expect(notes(readout)).toContain(s.uidNote);
    expect(JSON.parse(codeOf(plistReadout(readPlistBytes(PYTHON_ARCHIVE), json)))).toEqual({
      $objects: ['$null', { 'NS.string': 'hi' }],
      $top: { root: { CF$UID: 1 } },
    });
  });

  it('reports the details', () => {
    const readout = plistReadout(readPlistBytes(PYTHON_BINARY), xml);
    expect(readout.summary?.text).toBe('Binary property list, 18 values.');
    const rows = readout.sections[0];
    expect(rows?.kind === 'rows' && rows.rows.map((row) => row.value)).toEqual([
      'Binary',
      'Dictionary',
      '13',
      '18',
      '3 levels',
      '31',
    ]);
  });
});

/** A minimal bplist00 writer for hostile cases: objects are given as raw bytes. */
function bplist(objects: number[][], top = 0, refSize = 1): Uint8Array {
  const body: number[] = [...encode('bplist00')];
  const offsets: number[] = [];
  for (const object of objects) {
    offsets.push(body.length);
    body.push(...object);
  }
  const tableStart = body.length;
  for (const offset of offsets) body.push((offset >> 8) & 0xff, offset & 0xff);
  const trailer = [0, 0, 0, 0, 0, 0, 2, refSize];
  const u64 = (value: number) => [
    0,
    0,
    0,
    0,
    (value >>> 24) & 0xff,
    (value >>> 16) & 0xff,
    (value >>> 8) & 0xff,
    value & 0xff,
  ];
  return Uint8Array.from([
    ...body,
    ...trailer,
    ...u64(objects.length),
    ...u64(top),
    ...u64(tableStart),
  ]);
}

describe('hostile binary input', () => {
  it('reads a hand-built file', () => {
    const file = bplist([[0xa2, 1, 2], [0x09], [0x51, 0x41]]);
    expect(codeOf(plistReadout(readPlistBytes(file), json))).toBe('[\n  true,\n  "A"\n]\n');
  });

  it('refuses an array that contains itself', () => {
    expect(() => readPlistBytes(bplist([[0xa1, 0]]))).toThrow(s.cycle(0));
  });

  it('refuses a reference past the object table', () => {
    expect(() => readPlistBytes(bplist([[0xa1, 7]]))).toThrow(s.badOffset(7));
  });

  it('refuses a length that runs past the file', () => {
    expect(() => readPlistBytes(bplist([[0x5f, 0x10, 0xff]]))).toThrow(s.badOffset(0));
  });

  it('refuses an unknown marker', () => {
    expect(() => readPlistBytes(bplist([[0x70]]))).toThrow(s.badMarker('0x70', 0));
  });

  it('refuses a dictionary key that is not a string', () => {
    expect(() =>
      readPlistBytes(
        bplist([
          [0xd1, 1, 1],
          [0x10, 0x01],
        ]),
      ),
    ).toThrow(s.keyNotString(0));
  });

  it('refuses a damaged trailer', () => {
    const file = bplist([[0x09]]);
    file[file.length - 26] = 0;
    expect(() => readPlistBytes(file)).toThrow(s.badTrailer);
    expect(() => readPlistBytes(encode('bplist00'))).toThrow(s.truncated);
  });

  it('refuses other binary versions', () => {
    expect(() => readPlistBytes(encode('bplist15xxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx'))).toThrow(
      s.binaryVersion('15'),
    );
  });

  it('stops a small file that expands without end', () => {
    // 40 arrays, each holding the next one twice: 2^40 values once written out.
    const objects: number[][] = [];
    for (let index = 0; index < 40; index += 1) objects.push([0xa2, index + 1, index + 1]);
    objects.push([0x09]);
    const parsed = readPlistBytes(bplist(objects));
    expect(() => toJson(parsed.root)).toThrow(s.tooLarge);
    expect(() => toXmlPlist(parsed.root)).toThrow(s.tooLarge);
    expect(nestingOf(parsed.root)).toBe(40);
  });

  it('refuses nesting deeper than the limit', () => {
    const objects: number[][] = [];
    for (let index = 0; index < MAX_NESTING + 5; index += 1) {
      objects.push([0xa1, (index + 1) >> 8, (index + 1) & 0xff]);
    }
    objects.push([0x09]);
    expect(() => readPlistBytes(bplist(objects, 0, 2))).toThrow(s.tooDeep(MAX_NESTING));
  });
});

describe('XML property lists', () => {
  it('reads the sample', () => {
    const readout = plistReadout(readPlistText(s.sample), json);
    const value = JSON.parse(codeOf(readout)) as Record<string, unknown>;
    expect(value.CFBundleVersion).toBe(412);
    expect(value.LSRequiresIPhoneOS).toBe(true);
    expect(value.ReleaseDate).toBe('2026-03-14T09:30:00Z');
    expect(value.IconChecksum).toBe('3q2+7w==');
    expect(readout.summary?.text).toBe('XML property list, 13 values.');
  });

  it('decodes entities, CDATA and Unicode, and escapes them again', () => {
    const parsed = readPlistText(
      '<plist><array><string>a &amp; b &lt;c&gt; &#233;&#x1F600; ü</string><string><![CDATA[<raw> & ]]></string><string></string></array></plist>',
    );
    expect(toJson(parsed.root).text).toBe('[\n  "a & b <c> é😀 ü",\n  "<raw> & ",\n  ""\n]\n');
    expect(toXmlPlist(parsed.root).text).toContain('<string>a &amp; b &lt;c&gt; é😀 ü</string>');
  });

  it('keeps a key named __proto__', () => {
    const parsed = readPlistText(
      '<plist><dict><key>__proto__</key><integer>1</integer><key>constructor</key><false/></dict></plist>',
    );
    expect(toJson(parsed.root).text).toBe('{\n  "__proto__": 1,\n  "constructor": false\n}\n');
  });

  it('reads integers in decimal and hexadecimal, and reals', () => {
    const parsed = readPlistText(
      '<plist><array><integer> -12 </integer><integer>0x1F</integer><integer>123456789012345678901234567890</integer><real>1e3</real><real>-.5</real><real>nan</real><real>-infinity</real></array></plist>',
    );
    expect(toXmlPlist(parsed.root).text).toContain(
      '\t<integer>-12</integer>\n\t<integer>31</integer>\n\t<integer>123456789012345678901234567890</integer>\n\t<real>1000</real>\n\t<real>-0.5</real>\n\t<real>nan</real>\n\t<real>-infinity</real>',
    );
    const readout = plistReadout(parsed, json);
    expect(codeOf(readout)).toContain('null,\n  null');
    expect(notes(readout)).toContain(s.nonFiniteNote);
  });

  it('wraps long data in lines of 68 characters', () => {
    const value: PlistValue = { type: 'data', value: new Uint8Array(100) };
    const lines = toXmlPlist(value).text.split('\n');
    expect(lines).toContain('<data>');
    expect(lines.filter((line) => /^A+=*$/.test(line)).map((line) => line.length)).toEqual([
      68, 68,
    ]);
  });

  it('writes null as an empty string, with a note', () => {
    const readout = plistReadout({ format: 'binary', root: { type: 'null' }, objects: 1 }, xml);
    expect(codeOf(readout)).toContain('<string></string>');
    expect(notes(readout)).toContain(s.nullNote(1));
  });

  it('reads dates before the year 100 as written, and checks leap days and hours', () => {
    const parsed = readPlistText(
      '<plist><array><date>0001-01-01T00:00:00Z</date><date>0099-12-31T23:59:59Z</date><date>2024-02-29T12:00:00Z</date></array></plist>',
    );
    expect(toXmlPlist(parsed.root).text).toContain(
      '\t<date>0001-01-01T00:00:00Z</date>\n\t<date>0099-12-31T23:59:59Z</date>\n\t<date>2024-02-29T12:00:00Z</date>',
    );
    for (const bad of ['2023-02-29T00:00:00Z', '2024-01-01T24:00:00Z', '0000-13-01T00:00:00Z']) {
      expect(() => readPlistText(`<plist><date>${bad}</date></plist>`), bad).toThrow(
        s.badDate(bad),
      );
    }
  });

  it('accepts a bare value without the plist wrapper', () => {
    expect(readPlistText('<array><true/></array>').root).toEqual({
      type: 'array',
      value: [{ type: 'boolean', value: true }],
    });
  });

  it('reads UTF-16 files with a byte order mark', () => {
    const text = '<plist><string>日本語</string></plist>';
    const bytes = new Uint8Array(2 + text.length * 2);
    bytes[0] = 0xff;
    bytes[1] = 0xfe;
    for (let index = 0; index < text.length; index += 1) {
      bytes[2 + index * 2] = text.charCodeAt(index) & 0xff;
      bytes[3 + index * 2] = text.charCodeAt(index) >> 8;
    }
    expect(readPlistBytes(bytes).root).toEqual({ type: 'string', value: '日本語' });
  });

  it('handles a large list', () => {
    const items = Array.from({ length: 50_000 }, (_, index) => `<integer>${index}</integer>`);
    const parsed = readPlistText(`<plist><array>${items.join('')}</array></plist>`);
    expect(plistReadout(parsed, xml).summary?.text).toBe('XML property list, 50,001 values.');
  });

  it('explains every malformed case', () => {
    const cases: [string, string][] = [
      ['', s.empty],
      ['   \n', s.empty],
      ['bplist00garbage', s.binaryText],
      ['{ Name = "x"; }', s.openStep],
      ['hello', s.notPlist],
      ['<plist><dict>', s.notXml],
      ['<html/>', s.badRoot('html')],
      ['<plist/>', s.noValue],
      ['<plist><true/><false/></plist>', s.manyValues],
      ['<plist><thing/></plist>', s.unknownElement('thing')],
      ['<plist><dict><key>a</key></dict></plist>', s.oddDict],
      ['<plist><dict><string>a</string><true/></dict></plist>', s.keyExpected('string')],
      ['<plist><integer>1.5</integer></plist>', s.badInteger('1.5')],
      ['<plist><real>abc</real></plist>', s.badReal('abc')],
      ['<plist><date>2026-02-30T00:00:00Z</date></plist>', s.badDate('2026-02-30T00:00:00Z')],
      ['<plist><date>yesterday</date></plist>', s.badDate('yesterday')],
      ['<plist><data>@@@</data></plist>', s.badData],
      ['<plist><string><b/></string></plist>', s.childElement('string')],
    ];
    for (const [input, message] of cases) {
      expect(() => readPlistText(input), input).toThrow(message);
    }
    expect(() => readPlistBytes(new Uint8Array())).toThrow(s.empty);
  });
});
