import { createHash } from 'node:crypto';
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { builtinModules } from 'node:module';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { load as loadYaml } from 'js-yaml';
import ts from 'typescript';
import { afterAll, afterEach, describe, expect, it } from 'vitest';
import { planVendor } from '../copy-vendor.mjs';
import { findTextProblems, readBundled, readEngines, ROOT } from './engines.mjs';
import { assessPackage, copyleftTextIn, formatGateFailure, runGate } from './gate.mjs';
import * as policy from './policy.mjs';
import {
  buildBundledNotices,
  buildLicenseReport,
  buildPackageNotice,
  firstCopyrightLine,
  NOTICES_DIR,
  noticeFileName,
} from './report.mjs';
import { declaredLicense, licenseIds, parseExpression, satisfy } from './spdx.mjs';
import { findNoticeFiles, isLicenceFile, walkProductionTree } from './tree.mjs';

const rootPackage = JSON.parse(readFileSync(path.join(ROOT, 'package.json'), 'utf8'));

/* -------------------------------------------------------------------------- */
/* Licence expressions                                                         */
/* -------------------------------------------------------------------------- */

const permissive = (id) => policy.PERMISSIVE_LICENSES.has(id);
const check = (expression) => satisfy(parseExpression(expression), permissive);

describe('licence expressions', () => {
  it('reads the shapes npm has allowed for the licence field', () => {
    expect(declaredLicense({ license: ' MIT ' })).toBe('MIT');
    expect(declaredLicense({ license: { type: 'ISC', url: 'https://example.org' } })).toBe('ISC');
    expect(declaredLicense({ licenses: [{ type: 'MIT' }] })).toBe('MIT');
    expect(declaredLicense({ licenses: [{ type: 'MIT' }, { type: 'GPL-2.0' }] })).toBe(
      '(MIT OR GPL-2.0)',
    );
    expect(declaredLicense({})).toBe('');
    expect(declaredLicense({ license: 42 })).toBe('');
  });

  it('parses single ids, AND, OR, WITH and parentheses', () => {
    expect(parseExpression('MIT')).toEqual({ type: 'license', id: 'MIT' });
    expect(licenseIds(parseExpression('(MIT OR GPL-3.0-or-later)'))).toEqual([
      'MIT',
      'GPL-3.0-or-later',
    ]);
    expect(parseExpression('Apache-2.0 WITH LLVM-exception')).toEqual({
      type: 'license',
      id: 'Apache-2.0 WITH LLVM-exception',
    });
    // AND binds tighter than OR.
    expect(parseExpression('MIT OR ISC AND Zlib')).toEqual({
      type: 'or',
      parts: [
        { type: 'license', id: 'MIT' },
        {
          type: 'and',
          parts: [
            { type: 'license', id: 'ISC' },
            { type: 'license', id: 'Zlib' },
          ],
        },
      ],
    });
  });

  it('rejects text that is not an expression', () => {
    for (const bad of [
      '',
      'SEE LICENSE IN LICENSE.txt',
      'SIL OPEN FONT LICENSE',
      '(MIT',
      'MIT OR',
      'AND MIT',
      'MIT WITH',
      'MIT, ISC',
    ]) {
      expect(parseExpression(bad), bad).toBeNull();
    }
  });

  it('elects the first acceptable alternative of an OR', () => {
    expect(check('(MPL-2.0 OR Apache-2.0)')).toEqual({
      ok: true,
      elected: ['Apache-2.0'],
      rejected: [],
    });
    expect(check('(MIT OR GPL-3.0-or-later)').elected).toEqual(['MIT']);
    expect(check('BSD-2-Clause OR MIT OR Apache-2.0').elected).toEqual(['BSD-2-Clause']);
  });

  it('needs every part of an AND', () => {
    expect(check('(MIT AND Zlib)')).toEqual({ ok: true, elected: ['MIT', 'Zlib'], rejected: [] });
    expect(check('MIT AND GPL-2.0-only')).toEqual({
      ok: false,
      elected: [],
      rejected: ['GPL-2.0-only'],
    });
  });

  it('names every rejected licence when no alternative is acceptable', () => {
    expect(check('GPL-2.0-only OR AGPL-3.0-or-later').rejected).toEqual([
      'GPL-2.0-only',
      'AGPL-3.0-or-later',
    ]);
  });

  it('does not treat an exception clause or a "+" as the plain licence', () => {
    expect(check('GPL-2.0-only WITH Classpath-exception-2.0').ok).toBe(false);
    expect(check('Apache-2.0 WITH LLVM-exception').ok).toBe(false);
    expect(check('GPL-2.0+').ok).toBe(false);
  });
});

/* -------------------------------------------------------------------------- */
/* The policy                                                                  */
/* -------------------------------------------------------------------------- */

describe('licence policy', () => {
  it('accepts only permissive licences', () => {
    const copyleft =
      /^(A?GPL|LGPL|MPL|EPL|CDDL|SSPL|OSL|EUPL|CC-BY-SA|CC-BY-NC|BUSL|Elastic|Commons-Clause)/;
    for (const id of policy.PERMISSIVE_LICENSES.keys()) {
      expect(id, id).not.toMatch(copyleft);
      expect(parseExpression(id), id).toEqual({ type: 'license', id });
    }
  });

  it('records every copyleft exception for one exact version, with its reason', () => {
    expect(policy.COPYLEFT_EXCEPTIONS.map((item) => item.name)).toEqual([
      'Liberation Sans',
      'LAME',
      'libheif-js',
    ]);
    for (const item of policy.COPYLEFT_EXCEPTIONS) {
      // Exact, as upstream numbers it: LAME's is 3.100.
      expect(item.version, item.name).toMatch(/^\d+\.\d+(\.\d+)?$/);
      expect(item.reason.length, item.name).toBeGreaterThan(60);
      expect(item.served, item.name).toMatch(/^vendor\/[a-z0-9/_-]+\/$/);
      expect(['package', 'bundled'], item.name).toContain(item.kind);
    }
  });

  it('names native binaries by family, never one built for WebAssembly', () => {
    const named = (name) => policy.NATIVE_BINARIES.some((entry) => entry.name.test(name));
    for (const name of [
      '@next/swc-linux-x64-gnu',
      '@next/swc-win32-arm64-msvc',
      '@img/sharp-linux-x64',
      '@img/sharp-libvips-linuxmusl-x64',
      '@napi-rs/canvas-linux-x64-gnu',
      '@next/safe-image-optimization-linux-x64-gnu',
    ])
      expect(named(name), name).toBe(true);
    for (const name of [
      '@img/sharp-wasm32',
      '@img/sharp-webcontainers-wasm32',
      '@next/safe-image-optimization-freebsd-wasm',
      '@next/swc-wasm-web',
      '@napi-rs/canvas',
      'sharp',
    ])
      expect(named(name), name).toBe(false);
    for (const entry of policy.NATIVE_BINARIES) expect(entry.reason.length).toBeGreaterThan(20);
  });

  it('allows the LGPL only as separate files, each entry complete', () => {
    const separate = policy.COPYLEFT_EXCEPTIONS.filter((item) => /^LGPL-/.test(item.license));
    expect(separate.map((item) => item.name)).toEqual(['LAME', 'libheif-js']);
    for (const item of separate) {
      expect(item.form, item.name).toBe(policy.SEPARATE_FILE.form);
      expect(item.condition, item.name).toBe(
        'Served as a separate unmodified file; never imported into a bundle.',
      );
      expect(item.files.length, item.name).toBeGreaterThan(0);
      expect(item.copyright.length, item.name).toBeGreaterThan(0);
    }
    for (const id of ['GPL-3.0-only', 'AGPL-3.0-or-later', 'MPL-2.0', 'LGPL-3.0-linking-exception'])
      expect(policy.SEPARATE_FILE.licenses.test(id), id).toBe(false);
  });

  it('pins the copyleft packages to those exact versions in package.json', () => {
    for (const item of policy.COPYLEFT_EXCEPTIONS.filter((entry) => entry.kind === 'package')) {
      expect(rootPackage.dependencies[item.name], item.name).toBe(item.version);
    }
  });
});

