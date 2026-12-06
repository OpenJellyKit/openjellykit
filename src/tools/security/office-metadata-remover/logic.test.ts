import { strFromU8, strToU8, unzipSync, Zip, ZipDeflate, zipSync, type Zippable } from 'fflate';
import { describe, expect, it } from 'vitest';
import { cleanCore, cleanDocument, describeMetadata, findMetadata, MAX_PART_BYTES } from './logic';
import type { Options } from './options';
import { s } from './strings';
import { crc32, DOS_EPOCH_DATE, readEntries } from './zip';

const DEFAULTS: Options = { anonymise: true, keepTitle: false, keepDates: false };

const DECL = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\r\n';
const CONTENT_TYPES = `${DECL}<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="xml" ContentType="application/xml"/></Types>`;
const CORE = `${DECL}<cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:dcterms="http://purl.org/dc/terms/" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance"><dc:title>Quarterly plan</dc:title><dc:subject>Budget</dc:subject><dc:creator>Zoë Ångström-李</dc:creator><cp:keywords>plan; money</cp:keywords><dc:description>Internal draft, do not share</dc:description><cp:lastModifiedBy>Bob &amp; Co</cp:lastModifiedBy><cp:revision>14</cp:revision><cp:lastPrinted>2024-01-02T03:04:05Z</cp:lastPrinted><dcterms:created xsi:type="dcterms:W3CDTF">2024-01-01T09:00:00Z</dcterms:created><dcterms:modified xsi:type="dcterms:W3CDTF">2024-02-01T09:00:00Z</dcterms:modified><cp:category>Finance</cp:category><cp:contentStatus>Draft</cp:contentStatus><dc:language>en-GB</dc:language></cp:coreProperties>`;
const APP = `${DECL}<Properties xmlns="http://schemas.openxmlformats.org/officeDocument/2006/extended-properties" xmlns:vt="http://schemas.openxmlformats.org/officeDocument/2006/docPropsVTypes"><Template>Contoso Letter.dotx</Template><TotalTime>312</TotalTime><Pages>3</Pages><Words>420</Words><Application>Microsoft Office Word</Application><DocSecurity>0</DocSecurity><Manager>Carol</Manager><Company>Acme Ltd</Company><HyperlinkBase>\\\\server\\share\\</HyperlinkBase><AppVersion>16.0000</AppVersion></Properties>`;
const CUSTOM = `${DECL}<Properties xmlns="http://schemas.openxmlformats.org/officeDocument/2006/custom-properties" xmlns:vt="http://schemas.openxmlformats.org/officeDocument/2006/docPropsVTypes"><property fmtid="{D5CDD505-2E9C-101B-9397-08002B2CF9AE}" pid="2" name="Client"><vt:lpwstr>Secret client</vt:lpwstr></property></Properties>`;
const DOCUMENT = `${DECL}<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:w16du="http://schemas.microsoft.com/office/word/2023/wordml/word16du"><w:body><w:p w:rsidR="00A1B2C3" w:rsidRDefault="00D4E5F6"><w:ins w:id="1" w:author="Zoë Ångström-李" w:date="2024-03-01T10:00:00Z" w16du:dateUtc="2024-03-01T10:00:00Z"><w:r><w:t>new words</w:t></w:r></w:ins><w:del w:id="2" w:author="$&amp; __proto__" w:date="2024-03-02T10:00:00Z"><w:r><w:delText>old</w:delText></w:r></w:del><w:commentRangeStart w:id="0"/><w:r><w:t xml:space="preserve">The author w:author="text" stays.</w:t></w:r><w:r><w:t xml:space="preserve">Set w:rsidR="00FF" and w:date="2020" by hand.</w:t></w:r></w:p></w:body></w:document>`;
const COMMENTS = `${DECL}<w:comments xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:comment w:id="0" w:author="Zoë Ångström-李" w:date="2024-03-01T11:00:00Z" w:initials="ZÅ"><w:p><w:r><w:t>Check this</w:t></w:r></w:p></w:comment></w:comments>`;
const PEOPLE = `${DECL}<w15:people xmlns:w15="http://schemas.microsoft.com/office/word/2012/wordml"><w15:person w15:author="Zoë Ångström-李"><w15:presenceInfo w15:providerId="AD" w15:userId="S::zoe@example.com::1234"/></w15:person></w15:people>`;
const SETTINGS = `${DECL}<w:settings xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><w:zoom w:percent="100"/><w:attachedTemplate r:id="rId1"/><w:rsids><w:rsidRoot w:val="00A1B2C3"/><w:rsid w:val="00A1B2C3"/><w:rsid w:val="00D4E5F6"/></w:rsids></w:settings>`;
const SETTINGS_RELS = `${DECL}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/attachedTemplate" Target="file:///C:\\Users\\zoe\\Templates\\Letter.dotx" TargetMode="External"/><Relationship Id="rId2" Type="http://example.com/other" Target="other.xml"/></Relationships>`;
const IMAGE = Uint8Array.from({ length: 4096 }, (_, i) => (i * 31) % 251);

