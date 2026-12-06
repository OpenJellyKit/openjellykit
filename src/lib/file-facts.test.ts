import { describe, expect, it } from 'vitest';
import { MAX_WHOLE_TEXT_BYTES, SNIFF_BYTES } from './file-detect';
import {
  duplicateGroups,
  jsonErrorIndex,
  readFacts,
  withMediaProbe,
  withSignal,
  type FileFacts,
} from './file-facts';
import {
  be32,
  bytes,
  fileOf,
  gif,
  isoMedia,
  jpeg,
  le16,
  le32,
  pdf,
  png,
  sparseFile,
  textFile,
  tiff,
  wav,
  webpExtended,
  zip,
} from './file.fixtures';

const facts = (name: string, content: Parameters<typeof bytes>[0]) =>
  readFacts(fileOf(name, content));

describe('PDF facts', () => {
  it('reads the version and an exact page count from a small file', async () => {
    const result = await facts(
      'a.pdf',
      pdf('2 0 obj\n<< /Type /Pages /Kids [3 0 R 4 0 R 5 0 R] /Count 3 >>\nendobj', '1.4'),
    );
    expect(result).toMatchObject({ kind: 'application/pdf', pdfVersion: '1.4', pages: 3 });
    expect(result.pagesApprox).toBe(false);
    expect(result.summary).toEqual(['3 pages', 'PDF 1.4']);
    expect(result.signals).toContain('multiPage');
    expect(result.signals).not.toContain('manyPages');
  });

  it('takes the largest count when the page tree is nested, in either order of keys', async () => {
    const result = await facts(
      'a.pdf',
      pdf(
        '2 0 obj << /Count 120 /Kids [3 0 R] /Type /Pages >> endobj\n3 0 obj << /Type /Pages /Count 60 >> endobj',
      ),
    );
    expect(result.pages).toBe(120);
    expect(result.signals).toContain('manyPages');
  });

  it('trusts a linearised file’s own page count', async () => {
    const result = await facts(
      'a.pdf',
      pdf('1 0 obj\n<< /Linearized 1 /L 5000 /O 4 /E 900 /N 200 /T 4800 >>\nendobj'),
    );
    expect(result.pages).toBe(200);
    expect(result.pagesApprox).toBeUndefined();
    expect(result.summary[0]).toBe('200 pages');
  });

  it('marks the count approximate when only the ends of a large file were read', async () => {
    const body = `2 0 obj << /Type /Pages /Count 12 >> endobj\n${'% padding\n'.repeat(20_000)}`;
    const result = await facts('a.pdf', pdf(body));
    expect(result.pages).toBe(12);
    expect(result.pagesApprox).toBe(true);
    expect(result.summary[0]).toBe('about 12 pages');
  });

  it('says nothing about pages when the tree is out of sight', async () => {
    const result = await facts(
      'a.pdf',
      pdf('4 0 obj << /Type /ObjStm /N 9 >> stream\nxxxx\nendstream endobj'),
    );
    expect(result.pages).toBeUndefined();
    expect(result.summary).toEqual(['PDF 1.7']);
  });

  it('notices encryption, forms, outlines and attachments', async () => {
    const result = await facts(
      'a.pdf',
      pdf(
        '1 0 obj << /AcroForm 5 0 R /Outlines 6 0 R /Names << /EmbeddedFiles 7 0 R >> >> endobj\ntrailer << /Encrypt 9 0 R >>',
      ),
    );
    expect(result.signals).toEqual(
      expect.arrayContaining(['encrypted', 'hasForm', 'hasOutline', 'hasAttachments']),
    );
  });

  it('guesses a scan only from pictures with no fonts in plain sight', async () => {
    const scan = await facts(
      'a.pdf',
      pdf('5 0 obj << /Type /XObject /Subtype /Image /Width 2480 >> endobj'),
    );
    expect(scan.signals).toContain('scanned');
    const typed = await facts(
      'a.pdf',
      pdf('5 0 obj << /Subtype /Image >> endobj 6 0 obj << /Type /Font >> endobj'),
    );
    expect(typed.signals).not.toContain('scanned');
    const packed = await facts(
      'a.pdf',
      pdf('5 0 obj << /Subtype /Image >> endobj 6 0 obj << /Type /ObjStm >> endobj'),
    );
    expect(packed.signals).not.toContain('scanned');
  });

  it('calls a PDF of 10 MB or more large', async () => {
    const head = bytes(pdf('x'));
    expect((await readFacts(sparseFile('a.pdf', 10 * 1024 ** 2, head))).signals).toContain('large');
    expect((await readFacts(sparseFile('a.pdf', 10 * 1024 ** 2 - 1, head))).signals).not.toContain(
      'large',
    );
  });
});

