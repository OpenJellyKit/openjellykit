import { describe, expect, it } from 'vitest';
import { strFromU8, unzipSync } from 'fflate';
import { defaultValues } from '@/lib/fields';
import { ToolError } from '@/lib/errors';
import {
  agreementToDocx,
  agreementToPdf,
  agreementToText,
  buildAgreement,
  contractDate,
  pdfProblems,
} from './logic';
import { fields, type Options } from './options';

const defaults: Options = defaultValues(fields);
const filledIn: Options = {
  ...defaults,
  firstParty: 'Northwind Ltd',
  firstAddress: '1 Harbour Road, Bristol',
  secondParty: 'Contoso LLC',
  effectiveDate: '2026-03-02',
  governingLaw: 'England and Wales',
  firstSigner: 'Ada Byron, Director',
};

describe('buildAgreement', () => {
  it('writes a mutual agreement with the parties, date and law', () => {
    const text = agreementToText(buildAgreement(filledIn));
    expect(text.startsWith('MUTUAL NON-DISCLOSURE AGREEMENT\n')).toBe(true);
    expect(text).toContain(
      'made on March 2, 2026 (the “Effective Date”) between Northwind Ltd, of 1 Harbour Road, Bristol and Contoso LLC (each a “Party”',
    );
    expect(text).toContain('governed by the laws of England and Wales');
    expect(text).toContain('Name and title: Ada Byron, Director');
    expect(text).toContain('Whenever a Party shares information');
    expect(text).not.toContain('No Solicitation');
  });

  it('writes a one-way agreement with fixed roles', () => {
    const text = agreementToText(buildAgreement({ ...filledIn, kind: 'oneWay' }));
    expect(text.startsWith('NON-DISCLOSURE AGREEMENT\n')).toBe(true);
    expect(text).toContain('Northwind Ltd, of 1 Harbour Road, Bristol (the “Disclosing Party”)');
    expect(text).toContain('Contoso LLC (the “Receiving Party”)');
    expect(text).not.toContain('Whenever a Party shares information');
  });

  it('numbers the clauses, with the optional one in sequence', () => {
    const without = buildAgreement(filledIn).blocks.filter((block) => block.kind === 'clause');
    const withClause = buildAgreement({ ...filledIn, nonSolicit: true }).blocks.filter(
      (block) => block.kind === 'clause',
    );
    expect(withClause).toHaveLength(without.length + 1);
    expect(withClause.map((block) => block.kind === 'clause' && block.number)).toEqual(
      withClause.map((_, index) => index + 1),
    );
    expect(
      agreementToText(buildAgreement({ ...filledIn, kind: 'oneWay', nonSolicit: true })),
    ).toContain('the Receiving Party shall not directly solicit');
  });

  it('leaves blanks to fill in by hand', () => {
    const text = agreementToText(buildAgreement(defaults));
    expect(text).toContain(
      'made on ____________________ (the “Effective Date”) between ____________________ and ____________________',
    );
    expect(text).toContain('the laws of ____________________');
  });

  it('states the term and survival', () => {
    expect(
      agreementToText(buildAgreement({ ...filledIn, termYears: 1, survivalYears: 5 })),
    ).toContain(
      'during 1 year from the Effective Date. The obligations in it continue for 5 years',
    );
    expect(agreementToText(buildAgreement({ ...filledIn, survivalYears: 0 }))).toContain(
      'The obligations in it end when that period ends',
    );
  });

  it('tidies the purpose', () => {
    const text = agreementToText(
      buildAgreement({ ...filledIn, purpose: '  discussing a\n joint venture.  ' }),
    );
    expect(text).toContain('for the purpose of discussing a joint venture (the “Purpose”).');
  });

  it.each([
    [
      { effectiveDate: '2026-02-30' },
      '“2026-02-30” is not a date. Write it as YYYY-MM-DD, or leave it empty.',
    ],
    [
      { effectiveDate: 'next week' },
      '“next week” is not a date. Write it as YYYY-MM-DD, or leave it empty.',
    ],
    [{ termYears: 0 }, 'Enter a disclosure period of 1 to 20 whole years.'],
    [{ termYears: 1.5 }, 'Enter a disclosure period of 1 to 20 whole years.'],
    [{ survivalYears: 21 }, 'Enter 0 to 20 whole years for how long confidentiality lasts.'],
    [{ firstParty: 'x'.repeat(201) }, 'First party is longer than 200 characters.'],
    [{ purpose: 'x'.repeat(601) }, 'Purpose is longer than 600 characters.'],
  ])('rejects %o', (input, message) => {
    expect(() => buildAgreement({ ...filledIn, ...input })).toThrow(new ToolError(message));
  });

  it('keeps hostile text as text', () => {
    const text = agreementToText(buildAgreement({ ...filledIn, firstParty: '<script>__proto__' }));
    expect(text).toContain('<script>__proto__');
  });
});

describe('contractDate', () => {
  it('writes the long English date whatever the time zone', () => {
    expect(contractDate({ year: 2026, month: 1, day: 1 })).toBe('January 1, 2026');
    expect(contractDate({ year: 2024, month: 2, day: 29 })).toBe('February 29, 2024');
  });
});

describe('PDF', () => {
  it('builds a PDF on the chosen page size', async () => {
    const { PDFDocument } = await import('pdf-lib');
    for (const [size, width] of [
      ['letter', 612],
      ['a4', 595.28],
    ] as const) {
      const bytes = await agreementToPdf(buildAgreement(filledIn), size);
      expect(new TextDecoder().decode(bytes.slice(0, 5))).toBe('%PDF-');
      const pdf = await PDFDocument.load(bytes);
      expect(pdf.getPageCount()).toBeGreaterThanOrEqual(2);
      expect(pdf.getPage(0).getWidth()).toBeCloseTo(width, 1);
      expect(pdf.getTitle()).toBe('Mutual Non-Disclosure Agreement');
    }
  });

  it('accepts Western European accents and reports other scripts', async () => {
    expect(pdfProblems(buildAgreement({ ...filledIn, secondParty: 'Société Générale' }))).toEqual(
      [],
    );
    const agreement = buildAgreement({ ...filledIn, secondParty: 'Łódź 株式会社 🚀' });
    expect(pdfProblems(agreement)).toEqual(
      ['Ł', 'ó', 'ź', '株', '式', '会', '社', '🚀'].filter((character) => character !== 'ó'),
    );
    await expect(agreementToPdf(agreement, 'letter')).rejects.toThrow(ToolError);
  });
});

describe('Word', () => {
  it('builds a .docx that holds the agreement, Unicode included', async () => {
    const bytes = await agreementToDocx(
      buildAgreement({ ...filledIn, secondParty: 'Łódź 株式会社 & <Co>' }),
    );
    const files = unzipSync(bytes);
    const xml = strFromU8(files['word/document.xml'] ?? new Uint8Array());
    expect(xml).toContain('Mutual Non-Disclosure Agreement');
    expect(xml).toContain('Łódź 株式会社 &amp; &lt;Co&gt;');
    expect(xml).toContain('England and Wales');
  });
});