function docx(extra: Zippable = {}): Uint8Array {
  return zipSync(
    {
      '[Content_Types].xml': strToU8(CONTENT_TYPES),
      'docProps/core.xml': strToU8(CORE),
      'docProps/app.xml': strToU8(APP),
      'docProps/custom.xml': strToU8(CUSTOM),
      'word/document.xml': strToU8(DOCUMENT),
      'word/comments.xml': strToU8(COMMENTS),
      'word/people.xml': strToU8(PEOPLE),
      'word/settings.xml': strToU8(SETTINGS),
      'word/_rels/settings.xml.rels': strToU8(SETTINGS_RELS),
      'word/media/image1.png': [IMAGE, { level: 0 }],
      ...extra,
    },
    { mtime: new Date(2024, 4, 6, 7, 8, 10) },
  );
}

async function cleanToText(input: Uint8Array, options: Partial<Options> = {}) {
  const out = await cleanDocument(input, { ...DEFAULTS, ...options });
  const files = unzipSync(out);
  return {
    out,
    files,
    text: (name: string) => {
      const data = files[name];
      if (!data) throw new Error(`missing ${name}`);
      return strFromU8(data);
    },
  };
}

describe('Word documents', () => {
  it('removes the identifying document properties', async () => {
    const { text } = await cleanToText(docx());
    const core = text('docProps/core.xml');
    for (const gone of [
      'Zoë',
      'Bob',
      '<cp:revision',
      'Internal draft',
      'Quarterly plan',
      'Finance',
      'Draft<',
      '2024-0',
    ]) {
      expect(core).not.toContain(gone);
    }
    expect(core).toContain('<dc:language>en-GB</dc:language>');
    expect(core).toMatch(/^<\?xml[^>]*\?>\r\n<cp:coreProperties [^>]*>.*<\/cp:coreProperties>$/);

    const app = text('docProps/app.xml');
    for (const gone of [
      'Acme',
      'Carol',
      'Contoso',
      'TotalTime',
      'Microsoft',
      'server',
      '16.0000',
    ]) {
      expect(app).not.toContain(gone);
    }
    expect(app).toContain('<Pages>3</Pages>');
    expect(app).toContain('<DocSecurity>0</DocSecurity>');

    expect(text('docProps/custom.xml')).not.toContain('Secret');
    expect(text('docProps/custom.xml')).toContain('<Properties ');
  });

  it('anonymises reviewers consistently across parts, keeping their changes', async () => {
    const { text } = await cleanToText(docx());
    const doc = text('word/document.xml');
    expect(doc).toContain(`w:author="${s.authorAlias(1)}"`);
    expect(doc).toContain(`w:author="${s.authorAlias(2)}"`);
    expect(doc).not.toContain('Zoë');
    expect(doc).not.toContain('__proto__');
    expect(doc).toContain('<w:t>new words</w:t>');
    expect(doc).toContain('<w:delText>old</w:delText>');
    // Text that merely looks like an attribute is content, and stays.
    expect(doc).toContain('The author w:author="text" stays.');

    const comments = text('word/comments.xml');
    expect(comments).toContain(`w:author="${s.authorAlias(1)}"`);
    expect(comments).toContain(`w:initials="${s.authorInitials(1)}"`);
    expect(comments).toContain('Check this');

    const people = text('word/people.xml');
    expect(people).toContain(`w15:author="${s.authorAlias(1)}"`);
    expect(people).not.toContain('zoe@example.com');
    expect(people).not.toContain('presenceInfo');
  });

  it('removes revision ids, dates and the template path', async () => {
    const { text } = await cleanToText(docx());
    const doc = text('word/document.xml');
    expect(doc.replace(/<w:t[ >][^<]*<\/w:t>/g, '')).not.toMatch(/rsid|w:date|dateUtc/);
    // Text that merely looks like these attributes is content, and stays.
    expect(doc).toContain('Set w:rsidR="00FF" and w:date="2020" by hand.');
    expect(doc).toContain('<w:p>');
    const settings = text('word/settings.xml');
    expect(settings).not.toMatch(/rsid|attachedTemplate/);
    expect(settings).toContain('<w:zoom w:percent="100"/>');
    const rels = text('word/_rels/settings.xml.rels');
    expect(rels).not.toContain('zoe');
    expect(rels).toContain('rId2');
  });

  it('keeps what the options ask to keep', async () => {
    const { text } = await cleanToText(docx(), {
      anonymise: false,
      keepTitle: true,
      keepDates: true,
    });
    const core = text('docProps/core.xml');
    expect(core).toContain('<dc:title>Quarterly plan</dc:title>');
    expect(core).toContain('<dc:subject>Budget</dc:subject>');
    expect(core).toContain('<cp:keywords>plan; money</cp:keywords>');
    expect(core).toContain('2024-01-01T09:00:00Z');
    expect(core).toContain('2024-01-02T03:04:05Z');
    expect(core).not.toContain('Zoë');
    const doc = text('word/document.xml');
    expect(doc).toContain('w:author="Zoë Ångström-李"');
    expect(doc).toContain('w:date="2024-03-01T10:00:00Z"');
    expect(doc).not.toContain('w:rsidRDefault');
  });

  it('copies untouched entries byte for byte, in order, and writes a valid archive', async () => {
    const input = docx();
    const { out, files } = await cleanToText(input);
    expect(files['word/media/image1.png']).toEqual(IMAGE);
    const before = readEntries(input);
    const after = readEntries(out);
    expect(after.map((e) => e.name)).toEqual(before.map((e) => e.name));
    const image = after.find((e) => e.name === 'word/media/image1.png');
    expect(image?.method).toBe(0);
    for (const entry of after) {
      const data = files[entry.name];
      expect(data && crc32(data)).toBe(entry.crc);
    }
  });

  it('clears the time stamps of the parts unless dates are kept', async () => {
    const cleared = readEntries(await cleanDocument(docx(), DEFAULTS));
    expect(cleared.every((e) => e.time === 0 && e.date === DOS_EPOCH_DATE)).toBe(true);
    const kept = readEntries(await cleanDocument(docx(), { ...DEFAULTS, keepDates: true }));
    expect(kept.every((e) => e.date !== DOS_EPOCH_DATE)).toBe(true);
  });

  it('reads archives whose sizes follow the data (streamed zips)', async () => {
    const chunks: Uint8Array[] = [];
    const zip = new Zip((error, chunk) => {
      if (error) throw error;
      chunks.push(chunk);
    });
    for (const [name, text] of [
      ['[Content_Types].xml', CONTENT_TYPES],
      ['docProps/core.xml', CORE],
      ['word/document.xml', DOCUMENT],
    ] as const) {
      const entry = new ZipDeflate(name, { level: 6 });
      zip.add(entry);
      entry.push(strToU8(text), true);
    }
    zip.end();
    const input = new Uint8Array(chunks.reduce((n, c) => n + c.length, 0));
    let at = 0;
    for (const chunk of chunks) {
      input.set(chunk, at);
      at += chunk.length;
    }
    expect(readEntries(input)[0]?.flags ?? 0).toBeGreaterThan(7); // bit 3 set
    const { text } = await cleanToText(input);
    expect(text('docProps/core.xml')).not.toContain('Zoë');
    expect(text('word/document.xml')).toContain('new words');
  });

  it('reads a UTF-16 part and writes it back as UTF-8', async () => {
    const utf16 = CORE.replace('encoding="UTF-8"', 'encoding="UTF-16"');
    const bytes = new Uint8Array(2 + utf16.length * 2);
    bytes.set([0xff, 0xfe]);
    for (let i = 0; i < utf16.length; i++) {
      const code = utf16.charCodeAt(i);
      bytes[2 + i * 2] = code & 0xff;
      bytes[3 + i * 2] = code >> 8;
    }
    const { text } = await cleanToText(docx({ 'docProps/core.xml': bytes }));
    const core = text('docProps/core.xml');
    expect(core).toContain('encoding="UTF-8"');
    expect(core).not.toContain('Zoë');
    expect(core).toContain('en-GB');
  });
});

