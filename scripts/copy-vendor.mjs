#!/usr/bin/env node
/**
 * Copies the runtime assets of heavy libraries (wasm binaries, worker scripts,
 * OCR language data) from node_modules into public/vendor/ so the site serves
 * them from its own origin. Nothing is fetched from a CDN at runtime.
 *
 * Beside each engine it also places the engine's licence text, the licence
 * files of the libraries compiled into it, and a SOURCE.txt that says exactly
 * which source it was built from. Those come from the records in third-party/
 * (see third-party/README.md).
 *
 * Every file it places is listed with its size and SHA-256 in
 * vendor-manifest.json, which is committed. The copy refuses to run when what
 * is in node_modules no longer matches that manifest, so an engine binary can
 * only change through a reviewed commit. The same manifest is served at
 * /vendor/manifest.json.
 *
 * public/vendor/ is gitignored; this runs before dev and build. To self-host a
 * new asset, add an entry to ASSETS, describe its package in
 * third-party/engines.json, expose its URL in src/lib/vendor/urls.ts and run
 * `pnpm vendor --update`.
 *
 * Usage: node scripts/copy-vendor.mjs [--quiet] [--update]
 */
import {
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  rmSync,
  statSync,
  writeFileSync,
} from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { readEngines, sha256, storedTextPath, textEntry, treeUrl } from './licenses/engines.mjs';
import { findNoticeFiles } from './licenses/tree.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const OUT = path.join(ROOT, 'public', 'vendor');
export const MANIFEST_FILE = path.join(ROOT, 'vendor-manifest.json');
/** Name of the manifest copy that is served next to the engines. */
export const SERVED_MANIFEST = 'manifest.json';

/** Directory of an installed direct dependency. */
function packageDir(name) {
  return path.join(ROOT, 'node_modules', ...name.split('/'));
}

function readPackage(name) {
  return JSON.parse(readFileSync(path.join(packageDir(name), 'package.json'), 'utf8'));
}

/**
 * from: path inside the package (file or directory)
 * to:   path under public/vendor/
 */
export const ASSETS = [
  // pdf.js: parser worker, CJK character maps, the 14 standard fonts, image decoders.
  { pkg: 'pdfjs-dist', from: 'build/pdf.worker.min.mjs', to: 'pdfjs/pdf.worker.min.mjs' },
  { pkg: 'pdfjs-dist', from: 'cmaps', to: 'pdfjs/cmaps' },
  { pkg: 'pdfjs-dist', from: 'standard_fonts', to: 'pdfjs/standard_fonts' },
  { pkg: 'pdfjs-dist', from: 'wasm', to: 'pdfjs/wasm' },
  { pkg: 'pdfjs-dist', from: 'iccs', to: 'pdfjs/iccs' },

  // qpdf: the program and the Emscripten script that starts it. The site's own
  // worker (src/lib/vendor/qpdf.worker.ts) loads the script from here.
  { pkg: '@neslinesli93/qpdf-wasm', from: 'dist/qpdf.js', to: 'qpdf/qpdf.js' },
  { pkg: '@neslinesli93/qpdf-wasm', from: 'dist/qpdf.wasm', to: 'qpdf/qpdf.wasm' },

  // LAME (LGPL), the MP3 encoder: the one WebAssembly file, unmodified. The
  // package's scripts carry the same binary inline and are never served or
  // imported; src/lib/vendor/mp3.worker.ts loads this file by its URL.
  { pkg: 'wasm-media-encoders', from: 'wasm/mp3.wasm', to: 'mp3/mp3.wasm' },

  // libheif with libde265 (LGPL), the HEIF decoder: the WebAssembly file and
  // the Emscripten script that starts it, both unmodified, loaded by URL by
  // src/lib/vendor/heif.worker.ts.
  { pkg: 'libheif-js', from: 'libheif-wasm/libheif.js', to: 'heif/libheif.js' },
  { pkg: 'libheif-js', from: 'libheif-wasm/libheif.wasm', to: 'heif/libheif.wasm' },

  // tesseract.js: worker, LSTM cores (the worker picks the fastest one the
  // browser supports: relaxed SIMD, SIMD, or plain), English model.
  { pkg: 'tesseract.js', from: 'dist/worker.min.js', to: 'tesseract/worker.min.js' },
  {
    pkg: 'tesseract.js-core',
    from: 'tesseract-core-lstm.wasm.js',
    to: 'tesseract/core/tesseract-core-lstm.wasm.js',
  },
  {
    pkg: 'tesseract.js-core',
    from: 'tesseract-core-simd-lstm.wasm.js',
    to: 'tesseract/core/tesseract-core-simd-lstm.wasm.js',
  },
  {
    pkg: 'tesseract.js-core',
    from: 'tesseract-core-relaxedsimd-lstm.wasm.js',
    to: 'tesseract/core/tesseract-core-relaxedsimd-lstm.wasm.js',
  },
  {
    pkg: '@tesseract.js-data/eng',
    from: '4.0.0_best_int/eng.traineddata.gz',
    to: 'tesseract/lang/eng.traineddata.gz',
  },
];

