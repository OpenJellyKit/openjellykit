import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { ESLint } from 'eslint';
import { beforeAll, describe, expect, it } from 'vitest';

/*
 * The lint configuration is the enforcement of two rules the whole plan rests
 * on: what a tool, an engine and the shared kit may import, and that words
 * people read come from a strings table. These tests run the real
 * eslint.config.mjs against sample files, so a change to the configuration
 * that opens a boundary fails here.
 */

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
let eslint;

beforeAll(() => {
  eslint = new ESLint({ cwd: ROOT });
});

/** Messages of the given rule for `code` as if it were the file at `file`. */
async function lint(file, code, rule) {
  const [result] = await eslint.lintText(code, { filePath: path.join(ROOT, file) });
  return result.messages.filter((message) => message.ruleId === rule);
}

const imports = (file, specifier) =>
  lint(file, `import x from '${specifier}';\nexport default x;\n`, 'no-restricted-imports');

async function expectAllowed(file, specifiers) {
  for (const specifier of specifiers) {
    expect(await imports(file, specifier), `${file} importing ${specifier}`).toEqual([]);
  }
}

/** no-restricted-syntax messages for `import(specifier)` in the file at `file`. */
const dynamicImports = (file, specifier) =>
  lint(
    file,
    `export async function load() {\n  return import(${specifier});\n}\n`,
    'no-restricted-syntax',
  );

async function expectDynamicAllowed(file, specifiers) {
  for (const specifier of specifiers) {
    expect(await dynamicImports(file, `'${specifier}'`), `${file}: import('${specifier}')`).toEqual(
      [],
    );
  }
}

async function expectDynamicForbidden(file, specifiers) {
  for (const specifier of specifiers) {
    expect(
      (await dynamicImports(file, `'${specifier}'`)).length,
      `${file}: import('${specifier}')`,
    ).toBeGreaterThan(0);
  }
}

async function expectForbidden(file, specifiers) {
  for (const specifier of specifiers) {
    expect(
      (await imports(file, specifier)).length,
      `${file} importing ${specifier}`,
    ).toBeGreaterThan(0);
  }
}

const NETWORK_RULE_IDS = [
  'no-restricted-globals',
  'no-restricted-properties',
  'no-restricted-syntax',
];

/** Every network-rule message for `code` as if it were the file at `file`. */
async function networkProblems(file, code) {
  const [result] = await eslint.lintText(code, { filePath: path.join(ROOT, file) });
  return result.messages.filter((message) => NETWORK_RULE_IDS.includes(message.ruleId));
}

/*
 * Ways to reach another server that a tool or an engine must not write. WebRTC
 * matters most: the content security policy does not govern it, so for
 * RTCPeerConnection this rule is the only check there is.
 */
const NETWORK_CALLS = [
  "fetch('/x');",
  "window.fetch('/x');",
  "navigator.sendBeacon('/x', 'd');",
  "window.navigator.sendBeacon('/x', 'd');",
  "globalThis.navigator.sendBeacon('/x');",
  "const nav = navigator; nav.sendBeacon('/x');",
  "navigator['sendBeacon']('/x');",
  'new XMLHttpRequest();',
  'new window.XMLHttpRequest();',
  'new self.XMLHttpRequest();',
  "new globalThis.WebSocket('wss://x.example');",
  "new window.EventSource('/x');",
  "new RTCPeerConnection({ iceServers: [{ urls: 'stun:x.example' }] });",
  'new webkitRTCPeerConnection({});',
  'new window.RTCPeerConnection({});',
  "new WebTransport('https://x.example');",
  "new globalThis.WebTransport('https://x.example');",
  "export const load = () => import('https://x.example/code.js');",
  "export const load = () => import('//x.example/code.js');",
];

/** Code near those calls that sends nothing and must stay allowed. */
const NOT_NETWORK = [
  "navigator.clipboard.writeText('x');",
  "export const u = new URL('./x', location.href);",
  'export const webrtc = typeof globalThis === "object" && "RTCPeerConnection" in globalThis;',
  "export const load = () => import('./strings');",
  "export const load = () => import('papaparse');",
  "export const load = () => import('node:crypto');",
];

