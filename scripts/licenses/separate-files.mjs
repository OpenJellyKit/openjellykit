#!/usr/bin/env node
/**
 * The build's half of the separate-file policy for the LGPL (SEPARATE_FILE in
 * policy.mjs): an LGPL library ships as its own unmodified file under
 * /vendor/ and nowhere else. This runs after `next build` and fails the build
 * when any of such a library's code turns up in the rest of the export: the
 * site's chunks, its pages, anything a bundler emitted.
 *
 * A copy is looked for in the forms a bundler would leave it in:
 *
 *   bytes   a run of the file's own bytes (the file emitted as an asset, or
 *           a script copied unchanged into a chunk);
 *   base64  the same run in base64, as a script that inlines its WebAssembly
 *           carries it (the npm scripts of both packages do);
 *   text    a string the library's script prints, which survives minifying
 *           (`bundleMarkers` in the exception).
 *
 * The other half, that no code under src/ imports such a package, is a test
 * (scripts/licenses/licenses.test.mjs, "imports in src/").
 *
 * Usage: node scripts/licenses/separate-files.mjs [--dir out]
 */
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import * as defaultPolicy from './policy.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');

/** Folder of the export the separate files are served from, and so not searched. */
const VENDOR = 'vendor';
/** Runs of this many bytes are sampled; a multiple of 3, so each has an exact base64 form. */
const SAMPLE_BYTES = 60;
const SAMPLES_PER_FILE = 8;

/**
 * The needles that betray a copy of one served file: runs of its bytes spread
 * over its middle (its first bytes are a header any file of its kind has), each
 * raw and in base64. Every run starts at a multiple of 3 from the start of the
 * file, so it reads the same in a base64 encoding of the whole file.
 */
export function signaturesOf(bytes) {
  if (bytes.length < SAMPLE_BYTES * 4) return [];
  const needles = [];
  const first = Math.floor(bytes.length * 0.1);
  const span = Math.floor(bytes.length * 0.8) - SAMPLE_BYTES;
  for (let index = 0; index < SAMPLES_PER_FILE; index += 1) {
    let start = first + Math.floor((span * index) / (SAMPLES_PER_FILE - 1));
    start -= start % 3;
    const run = Buffer.from(bytes.subarray(start, start + SAMPLE_BYTES));
    // A run of one repeated byte (padding, a zeroed table) proves nothing.
    if (run.every((byte) => byte === run[0])) continue;
    needles.push({ kind: 'bytes', at: start, needle: run });
    needles.push({ kind: 'base64', at: start, needle: Buffer.from(run.toString('base64')) });
  }
  return needles;
}

/** Every file under `dir`, relative to it with forward slashes, the vendor folder left out. */
function listExport(dir, prefix = '') {
  const files = [];
  for (const entry of readdirSync(path.join(dir, prefix), { withFileTypes: true })) {
    const relative = prefix ? `${prefix}/${entry.name}` : entry.name;
    if (entry.isDirectory()) {
      if (relative !== VENDOR) files.push(...listExport(dir, relative));
    } else if (entry.isFile()) {
      files.push(relative);
    }
  }
  return files;
}

/**
 * Searches the export in `outDir` for the code of every library the policy
 * allows only as a separate file. Returns problems as sentences, empty when
 * the rule holds.
 */
export function checkSeparateFiles(outDir, policy = defaultPolicy) {
  const rule = policy.SEPARATE_FILE;
  const libraries = policy.COPYLEFT_EXCEPTIONS.filter((item) => item.form === rule.form);
  const problems = [];
  const searches = [];
  for (const library of libraries) {
    for (const file of library.files) {
      const served = path.join(outDir, ...file.split('/'));
      if (!existsSync(served)) {
        problems.push(`${library.name}: /${file} is not in the export, so it is not served.`);
        continue;
      }
      const bytes = readFileSync(served);
      const needles = signaturesOf(bytes);
      if (needles.length === 0) {
        problems.push(`${library.name}: /${file} is too small to recognise a copy of it.`);
      }
      for (const needle of needles) searches.push({ library, file, ...needle });
    }
    for (const marker of library.bundleMarkers ?? []) {
      searches.push({ library, file: 'its script', kind: 'text', needle: Buffer.from(marker) });
    }
  }

  for (const relative of listExport(outDir)) {
    const content = readFileSync(path.join(outDir, ...relative.split('/')));
    const found = new Map();
    for (const search of searches) {
      if (found.has(search.library.name)) continue;
      if (content.includes(search.needle)) found.set(search.library.name, search);
    }
    for (const search of found.values()) {
      const what =
        search.kind === 'text'
          ? `the text "${search.needle.toString()}" from ${search.file}`
          : `${SAMPLE_BYTES} bytes of /${search.file} (from byte ${search.at})${search.kind === 'base64' ? ' in base64' : ''}`;
      problems.push(
        `${search.library.name} (${search.library.license}) is inside /${relative}: it holds ${what}. ` +
          `Project policy allows it only as its own unmodified file under /${search.library.served}, loaded by URL. ` +
          `Find what imports ${search.library.within ?? search.library.name} and load the engine through its helper in src/lib/vendor/ instead.`,
      );
    }
  }
  return problems;
}

function main() {
  const args = process.argv.slice(2);
  const dirIndex = args.indexOf('--dir');
  const outDir = path.resolve(ROOT, dirIndex >= 0 ? args[dirIndex + 1] : 'out');
  const problems = checkSeparateFiles(outDir);
  if (problems.length > 0) {
    console.error(
      `Licence rule for the LGPL: ${problems.length} problem${problems.length === 1 ? '' : 's'} in the build.\n\n${problems.map((line) => `  - ${line}`).join('\n')}\n\nThe rule: SEPARATE_FILE in scripts/licenses/policy.mjs; docs/DEPENDENCIES.md, "Copyleft exceptions".`,
    );
    process.exit(1);
  }
  const names = defaultPolicy.COPYLEFT_EXCEPTIONS.filter(
    (item) => item.form === defaultPolicy.SEPARATE_FILE.form,
  ).map((item) => item.name);
  if (!args.includes('--quiet')) {
    console.log(
      `licences: ${names.join(', ')} served only as separate files; no copy in the build`,
    );
  }
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) main();
