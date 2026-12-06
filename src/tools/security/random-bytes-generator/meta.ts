import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'random-bytes-generator',
  category: 'security',
  title: 'Random Bytes Generator',
  description:
    'Generate cryptographically random bytes, from 1 to 4,096 at a time, shown as hex, Base64 and Base64URL.',
  intro:
    'Get a run of truly unpredictable bytes for a salt, a nonce, an initialisation vector, a session secret or a test fixture. Choose how many bytes you need and the encoding to show first; the same bytes are also given in the other two encodings, each with its own copy button, so you can paste whichever your code or config expects.\n\nThe bytes come from your browser’s cryptographic random number generator, the same source Web Crypto uses for keys. They are made on this page and never sent or stored.',
  keywords: [
    'random bytes',
    'csprng',
    'getrandomvalues',
    'salt',
    'nonce',
    'iv',
    'base64 random',
    'hex bytes',
    'entropy',
    'openssl rand',
  ],
  related: [
    'security/secret-key-generator',
    'security/random-hex-generator',
    'security/random-string-generator',
    'code/base64',
    'security/hash-generator',
  ],
  howItWorks: [
    'The bytes are filled by crypto.getRandomValues, the browser’s cryptographically secure generator, in one call per 64 KB.',
    'Hex writes each byte as two digits. Base64 packs 3 bytes into 4 characters with = padding; Base64URL uses - and _ instead of + and / and drops the padding, so it is safe in URLs and file names.',
    'Several values at once are generated independently; each line of a download is one value in the encoding you chose.',
  ],
  faq: [
    {
      q: 'Is this the same as openssl rand?',
      a: 'It does the same job. openssl rand -hex 32 and -base64 32 print 32 random bytes in hex or Base64; set the size to 32 here and choose the encoding to get the equivalent.',
    },
    {
      q: 'How many bytes do I need?',
      a: 'For a secret or key, 32 bytes (256 bits) is a strong default. Salts are commonly 16 bytes. A nonce or IV must match what the algorithm requires, for example 12 bytes for AES-GCM.',
    },
    {
      q: 'Why does Base64URL have no = at the end?',
      a: 'The padding is optional in the URL-safe form and is usually left out, because = has a meaning in query strings. Most libraries accept it either way.',
    },
  ],
});
