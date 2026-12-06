import * as lib from 'pdf-lib';
import { PDFName, PDFNumber } from 'pdf-lib';
import { describe, expect, it } from 'vitest';
import { ToolError } from '@/lib/errors';
import { readStructure, xmpTitle } from './accessibility';
import { scanContent, type Coverage } from './content';
import { PdfReader } from './document';
import {
  bytesOf,
  encryptedObjectStreamPdf,
  makeDocument,
  makeTagged,
  save,
  type ElementSpec,
} from './fixtures.test-helpers';
import { ACCESSIBILITY_LIMITS, inspectAccessibility, inspectPdf } from './index';

async function facts(spec: Parameters<typeof makeTagged>[0]) {
  const result = await inspectAccessibility(await save(await makeTagged(spec)));
  if (!result.accessibility) throw new Error('expected accessibility facts');
  return result.accessibility;
}

describe('inspectAccessibility: catalog facts', () => {
  it('reports no structure for an untagged file', async () => {
    const fixture = await makeDocument(2);
    const result = await inspectAccessibility(await save(fixture));
    expect(result.document?.tagged).toBe(false);
    expect(result.accessibility?.structure).toBeNull();
    expect(result.accessibility?.languageDeclared).toBe(false);
    expect(result.accessibility?.titleDeclared).toBe(false);
    expect(result.accessibility?.displayDocTitle).toBeNull();
    expect(result.accessibility?.xmpTitle).toBeNull();
    expect(result.accessibility?.tabs).toEqual({
      structure: [],
      other: [],
      missing: [1, 2],
      withAnnotations: [],
    });
  });

  it('gives everything inspectPdf gives', async () => {
    const bytes = await save(await makeTagged({ elements: [], lang: 'en' }));
    const { accessibility, ...rest } = await inspectAccessibility(bytes);
    expect(rest).toEqual(await inspectPdf(bytes));
    expect(accessibility).not.toBeNull();
  });

  it('reads an empty tree as a tree with no elements', async () => {
    const result = await facts({ elements: [] });
    expect(result.structure).toMatchObject({
      elements: 0,
      markedContentRefs: 0,
      headingCount: 0,
      parentTree: true,
      repeatedElements: false,
      truncated: false,
    });
  });

  it('reads the language, title, title display and XMP title', async () => {
    const result = await facts({
      lang: 'fr-CA',
      title: 'Rapport annuel',
      displayDocTitle: false,
      xmp: '<x:xmpmeta><rdf:RDF><rdf:Description><dc:title><rdf:Alt><rdf:li xml:lang="x-default">Q&amp;A &#233;t&#xE9; 😀</rdf:li></rdf:Alt></dc:title></rdf:Description></rdf:RDF></x:xmpmeta>',
    });
    expect(result.languageDeclared).toBe(true);
    expect(result.titleDeclared).toBe(true);
    expect(result.displayDocTitle).toBe(false);
    expect(result.xmpTitle).toBe('Q&A été 😀');
    expect((await facts({ displayDocTitle: true })).displayDocTitle).toBe(true);
  });

  it('reads the tab order of each page and which pages carry annotations', async () => {
    const fixture = await makeTagged({ pages: 3, tabs: 'S' });
    fixture.pages[2]?.node.set(PDFName.of('Tabs'), PDFName.of('R'));
    fixture.pages[1]?.node.delete(PDFName.of('Tabs'));
    const link = fixture.doc.context.obj({ Type: 'Annot', Subtype: 'Link', Rect: [0, 0, 10, 10] });
    fixture.pages[0]?.node.set(
      PDFName.of('Annots'),
      fixture.doc.context.obj([fixture.doc.context.register(link)]),
    );
    const result = await inspectAccessibility(await save(fixture));
    expect(result.accessibility?.tabs).toEqual({
      structure: [1],
      other: [3],
      missing: [2],
      withAnnotations: [1],
    });
  });
});