describe('image facts', () => {
  it('reads PNG size, transparency, EXIF and animation from its chunks', async () => {
    const plain = await facts('a.png', png(640, 480));
    expect(plain).toMatchObject({ width: 640, height: 480 });
    expect(plain.summary).toEqual(['640 × 480']);
    expect(plain.signals).toEqual(expect.arrayContaining(['landscape']));
    expect(plain.signals).not.toContain('transparent');

    expect((await facts('a.png', png(10, 20, { colorType: 6 }))).signals).toEqual(
      expect.arrayContaining(['transparent', 'portrait', 'small']),
    );
    expect(
      (await facts('a.png', png(10, 10, { colorType: 3, chunks: [['tRNS', [0]]] }))).signals,
    ).toContain('transparent');
    expect((await facts('a.png', png(10, 10, { chunks: [['eXIf', [0]]] }))).signals).toContain(
      'hasExif',
    );
    const animated = await facts(
      'a.png',
      png(10, 10, { chunks: [['acTL', [...be32(4), ...be32(0)]]] }),
    );
    expect(animated.frames).toBe(4);
    expect(animated.signals).toContain('animated');
    expect(animated.summary).toEqual(['10 × 10', 'animated']);
  });

  it('spots a screenshot by name or by an exact screen size, unless it has EXIF', async () => {
    expect((await facts('Screenshot 2026-12-01 at 10.00.png', png(900, 700))).signals).toContain(
      'screenshot',
    );
    expect((await facts('IMG_0001.png', png(1170, 2532))).signals).toContain('screenshot');
    expect((await facts('IMG_0001.png', png(2532, 1170))).signals).toContain('screenshot');
    expect((await facts('chart.png', png(900, 700))).signals).not.toContain('screenshot');
    expect(
      (await facts('IMG.png', png(1170, 2532, { chunks: [['eXIf', [0]]] }))).signals,
    ).not.toContain('screenshot');
    expect((await facts('Screenshot.jpg', jpeg(1920, 1080))).signals).not.toContain('screenshot');
  });

  it('reads JPEG size, and finds EXIF and a location', async () => {
    expect(await facts('a.jpg', jpeg(4000, 3000))).toMatchObject({ width: 4000, height: 3000 });
    const plain = await facts('a.jpg', jpeg(4000, 3000));
    expect(plain.signals).not.toContain('hasExif');
    const exif = await facts('a.jpg', jpeg(4000, 3000, [[0x010f, 0]]));
    expect(exif.signals).toContain('hasExif');
    expect(exif.signals).not.toContain('hasGps');
    const located = await facts('a.jpg', jpeg(4000, 3000, [[0x8825, 26]]));
    expect(located.signals).toEqual(expect.arrayContaining(['hasExif', 'hasGps']));
  });

  it('reports a sideways JPEG the way a viewer shows it', async () => {
    const turned = await facts('a.jpg', jpeg(4000, 3000, [[0x0112, 6]]));
    expect(turned).toMatchObject({ width: 3000, height: 4000 });
    expect(turned.signals).toContain('portrait');
  });

  it('tells a still GIF from an animated one', async () => {
    const still = await facts('a.gif', gif(32, 16, 1));
    expect(still).toMatchObject({ width: 32, height: 16 });
    expect(still.signals).toContain('static');
    expect(still.signals).not.toContain('animated');
    const moving = await facts('a.gif', gif(32, 16, 3));
    expect(moving.signals).toContain('animated');
    expect(moving.signals).not.toContain('static');
  });

  it('reads WebP size and flags in all three encodings', async () => {
    const extended = await facts('a.webp', webpExtended(300, 200, 0x10 | 0x02 | 0x08));
    expect(extended).toMatchObject({ width: 300, height: 200 });
    expect(extended.signals).toEqual(
      expect.arrayContaining(['animated', 'transparent', 'hasExif']),
    );

    const lossy = await facts(
      'a.webp',
      bytes(
        'RIFF',
        le32(30),
        'WEBP',
        'VP8 ',
        le32(18),
        [0, 0, 0],
        [0x9d, 0x01, 0x2a],
        le16(320),
        le16(240),
      ),
    );
    expect(lossy).toMatchObject({ width: 320, height: 240 });

    // 14 bits of width-1, 14 of height-1, then the alpha bit.
    const packed = (500 - 1) | ((250 - 1) << 14) | (1 << 28);
    const lossless = await facts(
      'a.webp',
      bytes('RIFF', le32(20), 'WEBP', 'VP8L', le32(8), [0x2f], le32(packed)),
    );
    expect(lossless).toMatchObject({ width: 500, height: 250 });
    expect(lossless.signals).toContain('transparent');
  });

  it('reads the largest image size out of a HEIC or AVIF', async () => {
    const boxes = [
      bytes('ispe', [0, 0, 0, 0], be32(160), be32(120)),
      bytes('ispe', [0, 0, 0, 0], be32(4032), be32(3024)),
    ];
    expect(await facts('a.heic', isoMedia('heic', ['mif1'], boxes))).toMatchObject({
      kind: 'image/heic',
      width: 4032,
      height: 3024,
    });
    expect(await facts('a.avif', isoMedia('avif', [], boxes))).toMatchObject({
      kind: 'image/avif',
      width: 4032,
    });
  });

  it('reads TIFF size, and a second directory means more pages', async () => {
    const one = await facts(
      'a.tif',
      bytes(
        tiff([
          [256, 1200],
          [257, 800],
        ]),
      ),
    );
    expect(one).toMatchObject({ width: 1200, height: 800 });
    expect(one.signals).not.toContain('multiPage');
    const two = await facts(
      'a.tif',
      bytes(
        tiff(
          [
            [256, 1200],
            [257, 800],
          ],
          400,
        ),
      ),
    );
    expect(two.signals).toContain('multiPage');
  });

  it('reads bitmap, icon and Photoshop sizes', async () => {
    const bmp = bytes('BM', le32(70), le32(0), le32(54), le32(40), le32(64), le32(-48 >>> 0));
    expect(await facts('a.bmp', bmp)).toMatchObject({ width: 64, height: 48 });
    const ico = bytes(
      [0, 0, 1, 0],
      le16(2),
      [16, 16, 0, 0],
      le16(1),
      le16(32),
      le32(0),
      le32(38),
      [0, 0, 0, 0],
      le16(1),
      le16(32),
      le32(0),
      le32(38),
    );
    expect(await facts('a.ico', ico)).toMatchObject({ width: 256, height: 256 });
    const psd = bytes('8BPS', [0, 1], [0, 0, 0, 0, 0, 0], [0, 3], be32(600), be32(800));
    expect(await facts('a.psd', psd)).toMatchObject({ width: 800, height: 600 });
  });

  it('reads an SVG’s size from its attributes or its view box, and notices scripts', async () => {
    expect(await facts('a.svg', '<svg width="120" height="80px"></svg>')).toMatchObject({
      width: 120,
      height: 80,
    });
    expect(await facts('a.svg', '<svg viewBox="0 0 24 12"></svg>')).toMatchObject({
      width: 24,
      height: 12,
    });
    expect((await facts('a.svg', '<svg width="100%"></svg>')).width).toBeUndefined();
    expect((await facts('a.svg', '<svg><circle r="1"/></svg>')).signals).not.toContain(
      'svgHasScripts',
    );
    for (const hostile of [
      '<svg><script>alert(1)</script></svg>',
      '<svg><rect onclick="x()"/></svg>',
      '<svg><a href="javascript:x()">a</a></svg>',
    ]) {
      expect((await facts('a.svg', hostile)).signals, hostile).toContain('svgHasScripts');
    }
  });

  it('applies the size and shape thresholds', async () => {
    expect((await facts('a.png', png(256, 256))).signals).toContain('small');
    expect((await facts('a.png', png(257, 256))).signals).not.toContain('small');
    expect((await facts('a.png', png(2500, 1000))).signals).toContain('panorama');
    expect((await facts('a.png', png(2499, 1000))).signals).not.toContain('panorama');
    expect((await facts('a.png', png(5001, 5000))).signals).toContain('large');
    expect((await facts('a.png', png(5000, 5000))).signals).not.toContain('large');
    const square = await facts('a.png', png(500, 500));
    expect(square.signals).not.toContain('landscape');
    expect(square.signals).not.toContain('portrait');
    const heavy = await readFacts(sparseFile('a.jpg', 15 * 1024 ** 2 + 1, jpeg(100, 100)));
    expect(heavy.signals).toContain('large');
  });

  it('never trusts a header that runs off the end of the file', async () => {
    for (const cut of [
      png(10, 10).subarray(0, 12),
      jpeg(10, 10).subarray(0, 5),
      gif(3, 3, 2).subarray(0, 9),
    ]) {
      const result = await facts('a', cut);
      expect(Array.isArray(result.signals)).toBe(true);
    }
  });
});

