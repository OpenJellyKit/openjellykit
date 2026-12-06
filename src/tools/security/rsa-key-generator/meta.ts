import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'rsa-key-generator',
  category: 'security',
  title: 'RSA Key Generator',
  description:
    'Generate a 2048, 3072 or 4096-bit RSA key pair as a PEM public key (SPKI) and private key (PKCS #8), right in your browser.',
  intro:
    'Many systems still ask for RSA: older SSH servers, SAML and OAuth providers, JWT RS256 signing, code-signing and TLS tooling. This page opens on a 3072-bit RSA pair written as PEM, the -----BEGIN PUBLIC KEY----- and -----BEGIN PRIVATE KEY----- blocks that OpenSSL, Java, Node, Python and Go all read directly.\n\nPick 2048 bits for compatibility with old software, 3072 for the current recommendation, or 4096 if a policy demands it; larger keys take a few seconds to find. The same pair can also be shown as OpenSSH or JWK. Everything happens in your browser and the private key is never sent anywhere.',
  keywords: [
    'rsa keypair',
    'rsa 2048',
    'rsa 4096',
    'pem key',
    'pkcs8',
    'spki public key',
    'rs256 key',
    'openssl genrsa',
    'begin private key',
  ],
  faq: [
    {
      q: 'Which RSA size should I use?',
      a: '2048 bits is still accepted almost everywhere and is the minimum anyone should use. 3072 bits matches current guidance for keys meant to last beyond 2030. 4096 bits is stronger again but slower to use.',
    },
    {
      q: 'What public exponent do the keys use?',
      a: '65537, the standard choice in OpenSSL and every major library.',
    },
    {
      q: 'My software wants “BEGIN RSA PRIVATE KEY”. Will this work?',
      a: 'That is the older PKCS #1 wrapper. Most software accepts the PKCS #8 form given here; if yours does not, openssl pkey -in private.pem -traditional converts it on your own machine.',
    },
  ],
  preset: { of: 'security/key-pair-generator', values: { algorithm: 'rsa-3072', format: 'pem' } },
});