describe('Excel workbooks', () => {
  const workbook = `${DECL}<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:mc="http://schemas.openxmlformats.org/markup-compatibility/2006" xmlns:x15ac="http://schemas.microsoft.com/office/spreadsheetml/2010/11/ac"><fileVersion appName="xl"/><fileSharing userName="Dana Smith" reservationPassword="CC3D"/><mc:AlternateContent xmlns:mc="http://schemas.openxmlformats.org/markup-compatibility/2006"><mc:Choice Requires="x15"><x15ac:absPath url="C:\\Users\\dana\\Documents\\Finance\\" xmlns:x15ac="http://schemas.microsoft.com/office/spreadsheetml/2010/11/ac"/></mc:Choice></mc:AlternateContent><mc:AlternateContent><mc:Choice Requires="x14"><keep/></mc:Choice></mc:AlternateContent><sheets><sheet name="Budget" sheetId="1"/></sheets></workbook>`;
  const comments = `${DECL}<comments xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><authors><author>Dana Smith</author><author>tc={1234}</author></authors><commentList><comment ref="A1" authorId="0"><text><t>Check</t></text></comment></commentList></comments>`;
  const person = `${DECL}<personList xmlns="http://schemas.microsoft.com/office/spreadsheetml/2018/threadedcomments"><person displayName="Dana Smith" id="{AAAA}" userId="dana@example.com" providerId="AD"/></personList>`;
  const userNames = `${DECL}<users xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" count="1"><userInfo guid="{CCCC}" name="Dana Smith" id="123" dateTime="2024-01-01T00:00:00"/></users>`;
  const sheet = `${DECL}<worksheet><sheetData><row r="1"><c r="A1" t="inlineStr"><is><t>Dana Smith</t></is></c></row></sheetData></worksheet>`;
  const xlsx = () =>
    zipSync({
      '[Content_Types].xml': strToU8(CONTENT_TYPES),
      'docProps/core.xml': strToU8(CORE),
      'xl/workbook.xml': strToU8(workbook),
      'xl/comments1.xml': strToU8(comments),
      'xl/persons/person.xml': strToU8(person),
      'xl/revisions/userNames.xml': strToU8(userNames),
      'xl/worksheets/sheet1.xml': strToU8(sheet),
    });

  it('removes the saved-in folder and anonymises comment authors', async () => {
    const { text } = await cleanToText(xlsx());
    const wb = text('xl/workbook.xml');
    expect(wb).not.toContain('absPath');
    expect(wb).not.toContain('dana');
    expect(wb).toContain('<keep/>');
    expect(wb).toContain(`userName="${s.authorAlias(1)}"`);
    expect(wb).toContain('<sheet name="Budget" sheetId="1"/>');
    const c = text('xl/comments1.xml');
    // "tc=" authors link a note to its threaded comment and hold only an id, so they stay.
    expect(c).toContain(`<author>${s.authorAlias(1)}</author><author>tc={1234}</author>`);
    const users = text('xl/revisions/userNames.xml');
    expect(users).toContain(`name="${s.authorAlias(1)}"`);
    expect(users).not.toContain('Dana');
    const p = text('xl/persons/person.xml');
    expect(p).toContain(`displayName="${s.authorAlias(1)}"`);
    expect(p).not.toMatch(/userId|providerId|example/);
    // Cell values are content and are never touched.
    expect(text('xl/worksheets/sheet1.xml')).toBe(sheet);
  });

  it('reports what it finds', async () => {
    const found = await findMetadata(xlsx());
    expect(found).toMatchObject({
      author: 'Zoë Ångström-李',
      lastModifiedBy: 'Bob & Co',
      revision: '14',
      folderPath: true,
      reviewers: 1,
      comments: true,
    });
  });
});