/**
 * Packages that ship in pairs must agree on their major version, or the
 * runtime asks for files the other package does not have. (npm's `latest` tag
 * for tesseract.js-core has pointed at an older major than tesseract.js needs.)
 */
const PAIRS = [{ host: 'tesseract.js', needs: 'tesseract.js-core' }];

/** A problem the person running the script can act on; printed without a stack. */
export class VendorError extends Error {}

function checkPairs() {
  for (const pair of PAIRS) {
    const installed = readPackage(pair.needs).version;
    const wanted = readPackage(pair.host).dependencies?.[pair.needs] ?? '';
    const wantedMajor = wanted.replace(/^[^\d]*/, '').split('.')[0];
    if (wantedMajor && wantedMajor !== installed.split('.')[0]) {
      throw new VendorError(
        `${pair.host} needs ${pair.needs}@${wanted} but ${installed} is installed. ` +
          `Run: pnpm add ${pair.needs}@${wanted.replace(/^[^\d]*/, '')}`,
      );
    }
  }
}

/** Every file under `dir`, as sorted paths relative to it with forward slashes. */
function walkFiles(dir, prefix = '') {
  const files = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const relative = prefix ? `${prefix}/${entry.name}` : entry.name;
    const full = path.join(dir, entry.name);
    // statSync follows links, which is how pnpm lays packages out.
    if (statSync(full).isDirectory()) files.push(...walkFiles(full, relative));
    else files.push(relative);
  }
  return files.sort();
}

/**
 * Licence files inside the copied folders are often named without an
 * extension (LICENSE_FOXIT). A static host would offer those as downloads, so
 * they are served with ".txt" added. Nothing loads them by name at runtime.
 */
export function servedName(relativePath) {
  const base = relativePath.split('/').pop() ?? '';
  const isNotice = /^(licen[cs]e|copying|notice|patents)/i.test(base);
  return isNotice && !base.includes('.') ? `${relativePath}.txt` : relativePath;
}

/** Where a file of an installed package ends up under public/vendor/, if it is copied. */
export function servedPathOf(pkg, pathInPackage) {
  for (const asset of ASSETS) {
    if (asset.pkg !== pkg) continue;
    if (asset.from === pathInPackage) return asset.to;
    if (pathInPackage.startsWith(`${asset.from}/`)) {
      return servedName(`${asset.to}/${pathInPackage.slice(asset.from.length + 1)}`);
    }
  }
  return null;
}

