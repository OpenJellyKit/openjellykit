import { X509Certificate, createHash } from 'node:crypto';
import type { Extension } from 'pkijs';
import { beforeAll, describe, expect, it } from 'vitest';
import {
  buildGeneralNames,
  buildName,
  derToPem,
  loadPki,
  parseSanList,
  signTbs,
  type NameAttribute,
} from '@/engines/x509-fields';
import { isToolError } from '@/lib/errors';
import type { ReadoutSection } from '@/lib/readout';
import {
  MAX_CERTIFICATES,
  decodeCertificates,
  decodeReadout,
  keyText,
  keyUsageNames,
  validityAt,
  type CertificateReport,
} from './logic';
import { s } from './strings';

const DAY = 86_400_000;
const NOW = Date.UTC(2026, 0, 15, 12, 0, 0);
const bytes = (...values: number[]) => new Uint8Array(values);

async function rejects(promise: Promise<unknown>): Promise<{ message: string; detail?: string }> {
  try {
    await promise;
  } catch (error) {
    if (!isToolError(error)) throw error;
    return { message: error.message, detail: error.detail };
  }
  throw new Error('expected a rejection');
}

type KeyParams = RsaHashedKeyGenParams | EcKeyGenParams | Algorithm;

const RSA: RsaHashedKeyGenParams = {
  name: 'RSASSA-PKCS1-v1_5',
  modulusLength: 2048,
  publicExponent: bytes(1, 0, 1),
  hash: 'SHA-256',
};
const P256: EcKeyGenParams = { name: 'ECDSA', namedCurve: 'P-256' };

async function keyPair(params: KeyParams): Promise<CryptoKeyPair> {
  return (await crypto.subtle.generateKey(params, true, ['sign', 'verify'])) as CryptoKeyPair;
}

type CertSpec = {
  key: CryptoKeyPair;
  subject: NameAttribute[];
  issuer?: NameAttribute[];
  /** Signs with this key instead of the certificate's own. */
  signer?: CryptoKey;
  version?: number;
  serial?: Uint8Array;
  notBefore?: Date;
  notAfter?: Date;
  extensions?: Extension[];
  /** Records this signature algorithm and writes random bytes as the signature. */
  signatureOid?: string;
};

/** Builds and signs a certificate with pkijs and Web Crypto, here in the test. */
async function makeCertificate(spec: CertSpec): Promise<Uint8Array<ArrayBuffer>> {
  const { pkijs, asn1js } = await loadPki();
  const certificate = new pkijs.Certificate();
  certificate.version = spec.version ?? 2;
  certificate.serialNumber = new asn1js.Integer({ valueHex: spec.serial ?? bytes(0x01, 0x23) });
  certificate.subject = await buildName(spec.subject);
  certificate.issuer = await buildName(spec.issuer ?? spec.subject);
  certificate.notBefore.value = spec.notBefore ?? new Date(Date.UTC(2025, 0, 1));
  certificate.notAfter.value = spec.notAfter ?? new Date(Date.UTC(2027, 0, 1));
  certificate.subjectPublicKeyInfo = pkijs.PublicKeyInfo.fromBER(
    await crypto.subtle.exportKey('spki', spec.key.publicKey),
  );
  if (spec.extensions) certificate.extensions = spec.extensions;
  const signer = spec.signer ?? spec.key.privateKey;
  const algorithm = spec.signatureOid
    ? new pkijs.AlgorithmIdentifier({ algorithmId: spec.signatureOid })
    : (await signTbs(bytes(0), signer)).algorithm;
  certificate.signature = algorithm;
  certificate.signatureAlgorithm = algorithm;
  // encodeTBS is protected in the typings; it is how pkijs builds the part that is signed.
  const tbs = new Uint8Array(
    (certificate as unknown as { encodeTBS(): { toBER(): ArrayBuffer } }).encodeTBS().toBER(),
  );
  const signature = spec.signatureOid
    ? crypto.getRandomValues(new Uint8Array(64))
    : (await signTbs(tbs, signer)).signature;
  certificate.signatureValue = new asn1js.BitString({ valueHex: signature });
  return new Uint8Array(certificate.toSchema(true).toBER());
}

async function extension(oid: string, critical: boolean, value: { toBER(): ArrayBuffer }) {
  const { pkijs } = await loadPki();
  return new pkijs.Extension({ extnID: oid, critical, extnValue: value.toBER() });
}

async function keyId(key: CryptoKey): Promise<Uint8Array<ArrayBuffer>> {
  const spki = new Uint8Array(await crypto.subtle.exportKey('spki', key));
  return new Uint8Array(await crypto.subtle.digest('SHA-1', spki)).slice(0, 20);
}

const CA_NAME: NameAttribute[] = [
  { type: 'C', value: 'NZ' },
  { type: 'O', value: 'Example Trust' },
  { type: 'CN', value: 'Example Issuing CA' },
];
const LEAF_NAME: NameAttribute[] = [
  { type: 'C', value: 'NZ' },
  { type: 'O', value: 'Zoë & Co, Ltd' },
  { type: 'CN', value: 'www.example.com' },
];

