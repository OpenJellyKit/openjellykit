import type { Certificate, Extension } from 'pkijs';
import {
  colonHex,
  describePublicKey,
  fingerprints,
  formatName,
  loadPki,
  oidLabel,
  oidName,
  readArmoured,
  readGeneralNames,
  readName,
  serialNumberHex,
  verifySignature,
  type KeyDescription,
  type NameAttribute,
  type SanEntry,
} from '@/engines/x509-fields';
import { ToolError } from '@/lib/errors';
import type { Readout, ReadoutRow, ReadoutSection, Tone } from '@/lib/readout';
import { s } from './strings';

/** More certificates than any chain or bundle a person pastes; the readout stays readable. */
export const MAX_CERTIFICATES = 50;

const DAY = 86_400_000;

export type Validity = {
  notBefore: Date;
  notAfter: Date;
  status: 'current' | 'expired' | 'notYetValid';
  /** Whole days left, since expiry, or until the start, by status. */
  days: number;
};

export type SelfSigned = 'yes' | 'no' | 'badSignature' | 'unchecked';

export type ExtensionInfo = { oid: string; critical: boolean };

/** A decoded value of a known extension, or null when the bytes could not be read. */
type Decoded<T> = { critical: boolean; value: T | null } | null;

export type CertificateReport = {
  index: number;
  version: number;
  serial: { hex: string; negative: boolean };
  subject: NameAttribute[];
  issuer: NameAttribute[];
  validity: Validity;
  publicKey: KeyDescription;
  signatureAlgorithm: string;
  selfSigned: SelfSigned;
  sans: Decoded<SanEntry[]>;
  keyUsage: Decoded<KeyUsageName[]>;
  extKeyUsage: Decoded<string[]>;
  basicConstraints: Decoded<{ ca: boolean; pathLength: number | null }>;
  subjectKeyId: Decoded<string>;
  authorityKeyId: Decoded<string>;
  extensions: ExtensionInfo[];
  fingerprints: { sha1: string; sha256: string };
  /** Bytes after the certificate in its block (an OpenSSL trusted certificate's trust settings). */
  extraBytes: number;
};

export type BlockNote = { index: number; tone: Tone; text: string };

export type DecodeResult = {
  certificates: CertificateReport[];
  notes: BlockNote[];
};

const PRIVATE_KEY_LABELS = new Set([
  'PRIVATE KEY',
  'RSA PRIVATE KEY',
  'EC PRIVATE KEY',
  'DSA PRIVATE KEY',
  'ENCRYPTED PRIVATE KEY',
  'OPENSSH PRIVATE KEY',
]);
const REQUEST_LABELS = new Set(['CERTIFICATE REQUEST', 'NEW CERTIFICATE REQUEST']);
const OTHER_LABELS = new Set([
  'PUBLIC KEY',
  'RSA PUBLIC KEY',
  'X509 CRL',
  'PKCS7',
  'CMS',
  'EC PARAMETERS',
  'DH PARAMETERS',
]);

/** The length a DER element declares (header included), or null when the header is unreadable. */
function declaredLength(der: Uint8Array): number | null {
  if (der.length < 2) return null;
  const first = der[1] ?? 0;
  if (first < 0x80) return 2 + first;
  const count = first & 0x7f;
  if (count === 0 || count > 4 || der.length < 2 + count) return null;
  let length = 0;
  for (let index = 0; index < count; index += 1) length = length * 256 + (der[2 + index] ?? 0);
  return 2 + count + length;
}

const UTC_TIME = /^(\d{2})(\d{2})(\d{2})(\d{2})(\d{2})(\d{2})?(?:Z|([+-])(\d{2})(\d{2}))$/;
const GENERALIZED_TIME = /^(\d{4})(\d{2})(\d{2})(\d{2})(\d{2})(\d{2})(?:\.\d+)?Z$/;
// A GeneralizedTime in local time, with or without an offset: asn1js reads it in the
// device's time zone, which gives a wrong instant.
const GENERALIZED_LOCAL = /^\d{10,14}(?:[.,]\d+)?(?:[+-]\d{4})?$/;

/**
 * Null when a validity time's text names a real date and time and that is the
 * instant read from it (to the second); otherwise the reason it cannot be shown.
 */
