/**
 * Build-time decisions for error reports, shared by next.config.ts, the
 * script that bundles the reporter (scripts/build-reporter.mjs) and the one
 * that uploads source maps (scripts/upload-sourcemaps.mjs).
 *
 * Plain JavaScript so that all three can import it: next.config.ts through the
 * framework's loader, the scripts straight from Node.
 */
import { execFileSync } from 'node:child_process';

/** The same-origin address reports are posted to; vercel.json forwards it. */
export const REPORTS_TUNNEL = '/_reports/errors/';

/** Where the reporting chunk is served from, and where the build writes it. */
export const REPORTER_DIR = '/_reports/';

/**
 * The parts of a DSN (`https://<key>@<host>/<project>`) that matter here, or
 * null when it is not one. Only a public key, a host and a numeric project id
 * are accepted: anything else is a configuration mistake, and reporting stays off.
 */
export function parseDsn(dsn) {
  if (typeof dsn !== 'string' || dsn.trim() === '') return null;
  let url;
  try {
    url = new URL(dsn.trim());
  } catch {
    return null;
  }
  const project = url.pathname.replace(/^\/+|\/+$/g, '');
  if (
    url.protocol !== 'https:' ||
    !/^[0-9a-f]{32}$/.test(url.username) ||
    url.password !== '' ||
    !/^\d+$/.test(project) ||
    url.search !== '' ||
    url.hash !== ''
  ) {
    return null;
  }
  return { publicKey: url.username, host: url.host, projectId: project };
}

/**
 * The service's envelope endpoint for a DSN: the destination of the rewrite in
 * vercel.json. The key goes in the query string because a rewrite cannot add
 * the authentication header the SDK would otherwise send.
 */
export function envelopeUrl(dsn) {
  const parts = parseDsn(dsn);
  if (!parts) return null;
  return `https://${parts.host}/api/${parts.projectId}/envelope/?sentry_key=${parts.publicKey}&sentry_version=7`;
}

/**
 * Error reporting is compiled in only for production builds on Vercel, like
 * page-view counting (see `analyticsFlag` in next.config.ts), and only when a
 * DSN is configured. NEXT_PUBLIC_ERROR_REPORTS=true|false overrides the
 * detection, but never turns reporting on without a valid DSN.
 */
export function errorReportsFlag(env) {
  if (!parseDsn(env.NEXT_PUBLIC_SENTRY_DSN)) return 'false';
  const explicit = env.NEXT_PUBLIC_ERROR_REPORTS;
  if (explicit === 'true' || explicit === 'false') return explicit;
  return env.VERCEL === '1' && env.VERCEL_ENV === 'production' ? 'true' : 'false';
}

/**
 * The release a build reports under: the git commit it was built from. Vercel
 * names it in VERCEL_GIT_COMMIT_SHA; elsewhere git is asked. Null when neither
 * knows, in which case reports carry no release and no source maps are uploaded.
 */
export function releaseOf(env, cwd = process.cwd()) {
  const fromVercel = env.VERCEL_GIT_COMMIT_SHA;
  if (typeof fromVercel === 'string' && /^[0-9a-f]{7,40}$/.test(fromVercel)) return fromVercel;
  try {
    const sha = execFileSync('git', ['rev-parse', 'HEAD'], {
      cwd,
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'ignore'],
    }).trim();
    return /^[0-9a-f]{40}$/.test(sha) ? sha : null;
  } catch {
    return null;
  }
}

/**
 * The source-map upload settings, or null when the build must not produce or
 * upload maps: reporting is off, or any of the three variables is missing.
 * The API is addressed at the DSN's region (`o1.ingest.us.sentry.io` is
 * `https://us.sentry.io`); SENTRY_URL overrides it.
 */
export function sourceMapUpload(env) {
  if (errorReportsFlag(env) !== 'true') return null;
  const token = env.SENTRY_AUTH_TOKEN?.trim();
  const org = env.SENTRY_ORG?.trim();
  const project = env.SENTRY_PROJECT?.trim();
  if (!token || !org || !project) return null;
  const dsn = parseDsn(env.NEXT_PUBLIC_SENTRY_DSN);
  const region = /\.ingest\.([a-z]{2})\.sentry\.io$/.exec(dsn?.host ?? '')?.[1];
  const url =
    env.SENTRY_URL?.trim() || (region ? `https://${region}.sentry.io` : 'https://sentry.io');
  return { token, org, project, url: url.replace(/\/+$/, '') };
}