/** Path under public/vendor/ of the folder an engine package is served from. */
function servedDir(pkg) {
  return pkg.served.replace(/^vendor\//, '');
}

function isBuilt(engine, pkg) {
  return Boolean(engine.build?.commands?.[pkg.name]);
}

function describeRef(component) {
  if (component.refType === 'tag') return `tag ${component.ref}`;
  if (component.refType === 'branch') {
    return `branch ${component.ref} (its head, dated ${component.commitDate})`;
  }
  if (component.refType === 'submodule') return `submodule ${component.ref}`;
  return component.refNote ?? '';
}

/**
 * The text of SOURCE.txt for one engine package: what the folder holds, its
 * licence, and the exact source it was built from. Statements of fact only,
 * all taken from third-party/engines.json.
 */
export function sourceNotice(engine, pkg) {
  const repository = pkg.repository ?? engine.build?.repository;
  const heading = `${pkg.name} ${pkg.version}`;
  const lines = [
    heading,
    '='.repeat(heading.length),
    '',
    `${engine.title}: ${pkg.role}.`,
    `The files in this folder are copied unchanged from the npm package ${pkg.name},`,
    `version ${pkg.version}. /vendor/${SERVED_MANIFEST} lists the SHA-256 of each one.`,
    '',
    'License',
    `  ${pkg.license}. The license text is LICENSE.txt in this folder.`,
  ];
  if (pkg.licenseNote) lines.push(`  ${pkg.licenseNote}`);
  for (const extra of pkg.extraTexts ?? []) lines.push(`  ${extra.as}: ${extra.what}`);
  if (engine.summary && isBuilt(engine, pkg)) lines.push('', `  ${engine.summary}`);

  lines.push(
    '',
    'Source',
    `  Repository  ${repository}`,
    `  Commit      ${pkg.commit}`,
    `              ${pkg.commitSource}`,
    `  Browse      ${treeUrl(repository, pkg.commit)}`,
  );

  if (isBuilt(engine, pkg)) {
    lines.push(
      '',
      'How it was built',
      `  Build files  ${engine.build.files.join(', ')}`,
      '               (in the repository above, at that commit)',
      `  Command      ${engine.build.commands[pkg.name]}`,
    );
    if (engine.build.toolchain) lines.push(`  Toolchain    ${engine.build.toolchain}`);
    if (engine.configure) lines.push(`  Options      ${engine.configure.join(' ')}`);
    if (engine.build.identical) lines.push(`  ${engine.build.identical}`);

    lines.push(
      '',
      'What is inside it',
      '  Name, version and license, then the source and where the license files are.',
    );
    for (const component of engine.components) {
      const version = component.version ? ` ${component.version}` : '';
      lines.push('', `  ${component.name}${version}: ${component.license}`);
      if (component.licenseNote) lines.push(`    ${component.licenseNote}`);
      if (component.repository) {
        const ref = describeRef(component);
        lines.push(
          `    ${component.repository}${ref ? `, ${ref}` : ''}`,
          `    commit ${component.commit}`,
        );
      }
      if (component.texts) lines.push(`    license files: third-party/${component.id}/`);
      for (const text of component.packageTexts ?? []) {
        const served = servedPathOf(text.package, text.path);
        if (served) lines.push(`    license file: /vendor/${served}`);
      }
    }
  }
  return `${lines.join('\n')}\n`;
}

/**
 * Everything that belongs in public/vendor/, as `{ to, from, read }` sorted
 * by `to`. `from` says where the bytes come from:
 * "<package>@<version>/<file>", "third-party/texts/<file>" or "generated" for
 * SOURCE.txt. Nothing large is read until `read()` is called.
 */
export function planVendor() {
  const engines = readEngines();
  const planned = new Map();
  const add = (to, from, read) => {
    if (planned.has(to)) throw new VendorError(`Two sources would be written to ${to}.`);
    planned.set(to, { to, from, read });
  };
  const addFile = (to, from, file) => add(to, from, () => readFileSync(file));
  const addStoredText = (to, key) => {
    const file = storedTextPath(key);
    if (!existsSync(file)) {
      throw new VendorError(
        `third-party/texts/${key} is missing. Run: node scripts/licenses/fetch-upstream-texts.mjs`,
      );
    }
    addFile(to, `third-party/texts/${key}`, file);
  };

  for (const asset of ASSETS) {
    const source = path.join(packageDir(asset.pkg), asset.from);
    if (!existsSync(source)) {
      throw new VendorError(`${asset.pkg}/${asset.from} not found. Was the package updated?`);
    }
    const origin = `${asset.pkg}@${readPackage(asset.pkg).version}/${asset.from}`;
    if (statSync(source).isDirectory()) {
      for (const relative of walkFiles(source)) {
        addFile(
          `${asset.to}/${servedName(relative)}`,
          `${origin}/${relative}`,
          path.join(source, relative),
        );
      }
    } else {
      addFile(asset.to, origin, source);
    }
  }

  const described = new Set();
  for (const [engineId, engine] of Object.entries(engines)) {
    for (const pkg of engine.packages) {
      described.add(pkg.name);
      const dir = servedDir(pkg);
      const installed = readPackage(pkg.name).version;
      if (installed !== pkg.version) {
        throw new VendorError(
          `third-party/engines.json describes ${pkg.name} ${pkg.version}, but ${installed} is installed. ` +
            'Its source references must be checked again and the record updated.',
        );
      }

      if (pkg.licenseText) {
        addStoredText(`${dir}/LICENSE.txt`, pkg.licenseText);
      } else {
        const [license, ...others] = findNoticeFiles(packageDir(pkg.name));
        if (!license) {
          throw new VendorError(
            `${pkg.name} ships no licence file. Name a stored text as "licenseText" in third-party/engines.json.`,
          );
        }
        const origin = `${pkg.name}@${pkg.version}`;
        addFile(
          `${dir}/LICENSE.txt`,
          `${origin}/${license}`,
          path.join(packageDir(pkg.name), license),
        );
        for (const other of others) {
          addFile(
            `${dir}/${servedName(other)}`,
            `${origin}/${other}`,
            path.join(packageDir(pkg.name), other),
          );
        }
      }
      for (const extra of pkg.extraTexts ?? []) addStoredText(`${dir}/${extra.as}`, extra.text);

      add(`${dir}/SOURCE.txt`, 'generated', () => Buffer.from(sourceNotice(engine, pkg)));

      if (!isBuilt(engine, pkg)) continue;
      for (const component of engine.components) {
        for (const raw of component.texts ?? []) {
          const { file } = textEntry(raw);
          addStoredText(
            `${dir}/third-party/${component.id}/${file}`,
            `${engineId}/${component.id}/${file}`,
          );
        }
      }
    }
  }

  const undescribed = [...new Set(ASSETS.map((asset) => asset.pkg))].filter(
    (name) => !described.has(name),
  );
  if (undescribed.length > 0) {
    throw new VendorError(
      `No record in third-party/engines.json for: ${undescribed.join(', ')}. ` +
        'Every package served from public/vendor/ needs its licence and source recorded there.',
    );
  }

  // Plain code-unit order: the same on every machine, whatever its locale.
  return [...planned.values()].sort((a, b) => (a.to < b.to ? -1 : a.to > b.to ? 1 : 0));
}

/** Reads every planned file: adds `bytes`, `size` and `sha256` to each entry. */
export function loadPlan(plan = planVendor()) {
  return plan.map((file) => {
    const bytes = file.read();
    return { to: file.to, from: file.from, bytes, size: bytes.length, sha256: sha256(bytes) };
  });
}

/** The manifest for a loaded plan: one entry per served file. */
export function buildManifest(plan) {
  return {
    files: Object.fromEntries(
      plan.map((file) => [file.to, { size: file.size, sha256: file.sha256, from: file.from }]),
    ),
  };
}

/** One line per file, so a change to one engine file is a one-line diff. */
export function serializeManifest(manifest) {
  const rows = Object.entries(manifest.files).map(
    ([file, entry]) => `    ${JSON.stringify(file)}: ${JSON.stringify(entry)}`,
  );
  return [
    '{',
    '  "about": "Every file served under /vendor/: size in bytes, SHA-256, and where it comes from. Written by scripts/copy-vendor.mjs; do not edit by hand.",',
    '  "files": {',
    rows.join(',\n'),
    '  }',
    '}',
    '',
  ].join('\n');
}

export function readCommittedManifest(file = MANIFEST_FILE) {
  if (!existsSync(file)) return { files: {} };
  return { files: JSON.parse(readFileSync(file, 'utf8')).files ?? {} };
}

/** Paths that differ between the committed manifest and the current one. */
export function diffManifests(committed, current) {
  const added = [];
  const changed = [];
  for (const [file, entry] of Object.entries(current.files)) {
    const before = committed.files[file];
    if (!before) added.push(file);
    else if (
      before.sha256 !== entry.sha256 ||
      before.size !== entry.size ||
      before.from !== entry.from
    ) {
      changed.push(file);
    }
  }
  const removed = Object.keys(committed.files).filter((file) => !(file in current.files));
  return { added, changed, removed, same: added.length + changed.length + removed.length === 0 };
}

function describeDrift(diff) {
  const rows = [
    ...diff.changed.map((file) => `  changed  ${file}`),
    ...diff.added.map((file) => `  added    ${file}`),
    ...diff.removed.map((file) => `  removed  ${file}`),
  ];
  const shown = rows.slice(0, 20);
  if (rows.length > shown.length) shown.push(`  ... and ${rows.length - shown.length} more`);
  return [
    'The engine files in node_modules do not match vendor-manifest.json.',
    '',
    ...shown,
    '',
    'If you upgraded or added an engine on purpose: check the list above is what you',
    'expect, update the package record in third-party/engines.json, then run',
    '  pnpm vendor --update',
    'and commit vendor-manifest.json with the change.',
    '',
    'If you changed no dependency, do not update the manifest: node_modules is not',
    'what was reviewed. Reinstall with "pnpm install --frozen-lockfile" and try again.',
  ].join('\n');
}

/**
 * Deletes the folders under `dir` that hold no files, deepest first. A removed
 * engine would otherwise leave its folders behind, and an engine folder with
 * no offline rule fails the build (scripts/lib/engines.mjs).
 */
function removeEmptyFolders(dir) {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    if (!entry.isDirectory()) continue;
    const folder = path.join(dir, entry.name);
    removeEmptyFolders(folder);
    if (readdirSync(folder).length === 0) rmSync(folder, { recursive: true });
  }
}

