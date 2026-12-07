import { createHash, createPublicKey, verify as nodeVerify } from 'node:crypto';
import { describe, expect, it, vi } from 'vitest';
import {
  MAX_SANS,
  OID_NAMES,
  buildGeneralNames,
  buildName,
  checkName,
  colonHex,
  derToPem,
  describePublicKey,
  fingerprints,
  formatName,
  isOid,
  loadPki,
  nameTypeOid,
  oidLabel,
  oidName,
  parseSan,
  parseSanList,
  readArmoured,
  readGeneralNames,
  readName,
  readPem,
  serialNumberHex,
  signTbs,
  verifySignature,
} from './index';
import { s } from './strings';

const bytes = (...values: number[]) => new Uint8Array(values);
const hex = (data: Uint8Array | ArrayBuffer) => Buffer.from(new Uint8Array(data)).toString('hex');
const fromHex = (text: string) => new Uint8Array(Buffer.from(text.replace(/\s+/g, ''), 'hex'));

async function rejects(promise: Promise<unknown>): Promise<string> {
  try {
    await promise;
  } catch (error) {
    return (error as Error).message;
  }
  throw new Error('expected a rejection');
}

function throws(run: () => unknown): string {
  try {
    run();
  } catch (error) {
    return (error as Error).message;
  }
  throw new Error('expected an error');
}

// A short DER SEQUENCE to stand in for a certificate where only the armour matters.
const SAMPLE_DER = fromHex('3006020101020102');

describe('derToPem and readPem', () => {
  it('wraps Base64 at 64 characters between BEGIN and END lines', () => {
    const der = new Uint8Array(100).map((_, index) => index);
    const pem = derToPem(der, 'CERTIFICATE');
    const lines = pem.trimEnd().split('\n');
    expect(lines[0]).toBe('-----BEGIN CERTIFICATE-----');
    expect(lines.at(-1)).toBe('-----END CERTIFICATE-----');
    expect(lines[1]).toHaveLength(64);
    expect(lines.slice(1, -1).every((line) => line.length <= 64)).toBe(true);
    expect(pem.endsWith('\n')).toBe(true);
    expect(Buffer.from(lines.slice(1, -1).join(''), 'base64')).toEqual(Buffer.from(der));
  });

  it('round-trips through readPem with the label', () => {
    const [block] = readPem(derToPem(SAMPLE_DER, 'CERTIFICATE REQUEST'));
    expect(block?.label).toBe('CERTIFICATE REQUEST');
    expect(hex(block?.der ?? new Uint8Array())).toBe('3006020101020102');
  });

  it('reads several blocks in order, with CRLF and text around them', () => {
    const text =
      'subject=CN=one\r\n' +
      derToPem(bytes(1, 2, 3), 'CERTIFICATE').replace(/\n/g, '\r\n') +
      'Some notes in between.\r\n' +
      derToPem(bytes(4, 5), 'PRIVATE KEY') +
      'trailing text';
    const blocks = readPem(text);
    expect(blocks.map((block) => block.label)).toEqual(['CERTIFICATE', 'PRIVATE KEY']);
    expect(blocks.map((block) => hex(block.der))).toEqual(['010203', '0405']);
  });

  it('tolerates a mismatched END label, a missing label and RFC 1421 headers', () => {
    const body = Buffer.from(SAMPLE_DER).toString('base64');
    expect(
      readPem(`-----BEGIN X509 CERTIFICATE-----\n${body}\n-----END CERTIFICATE-----`)[0]?.label,
    ).toBe('X509 CERTIFICATE');
    expect(readPem(`-----BEGIN-----\n${body}\n-----END-----`)[0]?.label).toBe('');
    const withHeaders = `-----BEGIN RSA PRIVATE KEY-----\nProc-Type: 4,ENCRYPTED\nDEK-Info: AES-128-CBC,00\n\n${body}\n-----END RSA PRIVATE KEY-----`;
    expect(hex(readPem(withHeaders)[0]?.der ?? new Uint8Array())).toBe('3006020101020102');
  });

  it('reports a block with no END line, an empty block and garbage inside', () => {
    expect(throws(() => readPem('-----BEGIN CERTIFICATE-----\nMIIB'))).toBe(
      s.unclosedBlock('CERTIFICATE'),
    );
    const nested = `-----BEGIN CERTIFICATE-----\nAAAA\n${derToPem(SAMPLE_DER, 'CERTIFICATE')}`;
    expect(throws(() => readPem(nested))).toBe(s.unclosedBlock('CERTIFICATE'));
    expect(throws(() => readPem('-----BEGIN CERTIFICATE-----\n\n-----END CERTIFICATE-----'))).toBe(
      s.emptyBlock(1),
    );
    const garbage = `${derToPem(SAMPLE_DER, 'CERTIFICATE')}-----BEGIN CERTIFICATE-----\nMIIB!!not base64!!\n-----END CERTIFICATE-----`;
    expect(throws(() => readPem(garbage))).toBe(s.badBlock(2));
    expect(throws(() => readPem('no armour here'))).toBe(s.noPem);
  });
});

