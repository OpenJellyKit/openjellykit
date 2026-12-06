import {
  PDFDocument,
  PDFName,
  PDFNumber,
  PDFString,
  StandardFonts,
  type PDFObject,
  type PDFRef,
} from 'pdf-lib';
import { describe, expect, it } from 'vitest';
import type { EncryptionFacts } from '@/engines/pdf-inspect';
import { ToolError } from '@/lib/errors';
import type { Readout } from '@/lib/readout';
import {
  checkEncryption,
  checkPdf,
  headingProblem,
  judgeLanguage,
  pagesLabel,
  runChecks,
  type CheckId,
  type Finding,
} from './logic';
import { inspectAccessibility } from '@/engines/pdf-inspect';

type Element = {
  type: string;
  alt?: string;
  mcid?: number;
  page?: number;
  kids?: Element[];
};

type Spec = {
  pages?: number;
  content?: string[];
  marked?: boolean;
  elements?: Element[];
  lang?: string;
  title?: string;
  displayDocTitle?: boolean;
  tabs?: string;
  pdfua?: string;
  /** Use an embedded (TrueType) font for /F1 instead of Helvetica. */
  embeddedFont?: boolean;
  outline?: boolean;
  linkOnPage?: number;
  roleMap?: Record<string, string>;
  encrypt?: number;
};

const latin1 = (text: string) => Uint8Array.from(text, (c) => c.charCodeAt(0) & 255);

async function build(spec: Spec = {}): Promise<Uint8Array> {
  const doc = await PDFDocument.create({ updateMetadata: false });
  const { context } = doc;
  const pages = Array.from({ length: spec.pages ?? 1 }, () => doc.addPage([300, 300]));
  let font: PDFRef;
  if (spec.embeddedFont) {
    const program = context.register(context.stream(new Uint8Array([0, 1, 0, 0])));
    const descriptor = context.obj({ Type: 'FontDescriptor', FontName: 'ABCDEF+Body' });
    descriptor.set(PDFName.of('FontFile2'), program);
    const dict = context.obj({ Type: 'Font', Subtype: 'TrueType', BaseFont: 'ABCDEF+Body' });
    dict.set(PDFName.of('FontDescriptor'), context.register(descriptor));
    font = context.register(dict);
  } else {
    font = (await doc.embedFont(StandardFonts.Helvetica)).ref;
  }
  const image = context.register(
    context.stream(new Uint8Array([0]), {
      Type: 'XObject',
      Subtype: 'Image',
      Width: 1,
      Height: 1,
      BitsPerComponent: 8,
      ColorSpace: 'DeviceGray',
    } as never),
  );
  for (const [index, page] of pages.entries()) {
    page.node.setFontDictionary(PDFName.of('F1'), font);
    page.node.setXObject(PDFName.of('Im1'), image);
    const text = spec.content?.[index];
    if (text !== undefined) {
      page.node.set(PDFName.of('Contents'), context.register(context.stream(latin1(text))));
    }
    if (spec.tabs) page.node.set(PDFName.of('Tabs'), PDFName.of(spec.tabs));
  }
  if (spec.linkOnPage !== undefined) {
    const link = context.register(
      context.obj({ Type: 'Annot', Subtype: 'Link', Rect: [0, 0, 10, 10] }),
    );
    pages[spec.linkOnPage]?.node.set(PDFName.of('Annots'), context.obj([link]));
  }
  const catalog = doc.catalog;
  if (spec.marked ?? spec.elements !== undefined) {
    catalog.set(PDFName.of('MarkInfo'), context.obj({ Marked: true }));
  }
  if (spec.lang !== undefined) catalog.set(PDFName.of('Lang'), PDFString.of(spec.lang));
  if (spec.title !== undefined) doc.setTitle(spec.title);
  if (spec.displayDocTitle !== undefined) {
    catalog.set(
      PDFName.of('ViewerPreferences'),
      context.obj({ DisplayDocTitle: spec.displayDocTitle }),
    );
  }
  if (spec.pdfua !== undefined) {
    const xmp = `<x:xmpmeta><rdf:RDF><rdf:Description pdfuaid:part="${spec.pdfua}"/></rdf:RDF></x:xmpmeta>`;
    catalog.set(
      PDFName.of('Metadata'),
      context.register(context.stream(latin1(xmp), { Type: 'Metadata', Subtype: 'XML' } as never)),
    );
  }
  if (spec.outline) {
    const outlines = context.obj({ Type: 'Outlines' });
    const item = context.obj({ Title: PDFString.of('Start') });
    const itemRef = context.register(item);
    outlines.set(PDFName.of('First'), itemRef);
    outlines.set(PDFName.of('Last'), itemRef);
    catalog.set(PDFName.of('Outlines'), context.register(outlines));
  }
  if (spec.elements) {
    const make = (element: Element): PDFRef => {
      const dict = context.obj({ Type: 'StructElem' });
      dict.set(PDFName.of('S'), PDFName.of(element.type));
      if (element.alt !== undefined) dict.set(PDFName.of('Alt'), PDFString.of(element.alt));
      const page = pages[element.page ?? 0];
      if (page) dict.set(PDFName.of('Pg'), page.ref);
      const kids: PDFObject[] = (element.kids ?? []).map(make);
      if (element.mcid !== undefined) kids.push(PDFNumber.of(element.mcid));
      if (kids.length > 0) dict.set(PDFName.of('K'), context.obj(kids));
      return context.register(dict);
    };
    const root = context.obj({ Type: 'StructTreeRoot' });
    root.set(PDFName.of('K'), context.obj(spec.elements.map(make)));
    root.set(PDFName.of('ParentTree'), context.obj({ Nums: [] }));
    if (spec.roleMap) {
      const map = context.obj({});
      for (const [from, to] of Object.entries(spec.roleMap)) {
        map.set(PDFName.of(from), PDFName.of(to));
      }
      root.set(PDFName.of('RoleMap'), map);
    }
    catalog.set(PDFName.of('StructTreeRoot'), context.register(root));
  }
  if (spec.encrypt !== undefined) {
    context.trailerInfo.Encrypt = context.register(
      context.obj({ Filter: 'Standard', V: 2, R: 3, Length: 128, P: spec.encrypt }),
    );
  }
  return doc.save({ useObjectStreams: false });
}