describe('what a tool may import', () => {
  const tool = 'src/tools/text/sample/Tool.tsx';
  const logic = 'src/tools/text/sample/logic.ts';
  const worker = 'src/tools/text/sample/sample.worker.ts';

  it('allows the shared kit, shared engines and its own folder', async () => {
    await expectAllowed(tool, [
      'react',
      'lucide-react',
      '@/ui',
      '@/ui/pdf-pages',
      '@/shells',
      '@/lib/errors',
      '@/lib/vendor/pdfjs',
      '@/engines/csv',
      './logic',
      './strings',
      './parts/Preview',
    ]);
  });

  it('forbids another tool, by alias or by relative path', async () => {
    await expectForbidden(tool, [
      '@/tools/text/word-counter/logic',
      '@/tools/code/base64/Tool',
      '../word-counter/logic',
      '../../code/base64/options',
    ]);
  });

  it('forbids leaving its folder by any path that contains ..', async () => {
    await expectForbidden(tool, [
      './../../code/base64/logic',
      './parts/../../word-counter/logic',
      '@/lib/../tools/code/base64/logic',
      '@/lib/../site/registry',
      '@/ui/../site/registry',
    ]);
  });

  it('holds import() to the same boundaries as a static import', async () => {
    for (const file of [tool, logic, worker]) {
      await expectDynamicAllowed(file, ['papaparse', 'pdf-lib', '@/engines/csv', './strings']);
      await expectDynamicForbidden(file, [
        '@/tools/code/base64/logic',
        '@/site/registry',
        '@/generated/registry',
        '@/site.config',
        '@/strings/ui/controls',
        '@/engines/csv/strings',
        '../word-counter/logic',
        './../../code/base64/logic',
        '@/lib/../tools/code/base64/logic',
        'pdfjs-dist',
        '@vercel/analytics',
        '@sentry/browser',
      ]);
      expect(await dynamicImports(file, 'name'), `${file}: import(name)`).toHaveLength(1);
      expect(await dynamicImports(file, '`./${name}`'), `${file}: import(template)`).toHaveLength(
        1,
      );
    }
  });

  it('forbids the site, generated code, content and the shared strings catalogue', async () => {
    await expectForbidden(tool, [
      '@/site/registry',
      '@/app/layout',
      '@/generated/registry',
      '@/content/categories',
      '@/site.config',
      '@/strings/ui/controls',
      '@/strings/shells/text',
    ]);
  });

  it('allows an engine or a UI area only by its name, not by its inner files', async () => {
    await expectForbidden(tool, [
      '@/engines/csv/strings',
      '@/engines/csv/parse',
      '@/ui/pdf-pages/Grid',
    ]);
  });

  it('forbids engine packages and the analytics package', async () => {
    await expectForbidden(tool, [
      'pdfjs-dist',
      'pdfjs-dist/build/pdf.mjs',
      'tesseract.js',
      '@neslinesli93/qpdf-wasm',
      '@neslinesli93/qpdf-wasm/dist/qpdf.js',
      'wasm-media-encoders',
      'wasm-media-encoders/esnext',
      'libheif-js',
      'libheif-js/wasm-bundle',
      '@vercel/analytics',
      '@sentry/browser',
    ]);
  });

  it('keeps logic.ts and workers framework-free, with the same boundaries', async () => {
    for (const file of [logic, worker]) {
      await expectAllowed(file, ['@/lib/errors', '@/engines/csv', './strings', './options']);
      await expectForbidden(file, [
        'react',
        'react-dom',
        '@/ui',
        '@/ui/pdf-pages',
        '@/shells',
        '@/tools/text/word-counter/logic',
        '../word-counter/logic',
        '@/site/registry',
        '@/engines/csv/strings',
        'react-dom/client',
        'react/jsx-runtime',
      ]);
      await expectDynamicForbidden(file, ['react', 'react-dom/client', '@/ui', '@/shells']);
    }
  });

  it('forbids network requests', async () => {
    const globals = await lint(tool, "fetch('/x');\n", 'no-restricted-globals');
    expect(globals).toHaveLength(1);
    const beacon = await lint(tool, "navigator.sendBeacon('/x');\n", 'no-restricted-properties');
    expect(beacon).toHaveLength(1);
  });

  it('forbids every way to reach another server, however it is spelled', async () => {
    for (const file of [tool, logic, worker]) {
      for (const code of NETWORK_CALLS) {
        expect((await networkProblems(file, code)).length, `${file}: ${code}`).toBe(1);
      }
      for (const code of NOT_NETWORK) {
        expect(await networkProblems(file, code), `${file}: ${code}`).toEqual([]);
      }
    }
  });

  it('forbids a module from another address, static or not', async () => {
    await expectForbidden(tool, [
      'https://x.example/code.js',
      '//x.example/code.js',
      'data:text/javascript,0',
    ]);
    await expectAllowed('src/tools/text/sample/logic.test.ts', ['node:crypto']);
  });

  it('forbids the site, generated code and content by their bare names too', async () => {
    for (const file of [tool, logic]) {
      await expectForbidden(file, [
        '@/site',
        '@/app',
        '@/generated',
        '@/content',
        '@/sw',
        '@/tools',
      ]);
    }
  });
});