function timeProblem(tagNumber: number, text: string, date: Date): string | null {
  const match = (tagNumber === 23 ? UTC_TIME : GENERALIZED_TIME).exec(text);
  if (!match) return tagNumber === 24 && GENERALIZED_LOCAL.test(text) ? s.timeOffset : s.badTime;
  const [year = 0, month = 0, day = 0, hour = 0, minute = 0, second = 0] = match
    .slice(1, 7)
    .map((part) => Number(part ?? 0));
  const offsetHours = Number(match[8] ?? 0);
  const offsetMinutes = Number(match[9] ?? 0);
  // RFC 5280: a two-digit year of 50 or more is 19xx.
  const fullYear = tagNumber === 23 ? (year >= 50 ? 1900 : 2000) + year : year;
  const monthDays = new Date(Date.UTC(fullYear, month, 0)).getUTCDate();
  const inRange =
    month >= 1 &&
    month <= 12 &&
    day >= 1 &&
    day <= monthDays &&
    hour <= 23 &&
    minute <= 59 &&
    second <= 60 &&
    offsetHours <= 23 &&
    offsetMinutes <= 59;
  if (!inRange) return s.badTime;
  // X.680: local time minus the offset is UTC (+0100 is an hour ahead of UTC). Second 60
  // (a leap second) is the first second of the next minute, as asn1js reads it too.
  const sign = match[7] === '-' ? -1 : 1;
  const instant =
    Date.UTC(fullYear, month - 1, day, hour, minute, second) -
    sign * (offsetHours * 60 + offsetMinutes) * 60_000;
  return Math.floor(date.getTime() / 1000) === Math.floor(instant / 1000) ? null : s.badTime;
}

/**
 * asn1js reads a malformed time leniently (month 13, letters) as some other
 * date. Checks the validity's two times as written against what was read, and
 * returns the reason they cannot be shown, or null when they can.
 */
function validityProblem({ asn1js }: Pki, certificate: Certificate): string | null {
  type Node = {
    idBlock: { tagClass: number; tagNumber: number };
    valueBlock: { value?: Node[]; valueHexView?: Uint8Array };
  };
  const tbs = asn1js.fromBER(certificate.tbsView).result as unknown as Node;
  const isTime = (node: Node) =>
    node.idBlock.tagClass === 1 && (node.idBlock.tagNumber === 23 || node.idBlock.tagNumber === 24);
  const times = tbs.valueBlock.value?.find(
    (node) => node.valueBlock.value?.length === 2 && node.valueBlock.value.every(isTime),
  )?.valueBlock.value;
  if (!times) return s.badTime;
  for (const [index, date] of [certificate.notBefore.value, certificate.notAfter.value].entries()) {
    const node = times[index];
    if (!node) return s.badTime;
    const bytes = node.valueBlock.valueHexView;
    if (!bytes || bytes.length > 64) return s.badTime;
    const text = String.fromCharCode(...bytes);
    const problem = timeProblem(node.idBlock.tagNumber, text, date);
    if (problem) return problem;
  }
  return null;
}

/** Parses one certificate's DER; throws a ToolError that says what is wrong. */
async function parseCertificate(
  der: Uint8Array,
): Promise<{ certificate: Certificate; der: Uint8Array<ArrayBuffer>; extra: number }> {
  if (der[0] !== 0x30) throw new ToolError(s.notCertificate, { detail: s.notSequence });
  const length = declaredLength(der);
  if (length !== null && length > der.length) {
    throw new ToolError(s.notCertificate, { detail: s.truncated(length, der.length) });
  }
  const exact = Uint8Array.from(der.subarray(0, length ?? der.length));
  const pki = await loadPki();
  let certificate: Certificate;
  try {
    certificate = pki.pkijs.Certificate.fromBER(exact);
  } catch (error) {
    throw new ToolError(s.notCertificate, { cause: error });
  }
  const timeIssue = validityProblem(pki, certificate);
  if (timeIssue) throw new ToolError(s.notCertificate, { detail: timeIssue });
  return { certificate, der: exact, extra: der.length - exact.length };
}

/** Where `now` falls in the certificate's validity period, in whole days. */
export function validityAt(notBefore: Date, notAfter: Date, nowMs: number): Validity {
  if (nowMs < notBefore.getTime()) {
    return {
      notBefore,
      notAfter,
      status: 'notYetValid',
      days: Math.ceil((notBefore.getTime() - nowMs) / DAY),
    };
  }
  if (nowMs > notAfter.getTime()) {
    return {
      notBefore,
      notAfter,
      status: 'expired',
      days: Math.floor((nowMs - notAfter.getTime()) / DAY),
    };
  }
  return {
    notBefore,
    notAfter,
    status: 'current',
    days: Math.floor((notAfter.getTime() - nowMs) / DAY),
  };
}