let caKey: CryptoKeyPair;
let leafKey: CryptoKeyPair;
let caDer: Uint8Array<ArrayBuffer>;
let leafDer: Uint8Array<ArrayBuffer>;

beforeAll(async () => {
  const { pkijs, asn1js } = await loadPki();
  caKey = await keyPair(P256);
  leafKey = await keyPair(RSA);
  const caId = await keyId(caKey.publicKey);
  caDer = await makeCertificate({
    key: caKey,
    subject: CA_NAME,
    serial: bytes(0x00, 0x9f, 0x01),
    notBefore: new Date(Date.UTC(2024, 0, 1)),
    notAfter: new Date(Date.UTC(2049, 11, 31, 23, 59, 59)),
    extensions: [
      await extension(
        '2.5.29.19',
        true,
        new pkijs.BasicConstraints({ cA: true, pathLenConstraint: 0 }).toSchema(),
      ),
      // keyCertSign and cRLSign: bits 5 and 6.
      await extension(
        '2.5.29.15',
        true,
        new asn1js.BitString({ valueHex: bytes(0x06), unusedBits: 1 }),
      ),
      await extension('2.5.29.14', false, new asn1js.OctetString({ valueHex: caId })),
    ],
  });
  const sans = await parseSanList(
    'www.example.com example.com bücher.example 192.0.2.10 2001:db8::1 admin@example.com',
  );
  leafDer = await makeCertificate({
    key: leafKey,
    subject: LEAF_NAME,
    issuer: CA_NAME,
    signer: caKey.privateKey,
    serial: bytes(0x7a, 0x01, 0xff),
    notBefore: new Date(Date.UTC(2025, 11, 1)),
    notAfter: new Date(Date.UTC(2026, 2, 1, 12)),
    extensions: [
      await extension('2.5.29.17', false, (await buildGeneralNames(sans)).toSchema()),
      // digitalSignature and keyEncipherment: bits 0 and 2.
      await extension(
        '2.5.29.15',
        true,
        new asn1js.BitString({ valueHex: bytes(0xa0), unusedBits: 5 }),
      ),
      await extension(
        '2.5.29.37',
        false,
        new pkijs.ExtKeyUsage({
          keyPurposes: ['1.3.6.1.5.5.7.3.1', '1.3.6.1.5.5.7.3.2'],
        }).toSchema(),
      ),
      await extension('2.5.29.19', true, new pkijs.BasicConstraints({ cA: false }).toSchema()),
      await extension(
        '2.5.29.14',
        false,
        new asn1js.OctetString({ valueHex: await keyId(leafKey.publicKey) }),
      ),
      await extension(
        '2.5.29.35',
        false,
        new pkijs.AuthorityKeyIdentifier({
          keyIdentifier: new asn1js.OctetString({ valueHex: caId }),
        }).toSchema(),
      ),
      await extension('1.2.3.4.5.6', true, new asn1js.Utf8String({ value: 'private' })),
    ],
  });
}, 30_000);

const colon = (hex: string) => hex.toUpperCase().match(/../g)?.join(':') ?? '';