/* -------------------------------------------------------------------------- */
/* The gate, on made-up packages                                               */
/* -------------------------------------------------------------------------- */

function fake(name, license, extra = {}) {
  const { version = '1.0.0', direct = true, requiredBy = ['package.json'], ...pkg } = extra;
  return {
    name,
    version,
    dir: '/nowhere',
    direct,
    requiredBy,
    pkg: { name, version, ...(license === undefined ? {} : { license }), ...pkg },
  };
}

const testPolicy = {
  PERMISSIVE_LICENSES: policy.PERMISSIVE_LICENSES,
  COPYLEFT_EXCEPTIONS: [
    {
      kind: 'package',
      name: 'engine-core',
      version: '2.0.0',
      license: 'GPL-2.0-or-later',
      engine: 'engine',
      served: 'vendor/engine/core/',
      reason: 'test',
    },
  ],
  LICENSE_CORRECTIONS: [
    { name: 'old-font', declared: 'SIL OPEN FONT LICENSE', license: 'OFL-1.1', evidence: 'x' },
  ],
};
const testEngines = {
  engine: {
    packages: [{ name: 'engine-core', version: '2.0.0' }],
    components: [{ id: 'codec', name: 'Codec', license: 'GPL-2.0-or-later', copyleft: true }],
  },
};
const basePackages = [
  fake('engine-core', 'GPL-2.0-or-later', { version: '2.0.0' }),
  fake('old-font', 'SIL OPEN FONT LICENSE'),
];