const KEY_USAGE_BITS = [
  'digitalSignature',
  'contentCommitment',
  'keyEncipherment',
  'dataEncipherment',
  'keyAgreement',
  'keyCertSign',
  'cRLSign',
  'encipherOnly',
  'decipherOnly',
] as const;

export type KeyUsageName = (typeof KEY_USAGE_BITS)[number];

/** The key usage names whose bits are set, in bit order. */
export function keyUsageNames(bits: Uint8Array, unusedBits = 0): KeyUsageName[] {
  const total = bits.length * 8 - unusedBits;
  return KEY_USAGE_BITS.filter(
    (_, bit) => bit < total && ((bits[bit >> 3] ?? 0) & (0x80 >> (bit & 7))) !== 0,
  );
}

type Pki = Awaited<ReturnType<typeof loadPki>>;

function extensionBytes(extension: Extension): Uint8Array<ArrayBuffer> {
  return Uint8Array.from(extension.extnValue.valueBlock.valueHexView);
}

async function decodeExtension<T>(
  extension: Extension | undefined,
  decode: (bytes: Uint8Array<ArrayBuffer>) => T | Promise<T>,
): Promise<Decoded<T>> {
  if (!extension) return null;
  try {
    return { critical: extension.critical, value: await decode(extensionBytes(extension)) };
  } catch {
    return { critical: extension.critical, value: null };
  }
}

function decodeKeyUsage({ asn1js }: Pki, bytes: Uint8Array<ArrayBuffer>): KeyUsageName[] {
  const parsed = asn1js.fromBER(bytes);
  const bitString = parsed.result as InstanceType<typeof asn1js.BitString>;
  if (parsed.offset === -1 || !(bitString instanceof asn1js.BitString)) throw new Error('keyUsage');
  return keyUsageNames(bitString.valueBlock.valueHexView, bitString.valueBlock.unusedBits);
}

function decodeOctets({ asn1js }: Pki, bytes: Uint8Array<ArrayBuffer>): string {
  const parsed = asn1js.fromBER(bytes);
  const octets = parsed.result as InstanceType<typeof asn1js.OctetString>;
  if (parsed.offset === -1 || !(octets instanceof asn1js.OctetString)) throw new Error('octets');
  return colonHex(octets.valueBlock.valueHexView);
}

function sameName(a: NameAttribute[], b: NameAttribute[]): boolean {
  return a.length === b.length && formatName(a) === formatName(b);
}

async function report(
  index: number,
  certificate: Certificate,
  der: Uint8Array<ArrayBuffer>,
  extra: number,
  nowMs: number,
): Promise<CertificateReport> {
  const pki = await loadPki();
  const { pkijs } = pki;
  const subject = readName(certificate.subject);
  const issuer = readName(certificate.issuer);
  const extensions = certificate.extensions ?? [];
  const find = (oid: string) => extensions.find((extension) => extension.extnID === oid);

  let selfSigned: SelfSigned = 'no';
  if (sameName(subject, issuer)) {
    const verdict = await verifySignature({
      data: certificate.tbsView,
      signature: certificate.signatureValue,
      algorithm: certificate.signatureAlgorithm,
      publicKey: certificate.subjectPublicKeyInfo,
    });
    selfSigned = verdict === 'valid' ? 'yes' : verdict === 'invalid' ? 'badSignature' : 'unchecked';
  }

  return {
    index,
    version: certificate.version + 1,
    serial: serialNumberHex(certificate.serialNumber.valueBlock.valueHexView),
    subject,
    issuer,
    validity: validityAt(certificate.notBefore.value, certificate.notAfter.value, nowMs),
    publicKey: await describePublicKey(certificate.subjectPublicKeyInfo),
    signatureAlgorithm: certificate.signatureAlgorithm.algorithmId,
    selfSigned,
    sans: await decodeExtension(find('2.5.29.17'), (bytes) =>
      readGeneralNames(pkijs.GeneralNames.fromBER(bytes).names),
    ),
    keyUsage: await decodeExtension(find('2.5.29.15'), (bytes) => decodeKeyUsage(pki, bytes)),
    extKeyUsage: await decodeExtension(
      find('2.5.29.37'),
      (bytes) => pkijs.ExtKeyUsage.fromBER(bytes).keyPurposes,
    ),
    basicConstraints: await decodeExtension(find('2.5.29.19'), (bytes) => {
      const constraints = pkijs.BasicConstraints.fromBER(bytes);
      const path = constraints.pathLenConstraint;
      return {
        ca: constraints.cA,
        pathLength:
          typeof path === 'number' ? path : path ? Number(path.valueBlock.valueDec) : null,
      };
    }),
    subjectKeyId: await decodeExtension(find('2.5.29.14'), (bytes) => decodeOctets(pki, bytes)),
    authorityKeyId: await decodeExtension(find('2.5.29.35'), (bytes) => {
      const identifier = pkijs.AuthorityKeyIdentifier.fromBER(bytes).keyIdentifier;
      if (!identifier) throw new Error('authorityKeyIdentifier');
      return colonHex(identifier.valueBlock.valueHexView);
    }),
    extensions: extensions.map((extension) => ({
      oid: extension.extnID,
      critical: extension.critical,
    })),
    fingerprints: await fingerprints(der),
    extraBytes: extra,
  };
}