describe('inspectAccessibility: structure tree', () => {
  const tree: ElementSpec[] = [
    {
      type: 'Document',
      page: 0,
      kids: [
        { type: 'H1', mcid: 0 },
        { type: 'P', mcid: 1 },
        { type: 'H3', mcid: 2 },
        { type: 'Figure', alt: 'A bar chart of sales', mcid: 3 },
        { type: 'Figure', mcid: 4, page: 1 },
        { type: 'Figure', alt: '   ', mcid: 5, page: 1 },
        { type: 'MyFigure', actualText: 'Logo', mcid: 6 },
        { type: 'H', mcid: 7 },
        {
          type: 'Table',
          kids: [
            {
              type: 'TR',
              kids: [
                { type: 'TH', mcid: 8 },
                { type: 'TD', mcid: 9 },
              ],
            },
          ],
        },
        {
          type: 'Table',
          page: 1,
          kids: [{ type: 'TR', kids: [{ type: 'TD', mcid: 0 }] }],
        },
        { type: 'Heading2', mcid: 10 },
        { type: 'Weird', mcid: 11 },
      ],
    },
  ];

  it('counts elements, headings in order, figures and tables', async () => {
    const result = await facts({
      pages: 3,
      elements: tree,
      roleMap: { MyFigure: 'Figure', Heading2: 'Custom', Custom: 'H2', Weird: 'Weirder' },
    });
    const structure = result.structure;
    expect(structure?.elements).toBe(18);
    expect(structure?.markedContentRefs).toBe(13);
    expect(structure?.maxDepth).toBe(4);
    expect(structure?.headings).toEqual([
      { level: 1, page: 1 },
      { level: 3, page: 1 },
      { level: null, page: 1 },
      { level: 2, page: 1 },
    ]);
    expect(structure?.headingCount).toBe(4);
    expect(structure?.figures).toEqual({
      total: 4,
      withAlternative: 2,
      unreadable: 0,
      without: 2,
      pagesWithout: [2],
    });
    expect(structure?.tables).toEqual({
      total: 2,
      withHeaderCells: 1,
      pagesWithoutHeaderCells: [2],
    });
    expect(structure?.unmappedTypes).toEqual(['Weird']);
    expect(structure?.types.find((entry) => entry.type === 'Figure')?.count).toBe(4);
    expect(structure?.types.find((entry) => entry.type === 'H2')?.count).toBe(1);
    expect(structure?.pagesReached).toEqual([1, 2]);
  });

  it('treats a role-map loop as unmapped, not as a hang', async () => {
    const result = await facts({
      elements: [{ type: 'A', mcid: 0 }],
      roleMap: { A: 'B', B: 'A' },
    });
    expect(result.structure?.unmappedTypes).toEqual(['A']);
  });

  it('finds header cells in nested tables by the nearest table', async () => {
    const result = await facts({
      elements: [
        {
          type: 'Table',
          kids: [
            {
              type: 'TR',
              kids: [{ type: 'TD', kids: [{ type: 'Table', kids: [{ type: 'TH' }] }] }],
            },
          ],
        },
      ],
    });
    expect(result.structure?.tables.total).toBe(2);
    expect(result.structure?.tables.withHeaderCells).toBe(1);
  });
});

