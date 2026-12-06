import { parseDate, toDayNumber, type CalendarDate } from '@/engines/calendar-date';
import { pdfText, unwritableCharacters, wrapText } from '@/engines/ledger-document';
import { ToolError } from '@/lib/errors';
import { charCount } from '@/lib/text';
import { MAX_NAME, MAX_PURPOSE, type Options } from './options';
import { s } from './strings';

/** One block of the agreement, in reading order. */
export type Block =
  | { kind: 'title'; text: string }
  | { kind: 'paragraph'; text: string }
  | {
      kind: 'clause';
      number: number;
      heading: string;
      text?: string;
      items?: string[];
      after?: string;
    }
  | { kind: 'signature'; party: string; signer: string };

export type Agreement = { title: string; blocks: Block[] };

/** "March 2, 2026": the agreement is written in English, so its date is too. */
export function contractDate(date: CalendarDate): string {
  return new Intl.DateTimeFormat('en-US', { dateStyle: 'long', timeZone: 'UTC' }).format(
    toDayNumber(date) * 86_400_000,
  );
}

const filled = (text: string) => (text.trim() === '' ? s.blank : text.trim());

function check(text: string, label: string, max: number): void {
  if (charCount(text) > max) throw new ToolError(s.tooLong(label, max));
}

function partyText(name: string, address: string): string {
  const who = filled(name);
  return address.trim() === '' ? who : s.partyWithAddress(who, address.trim());
}

/** The agreement for a set of answers. Empty answers become blanks to fill in by hand. */
export function buildAgreement(values: Options): Agreement {
  check(values.firstParty, s.firstParty, MAX_NAME);
  check(values.firstAddress, s.firstAddress, MAX_NAME);
  check(values.secondParty, s.secondParty, MAX_NAME);
  check(values.secondAddress, s.secondAddress, MAX_NAME);
  check(values.governingLaw, s.governingLaw, MAX_NAME);
  check(values.firstSigner, s.firstSigner, MAX_NAME);
  check(values.secondSigner, s.secondSigner, MAX_NAME);
  check(values.purpose, s.purpose, MAX_PURPOSE);
  if (!Number.isInteger(values.termYears) || values.termYears < 1 || values.termYears > 20) {
    throw new ToolError(s.badTerm);
  }
  if (
    !Number.isInteger(values.survivalYears) ||
    values.survivalYears < 0 ||
    values.survivalYears > 20
  ) {
    throw new ToolError(s.badSurvival);
  }
  let date = s.blank;
  if (values.effectiveDate.trim() !== '') {
    try {
      date = contractDate(parseDate(values.effectiveDate));
    } catch {
      throw new ToolError(s.badDate(values.effectiveDate.trim()));
    }
  }
  const mutual = values.kind === 'mutual';
  const first = partyText(values.firstParty, values.firstAddress);
  const second = partyText(values.secondParty, values.secondAddress);
  // A purpose written as a sentence would end in a full stop the clause adds itself.
  const purpose = filled(values.purpose.replace(/\s+/g, ' ').replace(/[.\s]+$/u, ''));
  const title = mutual ? s.titleMutual : s.titleOneWay;

  const clauses: Omit<Extract<Block, { kind: 'clause' }>, 'kind' | 'number'>[] = [
    {
      heading: s.purposeHeading,
      text: mutual ? s.purposeMutual(purpose) : s.purposeOneWay(purpose),
    },
    { heading: s.definitionHeading, text: s.definition },
    {
      heading: s.exclusionsHeading,
      text: s.exclusionsLead,
      items: [s.exclusionPublic, s.exclusionKnown, s.exclusionThirdParty, s.exclusionIndependent],
    },
    {
      heading: s.obligationsHeading,
      text: s.obligationsLead,
      items: [s.obligationUse, s.obligationShare, s.obligationCare, s.obligationNotify],
      after: s.obligationsTail,
    },
    { heading: s.requiredHeading, text: s.required },
    { heading: s.returnHeading, text: s.returnText },
    { heading: s.ownershipHeading, text: s.ownership },
    { heading: s.termHeading, text: s.termText(values.termYears, values.survivalYears) },
    ...(values.nonSolicit
      ? [
          {
            heading: s.nonSolicitHeading,
            text: mutual ? s.nonSolicitMutual : s.nonSolicitOneWay,
          },
        ]
      : []),
    { heading: s.remediesHeading, text: s.remedies },
    { heading: s.lawHeading, text: s.law(filled(values.governingLaw)) },
    { heading: s.generalHeading, text: s.general },
  ];

  return {
    title,
    blocks: [
      { kind: 'title', text: title },
      {
        kind: 'paragraph',
        text: mutual ? s.openingMutual(date, first, second) : s.openingOneWay(date, first, second),
      },
      ...clauses.map((clause, index) => ({
        kind: 'clause' as const,
        number: index + 1,
        ...clause,
      })),
      { kind: 'paragraph', text: s.signatureLead },
      { kind: 'signature', party: filled(values.firstParty), signer: filled(values.firstSigner) },
      { kind: 'signature', party: filled(values.secondParty), signer: filled(values.secondSigner) },
    ],
  };
}