describe('what an engine may import', () => {
  const engine = 'src/engines/sample/index.ts';

  it('allows the library, other engines by family and its own files', async () => {
    await expectAllowed(engine, [
      '@/lib/errors',
      '@/lib/strings',
      '@/lib/vendor/pdfjs',
      '@/engines/base64',
      './strings',
      './parse',
      'papaparse',
    ]);
  });

  it('forbids React, the UI kit, shells and icons: an engine has no interface', async () => {
    await expectForbidden(engine, [
      'react',
      'react-dom',
      'lucide-react',
      '@/ui',
      '@/ui/pdf-pages',
      '@/shells',
    ]);
  });

  it('never imports a tool', async () => {
    await expectForbidden(engine, ['@/tools/code/base64/logic', '@/tools/code/base64/options']);
  });

  it('reaches another engine only through its public entry', async () => {
    await expectForbidden(engine, [
      '../csv',
      '../csv/strings',
      './../csv/strings',
      '@/engines/csv/strings',
      '@/lib/../ui',
      '@/lib/../tools/code/base64/logic',
    ]);
  });

  it('forbids React entry points other than the package root', async () => {
    await expectForbidden(engine, ['react-dom/client', 'react/jsx-runtime']);
  });

  it('holds import() to the same boundaries as a static import', async () => {
    await expectDynamicAllowed(engine, ['papaparse', '@/engines/base64', './parse']);
    await expectDynamicForbidden(engine, [
      'react',
      'react-dom/client',
      'lucide-react',
      '@/ui',
      '@/tools/code/base64/logic',
      '@/site/registry',
      '@/strings/ui/controls',
      '@/engines/csv/strings',
      './../csv/strings',
      'pdfjs-dist',
    ]);
    expect(await dynamicImports(engine, 'name')).toHaveLength(1);
  });

  it('forbids the site, the catalogue, engine packages and the network', async () => {
    await expectForbidden(engine, [
      '@/site/registry',
      '@/content/categories',
      '@/strings/ui/controls',
      'pdfjs-dist',
      '@vercel/analytics',
      '@sentry/browser',
    ]);
    expect(await lint(engine, "fetch('/x');\n", 'no-restricted-globals')).toHaveLength(1);
  });

  it('forbids every way to reach another server, however it is spelled', async () => {
    for (const code of NETWORK_CALLS) {
      expect((await networkProblems(engine, code)).length, code).toBe(1);
    }
    for (const code of NOT_NETWORK) expect(await networkProblems(engine, code), code).toEqual([]);
    await expectForbidden(engine, [
      'https://x.example/code.js',
      '@/site',
      '@/generated',
      '@/content',
      '@/tools',
    ]);
  });
});

describe('what the kit, a UI area and a shell may import', () => {
  const area = 'src/ui/pdf-pages/Grid.tsx';
  const shell = 'src/shells/FileConverterShell.tsx';

  it('allows the library, engines, the catalogue and the kit', async () => {
    for (const file of [area, shell]) {
      await expectAllowed(file, [
        'react',
        'lucide-react',
        '@/ui',
        '@/lib/errors',
        '@/engines/pdf-pages',
        '@/strings/ui/controls',
        './parts',
      ]);
    }
    await expectAllowed(shell, ['@/ui/pdf-pages']);
  });

  it('never reaches up into a tool or the site', async () => {
    for (const file of [area, shell, 'src/ui/Button.tsx']) {
      await expectForbidden(file, [
        '@/tools/pdf/merge-pdf/logic',
        '@/site/registry',
        '@/generated/registry',
        'next/link',
        '@vercel/analytics',
        '@sentry/browser',
      ]);
    }
  });

  it('keeps shells out of the kit', async () => {
    await expectForbidden(area, ['@/shells', '@/shells/VisualShell']);
    await expectAllowed('src/shells/index.ts', ['./VisualShell']);
  });
});

