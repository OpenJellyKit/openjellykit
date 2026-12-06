import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'bcrypt-generator',
  category: 'security',
  title: 'Bcrypt Generator',
  description:
    'Hash a password with bcrypt at the cost you choose, or check whether a password matches an existing bcrypt hash.',
  intro:
    'Bcrypt is the password hashing scheme behind many login systems. Type a password, pick a cost, and get a hash ready for a database seed, a config file or a test fixture. Switch to Verify to paste a hash from your user table and see whether a password produces it.\n\nThe hashing runs in your browser on a background thread. The password and the hash stay on your device.',
  keywords: [
    'bcrypt hash',
    'password hash',
    'bcrypt verify',
    'bcrypt checker',
    'hash password',
    '2b',
    '2y',
    'htpasswd',
    'salt rounds',
    'work factor',
  ],
  related: [
    'security/argon2-hash',
    'security/password-generator',
    'security/password-strength-checker',
    'security/hash-identifier',
    'security/hash-generator',
  ],
  flags: { needsWorker: true },
  howItWorks: [
    'A new 16-byte salt is drawn from the browser’s secure random source for every hash, and the password is run through bcrypt’s expensive key setup 2 to the power of the cost times.',
    'The result is written in the usual $2b$ format: version, cost, the salt and the digest, all in one 60-character string that any bcrypt library can check.',
    'Verify reads the version, cost and salt from the hash you paste, hashes the password with them, and compares the results. Hashes marked $2a$, $2b$ and $2y$ are understood.',
  ],
  faq: [
    {
      q: 'Which cost should I choose?',
      a: 'Pick the highest cost your server can afford on every login, typically 10 to 12 today. Each step up doubles the time. This tool offers 4 to 15 for hashing and checks hashes up to cost 16, since higher costs take minutes in a browser.',
    },
    {
      q: 'Why does the same password give a different hash each time?',
      a: 'Every hash gets its own random salt, stored inside the hash itself. That is what stops two users with the same password from having the same hash. Any of the hashes verifies against the password.',
    },
    {
      q: 'Is there a limit on password length?',
      a: 'Bcrypt reads only the first 72 bytes of a password. Characters beyond that, or fewer characters if they are accented letters or emoji that take several bytes each, make no difference. The tool warns you when a password is that long.',
    },
    {
      q: 'Is my password sent anywhere?',
      a: 'No. The hashing runs entirely in this page, in a background thread, and nothing you type leaves your device or is saved.',
    },
  ],
  limits: { maxTextBytes: 4096 },
});