describe('decodeCertificates on a chain', () => {
  it('reads every field of a leaf, matching node:crypto’s own reading', async () => {
    const pem = derToPem(leafDer, 'CERTIFICATE') + derToPem(caDer, 'CERTIFICATE');
    const { certificates, notes } = await decodeCertificates(pem, NOW);
    expect(notes).toEqual([]);
    expect(certificates).toHaveLength(2);
    const leaf = certificates[0] as CertificateReport;
    const node = new X509Certificate(leafDer);

    expect(leaf.index).toBe(1);
    expect(leaf.version).toBe(3);
    expect(leaf.serial).toEqual({ hex: '7A01FF', negative: false });
    expect(leaf.serial.hex).toBe(node.serialNumber.toUpperCase());
    expect(leaf.subject).toEqual(LEAF_NAME);
    expect(leaf.issuer).toEqual(CA_NAME);
    expect(leaf.validity).toEqual({
      notBefore: new Date(Date.UTC(2025, 11, 1)),
      notAfter: new Date(Date.UTC(2026, 2, 1, 12)),
      status: 'current',
      days: 45,
    });
    expect(leaf.validity.notAfter.getTime()).toBe(Date.parse(node.validTo));
    expect(leaf.publicKey).toEqual({ kind: 'rsa', oid: '1.2.840.113549.1.1.1', bits: 2048 });
    expect(leaf.signatureAlgorithm).toBe('1.2.840.10045.4.3.2');
    expect(leaf.selfSigned).toBe('no');
    expect(leaf.sans?.value).toEqual([
      { kind: 'dns', value: 'www.example.com' },
      { kind: 'dns', value: 'example.com' },
      { kind: 'dns', value: 'xn--bcher-kva.example', unicode: 'bücher.example' },
      { kind: 'ip', value: '192.0.2.10' },
      { kind: 'ip', value: '2001:db8::1' },
      { kind: 'email', value: 'admin@example.com' },
    ]);
    expect(node.subjectAltName).toBe(
      'DNS:www.example.com, DNS:example.com, DNS:xn--bcher-kva.example, IP Address:192.0.2.10, IP Address:2001:DB8:0:0:0:0:0:1, email:admin@example.com',
    );
    expect(leaf.keyUsage).toEqual({
      critical: true,
      value: ['digitalSignature', 'keyEncipherment'],
    });
    expect(leaf.extKeyUsage).toEqual({
      critical: false,
      value: ['1.3.6.1.5.5.7.3.1', '1.3.6.1.5.5.7.3.2'],
    });
    expect(node.keyUsage).toEqual(['1.3.6.1.5.5.7.3.1', '1.3.6.1.5.5.7.3.2']);
    expect(leaf.basicConstraints).toEqual({
      critical: true,
      value: { ca: false, pathLength: null },
    });
    expect(node.ca).toBe(false);
    expect(leaf.subjectKeyId?.value).toBe(
      colon(Buffer.from(await keyId(leafKey.publicKey)).toString('hex')),
    );
    expect(leaf.authorityKeyId?.value).toBe(
      colon(Buffer.from(await keyId(caKey.publicKey)).toString('hex')),
    );
    expect(leaf.extensions).toEqual([
      { oid: '2.5.29.17', critical: false },
      { oid: '2.5.29.15', critical: true },
      { oid: '2.5.29.37', critical: false },
      { oid: '2.5.29.19', critical: true },
      { oid: '2.5.29.14', critical: false },
      { oid: '2.5.29.35', critical: false },
      { oid: '1.2.3.4.5.6', critical: true },
    ]);
    expect(leaf.fingerprints.sha256).toBe(node.fingerprint256);
    expect(leaf.fingerprints.sha1).toBe(node.fingerprint);
    expect(leaf.fingerprints.sha256).toBe(
      colon(createHash('sha256').update(leafDer).digest('hex')),
    );
    // node:crypto agrees the CA issued the leaf and signed it.
    const ca = new X509Certificate(caDer);
    expect(node.checkIssued(ca)).toBe(true);
    expect(node.verify(ca.publicKey)).toBe(true);
  });

  it('recognises the self-signed authority and its constraints', async () => {
    const { certificates } = await decodeCertificates(derToPem(caDer, 'CERTIFICATE'), NOW);
    const ca = certificates[0] as CertificateReport;
    expect(ca.selfSigned).toBe('yes');
    expect(ca.serial).toEqual({ hex: '9F01', negative: false });
    expect(ca.publicKey).toEqual({
      kind: 'ec',
      oid: '1.2.840.10045.2.1',
      curve: 'P-256',
      bits: 256,
    });
    expect(ca.basicConstraints).toEqual({ critical: true, value: { ca: true, pathLength: 0 } });
    expect(ca.keyUsage?.value).toEqual(['keyCertSign', 'cRLSign']);
    expect(ca.sans).toBeNull();
    expect(ca.validity.notAfter.toISOString()).toBe('2049-12-31T23:59:59.000Z');
  });

  it('builds a readout with each certificate in order and the trust caveat last', async () => {
    const pem = derToPem(leafDer, 'CERTIFICATE') + derToPem(caDer, 'CERTIFICATE');
    const readout = decodeReadout(await decodeCertificates(pem, NOW));
    expect(readout.summary).toEqual({ tone: 'ok', text: s.summaryMany(2, 0) });
    const titles = readout.sections.map((section) => ('title' in section ? section.title : null));
    expect(titles[0]).toBe(s.certificateOf(1, 2, 'www.example.com'));
    expect(titles).toContain(s.certificateOf(2, 2, 'Example Issuing CA'));
    expect(readout.sections.at(-1)).toEqual({ kind: 'note', tone: 'info', text: s.trustNote });

    const first = readout.sections[0] as Extract<ReadoutSection, { kind: 'rows' }>;
    const row = (label: string) => first.rows.find((item) => item.label === label);
    expect(row(s.subject)?.value).toBe('CN=www.example.com,O=Zoë & Co\\, Ltd,C=NZ');
    expect(row(s.issuer)?.value).toBe('CN=Example Issuing CA,O=Example Trust,C=NZ');
    expect(row(s.serialNumber)?.value).toBe('7A:01:FF');
    expect(row(s.notAfter)?.value).toBe(s.utc('2026-03-01 12:00:00'));
    expect(row(s.status)).toMatchObject({ value: s.statusCurrent(45), tone: 'ok' });
    expect(row(s.publicKey)?.value).toBe('RSA 2048-bit');
    expect(row(s.signatureAlgorithm)).toMatchObject({
      value: 'ecdsa-with-SHA256',
      hint: '1.2.840.10045.4.3.2',
    });
    expect(row(s.selfSigned)?.value).toBe(s.selfSignedNo);

    const sections = readout.sections;
    const names = sections.find(
      (section) => section.kind === 'rows' && section.title === s.alternativeNames,
    );
    expect(names).toMatchObject({
      rows: expect.arrayContaining([
        { label: 'DNS', value: 'xn--bcher-kva.example', mono: true, hint: 'bücher.example' },
        { label: 'IP', value: '2001:db8::1', mono: true },
      ]),
    });
    const usage = sections.find((section) => section.kind === 'rows' && section.title === s.usage);
    expect(usage).toMatchObject({
      rows: [
        { label: s.keyUsage, value: 'Digital signature, Key encipherment', hint: s.criticalHint },
        { label: s.extKeyUsage, value: 'TLS server authentication, TLS client authentication' },
        { label: s.basicConstraints, value: s.caNo, hint: s.criticalHint },
        { label: s.subjectKeyId },
        { label: s.authorityKeyId },
      ],
    });
    const table = sections.find((section) => section.kind === 'table');
    expect(table).toMatchObject({
      columns: [s.extension, s.oid, s.critical],
      rows: expect.arrayContaining([
        ['subjectAltName', '2.5.29.17', s.no],
        ['1.2.3.4.5.6', '1.2.3.4.5.6', s.yes],
      ]),
    });
  });
});