describe('readStructure: hostile trees', () => {
  async function reader() {
    const fixture = await makeDocument(1);
    const { context } = fixture.doc;
    return { fixture, context, r: new PdfReader(lib, context, false) };
  }
  const pageIndex = new Map<object, number>();

  it('stops at an element that contains itself and reports the loop', async () => {
    const { context, r } = await reader();
    const element = context.obj({ Type: 'StructElem', S: 'Sect' });
    const ref = context.register(element);
    element.set(PDFName.of('K'), context.obj([ref, PDFNumber.of(0)]));
    const root = context.obj({ Type: 'StructTreeRoot', K: ref });
    const result = readStructure(r, root, pageIndex);
    expect(result.elements).toBe(1);
    expect(result.repeatedElements).toBe(true);
    expect(result.markedContentRefs).toBe(1);
  });

  it('walks nesting far deeper than a recursive walk could', async () => {
    const { context, r } = await reader();
    let child = context.register(context.obj({ Type: 'StructElem', S: 'P', K: 0 }));
    for (let i = 0; i < 100_000; i += 1) {
      child = context.register(context.obj({ Type: 'StructElem', S: 'Div', K: child }));
    }
    const root = context.obj({ Type: 'StructTreeRoot', K: child });
    const result = readStructure(r, root, pageIndex);
    expect(result.elements).toBe(100_001);
    expect(result.maxDepth).toBe(100_001);
    expect(result.truncated).toBe(false);
  });

  it('caps a million children declared in one array', async () => {
    const { context, r } = await reader();
    const kids = Array.from({ length: 1_000_000 }, (_, i) => PDFNumber.of(i));
    const element = context.obj({ Type: 'StructElem', S: 'P' });
    element.set(PDFName.of('K'), context.obj(kids));
    const root = context.obj({ Type: 'StructTreeRoot', K: context.register(element) });
    const started = Date.now();
    const result = readStructure(r, root, pageIndex);
    expect(result.truncated).toBe(true);
    expect(result.markedContentRefs).toBe(ACCESSIBILITY_LIMITS.structureItems - 1);
    expect(Date.now() - started).toBeLessThan(5_000);
  });

  it('honours an aborted signal', async () => {
    const { context, r } = await reader();
    const kids = Array.from({ length: 50_000 }, (_, i) => PDFNumber.of(i));
    const root = context.obj({ Type: 'StructTreeRoot' });
    root.set(PDFName.of('K'), context.obj(kids));
    const controller = new AbortController();
    controller.abort();
    expect(() => readStructure(r, root, pageIndex, controller.signal)).toThrow();
  });

  it('survives a deeply nested tree saved to a file and read back', async () => {
    const fixture = await makeDocument(1);
    const { context } = fixture.doc;
    let child = context.register(context.obj({ Type: 'StructElem', S: 'Span', K: 0 }));
    for (let i = 0; i < 20_000; i += 1) {
      child = context.register(context.obj({ Type: 'StructElem', S: 'Div', K: child }));
    }
    fixture.doc.catalog.set(PDFName.of('MarkInfo'), context.obj({ Marked: true }));
    fixture.doc.catalog.set(
      PDFName.of('StructTreeRoot'),
      context.register(context.obj({ Type: 'StructTreeRoot', K: child })),
    );
    const result = await inspectAccessibility(await save(fixture));
    expect(result.accessibility?.structure?.maxDepth).toBe(20_001);
  });
});