describe('PowerPoint presentations', () => {
  const legacy = `${DECL}<p:cmAuthorLst xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main"><p:cmAuthor id="0" name="Eve Adams" initials="EA" lastIdx="2" clrIdx="0"/></p:cmAuthorLst>`;
  const modern = `${DECL}<p188:authorLst xmlns:p188="http://schemas.microsoft.com/office/powerpoint/2018/8/main"><p188:author id="{BBBB}" name="Eve Adams" initials="EA" userId="eve@example.com" providerId="AD"/></p188:authorLst>`;
  const slide = `${DECL}<p:sld><p:txBody><a:t>name="Eve Adams"</a:t></p:txBody></p:sld>`;

  it('anonymises both kinds of comment author', async () => {
    const { text } = await cleanToText(
      zipSync({
        '[Content_Types].xml': strToU8(CONTENT_TYPES),
        'ppt/presentation.xml': strToU8('<p:presentation/>'),
        'ppt/commentAuthors.xml': strToU8(legacy),
        'ppt/authors.xml': strToU8(modern),
        'ppt/slides/slide1.xml': strToU8(slide),
      }),
    );
    const a = text('ppt/commentAuthors.xml');
    expect(a).toContain(`name="${s.authorAlias(1)}" initials="${s.authorInitials(1)}"`);
    const m = text('ppt/authors.xml');
    expect(m).toContain(
      `name="${s.authorAlias(1)}" initials="${s.authorInitials(1)}" userId="${s.authorAlias(1)}" providerId="None"`,
    );
    expect(text('ppt/slides/slide1.xml')).toBe(slide);
  });
});