describe('validity', () => {
  const notBefore = new Date(Date.UTC(2026, 0, 1));
  const notAfter = new Date(Date.UTC(2026, 11, 31, 23, 59, 59));

  it('counts whole days left, since expiry and until the start', () => {
    expect(validityAt(notBefore, notAfter, NOW)).toMatchObject({ status: 'current', days: 350 });
    expect(validityAt(notBefore, notAfter, notAfter.getTime())).toMatchObject({
      status: 'current',
      days: 0,
    });
    expect(validityAt(notBefore, notAfter, notAfter.getTime() + 1)).toMatchObject({
      status: 'expired',
      days: 0,
    });
    expect(validityAt(notBefore, notAfter, notAfter.getTime() + 10 * DAY)).toMatchObject({
      status: 'expired',
      days: 10,
    });
    expect(validityAt(notBefore, notAfter, notBefore.getTime())).toMatchObject({
      status: 'current',
    });
    expect(validityAt(notBefore, notAfter, notBefore.getTime() - 1)).toMatchObject({
      status: 'notYetValid',
      days: 1,
    });
    expect(validityAt(notBefore, notAfter, notBefore.getTime() - 3 * DAY)).toMatchObject({
      status: 'notYetValid',
      days: 3,
    });
  });

  it('summarises an expired, a not yet valid and a nearly expired certificate', async () => {
    const pem = derToPem(leafDer, 'CERTIFICATE');
    const expired = decodeReadout(await decodeCertificates(pem, Date.UTC(2026, 2, 11, 12)));
    expect(expired.summary).toEqual({
      tone: 'danger',
      text: s.summaryExpired('www.example.com', 10),
    });
    const early = decodeReadout(await decodeCertificates(pem, Date.UTC(2025, 10, 29)));
    expect(early.summary).toEqual({ tone: 'warn', text: s.summaryNotYet('www.example.com', 2) });
    const soon = decodeReadout(await decodeCertificates(pem, Date.UTC(2026, 1, 20, 12)));
    expect(soon.summary).toEqual({ tone: 'warn', text: s.summaryCurrent('www.example.com', 9) });
  });
});