/**
 * Decodes every certificate in a paste or a file: PEM (several blocks
 * allowed), Base64 or DER. Blocks that are keys, requests or something else
 * are listed as notes, not decoded; a block that does not parse is a note
 * too, unless nothing at all could be decoded, which throws. `nowMs` is the
 * time validity is measured against.
 */
export async function decodeCertificates(
  input: string | Uint8Array,
  nowMs: number,
): Promise<DecodeResult> {
  const { blocks } = readArmoured(input);
  const certificates: CertificateReport[] = [];
  const notes: BlockNote[] = [];
  const failures: ToolError[] = [];
  for (const [position, block] of blocks.slice(0, MAX_CERTIFICATES).entries()) {
    const index = position + 1;
    const label = block.label.toUpperCase();
    if (PRIVATE_KEY_LABELS.has(label)) {
      notes.push({ index, tone: 'warn', text: s.privateKeyBlock(index) });
      continue;
    }
    if (REQUEST_LABELS.has(label)) {
      notes.push({ index, tone: 'info', text: s.requestBlock(index) });
      continue;
    }
    if (OTHER_LABELS.has(label)) {
      notes.push({ index, tone: 'info', text: s.otherBlock(index, block.label) });
      continue;
    }
    try {
      const parsed = await parseCertificate(block.der);
      certificates.push(await report(index, parsed.certificate, parsed.der, parsed.extra, nowMs));
      if (parsed.extra > 0 && label !== 'TRUSTED CERTIFICATE') {
        notes.push({ index, tone: 'info', text: s.extraBytes(index, parsed.extra) });
      }
    } catch (error) {
      if (!(error instanceof ToolError)) throw error;
      failures.push(error);
      const reason = error.detail ?? error.message;
      notes.push({ index, tone: 'danger', text: s.badBlock(index, reason) });
    }
  }
  if (blocks.length > MAX_CERTIFICATES) {
    notes.push({ index: 0, tone: 'info', text: s.tooMany(MAX_CERTIFICATES, blocks.length) });
  }
  if (certificates.length === 0) {
    const only = failures.length === 1 && blocks.length === 1 ? failures[0] : undefined;
    if (only) throw only;
    throw new ToolError(s.noCertificates, {
      detail: notes.map((note) => note.text).join(' '),
    });
  }
  return { certificates, notes };
}

// —— The readout ——

function utcText(date: Date): string {
  return s.utc(date.toISOString().slice(0, 19).replace('T', ' '));
}

function displayName(certificate: CertificateReport): string {
  // The most specific CN is the last one; a reversed copy keeps to what every browser has.
  const commonName = [...certificate.subject].reverse().find((field) => field.type === 'CN')?.value;
  if (commonName) return commonName;
  const firstSan = certificate.sans?.value?.[0]?.value;
  if (firstSan) return firstSan;
  return certificate.subject.length > 0 ? formatName(certificate.subject) : s.certificate;
}

const SAN_KIND: Record<SanEntry['kind'], string> = {
  dns: s.sanDns,
  ip: s.sanIp,
  email: s.sanEmail,
  uri: s.sanUri,
  directory: s.sanDirectory,
  registeredId: s.sanRegisteredId,
  otherName: s.sanOtherName,
  other: s.sanOther,
};

