import {
  buildGeneralNames,
  buildName,
  checkName,
  derToPem,
  formatName,
  loadPki,
  oidLabel,
  parseSan,
  parseSanList,
  signTbs,
  type NameAttribute,
  type SanEntry,
} from '@/engines/x509-fields';
import { ToolError, isToolError } from '@/lib/errors';
import type { Readout } from '@/lib/readout';
import { code } from '@/lib/strings';
import type { Options } from './options';
import { s } from './strings';

export type KeyType = Options['keyType'];

export const KEY_TYPE_NAMES: Record<KeyType, string> = {
  'rsa-2048': s.rsa2048,
  'rsa-3072': s.rsa3072,
  'rsa-4096': s.rsa4096,
  'ecdsa-p256': s.ecdsaP256,
  'ecdsa-p384': s.ecdsaP384,
  ed25519: s.ed25519,
};

/** A key pair made for one request, kept in memory only. */
export type RequestKey = { type: KeyType; pair: CryptoKeyPair };

/** What the request will say, checked. */
export type RequestContent = { subject: NameAttribute[]; sans: SanEntry[] };

export type SignedRequest = {
  csrPem: string;
  keyPem: string;
  csrFilename: string;
  keyFilename: string;
  subject: string;
  sans: SanEntry[];
  signatureAlgorithm: string;
  checkCommand: string;
};

const EXTENSION_REQUEST = '1.2.840.113549.1.9.14';
const SUBJECT_ALT_NAME = '2.5.29.17';

function keyParams(type: KeyType): RsaHashedKeyGenParams | EcKeyGenParams | Algorithm {
  switch (type) {
    case 'ed25519':
      return { name: 'Ed25519' };
    case 'ecdsa-p256':
      return { name: 'ECDSA', namedCurve: 'P-256' };
    case 'ecdsa-p384':
      return { name: 'ECDSA', namedCurve: 'P-384' };
    default:
      return {
        name: 'RSASSA-PKCS1-v1_5',
        modulusLength: Number(type.slice(4)),
        publicExponent: new Uint8Array([1, 0, 1]),
        hash: 'SHA-256',
      };
  }
}

function subtleCrypto(): SubtleCrypto {
  const subtle = (globalThis as { crypto?: Crypto }).crypto?.subtle;
  if (!subtle) throw new ToolError(s.noSubtle);
  return subtle;
}

/** A fresh, exportable key pair from Web Crypto. Ed25519 is refused in words where missing. */
export async function generateRequestKey(
  type: KeyType,
  subtle: SubtleCrypto = subtleCrypto(),
): Promise<RequestKey> {
  try {
    const pair = (await subtle.generateKey(keyParams(type), true, [
      'sign',
      'verify',
    ])) as CryptoKeyPair;
    return { type, pair };
  } catch (error) {
    // Browsers without Ed25519 reject the algorithm name outright.
    if (type === 'ed25519') throw new ToolError(s.noEd25519, { cause: error });
    throw error;
  }
}

/**
 * The subject in the order OpenSSL writes it (C, ST, L, O, OU, CN,
 * emailAddress), leaving out empty fields. Values are trimmed.
 */
export function subjectFields(options: Options): NameAttribute[] {
  const fields: [string, string][] = [
    ['C', options.country],
    ['ST', options.state],
    ['L', options.locality],
    ['O', options.organization],
    ['OU', options.organizationalUnit],
    ['CN', options.commonName],
    ['emailAddress', options.email],
  ];
  return fields
    .map(([type, value]) => ({ type, value: value.trim() }))
    .filter((field) => field.value !== '');
}

/**
 * Checks the options and works out what the request will hold: the subject
 * and the alternative names, with the common name first among them when it
 * is a host name or an address and the option asks for it.
 */
export async function requestContent(options: Options): Promise<RequestContent> {
  const subject = checkName(subjectFields(options));
  const sans = await parseSanList(options.sans);
  const commonName = subject.find((field) => field.type === 'CN');
  const host = commonName ? await hostEntry(commonName.value) : null;
  if (commonName && host) {
    // The certificate carries host names in xn-- form; CN and the SAN must match.
    commonName.value = host.value;
    if (
      options.cnInSans &&
      !sans.some((san) => san.kind === host.kind && san.value === host.value)
    ) {
      sans.unshift(host);
    }
  }
  if (subject.length === 0 && sans.length === 0) throw new ToolError(s.needName);
  return { subject, sans };
}

/** The CN as a host name or an address, or null when it is a person's or a service's name. */
async function hostEntry(commonName: string): Promise<SanEntry | null> {
  try {
    const entry = await parseSan(commonName);
    if (entry.kind === 'ip') return entry;
    // A single word ("Server", "Root CA") is a name; a host has a dot, or is localhost.
    return entry.kind === 'dns' && (entry.value.includes('.') || entry.value === 'localhost')
      ? entry
      : null;
  } catch (error) {
    if (isToolError(error)) return null;
    throw error;
  }
}

