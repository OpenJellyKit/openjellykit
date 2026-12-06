import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'jwt-expiry-inspector',
  category: 'security',
  title: 'JWT Expiry Checker',
  description:
    'Check whether a JSON Web Token has expired or is not valid yet, and see exactly when it was issued and when it runs out.',
  intro:
    'When an API starts answering 401, the first question is usually whether the token is simply out of date. Paste the token and the verdict comes first: expired, not valid yet, valid for a stated time, or carrying no expiry at all. The exp, nbf and iat claims are shown as readable dates beside their raw numbers, with how long ago or how far ahead each one is.\n\nThe check uses this device’s clock. A token with no signature (algorithm none) is flagged, because anyone could have written it. The token is read in this tab only and is not sent or kept.',
  keywords: [
    'token expired',
    'exp claim',
    'nbf',
    'iat',
    'token lifetime',
    'jwt valid',
    'access token expiry',
    '401 unauthorized',
    'bearer token',
  ],
  faq: [
    {
      q: 'My server rejects a token this page calls valid. Why?',
      a: 'Expiry is only one check. The server also verifies the signature, the issuer and the audience, and it uses its own clock. This page does not verify signatures, because that needs the issuer’s key.',
    },
    {
      q: 'What if the token has no exp claim?',
      a: 'It is reported as having no expiry. That is allowed by the standard, but such a token stays usable until its key is rotated or the server revokes it, so treat it with extra care.',
    },
    {
      q: 'Does it account for clock skew?',
      a: 'No allowance is added. Times are compared with this device’s clock exactly. Many servers accept a token for a minute or two past exp to tolerate skew, so a token that has only just expired may still work.',
    },
  ],
  accepts: {
    kinds: [],
    action: 'Check expiry',
    intent: 'inspect',
    relevance: 60,
    text: ['jwt'],
  },
  limits: { maxTextBytes: 64 * 1024 },
  preset: { of: 'code/jwt-decoder', values: {} },
});