describe('readArmoured', () => {
  it('recognises raw DER bytes, including truncated ones', () => {
    expect(readArmoured(SAMPLE_DER)).toEqual({
      format: 'der',
      blocks: [{ label: '', der: SAMPLE_DER }],
    });
    const truncated = fromHex('308203e8a003020102');
    expect(readArmoured(truncated).format).toBe('der');
  });

  it('reads PEM given as text or as the bytes of a file', () => {
    const pem = derToPem(SAMPLE_DER, 'CERTIFICATE');
    expect(readArmoured(pem).format).toBe('pem');
    const fromFile = readArmoured(new TextEncoder().encode(`﻿${pem}`));
    expect(fromFile.format).toBe('pem');
    expect(hex(fromFile.blocks[0]?.der ?? new Uint8Array())).toBe('3006020101020102');
  });

  it('reads bare Base64, with line breaks', () => {
    const base64 = Buffer.from(SAMPLE_DER).toString('base64');
    const result = readArmoured(`  ${base64.slice(0, 4)}\n${base64.slice(4)}  `);
    expect(result.format).toBe('base64');
    expect(hex(result.blocks[0]?.der ?? new Uint8Array())).toBe('3006020101020102');
  });

  it('refuses empty input, prose and text that merely starts with a zero', () => {
    expect(throws(() => readArmoured(''))).toBe(s.empty);
    expect(throws(() => readArmoured('   \n'))).toBe(s.empty);
    expect(throws(() => readArmoured(new Uint8Array(0)))).toBe(s.empty);
    expect(throws(() => readArmoured('This is not a certificate.'))).toBe(s.noPem);
    expect(throws(() => readArmoured(new TextEncoder().encode('0 apples, 3 pears')))).toBe(s.noPem);
  });
});

describe('checkName', () => {
  it('normalises types and upper-cases the country', () => {
    expect(
      checkName([
        { type: 'cn', value: 'example.com' },
        { type: 'E', value: 'ops@example.com' },
        { type: '2.5.4.10', value: 'Example' },
        { type: 'countryName', value: 'de' },
        { type: '1.2.3.4', value: 'custom' },
      ]),
    ).toEqual([
      { type: 'CN', value: 'example.com' },
      { type: 'emailAddress', value: 'ops@example.com' },
      { type: 'O', value: 'Example' },
      { type: 'C', value: 'DE' },
      { type: '1.2.3.4', value: 'custom' },
    ]);
    expect(nameTypeOid('ST')).toBe('2.5.4.8');
    expect(nameTypeOid('DC')).toBe('0.9.2342.19200300.100.1.25');
    expect(nameTypeOid('nonsense')).toBeNull();
    expect(nameTypeOid('__proto__')).toBeNull();
  });

  it('counts length in characters, not UTF-16 units', () => {
    const emoji = '😀'.repeat(64);
    expect(checkName([{ type: 'CN', value: emoji }])).toHaveLength(1);
    expect(throws(() => checkName([{ type: 'CN', value: `${emoji}a` }]))).toBe(
      s.nameTooLong('CN', 64),
    );
    expect(checkName([{ type: 'L', value: 'x'.repeat(128) }])).toHaveLength(1);
    expect(throws(() => checkName([{ type: 'L', value: 'x'.repeat(129) }]))).toBe(
      s.nameTooLong('L', 128),
    );
  });

  it('says plainly what is wrong with a field', () => {
    expect(throws(() => checkName([{ type: 'XX', value: 'a' }]))).toBe(s.unknownNameType('XX'));
    expect(throws(() => checkName([{ type: 'O', value: '' }]))).toBe(s.emptyNameValue('O'));
    expect(throws(() => checkName([{ type: 'C', value: 'USA' }]))).toBe(s.badCountry);
    expect(throws(() => checkName([{ type: 'C', value: 'U1' }]))).toBe(s.badCountry);
    expect(throws(() => checkName([{ type: 'OU', value: 'a\tb' }]))).toBe(s.controlCharacter('OU'));
    expect(throws(() => checkName([{ type: 'serialNumber', value: 'Nº 5' }]))).toBe(
      s.notPrintable('serialNumber', 'º'),
    );
    expect(throws(() => checkName([{ type: 'emailAddress', value: 'jü@example.com' }]))).toBe(
      s.notAscii('emailAddress', 'ü'),
    );
    const many = Array.from({ length: 33 }, () => ({ type: 'OU', value: 'x' }));
    expect(throws(() => checkName(many))).toBe(s.tooManyNameFields(32));
  });
});

