import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import {
  buildOffline,
  MISC_FILES,
  OFFLINE_PAGE,
  renderServiceWorker,
  SHELL_PAGES,
  withOfflineNote,
} from './build-offline.mjs';
import {
  createEngineFinder,
  ENGINE_RULES,
  offlineEngines,
  vendorManifest,
} from './lib/engines.mjs';
import { cleanUp, exportTree, tree, url } from './lib/export-fixture.mjs';

afterEach(cleanUp);

describe('preparing the export for offline use', () => {
  it('writes a note that survives being written twice', () => {
    const once = withOfflineNote('<html></html>', { assets: ['/a.js'], engines: [] });
    const twice = withOfflineNote(once, { assets: ['/b.js'], engines: ['pdfjs'] });
    expect(once).toBe('<html></html>\n<!--offline {"assets":["/a.js"],"engines":[]}-->');
    expect(twice).toBe('<html></html>\n<!--offline {"assets":["/b.js"],"engines":["pdfjs"]}-->');
    // Hashed chunk names can contain "--"; only the comment terminator is refused.
    const dashed = withOfflineNote('', { assets: ['/a--b.js'], engines: [] });
    expect(dashed.match(/<!--offline (\{.*?\})-->/)[1]).toBe(
      '{"assets":["/a--b.js"],"engines":[]}',
    );
    expect(() => withOfflineNote('', { assets: ['/a-->b.js'], engines: [] })).toThrow();
  });

  it('puts the configuration in front of the worker source', () => {
    const source = renderServiceWorker('const CONFIG = self.__OFFLINE_CONFIG;', { build: 'b1' });
    expect(source.split('\n')[0]).toBe('self.__OFFLINE_CONFIG = {"build":"b1"};');
  });

  it('annotates every tool page and writes sw.js', () => {
    const out = exportTree();
    const root = tree({
      'src/sw/sw.js': '/* worker */',
      'src/content/categories.ts': "export const CATEGORY_IDS = ['pdf'] as const;",
      'src/tools/pdf/merge-pdf/Tool.tsx':
        "import { openPdf } from '@/lib/vendor/pdfjs';\nimport { decodeHeif } from '@/lib/vendor/heif';",
      'src/tools/pdf/base64/Tool.tsx': 'export default 1;',
      'src/lib/vendor/pdfjs.ts': '',
      'src/lib/vendor/heif.ts': '',
    });
    const rules = ENGINE_RULES;
    // Only pdf.js exists in this miniature export.
    for (const name of Object.keys(rules)) {
      if (name !== 'pdfjs') mkdirSync(path.join(out, 'vendor', name), { recursive: true });
    }
    expect(() => buildOffline({ outDir: out, root, quiet: true })).toThrow(/out of step/);

    const complete = exportTree({
      // merge-pdf reaches HEIF too, which decodes HEIC alone; it takes PDFs, so HEIF does not count.
      'file-index.json': JSON.stringify({
        v: 1,
        tools: [['pdf/merge-pdf', 'Merge', 'Merge', 'edit', 50, ['application/pdf']]],
      }),
      'vendor/qpdf/qpdf.js': '1',
      'vendor/qpdf/qpdf.wasm': '1',
      'vendor/mp3/mp3.wasm': '1',
      'vendor/heif/libheif.js': '1',
      'vendor/heif/libheif.wasm': '1',
      'vendor/tesseract/worker.min.js': '1',
      'vendor/tesseract/lang/eng.traineddata.gz': '1',
      'vendor/tesseract/core/tesseract-core-lstm.wasm.js': '1',
      'vendor/tesseract/core/tesseract-core-simd-lstm.wasm.js': '1',
      'vendor/tesseract/core/tesseract-core-relaxedsimd-lstm.wasm.js': '1',
    });
    const { config, tools, pages } = buildOffline({ outDir: complete, root, quiet: true });
    expect(tools).toBe(2);
    expect(pages).toBe(6);
    expect(config.shell).toEqual(SHELL_PAGES);
    expect(config.offline).toBe(OFFLINE_PAGE);
    expect(config.misc).toEqual(MISC_FILES);
    expect(config.vendor.engines.pdfjs.required).toEqual([
      '/vendor/pdfjs/cmaps/a.bcmap',
      '/vendor/pdfjs/pdf.worker.min.mjs',
    ]);

    const merge = readFileSync(path.join(complete, 'pdf/merge-pdf/index.html'), 'utf8');
    const note = JSON.parse(merge.match(/<!--offline (\{.*\})-->/)[1]);
    expect(note.engines).toEqual(['pdfjs']);
    expect(note.assets).toEqual(
      [
        'merge.js',
        'palette.js',
        'pdf-lib-fonts.js',
        'pdf-lib.js',
        'shell.js',
        'worker-boot.js',
        'worker-code.js',
      ].map(url),
    );
    const base64 = readFileSync(path.join(complete, 'pdf/base64/index.html'), 'utf8');
    expect(JSON.parse(base64.match(/<!--offline (\{.*\})-->/)[1])).toEqual({
      assets: [url('base64.js'), url('palette.js'), url('shell.js')],
      engines: [],
    });
    // Ordinary pages are annotated too: what the site chrome can load later.
    const about = readFileSync(path.join(complete, 'about/index.html'), 'utf8');
    expect(JSON.parse(about.match(/<!--offline (\{.*\})-->/)[1])).toEqual({
      assets: [url('palette.js')],
      engines: [],
    });

    const worker = readFileSync(path.join(complete, 'sw.js'), 'utf8');
    expect(worker.startsWith('self.__OFFLINE_CONFIG = {')).toBe(true);
    expect(worker.endsWith('/* worker */')).toBe(true);

    // Running the step again leaves exactly one note per page.
    buildOffline({ outDir: complete, root, quiet: true });
    const again = readFileSync(path.join(complete, 'pdf/merge-pdf/index.html'), 'utf8');
    expect(again.match(/<!--offline /g)).toHaveLength(1);
    expect(again).toBe(merge);
  });
});

