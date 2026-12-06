import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const PUBLIC_DIR = path.join(ROOT, 'public');
const INDEXNOW_ENDPOINT = 'https://api.indexnow.org/indexnow';
const BATCH_SIZE = 10_000;

function parseArgs(argv) {
  let site = process.env.NEXT_PUBLIC_SITE_URL ?? '';
  let dryRun = false;

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--dry-run') {
      dryRun = true;
    } else if (arg === '--site' && argv[i + 1]) {
      site = argv[i + 1];
      i += 1;
    } else if (arg.startsWith('--site=')) {
      site = arg.slice('--site='.length);
    } else if (arg === '--help' || arg === '-h') {
      console.log('Usage: node scripts/indexnow.mjs --site <https://example.org> [--dry-run]');
      process.exit(0);
    }
  }

  return { site: site.trim().replace(/\/+$/, ''), dryRun };
}

function findIndexNowKey() {
  const candidates = readdirSync(PUBLIC_DIR).filter((name) => /^[0-9a-f]{32}\.txt$/i.test(name));
  if (candidates.length !== 1) {
    throw new Error(
      `Expected exactly one 32-hex-char IndexNow key file in public/, found ${candidates.length}.`,
    );
  }
  const fileName = candidates[0];
  const expectedKey = fileName.slice(0, -4);
  const content = readFileSync(path.join(PUBLIC_DIR, fileName), 'utf8').trim();
  if (content !== expectedKey) {
    throw new Error(`Key file public/${fileName} contents do not match its filename.`);
  }
  return expectedKey;
}

function extractUrlsFromSitemap(xml, expectedHost) {
  const urls = [];
  const pattern = /<loc>([^<]+)<\/loc>/g;
  for (const match of xml.matchAll(pattern)) {
    const raw = match[1]?.trim();
    if (!raw) continue;
    const parsed = new URL(raw);
    if (parsed.host !== expectedHost) {
      throw new Error(`Sitemap URL ${raw} does not match target host ${expectedHost}.`);
    }
    urls.push(parsed.toString());
  }
  return [...new Set(urls)];
}

async function main() {
  const { site, dryRun } = parseArgs(process.argv.slice(2));
  if (!site) {
    throw new Error(
      'Missing site URL. Pass --site https://example.org or set NEXT_PUBLIC_SITE_URL.',
    );
  }

  const baseUrl = new URL(site);
  if (baseUrl.protocol !== 'https:' && baseUrl.protocol !== 'http:') {
    throw new Error(`Invalid site URL: ${site}`);
  }

  const key = findIndexNowKey();
  const keyLocation = `${baseUrl.origin}/${key}.txt`;
  const sitemapUrl = `${baseUrl.origin}/sitemap.xml`;

  const keyRes = await fetch(keyLocation);
  if (!keyRes.ok) {
    throw new Error(`Key file check failed (${keyRes.status}) at ${keyLocation}`);
  }
  const liveKey = (await keyRes.text()).trim();
  if (liveKey !== key) {
    throw new Error(`Live key at ${keyLocation} does not match public/${key}.txt`);
  }

  const sitemapRes = await fetch(sitemapUrl);
  if (!sitemapRes.ok) {
    throw new Error(`Failed to fetch sitemap (${sitemapRes.status}) from ${sitemapUrl}`);
  }
  const urlList = extractUrlsFromSitemap(await sitemapRes.text(), baseUrl.host);
  if (urlList.length === 0) {
    throw new Error(`No URLs found in ${sitemapUrl}`);
  }

  console.log(`indexnow: verified key at ${keyLocation}`);
  console.log(`indexnow: found ${urlList.length} URL(s) in ${sitemapUrl}`);

  if (dryRun) {
    console.log(JSON.stringify({ host: baseUrl.host, key, keyLocation, urlList }, null, 2));
    return;
  }

  for (let i = 0; i < urlList.length; i += BATCH_SIZE) {
    const batch = urlList.slice(i, i + BATCH_SIZE);
    const response = await fetch(INDEXNOW_ENDPOINT, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json; charset=utf-8' },
      body: JSON.stringify({
        host: baseUrl.host,
        key,
        keyLocation,
        urlList: batch,
      }),
    });
    if (!response.ok) {
      const body = await response.text();
      throw new Error(`IndexNow submission failed (${response.status}): ${body}`);
    }
    console.log(
      `indexnow: submitted ${batch.length} URL(s) to ${INDEXNOW_ENDPOINT} (HTTP ${response.status})`,
    );
  }
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : String(error));
  process.exit(1);
});
