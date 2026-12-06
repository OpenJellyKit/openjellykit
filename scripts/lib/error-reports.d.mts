/** Types for error-reports.mjs, so next.config.ts and the tests can use it. */
type Env = Record<string, string | undefined>;

export const REPORTS_TUNNEL: string;
export const REPORTER_DIR: string;

export function parseDsn(
  dsn: string | undefined,
): { publicKey: string; host: string; projectId: string } | null;

export function envelopeUrl(dsn: string | undefined): string | null;

export function errorReportsFlag(env: Env): 'true' | 'false';

export function releaseOf(env: Env, cwd?: string): string | null;

export function sourceMapUpload(
  env: Env,
): { token: string; org: string; project: string; url: string } | null;