describe('buildName and readName', () => {
  it('encodes a one-field name exactly', async () => {
    const name = await buildName([{ type: 'CN', value: 'a' }]);
    expect(hex(name.toSchema().toBER())).toBe('300c310a30080603550403130161');
  });

  it('chooses PrintableString, UTF8String or IA5String per field and keeps the order', async () => {
    const name = await buildName([
      { type: 'C', value: 'nz' },
      { type: 'O', value: 'Zoë & Co' },
      { type: 'OU', value: 'Ops' },
      { type: 'CN', value: 'www.example.com' },
      { type: 'emailAddress', value: 'ops@example.com' },
      { type: 'DC', value: 'example' },
    ]);
    const tags = name.typesAndValues.map(
      (field) => (field.value as unknown as { idBlock: { tagNumber: number } }).idBlock.tagNumber,
    );
    expect(tags).toEqual([19, 12, 19, 19, 22, 22]);
    const { pkijs } = await loadPki();
    const parsed = pkijs.RelativeDistinguishedNames.fromBER(name.toSchema().toBER());
    expect(readName(parsed)).toEqual([
      { type: 'C', value: 'NZ' },
      { type: 'O', value: 'Zoë & Co' },
      { type: 'OU', value: 'Ops' },
      { type: 'CN', value: 'www.example.com' },
      { type: 'emailAddress', value: 'ops@example.com' },
      { type: 'DC', value: 'example' },
    ]);
    // One field per RDN: six SETs.
    expect(parsed.toSchema().valueBlock.value).toHaveLength(6);
  });

  it('reads BMPString, non-Latin text and non-string values', async () => {
    const { pkijs, asn1js } = await loadPki();
    const name = new pkijs.RelativeDistinguishedNames({
      typesAndValues: [
        new pkijs.AttributeTypeAndValue({
          type: '2.5.4.3',
          value: new asn1js.BmpString({ value: 'Ελληνικά' }),
        }),
        new pkijs.AttributeTypeAndValue({
          type: '2.5.4.10',
          value: new asn1js.Utf8String({ value: '日本語 🎌' }),
        }),
        new pkijs.AttributeTypeAndValue({
          type: '1.2.3.4',
          // Not a string type at all, as a malformed or exotic certificate might hold.
          value: new asn1js.OctetString({
            valueHex: bytes(0xab, 0xcd),
          }) as unknown as InstanceType<typeof asn1js.Utf8String>,
        }),
      ],
    });
    const parsed = pkijs.RelativeDistinguishedNames.fromBER(name.toSchema().toBER());
    // Built this way, pkijs puts the three fields into one multi-valued RDN.
    expect(readName(parsed)).toEqual([
      { type: 'CN', value: 'Ελληνικά' },
      { type: 'O', value: '日本語 🎌', sameRdn: true },
      { type: '1.2.3.4', value: '#0402abcd', encoded: true, sameRdn: true },
    ]);
  });
});

describe('formatName', () => {
  it('writes the last field first, as RFC 4514 does', () => {
    expect(
      formatName([
        { type: 'C', value: 'US' },
        { type: 'O', value: 'Example' },
        { type: 'CN', value: 'example.com' },
      ]),
    ).toBe('CN=example.com,O=Example,C=US');
    expect(formatName([])).toBe('');
  });

  it('escapes the characters RFC 4514 requires', () => {
    expect(formatName([{ type: 'O', value: 'Example, Inc.' }])).toBe('O=Example\\, Inc.');
    expect(formatName([{ type: 'CN', value: 'a+b"c\\d<e>f;g' }])).toBe(
      'CN=a\\+b\\"c\\\\d\\<e\\>f\\;g',
    );
    expect(formatName([{ type: 'CN', value: '#hash' }])).toBe('CN=\\#hash');
    expect(formatName([{ type: 'CN', value: ' padded ' }])).toBe('CN=\\ padded\\ ');
    expect(formatName([{ type: 'CN', value: ' ' }])).toBe('CN=\\ ');
    expect(formatName([{ type: 'CN', value: 'nul\u0000' }])).toBe('CN=nul\\00');
    expect(formatName([{ type: 'CN', value: 'Zoë 日本 😀' }])).toBe('CN=Zoë 日本 😀');
    expect(formatName([{ type: '1.2.3.4', value: '#0402abcd', encoded: true }])).toBe(
      '1.2.3.4=#0402abcd',
    );
  });
});

