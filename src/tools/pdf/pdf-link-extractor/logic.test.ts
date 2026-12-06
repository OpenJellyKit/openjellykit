import { PDFArray, PDFDict, PDFDocument, PDFName, type PDFString } from 'pdf-lib';
import { describe, expect, it } from 'vitest';
import {
  addressRows,
  annotationTarget,
  buildSamplePdf,
  classify,
  findTextUrls,
  linkRows,
  linksCsv,
  linksReadout,
  MAX_LINKS,
  sameAddressKey,
  TABLE_ROWS,
  type FoundLink,
} from './logic';

const all = { textUrls: true, internal: true };

describe('findTextUrls', () => {
  it('finds web addresses and trims the punctuation around them', () => {
    expect(findTextUrls('See https://reports.example/2026/q3.')).toEqual([
      'https://reports.example/2026/q3',
    ]);
    expect(findTextUrls('(see www.company.example/faq), or ftp://files.example/a.zip!')).toEqual([
      'www.company.example/faq',
      'ftp://files.example/a.zip',
    ]);
    expect(findTextUrls('“https://a.example/x?y=1&z=2#top”')).toEqual([
      'https://a.example/x?y=1&z=2#top',
    ]);
  });

  it('keeps brackets that belong to the address', () => {
    expect(findTextUrls('https://wiki.example/Foo_(bar) is good')).toEqual([
      'https://wiki.example/Foo_(bar)',
    ]);
    expect(findTextUrls('[https://a.example/b]')).toEqual(['https://a.example/b']);
  });

  it('finds email addresses as mailto links, Unicode included', () => {
    expect(findTextUrls('Write to team@company.example or mailto:jo.ann+news@ex.example.')).toEqual(
      ['mailto:team@company.example', 'mailto:jo.ann+news@ex.example'],
    );
    expect(findTextUrls('Contact: josé@exämple.example')).toEqual(['mailto:josé@exämple.example']);
  });

  it('does not take an @ inside a web address for an email', () => {
    expect(findTextUrls('https://social.example/@name.handle/12')).toEqual([
      'https://social.example/@name.handle/12',
    ]);
  });

  it('finds nothing in plain text, empty text or near misses', () => {
    expect(findTextUrls('')).toEqual([]);
    expect(findTextUrls('No links here, just www. and http:// and a@b')).toEqual([]);
    expect(findTextUrls('日本語のテキスト 🙂')).toEqual([]);
  });

  it('stays fast on hostile text', () => {
    const start = performance.now();
    findTextUrls(`${'a.'.repeat(50_000)}@`);
    findTextUrls(`https://${'x'.repeat(200_000)}`);
    findTextUrls('@'.repeat(100_000));
    expect(performance.now() - start).toBeLessThan(2000);
  });

  it('stays fast on an address followed by a long run of closing brackets', () => {
    const start = performance.now();
    expect(findTextUrls(`https://a.example/x${')'.repeat(30_000)}`)).toEqual([
      'https://a.example/x',
    ]);
    expect(findTextUrls(`https://a.example/y${'.]'.repeat(15_000)}`)).toEqual([
      'https://a.example/y',
    ]);
    expect(performance.now() - start).toBeLessThan(2000);
  });

  it('trims mixed closing brackets and punctuation that do not belong to the address', () => {
    expect(findTextUrls('(see [https://a.example/b]).')).toEqual(['https://a.example/b']);
    expect(findTextUrls('https://a.example/(x)].')).toEqual(['https://a.example/(x)']);
  });
});

describe('classify and sameAddressKey', () => {
  it('tells kinds of address apart by scheme', () => {
    expect(classify('https://a.example')).toBe('web');
    expect(classify('HTTP://A.EXAMPLE')).toBe('web');
    expect(classify('www.a.example')).toBe('web');
    expect(classify('mailto:x@y.example')).toBe('email');
    expect(classify('tel:+441234')).toBe('phone');
    expect(classify('file:///C:/report.docx')).toBe('file');
    expect(classify('report.docx')).toBe('file');
    expect(classify('javascript:app.alert(1)')).toBe('other');
  });

  it('treats the same address written differently as one', () => {
    expect(sameAddressKey('https://Reports.Example/A/')).toBe(
      sameAddressKey('http://reports.example/A'),
    );
    expect(sameAddressKey('www.a.example/x')).toBe(sameAddressKey('https://www.a.example/x'));
    expect(sameAddressKey('mailto:Team@Company.Example')).toBe(
      sameAddressKey('mailto:team@company.example'),
    );
    // Paths are case-sensitive.
    expect(sameAddressKey('https://a.example/A')).not.toBe(sameAddressKey('https://a.example/a'));
  });
});

