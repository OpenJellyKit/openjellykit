import { defineStrings } from '@/lib/strings';

export const s = defineStrings('security/bcrypt-generator', {
  mode: 'Mode',
  hashMode: 'Hash',
  verifyMode: 'Verify',
  cost: 'Cost',
  costHelp: 'Each step doubles the work. 10 to 12 suits most logins today.',
  hashToCheck: 'Hash to check against',
  hashPlaceholder: '$2b$10$…',
  password: 'Password',
  passwordPlaceholder: 'Type or paste a password',
  sample: 'correct horse battery staple',
  result: 'Result',
  emptyHint: 'Type a password to hash it, or switch to Verify to check one against a hash.',
  hashing: 'Hashing…',
  checking: 'Checking…',
  hash: 'Hash',
  version: 'Version',
  salt: 'Salt',
  digest: 'Digest',
  hashedAtCost: (cost: number) => `Hashed with bcrypt at cost ${cost}.`,
  rounds: (rounds: string) => `${rounds} key expansion rounds`,
  freshSalt:
    'A new random salt is chosen every time, so the same password gives a different hash on each run. All of them verify.',
  matches: 'The password matches this hash.',
  doesNotMatch: 'The password does not match this hash.',
  truncated: (bytes: number) =>
    `This password is ${bytes} bytes in UTF-8. Bcrypt uses only the first 72, so anything after that makes no difference to the hash.`,
  enterAHash: 'Paste the bcrypt hash to check the password against.',
  notABcryptHash:
    'That is not a bcrypt hash. One looks like $2b$10$ followed by 53 characters of letters, digits, dots and slashes.',
  unsupportedVersion: (version: string) =>
    `Hashes marked $${version}$ are not a bcrypt version this tool can check. Versions 2a, 2b and 2y can.`,
  costOutOfRange: (cost: number) => `Cost ${cost} is outside bcrypt's range of 4 to 31.`,
  costTooHigh: (cost: number, max: number) =>
    `This hash uses cost ${cost}, which would take far too long to check in a browser. Hashes up to cost ${max} can be checked.`,
  chooseACost: (min: number, max: number) => `Choose a cost between ${min} and ${max}.`,
});