describe('parseSan', () => {
  it('recognises each kind without a prefix', async () => {
    expect(await parseSan('Example.COM.')).toEqual({ kind: 'dns', value: 'example.com' });
    expect(await parseSan('*.example.com')).toEqual({ kind: 'dns', value: '*.example.com' });
    expect(await parseSan('192.0.2.1')).toEqual({ kind: 'ip', value: '192.0.2.1' });
    expect(await parseSan('2001:DB8:0:0::1')).toEqual({ kind: 'ip', value: '2001:db8::1' });
    expect(await parseSan('[::1]')).toEqual({ kind: 'ip', value: '::1' });
    expect(await parseSan('ops@example.com')).toEqual({ kind: 'email', value: 'ops@example.com' });
    expect(await parseSan('https://example.com/a?b=c')).toEqual({
      kind: 'uri',
      value: 'https://example.com/a?b=c',
    });
    expect(await parseSan('spiffe://example.org/service')).toEqual({
      kind: 'uri',
      value: 'spiffe://example.org/service',
    });
  });

  it('follows an explicit prefix', async () => {
    expect(await parseSan('DNS:localhost')).toEqual({ kind: 'dns', value: 'localhost' });
    expect(await parseSan('ip:10.0.0.1')).toEqual({ kind: 'ip', value: '10.0.0.1' });
    expect(await parseSan('email:a@b.example')).toEqual({ kind: 'email', value: 'a@b.example' });
    expect(await parseSan('URI:urn:uuid:1')).toEqual({ kind: 'uri', value: 'urn:uuid:1' });
  });

  it('converts internationalised names to xn-- form and back (RFC 3492 answers)', async () => {
    expect(await parseSan('bücher.example')).toEqual({
      kind: 'dns',
      value: 'xn--bcher-kva.example',
      unicode: 'bücher.example',
    });
    expect(await parseSan('MÜNCHEN.de')).toEqual({
      kind: 'dns',
      value: 'xn--mnchen-3ya.de',
      unicode: 'münchen.de',
    });
    expect(await parseSan('例え。テスト')).toEqual({
      kind: 'dns',
      value: 'xn--r8jz45g.xn--zckzah',
      unicode: '例え.テスト',
    });
    expect(await parseSan('xn--bcher-kva.example')).toEqual({
      kind: 'dns',
      value: 'xn--bcher-kva.example',
      unicode: 'bücher.example',
    });
    expect(await parseSan('info@bücher.example')).toEqual({
      kind: 'email',
      value: 'info@xn--bcher-kva.example',
      unicode: 'info@bücher.example',
    });
  });

  it('says what is wrong with a name', async () => {
    expect(await rejects(parseSan('*.com'))).toBe(s.badWildcard('*.com'));
    expect(await rejects(parseSan('a.*.example.com'))).toBe(s.badWildcard('a.*.example.com'));
    expect(await rejects(parseSan('w*.example.com'))).toBe(s.badWildcard('w*.example.com'));
    expect(await rejects(parseSan('exa_mple.com'))).toBe(s.badHost('exa_mple.com'));
    expect(await rejects(parseSan('-a.example'))).toBe(s.badHost('-a.example'));
    expect(await rejects(parseSan('a..example'))).toBe(s.badHost('a..example'));
    const long = `${'a'.repeat(64)}.example`;
    expect(await rejects(parseSan(long))).toBe(s.hostTooLong(long));
    expect(await rejects(parseSan('256.1.1.1'))).toBe(s.badIp('256.1.1.1'));
    expect(await rejects(parseSan('IP:example.com'))).toBe(s.badIp('example.com'));
    expect(await rejects(parseSan('fe80::1%eth0'))).toBe(s.ipZone('fe80::1%eth0'));
    expect(await rejects(parseSan('jü@example.com'))).toBe(s.emailNotAscii('jü@example.com'));
    expect(await rejects(parseSan('@example.com'))).toBe(s.badEmail('@example.com'));
    expect(await rejects(parseSan('a b@example.com'))).toBe(s.badEmail('a b@example.com'));
    expect(await rejects(parseSan('https://bücher.de/'))).toBe(s.uriNotAscii('https://bücher.de/'));
    expect(await rejects(parseSan('URI:nothing'))).toBe(s.badUri('nothing'));
  });
});

describe('parseSanList', () => {
  it('splits on lines, commas and spaces, keeps order and drops duplicates', async () => {
    const list = await parseSanList(
      'example.com, www.example.com\r\nIP Address:192.0.2.1\nDNS: example.com\n\n  ops@example.com ',
    );
    expect(list).toEqual([
      { kind: 'dns', value: 'example.com' },
      { kind: 'dns', value: 'www.example.com' },
      { kind: 'ip', value: '192.0.2.1' },
      { kind: 'email', value: 'ops@example.com' },
    ]);
    expect(await parseSanList('')).toEqual([]);
    expect(await parseSanList(' \n , ')).toEqual([]);
  });

  it('caps the list', async () => {
    const hosts = Array.from({ length: MAX_SANS }, (_, index) => `h${index}.example`);
    expect(await parseSanList(hosts.join('\n'))).toHaveLength(MAX_SANS);
    expect(await rejects(parseSanList([...hosts, 'one-more.example'].join('\n')))).toBe(
      s.tooManySans(MAX_SANS),
    );
  });
});

