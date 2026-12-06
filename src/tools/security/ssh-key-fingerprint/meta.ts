import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'ssh-key-fingerprint',
  category: 'security',
  title: 'SSH Key Fingerprint',
  description:
    'Get the SHA-256 and MD5 fingerprints, type and size of OpenSSH public keys, matching what ssh-keygen -l prints.',
  intro:
    'Before trusting a key on a server or in a Git host, compare its fingerprint with the one its owner sees. Paste a public key, or a whole authorized_keys or known_hosts file, and get each key’s SHA-256 and MD5 fingerprints, its type and size, and the randomart picture, in the same form ssh-keygen shows them.\n\nOpenSSH certificates are read too: their key ID, principals, validity and the fingerprint of the CA that signed them. Short RSA and old DSA keys are flagged. Nothing you paste leaves your device.',
  keywords: [
    'ssh-keygen -l',
    'public key fingerprint',
    'authorized_keys',
    'known_hosts',
    'sha256 fingerprint',
    'md5 fingerprint',
    'randomart',
    'ed25519',
    'rsa key size',
    'ssh certificate',
  ],
  related: [
    'security/ssh-key-generator',
    'security/pem-der-converter',
    'security/certificate-decoder',
    'security/hash-generator',
    'security/key-pair-generator',
  ],
  howItWorks: [
    'Each line is searched for a key type such as ssh-ed25519 followed by its Base64 data, so options in front of an authorized_keys entry and host names in front of a known_hosts entry are skipped. RFC 4716 blocks (BEGIN SSH2 PUBLIC KEY) are read too.',
    'The Base64 is decoded into the key’s binary form, which is checked field by field for its type and size: the modulus for RSA, the curve for ECDSA.',
    'The SHA-256 fingerprint is the hash of that binary form in Base64 without padding; the MD5 one is the older hexadecimal form. For a certificate, the key inside it is hashed, as ssh-keygen does.',
  ],
  faq: [
    {
      q: 'Which fingerprint should I compare?',
      a: 'SHA-256, the form current OpenSSH shows when you first connect to a server and in ssh-keygen -l. The MD5 form is listed for older systems and for services that still show it.',
    },
    {
      q: 'Can I paste a private key?',
      a: 'No, and you should not paste one into any website. The tool refuses private keys. The fingerprint of a key pair is the same for both halves, so the public key (.pub file) is all you need.',
    },
    {
      q: 'Which key types are supported?',
      a: 'RSA, DSA, ECDSA on the three NIST curves, Ed25519, the hardware security key types ending in -sk, and OpenSSH certificates for all of them. Up to 1,000 keys in one file are listed.',
    },
  ],
  accepts: {
    kinds: ['application/x-ssh-public-key', 'text/plain'],
    maxFiles: 1,
    action: 'Fingerprint key',
    intent: 'inspect',
    relevance: 85,
    bestFor: ['application/x-ssh-public-key'],
    text: ['sshPublicKey'],
  },
  limits: { maxTextBytes: 2 * 1024 * 1024, maxInputBytes: 2 * 1024 * 1024 },
});
