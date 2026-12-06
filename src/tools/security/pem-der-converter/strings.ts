import { formatBytes, formatNumber } from '@/lib/format';
import { code, defineStrings } from '@/lib/strings';

export const s = defineStrings('security/pem-der-converter', {
  pemLabel: 'PEM label',
  automatic: 'Automatic',
  pemLabelHelp:
    'Used when writing PEM. Automatic takes it from the input or from what the data is.',
  input: 'Input',
  inputLabel: 'PEM, Base64 or hexadecimal DER',
  inputPlaceholder:
    'Paste a PEM block (-----BEGIN CERTIFICATE----- …), Base64 DER, or open a .pem, .crt, .cer, .der or .key file',
  openFile: 'Open a file',
  dropHint: 'PEM or DER: certificates, keys, requests',
  loadSample: 'Load a sample certificate',
  // A self-signed Ed25519 certificate for "example.test", made for this tool.
  sample: code`-----BEGIN CERTIFICATE-----
MIIBITCB1KADAgECAhRTAJKV5V7jv8K6zShs3ESWRzfkFDAFBgMrZXAwFzEVMBMG
A1UEAwwMZXhhbXBsZS50ZXN0MB4XDTI2MTIwNTE1Mjc0OFoXDTM2MTIwMjE1Mjc0
OFowFzEVMBMGA1UEAwwMZXhhbXBsZS50ZXN0MCowBQYDK2VwAyEAn5GbDRG9fjaY
EyegYjd7EuoHzxyz6WjEV3Ylay4qluOjMjAwMB0GA1UdDgQWBBR/ZsCRFP8rzAS/
3dbMd0MX+NNcYDAPBgNVHRMBAf8EBTADAQH/MAUGAytlcANBAFvBqRUzErAuX/gF
JR2TG0+T2G7jD/WMZ8OfS51sDnvKcdDWIyOcXNAc1k9lqhkp3qRuLPTi9hbVFCbq
OdRmlQg=
-----END CERTIFICATE-----
`,
  clear: 'Clear the input',
  results: 'Converted',
  nothingYet: 'Nothing to convert yet',
  nothingYetHint:
    'Paste PEM or Base64, or open a certificate or key file. Each block is identified and converted both ways.',
  blockTitle: (index: number, kind: string) => `Block ${index}: ${kind}`,
  loadedFile: (name: string, size: number) => `Opened ${name} (${formatBytes(size)}).`,

  kind: 'Contents',
  label: 'PEM label',
  keyAlgorithm: 'Key algorithm',
  keySize: 'Key size',
  bits: (bits: number) => `${bits} bits`,
  curve: 'Curve',
  signatureAlgorithm: 'Signature algorithm',
  encryption: 'Protected with',
  derSize: 'DER size',
  bytes: (count: number) => `${formatBytes(count)} (${formatNumber(count, 0)} bytes)`,
  pem: 'PEM',
  base64: 'Base64 DER (one line)',
  downloadDer: 'Download DER',
  downloadPem: 'Download PEM',
  summary: (count: number, kinds: string) =>
    count === 1 ? `Found ${kinds}.` : `Found ${count} blocks: ${kinds}.`,

  certificate: 'X.509 certificate',
  csr: 'Certificate signing request (PKCS #10)',
  crl: 'Certificate revocation list',
  publicKey: 'Public key (SubjectPublicKeyInfo)',
  privateKey: 'Private key (PKCS #8)',
  encryptedPrivateKey: 'Encrypted private key (PKCS #8)',
  rsaPrivateKey: 'RSA private key (PKCS #1)',
  rsaPublicKey: 'RSA public key (PKCS #1)',
  ecPrivateKey: 'EC private key (SEC 1)',
  dsaPrivateKey: 'DSA private key',
  ecParameters: 'EC parameters',
  dhParameters: 'Diffie-Hellman parameters',
  pkcs7: 'PKCS #7 / CMS structure',
  pkcs12: 'PKCS #12 bundle',
  unknown: 'Unrecognised ASN.1 data',

  privateWarning:
    'This is a private key. Keep it secret: anyone with it can act as its owner. It has not left your device.',
  pkcs12Note:
    'PKCS #12 bundles have no standard PEM form and are usually kept as binary .p12 or .pfx files. The PEM below uses a label of your choice.',
  labelMismatch: (given: string, found: string) =>
    `The input was labelled ${given}, but the data is a ${found}. The PEM output uses the label that matches the data unless you choose one.`,
  unknownNote:
    'The data is valid DER but not a structure this tool recognises. It can still be converted; choose a PEM label for the output.',

  notPem: 'No PEM block, Base64 or hexadecimal data was found.',
  unclosed: (label: string) => `The PEM block “${label}” has no matching END line.`,
  legacyEncrypted:
    'This private key is encrypted in the old OpenSSL way (a Proc-Type: 4,ENCRYPTED header). Its contents are not DER until decrypted, so it cannot be converted here. Decrypt it first, for example with openssl pkey.',
  badBase64: (index: number) => `Block ${index} is not valid Base64.`,
  notDer: (index: number) =>
    `Block ${index} is not DER-encoded data. DER starts with a type byte and a length that must add up exactly.`,
  trailing: (index: number, extra: number) =>
    `Block ${index} has ${extra} extra bytes after the end of its DER structure.`,
  tooDeep: 'The structure is nested too deeply to be a certificate or key.',
  needLabel:
    'Choose a PEM label: the data is not a structure this tool recognises, and the input carried no label.',
  tooManyBlocks: (max: number) => `Only the first ${max} blocks are shown.`,
  unreadableFile: 'That file is neither PEM text nor DER data.',
});
