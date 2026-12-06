import { PDFDict, PDFDocument, PDFHexString, PDFName, PDFString } from 'pdf-lib';
import { describe, expect, it, vi } from 'vitest';
import {
  EMPTY_VALUES,
  MAX_FIELD_LENGTH,
  dateProblem,
  displayPdfDate,
  editedName,
  fieldProblems,
  formatNow,
  hasChanges,
  readInfo,
  toPdfDate,
  writeInfo,
  type InfoValues,
} from './logic';

vi.mock('@/lib/vendor/pdfjs', () => ({ openPdf: vi.fn() }));

const keep = { removeXmp: false };

async function makePdf(build?: (pdf: PDFDocument) => void): Promise<Uint8Array> {
  const pdf = await PDFDocument.create({ updateMetadata: false });
  pdf.addPage([612, 792]);
  pdf.addPage([612, 792]);
  build?.(pdf);
  return pdf.save();
}

function info(document: PDFDocument): PDFDict {
  return document.context.lookup(document.context.trailerInfo.Info, PDFDict);
}

async function load(data: Uint8Array) {
  return PDFDocument.load(data, { updateMetadata: false });
}

describe('displayPdfDate', () => {
  it('writes PDF dates the way people read them', () => {
    expect(displayPdfDate("D:20240301140509+01'00'")).toBe('2024-03-01 14:05:09 +01:00');
    expect(displayPdfDate("D:19991231235959-05'30")).toBe('1999-12-31 23:59:59 -05:30');
    expect(displayPdfDate('D:20240301140509Z')).toBe('2024-03-01 14:05:09 +00:00');
    expect(displayPdfDate("D:20240301140509Z00'00'")).toBe('2024-03-01 14:05:09 +00:00');
    expect(displayPdfDate('20240301')).toBe('2024-03-01');
    expect(displayPdfDate('D:2024')).toBe('2024');
    expect(displayPdfDate('D:202402291200')).toBe('2024-02-29 12:00');
  });

  it('gives null for text that is not a real PDF date', () => {
    expect(displayPdfDate('yesterday')).toBeNull();
    expect(displayPdfDate('')).toBeNull();
    expect(displayPdfDate('D:20230229')).toBeNull();
    expect(displayPdfDate('D:20241301')).toBeNull();
    expect(displayPdfDate("D:20240301140509+01'75'")).toBeNull();
  });
});

describe('toPdfDate', () => {
  it('turns typed dates into PDF dates', () => {
    expect(toPdfDate('2024-03-01 14:05 +01:00')).toBe("D:20240301140500+01'00'");
    expect(toPdfDate('2024-03-01T14:05:09-0530')).toBe("D:20240301140509-05'30'");
    expect(toPdfDate('2024-03-01 14:05:09 Z')).toBe('D:20240301140509Z');
    expect(toPdfDate('2024-03-01 14:05 utc')).toBe('D:20240301140500Z');
    expect(toPdfDate('2024-03-01')).toBe('D:20240301');
    expect(toPdfDate('2024')).toBe('D:2024');
    expect(toPdfDate('2000-02-29 00:00')).toBe('D:20000229000000');
  });

  it('round-trips with displayPdfDate', () => {
    for (const text of ['2024-03-01 14:05:09 +01:00', '1987-07-04 00:00:00 -11:30', '2024-12']) {
      expect(displayPdfDate(toPdfDate(text) ?? '')).toBe(text);
    }
  });

  it('refuses dates that do not exist', () => {
    for (const text of [
      '1900-02-29',
      '2024-04-31',
      '2024-00-10',
      '2024-01-01 24:00',
      '2024-01-01 10:60',
      '2024-01-01 10:00 +01:99',
      '2024 +01:00',
      '01/03/2024',
    ]) {
      expect(toPdfDate(text)).toBeNull();
    }
  });
});

describe('dateProblem and fieldProblems', () => {
  it('accepts an empty date, which removes it', () => {
    expect(dateProblem('created', '  ')).toBeNull();
  });

  it('explains each kind of problem', () => {
    expect(dateProblem('created', 'last Tuesday')).toBe(
      'Created: “last Tuesday” is not a date this tool can read. Write it like 2024-03-01 14:05 +01:00.',
    );
    expect(dateProblem('modified', '2024-02-30')).toBe(
      'Modified: “2024-02-30” is not a real date or time.',
    );
    expect(dateProblem('modified', '2024-02-03 Z')).toBe(
      'Modified: a time zone needs a time before it.',
    );
  });

  it('limits the length of every field', () => {
    const values = { ...EMPTY_VALUES, title: 'x'.repeat(MAX_FIELD_LENGTH + 1), created: 'nope' };
    const problems = fieldProblems(values);
    expect(problems.title).toBe('Title is longer than 10,000 characters.');
    expect(problems.created).toMatch(/not a date/);
    expect(fieldProblems({ ...EMPTY_VALUES, title: 'x'.repeat(MAX_FIELD_LENGTH) })).toEqual({});
  });

  it('checks only edited fields when given the values as read', () => {
    const original = { ...EMPTY_VALUES, created: 'unreadable', modified: 'also odd' };
    expect(fieldProblems(original, original)).toEqual({});
    expect(fieldProblems({ ...original, modified: 'still odd' }, original)).toEqual({
      modified: expect.stringMatching(/^Modified: /),
    });
  });
});

describe('formatNow', () => {
  it('writes a moment in the device time zone, in a form toPdfDate reads', () => {
    const text = formatNow(new Date(2024, 2, 1, 9, 4, 7));
    expect(text).toMatch(/^2024-03-01 09:04:07 [+-]\d{2}:\d{2}$/);
    expect(toPdfDate(text)).toMatch(/^D:20240301090407[+-]\d{2}'\d{2}'$/);
  });
});

