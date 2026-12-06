import { defineStrings, plural } from '@/lib/strings';

const years = (count: number) => plural(count, { one: `${count} year`, other: `${count} years` });

export const s = defineStrings('business/nda-generator', {
  // Controls
  agreement: 'Agreement',
  kind: 'Type',
  mutual: 'Mutual',
  oneWay: 'One-way',
  kindHelp:
    'Mutual: both sides share information. One-way: the first party shares, the second receives.',
  firstParty: 'First party',
  firstAddress: 'First party’s address',
  secondParty: 'Second party',
  secondAddress: 'Second party’s address',
  partyPlaceholder: 'Company or person',
  addressPlaceholder: 'Registered or business address',
  effectiveDate: 'Effective date',
  datePlaceholder: 'YYYY-MM-DD',
  dateHelp: 'Leave empty to fill it in by hand.',
  purpose: 'Purpose',
  purposeDefault: 'evaluating a possible business relationship between the Parties',
  purposeHelp: 'Completes the sentence “…for the purpose of”.',
  term: 'Disclosure period',
  survival: 'Confidentiality lasts after it for',
  yearsUnit: 'years',
  governingLaw: 'Governing law',
  lawPlaceholder: 'the State of New York',
  lawHelp: 'The country, state or province whose law and courts apply.',
  nonSolicit: 'Add a no-poaching clause',
  nonSolicitHelp: 'Neither side may solicit the other’s staff met through the project.',
  firstSigner: 'First party signs as',
  secondSigner: 'Second party signs as',
  signerPlaceholder: 'Name, Title',
  pageSize: 'PDF page size',
  letter: 'Letter',
  a4: 'A4',
  previewLabel: 'Agreement preview',
  downloadWord: 'Download Word (.docx)',
  downloadPdf: 'Download PDF',
  downloadText: 'Download text',
  notAdvice:
    'This is a general template, not legal advice. Have a lawyer check it before you rely on it, especially across borders or for valuable information.',
  cannotWritePdf: (characters: string) =>
    `The PDF can only use Western European letters, so it cannot include ${characters}. The Word and text downloads keep every character.`,
  // Errors
  badDate: (text: string) => `“${text}” is not a date. Write it as YYYY-MM-DD, or leave it empty.`,
  tooLong: (field: string, max: number) => `${field} is longer than ${max} characters.`,
  badTerm: 'Enter a disclosure period of 1 to 20 whole years.',
  badSurvival: 'Enter 0 to 20 whole years for how long confidentiality lasts.',

  // The agreement
  blank: '____________________',
  titleMutual: 'Mutual Non-Disclosure Agreement',
  titleOneWay: 'Non-Disclosure Agreement',
  partyWithAddress: (name: string, address: string) => `${name}, of ${address}`,
  openingMutual: (date: string, first: string, second: string) =>
    `This Mutual Non-Disclosure Agreement (the “Agreement”) is made on ${date} (the “Effective Date”) between ${first} and ${second} (each a “Party” and together the “Parties”).`,
  openingOneWay: (date: string, first: string, second: string) =>
    `This Non-Disclosure Agreement (the “Agreement”) is made on ${date} (the “Effective Date”) between ${first} (the “Disclosing Party”) and ${second} (the “Receiving Party”), each a “Party” and together the “Parties”.`,
  purposeHeading: 'Purpose',
  purposeMutual: (purpose: string) =>
    `The Parties intend to share information with each other for the purpose of ${purpose} (the “Purpose”). Whenever a Party shares information under this Agreement, it is the “Disclosing Party” and the Party that receives it is the “Receiving Party”.`,
  purposeOneWay: (purpose: string) =>
    `The Disclosing Party intends to share information with the Receiving Party for the purpose of ${purpose} (the “Purpose”).`,
  definitionHeading: 'Confidential Information',
  definition:
    '“Confidential Information” means any information that is not public, in any form, that the Disclosing Party or anyone acting for it makes available to the Receiving Party in connection with the Purpose, whether before or after the Effective Date, and that is marked as confidential or that a reasonable person would understand to be confidential from its nature or the circumstances in which it is shared. It includes business plans, financial information, customer and supplier details, products, designs, software, know-how and trade secrets, and any notes or analyses that contain or reflect them.',
  exclusionsHeading: 'Exclusions',
  exclusionsLead:
    'Information is not Confidential Information if the Receiving Party can show that it:',
  exclusionPublic: 'is or becomes public other than through a breach of this Agreement;',
  exclusionKnown:
    'was lawfully known to the Receiving Party, without a duty of confidence, before it was shared;',
  exclusionThirdParty:
    'is lawfully received from someone else who is free to share it without restriction; or',
  exclusionIndependent:
    'is developed independently by the Receiving Party without using any Confidential Information.',
  obligationsHeading: 'Obligations of the Receiving Party',
  obligationsLead: 'The Receiving Party shall:',
  obligationUse: 'use the Confidential Information only for the Purpose;',
  obligationShare:
    'not share it with anyone except its directors, employees, professional advisers and contractors who need it for the Purpose and are bound by confidentiality duties at least as protective as this Agreement;',
  obligationCare:
    'protect it with at least the care it uses for its own information of a similar kind, and never less than reasonable care; and',
  obligationNotify:
    'tell the Disclosing Party promptly after becoming aware of any use or disclosure of it that this Agreement does not allow.',
  obligationsTail:
    'The Receiving Party is responsible for any act or omission of the people it shares Confidential Information with that would breach this Agreement if it were the Receiving Party’s own.',
  requiredHeading: 'Disclosure Required by Law',
  required:
    'The Receiving Party may disclose Confidential Information to the extent required by law, regulation, a court or a stock exchange. Where the law allows, it shall first tell the Disclosing Party so that the Disclosing Party can seek to protect the information, and it shall disclose no more than is required.',
  returnHeading: 'Return and Destruction',
  returnText:
    'When the Disclosing Party asks, and in any case when the Purpose ends, the Receiving Party shall promptly return or destroy the Confidential Information. It may keep copies that the law requires it to keep or that sit in routine electronic backups, and those copies remain subject to this Agreement.',
  ownershipHeading: 'No Licence or Warranty',
  ownership:
    'All Confidential Information remains the property of the Disclosing Party. This Agreement grants no licence or other right in it beyond the use permitted for the Purpose. Confidential Information is provided as it is, without any warranty of accuracy or completeness. Neither Party is obliged to share any particular information or to enter into any further agreement.',
  termHeading: 'Term',
  termText: (term: number, survival: number) =>
    survival === 0
      ? `This Agreement covers information shared during ${years(term)} from the Effective Date. The obligations in it end when that period ends, except that information that is a trade secret stays protected for as long as it remains a trade secret under the applicable law.`
      : `This Agreement covers information shared during ${years(term)} from the Effective Date. The obligations in it continue for ${years(survival)} after that period ends, and information that is a trade secret stays protected for as long as it remains a trade secret under the applicable law.`,
  nonSolicitHeading: 'No Solicitation of Staff',
  nonSolicitMutual:
    'During the period this Agreement covers, neither Party shall directly solicit for employment any employee of the other Party whom it met through the Purpose. General recruitment advertising that does not target those employees is not solicitation.',
  nonSolicitOneWay:
    'During the period this Agreement covers, the Receiving Party shall not directly solicit for employment any employee of the Disclosing Party whom it met through the Purpose. General recruitment advertising that does not target those employees is not solicitation.',
  remediesHeading: 'Remedies',
  remedies:
    'Unauthorised use or disclosure of Confidential Information may cause harm that money alone cannot put right. The Disclosing Party may therefore seek an injunction or other court order to prevent or stop a breach, in addition to any other remedy available to it.',
  lawHeading: 'Governing Law',
  law: (place: string) =>
    `This Agreement is governed by the laws of ${place}, and the courts of ${place} have exclusive jurisdiction over any dispute arising from it.`,
  generalHeading: 'General',
  general:
    'This Agreement is the entire agreement between the Parties about its subject and replaces any earlier understanding about it. It may be changed only in writing signed by both Parties. Neither Party may transfer it without the other’s written consent. If any part of it is found unenforceable, the rest remains in force. It may be signed in counterparts and by electronic signature, each of which counts as an original.',
  signatureLead: 'Signed by the Parties on the dates below.',
  signatureFor: (party: string) => `For ${party}`,
  signatureLine: 'Signature: ____________________',
  signatureName: (name: string) => `Name and title: ${name}`,
  signatureDate: 'Date: ____________________',
  pageNumber: (page: number, total: number) => `${page} / ${total}`,
  clauseNumber: (number: number) => `${number}.`,
  itemLetter: (index: number) => `(${'abcdefghij'[index] ?? ''})`,
});