describe('buildGeneralNames and readGeneralNames', () => {
  it('encodes each kind with its context tag', async () => {
    const der = async (value: string) =>
      hex((await buildGeneralNames([await parseSan(value)])).toSchema().toBER());
    expect(await der('a.b')).toBe('3005820361' + '2e62');
    expect(await der('192.0.2.1')).toBe('30068704c0000201');
    expect(await der('::1')).toBe(`30128710${'00'.repeat(15)}01`);
    expect(await der('a@b')).toBe('3005810361' + '4062');
    expect(await der('urn:x')).toBe('300786057572' + '6e3a78');
  });

  it('round-trips a mixed list through DER', async () => {
    const entries = await parseSanList(
      'bücher.example *.example.com 2001:db8::8a2e:370:7334 10.1.2.3 me@example.org https://example.org/',
    );
    const { pkijs } = await loadPki();
    const built = await buildGeneralNames(entries);
    const parsed = pkijs.GeneralNames.fromBER(built.toSchema().toBER());
    expect(await readGeneralNames(parsed.names)).toEqual(entries);
  });

  it('reads the kinds a person cannot write here', async () => {
    const { pkijs, asn1js } = await loadPki();
    const directory = await buildName([
      { type: 'O', value: 'Example' },
      { type: 'CN', value: 'Directory' },
    ]);
    const upn = new asn1js.Constructed({
      idBlock: { tagClass: 3, tagNumber: 0 },
      value: [
        new asn1js.ObjectIdentifier({ value: '1.3.6.1.4.1.311.20.2.3' }),
        new asn1js.Constructed({
          idBlock: { tagClass: 3, tagNumber: 0 },
          value: [new asn1js.Utf8String({ value: 'user@example.com' })],
        }),
      ],
    });
    const sequence = new asn1js.Sequence({
      value: [
        upn,
        new pkijs.GeneralName({ type: 4, value: directory }).toSchema(),
        new pkijs.GeneralName({
          type: 8,
          value: '1.2.3.4.5',
        }).toSchema(),
      ],
    });
    const parsed = pkijs.GeneralNames.fromBER(sequence.toBER());
    expect(await readGeneralNames(parsed.names)).toEqual([
      { kind: 'otherName', value: '1.3.6.1.4.1.311.20.2.3 user@example.com' },
      { kind: 'directory', value: 'CN=Directory,O=Example' },
      { kind: 'registeredId', value: '1.2.3.4.5' },
    ]);
  });

  it('refuses to write a kind it only reads', async () => {
    expect(await rejects(buildGeneralNames([{ kind: 'directory', value: 'CN=x' }]))).toBe(
      s.badSanKind('directory'),
    );
  });
});

describe('OID names', () => {
  it('names what it knows and nothing else', () => {
    expect(oidName('2.5.29.17')).toBe('subjectAltName');
    expect(oidName('1.2.840.10045.4.3.2')).toBe('ecdsa-with-SHA256');
    expect(oidName('1.3.6.1.5.5.7.3.1')).toBe('serverAuth');
    expect(oidName('9.9.9')).toBeNull();
    expect(oidName('__proto__')).toBeNull();
    expect(oidName('toString')).toBeNull();
    expect(oidLabel('1.2.3.4')).toBe('1.2.3.4');
    expect(Object.keys(OID_NAMES).every(isOid)).toBe(true);
    expect(isOid('1.2.840.113549')).toBe(true);
    expect(isOid('1.02.3')).toBe(false);
    expect(isOid('3.1')).toBe(false);
    expect(isOid('CN')).toBe(false);
  });
});

