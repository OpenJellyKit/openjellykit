/**
 * Checks that a deployed copy of the site is the finished build from `pnpm build`, not an
 * earlier stage of it. The local servers and every test suite serve `out/`, so a host that
 * serves something else (for example a framework preset that ignores what
 * scripts/build-offline.mjs did to `out/`) passes them all and still ships a site with no
 * service worker. Run this after each production deploy.
 *
 * Checks:
 *   - /sw.js answers 200 with JavaScript and is not cached without revalidation.
 *   - The home page and one tool page answer 200 and end with the offline annotation.
 *
 * Usage: node scripts/check-deploy.mjs <https://deployed.example> [--page /category/slug/]
 * A protected Vercel preview needs VERCEL_AUTOMATION_BYPASS_SECRET in the environment.
 */
import { pathToFileURL } from 'node:url';

const ANNOTATION = /<!--offline (\{.*?\})-->\s*$/;

/** True when a Cache-Control value makes a browser revalidate before reusing the response. */
export function revalidates(cacheControl) {
  const value = (cacheControl ?? '').toLowerCase();
  if (/\bno-cache\b|\bno-store\b/.test(value)) return true;
  const maxAge = /\bmax-age=(\d+)/.exec(value);
  return maxAge !== null && Number(maxAge[1]) === 0;
}

/** The parsed offline annotation at the end of a page, or null when it is missing or broken. */
export function offlineAnnotation(html) {
  const match = ANNOTATION.exec(html);
  if (!match?.[1]) return null;
  try {
    const note = JSON.parse(match[1]);
    return Array.isArray(note.assets) && Array.isArray(note.engines) ? note : null;
  } catch {
    return null;
  }
}

/** The first tool page (two path segments) listed in a sitemap, as a path. */
export function firstToolPath(sitemapXml) {
  for (const match of sitemapXml.matchAll(/<loc>([^<]+)<\/loc>/g)) {
    const pathname = new URL(match[1].trim()).pathname;
    if (/^\/[^/]+\/[^/]+\/$/.test(pathname)) return pathname;
  }
  return null;
}

function parseArgs(argv) {
  let base = '';
  let page = null;
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--page' && argv[i + 1]) {
      page = argv[i + 1];
      i += 1;
    } else if (arg === '--help' || arg === '-h') {
      console.log('Usage: node scripts/check-deploy.mjs <base-url> [--page /category/slug/]');
      process.exit(0);
    } else if (!arg.startsWith('-')) {
      base = arg;
    }
  }
  if (!base) throw new Error('Missing the deployed base URL, e.g. https://example.org');
  return { origin: new URL(base).origin, page };
}

async function main() {
  const { origin, page } = parseArgs(process.argv.slice(2));
  const secret = process.env.VERCEL_AUTOMATION_BYPASS_SECRET;
  const headers = secret ? { 'x-vercel-protection-bypass': secret } : {};
  const get = (path) => fetch(origin + path, { headers, redirect: 'manual' });
  const failures = [];
  const pass = (line) => console.log(`ok    ${line}`);
  const fail = (line) => {
    failures.push(line);
    console.log(`FAIL  ${line}`);
  };

  const sw = await get('/sw.js');
  const swType = sw.headers.get('content-type') ?? '';
  const swCache = sw.headers.get('cache-control');
  if (sw.status === 200 && /javascript/.test(swType)) pass(`/sw.js ${sw.status} ${swType}`);
  else fail(`/sw.js answered ${sw.status} ${swType}; the service worker is not deployed`);
  if (revalidates(swCache)) pass(`/sw.js Cache-Control: ${swCache}`);
  else fail(`/sw.js Cache-Control: ${swCache ?? '(none)'}; it must revalidate on every load`);

  let toolPage = page;
  if (!toolPage) {
    const sitemap = await get('/sitemap.xml');
    toolPage = sitemap.ok ? firstToolPath(await sitemap.text()) : null;
    if (!toolPage) fail('/sitemap.xml lists no tool page; pass one with --page');
  }

  for (const path of ['/', toolPage].filter(Boolean)) {
    const response = await get(path);
    const note = response.status === 200 ? offlineAnnotation(await response.text()) : null;
    if (response.status !== 200) fail(`${path} answered ${response.status}`);
    else if (!note) fail(`${path} has no offline annotation; the page is not from the final build`);
    else pass(`${path} 200, offline annotation lists ${note.assets.length} asset(s)`);
  }

  if (failures.length > 0) {
    console.error(`check-deploy: ${failures.length} check(s) failed for ${origin}`);
    process.exit(1);
  }
  console.log(`check-deploy: ${origin} serves the finished build`);
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  main().catch((error) => {
    console.error(error instanceof Error ? error.message : String(error));
    process.exit(1);
  });
}