/**
 * Makes `outDir` hold exactly the planned files. A file is rewritten unless
 * its content already has the right SHA-256, so a stale or altered copy never
 * survives, and anything not in the plan is deleted.
 */
export function syncVendor(plan, manifestText, outDir = OUT) {
  let written = 0;
  const wanted = new Map(plan.map((file) => [file.to, file.bytes]));
  wanted.set(SERVED_MANIFEST, Buffer.from(manifestText));

  for (const [relative, bytes] of wanted) {
    const target = path.join(outDir, ...relative.split('/'));
    if (existsSync(target) && statSync(target).isFile()) {
      if (sha256(readFileSync(target)) === sha256(bytes)) continue;
    } else {
      // A folder where a file belongs, left by an older layout.
      rmSync(target, { recursive: true, force: true });
    }
    mkdirSync(path.dirname(target), { recursive: true });
    writeFileSync(target, bytes);
    written += 1;
  }

  let removed = 0;
  if (existsSync(outDir)) {
    for (const relative of walkFiles(outDir)) {
      if (wanted.has(relative)) continue;
      rmSync(path.join(outDir, ...relative.split('/')));
      removed += 1;
    }
    removeEmptyFolders(outDir);
  }
  return { written, removed };
}

function main() {
  const args = new Set(process.argv.slice(2));
  const quiet = args.has('--quiet');

  checkPairs();
  const plan = loadPlan();
  const manifest = buildManifest(plan);
  const manifestText = serializeManifest(manifest);

  const diff = diffManifests(readCommittedManifest(), manifest);
  if (!diff.same) {
    if (!args.has('--update')) throw new VendorError(describeDrift(diff));
    writeFileSync(MANIFEST_FILE, manifestText);
    console.log(
      `vendor: vendor-manifest.json updated (${diff.changed.length} changed, ${diff.added.length} added, ${diff.removed.length} removed). Commit it.`,
    );
  }

  const { written, removed } = syncVendor(plan, manifestText);
  if (!quiet) {
    const megabytes = (plan.reduce((sum, file) => sum + file.size, 0) / 1_048_576).toFixed(1);
    const changes = [written ? `${written} written` : '', removed ? `${removed} removed` : '']
      .filter(Boolean)
      .join(', ');
    console.log(
      `vendor: ${plan.length} files (${megabytes} MB) in public/vendor match vendor-manifest.json${changes ? `; ${changes}` : ''}`,
    );
  }
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);

if (isMain) {
  try {
    main();
  } catch (error) {
    if (!(error instanceof VendorError)) throw error;
    console.error(`vendor: ${error.message}`);
    process.exit(1);
  }
}