describe('unusual certificates', () => {
  it('reads a version 1 certificate with no extensions', async () => {
    const key = await keyPair(RSA);
    const der = await makeCertificate({
      key,
      subject: [{ type: 'CN', value: 'Zoë 日本 😀 v1' }],
      version: 0,
    });
    const { certificates } = await decodeCertificates(der, NOW);
    const certificate = certificates[0] as CertificateReport;
    expect(certificate.version).toBe(1);
    expect(certificate.extensions).toEqual([]);
    expect(certificate.sans).toBeNull();
    expect(certificate.keyUsage).toBeNull();
    expect(certificate.selfSigned).toBe('yes');
    expect(new X509Certificate(der).subject).toBe('CN=Zoë 日本 😀 v1');
    const readout = decodeReadout({ certificates, notes: [] });
    expect(readout.sections).toContainEqual({ kind: 'note', tone: 'info', text: s.noExtensionsV1 });
    expect(readout.summary?.text).toBe(s.summaryCurrent('Zoë 日本 😀 v1', 350));
  });

  it('cannot check a signature algorithm Web Crypto does not have, and says so', async () => {
    const der = await makeCertificate({
      key: await keyPair(P256),
      subject: [{ type: 'CN', value: 'GOST signed' }],
      signatureOid: '1.2.643.7.1.1.3.2',
    });
    const { certificates } = await decodeCertificates(der, NOW);
    const certificate = certificates[0] as CertificateReport;
    expect(certificate.signatureAlgorithm).toBe('1.2.643.7.1.1.3.2');
    expect(certificate.selfSigned).toBe('unchecked');
    const rows = (
      decodeReadout({ certificates, notes: [] }).sections[0] as Extract<
        ReadoutSection,
        { kind: 'rows' }
      >
    ).rows;
    expect(rows.find((row) => row.label === s.selfSigned)?.value).toBe(
      s.selfSignedUnchecked('1.2.643.7.1.1.3.2'),
    );
    expect(rows.find((row) => row.label === s.signatureAlgorithm)).toEqual({
      label: s.signatureAlgorithm,
      value: '1.2.643.7.1.1.3.2',
      mono: true,
    });
  });

  it('notices a self-signed certificate whose signature does not verify', async () => {
    const der = await makeCertificate({
      key: await keyPair(P256),
      subject: [{ type: 'CN', value: 'Tampered' }],
    });
    der[der.length - 5] = (der[der.length - 5] ?? 0) ^ 0xff;
    const { certificates } = await decodeCertificates(der, NOW);
    expect(certificates[0]?.selfSigned).toBe('badSignature');
  });

  it('checks an Ed25519 self-signature', async () => {
    const der = await makeCertificate({
      key: await keyPair({ name: 'Ed25519' }),
      subject: [{ type: 'CN', value: 'Edwards' }],
    });
    const { certificates } = await decodeCertificates(der, NOW);
    expect(certificates[0]?.selfSigned).toBe('yes');
    expect(certificates[0]?.signatureAlgorithm).toBe('1.3.101.112');
    expect(keyText(certificates[0]?.publicKey ?? { kind: 'other', oid: '' })).toBe(
      'Ed25519 (256-bit)',
    );
  });

  it('flags a negative serial number and an unreadable known extension', async () => {
    const { asn1js } = await loadPki();
    const der = await makeCertificate({
      key: await keyPair(P256),
      subject: [{ type: 'CN', value: 'Odd' }],
      serial: bytes(0xff, 0x01),
      extensions: [await extension('2.5.29.19', true, new asn1js.Utf8String({ value: 'junk' }))],
    });
    const { certificates } = await decodeCertificates(der, NOW);
    const certificate = certificates[0] as CertificateReport;
    expect(certificate.serial).toEqual({ hex: 'FF01', negative: true });
    expect(certificate.basicConstraints).toEqual({ critical: true, value: null });
    const sections = decodeReadout({ certificates, notes: [] }).sections;
    expect(sections).toContainEqual(
      expect.objectContaining({
        title: s.usage,
        rows: [
          { label: s.basicConstraints, value: s.unreadable, tone: 'warn', hint: s.criticalHint },
        ],
      }),
    );
    expect(
      (sections[0] as Extract<ReadoutSection, { kind: 'rows' }>).rows.find(
        (row) => row.label === s.serialNumber,
      ),
    ).toMatchObject({ value: 'FF:01', tone: 'warn', hint: s.negativeSerial });
  });
});

describe('input forms', () => {
  it('reads raw DER bytes, Base64 text and PEM with CRLF', async () => {
    const fromDer = await decodeCertificates(leafDer, NOW);
    const fromBase64 = await decodeCertificates(Buffer.from(leafDer).toString('base64'), NOW);
    const fromCrlf = await decodeCertificates(
      derToPem(leafDer, 'CERTIFICATE').replace(/\n/g, '\r\n'),
      NOW,
    );
    for (const result of [fromDer, fromBase64, fromCrlf]) {
      expect(result.certificates[0]?.fingerprints).toEqual(
        (await decodeCertificates(derToPem(leafDer, 'CERTIFICATE'), NOW)).certificates[0]
          ?.fingerprints,
      );
    }
  });

  it('says how much of a truncated certificate is missing', async () => {
    const error = await rejects(decodeCertificates(leafDer.slice(0, 300), NOW));
    expect(error.message).toBe(s.notCertificate);
    expect(error.detail).toBe(s.truncated(leafDer.length, 300));
  });

  it('refuses a PEM with garbage inside, and DER that is not a certificate', async () => {
    const pem = derToPem(leafDer, 'CERTIFICATE').replace(/\n(.{10})/, '\n$1!!garbage%%');
    expect((await rejects(decodeCertificates(pem, NOW))).message).toMatch(/not valid Base64/);
    const notCertificate = await rejects(
      decodeCertificates(derToPem(bytes(0x30, 0x03, 0x02, 0x01, 0x01), 'CERTIFICATE'), NOW),
    );
    expect(notCertificate.message).toBe(s.notCertificate);
    const notSequence = await rejects(
      decodeCertificates(Buffer.from('hello').toString('base64'), NOW),
    );
    expect(notSequence).toEqual({ message: s.notCertificate, detail: s.notSequence });
    expect((await rejects(decodeCertificates('', NOW))).message).toMatch(/Paste a certificate/);
  });

  it('lists keys, requests and broken blocks next to the certificates it decodes', async () => {
    const pem = [
      'Leaf certificate:',
      derToPem(leafDer, 'CERTIFICATE'),
      derToPem(bytes(0x30, 0x00), 'PRIVATE KEY'),
      derToPem(bytes(0x30, 0x00), 'CERTIFICATE REQUEST'),
      derToPem(bytes(0x30, 0x00), 'PUBLIC KEY'),
      derToPem(leafDer.slice(0, 50), 'CERTIFICATE'),
      derToPem(caDer, 'X509 CERTIFICATE'),
    ].join('\n');
    const result = await decodeCertificates(pem, NOW);
    expect(result.certificates.map((item) => item.index)).toEqual([1, 6]);
    expect(result.notes).toEqual([
      { index: 2, tone: 'warn', text: s.privateKeyBlock(2) },
      { index: 3, tone: 'info', text: s.requestBlock(3) },
      { index: 4, tone: 'info', text: s.otherBlock(4, 'PUBLIC KEY') },
      { index: 5, tone: 'danger', text: s.badBlock(5, s.truncated(leafDer.length, 50)) },
    ]);
    const readout = decodeReadout(result);
    expect(readout.sections).toContainEqual({
      kind: 'note',
      tone: 'warn',
      text: s.privateKeyBlock(2),
    });
  });

  it('refuses input with no certificate in it, naming what it found', async () => {
    const error = await rejects(
      decodeCertificates(derToPem(bytes(0x30, 0x00), 'PRIVATE KEY'), NOW),
    );
    expect(error).toEqual({ message: s.noCertificates, detail: s.privateKeyBlock(1) });
  });

  it('ignores bytes after a certificate, saying so unless it is a trusted certificate', async () => {
    const padded = new Uint8Array([...leafDer, 0x30, 0x00]);
    const plain = await decodeCertificates(derToPem(padded, 'CERTIFICATE'), NOW);
    expect(plain.notes).toEqual([{ index: 1, tone: 'info', text: s.extraBytes(1, 2) }]);
    expect(plain.certificates[0]?.fingerprints.sha256).toBe(
      new X509Certificate(leafDer).fingerprint256,
    );
    const trusted = await decodeCertificates(derToPem(padded, 'TRUSTED CERTIFICATE'), NOW);
    expect(trusted.notes).toEqual([]);
  });

  it(`shows at most ${MAX_CERTIFICATES} blocks`, async () => {
    const block = derToPem(caDer, 'CERTIFICATE');
    const result = await decodeCertificates(block.repeat(MAX_CERTIFICATES + 2), NOW);
    expect(result.certificates).toHaveLength(MAX_CERTIFICATES);
    expect(result.notes).toEqual([
      { index: 0, tone: 'info', text: s.tooMany(MAX_CERTIFICATES, MAX_CERTIFICATES + 2) },
    ]);
  }, 30_000);
});