async function findings(spec: Spec): Promise<Record<CheckId, Finding>> {
  const list = runChecks(await inspectAccessibility(await build(spec)));
  return Object.fromEntries(list.map((finding) => [finding.id, finding])) as Record<
    CheckId,
    Finding
  >;
}

const statuses = (record: Record<CheckId, Finding>) =>
  Object.fromEntries(Object.entries(record).map(([id, finding]) => [id, finding.status]));

/** A document that passes every check this tool makes. */
const GOOD: Spec = {
  pages: 1,
  lang: 'en-GB',
  title: 'Annual report 2026',
  displayDocTitle: true,
  tabs: 'S',
  pdfua: '1',
  embeddedFont: true,
  linkOnPage: 0,
  content: [
    '/H1 <</MCID 0>> BDC BT /F1 18 Tf 20 260 Td (Results) Tj ET EMC\n' +
      '/P <</MCID 1>> BDC BT /F1 10 Tf 20 240 Td (Sales grew.) Tj ET EMC\n' +
      '/Figure <</MCID 2>> BDC q 50 0 0 50 20 150 cm /Im1 Do Q EMC\n' +
      '/TH <</MCID 3>> BDC BT /F1 10 Tf 20 120 Td (Year) Tj ET EMC\n' +
      '/TD <</MCID 4>> BDC BT /F1 10 Tf 80 120 Td (2026) Tj ET EMC\n' +
      '/Artifact BMC BT /F1 8 Tf 140 10 Td (1) Tj ET EMC',
  ],
  elements: [
    {
      type: 'Document',
      kids: [
        { type: 'H1', mcid: 0 },
        { type: 'P', mcid: 1 },
        { type: 'Figure', alt: 'A rising bar chart', mcid: 2 },
        {
          type: 'Table',
          kids: [
            {
              type: 'TR',
              kids: [
                { type: 'TH', mcid: 3 },
                { type: 'TD', mcid: 4 },
              ],
            },
          ],
        },
      ],
    },
  ],
};

