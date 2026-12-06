#!/usr/bin/env node
/**
 * Maintainer tool. Requests every address outside the site that the
 * /licenses/ page and the SOURCE.txt files point at (repositories at exact
 * commits, build files, upstream licence files) and reports any that does not
 * answer with a success status.
 *
 * It uses the network, so it is not part of `pnpm check`. Run it after
 * changing third-party/engines.json, and from time to time: a repository can
 * be renamed or removed by its owner.
 *
 * Usage: node scripts/licenses/check-links.mjs [--packages]
 *   --packages   also check the home page recorded for every npm package
 */
import { readTextsLock } from './engines.mjs';
import { buildLicenseReport } from './report.mjs';

const { report, notices } = buildLicenseReport();
const links = new Map();
let skipped = 0;
const add = (url, where) => {
  if (!/^https?:\/\//.test(url)) return;
  // npmjs.com answers 403 to anything that is not a browser, so its package
  // pages cannot be checked from a script.
  if (url.startsWith('https://www.npmjs.com/')) {
    skipped += 1;
    return;
  }
  links.set(url, [...(links.get(url) ?? []), where]);
};

for (const engine of report.engines) {
  for (const pkg of engine.packages) {
    add(pkg.source.href, `${pkg.name}: source`);
    for (const file of pkg.build?.files ?? [])
      add(file.href, `${pkg.name}: build file ${file.label}`);
  }
  for (const component of engine.components) {
    if (component.source) add(component.source.href, `${engine.id}/${component.name}: source`);
  }
}
for (const [key, entry] of Object.entries(readTextsLock())) add(entry.url, `texts/${key}`);
if (process.argv.includes('--packages')) {
  for (const [fileName, text] of notices) {
    const source = text.match(/^Source: (\S+)$/m)?.[1];
    if (source) add(source, `notices/${fileName}`);
  }
}

async function status(url) {
  for (let attempt = 0; attempt < 3; attempt += 1) {
    try {
      const response = await fetch(url, { redirect: 'follow' });
      await response.arrayBuffer();
      // Hosts answer 429 when asked too quickly; wait and ask again.
      if (response.status !== 429) return response.status;
    } catch (error) {
      if (attempt === 2) return error.cause?.code ?? error.message;
    }
    await new Promise((resolve) => setTimeout(resolve, 5000 * (attempt + 1)));
  }
  return 429;
}

const failures = [];
const queue = [...links.keys()];
let done = 0;
async function worker() {
  for (let url = queue.shift(); url; url = queue.shift()) {
    const result = await status(url);
    done += 1;
    if (result !== 200) failures.push({ url, result });
    process.stdout.write(`\r${done}/${links.size} checked`);
  }
}
await Promise.all(Array.from({ length: 4 }, worker));
process.stdout.write('\n');

if (failures.length > 0) {
  for (const { url, result } of failures) {
    console.error(`${result}  ${url}\n      used by: ${links.get(url).join('; ')}`);
  }
  console.error(`\n${failures.length} of ${links.size} addresses did not resolve.`);
  process.exit(1);
}
console.log(
  `All ${links.size} addresses resolve.${skipped ? ` Not checked: ${skipped} npmjs.com package pages.` : ''}`,
);
