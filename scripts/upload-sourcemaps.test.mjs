import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { deleteMaps, findMaps, uploadSourceMaps } from './upload-sourcemaps.mjs';

const CONFIG = {
  token: 'secret-token',
  org: 'my-org',
  project: 'site',
  url: 'https://us.sentry.io',
};
const RELEASE = '0123456789abcdef0123456789abcdef01234567';
const dirs = [];

/** A miniature out/ with two chunks and their maps, a stylesheet map and a vendor map. */
function fixture() {
  const out = mkdtempSync(path.join(tmpdir(), 'maps-'));
  dirs.push(out);
  const chunks = path.join(out, '_next', 'static', 'chunks');
  mkdirSync(chunks, { recursive: true });
  mkdirSync(path.join(out, '_next', 'static', 'css'), { recursive: true });
  mkdirSync(path.join(out, 'vendor'), { recursive: true });
  writeFileSync(path.join(chunks, 'a.js'), 'a()\n//# sourceMappingURL=a.js.map');
  writeFileSync(path.join(chunks, 'a.js.map'), '{"version":3}');
  writeFileSync(path.join(chunks, 'b.js'), 'b()');
  writeFileSync(path.join(chunks, 'b.js.map'), '{"version":3}');
  writeFileSync(path.join(out, '_next', 'static', 'css', 'c.css.map'), '{"version":3}');
  writeFileSync(path.join(out, 'vendor', 'engine.js.map'), '{"version":3}');
  return out;
}

/** A stand-in for the API that records every call and answers as told. */
function api(answer = () => 201) {
  const calls = [];
  const fetchImpl = async (url, init) => {
    const call = { url, method: init.method, headers: init.headers, body: init.body };
    calls.push(call);
    return new Response(null, { status: answer(call, calls.length) });
  };
  return { calls, fetchImpl };
}

afterEach(() => {
  for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true });
});

describe('findMaps and deleteMaps', () => {
  it('find and delete the maps under _next/static, and only those', () => {
    const out = fixture();
    expect(findMaps(out)).toEqual([
      path.join('_next', 'static', 'chunks', 'a.js.map'),
      path.join('_next', 'static', 'chunks', 'b.js.map'),
      path.join('_next', 'static', 'css', 'c.css.map'),
    ]);
    expect(deleteMaps(out)).toBe(3);
    expect(findMaps(out)).toEqual([]);
    expect(existsSync(path.join(out, '_next', 'static', 'chunks', 'a.js'))).toBe(true);
    expect(existsSync(path.join(out, 'vendor', 'engine.js.map'))).toBe(true);
  });

  it('find nothing in a build without maps', () => {
    expect(findMaps(path.join(tmpdir(), 'no-such-out'))).toEqual([]);
  });
});

describe('uploadSourceMaps', () => {
  it('creates the release, then uploads each map with its script under ~/', async () => {
    const out = fixture();
    const { calls, fetchImpl } = api();
    const result = await uploadSourceMaps({
      outDir: out,
      config: CONFIG,
      release: RELEASE,
      fetchImpl,
    });
    expect(result).toEqual({ uploaded: 5, failures: [] });

    expect(calls[0].url).toBe('https://us.sentry.io/api/0/organizations/my-org/releases/');
    expect(JSON.parse(calls[0].body)).toEqual({ version: RELEASE, projects: ['site'] });
    for (const call of calls) expect(call.headers.Authorization).toBe('Bearer secret-token');

    const uploads = calls.slice(1);
    for (const call of uploads) {
      expect(call.url).toBe(
        `https://us.sentry.io/api/0/organizations/my-org/releases/${RELEASE}/files/`,
      );
    }
    expect(uploads.map((call) => call.body.get('name')).sort()).toEqual([
      '~/_next/static/chunks/a.js',
      '~/_next/static/chunks/a.js.map',
      '~/_next/static/chunks/b.js',
      '~/_next/static/chunks/b.js.map',
      '~/_next/static/css/c.css.map',
    ]);
  });

  it('accepts files already there, retries what the server could not take, and reports the rest', async () => {
    const out = fixture();
    let flaky = 0;
    const { fetchImpl } = api((call) => {
      const name = call.body instanceof FormData ? call.body.get('name') : '';
      if (name.endsWith('a.js')) return 409;
      if (name.endsWith('a.js.map')) return (flaky += 1) === 1 ? 503 : 201;
      if (name.endsWith('b.js.map')) return 400;
      return 201;
    });
    const result = await uploadSourceMaps({
      outDir: out,
      config: CONFIG,
      release: RELEASE,
      fetchImpl,
    });
    expect(result.uploaded).toBe(4);
    expect(result.failures).toHaveLength(1);
    expect(result.failures[0]).toMatch(/b\.js\.map: POST .*: 400/);
  });

  it('stops before uploading anything when the release cannot be created', async () => {
    const out = fixture();
    const { calls, fetchImpl } = api(() => 401);
    await expect(
      uploadSourceMaps({ outDir: out, config: CONFIG, release: RELEASE, fetchImpl }),
    ).rejects.toThrow(/401/);
    expect(calls).toHaveLength(1);
  });
});
