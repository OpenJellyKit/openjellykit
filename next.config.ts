import { readFileSync } from 'node:fs';
import type { NextConfig } from 'next';
import { errorReportsFlag, sourceMapUpload } from './scripts/lib/error-reports.mjs';

const isDev = process.env.NODE_ENV === 'development';

type HeaderRule = { source: string; headers: { key: string; value: string }[] };

/**
 * `next dev` serves the same security headers as production so that
 * the cross-origin policies and the content security policy
 * behave the same while developing. The one source of truth is vercel.json.
 *
 * Dev needs two relaxations that production must not have: `unsafe-eval` for
 * the React refresh runtime and a websocket connection for hot reloading.
 */
function devHeaders(): HeaderRule[] {
  const vercel = JSON.parse(readFileSync(new URL('./vercel.json', import.meta.url), 'utf8')) as {
    headers: HeaderRule[];
  };
  const skip = new Set(['strict-transport-security', 'cache-control']);
  return vercel.headers
    .map((rule) => ({
      source: rule.source === '/(.*)' ? '/:path*' : rule.source.replace('(.*)', ':path*'),
      headers: rule.headers
        .filter((header) => !skip.has(header.key.toLowerCase()))
        .map((header) =>
          header.key.toLowerCase() === 'content-security-policy'
            ? {
                key: header.key,
                value: header.value
                  .replace("script-src 'self'", "script-src 'self' 'unsafe-eval'")
                  .replace("connect-src 'self'", "connect-src 'self' ws: wss:")
                  .replace('; upgrade-insecure-requests', ''),
              }
            : header,
        ),
    }))
    .filter((rule) => rule.headers.length > 0);
}

/**
 * Page-view counting (Vercel Web Analytics) is compiled in only where its
 * script exists: production deployments on Vercel, which set VERCEL_ENV at
 * build time. Everywhere else (local builds, `pnpm serve`, the e2e suite,
 * preview deployments, other hosts) the flag is "false" and the analytics code
 * is not in the bundle at all, so nothing requests /_vercel/insights/.
 *
 * NEXT_PUBLIC_ANALYTICS=true|false overrides the detection, for testing the
 * flag-on build locally or for switching counting off on Vercel.
 */
export function analyticsFlag(env: Record<string, string | undefined>): 'true' | 'false' {
  const explicit = env.NEXT_PUBLIC_ANALYTICS;
  if (explicit === 'true' || explicit === 'false') return explicit;
  return env.VERCEL === '1' && env.VERCEL_ENV === 'production' ? 'true' : 'false';
}

const nextConfig: NextConfig = {
  // Production builds are a plain static export (`out/`): no server runtime.
  // Dev leaves `output` unset only so the headers above can be applied.
  output: isDev ? undefined : 'export',
  trailingSlash: true,
  reactStrictMode: true,
  poweredByHeader: false,
  images: { unoptimized: true },
  // Inlined at build time. Page-view counting is read through
  // siteConfig.analytics; error reports, which follow the same rule (see
  // `errorReportsFlag`), are read from process.env where they are used.
  env: {
    NEXT_PUBLIC_ANALYTICS: analyticsFlag(process.env),
    NEXT_PUBLIC_ERROR_REPORTS: errorReportsFlag(process.env),
  },
  // Browser source maps exist only to be uploaded for readable error reports
  // (scripts/upload-sourcemaps.mjs), which then deletes them from out/. With
  // no upload configured the build emits none, exactly as before.
  productionBrowserSourceMaps: !isDev && sourceMapUpload(process.env) !== null,
  experimental: {
    // Framework upgrades are done deliberately (`pnpm exec next upgrade`), not
    // prompted mid-build.
    agentUpgrade: false,
  },
  ...(isDev ? { headers: async () => devHeaders() } : {}),
};

export default nextConfig;