describe('keyUsageNames', () => {
  it('reads the bits in order, ignoring unused ones', () => {
    expect(keyUsageNames(bytes(0x80), 7)).toEqual(['digitalSignature']);
    expect(keyUsageNames(bytes(0x06), 1)).toEqual(['keyCertSign', 'cRLSign']);
    expect(keyUsageNames(bytes(0xa0), 5)).toEqual(['digitalSignature', 'keyEncipherment']);
    expect(keyUsageNames(bytes(0x00, 0x80), 7)).toEqual(['decipherOnly']);
    expect(keyUsageNames(bytes(0xff), 6)).toEqual(['digitalSignature', 'contentCommitment']);
    expect(keyUsageNames(new Uint8Array(0))).toEqual([]);
  });
});

describe('keyText', () => {
  it('describes each kind of key', () => {
    expect(keyText({ kind: 'rsa', oid: '1.2.840.113549.1.1.1', bits: 4096 })).toBe('RSA 4096-bit');
    expect(keyText({ kind: 'rsa', oid: '1.2.840.113549.1.1.1' })).toBe(
      s.keySizeUnknown('rsaEncryption'),
    );
    expect(keyText({ kind: 'rsa-pss', oid: '1.2.840.113549.1.1.10', bits: 3072 })).toBe(
      'RSA-PSS 3072-bit',
    );
    expect(keyText({ kind: 'ec', oid: '1.2.840.10045.2.1', curve: 'P-384', bits: 384 })).toBe(
      'ECDSA P-384 (384-bit)',
    );
    expect(keyText({ kind: 'ec', oid: '1.2.840.10045.2.1', curve: '1.2.3' })).toBe('ECDSA 1.2.3');
    expect(keyText({ kind: 'other', oid: '1.2.643.7.1.1.1.1' })).toBe('1.2.643.7.1.1.1.1');
  });
});

describe('the sample', () => {
  it('is a leaf and the authority that issued it', async () => {
    const result = await decodeCertificates(s.sample, NOW);
    expect(result.notes).toEqual([]);
    const [leaf, ca] = result.certificates;
    expect(leaf?.subject.at(-1)).toEqual({ type: 'CN', value: 'www.example.com' });
    expect(leaf?.selfSigned).toBe('no');
    expect(leaf?.validity.status).toBe('current');
    expect(ca?.selfSigned).toBe('yes');
    expect(ca?.basicConstraints?.value).toEqual({ ca: true, pathLength: 0 });
    const blocks =
      s.sample.match(/-----BEGIN CERTIFICATE-----[^-]+-----END CERTIFICATE-----/g) ?? [];
    const [leafNode, caNode] = blocks.map((pem) => new X509Certificate(pem));
    expect(leafNode && caNode && leafNode.verify(caNode.publicKey)).toBe(true);
  });
});