describe('audio facts', () => {
  it('works out a WAV’s length and channels from its header', async () => {
    const result = await facts('a.wav', wav(90, 2, 44_100));
    expect(result).toMatchObject({ durationSec: 90, channels: 2, sampleRate: 44_100 });
    expect(result.summary).toEqual(['1:30', 'stereo']);
    expect(result.signals).toContain('stereo');
    expect(result.signals).not.toContain('short');
    const brief = await facts('a.wav', wav(14, 1));
    expect(brief.signals).toContain('short');
    expect(brief.summary).toEqual(['0:14', 'mono']);
  });

  it('folds in what the browser measured, without changing the original', () => {
    const before: FileFacts = {
      kind: 'video/mp4',
      confidence: 'content',
      signals: [],
      summary: [],
    };
    const after = withMediaProbe(before, { durationSec: 12, width: 1920, height: 1080 });
    expect(after).toMatchObject({ durationSec: 12, width: 1920, height: 1080 });
    expect(after.summary).toEqual(['1920 × 1080', '0:12']);
    expect(after.signals).toEqual(['short']);
    expect(before.summary).toEqual([]);
    expect(withMediaProbe(before, { failed: true }).signals).toEqual(['undecodable']);
  });

  it('calls audio or video of 200 MB or more large', async () => {
    expect(
      (await readFacts(sparseFile('a.mp4', 200 * 1024 ** 2, isoMedia('isom')))).signals,
    ).toContain('large');
    expect(
      (await readFacts(sparseFile('a.mp4', 199 * 1024 ** 2, isoMedia('isom')))).signals,
    ).not.toContain('large');
  });
});