describe('licence gate', () => {
  it('passes permissive packages and records what was elected', () => {
    expect(assessPackage(fake('a', 'MIT'), testPolicy)).toMatchObject({
      status: 'permissive',
      elected: ['MIT'],
    });
    expect(assessPackage(fake('b', '(MPL-2.0 OR Apache-2.0)'), testPolicy)).toMatchObject({
      status: 'permissive',
      declared: '(MPL-2.0 OR Apache-2.0)',
      elected: ['Apache-2.0'],
    });
  });

  it.each([
    ['AGPL-3.0-or-later', /AGPL-3\.0-or-later is not on the list of accepted permissive licences/],
    ['GPL-3.0-only', /GPL-3\.0-only is not on the list/],
    ['LGPL-2.1-or-later', /LGPL-2\.1-or-later is not on the list/],
    ['MPL-2.0', /MPL-2\.0 is not on the list/],
    ['SSPL-1.0', /SSPL-1\.0 is not on the list/],
    ['UNLICENSED', /UNLICENSED is not on the list/],
    ['GPL-2.0-only OR LGPL-3.0-only', /GPL-2\.0-only, LGPL-3\.0-only are not on the list/],
    ['SEE LICENSE IN LICENSE.md', /is not an SPDX licence expression/],
    [undefined, /declares no licence/],
  ])('rejects a package licensed %s', (license, problem) => {
    const assessment = assessPackage(fake('risky', license), testPolicy);
    expect(assessment.status).toBe('violation');
    expect(assessment.problem).toMatch(problem);
  });

  it('allows a copyleft package only as the named exception, at the recorded version', () => {
    expect(assessPackage(basePackages[0], testPolicy)).toMatchObject({
      status: 'exception',
      elected: ['GPL-2.0-or-later'],
    });

    const upgraded = assessPackage(
      fake('engine-core', 'GPL-2.0-or-later', { version: '2.1.0' }),
      testPolicy,
    );
    expect(upgraded.status).toBe('violation');
    expect(upgraded.problem).toMatch(/covers version 2\.0\.0 only, and 2\.1\.0 is installed/);

    const relicensed = assessPackage(
      fake('engine-core', 'AGPL-3.0-only', { version: '2.0.0' }),
      testPolicy,
    );
    expect(relicensed.status).toBe('violation');
    expect(relicensed.problem).toMatch(/recorded for the licence GPL-2\.0-or-later/);

    // The same licence on any other package is still refused.
    expect(assessPackage(fake('other-core', 'GPL-2.0-or-later'), testPolicy).status).toBe(
      'violation',
    );
  });

  it('applies a correction only while the package declares exactly what was reviewed', () => {
    expect(assessPackage(basePackages[1], testPolicy)).toMatchObject({
      status: 'permissive',
      license: 'OFL-1.1',
      elected: ['OFL-1.1'],
    });
    expect(assessPackage(fake('old-font', 'Proprietary Font License'), testPolicy).status).toBe(
      'violation',
    );
  });

  it('is clean for a tree that follows the rules', () => {
    const result = runGate(
      { packages: [...basePackages, fake('lib', 'MIT')], engines: testEngines },
      testPolicy,
    );
    expect(result.violations).toEqual([]);
    expect(result.problems).toEqual([]);
  });

  it('reports exceptions and corrections that no longer match anything', () => {
    const result = runGate({ packages: [fake('lib', 'MIT')], engines: testEngines }, testPolicy);
    expect(result.problems.join('\n')).toMatch(
      /COPYLEFT_EXCEPTIONS still names engine-core, which is no longer installed/,
    );
    expect(result.problems.join('\n')).toMatch(/LICENSE_CORRECTIONS has an entry for old-font/);
  });

  it('requires a source record that matches each copyleft exception', () => {
    const noRecord = runGate({ packages: basePackages, engines: {} }, testPolicy);
    expect(noRecord.problems.join('\n')).toMatch(/has no source record for it under "engine"/);

    const stale = runGate(
      {
        packages: basePackages,
        engines: {
          engine: { packages: [{ name: 'engine-core', version: '1.9.0' }], components: [] },
        },
      },
      testPolicy,
    );
    expect(stale.problems.join('\n')).toMatch(
      /the exception covers 2\.0\.0 but third-party\/engines\.json describes 1\.9\.0/,
    );
  });

  it('refuses copyleft material inside an engine that no exception names', () => {
    const engines = {
      ...testEngines,
      viewer: {
        packages: [{ name: 'viewer', version: '1.0.0' }],
        components: [{ id: 'fonts', name: 'Some Fonts', license: 'GPL-2.0', copyleft: true }],
      },
    };
    const result = runGate({ packages: basePackages, engines }, testPolicy);
    expect(result.problems).toEqual([
      'Some Fonts (GPL-2.0) is part of the "viewer" engine, and no entry in COPYLEFT_EXCEPTIONS covers it.',
    ]);

    const withException = {
      ...testPolicy,
      COPYLEFT_EXCEPTIONS: [
        ...testPolicy.COPYLEFT_EXCEPTIONS,
        {
          kind: 'bundled',
          name: 'Some Fonts',
          version: '1.0',
          license: 'GPL-2.0',
          within: 'viewer',
          engine: 'viewer',
          component: 'fonts',
          served: 'vendor/viewer/fonts/',
          reason: 'test',
        },
      ],
    };
    engines.viewer.components[0].version = '1.0';
    expect(runGate({ packages: basePackages, engines }, withException).problems).toEqual([]);

    engines.viewer.components[0].version = '2.0';
    expect(runGate({ packages: basePackages, engines }, withException).problems).toEqual([
      'Some Fonts: the exception records 1.0 under GPL-2.0, but third-party/engines.json says 2.0 under GPL-2.0.',
    ]);
  });

  it('refuses a copyleft licence text served from a folder no exception covers', () => {
    const gpl = '\t\t    GNU GENERAL PUBLIC LICENSE\n\t\t       Version 2, June 1991\n';
    const vendorNotices = [
      { path: 'vendor/engine/core/LICENSE.txt', content: gpl },
      { path: 'vendor/viewer/fonts/LICENSE_FONTS.txt', content: gpl },
      { path: 'vendor/viewer/LICENSE.txt', content: 'MIT License\n\nPermission is hereby granted' },
    ];
    const result = runGate(
      { packages: basePackages, engines: testEngines, vendorNotices },
      testPolicy,
    );
    expect(result.problems).toEqual([
      'public/vendor/viewer/fonts/LICENSE_FONTS.txt contains the GNU General Public License, so something beside it is copyleft, but no entry in COPYLEFT_EXCEPTIONS covers that folder.',
    ]);
  });

  describe('the separate-file form for the LGPL', () => {
    const lgplEngines = {
      codec: {
        packages: [{ name: 'codec-wasm', version: '1.0.0' }],
        components: [
          {
            id: 'libcodec',
            name: 'libcodec',
            version: '1.0.0',
            license: 'LGPL-3.0-or-later',
            copyleft: true,
            repository: 'https://github.com/example/libcodec',
          },
        ],
      },
    };
    const lgpl = {
      kind: 'package',
      form: 'separate-file',
      name: 'codec-wasm',
      version: '1.0.0',
      license: 'LGPL-3.0-or-later',
      engine: 'codec',
      served: 'vendor/codec/',
      files: ['vendor/codec/codec.wasm'],
      condition: policy.SEPARATE_FILE.condition,
      copyright: [
        { component: 'libcodec', notice: 'Copyright (c) 2026 A. Author', file: 'codec.h' },
      ],
      reason: 'test',
    };
    const withLgpl = (exception, extraPackages = []) => ({
      packages: [
        ...basePackages,
        fake('codec-wasm', exception.license, { version: '1.0.0' }),
        ...extraPackages,
      ],
      engines: { ...testEngines, ...lgplEngines },
      policy: {
        ...testPolicy,
        COPYLEFT_EXCEPTIONS: [...testPolicy.COPYLEFT_EXCEPTIONS, exception],
      },
    });
    const problemsOf = (exception, extraPackages) => {
      const { packages, engines, policy: rules } = withLgpl(exception, extraPackages);
      return runGate({ packages, engines }, rules).problems;
    };

    it('accepts an LGPL library that names its files, its notice and the condition', () => {
      expect(problemsOf(lgpl)).toEqual([]);
      const { packages, policy: rules } = withLgpl(lgpl);
      expect(assessPackage(packages.at(-1), rules)).toMatchObject({ status: 'exception' });
    });

    it('is open to the LGPL only: GPL, AGPL and MPL stay refused', () => {
      for (const license of ['GPL-3.0-or-later', 'AGPL-3.0-only', 'MPL-2.0', 'GPL-2.0-only']) {
        expect(problemsOf({ ...lgpl, license }), license).toEqual([
          `codec-wasm: the separate-file form is for the GNU LGPL only, and ${license} is not the LGPL. GPL, AGPL and MPL are not allowed in any form.`,
        ]);
      }
      for (const license of ['LGPL-2.0-or-later', 'LGPL-2.1-only', 'LGPL-3.0', 'LGPL-2.1+']) {
        expect(problemsOf({ ...lgpl, license }), license).toEqual([]);
      }
    });

    it('requires the LGPL to take this form', () => {
      const { form: _form, ...bare } = lgpl;
      expect(problemsOf(bare)).toEqual([
        `codec-wasm is under LGPL-3.0-or-later, and the LGPL may only ship as a separate file: give its entry in COPYLEFT_EXCEPTIONS form: 'separate-file' and what that form asks for.`,
      ]);
      expect(problemsOf({ ...lgpl, form: 'bundle' })).toEqual([
        'codec-wasm: COPYLEFT_EXCEPTIONS knows no form "bundle".',
      ]);
    });

    it('holds the entry to the condition, its files and its copyright notice', () => {
      expect(problemsOf({ ...lgpl, condition: 'Bundled where convenient.' })).toEqual([
        `codec-wasm: its condition must read "${policy.SEPARATE_FILE.condition}" word for word, as the separate-file policy requires.`,
      ]);
      expect(problemsOf({ ...lgpl, files: [] })).toEqual([
        'codec-wasm: name the served files that hold it in "files".',
      ]);
      expect(problemsOf({ ...lgpl, files: ['vendor/other/codec.wasm', 'vendor/codec/'] })).toEqual([
        'codec-wasm: vendor/other/codec.wasm is not a file inside vendor/codec/.',
        'codec-wasm: vendor/codec/ is not a file inside vendor/codec/.',
      ]);
      expect(problemsOf({ ...lgpl, copyright: [] })).toEqual([
        'codec-wasm: record its copyright notice in "copyright".',
      ]);
      expect(
        problemsOf({ ...lgpl, copyright: [{ component: 'nothing', notice: 'x', file: 'y' }] }),
      ).toEqual([
        'codec-wasm: each copyright entry needs a notice, the file it was read from, and a component of the "codec" engine with a source repository.',
      ]);
    });

    it('for LGPL code inside a permissive package, needs that package installed and recorded', () => {
      const bundled = {
        ...lgpl,
        kind: 'bundled',
        name: 'libcodec',
        within: 'codec-wasm',
        component: 'libcodec',
      };
      const engines = { ...testEngines, ...lgplEngines };
      const rules = {
        ...testPolicy,
        COPYLEFT_EXCEPTIONS: [...testPolicy.COPYLEFT_EXCEPTIONS, bundled],
      };
      const packages = [...basePackages, fake('codec-wasm', 'MIT', { version: '1.0.0' })];
      expect(runGate({ packages, engines }, rules).problems).toEqual([]);
      expect(runGate({ packages: basePackages, engines }, rules).problems).toEqual([
        'libcodec: the package it comes in, codec-wasm, is not installed.',
      ]);
      const unrecorded = { ...engines, codec: { ...engines.codec, packages: [] } };
      expect(runGate({ packages, engines: unrecorded }, rules).problems).toEqual([
        'libcodec: third-party/engines.json does not list codec-wasm as a package of the "codec" engine.',
      ]);
    });

    it('leaves an LGPL package with no exception refused, as one that would be bundled', () => {
      const { packages, engines } = withLgpl(lgpl);
      const result = runGate({ packages, engines }, testPolicy);
      expect(result.violations.map(({ entry }) => entry.name)).toEqual(['codec-wasm']);
    });
  });

  it('recognises full copyleft texts but not a passing mention', () => {
    expect(copyleftTextIn('GNU LESSER GENERAL PUBLIC LICENSE\n   Version 2.1, February 1999')).toBe(
      'the GNU Lesser General Public License',
    );
    expect(copyleftTextIn('GNU LIBRARY GENERAL PUBLIC LICENSE\n Version 2, June 1991')).toBe(
      'the GNU Lesser General Public License',
    );
    expect(copyleftTextIn('GNU AFFERO GENERAL PUBLIC LICENSE\nVersion 3, 19 November 2007')).toBe(
      'the GNU Affero General Public License',
    );
    expect(copyleftTextIn('Mozilla Public License Version 2.0\n=====')).toBe(
      'the Mozilla Public License',
    );
    expect(
      copyleftTextIn('This license is compatible with the GNU General Public License version 3.'),
    ).toBeNull();
    expect(copyleftTextIn('Permission is hereby granted, free of charge')).toBeNull();
  });

  it('names the package, its licence, who needs it and how to proceed', () => {
    const packages = [
      ...basePackages,
      fake('ua-parser-js', 'AGPL-3.0-or-later', { version: '2.0.10' }),
      fake('deep-dep', 'GPL-3.0-only', {
        version: '0.4.1',
        direct: false,
        requiredBy: ['some-tool-lib@3.2.0'],
      }),
    ];
    const result = runGate({ packages, engines: testEngines }, testPolicy);
    expect(result.violations.map(({ entry }) => entry.name)).toEqual(['ua-parser-js', 'deep-dep']);

    const message = formatGateFailure(result);
    expect(message).toContain('Licence gate: 2 packages cannot be shipped to browsers');
    expect(message).toContain('ua-parser-js@2.0.10');
    expect(message).toContain('licence:      AGPL-3.0-or-later');
    expect(message).toContain('required by:  package.json (a direct dependency)');
    expect(message).toContain('deep-dep@0.4.1');
    expect(message).toContain('licence:      GPL-3.0-only');
    expect(message).toContain('required by:  some-tool-lib@3.2.0');
    expect(message).toContain('What to do');
    expect(message).toContain('COPYLEFT_EXCEPTIONS in scripts/licenses/policy.mjs');
    expect(message).toContain('docs/DEPENDENCIES.md');
  });
});