describe('review probes', () => {
  /** Rewrites a certificate's validity with the given time types and values, then re-signs it. */
  async function withTimes(
    key: CryptoKeyPair,
    notBefore: { type: 0 | 1; value: Date },
    notAfter: { type: 0 | 1; value: Date },
  ): Promise<Uint8Array<ArrayBuffer>> {
    const { pkijs, asn1js } = await loadPki();
    const certificate = pkijs.Certificate.fromBER(
      await makeCertificate({ key, subject: [{ type: 'CN', value: 'times.example' }] }),
    );
    certificate.notBefore = new pkijs.Time(notBefore);
    certificate.notAfter = new pkijs.Time(notAfter);
    const tbs = new Uint8Array(
      (certificate as unknown as { encodeTBS(): { toBER(): ArrayBuffer } }).encodeTBS().toBER(),
    );
    const signed = await signTbs(tbs, key.privateKey);
    certificate.signatureValue = new asn1js.BitString({ valueHex: signed.signature });
    return new Uint8Array(certificate.toSchema(true).toBER());
  }

  it('reads UTCTime up to 2049 and GeneralizedTime from 2050, as node:crypto does', async () => {
    const key = await keyPair(P256);
    const der = await withTimes(
      key,
      { type: 0, value: new Date(Date.UTC(2049, 11, 31, 23, 59, 59)) },
      { type: 1, value: new Date(Date.UTC(2050, 0, 1, 0, 0, 0)) },
    );
    const node = new X509Certificate(der);
    expect(new Date(node.validFrom).toISOString()).toBe('2049-12-31T23:59:59.000Z');
    expect(new Date(node.validTo).toISOString()).toBe('2050-01-01T00:00:00.000Z');
    const { certificates } = await decodeCertificates(der, Date.UTC(2049, 11, 31, 23, 59, 59));
    const certificate = certificates[0] as CertificateReport;
    expect(certificate.validity.notBefore.toISOString()).toBe('2049-12-31T23:59:59.000Z');
    expect(certificate.validity.notAfter.toISOString()).toBe('2050-01-01T00:00:00.000Z');
    expect(certificate.validity.status).toBe('current');
    // A UTCTime of 50 is 1950, not 2050 (RFC 5280, 4.1.2.5.1).
    const old = await withTimes(
      key,
      { type: 0, value: new Date(Date.UTC(1950, 0, 1)) },
      { type: 0, value: new Date(Date.UTC(1999, 11, 31)) },
    );
    const [oldCertificate] = (await decodeCertificates(old, NOW)).certificates;
    expect(oldCertificate?.validity.notBefore.toISOString()).toBe('1950-01-01T00:00:00.000Z');
    expect(oldCertificate?.validity.status).toBe('expired');
  });

  it('shows a multi-valued RDN subject with +, and still finds the self-signature', async () => {
    const { pkijs, asn1js } = await loadPki();
    const key = await keyPair(P256);
    const field = (type: string, value: string) =>
      new pkijs.AttributeTypeAndValue({
        type,
        value: new asn1js.Utf8String({ value }),
      }).toSchema();
    const name = pkijs.RelativeDistinguishedNames.fromBER(
      new asn1js.Sequence({
        value: [
          new asn1js.Set({ value: [field('2.5.4.10', 'Example'), field('2.5.4.11', 'Ops')] }),
          new asn1js.Set({ value: [field('2.5.4.3', 'multi.example')] }),
        ],
      }).toBER(),
    );
    const certificate = pkijs.Certificate.fromBER(
      await makeCertificate({ key, subject: [{ type: 'CN', value: 'x' }] }),
    );
    certificate.subject = name;
    certificate.issuer = name;
    const tbs = new Uint8Array(
      (certificate as unknown as { encodeTBS(): { toBER(): ArrayBuffer } }).encodeTBS().toBER(),
    );
    certificate.signatureValue = new asn1js.BitString({
      valueHex: (await signTbs(tbs, key.privateKey)).signature,
    });
    const der = new Uint8Array(certificate.toSchema(true).toBER());
    const result = await decodeCertificates(der, NOW);
    const report = result.certificates[0] as CertificateReport;
    expect(report.selfSigned).toBe('yes');
    const rows = decodeReadout(result).sections.flatMap((section) =>
      section.kind === 'rows' ? section.rows : [],
    );
    expect(rows.find((row) => row.label === s.subject)?.value).toBe(
      'CN=multi.example,O=Example+OU=Ops',
    );

    // The same fields as three RDNs are a different name: not issuer equals subject.
    certificate.issuer = await buildName([
      { type: 'O', value: 'Example' },
      { type: 'OU', value: 'Ops' },
      { type: 'CN', value: 'multi.example' },
    ]);
    const splitTbs = new Uint8Array(
      (certificate as unknown as { encodeTBS(): { toBER(): ArrayBuffer } }).encodeTBS().toBER(),
    );
    certificate.signatureValue = new asn1js.BitString({
      valueHex: (await signTbs(splitTbs, key.privateKey)).signature,
    });
    const split = await decodeCertificates(new Uint8Array(certificate.toSchema(true).toBER()), NOW);
    expect(split.certificates[0]?.selfSigned).toBe('no');
  });

  it('shows an IP name of the wrong length as hex rather than as an address', async () => {
    const { pkijs, asn1js } = await loadPki();
    const names = new asn1js.Sequence({
      value: [
        new pkijs.GeneralName({
          type: 7,
          value: new asn1js.OctetString({ valueHex: bytes(10, 0, 0, 1, 255, 255, 255, 0) }),
        }).toSchema(),
      ],
    });
    const der = await makeCertificate({
      key: await keyPair(P256),
      subject: [{ type: 'CN', value: 'odd ip' }],
      extensions: [await extension('2.5.29.17', false, names)],
    });
    const [report] = (await decodeCertificates(der, NOW)).certificates;
    expect(report?.sans?.value).toEqual([{ kind: 'ip', value: '0a:00:00:01:ff:ff:ff:00' }]);
  });

  // No wall-clock bound (the machine may be loaded); a runaway decode would hit the timeout.
  it('decodes a 1 MB bundle, showing the first 50', async () => {
    const pem = derToPem(leafDer, 'CERTIFICATE');
    const bundle = pem.repeat(Math.floor((1024 * 1024) / pem.length));
    const result = await decodeCertificates(bundle, NOW);
    expect(result.certificates).toHaveLength(MAX_CERTIFICATES);
  }, 60_000);

  it('never calls a certificate trusted or valid for a site', async () => {
    const result = await decodeCertificates(derToPem(caDer, 'CERTIFICATE'), NOW);
    const readout = decodeReadout(result);
    expect(readout.sections.at(-1)).toEqual({ kind: 'note', tone: 'info', text: s.trustNote });
    const text = JSON.stringify(readout).replace(JSON.stringify(s.trustNote), '').toLowerCase();
    expect(text).not.toMatch(/\bis trusted|\btrusted certificate|valid for (this|the|a|your) site/);
  });
});

