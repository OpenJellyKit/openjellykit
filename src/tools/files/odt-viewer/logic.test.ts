import { strToU8, zipSync } from 'fflate';
import { describe, expect, it } from 'vitest';
import {
  baseName,
  formatOdfDate,
  htmlFile,
  MAX_ENTRIES,
  MAX_PART_BYTES,
  MAX_TOTAL_BYTES,
  odtReadout,
  readOdt,
} from './logic';
import { buildOdt, buildSampleOdt } from './sample';
import { s } from './strings';

const NS =
  'xmlns:office="urn:oasis:names:tc:opendocument:xmlns:office:1.0" xmlns:style="urn:oasis:names:tc:opendocument:xmlns:style:1.0" xmlns:text="urn:oasis:names:tc:opendocument:xmlns:text:1.0" xmlns:table="urn:oasis:names:tc:opendocument:xmlns:table:1.0" xmlns:draw="urn:oasis:names:tc:opendocument:xmlns:drawing:1.0" xmlns:fo="urn:oasis:names:tc:opendocument:xmlns:xsl-fo-compatible:1.0" xmlns:xlink="http://www.w3.org/1999/xlink" xmlns:svg="urn:oasis:names:tc:opendocument:xmlns:svg-compatible:1.0"';

function content(body: string, automatic = ''): string {
  return `<?xml version="1.0" encoding="UTF-8"?><office:document-content ${NS}><office:automatic-styles>${automatic}</office:automatic-styles><office:body><office:text>${body}</office:text></office:body></office:document-content>`;
}

async function open(body: string, automatic = '', extra: Record<string, string> = {}) {
  return readOdt(await buildOdt({ 'content.xml': content(body, automatic), ...extra }));
}

describe('the sample document', () => {
  it('renders structure, emphasis, lists, tables and footnotes', async () => {
    const document = await readOdt(await buildSampleOdt());
    expect(document.html).toContain(`<h1>${s.sampleTitle}</h1>`);
    expect(document.html).toContain(`<h2>${s.sampleMeetHeading}</h2>`);
    expect(document.html).toContain(`<strong>${s.sampleMeetBold}</strong>`);
    expect(document.html).toContain(`<ul>\n<li><p>${s.sampleBring1}</p></li>`);
    expect(document.html).toContain('<tr><th><p>Time</p></th><th><p>Activity</p></th></tr>');
    expect(document.html).toContain(`<td><p>${s.sampleRow2}</p></td>`);
    expect(document.html).toContain(`${s.sampleClosing}<sup>[1]</sup></p>`);
    expect(document.html).toContain(`<hr>\n<p><sup>[1]</sup> ${s.sampleNote}</p>`);
    expect(document.text).toBe(
      [
        s.sampleTitle,
        s.sampleIntro,
        s.sampleMeetHeading,
        `${s.sampleMeet} ${s.sampleMeetBold} ${s.sampleMeetEnd}`,
        s.sampleBringHeading,
        `• ${s.sampleBring1}`,
        `• ${s.sampleBring2}`,
        `• ${s.sampleBring3}`,
        s.sampleScheduleHeading,
        'Time\tActivity',
        `08:30\t${s.sampleRow1}`,
        `09:00\t${s.sampleRow2}`,
        `12:00\t${s.sampleRow3}`,
        `${s.sampleClosing}[1]`,
        '',
        `[1] ${s.sampleNote}`,
      ].join('\n') + '\n',
    );
    expect(document.meta).toMatchObject({
      title: s.sampleTitle,
      author: s.sampleAuthor,
      created: '2026-03-02T10:15:00',
      modified: '2026-03-09T16:40:00',
      pages: 1,
    });
    expect(document.stats).toMatchObject({
      headings: 4,
      lists: 1,
      tables: 1,
      notes: 1,
      truncated: false,
    });
  });

  it('builds a readout and a standalone HTML file', async () => {
    const document = await readOdt(await buildSampleOdt());
    const readout = odtReadout(document);
    const properties = readout.sections[0];
    expect(properties?.kind === 'rows' && properties.rows.map((row) => row.value)).toEqual([
      s.sampleTitle,
      s.sampleAuthor,
      '2026-03-02 10:15',
      '2026-03-09 16:40',
      '1',
    ]);
    const file = htmlFile(document, 'sample');
    expect(file.startsWith('<!doctype html>')).toBe(true);
    expect(file).toContain(`<title>${s.sampleTitle}</title>`);
    expect(file).toContain(document.html);
  });
});

