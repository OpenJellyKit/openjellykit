import { randomBytes } from 'node:crypto';
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import { ROOT } from './engines.mjs';
import * as policy from './policy.mjs';
import { checkSeparateFiles, signaturesOf } from './separate-files.mjs';

const temporary = [];

/** A miniature export: `files` maps paths under out/ to their content. */
function exportOf(files) {
  const dir = mkdtempSync(path.join(tmpdir(), 'separate-files-'));
  temporary.push(dir);
  for (const [file, content] of Object.entries(files)) {
    const target = path.join(dir, ...file.split('/'));
    mkdirSync(path.dirname(target), { recursive: true });
    writeFileSync(target, content);
  }
  return dir;
}

const engine = randomBytes(30_000);
const script = Buffer.from(
  `var engine=(()=>{${'function a(){return 1}'.repeat(400)};console.log("Could not open the codec context");})();`,
);
const testPolicy = {
  SEPARATE_FILE: policy.SEPARATE_FILE,
  COPYLEFT_EXCEPTIONS: [
    {
      kind: 'package',
      form: 'separate-file',
      name: 'codec-wasm',
      license: 'LGPL-3.0-or-later',
      served: 'vendor/codec/',
      files: ['vendor/codec/codec.wasm', 'vendor/codec/codec.js'],
      bundleMarkers: ['Could not open the codec context'],
    },
    // Another form of exception is not this check's business.
    { kind: 'bundled', name: 'Some Font', served: 'vendor/fonts/', files: [] },
  ],
};
const served = { 'vendor/codec/codec.wasm': engine, 'vendor/codec/codec.js': script };
const page = '<!doctype html><title>Tool</title><script src="/_next/static/chunks/a.js"></script>';

describe('the build check for libraries served as separate files', () => {
  it('passes an export that holds them only under /vendor/', () => {
    const out = exportOf({
      ...served,
      'index.html': page,
      '_next/static/chunks/a.js': 'console.log("the site")',
      '_next/static/media/other.wasm': randomBytes(20_000),
    });
    expect(checkSeparateFiles(out, testPolicy)).toEqual([]);
  });

  it('finds the binary emitted as an asset of a chunk', () => {
    const out = exportOf({ ...served, '_next/static/media/codec.4f2a.wasm': engine });
    const [problem, ...rest] = checkSeparateFiles(out, testPolicy);
    expect(rest).toEqual([]);
    expect(problem).toMatch(
      /^codec-wasm \(LGPL-3\.0-or-later\) is inside \/_next\/static\/media\/codec\.4f2a\.wasm: it holds 60 bytes of \/vendor\/codec\/codec\.wasm \(from byte \d+\)\. Project policy allows it only as its own unmodified file under \/vendor\/codec\/, loaded by URL\. Find what imports codec-wasm/,
    );
  });

  it('finds the binary inlined as base64 in a script, as the npm scripts carry it', () => {
    const inline = `const wasm="data:application/wasm;base64,${engine.toString('base64')}";`;
    const out = exportOf({ ...served, '_next/static/chunks/b.js': inline });
    expect(checkSeparateFiles(out, testPolicy)).toEqual([
      expect.stringMatching(
        /inside \/_next\/static\/chunks\/b\.js: it holds 60 bytes .* in base64\./,
      ),
    ]);
  });

  it('finds the starting script, copied whole or minified into a chunk', () => {
    const copied = exportOf({ ...served, '_next/static/chunks/c.js': script });
    expect(checkSeparateFiles(copied, testPolicy)).toHaveLength(1);
    const minified = exportOf({
      ...served,
      '_next/static/chunks/d.js': 'let e=()=>{console.log("Could not open the codec context")};',
    });
    expect(checkSeparateFiles(minified, testPolicy)).toEqual([
      expect.stringContaining(
        'inside /_next/static/chunks/d.js: it holds the text "Could not open the codec context" from its script.',
      ),
    ]);
  });

  it('looks at pages too, and names each file once per library', () => {
    const out = exportOf({
      ...served,
      'tools/x/index.html': `${page}<script>${script}${engine.toString('base64')}</script>`,
    });
    expect(checkSeparateFiles(out, testPolicy)).toHaveLength(1);
  });

  it('reports a separate file that is not in the export at all', () => {
    const out = exportOf({ 'vendor/codec/codec.wasm': engine, 'index.html': page });
    expect(checkSeparateFiles(out, testPolicy)).toEqual([
      'codec-wasm: /vendor/codec/codec.js is not in the export, so it is not served.',
    ]);
  });

  it('samples runs that read the same in a base64 encoding of the whole file', () => {
    const needles = signaturesOf(engine);
    expect(needles.length).toBe(16);
    const whole = engine.toString('base64');
    for (const needle of needles) {
      expect(needle.at % 3).toBe(0);
      if (needle.kind === 'base64') expect(whole.includes(needle.needle.toString())).toBe(true);
    }
    // Padding proves nothing and is never a needle.
    expect(signaturesOf(Buffer.alloc(30_000))).toEqual([]);
  });
});