/** A file name from the common name: example.com.csr, wildcard.example.com.key. */
export function fileBase(commonName: string): string {
  const base = commonName
    .trim()
    .toLowerCase()
    .replace(/^\*\./, 'wildcard.')
    .replace(/[^a-z0-9.-]+/g, '-')
    .replace(/^[-.]+|[-.]+$/g, '')
    .slice(0, 64);
  return base === '' ? code`request` : base;
}

/**
 * Builds and signs the PKCS #10 request: version 1, the subject, the public
 * key, and an extensionRequest attribute holding subjectAltName when there
 * are alternative names (critical when the subject is empty, as RFC 5280
 * requires). Returns it and the private key (unencrypted PKCS #8) as PEM.
 */
export async function signRequest(
  key: RequestKey,
  content: RequestContent,
  subtle: SubtleCrypto = subtleCrypto(),
): Promise<SignedRequest> {
  const { pkijs, asn1js } = await loadPki();
  const subject = await buildName(content.subject);
  const publicKey = pkijs.PublicKeyInfo.fromBER(await subtle.exportKey('spki', key.pair.publicKey));
  const attributes = [];
  if (content.sans.length > 0) {
    const names = await buildGeneralNames(content.sans);
    const extensions = new pkijs.Extensions({
      extensions: [
        new pkijs.Extension({
          extnID: SUBJECT_ALT_NAME,
          critical: content.subject.length === 0,
          extnValue: names.toSchema().toBER(false),
        }),
      ],
    });
    attributes.push(
      new pkijs.Attribute({ type: EXTENSION_REQUEST, values: [extensions.toSchema()] }).toSchema(),
    );
  }
  // CertificationRequestInfo: version, subject, key, and [0] attributes (present even when empty).
  const info = new asn1js.Sequence({
    value: [
      new asn1js.Integer({ value: 0 }),
      subject.toSchema(),
      publicKey.toSchema(),
      new asn1js.Constructed({ idBlock: { tagClass: 3, tagNumber: 0 }, value: attributes }),
    ],
  });
  const tbs = new Uint8Array(info.toBER(false));
  const { algorithm, signature } = await signTbs(tbs, key.pair.privateKey);
  const request = new asn1js.Sequence({
    value: [info, algorithm.toSchema(), new asn1js.BitString({ valueHex: signature })],
  });
  const der = new Uint8Array(request.toBER(false));
  const pkcs8 = new Uint8Array(await subtle.exportKey('pkcs8', key.pair.privateKey));

  const commonName = content.subject.find((field) => field.type === 'CN')?.value;
  const base = fileBase(commonName ?? content.sans[0]?.value ?? '');
  const csrFilename = code`${base}.csr`;
  return {
    csrPem: derToPem(der, code`CERTIFICATE REQUEST`),
    keyPem: derToPem(pkcs8, code`PRIVATE KEY`),
    csrFilename,
    keyFilename: code`${base}.key`,
    subject: formatName(content.subject),
    sans: content.sans,
    signatureAlgorithm: oidLabel(algorithm.algorithmId),
    checkCommand: code`openssl req -in ${csrFilename} -noout -text -verify`,
  };
}

function sanKind(entry: SanEntry): string {
  if (entry.kind === 'ip') return s.sanIp;
  if (entry.kind === 'email') return s.sanEmail;
  if (entry.kind === 'uri') return s.sanUri;
  return s.sanDns;
}

/** What the signed request says, for the page: subject, names, key and signature. */
export function requestReadout(signed: SignedRequest, keyType: KeyType): Readout {
  return {
    sections: [
      {
        kind: 'rows',
        rows: [
          {
            label: s.subject,
            value: signed.subject === '' ? s.emptySubject : signed.subject,
            mono: signed.subject !== '',
            copy: signed.subject !== '',
          },
          { label: s.key, value: KEY_TYPE_NAMES[keyType] },
          { label: s.signatureAlgorithm, value: signed.signatureAlgorithm, mono: true },
        ],
      },
      {
        kind: 'rows',
        title: s.alternativeNames,
        rows:
          signed.sans.length === 0
            ? [{ label: s.alternativeNames, value: s.none }]
            : signed.sans.map((entry) => ({
                label: sanKind(entry),
                value: entry.value,
                mono: true,
                ...(entry.unicode ? { hint: entry.unicode } : {}),
              })),
      },
      { kind: 'code', title: s.check, text: signed.checkCommand },
    ],
  };
}
