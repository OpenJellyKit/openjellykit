import { defineStrings } from '@/lib/strings';

/** Every word this tool shows. Use them as s.<key>; lint rejects text written anywhere else. */
export const s = defineStrings('security/csr-generator', {
  keyType: 'Key type',
  rsa2048: 'RSA 2048-bit',
  rsa3072: 'RSA 3072-bit',
  rsa4096: 'RSA 4096-bit',
  ecdsaP256: 'ECDSA P-256',
  ecdsaP384: 'ECDSA P-384',
  ed25519: 'Ed25519',
  keyTypeHelp:
    'RSA 2048-bit is accepted everywhere. ECDSA keys are smaller; few certificate authorities accept Ed25519 yet.',
  commonName: 'Common name (CN)',
  commonNamePlaceholder: 'www.example.com',
  commonNameHelp: 'Usually the main host name the certificate is for.',
  organization: 'Organisation (O)',
  organizationPlaceholder: 'Example Ltd',
  organizationalUnit: 'Organisational unit (OU)',
  organizationalUnitPlaceholder: 'IT',
  locality: 'City or locality (L)',
  localityPlaceholder: 'Wellington',
  state: 'State or province (ST)',
  statePlaceholder: 'Wellington',
  country: 'Country (C)',
  countryPlaceholder: 'NZ',
  countryHelp: 'Two-letter code.',
  email: 'E-mail address',
  emailPlaceholder: 'admin@example.com',
  sans: 'Alternative names (SANs)',
  sansPlaceholder: 'example.com\nwww.example.com\n192.0.2.10',
  sansHelp:
    'One per line: host names (a leading *. for a wildcard), IP addresses, e-mail addresses or URIs.',
  cnInSans: 'Repeat the common name as an alternative name',
  cnInSansHelp: 'Browsers read only the alternative names, so a host name in CN is added there.',

  create: 'Create key and request',
  createAgain: 'New key and request',
  creating: 'Creating the key and signing the request…',
  emptyTitle: 'No request yet',
  emptyText:
    'Fill in the subject and alternative names, then create the key and request. The key is made on this page and goes nowhere else.',
  keyTypeChanged: (keyType: string) =>
    `The key type is now ${keyType}. Choose “New key and request” for a key of that type: the request shown still uses the previous key.`,
  ready: (keyType: string) =>
    `Request signed with the ${keyType} key made on this page. Editing a field signs it again with the same key; “New key and request” makes a new key.`,

  request: 'Certificate signing request',
  requestCopied: 'certificate signing request',
  privateKey: 'Private key',
  privateKeyCopied: 'private key',
  download: 'Download',
  keepKey:
    'Save the private key file now. It was made on this page and was never sent or stored anywhere, so nothing can recover it, and the certificate issued for this request is useless without it.',
  details: 'What the request says',
  subject: 'Subject',
  emptySubject: 'Empty: the alternative names identify the subject',
  alternativeNames: 'Alternative names',
  none: 'None',
  key: 'Key',
  signatureAlgorithm: 'Signature algorithm',
  check: 'Check it with OpenSSL',
  sanDns: 'DNS',
  sanIp: 'IP',
  sanEmail: 'E-mail',
  sanUri: 'URI',

  needName: 'Fill in a common name or at least one alternative name.',
  noSubtle:
    'This browser does not offer Web Crypto here, so no key can be made. Open the page over HTTPS in a current browser.',
  noEd25519:
    'This browser cannot make Ed25519 keys. Update it, or choose ECDSA or RSA, which every current browser supports.',
});
