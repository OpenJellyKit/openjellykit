import { defineStrings } from '@/lib/strings';

export const s = defineStrings('engines/x509-fields', {
  // PEM and DER input
  empty: 'Paste a certificate, or open a certificate file.',
  noPem:
    'That does not look like PEM, Base64 or DER: no “-----BEGIN …-----” line was found and the text is not Base64.',
  unclosedBlock: (label: string) =>
    label === ''
      ? 'A “-----BEGIN-----” block has no matching “-----END-----” line, so part of it is missing.'
      : `The ${label} block has no matching “-----END ${label}-----” line, so part of it is missing.`,
  emptyBlock: (index: number) => `Block ${index} has nothing between its BEGIN and END lines.`,
  badBlock: (index: number) => `Block ${index} is not valid Base64, so it cannot be decoded.`,
  tooManyBlocks: (max: number) => `The input holds more than ${max} PEM blocks; split it up.`,

  // Distinguished names
  unknownNameType: (type: string) =>
    `“${type}” is not a name field this tool knows. Use CN, O, OU, L, ST, C, emailAddress, serialNumber, DC or a dotted OID.`,
  emptyNameValue: (label: string) => `${label} is empty. Fill it in or leave the field out.`,
  nameTooLong: (label: string, max: number) =>
    `${label} is too long: the standard allows at most ${max} characters.`,
  badCountry: 'The country (C) must be a two-letter code such as US, DE or JP.',
  controlCharacter: (label: string) =>
    `${label} contains a control character (a tab or line break, for example). Remove it.`,
  notPrintable: (label: string, character: string) =>
    `${label} cannot hold “${character}”: use only letters A–Z, digits, spaces and ' ( ) + , - . / : = ?`,
  notAscii: (label: string, character: string) =>
    `${label} cannot hold “${character}”: this field takes plain ASCII characters only.`,
  tooManyNameFields: (max: number) => `A name can have at most ${max} fields.`,

  // Subject alternative names
  tooManySans: (max: number) => `Use at most ${max} alternative names.`,
  badSanKind: (kind: string) =>
    `A ${kind} name cannot be written into a request; use DNS, IP, e-mail or URI names.`,
  badHost: (value: string) =>
    `“${value}” is not a valid host name: use letters, digits and hyphens in labels separated by dots.`,
  hostTooLong: (value: string) =>
    `“${value}” is too long for a host name (at most 253 characters, and 63 per label).`,
  badWildcard: (value: string) =>
    `“${value}” has a wildcard in the wrong place: only a leading “*.” before at least two labels is allowed.`,
  badIdn: (value: string) => `“${value}” cannot be converted to an internationalised host name.`,
  badIp: (value: string) => `“${value}” is not an IPv4 or IPv6 address.`,
  ipZone: (value: string) =>
    `“${value}” has a zone index (after %), which a certificate cannot hold.`,
  badEmail: (value: string) => `“${value}” is not an e-mail address of the form name@example.com.`,
  emailNotAscii: (value: string) =>
    `“${value}”: the part before @ must be plain ASCII in a certificate; only the domain may be internationalised.`,
  badUri: (value: string) =>
    `“${value}” is not a URI: it needs a scheme such as https:, and no spaces.`,
  uriNotAscii: (value: string) =>
    `“${value}” holds characters outside ASCII: percent-encode them first (for example %C3%A9 for é).`,

  // Keys and signatures
  unsupportedKey:
    'This kind of key cannot sign here. Use an RSA, ECDSA (P-256, P-384, P-521) or Ed25519 key.',
  noWebCrypto:
    'This page is not running in a secure context, so the browser cannot sign with Web Crypto. Open the site over HTTPS or localhost.',
});
