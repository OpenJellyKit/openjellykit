import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'secret-key-generator',
  category: 'security',
  title: 'Secret Key Generator',
  description:
    'Generate a random 256-bit secret key, or any size you need, for app secrets, HMAC signing and encryption, as Base64 or hex.',
  intro:
    'Frameworks and services keep asking for a long random secret: a session or cookie secret, a JWT signing key, an HMAC key, an encryption key for an environment variable. This page starts with 32 random bytes, which is 256 bits, written as Base64, and also shows the same key in hex and Base64URL so it fits whatever format the setting expects.\n\nChange the size if your system asks for a different length, such as 16 bytes for AES-128 or 64 bytes for HMAC-SHA-512. The key is created in your browser and is never sent anywhere or saved, so copy it straight into your secret store.',
  keywords: [
    'app secret',
    'session secret',
    'jwt secret',
    'hmac key',
    'encryption key',
    'aes key',
    'api secret',
    '256 bit key',
    'env secret',
  ],
  faq: [
    {
      q: 'Is 256 bits enough?',
      a: 'Yes. A 256-bit key from a secure generator cannot be guessed by brute force. It is the usual size for HMAC-SHA-256 and AES-256 keys and comfortably exceeds what JWT libraries require for HS256.',
    },
    {
      q: 'Which encoding should I paste into my config?',
      a: 'Use what the setting expects. Many frameworks just want a long random string, and Base64 works well. If a library decodes the value into key bytes, check whether it expects hex or Base64 so the key length comes out right.',
    },
    {
      q: 'Can I use this to make a password?',
      a: 'It is better suited to keys that machines read. For something a person types, the password or passphrase generators make values that are easier to handle.',
    },
  ],
  preset: { of: 'security/random-bytes-generator', values: { bytes: 32, encoding: 'base64' } },
});