describe('runChecks: known answers', () => {
  it('passes every check for a well-made tagged document', async () => {
    const result = await findings(GOOD);
    for (const finding of Object.values(result)) expect(finding.status, finding.id).toBe('pass');
    expect(result.language.found).toBe('The language is “en-GB” (British English).');
    expect(result.title.found).toBe('The title is “Annual report 2026”.');
    expect(result.figures.found).toBe('The one figure has alternative text.');
    expect(result.tables.found).toBe('1 table, each with header cells.');
    expect(result.headings.found).toBe('1 heading, with no skipped levels.');
    expect(result.linked.found).toBe(
      'The tree points to 5 pieces of marked content on 1 page, and has a parent tree.',
    );
    expect(result.images.found).toBe(
      'Every image is tagged or marked as an artifact (1 tagged, 0 as artifacts).',
    );
    expect(result.fonts.found).toBe('The one font is embedded.');
    expect(result.pdfua.found).toBe(
      'The file claims PDF/UA-1. The claim is not verified by this check.',
    );
  });

  it('fails an untagged document on tags, language, title and fonts', async () => {
    const result = await findings({
      pages: 1,
      content: ['BT /F1 12 Tf 20 200 Td (Hello) Tj ET /Im1 Do'],
    });
    expect(statuses(result)).toEqual({
      tagged: 'fail',
      language: 'fail',
      title: 'fail',
      displayTitle: 'fail',
      figures: 'fail',
      images: 'fail',
      text: 'fail',
      linked: 'fail',
      tabs: 'pass',
      headings: 'unknown',
      tables: 'unknown',
      roles: 'unknown',
      fonts: 'fail',
      bookmarks: 'pass',
      pdfua: 'fail',
      encryption: 'pass',
    });
    expect(result.tagged.found).toBe(
      'The document is not tagged: it is not marked as tagged and has no structure tree.',
    );
    expect(result.figures.found).toBe(
      'The document is not tagged, so none of its 1 image can carry alternative text.',
    );
    expect(result.images.found).toBe('1 image is drawn outside any tag or artifact (page 1).');
    expect(result.fonts.found).toBe('1 font is not embedded: Helvetica.');
    expect(result.headings.found).toBe(
      'No headings are tagged. A document of 1 page may not need any.',
    );
  });

  it('fails a tagged document whose tree is empty, or whose tree is not marked', async () => {
    expect((await findings({ elements: [] })).tagged.found).toBe(
      'The document is marked as tagged, but its structure tree is empty.',
    );
    expect((await findings({ elements: [{ type: 'P' }], marked: false })).tagged.found).toBe(
      'The document has a structure tree but is not marked as tagged.',
    );
    expect((await findings({ marked: true })).tagged.found).toBe(
      'The document is marked as tagged, but it has no structure tree.',
    );
  });

  it('counts figures without alternative text, by page', async () => {
    const result = await findings({
      ...GOOD,
      pages: 2,
      content: undefined,
      elements: [
        { type: 'Figure', alt: 'Map of the site' },
        { type: 'Figure', page: 1 },
        { type: 'Figure', alt: '', page: 1 },
      ],
    });
    expect(result.figures.status).toBe('fail');
    expect(result.figures.found).toBe('2 of 3 figures have no alternative text (page 2).');
  });

  it('fails tables without header cells', async () => {
    const result = await findings({
      ...GOOD,
      content: undefined,
      elements: [
        { type: 'Table', kids: [{ type: 'TR', kids: [{ type: 'TH' }] }] },
        { type: 'Table', kids: [{ type: 'TR', kids: [{ type: 'TD' }] }] },
      ],
    });
    expect(result.tables.found).toBe('1 of 2 tables has no header cells (page 1).');
  });

  it('fails skipped heading levels and reports a non-standard type', async () => {
    const result = await findings({
      ...GOOD,
      pages: 3,
      content: undefined,
      roleMap: { Title1: 'H1' },
      elements: [{ type: 'Title1' }, { type: 'H2' }, { type: 'H4', page: 2 }, { type: 'Sidebar' }],
    });
    expect(result.headings.found).toBe(
      'A heading level is skipped: H2 is followed by H4 (page 3).',
    );
    expect(result.roles.found).toBe(
      'These types are not standard and are not mapped to one: Sidebar.',
    );
  });

  it('fails a long tagged document with no headings, and no bookmarks', async () => {
    const result = await findings({
      ...GOOD,
      pages: 12,
      content: undefined,
      elements: [{ type: 'P' }],
    });
    expect(result.headings.found).toBe('No headings are tagged.');
    expect(result.bookmarks.found).toBe('The document has 12 pages and no bookmarks.');
    expect((await findings({ ...GOOD, pages: 12, outline: true })).bookmarks.status).toBe('pass');
  });

  it('judges the language: absent, empty, malformed, undetermined, unknown', async () => {
    expect((await findings({ ...GOOD, lang: undefined })).language.found).toBe(
      'No document language is set.',
    );
    expect((await findings({ ...GOOD, lang: '' })).language.found).toBe(
      'A /Lang entry is present but empty.',
    );
    const malformed = await findings({ ...GOOD, lang: 'en_US' });
    expect(malformed.language.status).toBe('fail');
    expect(malformed.language.found).toBe('“en_US” is not a well-formed language tag.');
    expect((await findings({ ...GOOD, lang: 'und' })).language.status).toBe('fail');
    expect((await findings({ ...GOOD, lang: 'xx' })).language.status).toBe('unknown');
  });

  it('separates a title that is set from a title that is shown', async () => {
    const hidden = await findings({ ...GOOD, displayDocTitle: false });
    expect(hidden.title.status).toBe('pass');
    expect(hidden.displayTitle.found).toBe(
      'Viewers are told to show the file name rather than the title.',
    );
    const unset = await findings({ ...GOOD, displayDocTitle: undefined, title: undefined });
    expect(unset.title.found).toBe('No title is set.');
    expect(unset.displayTitle.found).toBe(
      'The file does not tell viewers to show its title, so most show the file name.',
    );
  });

  it('fails pages with links that do not use the structure tab order', async () => {
    const result = await findings({ ...GOOD, pages: 2, tabs: undefined, linkOnPage: 1 });
    expect(result.tabs.found).toBe(
      'These have links, fields or comments but do not declare the structure order: page 2.',
    );
  });

  it('fails text outside the tags, and unbalanced marked content', async () => {
    const loose = await findings({
      ...GOOD,
      content: ['/P <</MCID 0>> BDC BT (a) Tj ET EMC BT (b) Tj (c) Tj ET'],
    });
    expect(loose.text.found).toBe('2 text operations draw outside any tag or artifact (page 1).');
    const unbalanced = await findings({ ...GOOD, content: ['/P <</MCID 0>> BDC BT (a) Tj ET'] });
    expect(unbalanced.text.found).toBe('Marked content does not open and close in pairs (page 1).');
  });

  it('fails marked content the tree does not reach', async () => {
    const result = await findings({
      ...GOOD,
      pages: 2,
      content: ['/P <</MCID 0>> BDC EMC', '/P <</MCID 0>> BDC EMC'],
      elements: [{ type: 'P', mcid: 0 }],
    });
    expect(result.linked.found).toBe('Content on page 2 is marked but not reached by the tree.');
  });

  it('cannot tell what an encrypted file hides, and checks its permissions', async () => {
    const allowed = await findings({ ...GOOD, encrypt: -1 });
    expect(allowed.encryption.status).toBe('pass');
    expect(allowed.language.status).toBe('unknown');
    expect(allowed.title.status).toBe('unknown');
    expect(allowed.figures.found).toBe(
      '1 figure declares alternative text, but the file is encrypted, so it cannot be read.',
    );
    expect(allowed.text.status).toBe('unknown');
    expect(allowed.images.status).toBe('unknown');
    // Bit 10 (value 512) cleared: no extraction for accessibility.
    const blocked = await findings({ ...GOOD, encrypt: -1 - 512 });
    expect(blocked.encryption.found).toBe(
      'The file is encrypted, and its permissions forbid extracting content for accessibility.',
    );
  });
});

