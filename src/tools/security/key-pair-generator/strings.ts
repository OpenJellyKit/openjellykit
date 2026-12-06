import { defineStrings } from '@/lib/strings';

export const s = defineStrings('security/key-pair-generator', {
  algorithm: 'Key type',
  ed25519: 'Ed25519',
  ecdsaP256: 'ECDSA P-256',
  ecdsaP384: 'ECDSA P-384',
  rsa2048: 'RSA 2048-bit',
  rsa3072: 'RSA 3072-bit',
  rsa4096: 'RSA 4096-bit',
  format: 'Format',
  pem: 'PEM',
  openssh: 'OpenSSH',
  jwk: 'JWK',
  comment: 'Comment',
  commentHelp: 'Added to the end of the public key line, usually you@host.',
  commentPlaceholder: 'you@laptop',
  newPair: 'New key pair',
  generating: 'Generating a key pair…',
  publicKey: 'Public key',
  privateKey: 'Private key',
  publicKeyCopied: 'public key',
  privateKeyCopied: 'private key',
  download: 'Download',
  keepPrivate:
    'Keep the private key secret. It exists only on this page: save it now, because it cannot be recovered after you leave.',
  fingerprint: (label: string, value: string) => `${label}: ${value}`,
  sshFingerprint: 'Fingerprint',
  jwkThumbprint: 'JWK thumbprint (kid)',
  spkiDigest: 'SHA-256 of the public key',
  ready: (algorithm: string) => `New ${algorithm} key pair ready.`,
  noSubtle:
    'This browser does not offer Web Crypto here, so keys cannot be generated. Open the page over HTTPS in a current browser.',
  noEd25519:
    'This browser cannot create Ed25519 keys yet. Update it, or choose ECDSA or RSA, which every current browser supports.',
  badComment: 'The comment must fit on one line: remove line breaks and tabs.',
  commentTooLong: (max: number) => `Keep the comment to ${max} characters or fewer.`,
});
