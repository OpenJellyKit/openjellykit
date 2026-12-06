/** Types for e2e-port.mjs, so the Playwright configuration and specs can use it. */
export const PORT_RANGE: { first: number; count: number };

/** E2E_PORT when set, otherwise a port derived from where the checkout lives. */
export function e2ePort(root?: string, env?: Record<string, string | undefined>): number;

/** http://localhost:<e2ePort>. */
export function e2eBaseUrl(root?: string, env?: Record<string, string | undefined>): string;
