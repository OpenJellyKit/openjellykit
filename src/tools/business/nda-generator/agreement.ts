import { parseDate, toDayNumber, type CalendarDate } from '@/engines/calendar-date';
import { unwritableCharacters } from '@/engines/ledger-document';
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