const found: FoundLink[] = [
  { page: 2, source: 'link', uri: 'https://reports.example/results' },
  { page: 1, source: 'link', uri: 'https://reports.example/results' },
  { page: 1, source: 'text', uri: 'https://reports.example/results' },
  { page: 1, source: 'text', uri: 'mailto:team@company.example' },
  { page: 1, source: 'text', uri: 'mailto:Team@company.example' },
  { page: 1, source: 'link', toPage: 3 },
  { page: 3, source: 'link', toPage: null },
  { page: 3, source: 'link', action: 'NextPage' },
];

describe('annotationTarget', () => {
  it('reads addresses, jumps, named actions and files from pdf.js link annotations', () => {
    expect(
      annotationTarget({
        subtype: 'Link',
        url: 'https://a.example/',
        unsafeUrl: 'https://a.example/',
      }),
    ).toEqual({ uri: 'https://a.example/' });
    expect(annotationTarget({ subtype: 'Link', unsafeUrl: ' launch.exe ' })).toEqual({
      uri: 'launch.exe',
    });
    expect(annotationTarget({ subtype: 'Link', dest: 'chapter-2' })).toEqual({ dest: 'chapter-2' });
    expect(annotationTarget({ subtype: 'Link', action: 'NextPage' })).toEqual({
      action: 'NextPage',
    });
    expect(annotationTarget({ subtype: 'Link', attachment: { filename: 'data.xlsx' } })).toEqual({
      action: 'data.xlsx',
    });
  });

  it('skips annotations that are not links', () => {
    expect(annotationTarget({ subtype: 'Widget', url: 'https://a.example/' })).toBeNull();
    expect(annotationTarget({ subtype: 'Text' })).toBeNull();
  });

  it('lists a link pdf.js reports no target for, such as one that runs a script, instead of hiding it', () => {
    // pdf.js gives a JavaScript, form-reset or layer action no url, dest or action name.
    const target = annotationTarget({ subtype: 'Link', url: undefined, dest: null });
    expect(target).toEqual({ action: 'Script or other action, no address' });
    const rows = linkRows([{ page: 3, source: 'link', ...(target as { action: string }) }], all);
    expect(rows).toEqual([
      { page: 3, kind: 'other', target: 'Script or other action, no address', source: 'link' },
    ]);
  });
});

describe('linkRows', () => {
  it('lists every link by page, the text copy of a linked address once', () => {
    expect(linkRows(found, all)).toEqual([
      { page: 1, kind: 'web', target: 'https://reports.example/results', source: 'link' },
      { page: 1, kind: 'email', target: 'mailto:team@company.example', source: 'text' },
      { page: 1, kind: 'page', target: 'Page 3', source: 'link' },
      { page: 2, kind: 'web', target: 'https://reports.example/results', source: 'link' },
      { page: 3, kind: 'page', target: 'A page that does not exist', source: 'link' },
      { page: 3, kind: 'other', target: 'NextPage', source: 'link' },
    ]);
  });

  it('leaves out text addresses and jumps within the document when asked', () => {
    const rows = linkRows(found, { textUrls: false, internal: false });
    expect(rows.map((row) => row.kind)).toEqual(['web', 'web', 'other']);
  });

  it('is empty for no links', () => {
    expect(linkRows([], all)).toEqual([]);
  });
});

