/**
 * Known answers from PDFs written byte by byte here, independently of the
 * engine's fixture builders: every object is spelled out, so each case holds
 * exactly the entries it names.
 */
import { deflateSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';
import { inspectAccessibility } from '@/engines/pdf-inspect';
import meta from './meta';
import { buildReadout, runChecks, type CheckId, type Finding, type Status } from './logic';

const latin1 = (text: string) => Uint8Array.from(text, (c) => c.charCodeAt(0) & 255);

/**
 * An encrypted PDF with a cross-reference stream whose catalog is plain but
 * whose /MarkInfo, /StructTreeRoot, /Metadata, /ViewerPreferences, /Outlines,
 * /Info and the page's /Resources and /Annots sit in an object stream holding
 * ciphertext: the objects exist, but cannot be read without the password.
 */
function encryptedObjectStreamPdf(): Uint8Array {
  const hex = '00'.repeat(32);
  const cipher = Uint8Array.from({ length: 300 }, (_, i) => (i * 73 + 41) & 255);
  const plain: [number, string | { dict: string; data: Uint8Array }][] = [
    [
      1,
      '<< /Type /Catalog /Pages 2 0 R /MarkInfo 10 0 R /StructTreeRoot 11 0 R /Metadata 12 0 R /ViewerPreferences 13 0 R /Outlines 14 0 R >>',
    ],
    [2, '<< /Type /Pages /Kids [3 0 R] /Count 1 >>'],
    [
      3,
      '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 200 200] /Resources 16 0 R /Annots 17 0 R /Contents 5 0 R >>',
    ],
    [4, `<< /Filter /Standard /V 2 /R 3 /Length 128 /O <${hex}> /U <${hex}> /P -4 >>`],
    [5, { dict: '', data: cipher.slice(0, 40) }],
    [6, { dict: '/Type /ObjStm /N 8 /First 40 /Filter /FlateDecode', data: cipher }],
  ];
  const parts: Uint8Array[] = [latin1('%PDF-1.6\n%\xe2\xe3\xcf\xd3\n')];
  let offset = parts[0]?.length ?? 0;
  const offsets = new Map<number, number>();
  const push = (bytes: Uint8Array) => {
    parts.push(bytes);
    offset += bytes.length;
  };
  for (const [num, body] of plain) {
    offsets.set(num, offset);
    if (typeof body === 'string') {
      push(latin1(`${num} 0 obj\n${body}\nendobj\n`));
    } else {
      push(latin1(`${num} 0 obj\n<< ${body.dict} /Length ${body.data.length} >>\nstream\n`));
      push(body.data);
      push(latin1('\nendstream\nendobj\n'));
    }
  }
  const size = 18;
  const xrefAt = offset;
  offsets.set(7, xrefAt);
  const rows: number[] = [];
  for (let n = 0; n < size; n += 1) {
    const at = offsets.get(n);
    if (at !== undefined) {
      rows.push(1, (at >>> 24) & 255, (at >>> 16) & 255, (at >>> 8) & 255, at & 255, 0, 0);
    } else if (n >= 10) rows.push(2, 0, 0, 0, 6, 0, n - 10);
    else rows.push(0, 0, 0, 0, 0, 255, 255);
  }
  const data = Uint8Array.from(rows);
  push(
    latin1(
      `7 0 obj\n<< /Type /XRef /Size ${size} /W [1 4 2] /Root 1 0 R /Info 15 0 R /Encrypt 4 0 R /ID [<${hex}> <${hex}>] /Length ${data.length} >>\nstream\n`,
    ),
  );
  push(data);
  push(latin1(`\nendstream\nendobj\nstartxref\n${xrefAt}\n%%EOF\n`));
  const out = new Uint8Array(offset);
  let at = 0;
  for (const part of parts) {
    out.set(part, at);
    at += part.length;
  }
  return out;
}

type Obj = string | { dict: string; stream: string | Uint8Array };

/** Objects are numbered from 1 in the order given; the first is the catalog. */
function pdf(objects: Obj[], trailer = ''): Uint8Array {
  const parts: Uint8Array[] = [latin1('%PDF-1.7\n%\xe2\xe3\xcf\xd3\n')];
  let offset = parts[0]!.length;
  const offsets: number[] = [];
  const add = (bytes: Uint8Array) => {
    parts.push(bytes);
    offset += bytes.length;
  };
  objects.forEach((object, index) => {
    offsets.push(offset);
    if (typeof object === 'string') {
      add(latin1(`${index + 1} 0 obj\n${object}\nendobj\n`));
    } else {
      const data = typeof object.stream === 'string' ? latin1(object.stream) : object.stream;
      add(latin1(`${index + 1} 0 obj\n<< ${object.dict} /Length ${data.length} >>\nstream\n`));
      add(data);
      add(latin1('\nendstream\nendobj\n'));
    }
  });
  const xref = offset;
  const rows = offsets.map((at) => `${String(at).padStart(10, '0')} 00000 n \n`).join('');
  add(
    latin1(
      `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n${rows}trailer\n<< /Size ${
        objects.length + 1
      } /Root 1 0 R ${trailer} >>\nstartxref\n${xref}\n%%EOF\n`,
    ),
  );
  const out = new Uint8Array(offset);
  let at = 0;
  for (const part of parts) {
    out.set(part, at);
    at += part.length;
  }
  return out;
}

/**
 * A one-object-per-role document. Objects: 1 catalog, 2 pages, 3 page,
 * 4 content, 5 Helvetica, 6 image, 7 struct tree root, then `extra` from 8.
 */
type Doc = {
  catalog?: string;
  page?: string;
  content?: string;
  /** Kids of the structure tree root; null for no tree. */
  tree?: string | null;
  rootExtra?: string;
  font?: string;
  extra?: Obj[];
  trailer?: string;
  pages?: number;
};

function doc(spec: Doc = {}): Uint8Array {
  const pageCount = spec.pages ?? 1;
  const tree = spec.tree === undefined ? null : spec.tree;
  // Pages after the first are objects 8.. after `extra`.
  const extra = spec.extra ?? [];
  const firstExtraPage = 8 + extra.length;
  const pageRefs = ['3 0 R'];
  for (let i = 1; i < pageCount; i += 1) pageRefs.push(`${firstExtraPage + i - 1} 0 R`);
  const resources = '/Resources << /Font << /F1 5 0 R >> /XObject << /Im1 6 0 R >> >>';
  const objects: Obj[] = [
    `<< /Type /Catalog /Pages 2 0 R ${tree === null ? '' : '/StructTreeRoot 7 0 R'} ${
      spec.catalog ?? ''
    } >>`,
    `<< /Type /Pages /Kids [${pageRefs.join(' ')}] /Count ${pageCount} >>`,
    `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 200 200] /Contents 4 0 R ${resources} ${
      spec.page ?? ''
    } >>`,
    { dict: '', stream: spec.content ?? '' },
    spec.font ?? '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',
    {
      dict: '/Type /XObject /Subtype /Image /Width 1 /Height 1 /BitsPerComponent 8 /ColorSpace /DeviceGray',
      stream: '\x00',
    },
    tree === null
      ? '<< >>'
      : `<< /Type /StructTreeRoot /K [${tree}] /ParentTree << /Nums [] >> ${spec.rootExtra ?? ''} >>`,
    ...extra,
  ];
  for (let i = 1; i < pageCount; i += 1) {
    objects.push(
      `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 200 200] /Contents 4 0 R ${resources} >>`,
    );
  }
  return pdf(objects, spec.trailer);
}

async function checks(bytes: Uint8Array): Promise<Map<CheckId, Finding>> {
  const findings = runChecks(await inspectAccessibility(bytes));
  return new Map(findings.map((finding) => [finding.id, finding]));
}

async function statusOf(bytes: Uint8Array, id: CheckId): Promise<Status> {
  return ((await checks(bytes)).get(id) as Finding).status;
}

const TAGGED = '/MarkInfo << /Marked true >> /Lang (en)';
const elem = (type: string, extra = '') => `<< /Type /StructElem /S /${type} /P 7 0 R ${extra} >>`;

describe('known answers: tagging', () => {
  it('fails an untagged file on tags, figures, images and text', async () => {
    const found = await checks(doc({ content: 'BT /F1 12 Tf (Hi) Tj ET /Im1 Do' }));
    expect(found.get('tagged')?.status).toBe('fail');
    expect(found.get('figures')?.status).toBe('fail');
    expect(found.get('images')?.status).toBe('fail');
    expect(found.get('text')?.status).toBe('fail');
    expect(found.get('linked')?.status).toBe('fail');
    expect(found.get('roles')?.status).toBe('unknown');
    expect(found.get('tables')?.status).toBe('unknown');
  });

  it('fails a file marked tagged with no tree, and with an empty tree', async () => {
    const noTree = await checks(doc({ catalog: TAGGED }));
    expect(noTree.get('tagged')?.found).toMatch(/no structure tree/);
    expect(noTree.get('tagged')?.status).toBe('fail');
    const empty = await checks(doc({ catalog: TAGGED, tree: '' }));
    expect(empty.get('tagged')?.found).toMatch(/empty/);
    expect(empty.get('tagged')?.status).toBe('fail');
  });

  it('passes a tagged paragraph with its text inside the tags', async () => {
    const bytes = doc({
      catalog: TAGGED,
      tree: '8 0 R',
      extra: [elem('P', '/Pg 3 0 R /K 0')],
      content: '/P << /MCID 0 >> BDC BT /F1 12 Tf (Hi) Tj ET EMC',
    });
    const found = await checks(bytes);
    expect(found.get('tagged')?.status).toBe('pass');
    expect(found.get('text')?.status).toBe('pass');
    expect(found.get('linked')?.status).toBe('pass');
    expect(found.get('images')?.status).toBe('pass');
  });
});

describe('known answers: headings and the role map', () => {
  const headings = (types: string[], roleMap = '') =>
    doc({
      catalog: TAGGED,
      pages: 3,
      tree: types.map((_, i) => `${8 + i} 0 R`).join(' '),
      extra: types.map((type) => elem(type, '/Pg 3 0 R')),
      rootExtra: roleMap,
    });

  it('passes headings in order and fails a skipped level', async () => {
    expect(await statusOf(headings(['H1', 'H2', 'H3', 'H2']), 'headings')).toBe('pass');
    const skipped = (await checks(headings(['H1', 'H3']))).get('headings');
    expect(skipped?.status).toBe('fail');
    expect(skipped?.found).toMatch(/H1 is followed by H3/);
  });

  it('follows a custom tag mapped to H1, and reports a role-map cycle as unmapped', async () => {
    const mapped = await checks(headings(['Title1', 'H2'], '/RoleMap << /Title1 /H1 >>'));
    expect(mapped.get('headings')?.status).toBe('pass');
    expect(mapped.get('roles')?.status).toBe('pass');
    const cycle = await checks(headings(['H1', 'Loop'], '/RoleMap << /Loop /Back /Back /Loop >>'));
    expect(cycle.get('roles')?.status).toBe('fail');
    expect(cycle.get('roles')?.found).toMatch(/Loop/);
  });
});

describe('known answers: figures and images', () => {
  const figure = (attrs: string, extra: Obj[] = []) =>
    doc({
      catalog: TAGGED,
      tree: '8 0 R',
      extra: [elem('Figure', `/Pg 3 0 R /K 0 ${attrs}`), ...extra],
      content: '/Figure << /MCID 0 >> BDC /Im1 Do EMC',
    });

  it('passes /Alt, fails an empty /Alt, passes /ActualText only', async () => {
    expect(await statusOf(figure('/Alt (A red circle)'), 'figures')).toBe('pass');
    expect(await statusOf(figure('/Alt ()'), 'figures')).toBe('fail');
    expect(await statusOf(figure('/Alt (   )'), 'figures')).toBe('fail');
    expect(await statusOf(figure(''), 'figures')).toBe('fail');
    expect(await statusOf(figure('/ActualText (42)'), 'figures')).toBe('pass');
  });

  it('follows a custom tag mapped to Figure', async () => {
    const bytes = doc({
      catalog: TAGGED,
      tree: '8 0 R',
      rootExtra: '/RoleMap << /Photo /Figure >>',
      extra: [elem('Photo', '/Pg 3 0 R /K 0')],
      content: '/Photo << /MCID 0 >> BDC /Im1 Do EMC',
    });
    const found = (await checks(bytes)).get('figures');
    expect(found?.status).toBe('fail');
    expect(found?.found).toMatch(/1 of 1 figure has no alternative text/);
  });

  it('does not count an image marked as an artifact as missing alternative text', async () => {
    const bytes = doc({
      catalog: TAGGED,
      tree: '8 0 R',
      extra: [elem('P', '/Pg 3 0 R /K 0')],
      content:
        '/Artifact BMC /Im1 Do EMC /Artifact << /Type /Pagination >> BDC /Im1 Do EMC /P << /MCID 0 >> BDC BT /F1 9 Tf (x) Tj ET EMC',
    });
    const found = await checks(bytes);
    expect(found.get('images')?.status).toBe('pass');
    expect(found.get('images')?.found).toMatch(/0 tagged, 2 as artifacts/);
    expect(found.get('figures')?.status).toBe('pass');
  });

  it('fails an image drawn outside the tags', async () => {
    const bytes = doc({
      catalog: TAGGED,
      tree: '8 0 R',
      extra: [elem('P', '/Pg 3 0 R /K 0')],
      content: '/P << /MCID 0 >> BDC BT /F1 9 Tf (x) Tj ET EMC q /Im1 Do Q',
    });
    const found = (await checks(bytes)).get('images');
    expect(found?.status).toBe('fail');
    expect(found?.found).toMatch(/1 image is drawn outside/);
  });
});

describe('known answers: tables', () => {
  const table = (cell: string) =>
    doc({
      catalog: TAGGED,
      tree: '8 0 R',
      extra: [
        elem('Table', '/Pg 3 0 R /K 9 0 R'),
        `<< /Type /StructElem /S /TR /P 8 0 R /K 10 0 R >>`,
        `<< /Type /StructElem /S /${cell} /P 9 0 R /Pg 3 0 R /K 0 >>`,
      ],
      content: `/${cell} << /MCID 0 >> BDC BT /F1 9 Tf (x) Tj ET EMC`,
    });

  it('passes a table with a TH and fails one without', async () => {
    expect(await statusOf(table('TH'), 'tables')).toBe('pass');
    expect(await statusOf(table('TD'), 'tables')).toBe('fail');
  });
});

describe('known answers: language, title and title display', () => {
  const withCatalog = (catalog: string, extra: Obj[] = [], trailer = '') =>
    doc({ catalog: `/MarkInfo << /Marked true >> ${catalog}`, extra, trailer });

  it('judges /Lang absent, empty, malformed and present only on elements', async () => {
    expect(await statusOf(withCatalog(''), 'language')).toBe('fail');
    expect(await statusOf(withCatalog('/Lang ()'), 'language')).toBe('fail');
    expect(await statusOf(withCatalog('/Lang (en_US)'), 'language')).toBe('fail');
    expect(await statusOf(withCatalog('/Lang (de-AT)'), 'language')).toBe('pass');
    const onElements = doc({
      catalog: '/MarkInfo << /Marked true >>',
      tree: '8 0 R',
      extra: [elem('P', '/Lang (en) /Pg 3 0 R /K 0')],
    });
    expect(await statusOf(onElements, 'language')).toBe('fail');
  });

  it('takes the title from the information dictionary or from XMP only', async () => {
    const info = withCatalog('', ['<< /Title (Annual report) >>'], '/Info 8 0 R');
    expect((await checks(info)).get('title')?.found).toMatch(/Annual report/);
    const xmp = withCatalog('/Metadata 8 0 R', [
      {
        dict: '/Type /Metadata /Subtype /XML',
        stream:
          '<x:xmpmeta xmlns:x="adobe:ns:meta/"><rdf:RDF xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#"><rdf:Description xmlns:dc="http://purl.org/dc/elements/1.1/"><dc:title><rdf:Alt><rdf:li xml:lang="x-default">From XMP &amp; only</rdf:li></rdf:Alt></dc:title></rdf:Description></rdf:RDF></x:xmpmeta>',
      },
    ]);
    expect((await checks(xmp)).get('title')?.found).toMatch(/From XMP & only/);
    expect(await statusOf(withCatalog(''), 'title')).toBe('fail');
  });

  it('reads DisplayDocTitle true, false and absent', async () => {
    const shown = (value: string) =>
      withCatalog(value === '' ? '' : `/ViewerPreferences << /DisplayDocTitle ${value} >>`);
    expect(await statusOf(shown('true'), 'displayTitle')).toBe('pass');
    expect(await statusOf(shown('false'), 'displayTitle')).toBe('fail');
    expect(await statusOf(shown(''), 'displayTitle')).toBe('fail');
  });
});

describe('known answers: tab order, fonts, identifier, encryption', () => {
  it('fails only the pages with annotations that lack /Tabs /S', async () => {
    const link = '<< /Type /Annot /Subtype /Link /Rect [0 0 10 10] >>';
    const bytes = pdf([
      '<< /Type /Catalog /Pages 2 0 R >>',
      '<< /Type /Pages /Kids [3 0 R 4 0 R 5 0 R] /Count 3 >>',
      `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 9 9] /Tabs /S /Annots [6 0 R] >>`,
      `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 9 9] /Annots [7 0 R] >>`,
      `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 9 9] >>`,
      link,
      link,
    ]);
    const found = (await checks(bytes)).get('tabs');
    expect(found?.status).toBe('fail');
    expect(found?.found).toMatch(/: page 2\.$/);
  });

  it('fails a standard-14 font that is not embedded, passes embedded and subset fonts, skips Type 3', async () => {
    const descriptor = (file: string) =>
      `/FontDescriptor << /Type /FontDescriptor /FontName /X /Flags 32 /${file} 8 0 R >>`;
    const program: Obj = { dict: '', stream: '\x00\x01\x00\x00' };
    expect(await statusOf(doc({ content: 'BT /F1 9 Tf (x) Tj ET' }), 'fonts')).toBe('fail');
    expect(
      await statusOf(
        doc({
          font: `<< /Type /Font /Subtype /TrueType /BaseFont /ABCDEF+Body ${descriptor('FontFile2')} >>`,
          extra: [program],
        }),
        'fonts',
      ),
    ).toBe('pass');
    expect(
      await statusOf(
        doc({
          font: '<< /Type /Font /Subtype /Type3 /FontBBox [0 0 1 1] /FontMatrix [1 0 0 1 0 0] /CharProcs << >> /Encoding << >> /FirstChar 0 /LastChar 0 /Widths [0] >>',
        }),
        'fonts',
      ),
    ).toBe('pass');
  });

  it('reads the PDF/UA identifier from XMP', async () => {
    const xmp = (body: string) =>
      doc({
        catalog: '/Metadata 8 0 R',
        extra: [
          {
            dict: '/Type /Metadata /Subtype /XML',
            stream: `<x:xmpmeta xmlns:x="adobe:ns:meta/"><rdf:RDF xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#"><rdf:Description rdf:about="" xmlns:pdfuaid="http://www.aiim.org/pdfua/ns/id/">${body}</rdf:Description></rdf:RDF></x:xmpmeta>`,
          },
        ],
      });
    const claimed = (await checks(xmp('<pdfuaid:part>1</pdfuaid:part>'))).get('pdfua');
    expect(claimed?.status).toBe('pass');
    expect(claimed?.found).toMatch(/not verified/);
    expect(await statusOf(xmp(''), 'pdfua')).toBe('fail');
  });

  it('reads the accessibility permission bit of an encrypted file', async () => {
    const hex = '<' + '00'.repeat(32) + '>';
    const encrypted = (p: number) =>
      doc({
        extra: [`<< /Filter /Standard /V 2 /R 3 /Length 128 /O ${hex} /U ${hex} /P ${p} >>`],
        trailer: '/Encrypt 8 0 R /ID [<00> <00>]',
      });
    const allowed = await checks(encrypted(-4));
    expect(allowed.get('encryption')?.status).toBe('pass');
    expect(allowed.get('text')?.status).toBe('unknown');
    expect(allowed.get('images')?.status).toBe('unknown');
    // Bit 10 (value 512) cleared: extraction for accessibility is forbidden.
    expect(await statusOf(encrypted(-4 & ~512), 'encryption')).toBe('fail');
  });
});

describe('the content-stream scanner reads tokens, not bytes', () => {
  const tagged = (content: string) =>
    doc({
      catalog: TAGGED,
      tree: '8 0 R',
      extra: [elem('P', '/Pg 3 0 R /K 0')],
      content: `/P << /MCID 0 >> BDC BT /F1 9 Tf (x) Tj ET EMC ${content}`,
    });

  it('is not fooled by operators inside strings, hex strings, comments and arrays', async () => {
    const bytes = tagged(
      '(EMC BDC \\) Tj) pop % EMC /Im1 Do\n<454d43> pop [[(Tj) 1] [/Im1 Do]] pop /Artifact BMC EMC',
    );
    const found = await checks(bytes);
    expect(found.get('text')?.status).toBe('pass');
    expect(found.get('images')?.status).toBe('pass');
  });

  it('skips inline image data that looks like operators', async () => {
    const bytes = tagged('/Artifact BMC BI /W 4 /H 1 /BPC 8 /CS /G ID EMC\xff Tj\nEI EMC');
    const found = await checks(bytes);
    expect(found.get('text')?.status).toBe('pass');
    expect(found.get('images')?.status).toBe('pass');
    expect(found.get('images')?.found).toMatch(/1 as artifact/);
  });

  it('reads an MCID in a dictionary that nests dictionaries and arrays', async () => {
    const bytes = doc({
      catalog: TAGGED,
      tree: '8 0 R',
      extra: [elem('P', '/Pg 3 0 R /K 3')],
      content: '/P << /A << /MCID 9 /B [1 [2]] >> /C [/MCID] /MCID 3 >> BDC BT (x) Tj ET EMC',
    });
    const found = await checks(bytes);
    expect(found.get('text')?.status).toBe('pass');
  });

  it('fails unbalanced marked content', async () => {
    expect(await statusOf(tagged('EMC'), 'text')).toBe('fail');
    expect(await statusOf(tagged('/Artifact BMC'), 'text')).toBe('fail');
  });
});

describe('hostile files end in words or a capped result', () => {
  it('handles a structure-tree cycle, a missing object and wrong types', async () => {
    const cycle = doc({
      catalog: TAGGED,
      tree: '8 0 R 99 0 R (text) 7 0 R',
      extra: [elem('Sect', '/K 9 0 R'), elem('P', '/K [8 0 R 0] /Pg 3 0 R')],
      rootExtra: '/RoleMap [1 2]',
      content: '/P << /MCID 0 >> BDC BT (x) Tj ET EMC',
    });
    const found = await checks(cycle);
    expect(found.get('linked')?.status).toBe('fail');
    expect(found.get('linked')?.found).toMatch(/more than once/);
    const wrong = doc({ catalog: '/MarkInfo 5 /StructTreeRoot 7 0 R /Lang 3', tree: '1 2 3' });
    expect((await checks(wrong)).get('tagged')?.status).toBe('fail');
  });

  it('walks a tree nested 100,000 deep without recursion', async () => {
    const depth = 100_000;
    const extra: Obj[] = [];
    for (let i = 0; i < depth; i += 1) {
      const kid = i + 1 < depth ? `${9 + i} 0 R` : '0';
      extra.push(`<< /S /Div /K ${kid} /Pg 3 0 R >>`);
    }
    const bytes = doc({ catalog: TAGGED, tree: '8 0 R', extra });
    const result = await inspectAccessibility(bytes);
    expect(result.accessibility?.structure?.maxDepth).toBe(depth);
    expect(result.accessibility?.structure?.elements).toBe(depth);
  }, 60_000);

  it('caps a /K array of a million kids, and does not pass what it did not finish', async () => {
    const kids = Array.from({ length: 1_000_000 }, () => '0').join(' ');
    const bytes = doc({
      catalog: TAGGED,
      tree: '8 0 R',
      extra: [elem('P', `/Pg 3 0 R /K [${kids}]`)],
      content: '/P << /MCID 0 >> BDC BT (x) Tj ET EMC',
    });
    const result = await inspectAccessibility(bytes);
    expect(result.accessibility?.structure?.truncated).toBe(true);
    const readout = buildReadout(result, 'big.pdf');
    expect(JSON.stringify(readout)).toMatch(/work limit/);
  }, 60_000);

  it('cannot tell about a page whose content inflates past the stream limit', async () => {
    const huge = deflateSync(Buffer.alloc(40 * 1024 * 1024, 0x20));
    const bytes = pdf([
      '<< /Type /Catalog /Pages 2 0 R /MarkInfo << /Marked true >> >>',
      '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
      '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 9 9] /Contents 4 0 R >>',
      { dict: '/Filter /FlateDecode', stream: new Uint8Array(huge) },
    ]);
    const found = await checks(bytes);
    expect(found.get('text')?.status).toBe('unknown');
    expect(found.get('images')?.status).toBe('unknown');
  });
});

describe('review: content work is bounded', () => {
  it('stops reading a page that repeats one large content stream', async () => {
    const big = deflateSync(Buffer.from('1 '.repeat(15 * 1024 * 1024)));
    const refs = Array.from({ length: 12 }, () => '4 0 R').join(' ');
    const bytes = pdf([
      '<< /Type /Catalog /Pages 2 0 R >>',
      '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
      `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 9 9] /Contents [${refs}] >>`,
      { dict: '/Filter /FlateDecode', stream: new Uint8Array(big) },
    ]);
    const started = performance.now();
    const result = await inspectAccessibility(bytes);
    // The cap is what keeps this bounded; the time is a loose backstop for a loaded machine.
    expect(result.accessibility?.content?.truncated).toBe(true);
    expect(performance.now() - started).toBeLessThan(60_000);
  }, 120_000);
});

describe('review: a check that did not read everything does not pass', () => {
  it('cannot tell about images and text when a page could not be read', async () => {
    const huge = deflateSync(Buffer.alloc(40 * 1024 * 1024, 0x20));
    const bytes = pdf([
      '<< /Type /Catalog /Pages 2 0 R /MarkInfo << /Marked true >> /StructTreeRoot 6 0 R >>',
      '<< /Type /Pages /Kids [3 0 R 4 0 R] /Count 2 >>',
      '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 9 9] /Contents 5 0 R >>',
      '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 9 9] /Contents 8 0 R >>',
      { dict: '', stream: '/P << /MCID 0 >> BDC BT (x) Tj ET EMC' },
      '<< /Type /StructTreeRoot /K [7 0 R] /ParentTree << /Nums [] >> >>',
      '<< /Type /StructElem /S /P /P 6 0 R /Pg 3 0 R /K 0 >>',
      { dict: '/Filter /FlateDecode', stream: new Uint8Array(huge) },
    ]);
    const found = await checks(bytes);
    expect(found.get('text')?.status).toBe('unknown');
    expect(found.get('images')?.status).toBe('unknown');
    expect(found.get('linked')?.status).toBe('unknown');
    expect(found.get('text')?.found).toMatch(/page 2/);
    expect(found.get('text')?.found).not.toMatch(/encrypted/);
  });

  it('cannot tell whether an untagged file draws images when its content could not be read', async () => {
    const huge = deflateSync(Buffer.alloc(40 * 1024 * 1024, 0x20));
    const bytes = pdf([
      '<< /Type /Catalog /Pages 2 0 R >>',
      '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
      '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 9 9] /Contents 4 0 R >>',
      { dict: '/Filter /FlateDecode', stream: new Uint8Array(huge) },
    ]);
    expect(await statusOf(bytes, 'figures')).toBe('unknown');
  });
});

describe('review: a tree walk that stopped does not pass', () => {
  it('does not pass figures it never reached because the tree walk stopped', async () => {
    const kids = Array.from({ length: 600_000 }, () => '0').join(' ');
    const bytes = doc({
      catalog: TAGGED,
      tree: '8 0 R 9 0 R',
      extra: [elem('P', `/Pg 3 0 R /K [${kids}]`), elem('Figure', '/Pg 3 0 R')],
    });
    const found = await checks(bytes);
    for (const id of ['figures', 'tables', 'headings', 'roles', 'linked'] as const) {
      expect(found.get(id)?.status, id).not.toBe('pass');
    }
  }, 60_000);
});

describe('review: a resource walk that stopped does not pass', () => {
  it('does not pass fonts when the resource walk stopped', async () => {
    const count = 5_001;
    const names = Array.from({ length: count }, (_, i) => `/F${i} ${8 + i} 0 R`).join(' ');
    const fonts: Obj[] = Array.from(
      { length: count },
      () => '<< /Type /Font /Subtype /Type3 /FontMatrix [1 0 0 1 0 0] /CharProcs << >> >>',
    );
    const bytes = pdf([
      '<< /Type /Catalog /Pages 2 0 R >>',
      '<< /Type /Pages /Kids [3 0 R 4 0 R] /Count 2 >>',
      `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 9 9] /Resources << /Font << ${names} >> >> >>`,
      `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 9 9] /Resources << /Font << /G 5 0 R >> >> >>`,
      '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',
      '<< >>',
      '<< >>',
      ...fonts,
    ]);
    const result = await inspectAccessibility(bytes);
    expect(result.resources?.truncated).toBe(true);
    const found = runChecks(result).find((finding) => finding.id === 'fonts');
    expect(found?.status).not.toBe('pass');
  }, 60_000);
});

describe('review: alternative text', () => {
  it('does not count artifact images of an untagged file as needing alternative text', async () => {
    const found = (await checks(doc({ content: '/Artifact BMC /Im1 Do EMC' }))).get('figures');
    expect(found?.status).toBe('pass');
    const mixed = (await checks(doc({ content: '/Artifact BMC /Im1 Do EMC /Im1 Do' }))).get(
      'figures',
    );
    expect(mixed?.found).toMatch(/its 1 image /);
  });
});

describe('review: figures described by an enclosing element', () => {
  it('counts a figure inside an element with /Alt as described by it', async () => {
    const bytes = doc({
      catalog: TAGGED,
      tree: '8 0 R',
      extra: [
        elem('Div', '/Alt (Chart of sales by month) /K 9 0 R'),
        '<< /Type /StructElem /S /Figure /P 8 0 R /Pg 3 0 R /K 0 >>',
      ],
      content: '/Figure << /MCID 0 >> BDC /Im1 Do EMC',
    });
    expect(await statusOf(bytes, 'figures')).toBe('pass');
    const sibling = doc({
      catalog: TAGGED,
      tree: '8 0 R 9 0 R',
      extra: [elem('P', '/Alt (Some words)'), elem('Figure', '/Pg 3 0 R /K 0')],
      content: '/Figure << /MCID 0 >> BDC /Im1 Do EMC',
    });
    expect(await statusOf(sibling, 'figures')).toBe('fail');
  });
});

describe('review: copy', () => {
  it('names no standard the tool does not check', () => {
    expect(JSON.stringify(meta)).not.toMatch(/wcag|508/i);
  });

  it('gives every reason for cannot tell in the FAQ', () => {
    const answer = meta.faq?.find((item) => item.q.includes('cannot tell'))?.a ?? '';
    for (const reason of [
      /encrypted/,
      /work limit/,
      /could not be read/,
      /not tagged/,
      /headings/,
      /language code/,
    ]) {
      expect(answer).toMatch(reason);
    }
  });
});

describe('review: an encrypted untagged file whose resource walk stopped', () => {
  it('cannot tell whether it draws images', async () => {
    const count = 5_001;
    const names = Array.from({ length: count }, (_, i) => `/F${i} ${8 + i} 0 R`).join(' ');
    const fonts: Obj[] = Array.from(
      { length: count },
      () => '<< /Type /Font /Subtype /Type3 /FontMatrix [1 0 0 1 0 0] /CharProcs << >> >>',
    );
    const hex = '<' + '00'.repeat(32) + '>';
    const bytes = pdf(
      [
        '<< /Type /Catalog /Pages 2 0 R >>',
        '<< /Type /Pages /Kids [3 0 R 4 0 R] /Count 2 >>',
        `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 9 9] /Resources << /Font << ${names} >> >> >>`,
        '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 9 9] /Resources << /XObject << /Im1 5 0 R >> >> >>',
        {
          dict: '/Type /XObject /Subtype /Image /Width 1 /Height 1 /BitsPerComponent 8 /ColorSpace /DeviceGray',
          stream: '\x00',
        },
        `<< /Filter /Standard /V 2 /R 3 /Length 128 /O ${hex} /U ${hex} /P -4 >>`,
        '<< >>',
        ...fonts,
      ],
      '/Encrypt 6 0 R /ID [<00> <00>]',
    );
    const result = await inspectAccessibility(bytes);
    expect(result.accessibility?.content).toBeNull();
    expect(result.resources?.truncated).toBe(true);
    const found = runChecks(result).find((finding) => finding.id === 'figures');
    expect(found?.status).toBe('unknown');
    expect(found?.found).toMatch(/work limit/);
  }, 60_000);
});

describe('review: absence on a tree walk that stopped', () => {
  it('cannot tell about headings or unreached pages the walk never got to', async () => {
    const kids = Array.from({ length: 600_000 }, () => '0').join(' ');
    const bytes = doc({
      catalog: TAGGED,
      pages: 3,
      tree: '8 0 R 9 0 R',
      extra: [elem('P', `/Pg 3 0 R /K [${kids}]`), elem('P', '/Pg 10 0 R /K 0')],
      content: '/P << /MCID 0 >> BDC BT (x) Tj ET EMC',
    });
    const found = await checks(bytes);
    expect(found.get('headings')?.status).toBe('unknown');
    expect(found.get('linked')?.status).toBe('unknown');
  }, 60_000);

  it('cannot tell that the tree points to no content when the walk stopped first', async () => {
    const kids = Array.from({ length: 600_000 }, () => '99 0 R').join(' ');
    const bytes = doc({
      catalog: TAGGED,
      tree: '8 0 R 9 0 R',
      extra: [elem('Div', `/K [${kids}]`), elem('P', '/Pg 3 0 R /K 0')],
    });
    expect(await statusOf(bytes, 'linked')).toBe('unknown');
  }, 60_000);
});

const ENCRYPT = `<< /Filter /Standard /V 2 /R 3 /Length 128 /O <${'00'.repeat(32)}> /U <${'00'.repeat(32)}> /P -4 >>`;
const ENCRYPTED_TRAILER = '/ID [<00> <00>] /Encrypt';

describe('review: linking in an encrypted file', () => {
  it('cannot tell whether the tree reaches content it cannot read', async () => {
    const bytes = doc({
      catalog: TAGGED,
      tree: '8 0 R',
      extra: [elem('P', '/Pg 3 0 R /K 0'), ENCRYPT],
      content: '/P << /MCID 0 >> BDC BT (x) Tj ET EMC',
      trailer: `${ENCRYPTED_TRAILER} 9 0 R`,
    });
    const found = await checks(bytes);
    expect(found.get('tagged')?.status).toBe('pass');
    expect(found.get('encryption')?.status).toBe('pass');
    expect(found.get('linked')?.status).toBe('unknown');
    expect(found.get('linked')?.found).toMatch(/encrypted/);
  });
});

describe('review: headings of an untagged file whose tree walk stopped', () => {
  it('fails as untagged, not cannot tell', async () => {
    const kids = Array.from({ length: 600_000 }, () => '0').join(' ');
    const bytes = doc({
      catalog: '/Lang (en)',
      pages: 3,
      tree: '8 0 R',
      extra: [elem('P', `/Pg 3 0 R /K [${kids}]`)],
    });
    const found = (await checks(bytes)).get('headings');
    expect(found?.status).toBe('fail');
    expect(found?.found).toMatch(/not tagged/);
  }, 60_000);
});

describe('review: a tagged file whose tree walk stopped before any element', () => {
  it('cannot tell, instead of failing as empty or untagged', async () => {
    const junk = Array.from({ length: 600_000 }, () => '99 0 R').join(' ');
    const bytes = doc({
      catalog: TAGGED,
      pages: 3,
      tree: `${junk} 8 0 R`,
      extra: [elem('H1', '/Pg 3 0 R /K 0')],
      content: '/H1 << /MCID 0 >> BDC BT (x) Tj ET EMC /Im1 Do',
    });
    const found = await checks(bytes);
    for (const id of ['tagged', 'headings', 'linked', 'figures', 'tables', 'roles'] as const) {
      expect(found.get(id)?.status, id).toBe('unknown');
    }
    // Content facts stand on their own: the image is drawn outside any tag.
    expect(found.get('images')?.status).toBe('fail');
  }, 60_000);
});

describe('review: images of an encrypted untagged file', () => {
  it('cannot tell that it draws no images, since inline images are only in the content', async () => {
    const bytes = pdf(
      [
        '<< /Type /Catalog /Pages 2 0 R >>',
        '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
        '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 9 9] /Contents 4 0 R >>',
        { dict: '', stream: 'q BI /W 1 /H 1 /BPC 8 /CS /G ID \x00 EI Q' },
        ENCRYPT,
      ],
      `${ENCRYPTED_TRAILER} 5 0 R`,
    );
    const found = (await checks(bytes)).get('figures');
    expect(found?.status).toBe('unknown');
    expect(found?.found).toMatch(/encrypted/);
  });
});

const XMP_PACKET =
  '<x:xmpmeta xmlns:x="adobe:ns:meta/"><rdf:RDF xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#"><rdf:Description rdf:about="" xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:pdfuaid="http://www.aiim.org/pdfua/ns/id/"><dc:title><rdf:Alt><rdf:li xml:lang="x-default">Report</rdf:li></rdf:Alt></dc:title><pdfuaid:part>1</pdfuaid:part></rdf:Description></rdf:RDF></x:xmpmeta>';

/** An encrypted file whose only title and PDF/UA identifier are in its XMP metadata. */
const encryptedWithXmp = () =>
  doc({
    catalog: '/Metadata 8 0 R',
    extra: [{ dict: '/Type /Metadata /Subtype /XML', stream: XMP_PACKET }, ENCRYPT],
    trailer: `${ENCRYPTED_TRAILER} 9 0 R`,
  });

describe('review: the title of an encrypted file', () => {
  it('cannot tell when the only place left to look is encrypted metadata', async () => {
    const found = (await checks(encryptedWithXmp())).get('title');
    expect(found?.status).toBe('unknown');
    const noXmp = doc({ extra: [ENCRYPT], trailer: `${ENCRYPTED_TRAILER} 8 0 R` });
    expect(await statusOf(noXmp, 'title')).toBe('fail');
  });
});

describe('review: the PDF/UA identifier of an encrypted file', () => {
  it('cannot tell when the metadata that would hold it is encrypted', async () => {
    expect(await statusOf(encryptedWithXmp(), 'pdfua')).toBe('unknown');
    const noXmp = doc({ extra: [ENCRYPT], trailer: `${ENCRYPTED_TRAILER} 8 0 R` });
    expect(await statusOf(noXmp, 'pdfua')).toBe('fail');
  });
});

/**
 * The rule, pinned: never pass, and never fail for something not found, on
 * incomplete evidence; cannot tell only when evidence is incomplete; an
 * untagged file fails what needs tags. One well-made file is read once, then
 * each column takes away one kind of evidence the engine can lose.
 */
describe('review: every check against every kind of incomplete evidence', () => {
  type Inspection = Awaited<ReturnType<typeof inspectAccessibility>>;
  type Facts = NonNullable<Inspection['accessibility']>;
  type Structure = NonNullable<Facts['structure']>;

  const wellMade = () =>
    doc({
      catalog: `${TAGGED} /ViewerPreferences << /DisplayDocTitle true >> /Metadata 15 0 R`,
      pages: 3,
      tree: '8 0 R 9 0 R 10 0 R 13 0 R 14 0 R',
      font: '<< /Type /Font /Subtype /TrueType /BaseFont /ABCDEF+Body /FontDescriptor << /Type /FontDescriptor /FontName /ABCDEF+Body /Flags 32 /FontFile2 16 0 R >> >>',
      extra: [
        elem('H1', '/Pg 3 0 R /K 0'),
        elem('Figure', '/Alt (A chart) /Pg 3 0 R /K 1'),
        elem('Table', '/Pg 3 0 R /K 11 0 R'),
        '<< /Type /StructElem /S /TR /P 10 0 R /K 12 0 R >>',
        '<< /Type /StructElem /S /TH /P 11 0 R /Pg 3 0 R /K 2 >>',
        elem('P', '/Pg 17 0 R /K [0 1 2]'),
        elem('P', '/Pg 18 0 R /K [0 1 2]'),
        { dict: '/Type /Metadata /Subtype /XML', stream: XMP_PACKET },
        { dict: '', stream: '\x00\x01\x00\x00' },
      ],
      content:
        '/H1 << /MCID 0 >> BDC BT /F1 12 Tf (Title) Tj ET EMC /Figure << /MCID 1 >> BDC /Im1 Do EMC /TH << /MCID 2 >> BDC BT /F1 9 Tf (Head) Tj ET EMC',
    });

  const stopTree = (structure: Structure) => {
    structure.truncated = true;
  };
  const stopTreeEarly = (structure: Structure) => {
    Object.assign(structure, {
      truncated: true,
      elements: 0,
      markedContentRefs: 0,
      types: [],
      headings: [],
      headingCount: 0,
      pagesReached: [],
      figures: { total: 0, withAlternative: 0, unreadable: 0, without: 0, pagesWithout: [] },
      tables: { total: 0, withHeaderCells: 0, pagesWithoutHeaderCells: [] },
    });
  };
  /** The encryption facts of a real encrypted file, read in the test below. */
  let encryption: Inspection['header']['encryption'] = null;
  /** What the engine gives for an encrypted file it can parse: no content, strings and XMP unread. */
  const encrypt = (r: Inspection, facts: Facts) => {
    r.encrypted = true;
    r.header.encryption = encryption;
    facts.content = null;
    facts.xmpTitle = null;
    const document = r.document!;
    document.language = null;
    document.title = null;
    document.claims.pdfua = null;
    if (facts.structure) {
      facts.structure.figures.withAlternative = 0;
      facts.structure.figures.unreadable = 1;
    }
  };
  const untag = (r: Inspection, facts: Facts) => {
    r.document!.tagged = false;
    facts.structure = null;
  };

  const dangling = {
    entries: ['Info', 'Metadata', 'Outlines', 'ViewerPreferences'],
    document: 4,
    resources: 2,
    structure: 3,
    pages: 1,
  };

  const columns: Record<string, (r: Inspection, facts: Facts) => void> = {
    complete: () => {},
    contentStopped: (_, facts) => {
      facts.content!.truncated = true;
    },
    contentUnreadable: (_, facts) => {
      facts.content!.pagesUnreadable = [2];
    },
    encrypted: encrypt,
    treeStopped: (_, facts) => stopTree(facts.structure!),
    treeStoppedEmpty: (_, facts) => stopTreeEarly(facts.structure!),
    untagged: untag,
    resourcesStopped: (r) => {
      r.resources!.truncated = true;
    },
    encryptedUntagged: (r, facts) => {
      encrypt(r, facts);
      untag(r, facts);
    },
    encryptedUntaggedNoImages: (r, facts) => {
      encrypt(r, facts);
      untag(r, facts);
      r.resources!.images = [];
    },
    encryptedUntaggedStopped: (r, facts) => {
      encrypt(r, facts);
      untag(r, facts);
      r.resources!.images = [];
      r.resources!.truncated = true;
    },
    // Objects in an encrypted object stream: references that resolve to nothing.
    encryptedObjectStream: (r, facts) => {
      encrypt(r, facts);
      facts.unresolved = dangling;
      // What the dangling entries leave the reader with.
      facts.displayDocTitle = null;
      facts.titleDeclared = false;
      r.document!.hasXmp = false;
      r.document!.outlineItems = 0;
    },
    // The same references to nothing in a plain file are damage: read as absent.
    plainDangling: (_, facts) => {
      facts.unresolved = dangling;
    },
  };

  // One letter per column above, in order: P pass, F fail, U cannot tell.
  const expected: Record<CheckId, string> = {
    tagged: /*      */ 'PPPPPUFPFFFPP',
    language: /*    */ 'PPPUPPPPUUUUP',
    title: /*       */ 'PPPUPPPPUUUUP',
    displayTitle: /**/ 'PPPPPPPPPPPUP',
    figures: /*     */ 'PPPUUUFPFUUUP',
    images: /*      */ 'PUUUPPPPUUUUP',
    text: /*        */ 'PUUUPPPPUUUUP',
    linked: /*      */ 'PUUUUUFPFFFUP',
    tabs: /*        */ 'PPPPPPPPPPPUP',
    headings: /*    */ 'PPPPUUFPFFFUP',
    tables: /*      */ 'PPPPUUUPUUUUP',
    roles: /*       */ 'PPPPUUUPUUUUP',
    fonts: /*       */ 'PPPPPPPUPPUUP',
    bookmarks: /*   */ 'PPPPPPPPPPPPP',
    pdfua: /*       */ 'PPPUPPPPUUUUP',
    encryption: /*  */ 'PPPPPPPPPPPPP',
  };

  it('gives the expected status for each check and each kind of evidence', async () => {
    const base = await inspectAccessibility(wellMade());
    encryption = (await inspectAccessibility(encryptedObjectStreamPdf())).header.encryption;
    expect(encryption?.permissions?.accessibility).toBe(true);
    const letter: Record<Status, string> = { pass: 'P', fail: 'F', unknown: 'U' };
    const actual: Record<string, string> = {};
    for (const change of Object.values(columns)) {
      const result = structuredClone(base);
      change(result, result.accessibility!);
      for (const finding of runChecks(result)) {
        actual[finding.id] = (actual[finding.id] ?? '') + letter[finding.status];
      }
    }
    expect(actual).toEqual(expected);
    // The encrypted columns pass encryption on its permissions, not as "not encrypted".
    const encrypted = structuredClone(base);
    columns.encrypted!(encrypted, encrypted.accessibility!);
    const finding = runChecks(encrypted).find((each) => each.id === 'encryption');
    expect(finding?.found).toMatch(/permissions allow/);
  });
});

describe('review: an encrypted file whose objects sit in an encrypted object stream', () => {
  it('cannot tell about anything that rests on the objects it could not read', async () => {
    const found = await checks(encryptedObjectStreamPdf());
    const status = Object.fromEntries([...found].map(([id, finding]) => [id, finding.status]));
    expect(status).toEqual({
      tagged: 'unknown',
      // The catalog itself was read: it has no /Lang.
      language: 'fail',
      title: 'unknown',
      displayTitle: 'unknown',
      figures: 'unknown',
      images: 'unknown',
      text: 'unknown',
      linked: 'unknown',
      tabs: 'unknown',
      headings: 'unknown',
      tables: 'unknown',
      roles: 'unknown',
      fonts: 'unknown',
      // One page: bookmarks are not expected, whatever the outline holds.
      bookmarks: 'pass',
      pdfua: 'unknown',
      encryption: 'pass',
    });
    expect(found.get('tagged')?.found).toMatch(/could not be read/);
    expect(found.get('title')?.found).not.toMatch(/has no title/);
  });
});
