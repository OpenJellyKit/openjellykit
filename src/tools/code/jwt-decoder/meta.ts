import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'jwt-decoder',
  category: 'code',
  title: 'JWT Decoder',
  description:
    'Decode a JSON Web Token to read its header, claims and expiry, with timestamps shown as dates, without sending the token anywhere.',
  intro:
    'Paste a JSON Web Token to see what is inside: the signing algorithm, every claim in the payload, and whether the token has expired or is not yet valid. Timestamps such as exp, iat and nbf are shown as readable dates next to the raw numbers.\n\nTokens are credentials. This decoder runs entirely in your browser, so a production token never touches a server here.',
  keywords: [
    'jwt',
    'json web token',
    'bearer token',
    'decode token',
    'claims',
    'oauth',
    'id token',
    'access token',
    'jws',
  ],
  related: [
    'code/base64',
    'code/json-formatter',
    'calc/timestamp-converter',
    'security/hash-generator',
  ],
  howItWorks: [
    'A JWT is three Base64URL sections separated by dots: header, payload and signature.',
    'The header and payload are decoded and parsed as JSON, then shown formatted.',
    'Registered time claims are compared with your device clock to report whether the token is currently valid.',
    'The signature is displayed but not verified, because verification needs the issuer’s secret or public key.',
  ],
  faq: [
    {
      q: 'Does decoding prove the token is genuine?',
      a: 'No. Anyone can read a JWT, and anyone can write one. Only verifying the signature with the issuer’s key proves that a token is authentic and unmodified.',
    },
    {
      q: 'Is it safe to paste a real token here?',
      a: 'The token is decoded in this tab and is never transmitted or stored. As a general habit, still avoid pasting live credentials into websites you have not checked.',
    },
    {
      q: 'Why does it say my token is expired when my app accepts it?',
      a: 'Expiry is checked against this device’s clock. Servers often allow a few minutes of clock skew, and your clock may differ slightly from theirs.',
    },
  ],
  accepts: {
    kinds: [],
    action: 'Decode token',
    intent: 'inspect',
    relevance: 85,
    text: ['jwt'],
  },
  // A token is a few kilobytes at most; anything far larger is not one.
  limits: { maxTextBytes: 1024 * 1024 },
});