describe('addressRows', () => {
  it('groups by address with its pages, most used first', () => {
    const rows = linkRows(found, all);
    const grouped = addressRows(rows);
    expect(grouped[0]).toEqual({
      kind: 'web',
      target: 'https://reports.example/results',
      pages: [1, 2],
      count: 2,
      seen: 'link',
    });
    expect(grouped).toHaveLength(5);
  });

  it('notes an address seen both as a link and as text', () => {
    const grouped = addressRows(
      linkRows(
        [
          { page: 1, source: 'text', uri: 'www.a.example' },
          { page: 2, source: 'link', uri: 'https://www.a.example/' },
        ],
        all,
      ),
    );
    expect(grouped).toEqual([
      { kind: 'web', target: 'https://www.a.example/', pages: [1, 2], count: 2, seen: 'both' },
    ]);
  });
});

describe('linksCsv', () => {
  it('writes a header and one row per link, quoting where needed', () => {
    const csv = linksCsv(
      linkRows([{ page: 4, source: 'link', uri: 'https://a.example/?q=1,2&r="x"' }], all),
      'each',
    );
    expect(csv).toBe(
      'Page,Type,Address,Found as\r\n4,Web,"https://a.example/?q=1,2&r=""x""",Clickable link\r\n',
    );
  });

  it('writes one row per address in the grouped view', () => {
    const csv = linksCsv(linkRows(found, all), 'address');
    expect(csv.split('\r\n')[0]).toBe('Address,Type,Pages,Times,Found as');
    expect(csv).toContain('https://reports.example/results,Web,1–2,2,Clickable link');
  });

  it('stops a spreadsheet from running a hostile address as a formula', () => {
    const csv = linksCsv(
      linkRows([{ page: 1, source: 'link', uri: '=HYPERLINK("http://x.example","click")' }], all),
      'each',
    );
    expect(csv).toContain(`"'=HYPERLINK(""http://x.example"",""click"")"`);
  });
});

describe('linksReadout', () => {
  it('says plainly when there are no links', () => {
    expect(linksReadout([], 12, { group: 'each', truncated: false }).summary).toEqual({
      tone: 'neutral',
      text: 'No links found in 12 pages.',
    });
  });

  it('counts links, addresses and pages', () => {
    const readout = linksReadout(linkRows(found, all), 3, { group: 'each', truncated: false });
    expect(readout.summary?.text).toBe('6 links to 5 addresses.');
    expect(readout.sections[0]).toMatchObject({
      kind: 'stats',
      stats: [{ value: '6' }, { value: '5' }, { value: '3', hint: 'of 3' }],
    });
    // A link that runs an action is flagged.
    expect(readout.sections.at(-1)).toMatchObject({ kind: 'note', tone: 'warn' });
  });

  it('shows a few hundred rows and says how many more the CSV has', () => {
    const many: FoundLink[] = Array.from({ length: TABLE_ROWS + 25 }, (_, i) => ({
      page: i + 1,
      source: 'link',
      uri: `https://a.example/${i}`,
    }));
    const readout = linksReadout(linkRows(many, all), many.length, {
      group: 'each',
      truncated: true,
    });
    expect(readout.sections[0]).toMatchObject({ kind: 'note', tone: 'warn' });
    const table = readout.sections.find((section) => section.kind === 'table');
    expect(table && table.kind === 'table' ? table.rows.length : 0).toBe(TABLE_ROWS);
    expect(readout.sections).toContainEqual({
      kind: 'note',
      tone: 'info',
      text: `Showing the first 500 of 525 rows. The CSV has them all.`,
    });
    expect(MAX_LINKS).toBeGreaterThan(TABLE_ROWS);
  });
});

describe('buildSamplePdf', () => {
  it('has a web link and a jump to page 2', async () => {
    const document = await PDFDocument.load(await buildSamplePdf());
    expect(document.getPageCount()).toBe(2);
    const annots = document.getPage(0).node.Annots() as PDFArray;
    expect(annots.size()).toBe(2);
    const first = document.context.lookup(annots.get(0), PDFDict);
    const action = first.lookup(PDFName.of('A'), PDFDict);
    expect((action.lookup(PDFName.of('URI')) as PDFString).decodeText()).toBe(
      'https://dashboard.company.example/survey',
    );
    const second = document.context.lookup(annots.get(1), PDFDict);
    expect(second.lookup(PDFName.of('Dest'), PDFArray).get(0)).toBe(document.getPage(1).ref);
  });
});
