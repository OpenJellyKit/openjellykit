import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'nda-generator',
  category: 'business',
  title: 'NDA Generator',
  description:
    'Fill in a mutual or one-way non-disclosure agreement with the parties and terms, then download it as Word, PDF or text.',
  intro:
    'Choose a mutual agreement, where both sides share information, or a one-way agreement, where one side shares and the other receives. Add the parties, the effective date, what the information is shared for, how long the agreement covers and how long confidentiality lasts afterwards, and which law applies. The agreement updates as you type.\n\nAnything you leave empty becomes a blank line to complete by hand. Download the result as a Word document to edit further, a PDF ready to sign, or plain text. It is a general template written in plain English, not legal advice.',
  keywords: [
    'non disclosure agreement',
    'confidentiality agreement',
    'mutual nda',
    'one way nda',
    'unilateral nda',
    'cda',
    'nda template',
    'contract template',
    'trade secrets',
    'docx',
  ],
  related: [
    'business/privacy-policy-generator',
    'business/invoice-generator',
    'business/quote-generator',
    'business/business-card-maker',
    'business/email-signature-generator',
  ],
  howItWorks: [
    'The agreement is assembled from a fixed set of clauses: purpose, what counts as confidential, the usual exclusions, the receiving side’s duties, disclosure required by law, return of information, no licence, term, remedies, governing law and general terms.',
    'In a mutual agreement each side is the disclosing party for what it shares and the receiving party for what it is given. In a one-way agreement the first party discloses and the second receives throughout.',
    'The optional no-poaching clause stops a side from directly recruiting the other’s staff it met through the project while the agreement runs; general job adverts stay allowed.',
    'The Word and PDF files are built in this tab. The PDF uses the standard Times font, which covers Western European letters only; for other scripts, use the Word download.',
  ],
  faq: [
    {
      q: 'Is this agreement legally binding?',
      a: 'An NDA signed by both parties is generally an enforceable contract, but whether this template suits your situation depends on your jurisdiction and what is at stake. It is not legal advice; have a lawyer review it for anything important.',
    },
    {
      q: 'Should I choose mutual or one-way?',
      a: 'Choose one-way when only one side will hand over confidential material, for example a founder showing a product to a contractor. Choose mutual when both sides will share, as in partnership or acquisition talks.',
    },
    {
      q: 'Can I change the wording?',
      a: 'Download the Word document and edit it in any word processor. The clauses here are fixed so that the template stays consistent.',
    },
    {
      q: 'Are the party details stored or sent anywhere?',
      a: 'No. The agreement is put together and its files are made in this tab, and nothing is kept in the page address or anywhere else, so the details are gone when you close the tab.',
    },
  ],
  produces: {
    kinds: [
      'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
      'application/pdf',
      'text/plain',
    ],
  },
});
