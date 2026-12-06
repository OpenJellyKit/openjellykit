#!/usr/bin/env node
/**
 * Maintainer tool. Downloads the licence files named in
 * third-party/engines.json, third-party/bundled.json and
 * third-party/standard-licenses.json from the exact upstream commits recorded
 * there, stores them in third-party/texts/ and writes
 * third-party/texts.lock.json (source URL, size and SHA-256 of each).
 *
 * Nothing else in the repository uses the network: the build, the tests and
 * the licence gate read the committed copies. Run this only after changing
 * those files, then review the diff.
 *
 * Usage: node scripts/licenses/fetch-upstream-texts.mjs
 */
import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import {
  listTexts,
  readBundled,
  readEngines,
  ROOT,
  sha256,
  storedTextPath,
  TEXTS_DIR,
  TEXTS_LOCK,
} from './engines.mjs';

const engines = readEngines();
// Only a text downloaded from a repository needs the commit to fetch it at.
const withoutCommit = [...Object.values(engines), ...Object.values(readBundled())]
  .flatMap((record) => record.components)
  .filter((component) => component.texts && !/^[0-9a-f]{40}$/.test(component.commit));
if (withoutCommit.length > 0) {
  console.error(
    `third-party records: no full commit id for ${withoutCommit.map((component) => component.id).join(', ')}`,
  );
  process.exit(1);
}

const texts = listTexts(engines);
const lock = {};
const failures = [];
const downloaded = new Map();

for (const text of texts) {
  const response = await fetch(text.url, { redirect: 'follow' });
  if (!response.ok) {
    failures.push(`${response.status} ${text.url}`);
    continue;
  }
  const bytes = Buffer.from(await response.arrayBuffer());
  downloaded.set(text.key, bytes);
  lock[text.key] = { url: text.url, bytes: bytes.length, sha256: sha256(bytes) };
  console.log(`ok  ${text.key} (${bytes.length} bytes)`);
}

if (failures.length > 0) {
  console.error(`\nCould not download:\n${failures.map((line) => `  ${line}`).join('\n')}`);
  console.error('Nothing was written. Correct the paths in the records under third-party/.');
  process.exit(1);
}

// Replace the whole directory so a text that is no longer named cannot linger.
rmSync(TEXTS_DIR, { recursive: true, force: true });
for (const [key, bytes] of downloaded) {
  const file = storedTextPath(key);
  mkdirSync(path.dirname(file), { recursive: true });
  writeFileSync(file, bytes);
}
const sorted = Object.fromEntries(
  Object.entries(lock).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)),
);
writeFileSync(TEXTS_LOCK, `${JSON.stringify(sorted, null, 2)}\n`);
console.log(
  `\n${texts.length} files in ${path.relative(ROOT, TEXTS_DIR)}; lock written to ${path.relative(ROOT, TEXTS_LOCK)}`,
);