describe('text and inline content', () => {
  it('collapses white space but keeps text:s, tabs and line breaks', async () => {
    const document = await open(
      '<text:p>a  \n b<text:s text:c="3"/>c<text:tab/>d<text:line-break/>e<text:s/>f</text:p>',
    );
    expect(document.text).toBe('a b   c\td\ne f\n');
    expect(document.html).toBe('<p>a b   c d<br>e f</p>');
  });

  it('escapes markup in the text and keeps Unicode', async () => {
    const document = await open(
      '<text:p>&lt;script&gt;alert(1)&lt;/script&gt; &amp; café 日本語 😀 &#x1F680;</text:p>',
    );
    expect(document.html).toBe(
      '<p>&lt;script&gt;alert(1)&lt;/script&gt; &amp; café 日本語 😀 🚀</p>',
    );
    expect(document.text).toBe('<script>alert(1)</script> & café 日本語 😀 🚀\n');
    expect(document.words).toBe(6);
  });

  it('links only web and mail addresses, and escapes them', async () => {
    const document = await open(
      '<text:p><text:a xlink:href="https://example.com/?a=1&amp;b=&quot;2&quot;">site</text:a> <text:a xlink:href="javascript:alert(1)">bad</text:a> <text:a xlink:href="#Heading">inner</text:a></text:p>',
    );
    expect(document.html).toBe(
      '<p><a href="https://example.com/?a=1&amp;b=&quot;2&quot;">site</a> bad inner</p>',
    );
    expect(document.stats.links).toBe(1);
  });

  it('resolves emphasis through styles, parents and styles.xml', async () => {
    const styles = `<?xml version="1.0"?><office:document-styles ${NS}><office:styles><style:style style:name="Strong" style:family="text"><style:text-properties fo:font-weight="700"/></style:style><style:style style:name="Quote" style:family="paragraph"><style:text-properties fo:font-style="italic"/></style:style></office:styles></office:document-styles>`;
    const automatic =
      '<style:style style:name="T1" style:family="text" style:parent-style-name="Strong"><style:text-properties style:text-underline-style="solid"/></style:style>' +
      '<style:style style:name="T2" style:family="text"><style:text-properties style:text-position="super 58%"/></style:style>' +
      '<style:style style:name="T3" style:family="text"><style:text-properties style:text-position="-33% 58%" style:text-line-through-style="solid"/></style:style>' +
      '<style:style style:name="T4" style:family="text"><style:text-properties fo:font-style="normal"/></style:style>' +
      '<style:style style:name="P1" style:family="paragraph" style:parent-style-name="Quote"/>' +
      '<style:style style:name="L1" style:family="text" style:parent-style-name="L1"/>';
    const document = await open(
      '<text:p><text:span text:style-name="T1">bu</text:span><text:span text:style-name="T2">2</text:span><text:span text:style-name="T3">x</text:span><text:span text:style-name="L1">loop</text:span><text:span text:style-name="Missing">plain</text:span></text:p><text:p text:style-name="P1">it<text:span text:style-name="T4">up</text:span></text:p>',
      automatic,
      { 'styles.xml': styles },
    );
    expect(document.html).toBe(
      '<p><u><strong>bu</strong></u><sup>2</sup><sub><s>x</s></sub>loopplain</p>\n<p><em>it</em>up</p>',
    );
  });

  it('reads elements under any namespace prefix', async () => {
    const odt = await buildOdt({
      'content.xml': `<d:document-content xmlns:d="urn:oasis:names:tc:opendocument:xmlns:office:1.0" xmlns:t="urn:oasis:names:tc:opendocument:xmlns:text:1.0"><d:body><d:text><t:h t:outline-level="9">Deep</t:h><t:p>Body</t:p></d:text></d:body></d:document-content>`,
    });
    const document = await readOdt(odt);
    expect(document.html).toBe('<h6>Deep</h6>\n<p>Body</p>');
  });

  it('keeps field text, skips tracked deletions and counts comments', async () => {
    const document = await open(
      '<text:tracked-changes><text:changed-region text:id="c1"><text:deletion><text:p>removed words</text:p></text:deletion></text:changed-region></text:tracked-changes><text:p>Page <text:page-number>3</text:page-number><office:annotation><text:p>a margin comment</text:p></office:annotation><text:bookmark text:name="x"/>.</text:p>',
    );
    expect(document.text).toBe('Page 3.\n');
    expect(document.stats.comments).toBe(1);
    expect(odtReadout(document).sections).toContainEqual({
      kind: 'note',
      tone: 'info',
      text: s.commentsNote,
    });
  });

  it('marks images and writes text boxes after their paragraph', async () => {
    const document = await open(
      '<text:p>Before<draw:frame draw:name="Pic"><draw:image xlink:href="Pictures/a.png"/><svg:title>Harbour map</svg:title></draw:frame><draw:frame><draw:image xlink:href="Pictures/b.png"/></draw:frame>after<draw:frame><draw:text-box><text:p>Boxed</text:p></draw:text-box></draw:frame></text:p>',
    );
    expect(document.html).toBe(
      `<p>Before<em>${s.imageNamed('Harbour map')}</em><em>${s.image}</em>after</p>\n<p>Boxed</p>`,
    );
    expect(document.text).toBe(`Before${s.imageNamed('Harbour map')}${s.image}after\nBoxed\n`);
    expect(document.stats.images).toBe(2);
  });
});