/* -------------------------------------------------------------------------- */
/* Walking an installed tree                                                   */
/* -------------------------------------------------------------------------- */

const temporary = [];
afterEach(() => {
  for (const dir of temporary.splice(0)) rmSync(dir, { recursive: true, force: true });
});

function makeProject(rootPkg, installed) {
  const root = mkdtempSync(path.join(tmpdir(), 'licence-tree-'));
  temporary.push(root);
  writeFileSync(path.join(root, 'package.json'), JSON.stringify({ name: 'site', ...rootPkg }));
  for (const [where, pkg, files = {}] of installed) {
    const dir = path.join(root, ...where.split('/'));
    mkdirSync(dir, { recursive: true });
    writeFileSync(path.join(dir, 'package.json'), JSON.stringify(pkg));
    for (const [name, content] of Object.entries(files))
      writeFileSync(path.join(dir, name), content);
  }
  return root;
}

const nativePolicy = {
  NATIVE_BINARIES: [
    { name: /^native-bin$/, licenses: ['LGPL-3.0-or-later'], reason: 'test' },
    { name: /^tool-bin-[a-z0-9-]+$/, licenses: ['MIT'], reason: 'test' },
  ],
};

describe('walkProductionTree', () => {
  it('follows dependencies, installed optional ones and required peers, and nothing else', () => {
    const root = makeProject(
      {
        dependencies: { app: '1.0.0', '@scope/kit': '2.0.0' },
        devDependencies: { tester: '1.0.0' },
      },
      [
        [
          'node_modules/app',
          {
            name: 'app',
            version: '1.0.0',
            license: 'MIT',
            dependencies: { leaf: '^1.0.0' },
            optionalDependencies: { 'native-bin': '1.0.0', 'not-installed': '1.0.0' },
            peerDependencies: { host: '*', 'types-only': '*' },
            peerDependenciesMeta: { 'types-only': { optional: true } },
          },
        ],
        // A nested copy wins over the top-level one, as it does for Node.
        ['node_modules/app/node_modules/leaf', { name: 'leaf', version: '1.5.0', license: 'ISC' }],
        ['node_modules/leaf', { name: 'leaf', version: '9.0.0', license: 'GPL-3.0-only' }],
        ['node_modules/host', { name: 'host', version: '3.0.0', license: 'MIT' }],
        ['node_modules/types-only', { name: 'types-only', version: '1.0.0', license: 'GPL-3.0' }],
        [
          'node_modules/native-bin',
          { name: 'native-bin', version: '1.0.0', license: 'LGPL-3.0-or-later', os: ['darwin'] },
        ],
        [
          'node_modules/@scope/kit',
          {
            name: '@scope/kit',
            version: '2.0.0',
            license: 'Apache-2.0',
            dependencies: { host: '*' },
          },
        ],
        ['node_modules/tester', { name: 'tester', version: '1.0.0', license: 'GPL-3.0-only' }],
      ],
    );

    const { packages, native } = walkProductionTree(root, nativePolicy);
    expect(packages.map((entry) => `${entry.name}@${entry.version}`)).toEqual([
      '@scope/kit@2.0.0',
      'app@1.0.0',
      'host@3.0.0',
      'leaf@1.5.0',
    ]);
    expect(packages.find((entry) => entry.name === 'app')).toMatchObject({
      direct: true,
      requiredBy: ['package.json'],
    });
    expect(packages.find((entry) => entry.name === 'host')).toMatchObject({
      direct: false,
      requiredBy: ['@scope/kit@2.0.0', 'app@1.0.0'],
    });
    expect(native.map((entry) => entry.name)).toEqual(['native-bin']);
  });

  it('leaves out only the native binaries policy names, reached as optional dependencies', () => {
    const darwin = { os: ['darwin'], cpu: ['arm64'] };
    const root = makeProject({ dependencies: { wrapper: '1.0.0', tool: '1.0.0' } }, [
      // A direct dependency is always checked, platform field or not.
      [
        'node_modules/wrapper',
        { name: 'wrapper', version: '1.0.0', license: 'GPL-3.0-only', ...darwin },
      ],
      [
        'node_modules/tool',
        {
          name: 'tool',
          version: '1.0.0',
          license: 'MIT',
          optionalDependencies: {
            'tool-bin-darwin-arm64': '1.0.0',
            'tool-bin-wasm32-wasi': '1.0.0',
            'other-bin': '1.0.0',
            'native-bin': '1.0.0',
          },
          dependencies: { 'tool-bin-linux-x64': '1.0.0' },
        },
      ],
      [
        'node_modules/tool-bin-darwin-arm64',
        {
          name: 'tool-bin-darwin-arm64',
          version: '1.0.0',
          license: 'MIT',
          ...darwin,
          dependencies: { 'agpl-child': '1.0.0' },
        },
      ],
      // WebAssembly runs in a browser.
      [
        'node_modules/tool-bin-wasm32-wasi',
        { name: 'tool-bin-wasm32-wasi', version: '1.0.0', license: 'MIT', cpu: ['wasm32'] },
      ],
      // Named by no entry.
      [
        'node_modules/other-bin',
        { name: 'other-bin', version: '1.0.0', license: 'MIT', ...darwin },
      ],
      // Named, but under another licence than the one recorded.
      [
        'node_modules/native-bin',
        { name: 'native-bin', version: '1.0.0', license: 'AGPL-3.0-only', ...darwin },
      ],
      // Named, but a required dependency.
      [
        'node_modules/tool-bin-linux-x64',
        { name: 'tool-bin-linux-x64', version: '1.0.0', license: 'MIT', os: ['linux'] },
      ],
      [
        'node_modules/agpl-child',
        { name: 'agpl-child', version: '1.0.0', license: 'AGPL-3.0-only' },
      ],
    ]);

    const { packages, native } = walkProductionTree(root, nativePolicy);
    expect(native.map((entry) => entry.name)).toEqual(['tool-bin-darwin-arm64']);
    expect(packages.map((entry) => entry.name)).toEqual([
      'agpl-child',
      'native-bin',
      'other-bin',
      'tool',
      'tool-bin-linux-x64',
      'tool-bin-wasm32-wasi',
      'wrapper',
    ]);
    expect(packages.find((entry) => entry.name === 'agpl-child')?.requiredBy).toEqual([
      'tool-bin-darwin-arm64@1.0.0',
    ]);
    const { violations } = runGate({ packages }, { ...testPolicy, LICENSE_CORRECTIONS: [] });
    expect(violations.map(({ entry }) => entry.name)).toEqual([
      'agpl-child',
      'native-bin',
      'wrapper',
    ]);
  });

  it('stops when a required dependency is not installed', () => {
    const root = makeProject({ dependencies: { app: '1.0.0' } }, [
      ['node_modules/app', { name: 'app', version: '1.0.0', dependencies: { missing: '1.0.0' } }],
    ]);
    expect(() => walkProductionTree(root)).toThrow(
      /app@1\.0\.0 depends on missing, which is not installed/,
    );
    const empty = makeProject({ dependencies: { app: '1.0.0' } }, []);
    expect(() => walkProductionTree(empty)).toThrow(/app is in package\.json but not installed/);
  });

  it('finds licence, notice and patent files, licence first', () => {
    const root = makeProject({}, [
      [
        'pkg',
        { name: 'pkg', version: '1.0.0' },
        {
          NOTICE: '',
          'LICENSE-MPL': '',
          'license.md': '',
          'MIT-LICENSE.txt': '',
          PATENTS: '',
          'README.md': '',
          'licenses.js': '',
          'index.js': '',
          // The collected notices of code a package bundles (prettier, zxcvbn-ts).
          'THIRD-PARTY-NOTICES.md': '',
          'THIRD_PARTY_LICENSES.md': '',
          'ThirdPartyNotices.txt': '',
          NOTICES: '',
          'LICENSES.md': '',
          'third-party-notices.js': '',
          'notices.d.ts': '',
        },
      ],
    ]);
    expect(findNoticeFiles(path.join(root, 'pkg'))).toEqual([
      'LICENSE-MPL',
      'LICENSES.md',
      'license.md',
      'MIT-LICENSE.txt',
      'NOTICE',
      'NOTICES',
      'PATENTS',
      'THIRD-PARTY-NOTICES.md',
      'THIRD_PARTY_LICENSES.md',
      'ThirdPartyNotices.txt',
    ]);
  });

  it('tells a licence file from a notice about other work', () => {
    for (const name of [
      'LICENSE',
      'license.md',
      'LICENCE',
      'COPYING',
      'LICENSE-MIT',
      'MIT-LICENSE.txt',
    ])
      expect(isLicenceFile(name), name).toBe(true);
    for (const name of [
      'NOTICE.md',
      'THIRD_PARTY_LICENSES.md',
      'THIRD-PARTY-NOTICES.md',
      'PATENTS',
    ])
      expect(isLicenceFile(name), name).toBe(false);
  });
});