describe('checkEncryption', () => {
  const base: EncryptionFacts = {
    filter: 'Standard',
    version: 1,
    revision: 2,
    method: 'rc4',
    keyBits: 40,
    encryptsMetadata: true,
    permissions: {
      print: true,
      modify: true,
      copy: false,
      annotate: true,
      fillForms: null,
      accessibility: null,
      assemble: null,
      printHighQuality: null,
    },
  };
  it('treats revision 2 without copying as blocking screen readers', () => {
    expect(checkEncryption(base).found).toBe(
      'The file uses an old form of encryption that forbids copying, which also blocks screen readers.',
    );
  });
  it('cannot tell when the permissions cannot be read', () => {
    expect(checkEncryption({ ...base, permissions: null }).status).toBe('unknown');
  });
  it('passes a file without encryption', () => {
    expect(checkEncryption(null).status).toBe('pass');
  });
});

describe('judgeLanguage', () => {
  it('accepts well-formed tags the platform knows, with their names', () => {
    expect(judgeLanguage('fr-CA')).toEqual({ kind: 'ok', tag: 'fr-CA', name: 'Canadian French' });
    expect(judgeLanguage('zh-Hant-TW').kind).toBe('ok');
    expect(judgeLanguage('EN').kind).toBe('ok');
  });
  it('rejects what is not a language tag', () => {
    for (const tag of ['English US', 'en_US', '日本語', '-', 'en--GB']) {
      expect(judgeLanguage(tag).kind, tag).toBe('malformed');
    }
    expect(judgeLanguage('mul').kind).toBe('undetermined');
    expect(judgeLanguage('english').kind).toBe('unrecognised');
  });
});

