#!/usr/bin/env node
/**
 * Uploads the browser source maps to the error-reporting service, so that a
 * report's stack reads as source, then deletes them from out/ so they are
 * never served and never enter the offline lists. Runs between `next build`
 * and scripts/build-offline.mjs.
 *
 * Only when the build reports errors and SENTRY_AUTH_TOKEN, SENTRY_ORG and
 * SENTRY_PROJECT are all set (Vercel production): next.config.ts then turns
 * on `productionBrowserSourceMaps`. In every other build there are no maps
 * and this does nothing at all.
 *
 * Each script and its map are uploaded as files of the release the reports
 * carry (the git commit, `releaseOf`), named `~/<path>` so they match on any
 * host. A failed upload is reported and the build goes on: a deployment is
 * never held back by the reporting service, and the maps are deleted either
 * way.
 *
 * Usage: node scripts/upload-sourcemaps.mjs
 */
import { existsSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { releaseOf, sourceMapUpload } from './lib/error-reports.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

/** Every `.map` file under `dir`, as paths relative to `outDir`. */
export function findMaps(outDir, dir = path.join(outDir, '_next', 'static')) {
  const found = [];
  let entries;
  try {
    entries = readdirSync(dir, { withFileTypes: true });
  } catch {
    return found;
  }
  for (const entry of entries) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) found.push(...findMaps(outDir, full));
    else if (entry.name.endsWith('.map')) found.push(path.relative(outDir, full));
  }
  return found.sort();
}

async function send(fetchImpl, url, init, attempts = 3) {
  for (let attempt = 1; ; attempt += 1) {
    let response;
    try {
      response = await fetchImpl(url, init);
    } catch (error) {
      if (attempt >= attempts) throw error;
      continue;
    }
    // 409: the file is already there, from an earlier build of the same commit.
    if (response.ok || response.status === 409) return response;
    if (attempt >= attempts || (response.status < 500 && response.status !== 429)) {
      throw new Error(`${init.method} ${url}: ${response.status}`);
    }
  }
}

/**
 * Creates the release and uploads every map with the script it belongs to.
 * Returns how many files went up and what failed.
 */
export async function uploadSourceMaps({
  outDir,
  config,
  release,
  fetchImpl = fetch,
  concurrency = 8,
}) {
  const api = `${config.url}/api/0/organizations/${encodeURIComponent(config.org)}/releases/`;
  const auth = { Authorization: `Bearer ${config.token}` };
  await send(fetchImpl, api, {
    method: 'POST',
    headers: { ...auth, 'Content-Type': 'application/json' },
    body: JSON.stringify({ version: release, projects: [config.project] }),
  });

  const files = [];
  for (const map of findMaps(outDir)) {
    files.push(map);
    const script = map.slice(0, -'.map'.length);
    // A map whose script is missing still goes up alone.
    if (existsSync(path.join(outDir, script))) files.push(script);
  }

  const target = `${api}${encodeURIComponent(release)}/files/`;
  const failures = [];
  let uploaded = 0;
  const queue = [...files];
  await Promise.all(
    Array.from({ length: Math.min(concurrency, queue.length) }, async () => {
      while (queue.length > 0) {
        const file = queue.shift();
        const form = new FormData();
        form.set('name', `~/${file.split(path.sep).join('/')}`);
        form.set('file', new Blob([readFileSync(path.join(outDir, file))]), path.basename(file));
        try {
          await send(fetchImpl, target, { method: 'POST', headers: auth, body: form });
          uploaded += 1;
        } catch (error) {
          failures.push(`${file}: ${error instanceof Error ? error.message : String(error)}`);
        }
      }
    }),
  );
  return { uploaded, failures };
}

/** Deletes every map under out/_next/static. Returns how many there were. */
export function deleteMaps(outDir) {
  const maps = findMaps(outDir);
  for (const map of maps) rmSync(path.join(outDir, map));
  return maps.length;
}

async function main() {
  const config = sourceMapUpload(process.env);
  if (!config) return;
  const outDir = path.join(ROOT, 'out');
  const release = releaseOf(process.env, ROOT);
  try {
    if (!release) {
      console.warn('source maps: no release (git commit) known; not uploaded.');
      return;
    }
    const { uploaded, failures } = await uploadSourceMaps({ outDir, config, release });
    console.log(`source maps: ${uploaded} files uploaded for release ${release}.`);
    if (failures.length > 0) {
      console.warn(
        `source maps: ${failures.length} uploads failed:\n  ${failures.slice(0, 10).join('\n  ')}`,
      );
    }
  } catch (error) {
    console.warn(`source maps: not uploaded (${error instanceof Error ? error.message : error}).`);
  } finally {
    console.log(`source maps: ${deleteMaps(outDir)} removed from out/.`);
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  await main();
}