describe('table facts', () => {
  it('counts rows and columns and names the delimiter', async () => {
    const result = await readFacts(
      textFile('people.csv', 'name,age,city\nAda,36,London\nAlan,41,Wilmslow\n'),
    );
    expect(result).toMatchObject({ kind: 'text/csv', rows: 2, columns: 3, delimiter: ',' });
    expect(result.rowsApprox).toBeUndefined();
    expect(result.summary).toEqual(['2 rows', '3 columns']);
  });

  it('does not count a line break inside quotes as a row', async () => {
    const result = await readFacts(textFile('a.csv', 'id,note\n1,"two\nlines"\n2,plain\n'));
    expect(result.rows).toBe(2);
  });

  it('flags semicolons and reads tabs', async () => {
    const semicolons = await readFacts(textFile('a.csv', 'a;b\n1;2\n3;4\n'));
    expect(semicolons.signals).toContain('semicolonDelimited');
    expect(semicolons.delimiter).toBe(';');
    expect((await readFacts(textFile('a.tsv', 'a\tb\n1\t2\n'))).delimiter).toBe('\t');
  });

  it('reads a table of up to 5 MiB whole for an exact count', async () => {
    const row = 'alpha,beta,gamma\n';
    const text = `a,b,c\n${row.repeat(10_000)}`;
    expect(text.length).toBeGreaterThan(SNIFF_BYTES);
    const result = await readFacts(textFile('a.csv', text));
    expect(result.rows).toBe(10_000);
    expect(result.rowsApprox).toBeUndefined();
  });

  it('estimates rows beyond 5 MiB from the sample, and says so', async () => {
    const row = 'alpha,beta,gamma\n';
    const count = Math.ceil((MAX_WHOLE_TEXT_BYTES + 1000) / row.length);
    const file = textFile('a.csv', row.repeat(count));
    const result = await readFacts(file);
    expect(result.rowsApprox).toBe(true);
    expect(Math.abs((result.rows ?? 0) - count) / count).toBeLessThan(0.01);
    expect(result.signals).toContain('manyRows');
    expect(result.summary[0]).toMatch(/^about /);
  });
});

