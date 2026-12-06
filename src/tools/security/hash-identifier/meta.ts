import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'hash-identifier',
  category: 'security',
  title: 'Hash Identifier',
  description:
    'Guess which algorithm produced a hash from its length, alphabet and prefix: MD5, SHA family, bcrypt, Argon2, crypt formats and more.',
  intro:
    'Found a hash in a database dump, a config file or a log and need to know what made it? Paste it here. The tool compares its length, alphabet and prefix with dozens of formats, from plain MD5 and SHA-256 digests to bcrypt, Argon2, the Unix crypt family, Django, phpass, LDAP and database password formats, and ranks the candidates.\n\nFor password-hash formats it also reads the settings stored in the string: the bcrypt cost, Argon2 memory and iterations, crypt rounds, salt length. Paste several hashes, one per line, to sort a list at once. Nothing you paste leaves this page.',
  keywords: [
    'hash type',
    'what hash is this',
    'detect hash algorithm',
    'hash analyzer',
    'md5 or sha1',
    'bcrypt cost',
    'argon2 parameters',
    'password hash format',
    'crypt format',
    'ntlm',
    'digest length',
  ],
  related: [
    'security/hash-generator',
    'security/bcrypt-generator',
    'security/argon2-hash',
    'security/file-checksum',
    'code/jwt-decoder',
  ],
  howItWorks: [
    'Formats with a distinctive prefix, such as $2b$ for bcrypt, $argon2id$ or {SSHA}, are matched exactly, including the length of every part, and their settings are read out.',
    'Plain digests have no prefix, so they are told apart by size: 32 hex digits is 128 bits (MD5, NTLM, MD4), 64 is 256 bits (SHA-256, SHA3-256, BLAKE2s and others). The most widely used algorithm of that size is listed first.',
    'Base64 and Base64url digests are decoded to their byte length and ranked the same way, a step less confidently.',
    'Strings that cannot be a hash, such as JSON Web Tokens or ordinary words, are reported as such rather than forced into a guess.',
  ],
  faq: [
    {
      q: 'Can this tell MD5 from NTLM for certain?',
      a: 'No. Both are 128 bits written as 32 hex digits, and nothing in the string records which algorithm made it. The tool ranks the candidates by how commonly each is seen; to be sure, hash a known input with each candidate and compare.',
    },
    {
      q: 'Can it crack or reverse the hash?',
      a: 'No. It only describes the format. It never tries passwords and sends nothing anywhere.',
    },
    {
      q: 'How many hashes can I paste at once?',
      a: 'Up to 1,000 lines, each up to 1,024 characters. With more than one line you get a table with the best guess for each.',
    },
    {
      q: 'Why is a salted password hash different every time?',
      a: 'Formats such as bcrypt, Argon2 and SHA-512-crypt store a random salt alongside the hash, so the same password gives a new string each time. The tool shows the salt and settings it can read from the string.',
    },
  ],
  accepts: {
    kinds: [],
    action: 'Identify hash type',
    intent: 'inspect',
    relevance: 40,
    text: ['hashString'],
  },
  limits: { maxTextBytes: 1024 * 1024 },
});
