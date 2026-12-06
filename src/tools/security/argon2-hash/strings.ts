import { pluralize } from '@/lib/format';
import { defineStrings } from '@/lib/strings';

export const s = defineStrings('security/argon2-hash', {
  mode: 'Mode',
  hashMode: 'Hash',
  verifyMode: 'Verify',
  variant: 'Variant',
  argon2id: 'Argon2id',
  argon2i: 'Argon2i',
  argon2d: 'Argon2d',
  variantHelp: 'Argon2id is the recommended choice for passwords.',
  memory: 'Memory',
  memoryUnit: 'KiB',
  memoryHelp: (max: string) => `65536 KiB is 64 MiB. Up to ${max}, which a phone can hold.`,
  iterations: 'Iterations',
  iterationsHelp: (max: number) => `Passes over the memory, 1 to ${max}.`,
  parallelism: 'Parallelism',
  parallelismHelp: 'Lanes. Part of the hash: it must match what your server uses.',
  hashLength: 'Hash length',
  bytesUnit: 'bytes',
  salt: 'Salt',
  saltRandom: 'Random',
  saltText: 'Text',
  saltHex: 'Hex',
  saltValue: 'Your salt',
  saltPlaceholder: 'At least 8 bytes',
  encodedToCheck: 'Encoded hash to check against',
  encodedPlaceholder: '$argon2id$v=19$m=65536,t=3,p=4$…',
  password: 'Password',
  passwordPlaceholder: 'Type or paste a password',
  sample: 'correct horse battery staple',
  result: 'Result',
  emptyHint:
    'Type a password to hash it with Argon2, or switch to Verify to check one against an encoded hash.',
  hashing: 'Hashing…',
  checking: 'Checking…',
  encoded: 'Encoded hash',
  rawHex: 'Raw hash (hex)',
  version: 'Version',
  versionValue: '19 (Argon2 1.3)',
  saltBase64: 'Salt (Base64)',
  saltHexLabel: 'Salt (hex)',
  memoryValue: (kib: string, size: string) => `${kib} KiB (${size})`,
  mib: (value: string) => `${value} MiB`,
  kib: (value: string) => `${value} KiB`,
  bytes: (count: number) => pluralize(count, 'byte'),
  lanes: (count: number) => pluralize(count, 'lane'),
  passes: (count: number) => pluralize(count, 'pass', 'passes'),
  hashedWith: (variant: string, size: string, passes: string, lanes: string) =>
    `Hashed with ${variant} using ${size}, ${passes} and ${lanes}.`,
  freshSalt:
    'A new random 16-byte salt is drawn every time, so the same password gives a different hash on each run. Every one of them verifies.',
  ownSalt:
    'This hash uses the salt you supplied. Use a different random salt for every password you store: a shared salt lets identical passwords be spotted.',
  lanesNote:
    'Lanes are computed one after another in this page, so raising parallelism does not make it faster here. It still changes the hash.',
  matches: 'The password matches this hash.',
  doesNotMatch: 'The password does not match this hash.',
  enterAPassword: 'Type the password to hash or check.',
  enterAnEncodedHash: 'Paste the encoded Argon2 hash to check the password against.',
  notAnArgon2Hash:
    'That is not an encoded Argon2 hash. One looks like $argon2id$v=19$m=65536,t=3,p=4$ followed by the salt and the hash in Base64, separated by $.',
  noVersion:
    'This hash has no v= field, so it was made with Argon2 version 1.0. Only version 1.3 (v=19) hashes can be checked here.',
  unsupportedVersion: (version: string) =>
    `This hash says v=${version}. Only Argon2 version 1.3 (v=19) hashes can be checked here.`,
  badNumber: (name: string) => `The ${name}= value in this hash is not a valid number.`,
  badSaltBase64:
    'The salt in this hash is not valid Base64 (letters, digits, + and /, no padding).',
  badHashBase64:
    'The hash in this hash string is not valid Base64 (letters, digits, + and /, no padding).',
  saltTooShort: (bytes: number) =>
    `A salt must be at least 8 bytes long; this one is ${pluralize(bytes, 'byte')}.`,
  saltTooLong: (max: number) => `A salt can be at most ${max} bytes long here.`,
  hashTooShort: 'The hash part is shorter than the 4 bytes Argon2 allows.',
  hashTooLong: (max: number) => `Hashes longer than ${max} bytes cannot be checked here.`,
  memoryTooLow: (min: number) =>
    `Memory must be at least 8 KiB for each lane: ${min} KiB with this parallelism.`,
  memoryTooHigh: (kib: string, max: string) =>
    `This needs ${kib} KiB of memory, more than the ${max} this page will use.`,
  iterationsOutOfRange: (max: number) => `Iterations must be a whole number from 1 to ${max}.`,
  parallelismOutOfRange: (max: number) => `Parallelism must be a whole number from 1 to ${max}.`,
  hashLengthOutOfRange: (min: number, max: number) =>
    `Hash length must be a whole number of bytes from ${min} to ${max}.`,
  enterASalt: 'Enter a salt, or choose Random.',
  saltNotHex: 'The salt must be hexadecimal: digits and the letters a to f, two per byte.',
});