describe('lists and tables', () => {
  it('numbers ordered lists, nests, and indents the text', async () => {
    const automatic =
      '<text:list-style style:name="N"><text:list-level-style-number text:level="1"/><text:list-level-style-bullet text:level="2"/></text:list-style>';
    const document = await open(
      '<text:list text:style-name="N"><text:list-item text:start-value="3"><text:p>Three</text:p><text:list><text:list-item><text:p>Sub</text:p></text:list-item></text:list></text:list-item><text:list-item><text:p>Four</text:p><text:p>More</text:p></text:list-item></text:list>',
      automatic,
    );
    expect(document.html).toBe(
      '<ol start="3">\n<li><p>Three</p><ul><li><p>Sub</p></li></ul></li>\n<li><p>Four</p><p>More</p></li>\n</ol>',
    );
    expect(document.text).toBe('3. Three\n  • Sub\n4. Four\n  More\n');
  });

  it('continues the numbering of a list interrupted by a paragraph', async () => {
    const automatic =
      '<text:list-style style:name="N"><text:list-level-style-number text:level="1"/></text:list-style>';
    const item = (text: string) => `<text:list-item><text:p>${text}</text:p></text:list-item>`;
    const document = await open(
      `<text:list xml:id="list1" text:style-name="N">${item('One')}${item('Two')}</text:list><text:p>Note</text:p><text:list xml:id="list2" text:continue-list="list1" text:style-name="N">${item('Three')}</text:list><text:p>Again</text:p><text:list text:continue-numbering="true" text:style-name="N">${item('Four')}</text:list><text:list text:style-name="N">${item('Restart')}</text:list>`,
      automatic,
    );
    expect(document.text).toBe('1. One\n2. Two\nNote\n3. Three\nAgain\n4. Four\n1. Restart\n');
    expect(document.html).toContain('<ol start="3">\n<li><p>Three</p></li>');
    expect(document.html).toContain('<ol start="4">\n<li><p>Four</p></li>');
  });

  it('spans and repeats cells, and caps runaway repeats', async () => {
    const document = await open(
      '<table:table><table:table-row><table:table-cell table:number-columns-spanned="2"><text:p>wide</text:p></table:table-cell><table:covered-table-cell/></table:table-row><table:table-row table:number-rows-repeated="2"><table:table-cell table:number-columns-repeated="2"><text:p>x</text:p></table:table-cell></table:table-row><table:table-row table:number-rows-repeated="1048570"><table:table-cell table:number-columns-repeated="1024"/></table:table-row></table:table>',
    );
    expect(
      document.html.startsWith(
        '<table><tbody>\n<tr><td colspan="2"><p>wide</p></td></tr>\n<tr><td><p>x</p></td><td><p>x</p></td></tr>\n<tr><td><p>x</p></td><td><p>x</p></td></tr>',
      ),
    ).toBe(true);
    expect(document.stats.truncated).toBe(true);
    expect(document.html.split('<td></td>').length - 1).toBeLessThanOrEqual(200_000);
    expect(odtReadout(document).sections).toContainEqual({
      kind: 'note',
      tone: 'warn',
      text: s.truncatedNote,
    });
  });
});