describe('describeMetadata', () => {
  it('lists what a document reveals', async () => {
    const line = describeMetadata(await findMetadata(docx()));
    expect(line).toBe(
      s.found(
        [
          s.itemAuthor('Zoë Ångström-李'),
          s.itemLastSaved('Bob & Co'),
          s.itemCompany('Acme Ltd'),
          s.itemManager('Carol'),
          s.itemRevision('14'),
          s.itemTemplate('Contoso Letter.dotx'),
          s.itemComments,
          s.itemReviewers(2),
          s.itemCustom,
        ].join(s.listJoin),
      ),
    );
  });

  it('says when there is nothing to remove', async () => {
    const clean = await cleanDocument(docx(), DEFAULTS);
    expect(describeMetadata(await findMetadata(clean))).toBe(s.nothingFound);
    const bare = zipSync({
      '[Content_Types].xml': strToU8(CONTENT_TYPES),
      'word/document.xml': strToU8('<w:document/>'),
    });
    expect(describeMetadata(await findMetadata(bare))).toBe(s.nothingFound);
  });
});

describe('cleanCore', () => {
  it('leaves a part with no metadata alone', () => {
    const xml = `${DECL}<cp:coreProperties xmlns:cp="x"/>`;
    expect(cleanCore(xml, DEFAULTS)).toBe(xml);
  });
});