describe('the libraries the site serves this way', () => {
  const separate = policy.COPYLEFT_EXCEPTIONS.filter(
    (item) => item.form === policy.SEPARATE_FILE.form,
  );

  it('name markers that are in their script and nowhere in the site’s own code', () => {
    const heif = separate.find((item) => item.name === 'libheif-js');
    const glue = readFileSync(
      path.join(ROOT, 'node_modules', 'libheif-js', 'libheif-wasm', 'libheif.js'),
      'utf8',
    );
    for (const marker of heif.bundleMarkers) expect(glue, marker).toContain(marker);
    const own = readdirSync(path.join(ROOT, 'src'), { recursive: true })
      .filter((file) => /\.(ts|tsx|js|mjs|css)$/.test(file))
      .map((file) => readFileSync(path.join(ROOT, 'src', file), 'utf8'));
    for (const marker of heif.bundleMarkers) {
      expect(
        own.filter((text) => text.includes(marker)),
        marker,
      ).toEqual([]);
    }
  });

  it('are recognised inside the scripts of their own npm packages', () => {
    // What a chunk would hold if code imported a package instead of loading
    // the engine by URL.
    const out = exportOf({
      'vendor/mp3/mp3.wasm': readFileSync(
        path.join(ROOT, 'node_modules', 'wasm-media-encoders', 'wasm', 'mp3.wasm'),
      ),
      'vendor/heif/libheif.js': readFileSync(
        path.join(ROOT, 'node_modules', 'libheif-js', 'libheif-wasm', 'libheif.js'),
      ),
      'vendor/heif/libheif.wasm': readFileSync(
        path.join(ROOT, 'node_modules', 'libheif-js', 'libheif-wasm', 'libheif.wasm'),
      ),
      '_next/static/chunks/mp3.js': readFileSync(
        path.join(ROOT, 'node_modules', 'wasm-media-encoders', 'dist', 'esnext', 'index.mjs'),
      ),
      '_next/static/chunks/heif.js': readFileSync(
        path.join(ROOT, 'node_modules', 'libheif-js', 'libheif-wasm', 'libheif-bundle.mjs'),
      ),
    });
    const policyOfSite = { ...policy, COPYLEFT_EXCEPTIONS: separate };
    const problems = checkSeparateFiles(out, policyOfSite);
    expect(problems).toEqual([
      expect.stringMatching(
        /^libheif-js \(LGPL-3\.0\) is inside \/_next\/static\/chunks\/heif\.js/,
      ),
      expect.stringMatching(
        /^LAME \(LGPL-2\.0-or-later\) is inside \/_next\/static\/chunks\/mp3\.js/,
      ),
    ]);
    expect(problems[1]).toContain('Find what imports wasm-media-encoders');
  });
});

afterAll(() => {
  for (const dir of temporary.splice(0)) rmSync(dir, { recursive: true, force: true });
});