/** The lines of a signature block. */
export function signatureLines(block: Extract<Block, { kind: 'signature' }>): string[] {
  return [
    s.signatureFor(block.party),
    s.signatureLine,
    s.signatureName(block.signer),
    s.signatureDate,
  ];
}

/** The agreement as plain text, wrapped by the reader's editor. */
export function agreementToText(agreement: Agreement): string {
  const parts: string[] = [];
  for (const block of agreement.blocks) {
    if (block.kind === 'title') parts.push(block.text.toUpperCase());
    else if (block.kind === 'paragraph') parts.push(block.text);
    else if (block.kind === 'signature') parts.push(signatureLines(block).join('\n'));
    else {
      const lines = [`${s.clauseNumber(block.number)} ${block.heading}`];
      if (block.text) lines.push(block.text);
      block.items?.forEach((item, index) => lines.push(`   ${s.itemLetter(index)} ${item}`));
      if (block.after) lines.push(block.after);
      parts.push(lines.join('\n'));
    }
  }
  return `${parts.join('\n\n')}\n`;
}

/** Every piece of text the PDF would draw. */
function agreementTexts(agreement: Agreement): string[] {
  return agreement.blocks.flatMap((block) => {
    if (block.kind === 'signature') return signatureLines(block);
    if (block.kind === 'clause') {
      return [block.heading, block.text ?? '', ...(block.items ?? []), block.after ?? ''];
    }
    return [block.text];
  });
}

/** Characters the PDF's standard fonts cannot draw. Empty when the PDF can be made. */
export function pdfProblems(agreement: Agreement): string[] {
  return unwritableCharacters(agreementTexts(agreement));
}

const PAGE = { letter: [612, 792], a4: [595.28, 841.89] } as const;