describe('scanContent', () => {
  function scan(text: string, mcidProperties: string[] = [], initial: Coverage = 'none') {
    const counts = {
      text: { tagged: 0, artifact: 0, none: 0 },
      images: { tagged: 0, artifact: 0, none: 0 },
      xobjects: [] as string[],
      marked: { tagged: 0, artifact: 0, none: 0 },
    };
    const result = scanContent(
      bytesOf(text),
      {
        propertiesHaveMcid: (name) => mcidProperties.includes(name),
        text: (coverage) => (counts.text[coverage] += 1),
        inlineImage: (coverage) => (counts.images[coverage] += 1),
        xobject: (name, coverage) => {
          counts.xobjects.push(`${name}:${coverage}`);
        },
        marked: (kind) => (counts.marked[kind] += 1),
      },
      initial,
      { operators: 1_000_000 },
    );
    return { ...counts, ...result };
  }

  it('places text and images inside tagged content, artifacts or neither', () => {
    const result = scan(
      '/P <</MCID 0>> BDC BT /F1 12 Tf (Hi) Tj ET EMC\n' +
        '/Artifact BMC q /Im1 Do Q EMC\n' +
        'BT [(A) -20 (B)] TJ ET /Im2 Do\n' +
        "/Span <</ActualText (x)>> BDC BT (y) ' ET EMC",
    );
    expect(result.text).toEqual({ tagged: 1, artifact: 0, none: 2 });
    expect(result.xobjects).toEqual(['Im1:artifact', 'Im2:none']);
    expect(result.marked).toEqual({ tagged: 1, artifact: 1, none: 1 });
    expect(result.unbalanced).toBe(false);
  });

  it('nests: an untagged span inside tagged content stays tagged', () => {
    const result = scan('/P <</MCID 3>> BDC /Span BMC BT (a) Tj ET EMC EMC');
    expect(result.text.tagged).toBe(1);
  });

  it('follows MCIDs in named property lists', () => {
    expect(scan('/P /MC0 BDC BT (a) Tj ET EMC', ['MC0']).text.tagged).toBe(1);
    expect(scan('/P /MC1 BDC BT (a) Tj ET EMC', ['MC0']).text.none).toBe(1);
  });

  it('is not fooled by operators inside strings, comments, arrays and nested dictionaries', () => {
    const result = scan(
      '% EMC BDC Tj\n' +
        '/P <</X <</MCID 1>> /A [/MCID 2] /MCID (no)>> BDC EMC\n' +
        'BT (a \\) EMC (Tj) ) Tj <454d43> Tj ET',
    );
    expect(result.marked).toEqual({ tagged: 0, artifact: 0, none: 1 });
    expect(result.text.none).toBe(2);
    expect(result.unbalanced).toBe(false);
  });

  it('counts inline images and skips their binary data', () => {
    const result = scan(
      '/Figure <</MCID 0>> BDC BI /W 2 /H 1 /BPC 8 /CS /G ID \x00EMC\xff EI EMC BI /W 1 ID x EI',
    );
    expect(result.images).toEqual({ tagged: 1, artifact: 0, none: 1 });
    expect(result.unbalanced).toBe(false);
  });

  it('reports unbalanced marked content', () => {
    expect(scan('EMC').unbalanced).toBe(true);
    expect(scan('/P BMC').unbalanced).toBe(true);
  });

  it('starts from the coverage it is drawn in', () => {
    expect(scan('BT (a) Tj ET', [], 'tagged').text.tagged).toBe(1);
  });

  it('stops when the operator budget runs out', () => {
    const result = scanContent(
      bytesOf('q Q '.repeat(100)),
      {
        propertiesHaveMcid: () => false,
        text: () => undefined,
        inlineImage: () => undefined,
        xobject: () => undefined,
        marked: () => undefined,
      },
      'none',
      { operators: 10 },
    );
    expect(result.truncated).toBe(true);
  });

  it('survives garbage, unclosed strings and dictionaries without throwing', () => {
    expect(() => scan('<< /MCID 1 BDC ((((( [[[ ')).not.toThrow();
    expect(() => scan('\xff\x00}{)>>]] EMC')).not.toThrow();
    expect(scan('<< /MCID 1 BT (a) Tj').text.none).toBe(1);
  });
});

describe('inspectAccessibility: content streams', () => {
  it('reports untagged text and images per page', async () => {
    const result = await facts({
      pages: 3,
      elements: [],
      content: [
        '/P <</MCID 0>> BDC BT /F1 12 Tf 50 700 Td (Tagged) Tj ET EMC /Artifact BMC /Im1 Do EMC',
        'BT /F1 12 Tf 50 700 Td (Loose) Tj ET /Im1 Do',
        '/P <</MCID 0>> BDC EMC EMC',
      ],
    });
    expect(result.content).toEqual({
      pagesScanned: 3,
      pagesUnreadable: [],
      truncated: false,
      taggedSequences: 2,
      artifactSequences: 1,
      textInside: 1,
      textOutside: 1,
      pagesWithTextOutside: [2],
      images: { tagged: 0, artifact: 1, outside: 1 },
      pagesWithImagesOutside: [2],
      unbalancedPages: [3],
      pagesWithTaggedContent: [1, 3],
    });
  });

  it('follows form XObjects with the coverage they are drawn in', async () => {
    const fixture = await makeTagged({
      pages: 1,
      elements: [],
      content: ['/Fm1 Do /P <</MCID 0>> BDC /Fm1 Do EMC'],
    });
    const { context } = fixture.doc;
    const xobjects = fixture.pages[0]?.node.Resources()?.lookup(PDFName.of('XObject'), lib.PDFDict);
    const image = xobjects?.get(PDFName.of('Im1'));
    const form = context.stream(bytesOf('BT /F1 9 Tf (in form) Tj ET /Im1 Do /Fm1 Do'), {
      Type: 'XObject',
      Subtype: 'Form',
      BBox: [0, 0, 10, 10],
    } as never);
    const formRef = context.register(form);
    // The form also draws itself: the loop must be cut.
    form.dict.set(PDFName.of('Resources'), context.obj({ XObject: { Im1: image, Fm1: formRef } }));
    xobjects?.set(PDFName.of('Fm1'), formRef);
    const result = await inspectAccessibility(await save(fixture));
    expect(result.accessibility?.content?.textOutside).toBe(1);
    expect(result.accessibility?.content?.images).toEqual({ tagged: 1, artifact: 0, outside: 1 });
  });
});