describe('buildPackageNotice', () => {
  const mit = { declared: 'MIT', license: 'MIT', elected: ['MIT'], status: 'permissive' };

  it('adds the standard licence text when a package ships notices but no licence file', () => {
    const root = makeProject({}, [
      [
        'node_modules/word-data',
        { name: 'word-data', version: '4.1.2', license: 'MIT', author: 'Data Author' },
        {
          'NOTICE.md': 'This package includes data derived from a word list.\n',
          'THIRD_PARTY_LICENSES.md': 'words.json:\n- A corpus\n  License: ODC-BY\n',
        },
      ],
    ]);
    const entry = {
      name: 'word-data',
      version: '4.1.2',
      dir: path.join(root, 'node_modules', 'word-data'),
      pkg: { name: 'word-data', version: '4.1.2', license: 'MIT', author: 'Data Author' },
      direct: true,
    };
    const { text, problems } = buildPackageNotice(entry, mit, {});
    expect(problems).toEqual([]);
    expect(text).toContain('---- NOTICE.md (from the package) ----');
    expect(text).toContain('---- THIRD_PARTY_LICENSES.md (from the package) ----');
    expect(text).toContain('The published package contains no license file.');
    expect(text).toContain('Standard text of the MIT license');
    expect(text).toContain('Permission is hereby granted, free of charge');
  });

  it('keeps the collected notices of the code a package bundles', () => {
    const root = makeProject({}, [
      [
        'node_modules/formatter',
        { name: 'formatter', version: '3.0.0', license: 'MIT' },
        {
          LICENSE:
            'Copyright (c) Formatter Authors\n\nPermission is hereby granted, free of charge',
          'THIRD-PARTY-NOTICES.md': '# Licenses of bundled dependencies\n\n## acorn\n',
        },
      ],
    ]);
    const entry = {
      name: 'formatter',
      version: '3.0.0',
      dir: path.join(root, 'node_modules', 'formatter'),
      pkg: { name: 'formatter', version: '3.0.0', license: 'MIT' },
      direct: true,
    };
    const { text } = buildPackageNotice(entry, mit, {});
    expect(text).toContain('---- THIRD-PARTY-NOTICES.md (from the package) ----');
    expect(text).toContain('## acorn');
    expect(text).not.toContain('Standard text of the MIT license');
  });
});

/* -------------------------------------------------------------------------- */
/* The real tree                                                               */
/* -------------------------------------------------------------------------- */

const real = buildLicenseReport();

describe('the installed dependencies', () => {
  it('pass the licence gate', () => {
    const failure =
      real.gate.violations.length > 0 || real.problems.length > 0
        ? formatGateFailure({ violations: real.gate.violations, problems: real.problems })
        : '';
    expect(failure, failure).toBe('');
  });

  it('are all listed, direct or not', () => {
    const listed = new Set(real.report.packages.map((pkg) => pkg.name));
    for (const name of Object.keys(rootPackage.dependencies)) {
      expect(listed.has(name), `${name} is missing from the licence report`).toBe(true);
    }
    expect(real.report.packages.filter((pkg) => pkg.direct).length).toBe(
      Object.keys(rootPackage.dependencies).length + policy.SHIPPED_DEV_DEPENDENCIES.length,
    );
    // Build tools whose output ships: Tailwind's base styles are in every page's stylesheet.
    for (const name of policy.SHIPPED_DEV_DEPENDENCIES) {
      expect(rootPackage.devDependencies[name], name).toBeDefined();
      expect(listed.has(name), `${name} is missing from the licence report`).toBe(true);
    }
    expect(listed.has('tailwindcss')).toBe(true);
    // Brought in by other packages, and still listed.
    for (const name of ['scheduler', '@swc/helpers', 'pako', 'jszip']) {
      expect(listed.has(name), name).toBe(true);
    }
  });

  it('no longer include the AGPL user-agent parser', () => {
    const names = real.report.packages.map((pkg) => pkg.name);
    expect(names).not.toContain('ua-parser-js');
    expect(names).toContain('bowser');
    expect(real.report.packages.find((pkg) => pkg.name === 'bowser')?.license).toBe('MIT');
    expect(real.report.packages.map((pkg) => pkg.license).join(' ')).not.toMatch(/AGPL/);
  });

  it('mark the copyleft packages, and only those', () => {
    // The one copyleft package is LGPL, served as separate files under project
    // policy (SEPARATE_FILE in policy.mjs).
    expect(real.report.packages.filter((pkg) => pkg.copyleft).map((pkg) => pkg.name)).toEqual([
      'libheif-js',
    ]);
    for (const pkg of real.report.packages.filter((entry) => !entry.copyleft)) {
      for (const id of licenseIds(parseExpression(pkg.license))) {
        expect(policy.PERMISSIVE_LICENSES.has(id), `${pkg.name}: ${id}`).toBe(true);
      }
    }
  });

  it('record the choice made where a package offers several licences', () => {
    expect(real.report.packages.find((pkg) => pkg.name === 'dompurify')).toMatchObject({
      license: 'Apache-2.0',
      declared: 'MPL-2.0 OR Apache-2.0',
    });
    expect(real.report.packages.find((pkg) => pkg.name === 'jszip')).toMatchObject({
      license: 'MIT',
      declared: 'MIT OR GPL-3.0-or-later',
    });
    expect(real.report.packages.find((pkg) => pkg.name === 'geist')).toMatchObject({
      license: 'OFL-1.1',
      declared: 'SIL OPEN FONT LICENSE',
    });
  });

  it('count every package exactly once per licence', () => {
    const total = real.report.counts.reduce((sum, row) => sum + row.packages, 0);
    expect(total).toBe(real.report.packages.length);
    expect(real.report.counts[0].license).toBe('MIT');
  });

  it('have a notice file each, holding the licence text', () => {
    for (const pkg of real.report.packages) {
      const fileName = noticeFileName(pkg.name, pkg.version);
      expect(pkg.notice).toBe(`/${NOTICES_DIR}/${fileName}`);
      const text = real.notices.get(fileName);
      expect(text, pkg.name).toBeDefined();
      expect(
        text.startsWith(`${pkg.name} ${pkg.version}\nLicense: ${pkg.license}\n`),
        pkg.name,
      ).toBe(true);
      // A header alone would not be a notice.
      expect(text.length, pkg.name).toBeGreaterThan(400);
      expect(text, pkg.name).toMatch(/^---- .+ ----$/m);
    }
  });

  it('reproduce the texts their licences require', () => {
    const notice = (name) =>
      real.notices.get(
        noticeFileName(name, real.report.packages.find((pkg) => pkg.name === name).version),
      );
    // Apache-2.0: the licence and the NOTICE file.
    expect(notice('mathjs')).toContain('---- LICENSE (from the package) ----');
    expect(notice('mathjs')).toContain('---- NOTICE (from the package) ----');
    expect(notice('mathjs')).toMatch(/Copyright \(C\) 2013-20\d\d Jos de Jong/);
    expect(notice('@zxcvbn-ts/language-en')).toContain('---- NOTICE.md (from the package) ----');
    // Notices but no licence file: the licence text is still there.
    for (const name of ['@zxcvbn-ts/language-en', '@zxcvbn-ts/language-common']) {
      expect(notice(name), name).toContain('---- THIRD_PARTY_LICENSES.md (from the package) ----');
      expect(notice(name), name).toContain('Permission is hereby granted, free of charge');
    }
    // The notices of the packages prettier bundles into its standalone build.
    expect(notice('prettier')).toContain('---- THIRD-PARTY-NOTICES.md (from the package) ----');
    // OFL: the copyright line and the whole licence.
    expect(notice('geist')).toContain('SIL OPEN FONT LICENSE Version 1.1');
    expect(notice('geist')).toMatch(/Copyright \(c\) 2023 Vercel/);
    // MIT and ISC: the copyright line and the permission notice.
    expect(notice('react')).toMatch(/Copyright \(c\) Meta Platforms/);
    expect(notice('react')).toContain('Permission is hereby granted, free of charge');
    expect(notice('lucide-react')).toMatch(/Copyright \(c\) \d{4} Lucide Icons and Contributors/);
    expect(notice('lucide-react')).toContain('derived from the Feather project');
    // Dual-licensed: both texts as the package ships them.
    expect(notice('dompurify')).toContain('---- LICENSE-MPL (from the package) ----');
    // An engine: its own licence, as the package ships it.
    expect(notice('@neslinesli93/qpdf-wasm')).toContain('---- LICENSE (from the package) ----');
    expect(notice('@neslinesli93/qpdf-wasm')).toContain('ISC License');
    // No licence file in the package: say so, and give the standard text.
    expect(notice('isarray')).toContain('The published package contains no license file.');
    expect(notice('isarray')).toContain('Standard text of the MIT license');
  });

  it('put every notice into the combined file', () => {
    const combined = real.notices.get('THIRD-PARTY-NOTICES.txt');
    expect(real.report.allNotices.bytes).toBe(Buffer.byteLength(combined));
    for (const pkg of real.report.packages) {
      expect(combined, pkg.name).toContain(`\n${pkg.name} ${pkg.version}\nLicense: `);
    }
    expect(combined).toContain('/vendor/qpdf/third-party/qpdf/LICENSE.txt');
  });

  it('list the fonts and the icons', () => {
    expect(real.report.fontsAndIcons.map((entry) => entry.name)).toEqual(['geist', 'lucide-react']);
  });

  it('keep the report free of licence text, so the page stays light', () => {
    const size = Buffer.byteLength(JSON.stringify(real.report));
    expect(size).toBeLessThan(120_000);
    expect(JSON.stringify(real.report)).not.toMatch(
      /Permission is hereby granted|WITHOUT WARRANTY/,
    );
  });
});

