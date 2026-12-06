/**
 * Words for the root route error boundary (src/app/error.tsx). Kept as a plain
 * object rather than calling `defineStrings` so that `src/app/error.tsx`, which
 * Next.js bundles into every page's shared code, does not pull `@/lib/strings`
 * into the shared chunk.
 */
export const s = {
  didNotFinish: 'This page did not finish loading',
  ranIntoProblem: 'This page ran into a problem',
  checkConnection: 'Check your connection and try again. Nothing you entered has left this device.',
  reloadHelps: 'Reloading usually helps. Nothing you entered has left this device.',
  reloadPage: 'Reload page',
  tryAgain: 'Try again',
} as const;
