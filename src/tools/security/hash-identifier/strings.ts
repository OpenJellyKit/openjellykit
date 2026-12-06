import { pluralize } from '@/lib/format';
import { defineStrings } from '@/lib/strings';

/** Every word this tool shows. Use them as s.<key>; lint rejects text written anywhere else. */
export const s = defineStrings('security/hash-identifier', {
  inputLabel: 'Hash',
  placeholder: 'Paste a hash, or several, one per line',
  sample:
    '$2b$12$R9h/cIPz0gi.URNNX3kh2OPST9/PgBkqquzi.Ss7KIUgO2t0jWMUW\n5f4dcc3b5aa765d61d8327deb882cf99\ne3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855',
  resultTitle: 'Likely algorithms',
  emptyHint:
    'Paste a hash or a stored password string. Its length, alphabet and prefix are compared with the formats this tool knows.',

  empty: 'Paste a hash to identify.',
  tooManyLines: (max: number) => `Paste at most ${max} hashes at a time.`,
  lineTooLong: (line: number, max: number) =>
    `Line ${line} is longer than ${max} characters, which is far longer than any hash this tool knows.`,

  // Summaries
  mostLikely: (name: string) => `Most likely ${name}`,
  oneOf: (first: string, count: number) =>
    count === 1
      ? `Most likely ${first}, or one other format`
      : `Most likely ${first}, or one of ${pluralize(count, 'other format')}`,
  unknown: 'Not a hash format this tool recognises',
  identifiedOf: (known: number, total: number) =>
    `${known} of ${pluralize(total, 'line')} matched a known format`,

  // Facts
  facts: 'What the string looks like',
  length: 'Length',
  characters: (count: number) => pluralize(count, 'character'),
  encoding: 'Encoding',
  digestSize: 'Digest size',
  bitsAndBytes: (bits: number, bytes: number) => `${bits} bits (${pluralize(bytes, 'byte')})`,
  encHex: 'Hexadecimal',
  encHexUpper: 'Hexadecimal, upper case',
  encBase64: 'Base64',
  encBase64Url: 'Base64url',
  encCrypt: 'Modular crypt format ($id$…)',
  encLdap: 'LDAP scheme prefix ({SCHEME}…)',
  encPrefixed: 'Application-specific prefix',
  encOther: 'Unrecognised',
  prefixRemoved: (prefix: string) => `The “${prefix}” prefix was ignored.`,

  // Candidates
  candidates: 'Candidates',
  high: 'Most likely',
  medium: 'Possible',
  low: 'Less likely',

  parameters: 'Parameters read from the string',
  cost: 'Cost',
  costRounds: (cost: number, rounds: string) => `${cost} (2^${cost} = ${rounds} rounds)`,
  variant: 'Variant',
  version: 'Version',
  memory: 'Memory',
  memoryKib: (kib: string, mib: string) => `${kib} KiB (${mib} MiB)`,
  iterations: 'Iterations',
  parallelism: 'Parallelism',
  rounds: 'Rounds',
  defaultRounds: (rounds: string) => `${rounds} (the default)`,
  salt: 'Salt',
  saltLength: 'Salt length',
  hashLength: 'Hash length',
  bytes: (count: number) => pluralize(count, 'byte'),
  blockSize: 'Block size factor',

  table: 'Each line',
  colLine: 'Line',
  colHash: 'Hash',
  colGuess: 'Most likely',
  colOthers: 'Also possible',
  none: '—',
  listJoin: ', ',
  truncated: (start: string, end: string) => `${start}…${end}`,

  caveat:
    'A hash does not say which algorithm made it. Plain digests of the same length look identical, so this is a ranked guess from length, alphabet and prefix. To be sure, hash a known input with the candidate and compare.',
  jwtNote:
    'This looks like a JSON Web Token (three Base64url parts separated by dots), not a hash. Decode it with a JWT decoder instead.',
  notHashNote:
    'Hashes are written with a fixed alphabet: hexadecimal digits, Base64, or the characters of a password-hash format. This string contains other characters or has an unusual length.',
  saltedNote:
    'Salted password hashes include a random salt, so the same password gives a different string each time. Only the right password-hashing function, with this salt, can check a guess.',
  weakNote:
    'This is a fast, unsalted digest. Used to store passwords it is weak: such hashes can be looked up or brute-forced quickly.',
  pairNote: 'The two halves are an LM hash and an NT hash, as written by Windows credential dumps.',

  // Reasons
  whyLength: (chars: number, bits: number) => `${chars} hex digits = ${bits} bits`,
  whyBase64: (bytes: number, bits: number) =>
    `Base64 of ${pluralize(bytes, 'byte')} = ${bits} bits`,
  whyPrefix: (prefix: string) => `Starts with ${prefix}`,
  whyAlphabet: 'Length and alphabet match',
  whyUpperLm: 'LM hashes are usually written in capitals',
  whyEthereum: 'The hash used by Ethereum',
  whyCrc: 'A checksum, not a cryptographic hash',
  whySri: 'Subresource Integrity value',

  // Algorithm names
  md5: 'MD5',
  md4: 'MD4',
  ntlm: 'NTLM (NT hash)',
  lm: 'LM (LAN Manager)',
  lmNtPair: 'LM:NT hash pair',
  ripemd128: 'RIPEMD-128',
  ripemd160: 'RIPEMD-160',
  ripemd256: 'RIPEMD-256',
  ripemd320: 'RIPEMD-320',
  sha1: 'SHA-1',
  sha224: 'SHA-224',
  sha256: 'SHA-256',
  sha384: 'SHA-384',
  sha512: 'SHA-512',
  sha512t224: 'SHA-512/224',
  sha512t256: 'SHA-512/256',
  sha3_224: 'SHA3-224',
  sha3_256: 'SHA3-256',
  sha3_384: 'SHA3-384',
  sha3_512: 'SHA3-512',
  keccak256: 'Keccak-256',
  blake2s: 'BLAKE2s-256',
  blake2b: 'BLAKE2b-512',
  blake3: 'BLAKE3',
  whirlpool: 'Whirlpool',
  tiger: 'Tiger-192',
  crc32: 'CRC-32',
  adler32: 'Adler-32',
  crc64: 'CRC-64',
  fnv64: 'FNV-1a 64-bit',
  mysql323: 'MySQL 3.23 OLD_PASSWORD',
  mysql41: 'MySQL 4.1+ PASSWORD() (double SHA-1)',
  bcrypt: 'bcrypt',
  argon2: (variant: string) => `Argon2${variant}`,
  scrypt: 'scrypt',
  yescrypt: 'yescrypt',
  md5crypt: 'MD5-crypt',
  apr1: 'Apache APR1-MD5',
  sha256crypt: 'SHA-256-crypt',
  sha512crypt: 'SHA-512-crypt',
  sha1crypt: 'SHA-1-crypt (NetBSD)',
  descrypt: 'DES crypt (traditional Unix)',
  bsdicrypt: 'BSDi extended DES crypt',
  phpass: 'phpass (WordPress, phpBB)',
  drupal7: 'Drupal 7 (SHA-512)',
  djangoPbkdf2: (digest: string) => `Django PBKDF2-${digest}`,
  djangoArgon2: 'Django Argon2',
  djangoBcrypt: 'Django bcrypt-SHA256',
  djangoLegacy: (digest: string) => `Django salted ${digest} (legacy)`,
  passlibPbkdf2: (digest: string) => `PBKDF2-${digest} (passlib)`,
  ciscoType8: 'Cisco type 8 (PBKDF2-SHA256)',
  ciscoType9: 'Cisco type 9 (scrypt)',
  ldap: (scheme: string) => `LDAP ${scheme}`,
  postgresMd5: 'PostgreSQL MD5 password',
  postgresScram: 'PostgreSQL SCRAM-SHA-256',
  mssql2005: 'Microsoft SQL Server 2005',
  mssql2012: 'Microsoft SQL Server 2012 or later',
  sri: (digest: string) => `${digest} (Subresource Integrity)`,
});
