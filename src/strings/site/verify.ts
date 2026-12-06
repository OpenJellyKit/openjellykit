import { defineStrings } from '@/lib/strings';

export const s = defineStrings('site/verify', {
  runTest: 'Run the test',
  running: 'Testing…',
  runAgain: 'Run it again',
  idle: (url: string) =>
    `Press the button and this page will try to send a request to ${url}, an address that is not this site.`,
  blockedTitle: 'Blocked by your browser',
  blockedBody: (directive: string) =>
    `Your browser refused the request before it left this device. It reported a violation of the ${directive} rule in this page’s content security policy.`,
  blockedUri: (uri: string) => `Blocked address: ${uri}`,
  failedTitle: 'The request did not go through',
  failedBody:
    'The request failed, but your browser did not report a policy violation for it. You may be offline, or a content blocker may have stopped it first. Reconnect and run the test again to see the policy at work.',
  allowedTitle: 'The request was allowed',
  allowedBody:
    'Your browser let the request through, so this copy of the page is not being served with the site’s content security policy (a local development server or an extension that rewrites headers can do this). Please tell us if you see this on the live site.',
  errorMessage: (message: string) => `Browser message: ${message}`,
});