describe('hostile and large input', () => {
  it('survives nesting at the XML parser limit', async () => {
    const depth = 900;
    const document = await open(
      `<text:p>${'<text:span>'.repeat(depth)}deep${'</text:span>'.repeat(depth)}</text:p>`,
    );
    expect(document.text).toBe('deep\n');
  });

  it('reads a long document', async () => {
    const paragraphs = Array.from(
      { length: 20_000 },
      (_, index) => `<text:p>Line ${index}</text:p>`,
    );
    const document = await open(paragraphs.join(''));
    expect(document.stats.paragraphs).toBe(20_000);
    expect(document.words).toBe(40_000);
  });

  it('refuses a text part that unpacks to more than the limit', async () => {
    const big = `<text:p>${'a'.repeat(MAX_PART_BYTES)}</text:p>`;
    await expect(open(big)).rejects.toThrow(s.partTooLarge);
  });

  it('refuses a STORED entry whose compressed size exceeds the limit despite a tiny originalSize', async () => {
    const zip = buildRawZip([
      {
        name: 'content.xml',
        data: strToU8(content('<text:p>ok</text:p>')),
        compressedSize: MAX_PART_BYTES + 1,
        uncompressedSize: 10,
      },
    ]);
    await expect(readOdt(zip)).rejects.toThrow(s.partTooLarge);
  });

  it('uses only the first matching XML part when duplicate entry names appear', async () => {
    const zip = buildRawZip([
      { name: 'content.xml', data: strToU8(content('<text:p>First</text:p>')) },
      {
        name: 'content.xml',
        data: strToU8(content('<text:p>Second</text:p>')),
        compressedSize: MAX_PART_BYTES + 1,
        uncompressedSize: MAX_PART_BYTES + 1,
      },
    ]);
    const document = await readOdt(zip);
    expect(document.text).toBe('First\n');
  });

  it('refuses archives whose extracted parts combined exceed MAX_TOTAL_BYTES', async () => {
    const halfPlus = Math.floor(MAX_TOTAL_BYTES / 2) + 1024;
    const zip = buildRawZip([
      {
        name: 'content.xml',
        data: strToU8(content('<text:p>ok</text:p>')),
        compressedSize: halfPlus,
        uncompressedSize: halfPlus,
      },
      {
        name: 'styles.xml',
        data: strToU8('<styles/>'),
        compressedSize: halfPlus,
        uncompressedSize: halfPlus,
      },
    ]);
    await expect(readOdt(zip)).rejects.toThrow(s.partTooLarge);
  });

  it('refuses archives with more than MAX_ENTRIES entries', async () => {
    const entries: RawZipEntry[] = [];
    const empty = new Uint8Array(0);
    for (let i = 0; i <= MAX_ENTRIES; i += 1) {
      entries.push({ name: `f${i}`, data: empty });
    }
    const zip = buildRawZip(entries);
    await expect(readOdt(zip)).rejects.toThrow(s.damaged);
  });

  it('shows an empty document as empty', async () => {
    const document = await open('');
    expect(document.html).toBe('');
    expect(document.text).toBe('\n');
    expect(document.words).toBe(0);
  });
});

type RawZipEntry = {
  name: string;
  data: Uint8Array;
  compressedSize?: number;
  uncompressedSize?: number;
};

