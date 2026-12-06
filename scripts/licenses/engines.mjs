/**
 * The engines the site serves from public/vendor/ are compiled programs with
 * other libraries linked into them. Their npm packages carry little or none of
 * that information, so it is recorded by hand in third-party/engines.json and
 * the licence files are kept, verbatim, in third-party/texts/.
 *
 * third-party/standard-licenses.json names the standard licence texts kept for
 * packages that publish no licence file of their own.
 *
 * third-party/bundled.json records the copies of other projects that a
 * package carries inside it and that reach the browser (Next.js's own React,
 * its Node polyfills, its legacy-browser polyfills).
 *
 * This module only reads those records. third-party/README.md explains how they
 * are maintained.
 */
import { createHash } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
export const THIRD_PARTY_DIR = path.join(ROOT, 'third-party');
export const TEXTS_DIR = path.join(THIRD_PARTY_DIR, 'texts');
export const TEXTS_LOCK = path.join(THIRD_PARTY_DIR, 'texts.lock.json');
/** Folder under third-party/texts/ that holds the standard licence texts. */
export const STANDARD = '_standard';

export function sha256(data) {
  return createHash('sha256').update(data).digest('hex');
}

function readJson(file) {
  return JSON.parse(readFileSync(file, 'utf8'));
}

export function readEngines() {
  return readJson(path.join(THIRD_PARTY_DIR, 'engines.json'));
}

/** third-party/bundled.json: per carrying package, the copies inside it that ship. */
export function readBundled() {
  return readJson(path.join(THIRD_PARTY_DIR, 'bundled.json'));
}

export function readStandardLicenses() {
  return readJson(path.join(THIRD_PARTY_DIR, 'standard-licenses.json'));
}

export function readTextsLock() {
  return existsSync(TEXTS_LOCK) ? readJson(TEXTS_LOCK) : {};
}

/**
 * Static hosts pick a content type from the extension, and a licence file
 * called COPYING would be offered as a download instead of shown. Every stored
 * text therefore ends in ".txt".
 */
export function textFileName(upstreamPath) {
  const base = upstreamPath.split('/').pop() ?? upstreamPath;
  return /\.txt$/i.test(base) ? `${base.slice(0, -4)}.txt` : `${base}.txt`;
}

/** Normalises a `texts` entry, which is a path or `{ path, as }`. */
export function textEntry(entry) {
  if (typeof entry === 'string') return { path: entry, file: textFileName(entry) };
  return { path: entry.path, file: entry.as };
}

function repositoryPath(repository) {
  return new URL(repository).pathname.replace(/^\/|\/$|\.git$/g, '');
}

/** URL of one file at one exact commit, on the hosts the engines use. */
export function rawUrl(repository, commit, filePath) {
  const host = new URL(repository).hostname;
  if (host === 'github.com') {
    return `https://raw.githubusercontent.com/${repositoryPath(repository)}/${commit}/${filePath}`;
  }
  if (host === 'gitlab.com') {
    return `https://gitlab.com/${repositoryPath(repository)}/-/raw/${commit}/${filePath}`;
  }
  throw new Error(`No raw-file URL scheme is known for ${repository}`);
}

/** Page a person can open to browse a repository at one exact commit. */
export function treeUrl(repository, commit) {
  return new URL(repository).hostname === 'gitlab.com'
    ? `${repository}/-/tree/${commit}`
    : `${repository}/tree/${commit}`;
}

/** Page showing one file or folder of a repository at one exact commit. */
export function fileUrl(repository, commit, filePath) {
  return new URL(repository).hostname === 'gitlab.com'
    ? `${repository}/-/tree/${commit}/${filePath}`
    : `${repository}/tree/${commit}/${filePath}`;
}

/** Where a stored text lives, given its key (`<group>/<component>/<file>`). */
export function storedTextPath(key) {
  return path.join(TEXTS_DIR, ...key.split('/'));
}

/** Every upstream text the records name, with where it comes from. */
export function listTexts(
  engines = readEngines(),
  standard = readStandardLicenses(),
  bundled = readBundled(),
) {
  const texts = [];
  const groups = [
    ...Object.entries(engines),
    // Only the copies whose licence file is not already inside the carrier.
    ...Object.entries(bundled).map(([carrier, record]) => [
      carrier,
      { components: record.components.filter((component) => component.repository) },
    ]),
  ];
  for (const [engineId, engine] of groups) {
    for (const component of engine.components) {
      for (const raw of component.texts ?? []) {
        const { path: upstreamPath, file } = textEntry(raw);
        texts.push({
          key: `${engineId}/${component.id}/${file}`,
          url: rawUrl(component.repository, component.commit, upstreamPath),
        });
      }
    }
  }
  for (const id of standard.licenses) {
    texts.push({
      key: `${STANDARD}/${id}.txt`,
      url: rawUrl(standard.repository, standard.commit, `text/${id}.txt`),
    });
  }
  return texts;
}

/** The stored standard text of a licence, or null when none is kept. */
export function standardLicenseText(id) {
  const file = storedTextPath(`${STANDARD}/${id}.txt`);
  return existsSync(file) ? readFileSync(file, 'utf8') : null;
}

/**
 * Problems with the stored texts: a missing file, a file that is not in the
 * lock, or content that no longer matches the checksum recorded when it was
 * downloaded.
 */
export function findTextProblems(texts = listTexts(), lock = readTextsLock()) {
  const problems = [];
  for (const text of texts) {
    const file = storedTextPath(text.key);
    const where = path.relative(ROOT, file);
    if (!existsSync(file)) {
      problems.push(`${where} is missing. Run: node scripts/licenses/fetch-upstream-texts.mjs`);
      continue;
    }
    const entry = lock[text.key];
    if (!entry) {
      problems.push(`${where} has no entry in third-party/texts.lock.json.`);
      continue;
    }
    if (entry.url !== text.url) {
      problems.push(
        `${where} was downloaded from ${entry.url}, but the records now name ${text.url}.`,
      );
    }
    if (sha256(readFileSync(file)) !== entry.sha256) {
      problems.push(`${where} does not match the checksum in third-party/texts.lock.json.`);
    }
  }
  const known = new Set(texts.map((text) => text.key));
  for (const key of Object.keys(lock)) {
    if (!known.has(key))
      problems.push(`third-party/texts.lock.json lists ${key}, which no record names.`);
  }
  return problems;
}