describe('errors', () => {
  it('rejects files that are not Office Open XML', async () => {
    await expect(cleanDocument(strToU8('hello, world, this is text'), DEFAULTS)).rejects.toThrow(
      s.notOffice,
    );
    const ole = new Uint8Array(512);
    ole.set([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1]);
    await expect(cleanDocument(ole, DEFAULTS)).rejects.toThrow(s.oldOrProtected);
    const plainZip = zipSync({ 'readme.txt': strToU8('hi') });
    await expect(cleanDocument(plainZip, DEFAULTS)).rejects.toThrow(s.notOoxml);
    const noWord = zipSync({ '[Content_Types].xml': strToU8(CONTENT_TYPES) });
    await expect(cleanDocument(noWord, DEFAULTS)).rejects.toThrow(s.notOoxml);
  });

  it('rejects damaged archives', async () => {
    const input = docx();
    await expect(cleanDocument(input.subarray(0, input.length - 30), DEFAULTS)).rejects.toThrow(
      s.damaged,
    );
    await expect(cleanDocument(input.subarray(0, 200), DEFAULTS)).rejects.toThrow(s.damaged);
  });

  it('rejects a part that is not deflate data', async () => {
    const input = docx().slice();
    const entry = readEntries(input).find((e) => e.name === 'word/document.xml');
    if (!entry) throw new Error('fixture');
    input.fill(0xff, entry.dataStart, entry.dataStart + entry.compressedSize);
    await expect(cleanDocument(input, DEFAULTS)).rejects.toThrow(
      s.unreadablePart('word/document.xml'),
    );
  });

  it('refuses a part that claims to be enormous, before inflating it', async () => {
    const input = docx().slice();
    const view = new DataView(input.buffer);
    // Find the central directory record of docProps/core.xml and raise its size.
    const name = strToU8('docProps/core.xml');
    for (let at = 0; at < input.length - 4; at++) {
      if (view.getUint32(at, true) !== 0x02014b50) continue;
      const length = view.getUint16(at + 28, true);
      const here = input.subarray(at + 46, at + 46 + length);
      if (length === name.length && here.every((b, i) => b === name[i])) {
        view.setUint32(at + 24, MAX_PART_BYTES + 1, true);
      }
    }
    await expect(cleanDocument(input, DEFAULTS)).rejects.toThrow(s.tooLarge);
  });

  it('refuses encrypted zip entries', async () => {
    const input = docx().slice();
    const view = new DataView(input.buffer);
    for (let at = 0; at < input.length - 4; at++) {
      if (view.getUint32(at, true) === 0x02014b50) view.setUint16(at + 8, 1, true);
    }
    await expect(cleanDocument(input, DEFAULTS)).rejects.toThrow(s.oldOrProtected);
  });
});

describe('crc32', () => {
  it('matches the standard check value', () => {
    expect(crc32(strToU8('123456789'))).toBe(0xcbf43926);
    expect(crc32(new Uint8Array())).toBe(0);
  });
});

describe('a large document', () => {
  it('is cleaned quickly, without unpacking its media', async () => {
    const big = new Uint8Array(16 * 1024 * 1024);
    for (let i = 0; i < big.length; i += 4096) big[i] = i & 0xff;
    const input = docx({ 'word/media/big.bin': [big, { level: 0 }] });
    const started = performance.now();
    const out = await cleanDocument(input, DEFAULTS);
    expect(performance.now() - started).toBeLessThan(5000);
    const entry = readEntries(out).find((e) => e.name === 'word/media/big.bin');
    expect(entry?.size).toBe(big.length);
    // Compared by checksum: a deep comparison of 16 MB is far slower than the clean.
    if (!entry) return;
    expect(crc32(out.subarray(entry.dataStart, entry.dataStart + entry.size))).toBe(crc32(big));
  });
});