describe('inspectAccessibility: encrypted and damaged files', () => {
  it('reads structure but no text or content from an encrypted file it can parse', async () => {
    const fixture = await makeTagged({
      lang: 'en',
      title: 'Secret',
      elements: [{ type: 'Figure', alt: 'x', mcid: 0, page: 0 }],
      content: ['/Figure <</MCID 0>> BDC /Im1 Do EMC'],
    });
    const { context } = fixture.doc;
    context.trailerInfo.Encrypt = context.register(
      context.obj({ Filter: 'Standard', V: 2, R: 3, Length: 128, P: -1 }),
    );
    const result = await inspectAccessibility(await save(fixture));
    expect(result.encrypted).toBe(true);
    expect(result.document?.language).toBeNull();
    expect(result.accessibility?.languageDeclared).toBe(true);
    expect(result.accessibility?.titleDeclared).toBe(true);
    expect(result.accessibility?.structure?.figures).toMatchObject({ total: 1, unreadable: 1 });
    expect(result.accessibility?.content).toBeNull();
  });

  it('gives header facts only for an encrypted file it cannot parse', async () => {
    const result = await inspectAccessibility(
      bytesOf(
        '%PDF-1.7\nstream garbage \x00\x01\x02 endstream\n5 0 obj << /Filter /Standard /V 5 /R 6 /P -1 >> endobj\ntrailer << /Encrypt 5 0 R >>\n%%EOF',
      ),
    );
    expect(result.encrypted).toBe(true);
    expect(result.document).toBeNull();
    expect(result.accessibility).toBeNull();
  });

  it('refuses a damaged file in words', async () => {
    const error = await inspectAccessibility(bytesOf('%PDF-1.7\nnot really a pdf')).catch(
      (caught: unknown) => caught,
    );
    expect(error).toBeInstanceOf(ToolError);
  });
});

describe('xmpTitle', () => {
  it('reads the first entry and ignores markup it cannot use', () => {
    expect(
      xmpTitle('<dc:title><rdf:Alt><rdf:li>One</rdf:li><rdf:li>Two</rdf:li></rdf:Alt></dc:title>'),
    ).toBe('One');
    expect(xmpTitle('<dc:title><rdf:Alt><rdf:li>  </rdf:li></rdf:Alt></dc:title>')).toBeNull();
    expect(xmpTitle('<dc:creator>x</dc:creator>')).toBeNull();
    expect(
      xmpTitle('<dc:title><rdf:Alt><rdf:li>&#0;&#x110000;ok</rdf:li></rdf:Alt></dc:title>'),
    ).toBe('ok');
  });

  it('is linear on a hostile packet', () => {
    const started = Date.now();
    xmpTitle(`<dc:title>${'<rdf:li '.repeat(100_000)}`);
    expect(Date.now() - started).toBeLessThan(2_000);
  });
});

describe('inspectAccessibility: references that do not resolve', () => {
  it('names the catalog and trailer entries, and counts misses by walk, in an encrypted object stream', async () => {
    const result = await inspectAccessibility(encryptedObjectStreamPdf());
    const unresolved = result.accessibility?.unresolved;
    expect(unresolved?.entries).toEqual([
      'Info',
      'MarkInfo',
      'Metadata',
      'Outlines',
      'StructTreeRoot',
      'ViewerPreferences',
    ]);
    expect(unresolved?.document).toBeGreaterThan(0);
    expect(unresolved?.resources).toBeGreaterThan(0);
    expect(unresolved?.pages).toBeGreaterThan(0);
  });

  it('reports nothing for a file whose references all resolve', async () => {
    const tagged = await facts({ elements: [{ type: 'P', mcid: 0, page: 0 }], title: 'T' });
    expect(tagged.unresolved).toEqual({
      entries: [],
      document: 0,
      resources: 0,
      structure: 0,
      pages: 0,
    });
  });
});