const KEY_USAGE_TEXT: Record<KeyUsageName, string> = {
  digitalSignature: s.digitalSignature,
  contentCommitment: s.contentCommitment,
  keyEncipherment: s.keyEncipherment,
  dataEncipherment: s.dataEncipherment,
  keyAgreement: s.keyAgreement,
  keyCertSign: s.keyCertSign,
  cRLSign: s.cRLSign,
  encipherOnly: s.encipherOnly,
  decipherOnly: s.decipherOnly,
};

const PURPOSE_TEXT: Readonly<Record<string, string>> = {
  '1.3.6.1.5.5.7.3.1': s.serverAuth,
  '1.3.6.1.5.5.7.3.2': s.clientAuth,
  '1.3.6.1.5.5.7.3.3': s.codeSigning,
  '1.3.6.1.5.5.7.3.4': s.emailProtection,
  '1.3.6.1.5.5.7.3.8': s.timeStamping,
  '1.3.6.1.5.5.7.3.9': s.ocspSigning,
  '2.5.29.37.0': s.anyExtendedKeyUsage,
};

function purposeText(oid: string): string {
  return Object.hasOwn(PURPOSE_TEXT, oid) ? (PURPOSE_TEXT[oid] ?? oid) : oidLabel(oid);
}

export function keyText(key: KeyDescription): string {
  const name = oidLabel(key.oid);
  switch (key.kind) {
    case 'rsa':
      return key.bits ? s.keyRsa(key.bits) : s.keySizeUnknown(name);
    case 'rsa-pss':
      return key.bits ? s.keyRsaPss(key.bits) : s.keySizeUnknown(name);
    case 'ec':
      if (key.curve && key.bits) return s.keyEc(key.curve, key.bits);
      return key.curve ? s.keyEcCurve(key.curve) : s.keySizeUnknown(name);
    default:
      return key.bits ? s.keyNamed(name, key.bits) : name;
  }
}

function statusRow(validity: Validity): ReadoutRow {
  const [value, tone]: [string, Tone] =
    validity.status === 'expired'
      ? [s.statusExpired(validity.days), 'danger']
      : validity.status === 'notYetValid'
        ? [s.statusNotYet(validity.days), 'warn']
        : [s.statusCurrent(validity.days), validity.days < 30 ? 'warn' : 'ok'];
  return { label: s.status, value, tone, hint: s.statusHint };
}

function selfSignedText(certificate: CertificateReport): string {
  switch (certificate.selfSigned) {
    case 'yes':
      return s.selfSignedYes;
    case 'badSignature':
      return s.selfSignedBadSignature;
    case 'unchecked':
      return s.selfSignedUnchecked(oidLabel(certificate.signatureAlgorithm));
    default:
      return s.selfSignedNo;
  }
}

function decodedRow<T>(
  label: string,
  decoded: Decoded<T>,
  text: (value: T) => string,
  extra: Partial<ReadoutRow> = {},
): ReadoutRow[] {
  if (!decoded) return [];
  const hint = decoded.critical ? { hint: s.criticalHint } : {};
  if (decoded.value === null) return [{ label, value: s.unreadable, tone: 'warn', ...hint }];
  return [{ label, value: text(decoded.value), ...extra, ...hint }];
}

