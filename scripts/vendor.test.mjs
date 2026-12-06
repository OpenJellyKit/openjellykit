import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import {
  ASSETS,
  buildManifest,
  diffManifests,
  loadPlan,
  MANIFEST_FILE,
  readCommittedManifest,
  serializeManifest,
  servedName,
  servedPathOf,
  syncVendor,
} from './copy-vendor.mjs';
import { readEngines, ROOT } from './licenses/engines.mjs';

const sha256 = (data) => createHash('sha256').update(data).digest('hex');
const temporary = [];
afterEach(() => {
  for (const dir of temporary.splice(0)) rmSync(dir, { recursive: true, force: true });
});

/*
 * The plan is computed from node_modules and third-party/ right here, not read
 * from public/vendor/, so these checks hold before anything has been copied.
 */
const plan = loadPlan();
const byPath = new Map(plan.map((file) => [file.to, file]));
const text = (file) => byPath.get(file)?.bytes.toString('utf8') ?? '';
const engines = readEngines();

describe('vendor-manifest.json', () => {
  it('matches the engine files in node_modules exactly', () => {
    const diff = diffManifests(readCommittedManifest(), buildManifest(plan));
    expect(
      diff,
      'An engine file differs from the committed manifest. If a dependency was upgraded on purpose, run "pnpm vendor --update" and commit the result; otherwise reinstall with "pnpm install --frozen-lockfile".',
    ).toEqual({ added: [], changed: [], removed: [], same: true });
  });

  it('is stored exactly as the copy script writes it', () => {
    expect(readFileSync(MANIFEST_FILE, 'utf8')).toBe(serializeManifest(buildManifest(plan)));
  });

  it('gives the size, SHA-256 and source package of every file', () => {
    const { files } = readCommittedManifest();
    expect(Object.keys(files).length).toBe(plan.length);
    for (const [file, entry] of Object.entries(files)) {
      expect(entry.sha256, file).toMatch(/^[0-9a-f]{64}$/);
      expect(entry.size, file).toBeGreaterThan(0);
      expect(entry.from, file).toMatch(
        /^(?:(?:@[a-z0-9.-]+\/)?[a-z0-9.-]+@\d+\.\d+\.\d+\/.+|third-party\/texts\/.+|generated)$/,
      );
    }
    const wasm = files['qpdf/qpdf.wasm'];
    expect(wasm.from).toBe('@neslinesli93/qpdf-wasm@0.3.1/dist/qpdf.wasm');
    expect(wasm.sha256).toBe(
      sha256(readFileSync(path.join(ROOT, 'node_modules/@neslinesli93/qpdf-wasm/dist/qpdf.wasm'))),
    );
    expect(wasm.size).toBeGreaterThan(1_000_000);
  });

  it('survives a round trip through its own format', () => {
    const manifest = buildManifest(plan);
    expect(JSON.parse(serializeManifest(manifest)).files).toEqual(manifest.files);
  });
});

describe('diffManifests', () => {
  const entry = (hash, size = 10, from = 'pkg@1.0.0/file') => ({ sha256: hash, size, from });
  const committed = {
    files: { 'a.wasm': entry('aa'), 'b.js': entry('bb'), 'gone.js': entry('cc') },
  };

  it('reports nothing when the manifests agree', () => {
    expect(diffManifests(committed, { files: { ...committed.files } }).same).toBe(true);
  });

  it('catches a changed hash, even when the size is the same', () => {
    const current = { files: { ...committed.files, 'a.wasm': entry('ff') } };
    expect(diffManifests(committed, current)).toEqual({
      added: [],
      changed: ['a.wasm'],
      removed: [],
      same: false,
    });
  });

  it('catches a changed size, a changed source, an added file and a removed file', () => {
    const current = {
      files: {
        'a.wasm': entry('aa', 11),
        'b.js': entry('bb', 10, 'pkg@1.0.1/file'),
        'new.js': entry('dd'),
      },
    };
    expect(diffManifests(committed, current)).toEqual({
      added: ['new.js'],
      changed: ['a.wasm', 'b.js'],
      removed: ['gone.js'],
      same: false,
    });
  });
});

