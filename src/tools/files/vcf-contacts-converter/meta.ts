import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'vcf-contacts-converter',
  category: 'files',
  title: 'VCF Contacts Converter (vCard and CSV)',
  description:
    'Convert vCard (.vcf) contacts to CSV and CSV back to vCard, and combine contact files while merging duplicate people.',
  intro:
    'Contacts move between phones, mail programs and spreadsheets in two formats: vCard files (.vcf), which address books import, and CSV, which spreadsheets open. This tool converts either way, with a column for every email address, phone number, postal address and website a contact has.\n\nIt also cleans up: paste several vCard files one after another and they come out as one file, with contacts that share an email address or a phone number merged into a single entry. Contact lists are personal data, so it matters that nothing here is uploaded: the conversion runs entirely in this browser.',
  keywords: [
    'vcard to csv',
    'csv to vcard',
    'vcf to excel',
    'contacts to spreadsheet',
    'merge contacts',
    'duplicate contacts',
    'import contacts',
    'address book export',
    'vcf file',
  ],
  related: [
    'data/csv-cleaner',
    'data/csv-json-converter',
    'files/ics-calendar-tool',
    'files/text-encoding-converter',
    'files/eml-viewer',
  ],
  howItWorks: [
    'vCard versions 2.1, 3.0 and 4.0 are read, including folded lines, escaped commas and semicolons, and the quoted-printable text older phones write.',
    'CSV is read with its delimiter detected. Headings are recognised by their words, so "First Name", "E-mail 2 Address", "Mobile Phone" or "Business City" each land in the right place; columns that cannot be placed are listed.',
    'When merging, contacts with the same email address (ignoring case) or the same phone number (written with or without its country code) become one: the first keeps its values, the others fill its gaps and add their extra numbers and addresses.',
    'vCards are written as version 3.0 or 4.0, with long lines folded as the standard requires. Photos and custom fields of the original cards are kept when the result is a vCard.',
  ],
  faq: [
    {
      q: 'How do I combine several .vcf files?',
      a: 'Choose "vCard to vCard", then open or paste the first file and paste the others after it. Everything between BEGIN:VCARD and END:VCARD is read, so the files simply follow one another.',
    },
    {
      q: 'Could merging join two different people?',
      a: 'Only if they share an email address or a phone number, such as a shared office line. Contacts with the same name but different details stay apart. Turn off "Merge duplicates" to keep every entry as it is.',
    },
    {
      q: 'What is lost when converting to CSV?',
      a: 'Photos, groups and custom fields have no CSV column, so they are left out, and the result says so. Names, organisations, titles, birthdays, notes, emails, phones, addresses and websites are all kept.',
    },
    {
      q: 'Which vCard version should I choose?',
      a: 'Version 3.0 is read by nearly every address book. Choose 4.0 only if the program you import into asks for it.',
    },
  ],
  accepts: {
    kinds: ['text/vcard', 'text/csv'],
    maxFiles: 1,
    action: 'Convert contacts',
    intent: 'convert',
    relevance: 85,
    bestFor: ['text/vcard'],
  },
  produces: { kinds: ['text/vcard', 'text/csv'] },
  limits: { maxTextBytes: 20 * 1024 * 1024 },
});