/** The agreement as a PDF, in Times, with numbered pages. */
export async function agreementToPdf(
  agreement: Agreement,
  pageSize: Options['pageSize'],
): Promise<Uint8Array> {
  const problems = pdfProblems(agreement);
  if (problems.length > 0) throw new ToolError(s.cannotWritePdf(problems.join(' ')));
  const { PDFDocument, StandardFonts, rgb } = await import('pdf-lib');
  const pdf = await PDFDocument.create();
  pdf.setTitle(agreement.title);
  const regular = await pdf.embedFont(StandardFonts.TimesRoman);
  const bold = await pdf.embedFont(StandardFonts.TimesRomanBold);
  const [width, height] = PAGE[pageSize];
  const margin = 72;
  const textWidth = width - margin * 2;
  const black = rgb(0.1, 0.1, 0.1);
  let page = pdf.addPage([width, height]);
  let y = height - margin;

  const ensure = (needed: number) => {
    if (y - needed < margin) {
      page = pdf.addPage([width, height]);
      y = height - margin;
    }
  };
  type Font = typeof regular;
  const write = (text: string, options: { font?: Font; size?: number; indent?: number } = {}) => {
    const font = options.font ?? regular;
    const size = options.size ?? 11;
    const indent = options.indent ?? 0;
    const lines = wrapText(text, textWidth - indent, size, (line, at) =>
      font.widthOfTextAtSize(line, at),
    );
    const leading = size * 1.35;
    for (const line of lines) {
      ensure(leading);
      y -= leading;
      page.drawText(line, { x: margin + indent, y, size, font, color: black });
    }
  };
  const gap = (points: number) => {
    y -= points;
  };

  for (const block of agreement.blocks) {
    if (block.kind === 'title') {
      const size = 16;
      const text = pdfText(block.text);
      const titleWidth = bold.widthOfTextAtSize(text, size);
      y -= size;
      page.drawText(text, {
        x: (width - titleWidth) / 2,
        y,
        size,
        font: bold,
        color: black,
      });
      gap(14);
    } else if (block.kind === 'paragraph') {
      write(block.text);
      gap(8);
    } else if (block.kind === 'clause') {
      // Keep a heading with at least two lines of its clause.
      ensure(11 * 1.35 * 3);
      write(`${s.clauseNumber(block.number)} ${block.heading}`, { font: bold });
      gap(2);
      if (block.text) write(block.text);
      block.items?.forEach((item, index) => {
        gap(2);
        write(`${s.itemLetter(index)} ${item}`, { indent: 18 });
      });
      if (block.after) {
        gap(2);
        write(block.after);
      }
      gap(8);
    } else {
      ensure(11 * 1.35 * 6);
      gap(10);
      const [heading = '', ...rest] = signatureLines(block);
      write(heading, { font: bold });
      for (const line of rest) {
        gap(8);
        write(line);
      }
      gap(8);
    }
  }

  const pages = pdf.getPages();
  pages.forEach((each, index) => {
    const label = s.pageNumber(index + 1, pages.length);
    const size = 9;
    each.drawText(label, {
      x: (width - regular.widthOfTextAtSize(label, size)) / 2,
      y: margin / 2,
      size,
      font: regular,
      color: rgb(0.4, 0.4, 0.4),
    });
  });
  return pdf.save();
}

/** The agreement as a Word document. */
export async function agreementToDocx(agreement: Agreement): Promise<Uint8Array> {
  const { AlignmentType, Document, Packer, Paragraph, TextRun } = await import('docx');
  const body = (text: string, extra: { indent?: number; bold?: boolean; after?: number } = {}) =>
    new Paragraph({
      children: [new TextRun({ text, bold: extra.bold })],
      spacing: { after: extra.after ?? 160 },
      indent: extra.indent ? { left: extra.indent } : undefined,
      alignment: AlignmentType.JUSTIFIED,
    });
  const children = agreement.blocks.flatMap((block) => {
    if (block.kind === 'title') {
      return [
        new Paragraph({
          children: [new TextRun({ text: block.text, bold: true, size: 32 })],
          alignment: AlignmentType.CENTER,
          spacing: { after: 320 },
        }),
      ];
    }
    if (block.kind === 'paragraph') return [body(block.text)];
    if (block.kind === 'signature') {
      const [heading = '', ...rest] = signatureLines(block);
      return [
        new Paragraph({
          children: [new TextRun({ text: heading, bold: true })],
          spacing: { before: 360, after: 240 },
          keepNext: true,
        }),
        ...rest.map((line) => body(line, { after: 240 })),
      ];
    }
    return [
      new Paragraph({
        children: [
          new TextRun({ text: `${s.clauseNumber(block.number)} ${block.heading}`, bold: true }),
        ],
        spacing: { before: 120, after: 80 },
        keepNext: true,
      }),
      ...(block.text ? [body(block.text, { after: block.items ? 80 : 160 })] : []),
      ...(block.items ?? []).map((item, index, all) =>
        body(`${s.itemLetter(index)} ${item}`, {
          indent: 360,
          after: index === all.length - 1 && !block.after ? 160 : 60,
        }),
      ),
      ...(block.after ? [body(block.after)] : []),
    ];
  });
  const document = new Document({
    title: agreement.title,
    styles: { default: { document: { run: { font: 'Times New Roman', size: 22 } } } },
    sections: [{ children }],
  });
  return new Uint8Array(await Packer.toArrayBuffer(document));
}
