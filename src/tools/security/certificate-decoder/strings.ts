import { pluralize } from '@/lib/format';
import { defineStrings } from '@/lib/strings';

/** Every word this tool shows. Use them as s.<key>; lint rejects text written anywhere else. */
export const s = defineStrings('security/certificate-decoder', {
  inputLabel: 'Certificate',
  placeholder: 'Paste one or more PEM certificates (-----BEGIN CERTIFICATE-----), or Base64 DER.',
  orOpenAFile: 'Or open a .pem, .crt, .cer or .der file',
  fileHint: 'PEM or binary DER. Nothing is uploaded.',
  resultTitle: 'Decoded',
  emptyHint: 'Paste a certificate or open a certificate file to see what it says.',

  // Summary
  summaryCurrent: (name: string, days: number) =>
    `${name}: within its validity period, ${pluralize(days, 'day')} left.`,
  summaryExpired: (name: string, days: number) => `${name}: expired ${pluralize(days, 'day')} ago.`,
  summaryNotYet: (name: string, days: number) =>
    `${name}: not valid until ${pluralize(days, 'day')} from now.`,
  summaryMany: (count: number, expired: number) =>
    expired === 0
      ? `${pluralize(count, 'certificate')} decoded; none has expired.`
      : `${pluralize(count, 'certificate')} decoded; ${expired} expired.`,
  summaryNone: 'No certificate could be decoded.',

  // Per certificate
  certificate: 'Certificate',
  certificateOf: (index: number, total: number, name: string) =>
    `Certificate ${index} of ${total}: ${name}`,
  subject: 'Subject',
  issuer: 'Issuer',
  emptyName: 'Empty',
  serialNumber: 'Serial number',
  negativeSerial: 'Encoded as a negative number, which the standard does not allow.',
  version: 'Version',
  notBefore: 'Not before',
  notAfter: 'Not after',
  utc: (time: string) => `${time} UTC`,
  status: 'Validity',
  statusCurrent: (days: number) => `Within its validity period, ${pluralize(days, 'day')} left`,
  statusExpired: (days: number) => `Expired ${pluralize(days, 'day')} ago`,
  statusNotYet: (days: number) => `Not valid yet: starts in ${pluralize(days, 'day')}`,
  statusHint: 'Compared with this device’s clock.',
  publicKey: 'Public key',
  keyRsa: (bits: number) => `RSA ${bits}-bit`,
  keyRsaPss: (bits: number) => `RSA-PSS ${bits}-bit`,
  keySizeUnknown: (name: string) => `${name}, size unreadable`,
  keyEc: (curve: string, bits: number) => `ECDSA ${curve} (${bits}-bit)`,
  keyEcCurve: (curve: string) => `ECDSA ${curve}`,
  keyNamed: (name: string, bits: number) => `${name} (${bits}-bit)`,
  signatureAlgorithm: 'Signature algorithm',
  selfSigned: 'Self-signed',
  selfSignedYes: 'Yes: issuer and subject match, and the signature checks out with its own key',
  selfSignedNo: 'No: the issuer is a different name',
  selfSignedBadSignature:
    'Issuer and subject match, but the signature does not check out with its own key',
  selfSignedUnchecked: (algorithm: string) =>
    `Issuer and subject match; this browser cannot check a ${algorithm} signature`,

  // Names
  alternativeNames: 'Subject alternative names',
  sanDns: 'DNS',
  sanIp: 'IP',
  sanEmail: 'E-mail',
  sanUri: 'URI',
  sanDirectory: 'Directory name',
  sanRegisteredId: 'Registered ID',
  sanOtherName: 'Other name',
  sanOther: 'Other',

  // Usage
  usage: 'Usage and constraints',
  keyUsage: 'Key usage',
  extKeyUsage: 'Extended key usage',
  basicConstraints: 'Basic constraints',
  caYes: 'Certificate authority',
  caYesPath: (length: number) =>
    `Certificate authority, with at most ${pluralize(length, 'authority', 'authorities')} below it`,
  caNo: 'Not a certificate authority',
  subjectKeyId: 'Subject key identifier',
  authorityKeyId: 'Authority key identifier',
  criticalHint: 'Marked critical',
  unreadable: 'Present but could not be decoded',
  none: 'None',
  list: (items: readonly string[]) => items.join(', '),
  digitalSignature: 'Digital signature',
  contentCommitment: 'Non-repudiation',
  keyEncipherment: 'Key encipherment',
  dataEncipherment: 'Data encipherment',
  keyAgreement: 'Key agreement',
  keyCertSign: 'Certificate signing',
  cRLSign: 'CRL signing',
  encipherOnly: 'Encipher only',
  decipherOnly: 'Decipher only',
  serverAuth: 'TLS server authentication',
  clientAuth: 'TLS client authentication',
  codeSigning: 'Code signing',
  emailProtection: 'E-mail protection',
  timeStamping: 'Time stamping',
  ocspSigning: 'OCSP signing',
  anyExtendedKeyUsage: 'Any purpose',

  // Extensions
  extensions: 'Extensions',
  extension: 'Extension',
  oid: 'OID',
  critical: 'Critical',
  yes: 'Yes',
  no: 'No',
  noExtensionsV1: 'This is a version 1 certificate, so it has no extensions.',
  noExtensions: 'This certificate has no extensions.',

  // Fingerprints
  fingerprints: 'Fingerprints',
  sha256: 'SHA-256',
  sha1: 'SHA-1',

  // Other blocks
  extraBytes: (index: number, count: number) =>
    `Block ${index} has ${pluralize(count, 'byte')} after the certificate; they were ignored.`,
  privateKeyBlock: (index: number) =>
    `Block ${index} is a private key, so it was not decoded. Keep it secret.`,
  requestBlock: (index: number) =>
    `Block ${index} is a certificate signing request, not a certificate, so it was not decoded.`,
  otherBlock: (index: number, label: string) =>
    `Block ${index} is a ${label} block, not a certificate, so it was not decoded.`,
  badBlock: (index: number, reason: string) => `Block ${index} could not be read. ${reason}`,
  tooMany: (shown: number, total: number) =>
    `Only the first ${shown} of ${total} blocks are shown. Split the input to see the rest.`,
  trustNote:
    'This shows what the certificate says. It does not check whether the certificate is trusted, revoked or right for a particular site: that needs its issuers and the root certificates, which this page does not have.',

  // Errors
  notCertificate:
    'That is not a certificate this tool can read: the data is not a well-formed X.509 certificate.',
  truncated: (declared: number, present: number) =>
    `The data is cut short: the certificate says it is ${pluralize(declared, 'byte')} long, but only ${present} are here.`,
  notSequence: 'The decoded bytes do not start the way a certificate does.',
  badTime: 'Its validity dates are not well-formed dates and times, so they cannot be shown.',
  timeOffset:
    'Its validity dates are written as local times rather than in UTC (ending in Z), and this tool cannot read those reliably, so they are not shown.',
  noCertificates: 'The input holds no certificate, only the blocks listed.',

  // An original two-certificate chain made for this page (example.com is reserved for examples).
  sample: `-----BEGIN CERTIFICATE-----
MIICTDCCAfKgAwIBAgIQNYfF06ydtBQtPP/ymrnmsDAKBggqhkjOPQQDAjBBMQsw
CQYDVQQGEwJOWjEUMBIGA1UEChMLRXhhbXBsZSBMdGQxHDAaBgNVBAMTE0V4YW1w
bGUgSW50ZXJuYWwgQ0EwHhcNMjYwMTAxMDAwMDAwWhcNMzYwMTAxMDAwMDAwWjBS
MQswCQYDVQQGEwJOWjETMBEGA1UEBxMKV2VsbGluZ3RvbjEUMBIGA1UEChMLRXhh
bXBsZSBMdGQxGDAWBgNVBAMTD3d3dy5leGFtcGxlLmNvbTBZMBMGByqGSM49AgEG
CCqGSM49AwEHA0IABCwhaua61gCZL9q8QT3OuvWvDBmwRcIm7bZLmj3KSkkx0VzY
HAORc1OHzcK2I5xk8OI1O9jETeLE1p/2CorkZHijgbowgbcwOAYDVR0RBDEwL4IP
d3d3LmV4YW1wbGUuY29tggtleGFtcGxlLmNvbYIPYXBpLmV4YW1wbGUuY29tMA4G
A1UdDwEB/wQEAwIHgDAdBgNVHSUEFjAUBggrBgEFBQcDAQYIKwYBBQUHAwIwDAYD
VR0TAQH/BAIwADAdBgNVHQ4EFgQUiM4KsgDLqWp0Bq0WMnQp98RTaZswHwYDVR0j
BBgwFoAUKMvlrvrXlaOE8Tk+jOEKrl1deNUwCgYIKoZIzj0EAwIDSAAwRQIhAOQv
ztygGKQwHUhcK7Ry+6I51PCJr/kZ4cxPoHC8mXjoAiALwIwzAtoZGfm0m2MWxAFD
srdAgMM7M6+q1Zu7CZCR8Q==
-----END CERTIFICATE-----
-----BEGIN CERTIFICATE-----
MIIBxTCCAWugAwIBAgIQDiNAK5WYQKgE/uUPCxlzbDAKBggqhkjOPQQDAjBBMQsw
CQYDVQQGEwJOWjEUMBIGA1UEChMLRXhhbXBsZSBMdGQxHDAaBgNVBAMTE0V4YW1w
bGUgSW50ZXJuYWwgQ0EwHhcNMjUwMTAxMDAwMDAwWhcNNDUwMTAxMDAwMDAwWjBB
MQswCQYDVQQGEwJOWjEUMBIGA1UEChMLRXhhbXBsZSBMdGQxHDAaBgNVBAMTE0V4
YW1wbGUgSW50ZXJuYWwgQ0EwWTATBgcqhkjOPQIBBggqhkjOPQMBBwNCAASO4p6Y
wnisqNldmPy4jkhxq3V33xz4hMhCfsWsJ3uASiRb9U9X0x4NCKTZl6ytzjn68qbi
YTk3R1hUf8tCiEpto0UwQzASBgNVHRMBAf8ECDAGAQH/AgEAMA4GA1UdDwEB/wQE
AwIBBjAdBgNVHQ4EFgQUKMvlrvrXlaOE8Tk+jOEKrl1deNUwCgYIKoZIzj0EAwID
SAAwRQIhAMgUOxPh8Mm52wVuFlhkxBGlO78rh9spORRFoS9pUNvQAiAz7U7/s+H8
5QgQhRS6qxvAjnh7l2vYWcBmXaV0V7UH8g==
-----END CERTIFICATE-----
`,
});
