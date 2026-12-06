/**
 * What "this engine works offline" means, for each self-hosted engine under
 * public/vendor/. The service worker saves engine files the first time a tool
 * fetches them; these rules tell it which further files to fetch alongside,
 * and when it may honestly report the engine as available offline.
 *
 *   required  Files the engine always needs. Once a tool has fetched any file
 *             of the engine, the worker fetches the rest of these too.
 *             '*' means every file in the engine's folder.
 *   oneOf     Alternative builds of which a browser only ever uses one. They
 *             are never fetched ahead of time; the engine counts as available
 *             when any one group is complete.
 *   onlyFor   Optional: the file kinds the engine is needed for. A route that
 *             takes other kinds too runs without the engine on its usual
 *             files, so the engine does not hold back the "Available offline"
 *             it shows (see offlineEngines). Opening one of these kinds offline
 *             before the engine was ever saved says so in words and asks for
 *             one run online. A route that takes nothing else still waits for it.
 *   onlyProduces
 *             Optional: the output file kinds the engine is needed for. A route
 *             that also produces other kinds (such as WAV by default with MP3
 *             optional) runs without the engine for those outputs, so it does
 *             not hold back "Available offline". Choosing one of these outputs
 *             offline before the engine was saved says so in words and asks for
 *             one run online. A route that produces nothing else still waits for it.
 *
 * Adding an engine to scripts/copy-vendor.mjs without a rule here fails the
 * build (and a unit test), so an engine cannot ship with an offline claim that
 * nobody thought about.
 *
 * The licence texts and source records beside each engine (every .txt file,
 * see third-party/README.md) are for people to read on /licenses/. An engine
 * does not need them to run, so they are in no rule and never fetched ahead.
 */
import { createHash } from 'node:crypto';
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';

export const ENGINE_RULES = {
  pdfjs: {
    // About 5 MB in many small files (fonts, character maps, image decoders).
    // Which of them a document needs is unknown until it is opened, so all of
    // them are saved once pdf.js is first used.
    required: '*',
    oneOf: [],
  },
  qpdf: {
    // About 1.4 MB: the program and the script that starts it.
    required: ['qpdf.js', 'qpdf.wasm'],
    oneOf: [],
  },
  mp3: {
    // About 130 KB: the LAME encoder, one WebAssembly file.
    required: ['mp3.wasm'],
    oneOf: [],
    // Tools such as extract-audio-from-video offer WAV by default and MP3 optionally;
    // only routes that always produce MP3 wait for the encoder before claiming offline.
    onlyProduces: ['audio/mpeg'],
  },
  heif: {
    // About 1.5 MB: libheif and libde265, and the script that starts them.
    required: ['libheif.js', 'libheif.wasm'],
    oneOf: [],
    // Image tools reach it through the image decoder, but only a HEIC/HEIF file needs it.
    onlyFor: ['image/heic'],
  },
  tesseract: {
    required: ['worker.min.js', 'lang/eng.traineddata.gz'],
    // The worker picks the fastest core the browser supports. About 4 MB each.
    oneOf: [
      ['core/tesseract-core-lstm.wasm.js'],
      ['core/tesseract-core-simd-lstm.wasm.js'],
      ['core/tesseract-core-relaxedsimd-lstm.wasm.js'],
    ],
  },
};

/** A licence text or source record, served beside an engine but not part of it. */
export const isNoticeFile = (file) => file.endsWith('.txt');

function listFiles(dir, base = dir, out = []) {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) listFiles(full, base, out);
    else if (entry.isFile()) out.push(path.relative(base, full).split(path.sep).join('/'));
  }
  return out.sort();
}

/**
 * Describes the engines in `vendorDir` for the service worker:
 * `{ version, engines: { name: { required: [url…], oneOf: [[url…]…] } }, bytes }`.
 * `version` changes whenever any engine file changes, which retires the saved
 * copies of the old ones.
 */