describe('JSON facts', () => {
  it('describes an array, and notices when it is a table in disguise', async () => {
    const result = await readFacts(textFile('a.json', '[{"a":1},{"a":2},{"a":3}]'));
    expect(result.summary).toEqual(['3 items']);
    expect(result.signals).toContain('arrayOfObjects');
    expect((await readFacts(textFile('a.json', '[1,2,3]'))).signals).not.toContain(
      'arrayOfObjects',
    );
    expect((await readFacts(textFile('a.json', '[]'))).summary).toEqual(['0 items']);
  });

  it('describes an object and recognises well-known shapes', async () => {
    expect((await readFacts(textFile('a.json', '{"a":1,"b":2}'))).summary).toEqual(['2 keys']);
    expect(
      (await readFacts(textFile('api.json', '{"openapi":"3.1.0","paths":{}}'))).signals,
    ).toContain('looksOpenApi');
    expect((await readFacts(textFile('key.json', '{"kty":"RSA","n":"x"}'))).signals).toContain(
      'looksJwk',
    );
    expect((await readFacts(textFile('keys.json', '{"keys":[{"kty":"EC"}]}'))).signals).toContain(
      'looksJwk',
    );
    expect(
      (await readFacts(textFile('tokens.json', '{"color":{"$value":"#fff","$type":"color"}}')))
        .signals,
    ).toContain('looksDesignTokens');
    expect(
      (await readFacts(textFile('map.geojson', '{"type":"FeatureCollection","features":[{},{}]}')))
        .summary,
    ).toEqual(['2 features']);
  });

  it('reports a syntax error with its position, and comments as comments', async () => {
    const broken = await readFacts(textFile('a.json', '{\n  "a": 1,\n  "b": \n}'));
    expect(broken.kind).toBe('application/json');
    expect(broken.signals).toContain('parseError');
    expect(broken.parseErrorAt).toEqual({ line: 4, column: 1 });
    const commented = await readFacts(textFile('a.json', '{\n  // note\n  "a": 1\n}'));
    expect(commented.signals).toContain('jsonWithComments');
    expect(commented.signals).not.toContain('parseError');
  });

  it('counts JSON Lines', async () => {
    const result = await readFacts(textFile('a.ndjson', '{"a":1}\n{"a":2}\n\n{"a":3}\n'));
    expect(result).toMatchObject({ kind: 'application/x-ndjson', rows: 3 });
  });

  it('finds where JSON stops being JSON', () => {
    const valid = [
      '{}',
      '[]',
      ' {"a":[1,2,{"b":null}],"c":"x\\n"} ',
      '"text"',
      '-1.5e+3',
      'true',
      '[[],[[]]]',
    ];
    for (const text of valid) expect(jsonErrorIndex(text), text).toBe(-1);
    const broken: [text: string, at: number][] = [
      ['', 0],
      ['{"a": 1,, }', 8],
      ['{"a" 1}', 5],
      ['[1, 2', 5],
      ['[1 2]', 3],
      ['{"a": 1} x', 9],
      ["{'a': 1}", 1],
      ['[01]', 2],
      ['{"a": tru}', 6],
      ['[1,]', 3],
      ['{"a":1,}', 7],
      ['"line\nbreak"', 0],
      [']', 0],
    ];
    for (const [text, at] of broken) expect(jsonErrorIndex(text), text).toBe(at);
    // No recursion: nesting far deeper than the call stack allows is still checked.
    const deep = 200_000;
    expect(jsonErrorIndex('['.repeat(deep) + ']'.repeat(deep))).toBe(-1);
    expect(jsonErrorIndex('['.repeat(deep))).toBe(deep);
  });
});