/* -------------------------------------------------------------------------- */
/* Copies that Next.js bundles into the pages                                  */
/* -------------------------------------------------------------------------- */

const nextDir = path.join(ROOT, 'node_modules', 'next');
const shippedReact = readFileSync(
  path.join(nextDir, 'dist', 'compiled', 'react', 'cjs', 'react.production.js'),
  'utf8',
).match(/\.version = "([^"]+)"/)?.[1];

describe('the copies inside next', () => {
  const group = real.report.bundled.find((entry) => entry.id === 'next');
  const component = (name) => group?.components.find((entry) => entry.name === name);
  const text = (name) => real.notices.get(component(name).notice.replace(`/${NOTICES_DIR}/`, ''));

  it('are listed, with the versions that ship', () => {
    expect(group?.carrier).toEqual({ name: 'next', version: installedVersion('next') });
    expect(group?.components.map((entry) => entry.name)).toEqual([
      'react',
      'react-dom',
      'scheduler',
      'react-server-dom-turbopack',
      'buffer',
      'ieee754',
      'base64-js',
      'process',
      'events',
      'setimmediate',
      'stream-browserify',
      'util',
      'core-js',
      'whatwg-fetch',
      'object-assign',
    ]);
    // The React the browser runs is next's own, not the one in node_modules.
    expect(shippedReact).toMatch(/^\d+\.\d+\.\d+-canary-/);
    expect(component('react')?.version).toBe(shippedReact);
    expect(component('react-dom')?.version).toBe(shippedReact);
    expect(component('react')?.version).not.toBe(installedVersion('react'));
    expect(real.report.packages.find((pkg) => pkg.name === 'react')?.note).toMatch(
      /does not run this copy/,
    );
  });

  it('carry the licence texts their licences ask for', () => {
    // ieee754's BSD licence asks for its notice in any binary redistribution.
    expect(component('ieee754')?.license).toBe('BSD-3-Clause');
    expect(text('ieee754')).toContain('Copyright 2008 Fair Oaks Labs, Inc.');
    expect(text('ieee754')).toContain('Redistributions in binary form must reproduce');
    expect(text('buffer')).toContain('Feross Aboukhadijeh');
    expect(text('base64-js')).toContain('Jameson Little');
    expect(text('process')).toContain('Roman Shtylman');
    expect(text('core-js')).toContain('Denis Pushkarev');
    expect(text('react')).toContain('Copyright (c) Meta Platforms, Inc. and affiliates.');
    for (const entry of group?.components ?? []) {
      expect(text(entry.name), entry.name).toMatch(
        /Permission is hereby granted|Redistribution and use/,
      );
      expect(real.notices.get('THIRD-PARTY-NOTICES.txt'), entry.name).toContain(
        `\n${entry.name} ${entry.version}\nLicense: ${entry.license}\n`,
      );
    }
  });

  it('match the files in the installed next', () => {
    const bundled = readBundled();
    expect(bundled.next.version).toBe(installedVersion('next'));
    for (const record of bundled.next.components) {
      expect(record.markers?.length, record.id).toBeGreaterThan(0);
      for (const marker of record.markers) {
        expect(
          readFileSync(path.join(nextDir, marker.file), 'utf8').includes(marker.text),
          `${record.id}: "${marker.text}" in next/${marker.file}`,
        ).toBe(true);
      }
      expect(record.versionSource.length, record.id).toBeGreaterThan(20);
      if (record.repository) expect(record.commit, record.id).toMatch(/^[0-9a-f]{40}$/);
    }
  });

  it('stop the build when next is upgraded and the record is not', () => {
    const next = { name: 'next', version: '99.0.0', dir: nextDir, pkg: {} };
    const result = buildBundledNotices([next], readBundled());
    expect(result.groups).toEqual([]);
    expect(result.problems).toEqual([
      expect.stringMatching(/describes what next 16\.5\.0 carries .* but 99\.0\.0 is installed/),
    ]);
    const copyleft = {
      next: {
        ...readBundled().next,
        version: '99.0.0',
        components: [{ ...readBundled().next.components[0], license: 'GPL-3.0-only' }],
      },
    };
    expect(buildBundledNotices([next], copyleft).problems).toEqual([
      'react inside next is recorded under GPL-3.0-only, which is not on the list of accepted permissive licences.',
    ]);
  });
});

describe('firstCopyrightLine', () => {
  it('finds the holder and drops addresses', () => {
    expect(firstCopyrightLine('MIT License\n\nCopyright (c) 2016 Jo Doe <jo@example.org>\n')).toBe(
      'Copyright (c) 2016 Jo Doe',
    );
    expect(firstCopyrightLine(' * Copyright 2014 The Authors. All rights reserved.\n')).toBe(
      'Copyright 2014 The Authors',
    );
    expect(firstCopyrightLine('Copyright (c) Sam Roe (samroe.example.com)')).toBe(
      'Copyright (c) Sam Roe',
    );
    expect(firstCopyrightLine('© 2020 Ana Li (https://ana.example)')).toBe('© 2020 Ana Li');
  });

  it('ignores clauses, headings and template lines', () => {
    expect(
      firstCopyrightLine(
        '  (c) You must retain, in the Source form of any Derivative Works\n   Copyright [yyyy] [name of copyright owner]\nCopyright notice:\nCopyright (c) <year> <copyright holders>\n',
      ),
    ).toBe('');
  });

  it('keeps long lines short', () => {
    const line = firstCopyrightLine(`Copyright (c) 2001-2024 ${'A Very Long Name, '.repeat(12)}`);
    expect(line.length).toBeLessThanOrEqual(120);
    expect(line.endsWith('...')).toBe(true);
  });
});

