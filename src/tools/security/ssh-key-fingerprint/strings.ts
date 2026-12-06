import { pluralize } from '@/lib/format';
import { defineStrings } from '@/lib/strings';

export const s = defineStrings('security/ssh-key-fingerprint', {
  publicKey: 'Public key',
  placeholder: 'ssh-ed25519 AAAAC3NzaC1lZDI1NTE5AAAA… you@laptop',
  sample:
    'ssh-ed25519 AAAAC3NzaC1lZDI1NTE5AAAAIHEfYPPomp9rESK/4pYY/O7FFMESYWlGayF+AUuBOdeG ada@example.com',
  orOpenAFile: 'Or open a .pub, authorized_keys or known_hosts file',
  fileHint: 'Every key in the file is listed',
  result: 'Fingerprint',
  emptyHint:
    'Paste an OpenSSH public key, or a whole authorized_keys file, to see its fingerprints.',

  sha256: 'SHA-256',
  md5: 'MD5',
  type: 'Type',
  size: 'Size',
  bits: (bits: number) => `${bits} bits`,
  comment: 'Comment',
  noComment: '(none)',
  randomart: 'Randomart (as ssh-keygen -lv draws it)',
  keySummary: (type: string, bits: number) => `${type} key, ${bits} bits.`,
  keysFound: (count: number) => `${pluralize(count, 'key')} found.`,
  line: 'Line',
  keys: 'Keys',

  certificate: 'Certificate',
  certificateOf: (type: string) => `${type} certificate`,
  onLine: (line: number, text: string) => `Line ${line}: ${text}`,
  certKind: 'Kind',
  userCert: 'User certificate',
  hostCert: 'Host certificate',
  keyId: 'Key ID',
  serial: 'Serial',
  principals: 'Principals',
  anyPrincipal: 'any (none listed)',
  validFrom: 'Valid from',
  validUntil: 'Valid until',
  always: 'always',
  forever: 'forever',
  extensions: 'Extensions',
  criticalOptions: 'Critical options',
  noneListed: 'none',
  signedBy: 'Signed by CA',
  certNote:
    'Fingerprints are of the key inside the certificate, as ssh-keygen -l shows them. The signing CA’s fingerprint is listed with the certificate details.',

  rsaWeak: (bits: number) =>
    `This RSA key is ${bits} bits. Keys under 2048 bits can be broken and are refused by current OpenSSH; generate a new one.`,
  dsaWeak:
    'DSA keys are limited to 1024 bits and are switched off in current OpenSSH. Replace this key with an Ed25519 one.',
  securityKey:
    'This key lives on a hardware security key; the private half never leaves the device.',

  nothingFound:
    'No public key was found. A key looks like ssh-ed25519 followed by a long block of Base64 and an optional comment.',
  privateKey:
    'That is a private key. Paste the public key instead (the .pub file); a private key should never be shared or pasted into websites.',
  pemKey:
    'That is a PEM public key, not an OpenSSH one. Convert it with ssh-keygen -i -m PKCS8 -f key.pem first.',
  badBase64: (line: number) => `The key on line ${line} is not valid Base64.`,
  truncated: (line: number) => `The key on line ${line} is cut short or damaged.`,
  unknownType: (line: number, type: string) =>
    `The key on line ${line} is of type “${type}”, which this tool does not recognise.`,
  typeMismatch: (line: number, declared: string, actual: string) =>
    `The key on line ${line} says it is ${declared}, but its data is ${actual}.`,
  tooMany: (shown: number, total: number) =>
    `Showing the first ${shown} of ${total} keys. Split the file to see the rest.`,
});