describe('hard-coded strings', () => {
  const RULE = 'toolbox/no-hardcoded-strings';
  const tool = 'src/tools/text/sample/Tool.tsx';
  const flagged = async (file, code) => (await lint(file, code, RULE)).length;

  it('flags text written into a tool', async () => {
    const cases = [
      'export const a = <p>Drop a file here</p>;',
      'export const a = <Button label="Convert" />;',
      "export const a = field.toggle('Sort keys');",
      "export const a = field.select('Format', { png: 'PNG image' }, 'png');",
      "throw new ToolError('That is not valid JSON.');",
      "toast('Copied');",
      "export const a = { label: 'Monthly payment', value: '12' };",
      "export const a = ['Year', 'Principal paid'];",
      'export const a = (count) => `${count} files left`;',
      "export const a = 'or click to choose';",
      "export const a = 'right now';",
      'export const a = (time) => `in ${time}`;',
      "export const a = (n) => `${n} ${n === 1 ? 'page' : 'pages'}`;",
      'export const a = <img alt="A chart of the result" />;',
    ];
    for (const code of cases) expect(await flagged(tool, code), code).toBeGreaterThan(0);
  });

  it('flags it in logic.ts and in engines too', async () => {
    const code = "throw new ToolError('This archive is empty.');";
    expect(await flagged('src/tools/text/sample/logic.ts', code)).toBe(1);
    expect(await flagged('src/engines/sample/index.ts', code)).toBe(1);
    expect(await flagged('src/shells/Sample.tsx', 'export const a = <p>Working</p>;')).toBe(1);
  });

  it('leaves alone what is not language', async () => {
    const cases = [
      "'use client';",
      "import { field } from '@/lib/fields';",
      'export const a = <div className="flex items-center gap-2" role="img" />;',
      "export const a = { kind: 'rows', tone: 'ok', mime: 'image/png' };",
      "export const a = field.select(s.format, { png: 'PNG', jpeg: 'JPEG' }, 'png');",
      "export const a = value === 'Encode';",
      "export const a = canvas.getContext('2d');",
      "export const a = new TextDecoder('utf-8');",
      "context.font = 'bold 12px sans-serif';",
      'export const a = `${name}.${extension}`;',
      'export const a = code`background: ${value};`;',
      "export const a = (ok) => code`photo.${ok ? 'png' : 'jpg'}`;",
      "export const a = (n) => `${n}${n === 1 ? '' : 's'}`;",
      "export const a = text.split('\\n').join(', ');",
      "export const a = 'UTF-8';",
      'export const a = s.direction;',
      'export const a = <p>{s.dropHere}</p>;',
    ];
    for (const code of cases) expect(await flagged(tool, code), code).toBe(0);
  });

  it('does not apply where the words are meant to live, or to tests', async () => {
    const code = "export const s = { direction: 'Direction', help: 'Uses - and _ instead.' };";
    for (const file of [
      'src/tools/text/sample/strings.ts',
      'src/tools/text/sample/meta.ts',
      'src/tools/text/sample/logic.test.ts',
      'src/tools/text/sample/tool.e2e.ts',
      'src/strings/ui/controls.ts',
      'src/engines/sample/strings.ts',
    ]) {
      expect(await flagged(file, code), file).toBe(0);
    }
  });
});

describe('the one home of each integration that sends anything', () => {
  it('lets only the reporter import the error-reporting library', async () => {
    await expectAllowed('src/site/error-reporter.ts', ['@sentry/browser']);
    for (const file of [
      'src/site/SiteAnalytics.tsx',
      'src/site/SettingsPanel.tsx',
      'src/app/layout.tsx',
      'src/lib/error-reports.ts',
    ]) {
      expect((await imports(file, '@sentry/browser')).length, file).toBeGreaterThan(0);
      expect((await imports(file, '@sentry/core')).length, file).toBeGreaterThan(0);
    }
    expect(
      (await imports('src/site/error-reporter.ts', '@vercel/analytics')).length,
    ).toBeGreaterThan(0);
  });
});