/* -------------------------------------------------------------------------- */
/* Engine records                                                              */
/* -------------------------------------------------------------------------- */

const engines = readEngines();
const installedVersion = (name) =>
  JSON.parse(
    readFileSync(path.join(ROOT, 'node_modules', ...name.split('/'), 'package.json'), 'utf8'),
  ).version;
const lockfile = loadYaml(readFileSync(path.join(ROOT, 'pnpm-lock.yaml'), 'utf8'));

describe('engine source records', () => {
  it('describe exactly the versions that are installed and locked', () => {
    for (const engine of Object.values(engines)) {
      for (const pkg of engine.packages) {
        expect(installedVersion(pkg.name), pkg.name).toBe(pkg.version);
        expect(lockfile.importers['.'].dependencies[pkg.name].version, pkg.name).toBe(pkg.version);
        expect(pkg.commit, pkg.name).toMatch(/^[0-9a-f]{40}$/);
        expect(pkg.commitSource.length, pkg.name).toBeGreaterThan(20);
      }
    }
  });

  it('give qpdf its repository, commit and build files', () => {
    const { qpdf } = engines;
    expect(qpdf.build.repository).toBe('https://github.com/neslinesli93/qpdf-wasm');
    expect(qpdf.build.files).toEqual([
      'Dockerfile',
      'build.sh',
      'shallow-clone.sh',
      'js',
      'patches',
    ]);
    expect(Object.keys(qpdf.build.commands)).toEqual(['@neslinesli93/qpdf-wasm']);
    expect(qpdf.packages.map((pkg) => pkg.commit)).toEqual([
      'a9a7f0aafa4ce373517fcdb3999e6311e76490c0',
    ]);
  });

  it('show that qpdf was built with its own crypto code, not GnuTLS or OpenSSL', () => {
    const bytes = readFileSync(
      path.join(ROOT, 'node_modules', '@neslinesli93', 'qpdf-wasm', 'dist', 'qpdf.wasm'),
    ).toString('latin1');
    expect(bytes).toContain('QPDFCrypto_native');
    expect(bytes).not.toMatch(/gnutls|openssl/i);
  });

  it('pin every bundled library that has a source to a full commit', () => {
    for (const [id, engine] of Object.entries(engines)) {
      const ids = engine.components.map((component) => component.id);
      expect(new Set(ids).size, id).toBe(ids.length);
      for (const component of engine.components) {
        const where = `${id}/${component.id}`;
        expect(component.license.length, where).toBeGreaterThan(2);
        expect((component.texts ?? component.packageTexts ?? []).length, where).toBeGreaterThan(0);
        if (!component.repository) continue;
        expect(component.repository, where).toMatch(
          /^https:\/\/(github|gitlab)\.com\/[^/]+\/[^/]+$/,
        );
        expect(component.commit, where).toMatch(/^[0-9a-f]{40}$/);
        if (component.refType === 'branch') expect(component.commitDate, where).toMatch(/^\d{4}-/);
      }
    }
  });

  it('match what is inside the binaries that are served', () => {
    for (const [id, engine] of Object.entries(engines)) {
      for (const file of engine.markerFiles ?? []) {
        const bytes = readFileSync(
          path.join(ROOT, 'node_modules', ...file.package.split('/'), file.path),
        );
        for (const marker of engine.markers) {
          const text = typeof marker === 'string' ? marker : marker.text;
          const needle =
            typeof marker === 'string'
              ? Buffer.from(text, 'latin1')
              : Buffer.from(text, 'utf16le').swap16();
          expect(bytes.includes(needle), `${id}: "${text}" in ${file.package}/${file.path}`).toBe(
            true,
          );
        }
      }
    }
  });

  it('keep the stored licence texts exactly as they were downloaded', () => {
    expect(findTextProblems()).toEqual([]);
  });

  it('give each LGPL library its notice, exact version, source, texts and served files', () => {
    expect(real.problems).toEqual([]);
    const manifest = JSON.parse(readFileSync(path.join(ROOT, 'vendor-manifest.json'), 'utf8'));
    // What public/vendor/ will hold, read from where it is copied from.
    const plan = new Map(planVendor().map((file) => [`/vendor/${file.to}`, file]));
    const servedText = (href) => plan.get(href).read().toString('utf8');
    expect(real.report.lgpl.map((notice) => notice.id)).toEqual(['mp3', 'heif']);
    expect(
      real.report.lgpl.map((notice) =>
        notice.libraries.map((library) => [library.name, library.version, library.license]),
      ),
    ).toEqual([
      [['LAME', '3.100', 'LGPL-2.0-or-later']],
      [
        ['libheif', '1.23.5', 'LGPL-3.0-or-later'],
        ['libde265 (HEVC decoder)', '1.0.15', 'LGPL-3.0-or-later'],
      ],
    ]);
    for (const notice of real.report.lgpl) {
      expect(notice.condition).toBe(policy.SEPARATE_FILE.condition);
      for (const file of notice.files) {
        const entry = manifest.files[file.href.replace('/vendor/', '')];
        expect([file.bytes, file.sha256], file.href).toEqual([entry.size, entry.sha256]);
      }
      expect(notice.build.href).toContain(notice.build.commit);
      for (const library of notice.libraries) {
        expect(library.copyright.length, library.name).toBeGreaterThan(0);
        for (const entry of library.copyright) {
          expect(entry.notice, library.name).toMatch(/^Copyright \(c\) \d{4}/);
          expect(entry.href, library.name).toContain(library.source.commit);
        }
        expect(library.source.href).toContain(library.source.commit);
        expect(library.source.basis, library.name).toMatch(/^(tag v|submodule [0-9a-f]{40})/);
        // The texts beside it hold the LGPL and the GPL that version 3 builds on.
        const texts = library.texts.map((text) => servedText(text.href)).join('\n');
        expect(texts, library.name).toMatch(/GNU LESSER GENERAL PUBLIC LICENSE\s+Version 3/);
        expect(texts, library.name).toMatch(/GNU GENERAL PUBLIC LICENSE\s+Version 3/);
      }
    }
  });

  it('link every engine file the page mentions to something that is served', () => {
    expect(real.report.engines.map((engine) => engine.id)).toEqual([
      'pdfjs',
      'qpdf',
      'tesseract',
      'mp3',
      'heif',
    ]);
    const qpdf = real.report.engines[1];
    expect(qpdf.summary).toMatch(/Web Worker/);
    expect(qpdf.components.map((component) => component.name)).toEqual(
      expect.arrayContaining(['qpdf', 'zlib', 'libjpeg-turbo']),
    );
    for (const engine of real.report.engines) {
      for (const pkg of engine.packages) {
        expect(pkg.source.href, pkg.name).toContain(pkg.source.commit);
        expect(
          pkg.texts.map((text) => text.href),
          pkg.name,
        ).toEqual(expect.arrayContaining([`${pkg.folder}LICENSE.txt`, `${pkg.folder}SOURCE.txt`]));
      }
      for (const component of engine.components) {
        expect(component.texts.length, component.name).toBeGreaterThan(0);
        if (component.source) expect(component.source.href).toContain(component.source.commit);
      }
    }
  });
});

/* -------------------------------------------------------------------------- */
/* What client code may import                                                 */
/* -------------------------------------------------------------------------- */

// Unit tests and a tool's own Playwright test (tool.e2e.ts) sit beside the code
// but are never bundled, so they may use devDependencies.
function sourceFiles(dir, pattern = /\.tsx?$/, out = []) {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) sourceFiles(full, pattern, out);
    else if (pattern.test(entry.name) && !/\.(test|e2e)\.tsx?$/.test(entry.name)) out.push(full);
  }
  return out;
}

/**
 * Package specifiers a stylesheet pulls in: `@import`, `@plugin`, `@config`
 * and `@reference` (Tailwind's directives among them) and `url()`. Relative and
 * absolute paths, URLs with a scheme and data are not packages.
 */
