import { pluralize } from '@/lib/format';
import { defineStrings } from '@/lib/strings';

/** Every word this tool shows. Use them as s.<key>; lint rejects text written anywhere else. */
export const s = defineStrings('security/jwk-pem-converter', {
  inputLabel: 'JWK or PEM',
  inputPlaceholder: 'Paste a JWK, a JWK Set, or a PEM key or certificate',
  resultLabel: 'Converted',
  sample:
    '{\n  "kty": "EC",\n  "crv": "P-256",\n  "x": "gRNGaauyML2Fbh-Wlg3TrEuqXgnd7JjLI2fby6bgLSU",\n  "y": "v7kxXeuzdT_r1jAwNrny2b7focm8XUyyCEpgCeqpoqM",\n  "kid": "sample-signing-key"\n}',

  style: 'PEM style',
  stylePkcs8: 'PKCS #8 / SPKI',
  styleTraditional: 'PKCS #1 / SEC 1',
  styleHelp:
    'When writing PEM. PKCS #8 suits most software; the older forms are for OpenSSL 1.0-era tools.',
  publicOnly: 'Public key only',
  publicOnlyHelp: 'Leave out the private part, to share a key safely.',
  kid: 'Add key ID',
  kidHelp: 'When writing JWK: sets kid to the RFC 7638 thumbprint.',

  toPem: (count: number) => `Converted ${pluralize(count, 'JWK')} to PEM.`,
  toJwk: (count: number) => `Converted ${pluralize(count, 'PEM key')} to JWK.`,
  privateWarning: 'This output contains a private key. Keep it secret.',

  unrecognised:
    'Paste a JWK (JSON that starts with “{”) or a PEM block that starts with “-----BEGIN”.',
  badJson: 'That looks like JSON, but it does not parse. Check for a missing quote or comma.',
  notAJwk: 'That JSON is not a key: a JWK is an object with a "kty" member.',
  emptySet: 'The JWK Set has no keys in it.',
  symmetric:
    'This is a symmetric (oct) key. PEM has no standard form for it, so it cannot be converted.',
  unknownKty: (kty: string) =>
    `“${kty}” is not a key type this tool converts. It handles RSA, EC and OKP.`,
  unknownCurve: (crv: string) =>
    `The curve “${crv}” is not supported. Use P-256, P-384, P-521, secp256k1, Ed25519, X25519, Ed448 or X448.`,
  missingMember: (name: string) => `The JWK has no “${name}” member, which this key type requires.`,
  badMember: (name: string) => `The “${name}” member is not Base64url text.`,
  wrongSize: (name: string) => `The “${name}” member is the wrong length for this curve.`,
  rsaNeedsPrimes:
    'This private RSA key has no primes (p, q, dp, dq, qi). PEM needs them; turn on “Public key only” to write the public key.',
  noPrivatePart: 'This key has no private part.',
  noPublicPart: 'This key has no public part (x).',
  noPem: 'No PEM block found. A PEM key starts with a line like “-----BEGIN PUBLIC KEY-----”.',
  tooManyBlocks: (max: number) => `Too many PEM blocks: this tool converts up to ${max} at once.`,
  badPemBody: (label: string) => `The Base64 inside the ${label} block is damaged.`,
  badDer: 'The key data is damaged or is not a key structure this tool recognises.',
  encrypted:
    'This key is protected by a passphrase. Decrypt it first, for example with: openssl pkey -in key.pem -out plain.pem',
  unsupportedLabel: (label: string) => `A “${label}” block is not a key this tool converts.`,
  unsupportedAlgorithm: (oid: string) => `The key algorithm ${oid} is not supported.`,
  compressedPoint: 'This EC key uses a compressed point, which this tool cannot expand.',
  cannotDeriveCurve: (crv: string) =>
    `This ${crv} private key is stored without its public half, and browsers cannot compute it for this curve. Export the key with its public part.`,
  cannotDerive: (crv: string) =>
    `This ${crv} private key is stored without its public half, and this browser cannot compute it. Try another browser, or export the key with its public part.`,
});