describe('what is placed in public/vendor', () => {
  it('still includes every engine file the site loads', () => {
    for (const file of [
      'pdfjs/pdf.worker.min.mjs',
      'pdfjs/cmaps/78-EUC-H.bcmap',
      'pdfjs/standard_fonts/FoxitSerif.pfb',
      'pdfjs/wasm/openjpeg.wasm',
      'pdfjs/iccs/CGATS001Compat-v2-micro.icc',
      'qpdf/qpdf.js',
      'qpdf/qpdf.wasm',
      'mp3/mp3.wasm',
      'heif/libheif.js',
      'heif/libheif.wasm',
      'tesseract/worker.min.js',
      'tesseract/core/tesseract-core-simd-lstm.wasm.js',
      'tesseract/lang/eng.traineddata.gz',
    ]) {
      expect(byPath.has(file), file).toBe(true);
    }
  });

  it('describes every vendored package in third-party/engines.json', () => {
    const described = new Set(
      Object.values(engines).flatMap((engine) => engine.packages.map((pkg) => pkg.name)),
    );
    for (const asset of ASSETS) expect(described.has(asset.pkg), asset.pkg).toBe(true);
  });

  it('puts a licence text and a source record beside every engine', () => {
    for (const engine of Object.values(engines)) {
      for (const pkg of engine.packages) {
        const dir = pkg.served.replace(/^vendor\//, '');
        expect(text(`${dir}/LICENSE.txt`).length, `${dir}/LICENSE.txt`).toBeGreaterThan(500);
        const source = text(`${dir}/SOURCE.txt`);
        expect(source, dir).toContain(`${pkg.name} ${pkg.version}`);
        expect(source, dir).toContain(`Commit      ${pkg.commit}`);
        expect(source, dir).toContain(pkg.license);
      }
    }
  });

  it('states where the qpdf source is and what was compiled into it', () => {
    const source = text('qpdf/SOURCE.txt');
    expect(source).toContain('ISC. The license text is LICENSE.txt in this folder.');
    expect(source).toContain('Repository  https://github.com/neslinesli93/qpdf-wasm');
    expect(source).toContain('Commit      a9a7f0aafa4ce373517fcdb3999e6311e76490c0');
    expect(source).toContain('Toolchain    The Docker image emscripten/emsdk:3.1.74');
    expect(source).toContain('qpdf 12.2.0: Apache-2.0');
    expect(source).toContain('commit 856d32c610334855d30e96d25eb5f9636fb62f08');
    expect(source).toContain('neither GnuTLS nor OpenSSL is linked in');
    expect(text('qpdf/LICENSE.txt')).toContain('ISC License');
  });

  it('ships the licence files of the libraries compiled into each engine', () => {
    for (const [dir, engine] of [
      ['qpdf', engines.qpdf],
      ['tesseract/core', engines.tesseract],
    ]) {
      for (const component of engine.components) {
        const files = plan.filter((file) =>
          file.to.startsWith(`${dir}/third-party/${component.id}/`),
        );
        expect(files.length, `${dir}: ${component.id}`).toBe(component.texts.length);
        for (const file of files) expect(file.size, file.to).toBeGreaterThan(300);
      }
    }
    expect(text('qpdf/third-party/qpdf/LICENSE.txt')).toContain('Apache License');
    expect(text('qpdf/third-party/libjpeg-turbo/LICENSE.md.txt')).toContain(
      'Independent JPEG Group',
    );
    expect(text('tesseract/core/third-party/leptonica/leptonica-license.txt')).toMatch(
      /Copyright \(C\) 2001-2020 Leptonica/,
    );
  });

  it('serves the licence files pdf.js carries as text files', () => {
    for (const file of [
      'pdfjs/LICENSE.txt',
      'pdfjs/cmaps/LICENSE.txt',
      'pdfjs/iccs/LICENSE.txt',
      'pdfjs/standard_fonts/LICENSE_FOXIT.txt',
      'pdfjs/standard_fonts/LICENSE_LIBERATION.txt',
      'pdfjs/wasm/LICENSE_OPENJPEG.txt',
      'pdfjs/wasm/LICENSE_QCMS.txt',
    ]) {
      expect(byPath.has(file), file).toBe(true);
    }
    expect(text('pdfjs/LICENSE.txt')).toContain('Apache License');
    expect(text('pdfjs/SOURCE.txt')).toContain('GPL-2.0 with the Liberation font exception');
    // Nothing licence-like is left without an extension for a host to mis-serve.
    for (const file of plan) {
      const base = file.to.split('/').pop();
      if (/^(licen[cs]e|copying|notice|patents)/i.test(base)) expect(base, file.to).toMatch(/\./);
    }
  });

  it('serves the Tesseract licence files and says what is known about the language data', () => {
    expect(text('tesseract/LICENSE.txt')).toContain('Apache License');
    expect(text('tesseract/core/LICENSE.txt')).toContain('Apache License');
    expect(text('tesseract/lang/LICENSE.txt')).toContain('MIT License');
    expect(text('tesseract/lang/LICENSE.tessdata.txt')).toContain('Apache License');
    expect(text('tesseract/lang/SOURCE.txt')).toContain(
      'The package declares MIT and contains no license file',
    );
  });
});

describe('servedName and servedPathOf', () => {
  it('adds .txt to licence files that have no extension, and to nothing else', () => {
    expect(servedName('LICENSE')).toBe('LICENSE.txt');
    expect(servedName('wasm/LICENSE_OPENJPEG')).toBe('wasm/LICENSE_OPENJPEG.txt');
    expect(servedName('NOTICE')).toBe('NOTICE.txt');
    expect(servedName('LICENSE.md')).toBe('LICENSE.md');
    expect(servedName('cmaps/78-EUC-H.bcmap')).toBe('cmaps/78-EUC-H.bcmap');
    expect(servedName('wasm/quickjs-eval.js')).toBe('wasm/quickjs-eval.js');
  });

  it('maps a file inside a package to where it is served', () => {
    expect(servedPathOf('pdfjs-dist', 'standard_fonts/LICENSE_FOXIT')).toBe(
      'pdfjs/standard_fonts/LICENSE_FOXIT.txt',
    );
    expect(servedPathOf('@neslinesli93/qpdf-wasm', 'dist/qpdf.wasm')).toBe('qpdf/qpdf.wasm');
    expect(servedPathOf('pdfjs-dist', 'web/pdf_viewer.css')).toBeNull();
  });
});

describe('syncVendor', () => {
  const file = (to, content) => ({ to, bytes: Buffer.from(content) });

  it('writes the plan, repairs altered files and removes anything unplanned', () => {
    const out = mkdtempSync(path.join(tmpdir(), 'vendor-'));
    temporary.push(out);
    const small = [file('engine/core.wasm', 'ORIGINAL'), file('engine/LICENSE.txt', 'licence')];

    expect(syncVendor(small, '{}', out)).toEqual({ written: 3, removed: 0 });
    expect(readFileSync(path.join(out, 'engine/core.wasm'), 'utf8')).toBe('ORIGINAL');
    expect(readFileSync(path.join(out, 'manifest.json'), 'utf8')).toBe('{}');
    expect(syncVendor(small, '{}', out)).toEqual({ written: 0, removed: 0 });

    // Same length, newer timestamp: a size-and-date check would let this through.
    writeFileSync(path.join(out, 'engine/core.wasm'), 'TAMPERED');
    mkdirSync(path.join(out, 'old'), { recursive: true });
    writeFileSync(path.join(out, 'old/stale.wasm'), 'stale');
    writeFileSync(path.join(out, 'engine/extra.js'), 'extra');

    expect(syncVendor(small, '{}', out)).toEqual({ written: 1, removed: 2 });
    expect(readFileSync(path.join(out, 'engine/core.wasm'), 'utf8')).toBe('ORIGINAL');
    expect(existsSync(path.join(out, 'old/stale.wasm'))).toBe(false);
    // An engine that is gone leaves no empty folder for the offline rules to trip on.
    expect(existsSync(path.join(out, 'old'))).toBe(false);
    expect(existsSync(path.join(out, 'engine'))).toBe(true);
    expect(existsSync(path.join(out, 'engine/extra.js'))).toBe(false);
  });

  it('replaces a folder left where a file now belongs', () => {
    const out = mkdtempSync(path.join(tmpdir(), 'vendor-'));
    temporary.push(out);
    mkdirSync(path.join(out, 'engine/LICENSE.txt'), { recursive: true });
    writeFileSync(path.join(out, 'engine/LICENSE.txt/inner'), 'x');
    syncVendor([file('engine/LICENSE.txt', 'licence')], '{}', out);
    expect(readFileSync(path.join(out, 'engine/LICENSE.txt'), 'utf8')).toBe('licence');
  });
});