export function vendorManifest(vendorDir, rules = ENGINE_RULES) {
  const problems = [];
  const engines = {};
  const hash = createHash('sha256');
  let bytes = 0;

  const folders = existsSync(vendorDir)
    ? readdirSync(vendorDir, { withFileTypes: true })
        .filter((entry) => entry.isDirectory())
        .map((entry) => entry.name)
        .sort()
    : [];

  for (const name of folders) {
    const rule = rules[name];
    if (!rule) {
      problems.push(
        `public/vendor/${name}/ has no offline rule. Add one to ENGINE_RULES in scripts/lib/engines.mjs.`,
      );
      continue;
    }
    const files = listFiles(path.join(vendorDir, name));
    for (const file of files) {
      const full = path.join(vendorDir, name, file);
      hash.update(`${name}/${file}\0`).update(readFileSync(full)).update('\0');
      bytes += statSync(full).size;
    }
    const known = new Set(files);
    const engineFiles = files.filter((file) => !isNoticeFile(file));
    const alternatives = rule.oneOf.flat();
    const required =
      rule.required === '*'
        ? engineFiles.filter((file) => !alternatives.includes(file))
        : rule.required;
    for (const file of [...required, ...alternatives]) {
      if (!known.has(file)) problems.push(`engine ${name}: ${file} is in its rule but not on disk`);
    }
    const covered = new Set([...required, ...alternatives]);
    for (const file of engineFiles) {
      if (!covered.has(file)) {
        problems.push(`engine ${name}: ${file} is on disk but in neither "required" nor "oneOf"`);
      }
    }
    const url = (file) => `/vendor/${name}/${file}`;
    engines[name] = {
      required: required.map(url),
      oneOf: rule.oneOf.map((group) => group.map(url)),
    };
  }
  for (const name of Object.keys(rules)) {
    if (!folders.includes(name))
      problems.push(`engine ${name} has a rule but no folder in public/vendor/`);
  }
  if (problems.length > 0) {
    throw new Error(
      `Engine offline rules are out of step:\n${problems.map((line) => `  - ${line}`).join('\n')}`,
    );
  }
  return { version: hash.digest('hex').slice(0, 12), engines, bytes };
}

/**
 * The engines that decide a route's offline state, of those it can load: every one, except:
 * - an engine with `onlyFor` when the route also takes other kinds (`kinds`, its accepts.kinds;
 *   none when it takes no files, so it can never be given one of those kinds), and
 * - an engine with `onlyProduces` when the route also produces other kinds (`produces`, its
 *   produces.kinds; none when it produces no files).
 */
export function offlineEngines(engines, kinds, produces = [], rules = ENGINE_RULES) {
  return engines.filter((name) => {
    const rule = rules[name];
    const onlyFor = rule?.onlyFor;
    if (onlyFor && !(kinds.length > 0 && kinds.every((kind) => onlyFor.includes(kind)))) {
      return false;
    }
    const onlyProduces = rule?.onlyProduces;
    if (
      onlyProduces &&
      !(produces.length > 0 && produces.every((kind) => onlyProduces.includes(kind)))
    ) {
      return false;
    }
    return true;
  });
}

const IMPORT = /(?:from\s+|import\s*\(\s*|import\s+)['"]([^'"]+)['"]/g;

/**
 * Finds which engines a tool can load, by following imports from the tool's
 * folder through shared code to src/lib/vendor/<engine>.ts. Lint guarantees
 * that is the only way a tool reaches an engine.
 */
export function createEngineFinder(root, rules = ENGINE_RULES) {
  const srcDir = path.join(root, 'src');
  const names = Object.keys(rules);
  /** file -> the local files it imports. Parsed once per file. */
  const edges = new Map();

  function resolve(fromFile, specifier) {
    let base;
    if (specifier.startsWith('@/')) base = path.join(srcDir, specifier.slice(2));
    else if (specifier.startsWith('.')) base = path.resolve(path.dirname(fromFile), specifier);
    else return null;
    for (const candidate of [base, `${base}.ts`, `${base}.tsx`, path.join(base, 'index.ts')]) {
      if (existsSync(candidate) && statSync(candidate).isFile()) return candidate;
    }
    return null;
  }

  function importsOf(file) {
    let list = edges.get(file);
    if (!list) {
      list = [];
      for (const match of readFileSync(file, 'utf8').matchAll(IMPORT)) {
        const target = resolve(file, match[1]);
        if (target) list.push(target);
      }
      edges.set(file, list);
    }
    return list;
  }

  /** The engine a file is the helper for, if it is src/lib/vendor/<engine>.ts. */
  function engineHelper(file) {
    const relative = path.relative(path.join(srcDir, 'lib', 'vendor'), file);
    const name = relative.replace(/\.ts$/, '');
    return !relative.startsWith('..') && names.includes(name) ? name : null;
  }

  return function toolEngines(category, slug) {
    const dir = path.join(srcDir, 'tools', category, slug);
    if (!existsSync(dir)) return [];
    const found = new Set();
    const seen = new Set();
    const queue = listFiles(dir)
      .filter((name) => /\.tsx?$/.test(name) && !/\.test\.tsx?$/.test(name))
      .map((name) => path.join(dir, name));
    while (queue.length > 0) {
      const file = queue.pop();
      if (seen.has(file)) continue;
      seen.add(file);
      const engine = engineHelper(file);
      if (engine) found.add(engine);
      else queue.push(...importsOf(file));
    }
    return [...found].sort();
  };
}