describe('headingProblem', () => {
  const h = (...levels: (number | null)[]) => levels.map((level) => ({ level, page: null }));
  it('accepts a clean outline and going back up any number of levels', () => {
    expect(headingProblem(h(1, 2, 3, 1, 2))).toBeNull();
    expect(headingProblem(h(null, null))).toBeNull();
    expect(headingProblem([])).toBeNull();
  });
  it('reports the first problem', () => {
    expect(headingProblem(h(2, 3))).toBe('The first numbered heading is H2, not H1.');
    expect(headingProblem(h(1, 3))).toBe('A heading level is skipped: H1 is followed by H3.');
    expect(headingProblem(h(1, null))).toBe(
      'The document mixes unnumbered H headings with numbered H1–H6 headings.',
    );
  });
});

describe('pagesLabel', () => {
  it('names one page, compresses runs and shortens long lists', () => {
    expect(pagesLabel([4])).toBe('page 4');
    expect(pagesLabel([1, 2, 3, 7])).toBe('pages 1–3, 7');
    expect(pagesLabel(Array.from({ length: 100 }, (_, i) => i * 2 + 1))).toMatch(
      /^pages 1, 3, .* and 80 more pages$/,
    );
  });
});

describe('checkPdf', () => {
  const sectionTitles = (readout: Readout) =>
    readout.sections.map((section) => ('title' in section ? section.title : section.kind));

  it('announces a summary and groups findings by severity, with a Markdown report', async () => {
    const readout = await checkPdf(
      await build({ pages: 1, content: ['BT /F1 12 Tf (Hi) Tj ET'] }),
      'letter.pdf',
    );
    expect(readout.summary).toEqual({
      tone: 'danger',
      text: 'Quick check: 8 failed, 3 could not be checked, 5 passed.',
    });
    expect(sectionTitles(readout)).toEqual([
      'stats',
      'note',
      'Must fix (5)',
      'Should fix (3)',
      'Could not tell (3)',
      'Passed (5)',
      'Report as Markdown',
    ]);
    const report = readout.sections.at(-1);
    expect(report?.kind === 'code' && report.text).toContain(
      '# Quick accessibility check: letter.pdf',
    );
    expect(report?.kind === 'code' && report.text).toContain(
      '- **Tagged PDF**. ✗ Fail: The document is not tagged',
    );
    const caveat = readout.sections[1];
    expect(caveat?.kind === 'note' && caveat.text).toMatch(/does not make a document accessible/);
  });

  it('passes in words and symbols, never by tone alone', async () => {
    const readout = await checkPdf(await build(GOOD), 'good.pdf');
    expect(readout.summary?.text).toBe('Quick check: 0 failed, 0 could not be checked, 16 passed.');
    expect(readout.summary?.tone).toBe('ok');
    const passed = readout.sections.find(
      (section) => section.kind === 'rows' && section.title === 'Passed (16)',
    );
    expect(
      passed?.kind === 'rows' && passed.rows.every((row) => row.value.startsWith('✓ Pass:')),
    ).toBe(true);
  });

  it('reports only permissions for an encrypted file it cannot open', async () => {
    const bytes = latin1(
      '%PDF-1.7\nstream garbage \x00\x01\x02 endstream\n5 0 obj << /Filter /Standard /V 5 /R 6 /P -1 >> endobj\ntrailer << /Encrypt 5 0 R >>\n%%EOF',
    );
    const readout = await checkPdf(bytes, 'locked.pdf');
    expect(readout.summary?.text).toBe(
      'Quick check: this PDF is encrypted, so only its permissions could be checked. Remove the password and check the unlocked copy.',
    );
    expect(sectionTitles(readout)).toContain('Could not tell (15)');
  });

  it('refuses a damaged file in words', async () => {
    const error = await checkPdf(latin1('%PDF-1.7\nnot a pdf at all'), 'broken.pdf').catch(
      (caught: unknown) => caught,
    );
    expect(error).toBeInstanceOf(ToolError);
    expect((error as ToolError).message).toBe('This PDF is too damaged to read its structure.');
  });

  it('refuses a file that is not a PDF', async () => {
    await expect(checkPdf(latin1('hello'), 'notes.txt')).rejects.toBeInstanceOf(ToolError);
  });

  it('ends a hostile structure tree in words: loops and a million children', async () => {
    const doc = await PDFDocument.create({ updateMetadata: false });
    const page = doc.addPage([100, 100]);
    const { context } = doc;
    const loop = context.obj({ Type: 'StructElem', S: 'Sect' });
    const loopRef = context.register(loop);
    const wide = context.obj({ Type: 'StructElem', S: 'P' });
    wide.set(PDFName.of('Pg'), page.ref);
    wide.set(
      PDFName.of('K'),
      context.obj(Array.from({ length: 1_000_000 }, () => PDFNumber.of(0))),
    );
    loop.set(PDFName.of('K'), context.obj([loopRef, context.register(wide)]));
    doc.catalog.set(PDFName.of('MarkInfo'), context.obj({ Marked: true }));
    doc.catalog.set(
      PDFName.of('StructTreeRoot'),
      context.register(context.obj({ Type: 'StructTreeRoot', K: loopRef })),
    );
    const readout = await checkPdf(await doc.save({ useObjectStreams: false }), 'hostile.pdf');
    const notes = readout.sections.filter((section) => section.kind === 'note');
    expect(notes.map((note) => note.kind === 'note' && note.tone)).toEqual(['info', 'warn']);
    const linked = readout.sections
      .flatMap((section) => (section.kind === 'rows' ? section.rows : []))
      .find((row) => row.label === 'Content linked to the structure tree');
    expect(linked?.value).toBe(
      '✗ Fail: Some elements are reached more than once: the tree loops or shares elements.',
    );
  }, 30_000);
});
