#!/usr/bin/env node
/**
 * Serves the static export in out/ as plain files, applying the response
 * headers declared in vercel.json. This is what the Playwright suite runs
 * against, so the e2e tests prove two things at once: the export works with
 * no Next.js server, and the production security headers do not break it.
 *
 * Usage: node scripts/serve.mjs [--port 4173] [--dir out]
 *
 * Tests that need a server of their own (to change a file between requests,
 * or to take the site away) import `createStaticServer` instead.
 */
import { createReadStream, existsSync, readFileSync, statSync } from 'node:fs';
import { createServer } from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.map': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
  '.txt': 'text/plain; charset=utf-8',
  '.xml': 'application/xml; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.avif': 'image/avif',
  '.gif': 'image/gif',
  '.ico': 'image/x-icon',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.ttf': 'font/ttf',
  '.otf': 'font/otf',
  '.wasm': 'application/wasm',
  '.gz': 'application/gzip',
  '.pfb': 'application/octet-stream',
  '.bcmap': 'application/octet-stream',
  '.icc': 'application/vnd.iccprofile',
};

/** vercel.json header rules, with each `source` compiled to a RegExp. */
export function loadHeaderRules() {
  return JSON.parse(readFileSync(path.join(ROOT, 'vercel.json'), 'utf8')).headers.map((rule) => ({
    // Sources here only use literal paths and the `(.*)` wildcard.
    pattern: new RegExp(
      `^${rule.source
        .split('(.*)')
        .map((part) => part.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'))
        .join('(.*)')}$`,
    ),
    headers: rule.headers,
  }));
}

/**
 * Computes the localhost response headers for `pathname` from `rules`, memoised per pathname
 * with a bounded cache so long-running test servers do not re-run every rule regex per request.
 */
export function createHeaderResolver(rules = loadHeaderRules(), { maxEntries = 4096 } = {}) {
  const cache = new Map();
  return function headersFor(pathname) {
    const cached = cache.get(pathname);
    if (cached) return cached;
    const headers = {};
    for (const rule of rules) {
      if (!rule.pattern.test(pathname)) continue;
      for (const header of rule.headers) headers[header.key] = header.value;
    }
    // Plain http on localhost: HSTS and https upgrades would only get in the way.
    delete headers['Strict-Transport-Security'];
    if (headers['Content-Security-Policy']) {
      headers['Content-Security-Policy'] = headers['Content-Security-Policy'].replace(
        /;\s*upgrade-insecure-requests/,
        '',
      );
    }
    Object.freeze(headers);
    if (maxEntries > 0) {
      if (cache.size >= maxEntries) cache.delete(cache.keys().next().value);
      cache.set(pathname, headers);
    }
    return headers;
  };
}

const DEFAULT_STATIC_CACHE_BYTES = 128 << 20; // 128 MiB cap for immutable /_next/static/ assets

/**
 * A static file server for `dir` with the production headers.
 *
 * `rewrite(pathname, body)` may return different bytes for a file, which lets
 * a test stand in for "a new deployment" without building twice. Returning
 * undefined serves the file as it is. When `rewrite` is omitted, content-hashed
 * files under `/_next/static/` are cached in memory up to `maxCacheBytes` (LRU).
 */