describe('fingerprints, colonHex and serialNumberHex', () => {
  it('matches node:crypto digests of the same bytes', async () => {
    const der = new Uint8Array(5000).map((_, index) => (index * 7) % 256);
    const result = await fingerprints(der);
    const expected = (algorithm: string) =>
      createHash(algorithm).update(der).digest('hex').toUpperCase().match(/../g)?.join(':');
    expect(result.sha1).toBe(expected('sha1'));
    expect(result.sha256).toBe(expected('sha256'));
    // The SHA-256 of nothing, a published constant.
    expect((await fingerprints(new Uint8Array(0))).sha256).toBe(
      colonHex(fromHex('e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855')),
    );
  });

  it('falls back to @noble/hashes when crypto.subtle is unavailable', async () => {
    const der = new Uint8Array(5000).map((_, index) => (index * 7) % 256);
    const expected = (algorithm: string) =>
      createHash(algorithm).update(der).digest('hex').toUpperCase().match(/../g)?.join(':');
    vi.stubGlobal('crypto', { getRandomValues: crypto.getRandomValues.bind(crypto) });
    try {
      const result = await fingerprints(der);
      expect(result.sha1).toBe(expected('sha1'));
      expect(result.sha256).toBe(expected('sha256'));
      expect((await fingerprints(new Uint8Array(0))).sha256).toBe(
        colonHex(fromHex('e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855')),
      );
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('formats hex with colons in upper case', () => {
    expect(colonHex(bytes(0xab, 0x01, 0xff))).toBe('AB:01:FF');
    expect(colonHex(new Uint8Array(0))).toBe('');
  });

  it('drops the sign byte DER adds, and flags negative serials', () => {
    expect(serialNumberHex(bytes(0x00, 0x80, 0x01))).toEqual({ hex: '8001', negative: false });
    expect(serialNumberHex(bytes(0x01, 0x02))).toEqual({ hex: '0102', negative: false });
    expect(serialNumberHex(bytes(0x00))).toEqual({ hex: '00', negative: false });
    expect(serialNumberHex(new Uint8Array(0))).toEqual({ hex: '00', negative: false });
    expect(serialNumberHex(bytes(0xff, 0x10))).toEqual({ hex: 'FF10', negative: true });
  });
});

describe('describePublicKey', () => {
  async function spkiOf(algorithm: RsaHashedKeyGenParams | EcKeyGenParams | Algorithm) {
    const pair = (await crypto.subtle.generateKey(algorithm, true, [
      ...(algorithm.name === 'X25519' ? (['deriveBits'] as const) : (['sign', 'verify'] as const)),
    ])) as CryptoKeyPair;
    const { pkijs } = await loadPki();
    return pkijs.PublicKeyInfo.fromBER(await crypto.subtle.exportKey('spki', pair.publicKey));
  }

  it('gives the RSA modulus size', async () => {
    const spki = await spkiOf({
      name: 'RSASSA-PKCS1-v1_5',
      modulusLength: 2048,
      publicExponent: bytes(1, 0, 1),
      hash: 'SHA-256',
    });
    expect(await describePublicKey(spki)).toEqual({
      kind: 'rsa',
      oid: '1.2.840.113549.1.1.1',
      bits: 2048,
    });
  });

  it('gives the EC curve and its size', async () => {
    for (const [curve, bits] of [
      ['P-256', 256],
      ['P-384', 384],
      ['P-521', 521],
    ] as const) {
      const spki = await spkiOf({ name: 'ECDSA', namedCurve: curve });
      expect(await describePublicKey(spki)).toEqual({
        kind: 'ec',
        oid: '1.2.840.10045.2.1',
        curve,
        bits,
      });
    }
  });

  it('knows Ed25519 and X25519, and reports other keys by OID', async () => {
    expect(await describePublicKey(await spkiOf({ name: 'Ed25519' }))).toEqual({
      kind: 'ed25519',
      oid: '1.3.101.112',
      bits: 256,
    });
    expect(await describePublicKey(await spkiOf({ name: 'X25519' }))).toEqual({
      kind: 'x25519',
      oid: '1.3.101.110',
      bits: 256,
    });
    const { pkijs, asn1js } = await loadPki();
    const odd = new pkijs.PublicKeyInfo({
      algorithm: new pkijs.AlgorithmIdentifier({ algorithmId: '1.2.643.7.1.1.1.1' }),
      subjectPublicKey: new asn1js.BitString({ valueHex: bytes(1, 2, 3) }),
    });
    expect(await describePublicKey(odd)).toEqual({ kind: 'other', oid: '1.2.643.7.1.1.1.1' });
  });

  it('does not take explicit EC parameters for a curve name', async () => {
    const { pkijs, asn1js } = await loadPki();
    const point = new Uint8Array(65);
    point[0] = 4;
    const explicit = pkijs.PublicKeyInfo.fromBER(
      new pkijs.PublicKeyInfo({
        algorithm: new pkijs.AlgorithmIdentifier({
          algorithmId: '1.2.840.10045.2.1',
          // ECParameters as a SEQUENCE (version 1 and the rest), not a named curve OID.
          algorithmParams: new asn1js.Sequence({ value: [new asn1js.Integer({ value: 1 })] }),
        }),
        subjectPublicKey: new asn1js.BitString({ valueHex: point }),
      })
        .toSchema()
        .toBER(),
    );
    expect(await describePublicKey(explicit)).toEqual({
      kind: 'ec',
      oid: '1.2.840.10045.2.1',
      bits: 256,
    });
  });
});

describe('signTbs and verifySignature', () => {
  const data = new TextEncoder().encode('to be signed: Zoë 😀');

  async function check(algorithm: RsaHashedKeyGenParams | EcKeyGenParams | Algorithm) {
    const pair = (await crypto.subtle.generateKey(algorithm, true, [
      'sign',
      'verify',
    ])) as CryptoKeyPair;
    const { pkijs, asn1js } = await loadPki();
    const spkiDer = new Uint8Array(await crypto.subtle.exportKey('spki', pair.publicKey));
    const publicKey = pkijs.PublicKeyInfo.fromBER(spkiDer);
    const { algorithm: signatureAlgorithm, signature } = await signTbs(data, pair.privateKey);
    const bitString = new asn1js.BitString({ valueHex: signature });
    const verdict = await verifySignature({
      data,
      signature: bitString,
      algorithm: signatureAlgorithm,
      publicKey,
    });
    const tampered = Uint8Array.from(data);
    tampered[0] = (tampered[0] ?? 0) ^ 1;
    const tamperedVerdict = await verifySignature({
      data: tampered,
      signature: bitString,
      algorithm: signatureAlgorithm,
      publicKey,
    });
    return { signatureAlgorithm, signature, spkiDer, verdict, tamperedVerdict };
  }

  it('signs with RSA PKCS #1 v1.5 and the key’s hash, verified by node:crypto too', async () => {
    const result = await check({
      name: 'RSASSA-PKCS1-v1_5',
      modulusLength: 2048,
      publicExponent: bytes(1, 0, 1),
      hash: 'SHA-256',
    });
    expect(result.signatureAlgorithm.algorithmId).toBe('1.2.840.113549.1.1.11');
    expect(result.verdict).toBe('valid');
    expect(result.tamperedVerdict).toBe('invalid');
    const key = createPublicKey({ key: Buffer.from(result.spkiDer), format: 'der', type: 'spki' });
    expect(nodeVerify('sha256', data, key, result.signature)).toBe(true);
  });

  it('signs with ECDSA and writes the signature as DER, verified by node:crypto too', async () => {
    for (const [curve, oid, hash] of [
      ['P-256', '1.2.840.10045.4.3.2', 'sha256'],
      ['P-384', '1.2.840.10045.4.3.3', 'sha384'],
      ['P-521', '1.2.840.10045.4.3.4', 'sha512'],
    ] as const) {
      const result = await check({ name: 'ECDSA', namedCurve: curve });
      expect(result.signatureAlgorithm.algorithmId).toBe(oid);
      expect(result.signatureAlgorithm.algorithmParams).toBeUndefined();
      expect(result.signature[0]).toBe(0x30);
      expect(result.verdict).toBe('valid');
      expect(result.tamperedVerdict).toBe('invalid');
      const key = createPublicKey({
        key: Buffer.from(result.spkiDer),
        format: 'der',
        type: 'spki',
      });
      expect(nodeVerify(hash, data, { key, dsaEncoding: 'der' }, result.signature)).toBe(true);
    }
  });

  it('signs with Ed25519, verified by node:crypto too', async () => {
    const result = await check({ name: 'Ed25519' });
    expect(result.signatureAlgorithm.algorithmId).toBe('1.3.101.112');
    expect(result.signature).toHaveLength(64);
    expect(result.verdict).toBe('valid');
    expect(result.tamperedVerdict).toBe('invalid');
    const key = createPublicKey({ key: Buffer.from(result.spkiDer), format: 'der', type: 'spki' });
    expect(nodeVerify(null, data, key, result.signature)).toBe(true);
  });

  it('refuses keys it cannot sign with', async () => {
    const sha1 = (await crypto.subtle.generateKey(
      {
        name: 'RSASSA-PKCS1-v1_5',
        modulusLength: 1024,
        publicExponent: bytes(1, 0, 1),
        hash: 'SHA-1',
      },
      false,
      ['sign'],
    )) as CryptoKeyPair;
    expect(await rejects(signTbs(data, sha1.privateKey))).toBe(s.unsupportedKey);
    const hmac = await crypto.subtle.generateKey({ name: 'HMAC', hash: 'SHA-256' }, false, [
      'sign',
    ]);
    expect(await rejects(signTbs(data, hmac))).toBe(s.unsupportedKey);
  });

  it('refuses to sign with a plain message when crypto.subtle is unavailable', async () => {
    const pair = (await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, false, [
      'sign',
    ])) as CryptoKeyPair;
    vi.stubGlobal('crypto', { getRandomValues: crypto.getRandomValues.bind(crypto) });
    try {
      expect(await rejects(signTbs(data, pair.privateKey))).toBe(s.noWebCrypto);
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('answers unchecked for an algorithm Web Crypto does not have', async () => {
    const { pkijs, asn1js } = await loadPki();
    const pair = (await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, [
      'sign',
      'verify',
    ])) as CryptoKeyPair;
    const publicKey = pkijs.PublicKeyInfo.fromBER(
      await crypto.subtle.exportKey('spki', pair.publicKey),
    );
    expect(
      await verifySignature({
        data,
        signature: new asn1js.BitString({ valueHex: bytes(1, 2, 3) }),
        algorithm: new pkijs.AlgorithmIdentifier({ algorithmId: '1.2.643.7.1.1.3.2' }),
        publicKey,
      }),
    ).toBe('unchecked');
  });
});

describe('review probes', () => {
  it('writes a minimal DER ECDSA signature whatever leading zeros or high bits r and s have', async () => {
    const pair = (await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, false, [
      'sign',
    ])) as CryptoKeyPair;
    const original = crypto.subtle.sign.bind(crypto.subtle);
    const cases: [string, string][] = [
      // r with two leading zero bytes (stripped), s with the high bit set (00 added).
      [`0000${'7f'.repeat(30)}`, 'ff'.repeat(32)],
      // r is zero, s is one.
      ['00'.repeat(32), `${'00'.repeat(31)}01`],
      // r with a zero byte before a high bit: the zero stays.
      [`00${'80'.repeat(31)}`, `01${'00'.repeat(31)}`],
    ];
    const expected = [
      `3043021e${'7f'.repeat(30)}022100${'ff'.repeat(32)}`,
      '3006020100020101',
      `3044022000${'80'.repeat(31)}022001${'00'.repeat(31)}`,
    ];
    try {
      for (const [index, [r, sValue]] of cases.entries()) {
        crypto.subtle.sign = () => Promise.resolve(fromHex(r + sValue).buffer);
        const { signature } = await signTbs(bytes(1), pair.privateKey);
        expect(hex(signature)).toBe(expected[index]);
      }
    } finally {
      crypto.subtle.sign = original;
    }
  });

  it('keeps every field of a multi-valued RDN, in order, and shows it with +', async () => {
    const { pkijs, asn1js } = await loadPki();
    const field = (type: string, value: string) =>
      new pkijs.AttributeTypeAndValue({
        type,
        value: new asn1js.Utf8String({ value }),
      }).toSchema();
    const der = new asn1js.Sequence({
      value: [
        new asn1js.Set({ value: [field('2.5.4.6', 'NZ')] }),
        new asn1js.Set({ value: [field('2.5.4.10', 'Example'), field('2.5.4.11', 'Ops')] }),
        new asn1js.Set({ value: [field('2.5.4.3', 'www.example.com')] }),
      ],
    }).toBER();
    const fields = readName(pkijs.RelativeDistinguishedNames.fromBER(der));
    expect(fields.map((item) => item.value)).toEqual(['NZ', 'Example', 'Ops', 'www.example.com']);
    expect(formatName(fields)).toBe('CN=www.example.com,O=Example+OU=Ops,C=NZ');
    // A name with no multi-valued RDN is unchanged.
    expect(
      formatName(
        readName(
          await buildName([
            { type: 'O', value: 'A' },
            { type: 'CN', value: 'b' },
          ]),
        ),
      ),
    ).toBe('CN=b,O=A');
  });

  it('round-trips the order of a long subject, and escapes every special character', async () => {
    const order: NameAttributeLike[] = [
      { type: 'DC', value: 'com' },
      { type: 'DC', value: 'example' },
      { type: 'C', value: 'NZ' },
      { type: 'O', value: '#1 "Best", <Ltd>; a+b\\c' },
      { type: 'OU', value: ' lead and trail ' },
      { type: 'CN', value: 'Zoë 😀' },
    ];
    const { pkijs } = await loadPki();
    const parsed = pkijs.RelativeDistinguishedNames.fromBER(
      (await buildName(order)).toSchema().toBER(),
    );
    const fields = readName(parsed);
    expect(fields).toEqual(order);
    expect(formatName(fields)).toBe(
      'CN=Zoë 😀,OU=\\ lead and trail\\ ,O=\\#1 \\"Best\\"\\, \\<Ltd\\>\\; a\\+b\\\\c,C=NZ,DC=example,DC=com',
    );
  });

  it('reads PEM with tabs, missing padding, CRLF, several blocks and a wrong END label', () => {
    const pem = derToPem(fromHex('300602010102010203'), 'CERTIFICATE');
    const body = pem.split('\n')[1] ?? '';
    const unpadded = body.replace(/=+$/, '');
    const text = `Subject: something\r\n-----BEGIN CERTIFICATE-----\r\n${unpadded.slice(0, 5)}\t ${unpadded.slice(5)}\r\n-----END X509 CRL-----\r\nbetween\r\n${pem}trailing`;
    const blocks = readPem(text);
    expect(blocks.map((block) => block.label)).toEqual(['CERTIFICATE', 'CERTIFICATE']);
    expect(blocks.map((block) => hex(block.der))).toEqual([
      '300602010102010203',
      '300602010102010203',
    ]);
  });

  it('reads IP names in their canonical forms, and shows an IP name of the wrong length as hex', async () => {
    expect(await parseSan('2001:0DB8:0000:0000:0000:0000:0000:0001')).toEqual({
      kind: 'ip',
      value: '2001:db8::1',
    });
    const mapped = await parseSan('::ffff:192.0.2.1');
    expect(mapped.kind).toBe('ip');
    const { pkijs, asn1js } = await loadPki();
    const der = (await buildGeneralNames([mapped])).toSchema().toBER();
    expect(hex(der)).toBe(`30128710${'00'.repeat(10)}ffffc0000201`);
    const odd = pkijs.GeneralNames.fromBER(
      new asn1js.Sequence({
        value: [
          new pkijs.GeneralName({
            type: 7,
            value: new asn1js.OctetString({ valueHex: bytes(192, 0, 2) }),
          }).toSchema(),
        ],
      }).toBER(),
    );
    const [entry] = await readGeneralNames(odd.names);
    expect(entry?.kind).toBe('ip');
    expect(entry?.value).not.toBe('192.0.2');
    expect(entry?.value).toMatch(/c0.?00.?02/i);
  });

  it('converts IDN hosts and e-mail domains both ways, and checks wildcards', async () => {
    expect(await parseSan('*.BÜCHER.example')).toEqual({
      kind: 'dns',
      value: '*.xn--bcher-kva.example',
      unicode: '*.bücher.example',
    });
    expect(await parseSan('xn--bcher-kva.example')).toEqual({
      kind: 'dns',
      value: 'xn--bcher-kva.example',
      unicode: 'bücher.example',
    });
    expect(await parseSan('user@bücher.example')).toEqual({
      kind: 'email',
      value: 'user@xn--bcher-kva.example',
      unicode: 'user@bücher.example',
    });
    for (const bad of [
      '*.*.example.com',
      'a.*.example.com',
      'w*.example.com',
      '*.com',
      'ü@x.example',
    ]) {
      expect(await rejects(parseSan(bad))).not.toBe('');
    }
  });

  it('gives a 20-byte serial with the high bit set without its sign byte', () => {
    const serial = new Uint8Array([0x00, 0x80, ...new Array<number>(19).fill(0xff)]);
    expect(serialNumberHex(serial)).toEqual({ hex: `80${'FF'.repeat(19)}`, negative: false });
  });

  // No wall-clock bound (the machine may be loaded); a runaway scan would hit the test timeout.
  it('refuses a huge paste of junk', { timeout: 30_000 }, () => {
    expect(
      throws(() => readArmoured('-----BEGIN CERTIFICATE-----\n' + 'A'.repeat(2_000_000))),
    ).toBe(s.unclosedBlock('CERTIFICATE'));
    expect(throws(() => readArmoured('-----BEGIN X-----'.repeat(50_000)))).not.toBe('');
  });
});

type NameAttributeLike = { type: string; value: string };