describe('engines', () => {
  it('has a rule for every engine that is copied into public/vendor', () => {
    const copyVendor = readFileSync(new URL('./copy-vendor.mjs', import.meta.url), 'utf8');
    const folders = new Set(
      [...copyVendor.matchAll(/to: '([a-z0-9-]+)\//g)].map((match) => match[1]),
    );
    expect([...folders].sort()).toEqual(Object.keys(ENGINE_RULES).sort());
  });

  it('lets an engine needed for one input kind gate only the routes that take nothing else', () => {
    // HEIF decodes HEIC alone: a HEIC converter waits for it, a JPEG-and-HEIC converter does not.
    expect(offlineEngines(['heif'], ['image/heic'])).toEqual(['heif']);
    expect(offlineEngines(['heif'], ['image:raster'])).toEqual([]);
    expect(offlineEngines(['heif', 'tesseract'], ['image/*'])).toEqual(['tesseract']);
    expect(offlineEngines(['heif'], ['image/heic', 'image/jpeg'])).toEqual([]);
    // A route that takes no files can never be given a HEIC file.
    expect(offlineEngines(['heif'], [])).toEqual([]);
    // Engines without onlyFor always count, whatever the route takes.
    expect(offlineEngines(['pdfjs', 'qpdf'], [])).toEqual(['pdfjs', 'qpdf']);
    expect(ENGINE_RULES.heif.onlyFor).toEqual(['image/heic']);
  });

  it('lets an engine needed for one output kind gate only routes that produce nothing else', () => {
    // LAME writes MP3 alone: dedicated MP3 routes wait for it, WAV-or-MP3 routes do not.
    expect(offlineEngines(['mp3'], ['audio/*'], ['audio/mpeg'])).toEqual(['mp3']);
    expect(offlineEngines(['mp3'], ['video/*'], ['audio/mpeg'])).toEqual(['mp3']);
    expect(offlineEngines(['mp3'], ['video/*'], ['audio/wav', 'audio/mpeg'])).toEqual([]);
    expect(offlineEngines(['mp3'], ['audio/*'], [])).toEqual([]);
    expect(ENGINE_RULES.mp3.onlyProduces).toEqual(['audio/mpeg']);
  });

  it('expands rules to URLs and versions the set by content', () => {
    const vendor = tree({
      'pdfjs/pdf.worker.min.mjs': 'a',
      'pdfjs/cmaps/x.bcmap': 'b',
    });
    const rules = { pdfjs: { required: '*', oneOf: [] } };
    const first = vendorManifest(vendor, rules);
    expect(first.engines.pdfjs).toEqual({
      required: ['/vendor/pdfjs/cmaps/x.bcmap', '/vendor/pdfjs/pdf.worker.min.mjs'],
      oneOf: [],
    });
    writeFileSync(path.join(vendor, 'pdfjs/cmaps/x.bcmap'), 'changed');
    expect(vendorManifest(vendor, rules).version).not.toBe(first.version);
  });

  it('leaves the licence texts and source records beside an engine out of every rule', () => {
    const vendor = tree({
      'pdfjs/pdf.worker.min.mjs': 'a',
      'pdfjs/LICENSE.txt': 'licence',
      'pdfjs/wasm/LICENSE_OPENJPEG.txt': 'licence',
      'qpdf/qpdf.wasm': 'a',
      'qpdf/SOURCE.txt': 'source',
      'qpdf/third-party/zlib/README.txt': 'licence',
    });
    const rules = {
      pdfjs: { required: '*', oneOf: [] },
      qpdf: { required: ['qpdf.wasm'], oneOf: [] },
    };
    expect(vendorManifest(vendor, rules).engines).toEqual({
      pdfjs: { required: ['/vendor/pdfjs/pdf.worker.min.mjs'], oneOf: [] },
      qpdf: { required: ['/vendor/qpdf/qpdf.wasm'], oneOf: [] },
    });
  });

  it('rejects a folder without a rule, and a rule that does not match the files', () => {
    const vendor = tree({ 'duck/duck.wasm': 'a', 'qpdf/qpdf.wasm': 'a', 'qpdf/stray.js': 'a' });
    const rules = { qpdf: { required: ['qpdf.wasm', 'missing.js'], oneOf: [] } };
    expect(() => vendorManifest(vendor, rules)).toThrow(
      /vendor\/duck\/ has no offline rule[\s\S]*missing\.js is in its rule but not on disk[\s\S]*stray\.js is on disk but in neither/,
    );
  });

  it('finds the engines a tool reaches, directly or through shared code', () => {
    const root = tree({
      'src/lib/vendor/qpdf.ts': "import './urls';",
      'src/lib/vendor/pdfjs.ts': '',
      'src/lib/vendor/urls.ts': '',
      'src/lib/pdf-security.ts': "export { runQpdf } from './vendor/qpdf';",
      'src/shells/index.ts': "export * from './FileShell';",
      'src/shells/FileShell.tsx': "import { a } from '@/lib/cx';",
      'src/lib/cx.ts': '',
      'src/tools/pdf/protect/Tool.tsx':
        "import { x } from './logic';\nimport { FileShell } from '@/shells';",
      'src/tools/pdf/protect/logic.ts': "const load = () => import('@/lib/pdf-security');",
      'src/tools/pdf/view/Tool.tsx': "import { openPdf } from '@/lib/vendor/pdfjs';",
      'src/tools/pdf/view/logic.test.ts': "import '@/lib/vendor/qpdf';",
      'src/tools/text/count/Tool.tsx': "import { FileShell } from '@/shells';",
    });
    const rules = { pdfjs: {}, qpdf: {} };
    const find = createEngineFinder(root, rules);
    expect(find('pdf', 'protect')).toEqual(['qpdf']);
    // Test files do not ship, so what they import does not count.
    expect(find('pdf', 'view')).toEqual(['pdfjs']);
    expect(find('text', 'count')).toEqual([]);
    expect(find('text', 'missing')).toEqual([]);
  });
});