function cssImportSpecifiers(css) {
  const text = css.replace(/\/\*[\s\S]*?\*\//g, '');
  const found = [];
  const directive =
    /@(?:import|plugin|config|reference)\s+(?:url\(\s*)?(['"]?)([^'"\s;)]+)\1\s*\)?/g;
  for (const match of text.matchAll(directive)) found.push(match[2]);
  for (const match of text.matchAll(/(?<!@import\s+)url\(\s*(['"]?)([^'")\s]+)\1\s*\)/g))
    found.push(match[2]);
  return [...new Set(found)].filter(
    (specifier) => !/^(?:\.|\/|#|[a-z][a-z0-9+.-]*:)/i.test(specifier),
  );
}

function packageOf(specifier) {
  const [first, second] = specifier.split('/');
  return first.startsWith('@') ? `${first}/${second}` : first;
}

const imports = sourceFiles(path.join(ROOT, 'src')).flatMap((file) =>
  ts
    .preProcessFile(readFileSync(file, 'utf8'), true, true)
    .importedFiles.map((imported) => imported.fileName)
    .filter(
      (specifier) =>
        !specifier.startsWith('.') && !specifier.startsWith('@/') && !specifier.startsWith('node:'),
    )
    .map((specifier) => ({ file: path.relative(ROOT, file), specifier })),
);

const cssImports = sourceFiles(path.join(ROOT, 'src'), /\.css$/).flatMap((file) =>
  cssImportSpecifiers(readFileSync(file, 'utf8')).map((specifier) => ({
    file: path.relative(ROOT, file),
    specifier,
  })),
);

describe('imports in src/', () => {
  it('are read from stylesheets too', () => {
    expect(
      cssImportSpecifiers(
        [
          "@import 'tailwindcss';",
          '@import url("@fontsource/inter/index.css") layer(base);',
          '@plugin "@tailwindcss/typography";',
          "@config '../tailwind.config.js';",
          "@reference './theme.css';",
          '/* @import "commented-out"; */',
          ".a { background: url(some-pkg/img.svg); mask: url('#m'); }",
          '.b { background: url(data:image/png;base64,AAAA) url(https://example.org/x.png); }',
          "@source not '../../vendor';",
        ].join('\n'),
      ),
    ).toEqual([
      'tailwindcss',
      '@fontsource/inter/index.css',
      '@tailwindcss/typography',
      'some-pkg/img.svg',
    ]);
    expect(cssImports.map((entry) => entry.specifier)).toContain('tailwindcss');
  });

  it('from stylesheets only reach packages the licence gate covers', () => {
    const covered = new Set([
      ...Object.keys(rootPackage.dependencies),
      ...policy.SHIPPED_DEV_DEPENDENCIES,
    ]);
    const outside = cssImports
      .filter((entry) => !covered.has(packageOf(entry.specifier)))
      .map((entry) => `${entry.file} imports "${entry.specifier}"`);
    expect(
      outside,
      'A stylesheet under src/ is compiled into what every page loads. A package it imports must be under "dependencies", or a devDependency named in SHIPPED_DEV_DEPENDENCIES in scripts/licenses/policy.mjs.',
    ).toEqual([]);
  });

  it('were found (the scan is looking at real files)', () => {
    expect(imports.length).toBeGreaterThan(50);
    expect(imports.map((entry) => packageOf(entry.specifier))).toContain('react');
  });

  it('only reach packages the licence gate covers: dependencies, never devDependencies', () => {
    const covered = new Set(Object.keys(rootPackage.dependencies));
    const outside = imports
      .filter((entry) => !builtinModules.includes(packageOf(entry.specifier)))
      .filter((entry) => !covered.has(packageOf(entry.specifier)))
      .map((entry) => `${entry.file} imports "${entry.specifier}"`);
    expect(
      outside,
      'Code under src/ can end up in a browser bundle, so it may only import packages listed under "dependencies" in package.json.',
    ).toEqual([]);
  });

  it('never pull a copyleft package into the site bundles', () => {
    // An LGPL library in the separate-file form may not be imported either
    // when it comes inside a permissively licensed package: that package's
    // scripts carry the library too (wasm-media-encoders holds LAME inline).
    const copyleft = new Set(
      policy.COPYLEFT_EXCEPTIONS.flatMap((item) => [
        ...(item.kind === 'package' ? [item.name] : []),
        ...(item.form === policy.SEPARATE_FILE.form && item.within ? [item.within] : []),
      ]),
    );
    expect([...copyleft]).toEqual(['wasm-media-encoders', 'libheif-js']);
    for (const specifier of ['wasm-media-encoders/esnext', 'libheif-js/wasm-bundle', 'libheif-js'])
      expect(copyleft.has(packageOf(specifier)), specifier).toBe(true);
    const offenders = imports
      .filter((entry) => copyleft.has(packageOf(entry.specifier)))
      .map((entry) => `${entry.file} imports "${entry.specifier}"`);
    expect(
      offenders,
      'These packages are separate programs served from /vendor/. Importing one would bundle it into the site.',
    ).toEqual([]);
  });
});

/* -------------------------------------------------------------------------- */
/* The lockfile                                                                */
/* -------------------------------------------------------------------------- */

describe('pnpm-lock.yaml', () => {
  it('records an integrity hash for every package, so no install is unverified', () => {
    const without = Object.entries(lockfile.packages)
      .filter(
        ([, entry]) => !/^sha512-[A-Za-z0-9+/]{86}==$/.test(entry.resolution?.integrity ?? ''),
      )
      .map(([name]) => name);
    expect(without).toEqual([]);
  });

  it('installs xlsx from the tarball in vendor/, whose checksum is pinned three ways', () => {
    const file = 'vendor/xlsx-0.20.3.tgz';
    expect(rootPackage.dependencies.xlsx).toBe(`file:${file}`);
    const integrity = `sha512-${createHash('sha512')
      .update(readFileSync(path.join(ROOT, file)))
      .digest('base64')}`;
    // The value recorded when the tarball was fetched from cdn.sheetjs.com.
    expect(integrity).toBe(
      'sha512-oLDq3jw7AcLqKWH2AhCpVTZl8mf6X2YReP+Neh0SJUzV/BdZYjth94tG5toiMB1PPrYtxOCfaoUCkvtuH+3AJA==',
    );
    expect(lockfile.packages[`xlsx@file:${file}`].resolution.integrity).toBe(integrity);
    expect(installedVersion('xlsx')).toBe('0.20.3');
  });

  it('says where the xlsx tarball is, so a machine with an empty store can install it', () => {
    // Without this field pnpm 11.0.0 asks the npm registry for xlsx 0.20.3,
    // which was never published there, and the install fails with a 404.
    // `lockfileIncludeTarballUrl` in pnpm-workspace.yaml is what makes pnpm write it.
    expect(
      lockfile.packages['xlsx@file:vendor/xlsx-0.20.3.tgz'].resolution.tarball,
      'pnpm dropped the tarball field. Check that pnpm-workspace.yaml still sets lockfileIncludeTarballUrl: true, then run "pnpm install --no-frozen-lockfile".',
    ).toBe('file:vendor/xlsx-0.20.3.tgz');
    expect(readFileSync(path.join(ROOT, 'pnpm-workspace.yaml'), 'utf8')).toMatch(
      /^lockfileIncludeTarballUrl: true$/m,
    );
  });

  it('fetches every other package from the npm registry and nowhere else', () => {
    const elsewhere = Object.entries(lockfile.packages)
      .filter(([name]) => !name.startsWith('xlsx@file:'))
      .filter(([, entry]) => !entry.resolution.tarball?.startsWith('https://registry.npmjs.org/'))
      .map(([name, entry]) => `${name}: ${entry.resolution.tarball ?? 'no tarball recorded'}`);
    expect(
      elsewhere,
      'A dependency installed from a URL or a git repository bypasses the registry and its audit. Vendor the tarball as xlsx is, or use a published package.',
    ).toEqual([]);
  });
});

afterAll(() => {
  for (const dir of temporary.splice(0)) rmSync(dir, { recursive: true, force: true });
});