describe('text facts', () => {
  it('counts lines and words and finds links and addresses', async () => {
    const result = await readFacts(
      textFile('a.txt', 'Write to ada@example.org\nor see https://example.org/page today.\n'),
    );
    expect(result).toMatchObject({ lines: 2, words: 12, encoding: 'utf-8', lineEnding: 'lf' });
    expect(result.summary).toEqual(['2 lines', '12 words']);
    expect(result.signals).toEqual(expect.arrayContaining(['containsUrls', 'containsEmails']));
  });

  it('reports encoding, byte order mark and line endings', async () => {
    const windows = await readFacts(fileOf('a.txt', bytes([0xef, 0xbb, 0xbf], 'one\r\ntwo\r\n')));
    expect(windows).toMatchObject({ lineEnding: 'crlf', lines: 2 });
    expect(windows.signals).toEqual(expect.arrayContaining(['hasBom', 'crlf']));
    expect(windows.signals).not.toContain('notUtf8');

    const legacy = await readFacts(
      fileOf('a.txt', bytes('caf', [0xe9], ' au lait, s', [0xee], 'l vous pla', [0xee], 't')),
    );
    expect(legacy.encoding).toBe('windows-1252');
    expect(legacy.signals).toContain('notUtf8');
    expect(legacy.summary).toContain('Windows-1252');

    const wide = await readFacts(fileOf('a.txt', bytes([0xff, 0xfe], [0x68, 0, 0x69, 0])));
    expect(wide).toMatchObject({ encoding: 'utf-16le', words: 1 });
    expect(wide.summary).toContain('UTF-16');

    expect((await readFacts(textFile('a.txt', 'a\rb\r'))).lineEnding).toBe('cr');
    expect((await readFacts(textFile('a.txt', 'a\r\nb\nc'))).lineEnding).toBe('mixed');
    expect((await readFacts(textFile('a.txt', 'one line'))).lineEnding).toBeUndefined();
  });

  it('notices Base64, HTML tables and an XML root', async () => {
    expect(
      (await readFacts(textFile('a.txt', `${'QUJD'.repeat(20)}\n${'REVG'.repeat(20)}`))).signals,
    ).toContain('looksBase64');
    expect((await readFacts(textFile('a.txt', 'short words only'))).signals).not.toContain(
      'looksBase64',
    );
    expect(
      (await readFacts(textFile('a.html', '<!doctype html><table><tr><td>1</td></tr></table>')))
        .signals,
    ).toContain('containsTables');
    expect(
      (
        await readFacts(
          textFile('a.xml', '<?xml version="1.0"?>\n<!-- c -->\n<catalog><book/></catalog>'),
        )
      ).summary,
    ).toContain('root <catalog>');
  });

  it('counts only code lines for code, not words', async () => {
    const result = await readFacts(textFile('a.js', 'const a = 1;\nconst b = 2;\n'));
    expect(result.lines).toBe(2);
    expect(result.words).toBeUndefined();
  });
});

describe('hostile input', () => {
  it('reads megabytes built to make a careless pattern crawl, quickly', async () => {
    const started = performance.now();
    const cases: [name: string, text: string][] = [
      ['letters.txt', 'a'.repeat(2_000_000)],
      ['svg.svg', `<svg ${'<svg '.repeat(300_000)}`],
      ['xml.xml', `<?xml version="1.0"?>${'<?'.repeat(500_000)}`],
      ['table.csv', `${'a,'.repeat(400_000)}\n`.repeat(3)],
      ['quotes.csv', `a,b\n${'"'.repeat(1_000_001)}`],
      ['deep.json', '['.repeat(1_500_000)],
      ['pdfish.pdf', `%PDF-1.7\n${'/Type /Pages '.repeat(100_000)}`],
      ['at.txt', `${'@'.repeat(500_000)}`],
      ['urls.txt', 'http://'.repeat(300_000)],
    ];
    for (const [name, text] of cases) {
      const result = await readFacts(textFile(name, text));
      expect(result.kind, name).toBeTruthy();
    }
    // A careless pattern takes minutes on these, and the test would time out. The
    // limit is in seconds only because test machines are shared and often busy:
    // a quiet one reads all nine in well under a second.
    expect(performance.now() - started).toBeLessThan(10_000);
  });

  it('finds an SVG’s size without retrying from every "<svg" in the file', async () => {
    const svg = (body: string) => readFacts(textFile('a.svg', body));
    expect(
      await svg('<svg xmlns="http://www.w3.org/2000/svg" width="24" height="16"/>'),
    ).toMatchObject({ width: 24, height: 16 });
    expect(
      await svg('<?xml version="1.0"?>\n<!-- a comment -->\n<SVG viewBox="0 0 300 150">\n</SVG>'),
    ).toMatchObject({ width: 300, height: 150 });
    // An opening tag that never closes, or runs on for longer than any real one: no size, no crawl.
    const unclosed = await svg(`<svg ${'<svg '.repeat(12_000)}`);
    expect(unclosed.width).toBeUndefined();
    const endless = await svg(`<svg ${'a="b" '.repeat(2_000)}width="24" height="16">`);
    expect(endless.width).toBeUndefined();
  });

  it('survives binary headers that lie about lengths and offsets', async () => {
    const liars = [
      bytes(
        [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a],
        be32(0xffffffff),
        'IHDR',
        be32(1),
        be32(1),
      ),
      bytes([0xff, 0xd8, 0xff, 0xe1, 0xff, 0xff], 'Exif', [0, 0], 'II', le16(42), le32(0xfffffff0)),
      bytes('GIF89a', le16(1), le16(1), [0x87, 0, 0]),
      bytes('RIFF', le32(0xffffffff), 'WAVE', 'fmt ', le32(0xffffffff)),
      bytes('II', le16(42), le32(0x7fffffff)),
      bytes(
        [0, 0, 0, 12],
        'ftyp',
        'heic',
        'ispe',
        [0, 0, 0, 0],
        be32(0xffffffff),
        be32(0xffffffff),
      ),
      bytes(
        [0x50, 0x4b, 5, 6],
        le16(0),
        le16(0),
        le16(0xffff),
        le16(0xffff),
        le32(0xffffffff),
        le32(0xffffffff),
        le16(0),
      ),
    ];
    for (const content of liars) {
      const result = await readFacts(fileOf('liar', content));
      expect(Array.isArray(result.signals)).toBe(true);
      for (const value of [result.width, result.height, result.pages, result.rows]) {
        expect(value === undefined || Number.isFinite(value)).toBe(true);
      }
    }
  });
});

