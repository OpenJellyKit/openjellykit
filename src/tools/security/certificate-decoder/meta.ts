import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'certificate-decoder',
  category: 'security',
  title: 'X.509 Certificate Decoder',
  description:
    'Decode PEM or DER X.509 certificates to see subject, issuer, validity, alternative names, key usage, extensions and SHA-256 fingerprints.',
  intro:
    'Paste a certificate, a whole chain or a bundle, or open a .pem, .crt, .cer or .der file, and read what each certificate says: who it was issued to and by, its serial number, when it starts and ends and how many days that leaves, its public key and signature algorithm, the host names and addresses it covers, what it may be used for, and every extension with its critical flag. SHA-1 and SHA-256 fingerprints are worked out from the exact bytes.\n\nThe certificate is decoded in your browser and never uploaded. The tool reports what the certificate contains; it does not tell you whether to trust it, because that depends on its issuers and the root certificates your systems trust.',
  keywords: [
    'ssl certificate',
    'tls certificate',
    'pem',
    'der',
    'crt',
    'cer',
    'x509 viewer',
    'certificate expiry',
    'subject alternative name',
    'fingerprint',
    'openssl x509 -text',
    'certificate chain',
  ],
  related: [
    'security/csr-generator',
    'security/pem-der-converter',
    'security/jwk-pem-converter',
    'security/ssh-key-fingerprint',
    'security/key-pair-generator',
    'security/security-headers-analyzer',
  ],
  howItWorks: [
    'PEM blocks are found anywhere in the text, in order; Base64 without armour and binary DER files are recognised too. Private keys and signing requests in the same paste are listed, not decoded.',
    'Each certificate is parsed with pkijs. Names are shown in RFC 4514 form, internationalised host names in both their xn-- and Unicode forms, and known extensions are decoded while others are listed by OID.',
    'Validity is compared with this device’s clock. A certificate counts as self-signed when its issuer equals its subject and its signature verifies with its own key, checked by Web Crypto where the browser has the algorithm.',
    'Fingerprints are the SHA-1 and SHA-256 hashes of the certificate’s DER bytes, as browsers and openssl x509 -fingerprint show them.',
  ],
  faq: [
    {
      q: 'Does this tell me whether a certificate is trusted?',
      a: 'No. It shows what the certificate says. Whether it is trusted depends on a chain of issuers ending at a root certificate your system trusts, and on whether it has been revoked; this page has neither the roots nor a connection to check revocation.',
    },
    {
      q: 'Can I paste a whole chain or bundle?',
      a: 'Yes. Every certificate is decoded in the order it appears, up to 50 at a time. Text around the PEM blocks is ignored, and a private key in the paste is noted but never decoded.',
    },
    {
      q: 'Why does a certificate show “cannot check” for self-signed?',
      a: 'Its issuer and subject match, but it is signed with an algorithm this browser’s Web Crypto does not offer, such as DSA or GOST, so the signature cannot be checked here. The other fields are still decoded.',
    },
    {
      q: 'How large a file can it read?',
      a: 'Up to 1 MB of pasted text or a 1 MB file, of which the first 50 blocks are shown. A certificate is usually one or two kilobytes.',
    },
    {
      q: 'Can it read a certificate signing request or a private key?',
      a: 'No. Requests and keys in the input are recognised and listed but not decoded. To read a request, run openssl req -in on the file with -noout -text.',
    },
  ],
  accepts: {
    kinds: ['application/pkix-cert', 'application/x-pem-file'],
    maxFiles: 1,
    action: 'Decode certificate',
    intent: 'inspect',
    relevance: 85,
    bestFor: ['application/pkix-cert'],
    text: ['pemCertificate'],
  },
  limits: { maxTextBytes: 1024 * 1024, maxInputBytes: 1024 * 1024 },
});