describe('malformed validity times', () => {
  it('refuses a time that is not a real date instead of showing an invented one', async () => {
    const der = await makeCertificate({
      key: await keyPair(P256),
      subject: [{ type: 'CN', value: 'bad time' }],
      notBefore: new Date(Date.UTC(2025, 0, 1)),
    });
    const text = Buffer.from(der).toString('latin1');
    expect(text).toContain('250101000000Z');
    for (const bad of ['25AB01000000Z', '251399000000Z', '2501010000000', '250132000000Z']) {
      const patched = new Uint8Array(Buffer.from(text.replace('250101000000Z', bad), 'latin1'));
      expect(await rejects(decodeCertificates(patched, NOW))).toEqual({
        message: s.notCertificate,
        detail: s.badTime,
      });
    }
    // A well-formed time a parser might trip on: the last second of a leap day.
    const leap = await makeCertificate({
      key: await keyPair(P256),
      subject: [{ type: 'CN', value: 'leap' }],
      notBefore: new Date(Date.UTC(2028, 1, 29, 23, 59, 59)),
    });
    const [report] = (await decodeCertificates(leap, NOW)).certificates;
    expect(report?.validity.notBefore.toISOString()).toBe('2028-02-29T23:59:59.000Z');
  });

  /** The certificate with its notBefore written as the given time, byte for byte. */
  async function withNotBefore(tagNumber: 23 | 24, text: string): Promise<Uint8Array> {
    const { asn1js } = await loadPki();
    const der = await makeCertificate({
      key: await keyPair(P256),
      subject: [{ type: 'CN', value: 'offset' }],
    });
    type Node = { valueBlock: { value: Node[] }; idBlock: { tagNumber: number } };
    const certificate = asn1js.fromBER(der).result as unknown as Node;
    const tbs = certificate.valueBlock.value[0] as Node;
    const validity = tbs.valueBlock.value.find(
      (node) =>
        node.valueBlock.value?.length === 2 && node.valueBlock.value[0]?.idBlock.tagNumber === 23,
    ) as Node;
    const Time = tagNumber === 23 ? asn1js.UTCTime : asn1js.GeneralizedTime;
    validity.valueBlock.value[0] = new Time({
      valueHex: new TextEncoder().encode(text).buffer,
    }) as unknown as Node;
    return new Uint8Array((certificate as unknown as { toBER(): ArrayBuffer }).toBER());
  }

  it('reads a UTCTime with an offset, and second 60, as the instants they name', async () => {
    // X.680: local time minus the offset is UTC, so +0100 is an hour ahead of UTC.
    for (const [text, instant] of [
      ['990101000000+0100', '1998-12-31T23:00:00.000Z'],
      ['990101000000-0130', '1999-01-01T01:30:00.000Z'],
      ['161231235960Z', '2017-01-01T00:00:00.000Z'],
    ] as const) {
      const [report] = (await decodeCertificates(await withNotBefore(23, text), NOW)).certificates;
      expect(report?.validity.notBefore.toISOString()).toBe(instant);
    }
    for (const bad of ['990101000000+2400', '990101000000+0160', '990101000061Z']) {
      expect(await rejects(decodeCertificates(await withNotBefore(23, bad), NOW))).toEqual({
        message: s.notCertificate,
        detail: s.badTime,
      });
    }
  });

  it('refuses a GeneralizedTime with an offset, saying why', async () => {
    expect(
      await rejects(decodeCertificates(await withNotBefore(24, '20250101000000+0100'), NOW)),
    ).toEqual({ message: s.notCertificate, detail: s.timeOffset });
  });
});