function certificateSections(certificate: CertificateReport, total: number): ReadoutSection[] {
  const name = displayName(certificate);
  const rows: ReadoutRow[] = [
    {
      label: s.subject,
      value: certificate.subject.length > 0 ? formatName(certificate.subject) : s.emptyName,
      mono: certificate.subject.length > 0,
      copy: certificate.subject.length > 0,
    },
    {
      label: s.issuer,
      value: certificate.issuer.length > 0 ? formatName(certificate.issuer) : s.emptyName,
      mono: certificate.issuer.length > 0,
      copy: certificate.issuer.length > 0,
    },
    {
      label: s.serialNumber,
      value: certificate.serial.hex.replace(/(..)(?=.)/g, '$1:'),
      mono: true,
      copy: true,
      ...(certificate.serial.negative ? { tone: 'warn' as const, hint: s.negativeSerial } : {}),
    },
    { label: s.version, value: String(certificate.version), mono: true },
    { label: s.notBefore, value: utcText(certificate.validity.notBefore), mono: true },
    { label: s.notAfter, value: utcText(certificate.validity.notAfter), mono: true },
    statusRow(certificate.validity),
    { label: s.publicKey, value: keyText(certificate.publicKey) },
    {
      label: s.signatureAlgorithm,
      value: oidLabel(certificate.signatureAlgorithm),
      mono: true,
      ...(oidName(certificate.signatureAlgorithm) ? { hint: certificate.signatureAlgorithm } : {}),
    },
    { label: s.selfSigned, value: selfSignedText(certificate) },
  ];
  const sections: ReadoutSection[] = [
    {
      kind: 'rows',
      title: total > 1 ? s.certificateOf(certificate.index, total, name) : s.certificate,
      rows,
    },
  ];

  if (certificate.sans) {
    const sans = certificate.sans;
    sections.push({
      kind: 'rows',
      title: s.alternativeNames,
      rows:
        sans.value === null
          ? decodedRow(s.alternativeNames, sans, () => '')
          : sans.value.length === 0
            ? [{ label: s.alternativeNames, value: s.none }]
            : sans.value.map((entry) => ({
                label: SAN_KIND[entry.kind],
                value: entry.value,
                mono: true,
                ...(entry.unicode ? { hint: entry.unicode } : {}),
              })),
    });
  }

  const usage = [
    ...decodedRow(s.keyUsage, certificate.keyUsage, (names) =>
      names.length === 0 ? s.none : s.list(names.map((usageName) => KEY_USAGE_TEXT[usageName])),
    ),
    ...decodedRow(s.extKeyUsage, certificate.extKeyUsage, (oids) =>
      oids.length === 0 ? s.none : s.list(oids.map(purposeText)),
    ),
    ...decodedRow(s.basicConstraints, certificate.basicConstraints, ({ ca, pathLength }) =>
      !ca ? s.caNo : pathLength === null ? s.caYes : s.caYesPath(pathLength),
    ),
    ...decodedRow(s.subjectKeyId, certificate.subjectKeyId, (hex) => hex, {
      mono: true,
      copy: true,
    }),
    ...decodedRow(s.authorityKeyId, certificate.authorityKeyId, (hex) => hex, {
      mono: true,
      copy: true,
    }),
  ];
  if (usage.length > 0) sections.push({ kind: 'rows', title: s.usage, rows: usage });

  if (certificate.extensions.length > 0) {
    sections.push({
      kind: 'table',
      title: s.extensions,
      columns: [s.extension, s.oid, s.critical],
      rows: certificate.extensions.map((extension) => [
        oidName(extension.oid) ?? extension.oid,
        extension.oid,
        extension.critical ? s.yes : s.no,
      ]),
    });
  } else {
    sections.push({
      kind: 'note',
      tone: 'info',
      text: certificate.version === 1 ? s.noExtensionsV1 : s.noExtensions,
    });
  }

  sections.push({
    kind: 'rows',
    title: s.fingerprints,
    rows: [
      { label: s.sha256, value: certificate.fingerprints.sha256, mono: true, copy: true },
      { label: s.sha1, value: certificate.fingerprints.sha1, mono: true, copy: true },
    ],
  });
  return sections;
}

function summary(certificates: CertificateReport[]): Readout['summary'] {
  if (certificates.length === 1 && certificates[0]) {
    const certificate = certificates[0];
    const name = displayName(certificate);
    const { status, days } = certificate.validity;
    if (status === 'expired') return { tone: 'danger', text: s.summaryExpired(name, days) };
    if (status === 'notYetValid') return { tone: 'warn', text: s.summaryNotYet(name, days) };
    return { tone: days < 30 ? 'warn' : 'ok', text: s.summaryCurrent(name, days) };
  }
  const expired = certificates.filter((item) => item.validity.status === 'expired').length;
  return {
    tone: expired > 0 ? 'warn' : 'ok',
    text: s.summaryMany(certificates.length, expired),
  };
}

/** The page's readout: a summary, each certificate in order, the block notes, the trust caveat. */
export function decodeReadout(result: DecodeResult): Readout {
  const total = result.certificates.length;
  return {
    summary: summary(result.certificates),
    sections: [
      ...result.certificates.flatMap((certificate) => certificateSections(certificate, total)),
      ...result.notes.map((note): ReadoutSection => ({
        kind: 'note',
        tone: note.tone,
        text: note.text,
      })),
      { kind: 'note', tone: 'info', text: s.trustNote },
    ],
  };
}