describe('archives and everything else', () => {
  it('reports what is inside a ZIP', async () => {
    const result = await facts(
      'a.zip',
      zip([
        { name: 'a.txt', data: 'hello' },
        { name: 'b.txt', data: 'hi', encrypted: true },
      ]),
    );
    expect(result).toMatchObject({ entries: 2, uncompressedBytes: 7 });
    expect(result.summary).toEqual(['2 files inside']);
    expect(result.signals).toContain('encrypted');
  });

  it('does not describe a Word file as an archive', async () => {
    const result = await facts('a.docx', zip([{ name: 'word/document.xml' }]));
    expect(result.entries).toBe(1);
    expect(result.summary).toEqual([]);
  });

  it('carries empty, unknown and mismatch through as signals', async () => {
    expect((await facts('a.bin', bytes())).signals).toEqual(['empty']);
    expect((await facts('a.bin', bytes([0, 200, 3, 0, 250]))).signals).toContain('unknown');
    const wrong = await facts('holiday.pdf', jpeg(8, 8));
    expect(wrong.signals).toContain('mismatch');
    expect(wrong.extensionKind).toBe('application/pdf');
  });

  it('flags very large files and checksum lists', async () => {
    expect((await readFacts(sparseFile('a.bin', 1024 ** 3 + 1, bytes([0, 1])))).signals).toContain(
      'veryLarge',
    );
    expect((await readFacts(sparseFile('a.bin', 1024 ** 3, bytes([0, 1])))).signals).not.toContain(
      'veryLarge',
    );
    expect((await readFacts(textFile('SHA256SUMS', 'abc  file.iso\n'))).signals).toContain(
      'checksumListPresent',
    );
    expect((await readFacts(textFile('file.iso.sha256', 'abc  file.iso\n'))).signals).toContain(
      'checksumListPresent',
    );
    expect((await readFacts(textFile('notes.txt', 'abc\n'))).signals).not.toContain(
      'checksumListPresent',
    );
  });

  it('keeps no bytes of the file in the result', async () => {
    const result = await facts('a.png', png(10, 10));
    for (const value of Object.values(result)) {
      expect(value instanceof Uint8Array || value instanceof ArrayBuffer).toBe(false);
    }
  });

  it('finds files that are the same, near enough', async () => {
    const all = await Promise.all([
      facts('a.png', png(10, 10)),
      facts('b.txt', 'hello'),
      facts('copy of a.png', png(10, 10)),
      facts('c.png', png(10, 11)),
      facts('empty', bytes()),
    ]);
    expect(duplicateGroups(all)).toEqual([[0, 2]]);
    expect(duplicateGroups([null, all[0] ?? null])).toEqual([]);
  });

  it('adds a signal once', () => {
    const before: FileFacts = {
      kind: 'image/heic',
      confidence: 'content',
      signals: ['hasExif'],
      summary: [],
    };
    const after = withSignal(before, 'undecodable');
    expect(after.signals).toEqual(['hasExif', 'undecodable']);
    expect(withSignal(after, 'undecodable')).toBe(after);
    expect(before.signals).toEqual(['hasExif']);
  });
});