/** Builds a minimal STORED ZIP allowing duplicate names and custom central-directory sizes. */
function buildRawZip(entries: RawZipEntry[]): Uint8Array {
  const localParts: Uint8Array[] = [];
  const centralParts: Uint8Array[] = [];
  let offset = 0;
  let centralSize = 0;
  for (const entry of entries) {
    const nameBytes = strToU8(entry.name);
    const local = new Uint8Array(30 + nameBytes.length + entry.data.length);
    const lv = new DataView(local.buffer);
    lv.setUint32(0, 0x04034b50, true);
    lv.setUint16(4, 20, true);
    lv.setUint32(18, entry.data.length, true);
    lv.setUint32(22, entry.data.length, true);
    lv.setUint16(26, nameBytes.length, true);
    local.set(nameBytes, 30);
    local.set(entry.data, 30 + nameBytes.length);
    localParts.push(local);

    const central = new Uint8Array(46 + nameBytes.length);
    const cv = new DataView(central.buffer);
    cv.setUint32(0, 0x02014b50, true);
    cv.setUint16(4, 20, true);
    cv.setUint16(6, 20, true);
    cv.setUint32(20, entry.compressedSize ?? entry.data.length, true);
    cv.setUint32(24, entry.uncompressedSize ?? entry.data.length, true);
    cv.setUint16(28, nameBytes.length, true);
    cv.setUint32(42, offset, true);
    central.set(nameBytes, 46);
    centralParts.push(central);

    offset += local.length;
    centralSize += central.length;
  }
  const eocd = new Uint8Array(22);
  const ev = new DataView(eocd.buffer);
  ev.setUint32(0, 0x06054b50, true);
  ev.setUint16(8, entries.length, true);
  ev.setUint16(10, entries.length, true);
  ev.setUint32(12, centralSize, true);
  ev.setUint32(16, offset, true);

  const out = new Uint8Array(offset + centralSize + 22);
  let cursor = 0;
  for (const part of localParts) {
    out.set(part, cursor);
    cursor += part.length;
  }
  for (const part of centralParts) {
    out.set(part, cursor);
    cursor += part.length;
  }
  out.set(eocd, cursor);
  return out;
}

describe('errors', () => {
  it('explains every refusal', async () => {
    const zip = (files: Record<string, string>) =>
      zipSync(
        Object.fromEntries(Object.entries(files).map(([name, text]) => [name, strToU8(text)])),
      );
    await expect(readOdt(new Uint8Array())).rejects.toThrow(s.emptyFile);
    await expect(readOdt(strToU8('%PDF-1.7'))).rejects.toThrow(s.notZip);
    await expect(readOdt(strToU8('PK\u0003\u0004 not really'))).rejects.toThrow(s.damaged);
    await expect(
      readOdt(zip({ mimetype: 'application/vnd.oasis.opendocument.spreadsheet' })),
    ).rejects.toThrow(s.otherKind(s.kindSpreadsheet));
    await expect(readOdt(zip({ mimetype: 'application/epub+zip' }))).rejects.toThrow(s.notOdf);
    await expect(readOdt(zip({ 'readme.txt': 'hello' }))).rejects.toThrow(s.notOdf);
    await expect(
      readOdt(zip({ mimetype: 'application/vnd.oasis.opendocument.text' })),
    ).rejects.toThrow(s.noContent);
    await expect(
      readOdt(
        await buildOdt({
          'content.xml': 'xx',
          'META-INF/manifest.xml':
            '<manifest:manifest><manifest:file-entry><manifest:encryption-data/></manifest:file-entry></manifest:manifest>',
        }),
      ),
    ).rejects.toThrow(s.encrypted);
    await expect(readOdt(await buildOdt({ 'content.xml': '<a><b></a>' }))).rejects.toThrow(
      s.badXml('content.xml'),
    );
    await expect(
      readOdt(
        await buildOdt({
          'content.xml': `<office:document-content ${NS}><office:body><office:spreadsheet/></office:body></office:document-content>`,
        }),
      ),
    ).rejects.toThrow(s.otherKind(s.kindSpreadsheet));
  });

  it('still reads the text when styles.xml or meta.xml is damaged', async () => {
    const document = await open('<text:p>ok</text:p>', '', {
      'styles.xml': '<broken',
      'meta.xml': '<also broken',
    });
    expect(document.text).toBe('ok\n');
    expect(document.meta.title).toBeNull();
  });
});

describe('helpers', () => {
  it('formats dates and names', () => {
    expect(formatOdfDate('2024-05-01T09:30:12.345')).toBe('2024-05-01 09:30');
    expect(formatOdfDate('2024-05-01')).toBe('2024-05-01');
    expect(formatOdfDate('soon')).toBe('soon');
    expect(baseName('Report.final.odt')).toBe('Report.final');
    expect(baseName('.odt')).toBe('.odt');
  });
});
