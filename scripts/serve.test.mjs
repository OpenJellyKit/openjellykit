import { mkdirSync, mkdtempSync, rmSync, unlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import { createHeaderResolver, createStaticServer, loadHeaderRules } from './serve.mjs';

async function startServer(options) {
  const server = createStaticServer(options);
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();
  return {
    baseUrl: `http://127.0.0.1:${port}`,
    close: () =>
      new Promise((resolve, reject) => server.close((err) => (err ? reject(err) : resolve()))),
  };
}

describe('createHeaderResolver', () => {
  it('matches uncached header computation across route classes and caches frozen results', () => {
    const rules = loadHeaderRules();
    const cached = createHeaderResolver(rules);
    const uncached = createHeaderResolver(rules, { maxEntries: 0 });
    const paths = [
      '/',
      '/sw.js',
      '/_next/static/chunks/main.js',
      '/vendor/pdfjs/pdf.mjs',
      '/code/base64/',
      '/does-not-exist',
    ];
    for (const pathname of paths) {
      const expected = uncached(pathname);
      const first = cached(pathname);
      const second = cached(pathname);
      expect(first).toEqual(expected);
      expect(second).toBe(first);
      expect(Object.isFrozen(first)).toBe(true);
      expect(first['Strict-Transport-Security']).toBeUndefined();
      expect(first['Content-Security-Policy'] ?? '').not.toContain('upgrade-insecure-requests');
    }
  });

  it('bounds the memoisation table to maxEntries', () => {
    const rules = loadHeaderRules();
    const cached = createHeaderResolver(rules, { maxEntries: 2 });
    const a1 = cached('/a/');
    cached('/b/');
    cached('/c/'); // evicts /a/
    const a2 = cached('/a/');
    expect(a2).toEqual(a1);
    expect(a2).not.toBe(a1);
  });
});

describe('createStaticServer', () => {
  const scratch = mkdtempSync(path.join(tmpdir(), 'serve-test-'));
  afterAll(() => rmSync(scratch, { recursive: true, force: true }));

  function makeSite(name) {
    const dir = path.join(scratch, name);
    mkdirSync(path.join(dir, '_next', 'static', 'chunks'), { recursive: true });
    mkdirSync(path.join(dir, 'sub'), { recursive: true });
    writeFileSync(path.join(dir, 'index.html'), '<!doctype html><h1>Home</h1>');
    writeFileSync(path.join(dir, 'sub', 'index.html'), '<!doctype html><h1>Sub</h1>');
    writeFileSync(path.join(dir, '404.html'), '<!doctype html><h1>Missing</h1>');
    writeFileSync(path.join(dir, 'sw.js'), 'self.version = 1;');
    writeFileSync(path.join(dir, '_next', 'static', 'chunks', 'a.js'), 'AAAAAA');
    writeFileSync(path.join(dir, '_next', 'static', 'chunks', 'b.js'), 'BBBBBB');
    writeFileSync(path.join(dir, '_next', 'static', 'chunks', 'c.js'), 'CCCCCC');
    return dir;
  }

  it('serves static files, HEAD, 308 trailing-slash redirects, 404, and 400 identically', async () => {
    const dir = makeSite('basic');
    const server = await startServer({ dir });
    try {
      const home = await fetch(`${server.baseUrl}/`);
      expect(home.status).toBe(200);
      expect(home.headers.get('content-type')).toBe('text/html; charset=utf-8');
      expect(home.headers.get('x-content-type-options')).toBe('nosniff');
      const homeText = await home.text();
      expect(homeText).toBe('<!doctype html><h1>Home</h1>');
      expect(Number(home.headers.get('content-length'))).toBe(Buffer.byteLength(homeText));

      const head = await fetch(`${server.baseUrl}/`, { method: 'HEAD' });
      expect(head.status).toBe(200);
      expect(Number(head.headers.get('content-length'))).toBe(Buffer.byteLength(homeText));
      expect(await head.text()).toBe('');

      const redirect = await fetch(`${server.baseUrl}/sub?q=1`, { redirect: 'manual' });
      expect(redirect.status).toBe(308);
      expect(redirect.headers.get('location')).toBe('/sub/?q=1');

      const notFound = await fetch(`${server.baseUrl}/nope`);
      expect(notFound.status).toBe(404);
      expect(await notFound.text()).toBe('<!doctype html><h1>Missing</h1>');

      unlinkSync(path.join(dir, '404.html'));
      const plain404 = await fetch(`${server.baseUrl}/nope`);
      expect(plain404.status).toBe(404);
      expect(plain404.headers.get('content-type')).toBe('text/plain; charset=utf-8');
      expect(await plain404.text()).toBe('Not found');

      const bad = await fetch(`${server.baseUrl}/%E0%A4%A`);
      expect(bad.status).toBe(400);
      expect(await bad.text()).toBe('Bad request');
    } finally {
      await server.close();
    }
  });

  it('caches /_next/static/ assets in memory with LRU eviction while reading other files fresh', async () => {
    const dir = makeSite('lru');
    // 12 bytes fits two 6-byte chunks, so adding a third evicts the least-recently-used one.
    const server = await startServer({ dir, maxCacheBytes: 12 });
    try {
      expect(await (await fetch(`${server.baseUrl}/_next/static/chunks/a.js`)).text()).toBe(
        'AAAAAA',
      );
      expect(await (await fetch(`${server.baseUrl}/_next/static/chunks/b.js`)).text()).toBe(
        'BBBBBB',
      );
      // Touch a.js so b.js becomes least-recently-used; also confirm HEAD works on cache hits.
      const hitHead = await fetch(`${server.baseUrl}/_next/static/chunks/a.js`, { method: 'HEAD' });
      expect(hitHead.status).toBe(200);
      expect(hitHead.headers.get('content-length')).toBe('6');
      expect(await hitHead.text()).toBe('');

      // Load c.js -> evicts b.js, keeps a.js and c.js.
      expect(await (await fetch(`${server.baseUrl}/_next/static/chunks/c.js`)).text()).toBe(
        'CCCCCC',
      );

      // Mutate all three chunks and sw.js on disk.
      writeFileSync(path.join(dir, '_next', 'static', 'chunks', 'a.js'), 'a-disk');
      writeFileSync(path.join(dir, '_next', 'static', 'chunks', 'b.js'), 'b-disk');
      writeFileSync(path.join(dir, '_next', 'static', 'chunks', 'c.js'), 'c-disk');
      writeFileSync(path.join(dir, 'sw.js'), 'self.version = 2;');

      // a.js and c.js are served from the in-memory cache; b.js was evicted so it reads from disk.
      expect(await (await fetch(`${server.baseUrl}/_next/static/chunks/a.js`)).text()).toBe(
        'AAAAAA',
      );
      expect(await (await fetch(`${server.baseUrl}/_next/static/chunks/c.js`)).text()).toBe(
        'CCCCCC',
      );
      expect(await (await fetch(`${server.baseUrl}/_next/static/chunks/b.js`)).text()).toBe(
        'b-disk',
      );

      // Non-immutable files outside /_next/static/ are never cached in memory.
      expect(await (await fetch(`${server.baseUrl}/sw.js`)).text()).toBe('self.version = 2;');
    } finally {
      await server.close();
    }
  });

  it('bypasses /_next/static/ body caching completely when rewrite is provided', async () => {
    const dir = makeSite('rewrite');
    let version = 1;
    const server = await startServer({
      dir,
      rewrite(pathname, read) {
        if (pathname === '/_next/static/chunks/a.js') {
          return version === 1 ? `${read().toString('utf8')}-v1` : undefined;
        }
        return undefined;
      },
    });
    try {
      expect(await (await fetch(`${server.baseUrl}/_next/static/chunks/a.js`)).text()).toBe(
        'AAAAAA-v1',
      );
      version = 2;
      writeFileSync(path.join(dir, '_next', 'static', 'chunks', 'a.js'), 'a-updated');
      expect(await (await fetch(`${server.baseUrl}/_next/static/chunks/a.js`)).text()).toBe(
        'a-updated',
      );
      // Even untouched /_next/static/ files bypass caching when rewrite is set.
      expect(await (await fetch(`${server.baseUrl}/_next/static/chunks/b.js`)).text()).toBe(
        'BBBBBB',
      );
      writeFileSync(path.join(dir, '_next', 'static', 'chunks', 'b.js'), 'b-updated');
      expect(await (await fetch(`${server.baseUrl}/_next/static/chunks/b.js`)).text()).toBe(
        'b-updated',
      );
    } finally {
      await server.close();
    }
  });
});