export function createStaticServer({
  dir,
  rewrite,
  maxCacheBytes = DEFAULT_STATIC_CACHE_BYTES,
} = {}) {
  const root = path.resolve(ROOT, dir ?? 'out');
  const staticRoot = path.join(root, '_next', 'static') + path.sep;
  const headersFor = createHeaderResolver();
  const cacheStatic = !rewrite && maxCacheBytes > 0;
  const staticCache = new Map();
  let cachedBytes = 0;

  function getStatic(pathname) {
    const entry = staticCache.get(pathname);
    if (!entry) return null;
    // Touch for LRU order.
    staticCache.delete(pathname);
    staticCache.set(pathname, entry);
    return entry;
  }

  function putStatic(pathname, entry) {
    if (entry.body.length > maxCacheBytes) return;
    while (cachedBytes + entry.body.length > maxCacheBytes && staticCache.size > 0) {
      const oldestKey = staticCache.keys().next().value;
      const oldest = staticCache.get(oldestKey);
      staticCache.delete(oldestKey);
      cachedBytes -= oldest.body.length;
    }
    staticCache.set(pathname, entry);
    cachedBytes += entry.body.length;
  }

  function resolveFile(pathname) {
    let decoded;
    try {
      decoded = decodeURIComponent(pathname);
    } catch {
      // An escape that is not UTF-8 ("/%E0%A4%A"): the address names no file.
      return { status: 400 };
    }
    const safe = path.normalize(decoded).replace(/^(\.\.[/\\])+/, '');
    const target = path.join(root, safe);
    if (target !== root && !target.startsWith(root + path.sep)) return { status: 403 };
    const stat = statSync(target, { throwIfNoEntry: false });
    if (stat) {
      if (stat.isFile()) return { status: 200, file: target, size: stat.size };
      if (stat.isDirectory()) {
        const index = path.join(target, 'index.html');
        const indexStat = statSync(index, { throwIfNoEntry: false });
        if (indexStat?.isFile()) {
          // Mirror the host: directory URLs are canonical with a trailing slash.
          return pathname.endsWith('/')
            ? { status: 200, file: index, size: indexStat.size }
            : { status: 308 };
        }
      }
    }
    const notFound = path.join(root, '404.html');
    const notFoundStat = statSync(notFound, { throwIfNoEntry: false });
    return notFoundStat?.isFile()
      ? { status: 404, file: notFound, size: notFoundStat.size }
      : { status: 404 };
  }

  const MESSAGES = { 400: 'Bad request', 403: 'Forbidden', 404: 'Not found' };

  function respond(request, response) {
    const url = new URL(request.url ?? '/', `http://${request.headers.host ?? 'localhost'}`);
    const headers = headersFor(url.pathname);

    if (cacheStatic && url.pathname.startsWith('/_next/static/')) {
      const hit = getStatic(url.pathname);
      if (hit) {
        response.writeHead(200, {
          ...headers,
          'Content-Type': hit.type,
          'Content-Length': hit.body.length,
        });
        response.end(request.method === 'HEAD' ? undefined : hit.body);
        return;
      }
    }

    const result = resolveFile(url.pathname);

    if (result.status === 308) {
      response.writeHead(308, { ...headers, Location: `${url.pathname}/${url.search}` });
      response.end();
      return;
    }
    if (!result.file) {
      response.writeHead(result.status, {
        ...headers,
        'Content-Type': 'text/plain; charset=utf-8',
      });
      response.end(
        request.method === 'HEAD' ? undefined : (MESSAGES[result.status] ?? 'Not found'),
      );
      return;
    }

    const type = MIME[path.extname(result.file).toLowerCase()] ?? 'application/octet-stream';
    if (rewrite) {
      const replaced = rewrite(url.pathname, () => readFileSync(result.file));
      if (replaced !== undefined) {
        const body = Buffer.from(replaced);
        response.writeHead(result.status, {
          ...headers,
          'Content-Type': type,
          'Content-Length': body.length,
        });
        response.end(request.method === 'HEAD' ? undefined : body);
        return;
      }
    } else if (
      cacheStatic &&
      result.status === 200 &&
      url.pathname.startsWith('/_next/static/') &&
      result.file.startsWith(staticRoot)
    ) {
      const body = readFileSync(result.file);
      putStatic(url.pathname, { type, body });
      response.writeHead(200, {
        ...headers,
        'Content-Type': type,
        'Content-Length': body.length,
      });
      response.end(request.method === 'HEAD' ? undefined : body);
      return;
    }

    response.writeHead(result.status, {
      ...headers,
      'Content-Type': type,
      'Content-Length': result.size,
    });
    if (request.method === 'HEAD') {
      response.end();
      return;
    }
    createReadStream(result.file).pipe(response);
  }

  // One bad request must not take the server, and the rest of a test run, down with it.
  return createServer((request, response) => {
    try {
      respond(request, response);
    } catch (error) {
      console.error(`serve: ${request.url}: ${error.message}`);
      if (!response.headersSent) {
        response.writeHead(500, { 'Content-Type': 'text/plain; charset=utf-8' });
      }
      response.end();
    }
  });
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);

if (isMain) {
  const option = (name, fallback) => {
    const index = process.argv.indexOf(`--${name}`);
    return index > -1 && process.argv[index + 1] ? process.argv[index + 1] : fallback;
  };
  const port = Number(option('port', process.env.PORT ?? '4173'));
  const dir = path.resolve(ROOT, option('dir', 'out'));

  if (!existsSync(path.join(dir, 'index.html'))) {
    console.error(
      `serve: ${path.relative(ROOT, dir)}/index.html not found. Run "pnpm build" first.`,
    );
    process.exit(1);
  }

  // Another checkout on the same machine may hold the port. Say so plainly:
  // a second server must never quietly stand in for this one. Binding the
  // unspecified address does not find out: on macOS it succeeds beside a
  // server on 127.0.0.1, which then still answers http://127.0.0.1:<port>.
  // So each loopback address that "localhost" can mean is bound on its own,
  // and either being taken is an error.
  const listen = (host) =>
    new Promise((resolve, reject) => {
      const server = createStaticServer({ dir });
      server.once('error', reject);
      server.listen(port, host, () => resolve(server));
    });
  try {
    await listen('127.0.0.1');
    try {
      await listen('::1');
    } catch (error) {
      // A machine without IPv6 has no ::1 to bind, and nothing else can hold it.
      if (error.code !== 'EADDRNOTAVAIL' && error.code !== 'EAFNOSUPPORT') throw error;
    }
  } catch (error) {
    console.error(
      error.code === 'EADDRINUSE'
        ? `serve: port ${port} is already in use, perhaps by another checkout. Pass --port <number> to use a different one.`
        : `serve: ${error.message}`,
    );
    process.exit(1);
  }
  console.log(`serve: ${path.relative(ROOT, dir) || '.'} at http://localhost:${port}`);
}