describe('readInfo', () => {
  it('reads every field, in any script, with dates for people', async () => {
    const data = await makePdf((pdf) => {
      pdf.setTitle('Plan d’étage 中文 🎉');
      pdf.setAuthor('Ана Петрова');
      pdf.setSubject('Floors');
      pdf.setKeywords(['a', 'b']);
      pdf.setCreator('Writer');
      pdf.setProducer('Maker');
      pdf.setCreationDate(new Date(Date.UTC(2024, 2, 1, 14, 5, 9)));
      const dict = pdf.context.lookup(pdf.context.trailerInfo.Info, PDFDict);
      dict.set(PDFName.of('ModDate'), PDFString.of('sometime'));
    });
    const result = await readInfo(data);
    expect(result.values).toEqual({
      title: 'Plan d’étage 中文 🎉',
      author: 'Ана Петрова',
      subject: 'Floors',
      keywords: 'a b',
      creator: 'Writer',
      producer: 'Maker',
      created: '2024-03-01 14:05:09 +00:00',
      modified: 'sometime',
    });
    expect(result.hasXmp).toBe(false);
    expect(result.pageCount).toBe(2);
  });

  it('reads a file with no information dictionary as empty', async () => {
    const result = await readInfo(await makePdf());
    expect(result.values).toEqual(EMPTY_VALUES);
  });

  it('refuses something that is not a PDF', async () => {
    await expect(readInfo(new Uint8Array([1, 2, 3]))).rejects.toThrow(/PDF/);
  });
});

describe('writeInfo', () => {
  it('writes edited fields, removes emptied ones and keeps the rest', async () => {
    const data = await makePdf((pdf) => {
      pdf.setTitle('Old');
      pdf.setAuthor('Remove me');
      pdf.setCreator('Untouched');
      const dict = pdf.context.lookup(pdf.context.trailerInfo.Info, PDFDict);
      dict.set(PDFName.of('ModDate'), PDFString.of('odd but kept'));
    });
    const original = (await readInfo(data)).values;
    const values: InfoValues = {
      ...original,
      title: 'Nouveau titre — 日本語',
      author: '   ',
      created: '2023-11-05 08:30 -05:00',
    };
    const result = await writeInfo(data, 'Plan.pdf', original, values, keep);
    expect(result.name).toBe('Plan-edited.pdf');
    const document = await load(result.data);
    expect(document.getTitle()).toBe('Nouveau titre — 日本語');
    expect(document.getAuthor()).toBeUndefined();
    expect(document.getCreator()).toBe('Untouched');
    expect(info(document).lookup(PDFName.of('CreationDate'), PDFString).asString()).toBe(
      "D:20231105083000-05'00'",
    );
    expect(info(document).lookup(PDFName.of('ModDate'), PDFString).asString()).toBe('odd but kept');
    expect(document.getPageCount()).toBe(2);
    expect(info(document).lookup(PDFName.of('Title'))).toBeInstanceOf(PDFHexString);
  });

  it('creates the information dictionary when the file has none', async () => {
    const data = await makePdf();
    const values = { ...EMPTY_VALUES, author: 'New Author' };
    const document = await load((await writeInfo(data, 'a.pdf', EMPTY_VALUES, values, keep)).data);
    expect(document.getAuthor()).toBe('New Author');
  });

  it('removes the XMP packet when asked, and keeps it otherwise', async () => {
    const data = await makePdf((pdf) => {
      const xmp = pdf.context.stream('<x:xmpmeta/>', { Type: 'Metadata', Subtype: 'XML' });
      pdf.catalog.set(PDFName.of('Metadata'), pdf.context.register(xmp));
    });
    const loaded = await readInfo(data);
    expect(loaded.hasXmp).toBe(true);
    const kept = await load(
      (await writeInfo(data, 'a.pdf', loaded.values, loaded.values, keep)).data,
    );
    expect(kept.catalog.has(PDFName.of('Metadata'))).toBe(true);
    const removed = await load(
      (await writeInfo(data, 'a.pdf', loaded.values, loaded.values, { removeXmp: true })).data,
    );
    expect(removed.catalog.has(PDFName.of('Metadata'))).toBe(false);
    expect(removed.context.enumerateIndirectObjects().length).toBeLessThan(
      kept.context.enumerateIndirectObjects().length,
    );
  });

  it('refuses a bad date before touching the file', async () => {
    const values = { ...EMPTY_VALUES, modified: '31/12/2024' };
    await expect(writeInfo(await makePdf(), 'a.pdf', EMPTY_VALUES, values, keep)).rejects.toThrow(
      'Modified: “31/12/2024” is not a date this tool can read.',
    );
  });
});

describe('hasChanges and editedName', () => {
  const loaded = { values: EMPTY_VALUES, hasXmp: true, pageCount: 1 };

  it('sees an edited field or a requested XMP removal', () => {
    expect(hasChanges(loaded, EMPTY_VALUES, keep)).toBe(false);
    expect(hasChanges(loaded, { ...EMPTY_VALUES, title: 'x' }, keep)).toBe(true);
    expect(hasChanges(loaded, EMPTY_VALUES, { removeXmp: true })).toBe(true);
    expect(hasChanges({ ...loaded, hasXmp: false }, EMPTY_VALUES, { removeXmp: true })).toBe(false);
  });

  it('names the copy after the original', () => {
    expect(editedName('Report.PDF')).toBe('Report-edited.pdf');
  });
});
